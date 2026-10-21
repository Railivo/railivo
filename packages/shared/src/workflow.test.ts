import { describe, expect, it } from 'vitest';
import {
  checklistValues,
  workflowFormulaProblem,
  workflowProblem,
  workflowRuleInputSchema,
} from './workflow';

const ID = '01a15afd-a1ba-77e3-be66-bf2b3ea84681';
const ROLE = '01a15afd-a1ba-77e3-be66-bf2b3ea84682';
const rule = (r: Record<string, unknown>) => ({
  id: ID,
  name: 'Rule',
  appliesTo: 'ANY' as const,
  when: null,
  require: null,
  message: null,
  checklist: [] as string[],
  roleIds: [] as string[],
  isActive: true,
  ...r,
});
const ctx = (scope: Record<string, unknown>, extra: Record<string, unknown> = {}) => ({
  scope: scope as Record<string, string | number | null>,
  source: 'OFFICE' as const,
  roleId: null,
  superAdmin: false,
  confirmed: [] as string[],
  ...extra,
});

describe('workflow rules', () => {
  it('requires what the company asks, with its message', () => {
    const pwb = rule({
      name: 'PWB',
      require: "pwb_number != ''",
      message: 'Loaded needs the PWB number',
    });
    expect(workflowProblem([pwb], ctx({ pwb_number: '' }))).toBe('Loaded needs the PWB number');
    expect(workflowProblem([pwb], ctx({ pwb_number: 'PWB123' }))).toBeNull();
  });

  it('applies only when its condition holds, and to the office or agents as set', () => {
    const rail = rule({
      when: "mode = 'RAIL'",
      require: "train_number != ''",
      message: 'Train needed',
    });
    expect(workflowProblem([rail], ctx({ mode: 'ROAD', train_number: '' }))).toBeNull();
    expect(workflowProblem([rail], ctx({ mode: 'RAIL', train_number: '' }))).toBe('Train needed');
    const agents = rule({
      appliesTo: 'AGENT',
      require: 'pod_photos > 0',
      message: 'Take a POD photo',
    });
    expect(workflowProblem([agents], ctx({ pod_photos: 0 }))).toBeNull();
    expect(workflowProblem([agents], ctx({ pod_photos: 0 }, { source: 'AGENT' }))).toBe(
      'Take a POD photo',
    );
  });

  it('needs every checklist item ticked, and the right role', () => {
    const list = rule({ name: 'Seal', checklist: ['Seal checked', 'Count matches'] });
    expect(workflowProblem([list], ctx({}))).toMatch(/tick the checklist/);
    expect(workflowProblem([list], ctx({}, { confirmed: [`${ID}:0`] }))).toMatch(/tick/);
    expect(
      workflowProblem([list], ctx({}, { confirmed: checklistValues(ID, ['a', 'b']) })),
    ).toBeNull();
    const role = rule({ name: 'Managers', roleIds: [ROLE] });
    expect(workflowProblem([role], ctx({}))).toMatch(/your role/);
    expect(workflowProblem([role], ctx({}, { roleId: ROLE }))).toBeNull();
    expect(workflowProblem([role], ctx({}, { superAdmin: true }))).toBeNull();
    expect(workflowProblem([{ ...role, isActive: false }], ctx({}))).toBeNull();
  });

  it('checks rules when they are saved', () => {
    expect(workflowFormulaProblem("pwb_numbr != ''")).toMatch(/Unknown field: pwb_numbr/);
    expect(workflowFormulaProblem('cf_seal > 0', ['cf_seal'])).toBeNull();
    const base = { name: 'PWB', toStatus: 'HANDED_TO_RAIL' };
    expect(
      workflowRuleInputSchema.safeParse({ ...base, require: "pwb_number != ''" }).success,
    ).toBe(false);
    expect(workflowRuleInputSchema.safeParse(base).success).toBe(false);
    expect(
      workflowRuleInputSchema.safeParse({
        ...base,
        require: "pwb_number != ''",
        message: 'Enter the PWB',
      }).success,
    ).toBe(true);
  });
});
