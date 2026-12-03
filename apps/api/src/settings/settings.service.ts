import { randomUUID } from 'node:crypto';
import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import {
  type BranchDto,
  type BranchInput,
  type ChargeTypeDto,
  type ChargeTypeInput,
  type CompanyProfileDto,
  type CompanyProfileInput,
  DEFAULT_CHARGE_TYPES,
  DEFAULT_MODE_SETTINGS,
  DEFAULT_NUMBER_TEMPLATE,
  DEFAULT_PRINT_COPIES,
  type FormLayoutsDto,
  type FormLayoutsInput,
  LOGO_MAX_BYTES,
  type LogoKind,
  type ModeSettingDto,
  type ModeSettingInput,
  type PrintLayoutsDto,
  type PrintLayoutsInput,
  readStickerSettings,
  resolveFormLayouts,
  resolvePrintLayouts,
  type StickerSettings,
  sniffImageType,
  TRANSPORT_MODES,
} from '@railivo/shared';
import { AuditService, toJson } from '../audit/audit.service';
import type { CurrentUserContext } from '../auth/auth.types';
import type { Branch, CompanyProfile, Prisma } from '../generated/prisma/client';
import { rethrowUnique } from '../masters/mappers';
import { PlansService } from '../platform/plans.service';
import { PrismaService } from '../prisma/prisma.service';
import { StorageService } from '../storage/storage.service';

/** "Naad Logistics" → "NL". */
function initials(name: string): string {
  const letters = name
    .split(/\s+/)
    .map((word) => word.replace(/[^A-Za-z0-9]/g, '')[0] ?? '')
    .join('')
    .toUpperCase();
  return letters.slice(0, 6) || 'CO';
}

function toProfileDto(p: CompanyProfile): CompanyProfileDto {
  return {
    tenantId: p.tenantId,
    legalName: p.legalName,
    brandName: p.brandName ?? undefined,
    tagline: p.tagline ?? undefined,
    tenantCode: p.tenantCode,
    pan: p.pan ?? undefined,
    phone: p.phone ?? undefined,
    email: p.email ?? undefined,
    website: p.website ?? undefined,
    bankName: p.bankName ?? undefined,
    bankAccountNumber: p.bankAccountNumber ?? undefined,
    bankIfsc: p.bankIfsc ?? undefined,
    upiId: p.upiId ?? undefined,
    jurisdictionCity: p.jurisdictionCity ?? undefined,
    terms: p.terms ?? undefined,
    numberTemplate: p.numberTemplate,
    sequencePadding: p.sequencePadding,
    printCopies: p.printCopies,
    loadingChargeTypes: p.loadingChargeTypes,
    roundOffTotals: p.roundOffTotals,
    floorDiscountPercent: p.floorDiscountPercent,
    hideAmountsOnCopies: p.hideAmountsOnCopies,
    ewayBillThresholdPaise: p.ewayBillThresholdPaise,
    // Links are added by getProfile; they expire, so they are never stored or audited.
    logoUrl: null,
    letterheadUrl: null,
  };
}

const chargeTypeSelect = {
  id: true,
  name: true,
  defaultAmountPaise: true,
  sortOrder: true,
  isActive: true,
  formula: true,
  autoApply: true,
  applyWhen: true,
  minAmountPaise: true,
  maxAmountPaise: true,
  allowOverride: true,
} as const;

function chargeTypeData(input: ChargeTypeInput) {
  return {
    name: input.name,
    defaultAmountPaise: input.defaultAmountPaise ?? null,
    sortOrder: input.sortOrder,
    isActive: input.isActive,
    formula: input.formula ?? null,
    autoApply: input.autoApply,
    applyWhen: input.autoApply ? (input.applyWhen ?? null) : null,
    minAmountPaise: input.minAmountPaise ?? null,
    maxAmountPaise: input.maxAmountPaise ?? null,
    allowOverride: input.allowOverride,
  };
}

