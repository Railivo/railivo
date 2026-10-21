import 'server-only';
import {
  type AgentDto,
  type BiltyDto,
  type CompanyProfileDto,
  destinationCounts,
  type LoadDto,
  type StickerValues,
  stickerCode,
  TRANSPORT_MODE_LABELS,
} from '@railivo/shared';
import QRCode from 'qrcode';

export interface StickerItem {
  key: string;
  values: StickerValues;
  code: string;
}

const day = (iso: string) =>
  new Date(`${iso}T00:00:00`).toLocaleDateString('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });

/** The agent at a bilty's destination: the load's destination agent, else the station's agent. */
function agentFor(bilty: BiltyDto, load: LoadDto | null, agents: AgentDto[]) {
  const stationId = bilty.destinationStation?.id;
  if (!stationId) return null;
  if (load?.destinationAgent && load.destinationStation?.id === stationId) {
    const a = agents.find((x) => x.id === load.destinationAgent?.id);
    return {
      name: load.destinationAgent.name,
      phone: load.destinationAgent.phone,
      contact: a?.contactName ?? null,
    };
  }
  const a = agents.find((x) => x.isActive && x.stations.some((s) => s.id === stationId));
  return a ? { name: a.name, phone: a.phone, contact: a.contactName } : null;
}

const destinationOf = (b: {
  destinationStation: { code: string } | null;
  destinationCity: string;
}) => b.destinationStation?.code ?? b.destinationCity.toUpperCase();

/**
 * One sticker per package, with every field a layout can show. On a load, stickers are grouped
 * by destination and numbered within it, so the 12 parcels to MAS are 1 to 12 of 12.
 */
export function stickerItems(args: {
  bilties: BiltyDto[];
  company: CompanyProfileDto;
  load: LoadDto | null;
  agents: AgentDto[];
  /** The company's marking code (Settings → Stickers); empty uses the bilty-number code. */
  markCode?: string;
}): StickerItem[] {
  const { company, load, agents } = args;
  const mark = args.markCode?.trim() || company.tenantCode;
  const bilties = load
    ? [...args.bilties].sort((a, b) => destinationOf(a).localeCompare(destinationOf(b)))
    : args.bilties;
  // Counts per destination come from the whole load, even when printing one bilty of it.
  const onLoad = load
    ? load.bilties.map((b) => ({
        id: b.id,
        destination: b.destinationCode ?? b.destination.toUpperCase(),
        packages: b.packages,
      }))
    : bilties.map((b) => ({ id: b.id, destination: destinationOf(b), packages: b.packages }));
  const sorted = [...onLoad].sort((a, b) => a.destination.localeCompare(b.destination));
  const { totals, firstNumber } = destinationCounts(sorted);
  const first = new Map(sorted.map((b) => [b.id, firstNumber.get(b) ?? 1]));

  return bilties.flatMap((b) => {
    const of = Math.max(1, b.packages);
    const agent = agentFor(b, load, agents);
    const dest = destinationOf(b);
    const start = first.get(b.id) ?? 1;
    return Array.from({ length: of }, (_, i) => {
      const values: StickerValues = {
        to_code: b.destinationStation?.code ?? '',
        to_city: b.destinationCity,
        from_code: b.originStation?.code ?? '',
        from_city: b.originCity,
        agent: agent?.name ?? '',
        agent_contact: agent?.contact ?? agent?.name ?? '',
        agent_phone: agent?.phone ?? '',
        dest_pkgs: String(totals.get(dest) ?? of),
        dest_pkg: String(start + i),
        pkgs: String(of),
        pkg: String(i + 1),
        consignee: b.consignee.name,
        consignee_mobile: b.consignee.mobile ?? '',
        consignor: b.consignor.name,
        bilty_no: b.number,
        bilty_seq: b.number.split('/').at(-1) ?? b.number,
        date: day(b.biltyDate),
        mode: TRANSPORT_MODE_LABELS[b.mode],
        contents: b.contents ?? '',
        packing: b.packing ?? '',
        load_no: load?.number ?? b.load?.number ?? '',
        train: load?.trainNumber ?? '',
        mark,
        company: company.brandName ?? company.legalName,
      };
      return { key: `${b.id}-${i + 1}`, values, code: stickerCode(b.number, i + 1, of) };
    });
  });
}

/** QR codes for the stickers, made once per sticker. */
export async function stickerQrs(items: StickerItem[]): Promise<Map<string, string>> {
  const out = new Map<string, string>();
  for (const it of items) {
    out.set(
      it.key,
      await QRCode.toString(it.code, { type: 'svg', margin: 0, errorCorrectionLevel: 'M' }),
    );
  }
  return out;
}
