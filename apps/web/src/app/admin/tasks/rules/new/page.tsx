import type { Metadata } from 'next';
import { PageHeader } from '@/components/ui';
import { loadRuleFormData } from '../form-data';
import { RuleForm } from '../rule-form';

export const metadata: Metadata = { title: 'New task rule' };

export default async function NewRulePage() {
  const data = await loadRuleFormData();
  return (
    <>
      <PageHeader
        title="New task rule"
        back={{ href: '/admin/tasks/rules', label: 'Task rules' }}
      />
      <RuleForm {...data} />
    </>
  );
}
