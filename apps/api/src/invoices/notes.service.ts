import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import {
  type BiltyNoteDto,
  calculateNoteTax,
  financialYear,
  formatInr,
  NOTE_KIND_CODES,
  type NoteInput,
  type NoteKind,
  type NoteListItem,
  noteEffectPaise,
} from '@railivo/shared';
import { assertBranchAllowed, branchScope } from '../access/access.service';
import { PostingsService } from '../accounts/postings.service';
import { AuditService, toJson } from '../audit/audit.service';
import type { CurrentUserContext } from '../auth/auth.types';
import { Prisma } from '../generated/prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { SettingsService } from '../settings/settings.service';
import { refreshInvoiceStatus } from './billing';

type Db = Prisma.TransactionClient;
type NoteRow = Prisma.BiltyNoteGetPayload<{ include: { bilty: true } }>;

const isoDate = (d: Date) => d.toISOString().slice(0, 10);

/**
 * Credit and debit notes against a bilty (docs/PLAN.md 5.11). The bilty's issued numbers never
 * change; a note moves what is still to be paid (`balancePaise`) and is counted in `notesPaise`,
 * so dues, bills, agent collections and reports all follow it.
 */
@Injectable()
export class NotesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly settings: SettingsService,
    private readonly postings: PostingsService,
  ) {}

  async list(
    user: CurrentUserContext,
    q: { biltyId?: string; invoiceId?: string; fy?: string },
  ): Promise<NoteListItem[]> {
    const rows = await this.prisma.biltyNote.findMany({
      where: {
        tenantId: user.tenantId,
        ...branchScope(user.branchIds),
        ...(q.biltyId ? { biltyId: q.biltyId } : {}),
        ...(q.invoiceId ? { invoiceId: q.invoiceId } : {}),
        ...(q.fy ? { fy: q.fy } : {}),
      },
      include: { bilty: true },
      orderBy: { createdAt: 'desc' },
      take: 300,
    });
    return rows.map((n) => ({
      id: n.id,
      number: n.number,
      kind: n.kind,
      noteDate: isoDate(n.noteDate),
      biltyId: n.biltyId,
      biltyNumber: n.bilty.number,
      partyName: n.bilty.billTo === 'CONSIGNOR' ? n.bilty.consignorName : n.bilty.consigneeName,
      reason: n.reason,
      totalPaise: n.totalPaise,
      cancelled: n.cancelledAt != null,
    }));
  }

  async get(user: CurrentUserContext, id: string): Promise<BiltyNoteDto> {
    const n = await this.prisma.biltyNote.findFirst({
      where: { id, tenantId: user.tenantId, ...branchScope(user.branchIds) },
      include: { bilty: true },
    });
    if (!n) throw new NotFoundException('Note not found');
    return this.toDto(n);
  }

  async create(user: CurrentUserContext, input: NoteInput): Promise<BiltyNoteDto> {
    for (let attempt = 1; ; attempt++) {
      try {
        const id = await this.prisma.$transaction(async (tx) => {
          const bilty = await tx.bilty.findFirst({
            where: { id: input.biltyId, tenantId: user.tenantId, ...branchScope(user.branchIds) },
          });
          if (!bilty) throw new NotFoundException('Bilty not found');
          assertBranchAllowed(user, bilty.branchId);
          if (bilty.status === 'CANCELLED') {
            throw new BadRequestException('This bilty is cancelled');
          }
          if (input.noteDate < isoDate(bilty.biltyDate)) {
            throw new BadRequestException('A note cannot be dated before its bilty');
          }
          const tax = calculateNoteTax({
            taxablePaise: input.taxablePaise,
            gstRateBps: bilty.gstRateBps,
            supplierStateCode: bilty.branchStateCode,
            placeOfSupply: bilty.placeOfSupply,
          });
          const effect = noteEffectPaise(input.kind, tax.totalPaise);
          // Credit notes can't take the bilty below nothing: at most its total plus debit notes.
          if (bilty.grandTotalPaise + bilty.notesPaise + effect < 0) {
            throw new BadRequestException(
              `A credit note can be at most ${formatInr(bilty.grandTotalPaise + bilty.notesPaise)} with GST on this bilty`,
            );
          }

          const profile = await this.settings.ensureDefaults(user.tenantId, tx);
          const branch = await tx.branch.findUniqueOrThrow({
            where: { id: bilty.branchId },
            select: { code: true },
          });
          const fy = financialYear(input.noteDate);
          const seq = await tx.biltyNoteSequence.upsert({
            where: {
              tenantId_branchId_fy_kind: {
                tenantId: user.tenantId,
                branchId: bilty.branchId,
                fy,
                kind: input.kind,
              },
            },
            create: {
              tenantId: user.tenantId,
              branchId: bilty.branchId,
              fy,
              kind: input.kind,
              lastSeq: 1,
            },
            update: { lastSeq: { increment: 1 } },
          });
          const number = `${profile.tenantCode}/${branch.code}/${NOTE_KIND_CODES[input.kind]}/${fy}/${String(seq.lastSeq).padStart(4, '0')}`;
          const me = await tx.user.findUnique({
            where: { id: user.userId },
            select: { name: true },
          });
          const note = await tx.biltyNote.create({
            data: {
              tenantId: user.tenantId,
              branchId: bilty.branchId,
              biltyId: bilty.id,
              invoiceId: bilty.invoiceId,
              kind: input.kind,
              fy,
              seq: seq.lastSeq,
              number,
              noteDate: new Date(input.noteDate),
              reason: input.reason,
              ...tax,
              createdById: user.userId,
              createdByName: me?.name ?? null,
            },
          });
          await this.apply(tx, bilty.id, bilty.invoiceId, effect);
          await this.postings.sync(
            tx,
            { tenantId: user.tenantId, userId: user.userId },
            'NOTE',
            note.id,
          );
          await this.record(tx, user, 'note.created', note.id, {
            number,
            kind: input.kind,
            bilty: bilty.number,
            totalPaise: tax.totalPaise,
            reason: input.reason,
          });
          return note.id;
        });
        return this.get(user, id);
      } catch (error) {
        const race =
          error instanceof Prisma.PrismaClientKnownRequestError &&
          error.code === 'P2002' &&
          String(error.meta?.target ?? error.message).includes('BiltyNote');
        if (!race || attempt >= 2) throw error;
      }
    }
  }

  /** Cancels a note and undoes what it did to the bilty's balance. The note stays on record. */
  async cancel(user: CurrentUserContext, id: string, reason: string): Promise<BiltyNoteDto> {
    await this.prisma.$transaction(async (tx) => {
      const note = await tx.biltyNote.findFirst({
        where: { id, tenantId: user.tenantId, ...branchScope(user.branchIds) },
        include: { bilty: true },
      });
      if (!note) throw new NotFoundException('Note not found');
      if (note.cancelledAt) throw new BadRequestException('This note is already cancelled');
      const undo = -noteEffectPaise(note.kind, note.totalPaise);
      // Cancelling a debit note can't leave earlier credit notes larger than the bilty.
      if (note.bilty.grandTotalPaise + note.bilty.notesPaise + undo < 0) {
        throw new BadRequestException('Cancel the credit notes on this bilty first');
      }
      await tx.biltyNote.update({
        where: { id },
        data: { cancelledAt: new Date(), cancelReason: reason },
      });
      await this.apply(tx, note.biltyId, note.bilty.invoiceId, undo);
      await this.postings.sync(tx, { tenantId: user.tenantId, userId: user.userId }, 'NOTE', id);
      await this.record(tx, user, 'note.cancelled', id, { number: note.number, reason });
    });
    return this.get(user, id);
  }

  /** Moves the bilty's balance and keeps its bill's status in step. */
  private async apply(tx: Db, biltyId: string, invoiceId: string | null, effectPaise: number) {
    await tx.bilty.update({
      where: { id: biltyId },
      data: {
        balancePaise: { increment: effectPaise },
        notesPaise: { increment: effectPaise },
      },
    });
    await refreshInvoiceStatus(tx, invoiceId);
  }

  private async toDto(n: NoteRow): Promise<BiltyNoteDto> {
    const b = n.bilty;
    const [branch, invoice] = await Promise.all([
      this.prisma.branch.findUniqueOrThrow({
        where: { id: n.branchId },
        select: { id: true, code: true },
      }),
      n.invoiceId
        ? this.prisma.invoice.findUnique({
            where: { id: n.invoiceId },
            select: { id: true, number: true },
          })
        : Promise.resolve(null),
    ]);
    const consignor = b.billTo === 'CONSIGNOR';
    return {
      id: n.id,
      number: n.number,
      kind: n.kind as NoteKind,
      noteDate: isoDate(n.noteDate),
      reason: n.reason,
      taxablePaise: n.taxablePaise,
      cgstPaise: n.cgstPaise,
      sgstPaise: n.sgstPaise,
      utgstPaise: n.utgstPaise,
      igstPaise: n.igstPaise,
      totalTaxPaise: n.totalTaxPaise,
      totalPaise: n.totalPaise,
      gstRateBps: b.gstRateBps,
      taxType: b.taxType,
      placeOfSupply: b.placeOfSupply,
      bilty: {
        id: b.id,
        number: b.number,
        biltyDate: isoDate(b.biltyDate),
        route: `${b.originCity} → ${b.destinationCity}`,
        grandTotalPaise: b.grandTotalPaise,
      },
      invoice,
      branch: { ...branch, gstin: b.branchGstin, stateCode: b.branchStateCode },
      party: {
        name: consignor ? b.consignorName : b.consigneeName,
        address: consignor ? b.consignorAddress : b.consigneeAddress,
        gstin: consignor ? b.consignorGstin : b.consigneeGstin,
        mobile: consignor ? b.consignorMobile : b.consigneeMobile,
      },
      createdByName: n.createdByName,
      createdAt: n.createdAt.toISOString(),
      cancelledAt: n.cancelledAt?.toISOString() ?? null,
      cancelReason: n.cancelReason,
    };
  }

  private async record(tx: Db, user: CurrentUserContext, action: string, id: string, data: object) {
    await this.audit.record(
      {
        tenantId: user.tenantId,
        actorUserId: user.userId,
        action,
        entityType: 'BiltyNote',
        entityId: id,
        data: toJson(data),
      },
      tx,
    );
  }
}
