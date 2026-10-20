import { describe, expect, it } from 'vitest';
import {
  DEFAULT_TASK_RULES,
  nextDue,
  TASK_TRIGGERS,
  taskRuleInputSchema,
  taskTitle,
} from './tasks';

describe('repeating tasks', () => {
  it('moves the due date by a day, a week or a month', () => {
    const from = new Date('2026-01-31T04:30:00Z');
    expect(nextDue('DAILY', from)?.toISOString()).toBe('2026-02-01T04:30:00.000Z');
    expect(nextDue('WEEKLY', from)?.toISOString()).toBe('2026-02-07T04:30:00.000Z');
    expect(nextDue('MONTHLY', new Date('2026-03-15T04:30:00Z'))?.toISOString()).toBe(
      '2026-04-15T04:30:00.000Z',
    );
    expect(nextDue('NONE', from)).toBeNull();
  });
});

describe('task rules', () => {
  it('fills the record into the title', () => {
    expect(taskTitle(TASK_TRIGGERS.LOAD_NEEDS_TRAIN.title, 'NL/RJT/LOAD/26-27/0001')).toBe(
      'Enter train number for NL/RJT/LOAD/26-27/0001',
    );
  });

  it('accepts a rule with defaults for anything left out', () => {
    const rule = taskRuleInputSchema.parse({ name: 'Train numbers', trigger: 'LOAD_NEEDS_TRAIN' });
    expect(rule).toMatchObject({ enabled: true, dueInHours: 4, priority: 'NORMAL' });
    expect(rule.conditions).toEqual({
      minAgeHours: 0,
      branchIds: [],
      modes: [],
      paymentTypes: [],
      minAmountPaise: 0,
    });
    expect(taskRuleInputSchema.safeParse({ name: 'X', trigger: 'NOT_A_TRIGGER' }).success).toBe(
      false,
    );
  });

  it('starts every company with a rule for each built-in task list', () => {
    expect(new Set(DEFAULT_TASK_RULES.map((r) => r.trigger)).size).toBe(
      Object.keys(TASK_TRIGGERS).length,
    );
  });
});
