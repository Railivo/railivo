import {
  type BiltyDto,
  type CompanyProfileDto,
  type StickerLayout,
  stickerCode,
  stickerList,
  stickerPages,
  TRANSPORT_MODE_LABELS,
} from '@railivo/shared';
import QRCode from 'qrcode';

type Sticker = { bilty: BiltyDto; index: number; of: number };

const day = (iso: string) =>
  new Date(`${iso}T00:00:00`).toLocaleDateString('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });

/**
 * Marking stickers, one per package, laid out for A4 sticker paper or a label printer. Sizes are
 * in millimetres times the layout's scale, so a single big sticker and 20 small ones both read
 * well. No money is printed on stickers.
 */
export async function StickerSheet({
  bilties,
  company,
  layout,
  skip = 0,
  cutLines = true,
}: {
  bilties: BiltyDto[];
  company: CompanyProfileDto;
  layout: StickerLayout;
  skip?: number;
  cutLines?: boolean;
}) {
  const stickers = stickerList(bilties);
  const qrs = new Map<string, string>();
  for (const s of stickers) {
    const code = stickerCode(s.bilty.number, s.index, s.of);
    qrs.set(
      code,
      await QRCode.toString(code, { type: 'svg', margin: 0, errorCorrectionLevel: 'M' }),
    );
  }
  const pages = stickerPages<Sticker>(stickers, layout.perPage, skip);
  const label = layout.paper === 'LABEL_100x150';
  const mm = (n: number) => `${(n * layout.scale).toFixed(2)}mm`;
  const brand = company.brandName ?? company.legalName;

  return (
    <>
      <style>{`
        @page { size: ${label ? '100mm 150mm' : 'A4'}; margin: ${label ? '0' : '6mm'}; }
        .sticker-page { break-after: page; }
        .sticker-page:last-child { break-after: auto; }
      `}</style>
      {pages.map((cells, p) => (
        <section
          // biome-ignore lint/suspicious/noArrayIndexKey: pages have no id and keep their order
          key={p}
          className="sticker-page mx-auto my-6 bg-white shadow-soft print:my-0 print:shadow-none"
          style={{
            width: label ? '100mm' : '198mm',
            height: label ? '150mm' : '285mm',
            display: 'grid',
            gridTemplateColumns: `repeat(${layout.cols}, ${layout.widthMm}mm)`,
            gridTemplateRows: `repeat(${layout.rows}, ${layout.heightMm}mm)`,
          }}
        >
          {cells.map((s, i) => {
            const key = s ? `${s.bilty.id}-${s.index}` : `empty-${p}-${i}`;
            if (!s)
              return (
                <div
                  key={key}
                  className={cutLines ? 'border border-dashed border-slate-300' : ''}
                />
              );
            const b = s.bilty;
            const to = b.destinationStation;
            const from = b.originStation;
            const code = stickerCode(b.number, s.index, s.of);
            return (
              <div
                key={key}
                className={`flex flex-col overflow-hidden text-black ${cutLines ? 'border border-dashed border-slate-400' : ''}`}
                style={{ padding: mm(2.2), gap: mm(0.8) }}
              >
                <div className="flex items-start justify-between" style={{ gap: mm(1) }}>
                  <span className="truncate font-extrabold" style={{ fontSize: mm(2.8) }}>
                    {brand}
                  </span>
                  <span
                    className="shrink-0 rounded-sm border border-black font-bold uppercase"
                    style={{ fontSize: mm(2), padding: `0 ${mm(0.8)}` }}
                  >
                    {TRANSPORT_MODE_LABELS[b.mode]}
                  </span>
                </div>
                <div className="leading-none">
                  <p className="font-black tracking-tight" style={{ fontSize: mm(to ? 11 : 6.5) }}>
                    {to ? to.code : b.destinationCity}
                  </p>
                  {to ? (
                    <p
                      className="truncate font-semibold"
                      style={{ fontSize: mm(2.8), marginTop: mm(0.6) }}
                    >
                      {b.destinationCity}
                    </p>
                  ) : null}
                </div>
                <p className="truncate" style={{ fontSize: mm(2.3) }}>
                  From <strong>{from ? from.code : b.originCity}</strong>
                  {from ? ` · ${b.originCity}` : ''}
                </p>
                <div className="min-h-0 leading-tight">
                  <p className="uppercase text-slate-600" style={{ fontSize: mm(1.7) }}>
                    Consignee
                  </p>
                  <p className="line-clamp-2 font-bold" style={{ fontSize: mm(2.8) }}>
                    {b.consignee.name}
                  </p>
                </div>
                <div className="mt-auto flex items-end justify-between" style={{ gap: mm(1) }}>
                  <div className="min-w-0 leading-tight">
                    <p className="truncate font-mono font-bold" style={{ fontSize: mm(2.3) }}>
                      {b.number}
                    </p>
                    <p style={{ fontSize: mm(1.9) }}>{day(b.biltyDate)}</p>
                    <p
                      className="mt-0.5 inline-block bg-black font-black text-white"
                      style={{ fontSize: mm(4.2), padding: `${mm(0.3)} ${mm(1.2)}` }}
                    >
                      {s.index} / {s.of}
                    </p>
                  </div>
                  <div
                    className="shrink-0"
                    style={{ width: mm(13), height: mm(13) }}
                    // biome-ignore lint/security/noDangerouslySetInnerHtml: SVG made on our server from the bilty number
                    dangerouslySetInnerHTML={{ __html: qrs.get(code) ?? '' }}
                  />
                </div>
              </div>
            );
          })}
        </section>
      ))}
    </>
  );
}
