import { financialYear, invoiceStatusFor, noteEffectPaise } from '@railivo/shared';
import type { Prisma } from '../generated/prisma/client';

type Db = Prisma.TransactionClient;

/** The next money receipt number for the branch and financial year, e.g. NL/RJT/RCPT/26-27/0001. */
export async function nextReceiptNumber(tx: Db, tenantId: string, branchId: string, date: string) {
  const [profile, branch] = await Promise.all([
    tx.companyProfile.findUnique({ where: { tenantId }, select: { tenantCode: true } }),
    tx.branch.findUniqueOrThrow({ where: { id: branchId }, select: { code: true } }),
  ]);
  const fy = financialYear(date);
  const seq = await tx.receiptSequence.upsert({
    where: { tenantId_branchId_fy: { tenantId, branchId, fy } },
    create: { tenantId, branchId, fy, lastSeq: 1 },
    update: { lastSeq: { increment: 1 } },
  });
  return `${profile?.tenantCode ?? 'RV'}/${branch.code}/RCPT/${fy}/${String(seq.lastSeq).padStart(4, '0')}`;
}

/** What is still due on a bill's bilties, however they were paid. */
export async function invoiceDue(tx: Db, invoiceId: string) {
  const lines = await tx.invoiceLine.findMany({ where: { invoiceId }, select: { biltyId: true } });
  const bilties = await tx.bilty.findMany({
    where: { id: { in: lines.map((l) => l.biltyId) } },
    select: { balancePaise: true, collectedPaise: true },
  });
  return bilties.reduce((s, b) => s + Math.max(0, b.balancePaise - b.collectedPaise), 0);
}

/**
 * Credit (−) and debit (+) notes made on a bill's bilties after it was issued. Notes made before
 * are already in what was billed.
 */
export async function invoiceNotesPaise(tx: Db, invoiceId: string) {
  const notes = await tx.biltyNote.findMany({
    where: { invoiceId, cancelledAt: null },
    select: { kind: true, totalPaise: true },
  });
  return notes.reduce((s, n) => s + noteEffectPaise(n.kind, n.totalPaise), 0);
}

/** Works out a bill's status again after money was received, a payment cancelled or a note made. */
export async function refreshInvoiceStatus(tx: Db, invoiceId: string | null | undefined) {
  if (!invoiceId) return;
  const invoice = await tx.invoice.findUnique({ where: { id: invoiceId } });
  if (!invoice || invoice.status === 'CANCELLED') return;
  const due = await invoiceDue(tx, invoiceId);
  const payable = invoice.billedPaise + (await invoiceNotesPaise(tx, invoiceId));
  const status = invoiceStatusFor(payable, payable - due);
  if (status !== invoice.status)
    await tx.invoice.update({ where: { id: invoiceId }, data: { status } });
}
