import { ROLE_LABELS, type UserDto } from '@railivo/shared';
import type { Metadata } from 'next';
import Link from 'next/link';
import { Badge, LinkButton, NoPermission, PageHeader, Table, Td, Th } from '@/components/ui';
import { adminFetch } from '@/lib/admin';
import { canEditSettings } from '../settings-editor';

export const metadata: Metadata = { title: 'Users' };

export default async function UsersPage() {
  if (!(await canEditSettings())) {
    return (
      <>
        <PageHeader title="Users" />
        <NoPermission>Only admins can manage users.</NoPermission>
      </>
    );
  }
  const users = await adminFetch<UserDto[]>('/users');
  return (
    <div className="max-w-5xl">
      <PageHeader
        title="Users"
        description="Staff and agent logins. Agents only see bilties at their own stations."
        actions={<LinkButton href="/admin/settings/users/new">Add user</LinkButton>}
      />
      <Table>
        <thead>
          <tr>
            <Th>Name</Th>
            <Th>Roles</Th>
            <Th>Agent</Th>
            <Th>Last login</Th>
            <Th>Status</Th>
            <Th />
          </tr>
        </thead>
        <tbody>
          {users.map((u) => (
            <tr key={u.id}>
              <Td>
                <p className="font-medium text-slate-900">{u.name}</p>
                <p className="text-xs text-slate-500">{u.email}</p>
              </Td>
              <Td>{u.roles.map((r) => ROLE_LABELS[r]).join(', ')}</Td>
              <Td>{u.agent?.name ?? '–'}</Td>
              <Td className="whitespace-nowrap">
                {u.lastLoginAt ? new Date(u.lastLoginAt).toLocaleString('en-IN') : 'Never'}
              </Td>
              <Td>
                {!u.isActive ? (
                  <Badge>Inactive</Badge>
                ) : u.mustChangePassword ? (
                  <Badge tone="amber">Must set password</Badge>
                ) : (
                  <Badge tone="green">Active</Badge>
                )}
              </Td>
              <Td className="text-right">
                <Link
                  href={`/admin/settings/users/${u.id}`}
                  className="font-medium text-brand-700 hover:underline"
                >
                  Edit
                </Link>
              </Td>
            </tr>
          ))}
        </tbody>
      </Table>
    </div>
  );
}
