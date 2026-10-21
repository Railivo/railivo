import type { AccessRoleDto, WorkflowRuleDto, WorkflowStepDto } from '@railivo/shared';
import type { Metadata } from 'next';
import { Card, PageHeader } from '@/components/ui';
import { adminFetch } from '@/lib/admin';
import { customFieldsFor } from '@/lib/custom-fields';
import { userCan } from '@/lib/session';
import { canEditSettings } from '../settings-editor';
import { WorkflowFieldList, WorkflowRuleForm, WorkflowStepForm } from './workflow-forms';

export const metadata: Metadata = { title: 'Workflow' };

export default async function WorkflowPage() {
  const [rules, steps, fields, canEdit, canSeeRoles] = await Promise.all([
    adminFetch<WorkflowRuleDto[]>('/workflow/rules'),
    adminFetch<WorkflowStepDto[]>('/workflow/steps'),
    customFieldsFor('BILTY'),
    canEditSettings(),
    userCan('users', 'VIEW'),
  ]);
  const roles = canSeeRoles
    ? (await adminFetch<AccessRoleDto[]>('/roles')).map((r) => ({ id: r.id, name: r.name }))
    : [];
  return (
    <div className="max-w-4xl space-y-6">
      <PageHeader
        title="Workflow"
        description="What each step of a bilty needs before it can happen, in your company: a field filled in (e.g. the PWB number before loading), a checklist to tick, or only certain roles. Sub-steps are your own steps inside a status, like Packed or Weighed. The status sequence itself stays the same."
      />
      <section className="space-y-2">
        <h2 className="font-semibold text-slate-900">Rules</h2>
        <Card>
          {rules.length === 0 ? (
            <p className="border-b border-slate-100 px-4 py-3 text-sm text-slate-500">
              No rules yet: every step goes ahead as normal.
            </p>
          ) : null}
          {rules.map((rule) => (
            <WorkflowRuleForm
              key={`${rule.id}-${rule.name}-${rule.isActive}`}
              rule={rule}
              roles={roles}
              canEdit={canEdit}
            />
          ))}
          {canEdit ? <WorkflowRuleForm key={`new-${rules.length}`} roles={roles} canEdit /> : null}
        </Card>
        <WorkflowFieldList customKeys={fields.map((f) => f.key)} />
      </section>
      <section className="space-y-2">
        <h2 className="font-semibold text-slate-900">Sub-steps</h2>
        <p className="text-sm text-slate-500">
          Shown on the bilty page while it is in that status, to mark done. Each is recorded in the
          bilty’s history, once per visit to the status.
        </p>
        <Card>
          {steps.map((step) => (
            <WorkflowStepForm key={`${step.id}-${step.name}`} step={step} canEdit={canEdit} />
          ))}
          {canEdit ? <WorkflowStepForm key={`new-${steps.length}`} canEdit /> : null}
        </Card>
      </section>
    </div>
  );
}
