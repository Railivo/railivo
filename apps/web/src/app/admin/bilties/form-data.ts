import 'server-only';
import type {
  BranchDto,
  ChargeTypeDto,
  CompanyProfileDto,
  FormLayoutsDto,
  ModeSettingDto,
  PartyDto,
  StationDto,
} from '@railivo/shared';
import { adminFetch } from '@/lib/admin';
import { customFieldsFor } from '@/lib/custom-fields';
import { userCan } from '@/lib/session';
import type { BiltyFormProps } from './bilty-form';

/** Everything the bilty form needs from masters and settings. */
export async function loadBiltyFormData(): Promise<Omit<BiltyFormProps, 'bilty'>> {
  const [
    branches,
    modes,
    stations,
    chargeTypes,
    parties,
    company,
    canAddStations,
    customFieldDefs,
    formLayouts,
  ] = await Promise.all([
    adminFetch<BranchDto[]>('/branches'),
    adminFetch<ModeSettingDto[]>('/settings/modes'),
    adminFetch<StationDto[]>('/stations'),
    adminFetch<ChargeTypeDto[]>('/settings/charge-types'),
    adminFetch<PartyDto[]>('/parties'),
    adminFetch<CompanyProfileDto>('/settings/company'),
    userCan('masters', 'EDIT'),
    customFieldsFor('BILTY'),
    adminFetch<FormLayoutsDto>('/settings/form-layouts'),
  ]);
  return {
    branches: branches.filter((b) => b.isActive),
    modes,
    stations: stations.filter((s) => s.isActive),
    chargeTypes,
    parties,
    ewayThresholdPaise: company.ewayBillThresholdPaise,
    roundOff: company.roundOffTotals,
    floorDiscountPercent: company.floorDiscountPercent,
    canAddStations,
    customFieldDefs,
    layout: formLayouts.bilty,
  };
}
