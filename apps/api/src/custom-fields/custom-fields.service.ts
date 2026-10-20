import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import {
  applyCustomFields,
  type CustomFieldDto,
  type CustomFieldEntity,
  type CustomFieldInput,
  type CustomValues,
  type FormulaScope,
  formulaProblem,
  knownNames,
  type StoredCustomValues,
} from '@railivo/shared';
import { AuditService, toJson } from '../audit/audit.service';
import type { CurrentUserContext } from '../auth/auth.types';
import type { CustomField, Prisma } from '../generated/prisma/client';
import { rethrowUnique } from '../masters/mappers';
import { PrismaService } from '../prisma/prisma.service';

type Db = Prisma.TransactionClient;

function toDto(f: CustomField): CustomFieldDto {
  return {
    id: f.id,
    entity: f.entity as CustomFieldEntity,
    key: f.key,
    label: f.label,
    type: f.type as CustomFieldDto['type'],
    options: f.options,
    required: f.required,
    helpText: f.helpText ?? undefined,
    defaultValue: f.defaultValue ?? undefined,
    showWhen: f.showWhen ?? undefined,
    requiredWhen: f.requiredWhen ?? undefined,
    formula: f.formula ?? undefined,
    formulaFormat: f.formulaFormat as CustomFieldDto['formulaFormat'],
    showOnForm: f.showOnForm,
    showOnDetail: f.showOnDetail,
    showOnPrint: f.showOnPrint,
    showOnReport: f.showOnReport,
    isActive: f.isActive,
    sortOrder: f.sortOrder,
  };
}

/** Stored custom values as read from the database (always an object). */
export function storedValues(json: unknown): StoredCustomValues {
  return json && typeof json === 'object' && !Array.isArray(json)
    ? (json as StoredCustomValues)
    : {};
}

/** Custom fields per company and record type (docs/PLAN.md 9d). */
@Injectable()
export class CustomFieldsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
  ) {}

  async list(
    tenantId: string,
    entity?: CustomFieldEntity,
    db: Db = this.prisma,
  ): Promise<CustomFieldDto[]> {
    const rows = await db.customField.findMany({
      where: { tenantId, ...(entity ? { entity } : {}) },
      orderBy: [{ entity: 'asc' }, { sortOrder: 'asc' }, { createdAt: 'asc' }],
    });
    return rows.map(toDto);
  }

  async create(user: CurrentUserContext, input: CustomFieldInput): Promise<CustomFieldDto> {
    await this.checkFormulas(user.tenantId, input, null);
    try {
      const row = await this.prisma.customField.create({
        data: {
          tenantId: user.tenantId,
          ...this.data(input),
          key: input.key,
          entity: input.entity,
        },
      });
      await this.record(user, 'custom_field.created', row.id, input);
      return toDto(row);
    } catch (error) {
      rethrowUnique(error, 'There is already a field with this key for these records');
    }
  }

  async update(
    user: CurrentUserContext,
    id: string,
    input: CustomFieldInput,
  ): Promise<CustomFieldDto> {
    const before = await this.prisma.customField.findFirst({
      where: { id, tenantId: user.tenantId },
    });
    if (!before) throw new NotFoundException('Field not found');
    if (before.key !== input.key || before.entity !== input.entity) {
      throw new BadRequestException(
        'The key and record type of a field cannot change; values are saved under them',
      );
    }
    await this.checkFormulas(user.tenantId, input, id);
    const row = await this.prisma.customField.update({ where: { id }, data: this.data(input) });
    await this.record(user, 'custom_field.updated', id, { before: toDto(before), after: input });
    return toDto(row);
  }

  /** Removes a field from forms. Values already saved on records are kept, unseen. */
  async remove(user: CurrentUserContext, id: string): Promise<void> {
    const row = await this.prisma.customField.findFirst({ where: { id, tenantId: user.tenantId } });
    if (!row) throw new NotFoundException('Field not found');
    await this.prisma.customField.delete({ where: { id } });
    await this.record(user, 'custom_field.deleted', id, { key: row.key, entity: row.entity });
  }

  /**
   * Checks a record's custom values against the company's fields and returns what to store.
   * Problems come back as field errors the forms already show.
   */
  async apply(
    tenantId: string,
    entity: CustomFieldEntity,
    raw: CustomValues | undefined,
    builtIns: FormulaScope,
    db: Db = this.prisma,
  ): Promise<StoredCustomValues> {
    const defs = await this.list(tenantId, entity, db);
    if (!defs.length) return {};
    const { values, errors } = applyCustomFields(defs, raw ?? {}, builtIns);
    const issues = Object.entries(errors).map(([path, message]) => ({ path, message }));
    if (issues.length) throw new BadRequestException({ message: 'Validation failed', issues });
    return values;
  }

  private data(input: CustomFieldInput) {
    return {
      label: input.label,
      type: input.type,
      options: input.options,
      required: input.required,
      helpText: input.helpText ?? null,
      defaultValue: input.defaultValue ?? null,
      showWhen: input.showWhen ?? null,
      requiredWhen: input.requiredWhen ?? null,
      formula: input.type === 'FORMULA' ? (input.formula ?? null) : null,
      formulaFormat: input.formulaFormat,
      showOnForm: input.type === 'FORMULA' ? false : input.showOnForm,
      showOnDetail: input.showOnDetail,
      showOnPrint: input.showOnPrint,
      showOnReport: input.showOnReport,
      isActive: input.isActive,
      sortOrder: input.sortOrder,
    };
  }

  /** Formulas and conditions may use the record's own fields and the company's other fields. */
  private async checkFormulas(tenantId: string, input: CustomFieldInput, id: string | null) {
    const others = (await this.list(tenantId, input.entity))
      .filter((f) => f.id !== id)
      .map((f) => f.key);
    const known = knownNames(input.entity, others);
    const issues: { path: string; message: string }[] = [];
    for (const [path, src] of [
      ['formula', input.type === 'FORMULA' ? input.formula : undefined],
      ['showWhen', input.showWhen],
      ['requiredWhen', input.requiredWhen],
    ] as const) {
      if (!src) continue;
      const problem = formulaProblem(
        src,
        known.filter((k) => k !== input.key),
      );
      if (problem) issues.push({ path, message: problem });
    }
    if (issues.length) throw new BadRequestException({ message: 'Validation failed', issues });
  }

  private async record(user: CurrentUserContext, action: string, id: string, data: unknown) {
    await this.audit.record({
      tenantId: user.tenantId,
      actorUserId: user.userId,
      action,
      entityType: 'CustomField',
      entityId: id,
      data: toJson(data),
    });
  }
}