export function toBranchDto(b: Branch): BranchDto {
  return {
    id: b.id,
    code: b.code,
    name: b.name,
    address: b.address,
    city: b.city,
    stateCode: b.stateCode,
    gstin: b.gstin,
    phone: b.phone,
    isActive: b.isActive,
  };
}

function profileData(input: CompanyProfileInput) {
  return {
    legalName: input.legalName,
    brandName: input.brandName ?? null,
    tagline: input.tagline ?? null,
    tenantCode: input.tenantCode,
    pan: input.pan ?? null,
    phone: input.phone ?? null,
    email: input.email ?? null,
    website: input.website ?? null,
    bankName: input.bankName ?? null,
    bankAccountNumber: input.bankAccountNumber ?? null,
    bankIfsc: input.bankIfsc ?? null,
    upiId: input.upiId ?? null,
    jurisdictionCity: input.jurisdictionCity ?? null,
    terms: input.terms ?? null,
    numberTemplate: input.numberTemplate,
    sequencePadding: input.sequencePadding,
    printCopies: input.printCopies,
    loadingChargeTypes: input.loadingChargeTypes,
    roundOffTotals: input.roundOffTotals,
    floorDiscountPercent: input.floorDiscountPercent ?? null,
    hideAmountsOnCopies: input.hideAmountsOnCopies,
    ewayBillThresholdPaise: input.ewayBillThresholdPaise,
  };
}

function branchData(input: BranchInput) {
  return {
    code: input.code,
    name: input.name,
    address: input.address ?? null,
    city: input.city,
    stateCode: input.stateCode,
    gstin: input.gstin ?? null,
    phone: input.phone ?? null,
    isActive: input.isActive,
  };
}

