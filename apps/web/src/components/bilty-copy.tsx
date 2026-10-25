import 'server-only';
import {
  amountInWords,
  type BiltyDto,
  type BiltyPrintLayout,
  type BiltyPrintOption,
  type BranchDto,
  type CompanyProfileDto,
  type CustomFieldDto,
  DELIVERY_TYPE_LABELS,
  displayCustomValue,
  formatGstRate,
  formatInr,
  PAYMENT_TYPE_LABELS,
  resolveBiltyPrintLayout,
  stateByCode,
  TRANSPORT_MODE_LABELS,
} from '@railivo/shared';
import QRCode from 'qrcode';
import { Fragment } from 'react';
import { CompanyName } from '@/components/company-name';
import { formatKg } from '@/lib/amounts';

/** One printed copy of a bilty, shared by the print page and shared links (docs/PLAN.md 5.11). */

function date(iso: string | null) {
  return iso
    ? new Date(`${iso.slice(0, 10)}T00:00:00`).toLocaleDateString('en-IN', {
        day: '2-digit',
        month: '2-digit',
        year: 'numeric',
      })
    : '';
}

function Box({
  title,
  children,
  className = '',
}: {
  title: string;
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <div className={`border border-slate-800 p-1.5 ${className}`}>
      <p className="text-[9px] font-bold uppercase tracking-wide text-slate-600">{title}</p>
      {children}
    </div>
  );
}

function Money({ label, paise, bold }: { label: string; paise: number; bold?: boolean }) {
  return (
    <div
      className={`flex justify-between gap-2 border-b border-slate-300 px-1.5 py-0.5 ${bold ? 'font-bold' : ''}`}
    >
      <span>{label}</span>
      <span className="tabular-nums">{formatInr(paise)}</span>
    </div>
  );
}

const FONT = { small: 'text-[9.5px]', normal: 'text-[10.5px]', large: 'text-[11.5px]' } as const;

