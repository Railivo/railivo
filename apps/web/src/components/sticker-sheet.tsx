import { type StickerLayout, type StickerTemplate, stickerPages } from '@railivo/shared';
import { type StickerItem, stickerQrs } from '@/lib/stickers';
import { StickerFace } from './sticker-face';

/**
 * Marking stickers laid out for A4 sticker paper or a label printer, drawn from the company's
 * chosen layout (Settings → Stickers). No money is printed on stickers.
 */
export async function StickerSheet({
  items,
  template,
  layout,
  skip = 0,
  cutLines = true,
}: {
  items: StickerItem[];
  template: StickerTemplate;
  layout: StickerLayout;
  skip?: number;
  cutLines?: boolean;
}) {
  const qrs = template.showQr ? await stickerQrs(items) : new Map<string, string>();
  const pages = stickerPages(items, layout.perPage, skip);
  const label = layout.paper === 'LABEL_100x150';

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
          {cells.map((item, i) =>
            item ? (
              <StickerFace
                key={item.key}
                template={template}
                values={item.values}
                scale={layout.scale}
                widthMm={layout.widthMm}
                qrSvg={qrs.get(item.key) ?? null}
                cutLines={cutLines}
              />
            ) : (
              <div
                // biome-ignore lint/suspicious/noArrayIndexKey: empty places on a used sheet
                key={`empty-${i}`}
                className={cutLines ? 'border border-dashed border-slate-300' : ''}
              />
            ),
          )}
        </section>
      ))}
    </>
  );
}