@Injectable()
export class SettingsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly storage: StorageService,
    private readonly plans: PlansService,
  ) {}

  /**
   * Gives a tenant sensible starting settings the first time they're needed: company
   * profile, all transport modes (rail on), and the standard charge types.
   */
  async ensureDefaults(tenantId: string, db: Prisma.TransactionClient = this.prisma) {
    const existing = await db.companyProfile.findUnique({ where: { tenantId } });
    if (existing) return existing;

    const tenant = await db.tenant.findUniqueOrThrow({ where: { id: tenantId } });
    await db.modeSetting.createMany({
      data: TRANSPORT_MODES.map((mode) => ({ tenantId, mode, ...DEFAULT_MODE_SETTINGS[mode] })),
      skipDuplicates: true,
    });
    if ((await db.chargeType.count({ where: { tenantId } })) === 0) {
      await db.chargeType.createMany({
        data: DEFAULT_CHARGE_TYPES.map((name, index) => ({
          tenantId,
          name,
          sortOrder: (index + 1) * 10,
        })),
      });
    }
    return db.companyProfile.upsert({
      where: { tenantId },
      update: {},
      create: {
        tenantId,
        legalName: tenant.name,
        tenantCode: initials(tenant.name),
        numberTemplate: DEFAULT_NUMBER_TEMPLATE,
        sequencePadding: 4,
        printCopies: [...DEFAULT_PRINT_COPIES],
        ewayBillThresholdPaise: 50_000_00,
      },
    });
  }

  /* ----- Company profile ----- */

  async getProfile(tenantId: string): Promise<CompanyProfileDto> {
    const p = await this.ensureDefaults(tenantId);
    // An hour, so a printed page or a shared link still shows the logo while it is open.
    const link = (key: string | null, type: string | null) =>
      key && type ? this.storage.link(key, type, 60 * 60) : Promise.resolve(null);
    return {
      ...toProfileDto(p),
      logoUrl: await link(p.logoKey, p.logoType),
      letterheadUrl: await link(p.letterheadKey, p.letterheadType),
    };
  }

  /** Uploads the logo or letterhead image (docs/PLAN.md 5.11). The old file is kept. */
  async setLogo(
    user: CurrentUserContext,
    kind: LogoKind,
    file: { buffer: Buffer; size: number } | undefined,
  ): Promise<CompanyProfileDto> {
    if (!file?.buffer?.length) throw new BadRequestException('Choose an image');
    if (file.size > LOGO_MAX_BYTES) throw new BadRequestException('The image can be up to 3 MB');
    const contentType = sniffImageType(file.buffer);
    if (!contentType) throw new BadRequestException('Use a PNG, JPEG or WebP image');
    this.storage.assertReady();
    await this.ensureDefaults(user.tenantId);
    const ext = contentType === 'image/png' ? 'png' : contentType === 'image/webp' ? 'webp' : 'jpg';
    const key = `${user.tenantId}/branding/${kind}-${randomUUID()}.${ext}`;
    await this.storage.put(key, file.buffer, contentType);
    await this.prisma.$transaction(async (tx) => {
      await tx.companyProfile.update({
        where: { tenantId: user.tenantId },
        data:
          kind === 'logo'
            ? { logoKey: key, logoType: contentType }
            : { letterheadKey: key, letterheadType: contentType },
      });
      await this.audit.record(
        {
          tenantId: user.tenantId,
          actorUserId: user.userId,
          action: `settings.${kind}_updated`,
          entityType: 'CompanyProfile',
          entityId: user.tenantId,
          data: toJson({ key }),
        },
        tx,
      );
    });
    return this.getProfile(user.tenantId);
  }

  /** Stops using the logo or letterhead on documents; the file stays in storage. */
  async clearLogo(user: CurrentUserContext, kind: LogoKind): Promise<CompanyProfileDto> {
    await this.ensureDefaults(user.tenantId);
    await this.prisma.$transaction(async (tx) => {
      await tx.companyProfile.update({
        where: { tenantId: user.tenantId },
        data:
          kind === 'logo'
            ? { logoKey: null, logoType: null }
            : { letterheadKey: null, letterheadType: null },
      });
      await this.audit.record(
        {
          tenantId: user.tenantId,
          actorUserId: user.userId,
          action: `settings.${kind}_removed`,
          entityType: 'CompanyProfile',
          entityId: user.tenantId,
        },
        tx,
      );
    });
    return this.getProfile(user.tenantId);
  }

  async updateProfile(
    user: CurrentUserContext,
    input: CompanyProfileInput,
  ): Promise<CompanyProfileDto> {
    const profile = await this.prisma.$transaction(async (tx) => {
      const before = await this.ensureDefaults(user.tenantId, tx);
      const updated = await tx.companyProfile.update({
        where: { tenantId: user.tenantId },
        data: profileData(input),
      });
      // The tenant's display name follows the company's legal name.
      await tx.tenant.update({ where: { id: user.tenantId }, data: { name: input.legalName } });
      await this.audit.record(
        {
          tenantId: user.tenantId,
          actorUserId: user.userId,
          action: 'settings.company_updated',
          entityType: 'CompanyProfile',
          entityId: user.tenantId,
          data: toJson({ before: toProfileDto(before), after: toProfileDto(updated) }),
        },
        tx,
      );
      return updated;
    });
    return this.getProfile(profile.tenantId);
  }

  /* ----- Form layouts ----- */

  async getFormLayouts(tenantId: string): Promise<FormLayoutsDto> {
    return resolveFormLayouts((await this.ensureDefaults(tenantId)).formLayouts);
  }

  async updateFormLayouts(
    user: CurrentUserContext,
    input: FormLayoutsInput,
  ): Promise<FormLayoutsDto> {
    await this.prisma.$transaction(async (tx) => {
      const before = await this.ensureDefaults(user.tenantId, tx);
      await tx.companyProfile.update({
        where: { tenantId: user.tenantId },
        data: { formLayouts: toJson(input) },
      });
      await this.audit.record(
        {
          tenantId: user.tenantId,
          actorUserId: user.userId,
          action: 'settings.form_layouts_updated',
          entityType: 'CompanyProfile',
          entityId: user.tenantId,
          data: toJson({ before: before.formLayouts ?? null, after: input }),
        },
        tx,
      );
    });
    return this.getFormLayouts(user.tenantId);
  }

  /* ----- Print designer ----- */

  async getPrintLayouts(tenantId: string): Promise<PrintLayoutsDto> {
    return resolvePrintLayouts((await this.ensureDefaults(tenantId)).printLayouts);
  }

  async updatePrintLayouts(
    user: CurrentUserContext,
    input: PrintLayoutsInput,
  ): Promise<PrintLayoutsDto> {
    await this.prisma.$transaction(async (tx) => {
      const before = await this.ensureDefaults(user.tenantId, tx);
      await tx.companyProfile.update({
        where: { tenantId: user.tenantId },
        data: { printLayouts: toJson(input) },
      });
      await this.audit.record(
        {
          tenantId: user.tenantId,
          actorUserId: user.userId,
          action: 'settings.print_layouts_updated',
          entityType: 'CompanyProfile',
          entityId: user.tenantId,
          data: toJson({ before: before.printLayouts ?? null, after: input }),
        },
        tx,
      );
    });
    return this.getPrintLayouts(user.tenantId);
  }

  /* ----- Marking stickers ----- */

  async getStickers(tenantId: string): Promise<StickerSettings> {
    return readStickerSettings((await this.ensureDefaults(tenantId)).stickerSettings);
  }

  async updateStickers(user: CurrentUserContext, input: StickerSettings): Promise<StickerSettings> {
    await this.prisma.$transaction(async (tx) => {
      const before = await this.ensureDefaults(user.tenantId, tx);
      await tx.companyProfile.update({
        where: { tenantId: user.tenantId },
        data: { stickerSettings: toJson(input) },
      });
      await this.audit.record(
        {
          tenantId: user.tenantId,
          actorUserId: user.userId,
          action: 'settings.stickers_updated',
          entityType: 'CompanyProfile',
          entityId: user.tenantId,
          data: toJson({ before: readStickerSettings(before.stickerSettings), after: input }),
        },
        tx,
      );
    });
    return this.getStickers(user.tenantId);
  }

  /* ----- Transport modes ----- */

  async listModes(tenantId: string): Promise<ModeSettingDto[]> {
    await this.ensureDefaults(tenantId);
    const modes = await this.prisma.modeSetting.findMany({ where: { tenantId } });
    return TRANSPORT_MODES.map((mode) => {
      const m = modes.find((row) => row.mode === mode);
      return m
        ? {
            mode,
            enabled: m.enabled,
            code: m.code,
            gstRateBps: m.gstRateBps,
            vehicleLabel: m.vehicleLabel,
            sacCode: m.sacCode,
          }
        : { mode, ...DEFAULT_MODE_SETTINGS[mode] };
    });
  }

  async updateMode(user: CurrentUserContext, input: ModeSettingInput): Promise<ModeSettingDto> {
    return this.prisma.$transaction(async (tx) => {
      await this.ensureDefaults(user.tenantId, tx);
      const key = { tenantId_mode: { tenantId: user.tenantId, mode: input.mode } };
      const before = await tx.modeSetting.findUnique({ where: key });
      const { mode, ...data } = input;
      const updated = await tx.modeSetting.upsert({
        where: key,
        update: data,
        create: { tenantId: user.tenantId, mode, ...data },
      });
      await this.audit.record(
        {
          tenantId: user.tenantId,
          actorUserId: user.userId,
          action: 'settings.mode_updated',
          entityType: 'ModeSetting',
          entityId: mode,
          data: toJson({ before, after: input }),
        },
        tx,
      );
      return {
        mode,
        enabled: updated.enabled,
        code: updated.code,
        gstRateBps: updated.gstRateBps,
        vehicleLabel: updated.vehicleLabel,
        sacCode: updated.sacCode,
      };
    });
  }

  /* ----- Charge types ----- */

  async listChargeTypes(tenantId: string): Promise<ChargeTypeDto[]> {
    await this.ensureDefaults(tenantId);
    return this.prisma.chargeType.findMany({
      where: { tenantId },
      orderBy: [{ sortOrder: 'asc' }, { name: 'asc' }],
      select: chargeTypeSelect,
    });
  }

  async createChargeType(user: CurrentUserContext, input: ChargeTypeInput): Promise<ChargeTypeDto> {
    try {
      const created = await this.prisma.chargeType.create({
        data: { tenantId: user.tenantId, ...chargeTypeData(input) },
        select: chargeTypeSelect,
      });
      await this.audit.record({
        tenantId: user.tenantId,
        actorUserId: user.userId,
        action: 'settings.charge_type_created',
        entityType: 'ChargeType',
        entityId: created.id,
        data: toJson(chargeTypeData(input)),
      });
      return created;
    } catch (error) {
      rethrowUnique(error, `A charge called "${input.name}" already exists`);
    }
  }

  async updateChargeType(
    user: CurrentUserContext,
    id: string,
    input: ChargeTypeInput,
  ): Promise<ChargeTypeDto> {
    try {
      return await this.prisma.$transaction(async (tx) => {
        const before = await tx.chargeType.findFirst({ where: { id, tenantId: user.tenantId } });
        if (!before) throw new NotFoundException('Charge type not found');
        const updated = await tx.chargeType.update({
          where: { id },
          data: chargeTypeData(input),
          select: chargeTypeSelect,
        });
        await this.audit.record(
          {
            tenantId: user.tenantId,
            actorUserId: user.userId,
            action: 'settings.charge_type_updated',
            entityType: 'ChargeType',
            entityId: id,
            data: {
              before: toJson({
                name: before.name,
                defaultAmountPaise: before.defaultAmountPaise,
                isActive: before.isActive,
                formula: before.formula,
                autoApply: before.autoApply,
                applyWhen: before.applyWhen,
              }),
              after: toJson(chargeTypeData(input)),
            },
          },
          tx,
        );
        return updated;
      });
    } catch (error) {
      rethrowUnique(error, `A charge called "${input.name}" already exists`);
    }
  }

  /* ----- Branches ----- */

  /** Branches, limited to the ones a branch-limited user may use. */
  async listBranches(tenantId: string, branchIds: readonly string[] = []): Promise<BranchDto[]> {
    const branches = await this.prisma.branch.findMany({
      where: { tenantId, ...(branchIds.length ? { id: { in: [...branchIds] } } : {}) },
      orderBy: { code: 'asc' },
    });
    return branches.map(toBranchDto);
  }

  async getBranch(tenantId: string, id: string): Promise<BranchDto> {
    const branch = await this.prisma.branch.findFirst({ where: { id, tenantId } });
    if (!branch) throw new NotFoundException('Branch not found');
    return toBranchDto(branch);
  }

  async createBranch(user: CurrentUserContext, input: BranchInput): Promise<BranchDto> {
    // The company's plan may limit how many branches it has (decision 0072).
    await this.plans.assertCanAdd(this.prisma, user.tenantId, 'branches');
    try {
      const branch = await this.prisma.branch.create({
        data: { tenantId: user.tenantId, ...branchData(input) },
      });
      await this.audit.record({
        tenantId: user.tenantId,
        actorUserId: user.userId,
        action: 'branch.created',
        entityType: 'Branch',
        entityId: branch.id,
        data: branchData(input),
      });
      return toBranchDto(branch);
    } catch (error) {
      rethrowUnique(error, `Branch code ${input.code} already exists`);
    }
  }

  async updateBranch(user: CurrentUserContext, id: string, input: BranchInput): Promise<BranchDto> {
    try {
      return await this.prisma.$transaction(async (tx) => {
        const before = await tx.branch.findFirst({ where: { id, tenantId: user.tenantId } });
        if (!before) throw new NotFoundException('Branch not found');
        const updated = await tx.branch.update({ where: { id }, data: branchData(input) });
        await this.audit.record(
          {
            tenantId: user.tenantId,
            actorUserId: user.userId,
            action: 'branch.updated',
            entityType: 'Branch',
            entityId: id,
            data: toJson({ before: toBranchDto(before), after: toBranchDto(updated) }),
          },
          tx,
        );
        return toBranchDto(updated);
      });
    } catch (error) {
      rethrowUnique(error, `Branch code ${input.code} already exists`);
    }
  }
}