export function BiltyCopy({
  bilty,
  company,
  branch,
  copyName,
  qrSvg,
  fields,
  layout = resolveBiltyPrintLayout(),
}: {
  bilty: BiltyDto;
  company: CompanyProfileDto;
  branch: BranchDto | undefined;
  copyName: string;
  qrSvg: string | null;
  /** Custom fields marked "show on print". */
  fields: CustomFieldDto[];
  /** The company's print design (Settings → Print designer). */
  layout?: BiltyPrintLayout;
}) {
  const on = (option: BiltyPrintOption) => !layout.hide.includes(option);
  const L = layout.labels;
  const t = bilty.totals;
  const half = formatGstRate(bilty.gstRateBps / 2);
  const terms = (company.terms ?? '')
    .split('\n')
    .map((l) => l.trim())
    .filter(Boolean);
  const billedLabel = bilty.billTo === 'CONSIGNOR' ? 'Consignor' : 'Consignee';
  // Amounts are hidden on this copy, or on every copy of this bilty (docs/PLAN.md 5.11).
  const hide = bilty.hideAmounts || company.hideAmountsOnCopies.includes(copyName);
  const rateText = hide
    ? 'As agreed'
    : bilty.rateBasis === 'FIXED'
      ? `${formatInr(t.freightPaise)} FIX`
      : `${formatInr(bilty.ratePerKgPaise ?? 0)} / kg`;

  const note = layout.note ? (
    <p className="whitespace-pre-line border border-slate-800 p-1.5 font-semibold">{layout.note}</p>
  ) : null;

  const sections: Record<BiltyPrintLayout['sections'][number]['key'], React.ReactNode> = {
    numbers: (
      <>
        {/* Numbers */}
        <div className="grid grid-cols-4 gap-1">
          <Box title="GSTIN">
            <p className="font-mono font-semibold">{bilty.branch.gstin ?? '—'}</p>
          </Box>
          {on('pan') ? (
            <Box title="PAN">
              <p className="font-mono font-semibold">{company.pan ?? '—'}</p>
            </Box>
          ) : null}
          <Box title={L.lrNumber} className={on('pan') ? 'col-span-2' : 'col-span-3'}>
            <p className="font-mono text-sm font-extrabold">{bilty.number}</p>
            <p>
              Date: {date(bilty.biltyDate)}
              {on('bookingTime')
                ? ` · Time: ${new Date(bilty.createdAt).toLocaleString('en-IN', {
                    timeZone: 'Asia/Kolkata',
                    hour: '2-digit',
                    minute: '2-digit',
                    day: 'numeric',
                    month: 'short',
                  })}`
                : ''}
            </p>
          </Box>
        </div>
      </>
    ),
    route: (
      <>
        <div className="grid grid-cols-4 gap-1">
          <Box title="From">
            <p className="font-bold uppercase">
              {bilty.originCity}
              {bilty.originStation ? ` (${bilty.originStation.code})` : ''}
            </p>
          </Box>
          <Box title="To">
            <p className="font-bold uppercase">
              {bilty.destinationCity}
              {bilty.destinationStation ? ` (${bilty.destinationStation.code})` : ''}
            </p>
          </Box>
          <Box title="Transport mode">
            <p className="font-semibold">By {TRANSPORT_MODE_LABELS[bilty.mode]}</p>
          </Box>
          <Box title={bilty.mode === 'RAIL' ? 'Train no.' : 'Vehicle no.'}>
            <p className="font-semibold">{bilty.vehicleNumber ?? ''}</p>
          </Box>
        </div>
      </>
    ),
    parties: (
      <>
        {/* Parties */}
        <div className="grid grid-cols-2 gap-1">
          {[
            { title: L.consignor, p: bilty.consignor },
            { title: L.consignee, p: bilty.consignee },
          ].map(({ title, p }) => (
            <Box key={title} title={title}>
              <p className="text-[11.5px] font-bold">{p.name}</p>
              {p.address ? <p className="whitespace-pre-line">{p.address}</p> : null}
              <p>GSTIN: {p.gstin ?? '—'}</p>
              <p>Mobile: {p.mobile ?? '—'}</p>
            </Box>
          ))}
        </div>
      </>
    ),
    invoice: (
      <>
        <div className="grid grid-cols-4 gap-1">
          <Box title="Invoice no. / date">
            <p>
              {bilty.invoiceNumber ?? '—'}
              {bilty.invoiceDate ? ` / ${date(bilty.invoiceDate)}` : ''}
            </p>
          </Box>
          <Box title={L.declaredValue}>
            <p>
              {bilty.declaredValuePaise != null
                ? formatInr(bilty.declaredValuePaise)
                : 'As per invoice'}
            </p>
          </Box>
          <Box title="E-way bill no.">
            <p className="font-mono">{bilty.ewayBillNumber ?? '—'}</p>
          </Box>
          <Box title="Delivery address">
            <p className="whitespace-pre-line">{bilty.deliveryAddress ?? 'As consignee'}</p>
          </Box>
        </div>
      </>
    ),
    goods: (
      <>
        {/* Goods and charges */}
        <div className="grid grid-cols-[1fr_62mm] gap-1">
          <div className="border border-slate-800">
            <table className="w-full border-collapse text-left">
              <thead>
                <tr className="border-b border-slate-800 text-[9px] uppercase">
                  <th className="border-r border-slate-400 p-1">No. of pkgs</th>
                  <th className="border-r border-slate-400 p-1">Description (said to contain)</th>
                  <th className="border-r border-slate-400 p-1">Actual wt</th>
                  <th className="border-r border-slate-400 p-1">Charged wt</th>
                  <th className="p-1">Rate</th>
                </tr>
              </thead>
              <tbody>
                {bilty.goods.length ? (
                  bilty.goods.map((g, i) => (
                    // biome-ignore lint/suspicious/noArrayIndexKey: goods lines keep their order
                    <tr key={i} className="align-top">
                      <td className="border-r border-slate-400 p-1 text-center font-bold">
                        {g.packages ?? ''}
                      </td>
                      <td className="border-r border-slate-400 p-1">
                        {g.packing ? <span className="font-semibold">{g.packing} </span> : null}
                        {g.description}
                        {g.hsnCode ? (
                          <span className="block text-[9px]">HSN {g.hsnCode}</span>
                        ) : null}
                      </td>
                      {i === 0 ? (
                        <>
                          <td
                            rowSpan={bilty.goods.length}
                            className="border-r border-slate-400 p-1"
                          >
                            {formatKg(bilty.actualWeightGrams)}
                            <span className="block text-[9px]">{bilty.packages} pkgs in all</span>
                          </td>
                          <td
                            rowSpan={bilty.goods.length}
                            className="border-r border-slate-400 p-1"
                          >
                            {formatKg(bilty.chargeableWeightGrams)}
                          </td>
                          <td rowSpan={bilty.goods.length} className="p-1">
                            {rateText}
                          </td>
                        </>
                      ) : null}
                    </tr>
                  ))
                ) : (
                  <tr className="align-top">
                    <td className="border-r border-slate-400 p-1 text-center text-sm font-bold">
                      {bilty.packages}
                    </td>
                    <td className="border-r border-slate-400 p-1">
                      {bilty.packing ? (
                        <span className="font-semibold">{bilty.packing}</span>
                      ) : null}
                      {bilty.contents ? <span className="block">{bilty.contents}</span> : null}
                    </td>
                    <td className="border-r border-slate-400 p-1">
                      {formatKg(bilty.actualWeightGrams)}
                    </td>
                    <td className="border-r border-slate-400 p-1">
                      {formatKg(bilty.chargeableWeightGrams)}
                    </td>
                    <td className="p-1">{rateText}</td>
                  </tr>
                )}
              </tbody>
            </table>
            <div className="grid grid-cols-3 gap-1 border-t border-slate-800 p-1">
              <div>
                <p className="text-[9px] font-bold uppercase text-slate-600">Payment</p>
                <p className="text-base font-extrabold uppercase">
                  {PAYMENT_TYPE_LABELS[bilty.paymentType]}
                </p>
              </div>
              <div>
                <p className="text-[9px] font-bold uppercase text-slate-600">
                  GST & freight payable by
                </p>
                <p className="font-bold">{billedLabel}</p>
              </div>
              <div>
                <p className="text-[9px] font-bold uppercase text-slate-600">Delivery</p>
                <p className="font-bold">{DELIVERY_TYPE_LABELS[bilty.deliveryType]}</p>
              </div>
            </div>
            {!on('insurance') ? null : bilty.riskType === 'INSURED' ? (
              <p className="border-t border-slate-800 p-1">
                Insurance: {bilty.insuranceCompany} · Policy {bilty.insurancePolicyNumber ?? '—'}{' '}
                {bilty.insurancePolicyDate ? `dt. ${date(bilty.insurancePolicyDate)}` : ''}
                {bilty.insuredAmountPaise != null
                  ? ` · ${formatInr(bilty.insuredAmountPaise)}`
                  : ''}
              </p>
            ) : (
              <p className="border-t border-slate-800 p-1">
                Not insured: the customer has stated that the consignment is not insured.
              </p>
            )}
            {bilty.remarks && on('remarks') ? (
              <p className="border-t border-slate-800 p-1">Remarks: {bilty.remarks}</p>
            ) : null}
            {fields.length && on('customFields') ? (
              <p className="border-t border-slate-800 p-1">
                {fields.map((f, i) => (
                  <span key={f.key}>
                    {i ? ' · ' : ''}
                    {f.label}: {displayCustomValue(f, bilty.customFields[f.key])}
                  </span>
                ))}
              </p>
            ) : null}
          </div>

          {hide ? (
            <div className="flex flex-col items-center justify-center border border-slate-800 p-3 text-center">
              <p className="text-[9px] font-bold uppercase text-slate-600">Freight and charges</p>
              <p className="mt-1 text-lg font-extrabold">As agreed</p>
            </div>
          ) : (
            <div className="border border-slate-800 text-[10.5px]">
              <Money label="Freight" paise={t.freightPaise} />
              {bilty.charges.map((c) => (
                <Money key={c.id} label={c.name} paise={c.amountPaise} />
              ))}
              <Money label="Subtotal" paise={t.subtotalPaise} bold />
              {t.taxType === 'IGST' ? (
                <Money label={`IGST ${formatGstRate(bilty.gstRateBps)}`} paise={t.igstPaise} />
              ) : t.taxType === 'NONE' ? null : (
                <>
                  <Money label={`CGST ${half}`} paise={t.cgstPaise} />
                  <Money
                    label={`${t.taxType === 'CGST_UTGST' ? 'UTGST' : 'SGST'} ${half}`}
                    paise={t.taxType === 'CGST_UTGST' ? t.utgstPaise : t.sgstPaise}
                  />
                </>
              )}
              {t.roundOffPaise ? <Money label="Round off" paise={t.roundOffPaise} /> : null}
              <Money label="G. Total" paise={t.grandTotalPaise} bold />
              <Money label="Advance" paise={t.advancePaise} />
              <div className="flex justify-between gap-2 bg-slate-100 px-1.5 py-1 text-sm font-extrabold">
                <span>Balance</span>
                <span className="tabular-nums">{formatInr(t.balancePaise)}</span>
              </div>
              {on('amountInWords') ? (
                <p className="px-1.5 py-1 text-[9px] italic">{amountInWords(t.grandTotalPaise)}</p>
              ) : null}
            </div>
          )}
        </div>
      </>
    ),
    footer: (
      <>
        {/* Payment details, terms, signature */}
        <div className="grid grid-cols-[1fr_auto] gap-2 border-t border-slate-800 pt-1">
          <div>
            {on('bank') && (company.bankName || company.bankAccountNumber) ? (
              <p>
                <strong>Bank:</strong> {company.bankName ?? ''}
                {company.bankAccountNumber ? ` · A/C ${company.bankAccountNumber}` : ''}
                {company.bankIfsc ? ` · IFSC ${company.bankIfsc}` : ''}
                {company.upiId ? ` · UPI ${company.upiId}` : ''}
              </p>
            ) : null}
            {terms.length && on('terms') ? (
              <ol className="mt-1 list-decimal pl-4 text-[8.5px] leading-tight">
                {terms.map((term) => (
                  <li key={term}>{term}</li>
                ))}
              </ol>
            ) : null}
            {company.jurisdictionCity && on('jurisdiction') ? (
              <p className="mt-1 text-[9px] font-semibold">
                Subject to {company.jurisdictionCity} jurisdiction only.
              </p>
            ) : null}
          </div>
          <div className="flex items-end gap-3">
            {qrSvg && !hide && on('qr') ? (
              <div className="text-center">
                <div
                  className="h-[24mm] w-[24mm]"
                  // biome-ignore lint/security/noDangerouslySetInnerHtml: SVG generated on our server from our own UPI ID
                  dangerouslySetInnerHTML={{ __html: qrSvg }}
                />
                <p className="text-[8px]">Scan to pay {formatInr(t.balancePaise)}</p>
              </div>
            ) : null}
            {on('signature') ? (
              <div className="text-center">
                <p className="font-semibold">For {company.legalName}</p>
                <div className="h-10" />
                <p className="border-t border-slate-800 px-4 text-[9px]">{L.signatory}</p>
              </div>
            ) : null}
          </div>
        </div>
      </>
    ),
  };

  return (
    <section
      className={`bilty-copy mx-auto flex w-full max-w-[200mm] flex-col gap-1 bg-white p-[6mm] ${FONT[layout.fontSize]} leading-snug text-black`}
    >
      {/* Header */}
      <div className="flex items-start justify-between gap-3 border-b-2 border-black pb-1.5">
        <div>
          <CompanyName company={company} />
          {company.brandName && company.brandName !== company.legalName ? (
            <p className="text-[10px] font-semibold">a product of {company.legalName}</p>
          ) : null}
          {company.tagline && on('tagline') ? <p className="italic">{company.tagline}</p> : null}
          {branch?.address ? <p className="whitespace-pre-line">{branch.address}</p> : null}
          <p>
            {[branch?.city, stateByCode(bilty.branch.stateCode)?.name].filter(Boolean).join(', ')}
            {company.phone ? ` · Mob: ${company.phone}` : ''}
            {company.email ? ` · ${company.email}` : ''}
          </p>
        </div>
        <div className="shrink-0 text-right">
          <p className="border-2 border-black px-2 py-0.5 text-[11px] font-extrabold uppercase">
            {copyName} {L.copySuffix}
          </p>
          {on('risk') ? (
            <p className="mt-1 font-bold uppercase">
              {bilty.riskType === 'OWNER' ? "At owner's risk" : 'Insured'}
            </p>
          ) : null}
          {bilty.status === 'CANCELLED' ? (
            <p className="mt-1 border-2 border-red-700 px-2 text-sm font-extrabold text-red-700">
              CANCELLED
            </p>
          ) : null}
        </div>
      </div>

      {layout.sections.map((s) => (
        <Fragment key={s.key}>
          {s.key === 'footer' && layout.note ? note : null}
          {s.show ? sections[s.key] : null}
        </Fragment>
      ))}
    </section>
  );
}

/** UPI payment QR for the balance due (https://www.npci.org.in UPI linking spec). */
export async function upiQrSvg(
  company: CompanyProfileDto,
  bilty: BiltyDto,
): Promise<string | null> {
  if (!company.upiId || bilty.totals.balancePaise <= 0 || bilty.status === 'CANCELLED') return null;
  const upi = new URLSearchParams({
    pa: company.upiId,
    pn: company.legalName,
    am: (bilty.totals.balancePaise / 100).toFixed(2),
    cu: 'INR',
    tn: bilty.number,
  });
  return QRCode.toString(`upi://pay?${upi.toString()}`, {
    type: 'svg',
    margin: 0,
    errorCorrectionLevel: 'M',
  });
}
