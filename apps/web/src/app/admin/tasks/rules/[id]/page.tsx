import type { TaskRuleDto } from '@railivo/shared';
import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { PageHeader } from '@/components/ui';
import { adminFetch } from '@/lib/admin';
import { loadRuleFormData } from '../form-data';
import { RuleForm } from '../rule-form';

export const metadata: Metadata = { title: 'Task rule' };

export default async function RulePage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const [rules, data] = await Promise.all([
    adminFetch<TaskRuleDto[]>('/task-rules'),
    loadRuleFormData(),
  ]);
  const rule = rules.find((r) => r.id === id);
  if (!rule) notFound();
  return (
    <>
      <PageHeader title={rule.name} back={{ href: '/admin/tasks/rules', label: 'Task rules' }} />
      <RuleForm rule={rule} {...data} />
    </>
  );
}
