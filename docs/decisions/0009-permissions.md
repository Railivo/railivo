# 0009: Permissions (roles, levels, branch limits)

Date: 2026-10-19 · Status: accepted

## Decision

- **Two layers.** The account type stored on the user (`User.roles`: super admin, office staff, agent, station staff) decides *where* someone logs in: the admin panel or the agent area. An editable **access role** (`AccessRole`) decides *what* they can do there. Routes check the first with `@Roles(...)` and the second with `@Can('area:LEVEL')`.
- **Areas and levels** are defined once in `packages/shared/src/permissions.ts`: None / View / Edit / Full per area, each level including the ones below, and only the levels that mean something per area (e.g. audit is None or Full). The web and the API use the same `can()`.
- **Standard roles** (Admin, Operations, Accounts, Agent, Station staff) are created for every tenant on first use and can be edited, not deleted. Accounts from before roles were editable are linked to the matching standard role at their next login, so nothing changes for them. Operations keeps what it could do before (including deleting leases).
- **Per-user overrides** (`User.permissionOverrides`) change single areas on top of the role; setting them needs full access to users.
- **Branch limits** (`User.branchIds`, empty = all) filter bilties, loads, tasks and the branch list, and stop creating anything in other branches. Agents are limited by their stations instead.
- **Permissions travel in the access token** (`perms`, `br`), worked out at login and refresh. Any change to a user's access, or to a role, ends the affected sessions so the new access applies at once; tokens issued before this change are refused (401) and renewed automatically.
- **Nobody can give more than they have:** not through a role, an override, a branch or by assigning a role. Nobody can change their own access or their own role's permissions; super admins are managed only by super admins, and there is always an active super admin. Every role and access change is audited.
- **Reading reference data:** people who create bilties or loads can read the stations, agents, parties and rates those forms need, even without View on those areas.

## Follow-ups

- Reports and the audit-log screen (3E) use the `reports` and `audit` areas.
- Deliveries and To Pay (3D) use the `deliveries` area, with "deliver without OTP" and remittances at Full.
