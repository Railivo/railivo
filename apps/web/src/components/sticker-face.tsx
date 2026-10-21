import {
  fillStickerLine,
  fitStickerText,
  STICKER_LINE_SIZES,
  type StickerLine,
  type StickerTemplate,
  type StickerValues,
} from '@railivo/shared';

/**
 * One marking sticker drawn from a company's layout. Sizes are millimetres times `scale`, so
 * the same layout works as one big sticker or twenty small ones. Used for printing and for the
 * live preview in Settings → Stickers.
 */
export function StickerFace({
  template,
  values,
  scale,
  widthMm,
  qrSvg,
  cutLines = true,
}: {
  template: StickerTemplate;
  values: StickerValues;
  scale: number;
  /** The sticker's width, so big lines can shrink to fit on one line. */
  widthMm: number;
  /** The QR code as SVG, or null to show where it goes (preview). */
  qrSvg?: string | null;
  cutLines?: boolean;
}) {
  const mm = (n: number) => `${(n * scale).toFixed(2)}mm`;
  const top = template.lines.filter((l) => l.place === 'top');
  const bottom = template.lines.filter((l) => l.place === 'bottom');
  const text = (l: StickerLine, i: number) => {
    const value = fillStickerLine(l.text, values, l.upper);
    if (!value) return null;
    const inside = widthMm - 2 * 2.2 * scale - (l.style === 'box' ? 2.4 * scale : 0);
    const size = fitStickerText(STICKER_LINE_SIZES[l.size] * scale, value, inside) / scale;
    return (
      <p
        key={i}
        className={`leading-[1.05] break-words ${l.style === 'normal' ? 'font-normal' : 'font-black'} ${
          l.style === 'box' ? 'self-start bg-black text-white' : ''
        }`}
        style={{
          fontSize: mm(size),
          ...(l.style === 'box' ? { padding: `${mm(0.3)} ${mm(1.2)}` } : {}),
        }}
      >
        {value}
      </p>
    );
  };

  return (
    <div
      className={`flex size-full flex-col overflow-hidden bg-white text-black ${
        cutLines ? 'border border-dashed border-slate-400' : ''
      }`}
      style={{ padding: mm(2.2), gap: mm(0.8) }}
    >
      <div className="flex min-h-0 flex-col" style={{ gap: mm(0.8) }}>
        {top.map(text)}
      </div>
      {bottom.length || template.showQr ? (
        <div className="mt-auto flex items-end justify-between" style={{ gap: mm(1) }}>
          <div className="flex min-w-0 flex-col" style={{ gap: mm(0.5) }}>
            {bottom.map(text)}
          </div>
          {template.showQr ? (
            qrSvg ? (
              <div
                className="shrink-0"
                style={{ width: mm(13), height: mm(13) }}
                // biome-ignore lint/security/noDangerouslySetInnerHtml: SVG made on our server from the bilty number
                dangerouslySetInnerHTML={{ __html: qrSvg }}
              />
            ) : (
              <div
                className="flex shrink-0 items-center justify-center border border-black text-center font-bold"
                style={{ width: mm(13), height: mm(13), fontSize: mm(2) }}
              >
                QR
              </div>
            )
          ) : null}
        </div>
      ) : null}
    </div>
  );
}
