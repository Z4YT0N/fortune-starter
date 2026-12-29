import { IconAdjustments, IconHistory, IconSettings, IconUserCog } from '@tabler/icons-react';
import { modules } from '@/modules';
import type { NavItem, PermissionDefinition } from './types';

/** Permissions of the platform itself. */
const core: PermissionDefinition[] = [
  { key: 'members.read' },
  { key: 'members.manage', requires: ['members.read'] },
  { key: 'roles.manage', requires: ['members.read'] },
  { key: 'settings.manage' },
  { key: 'audit.read' },
  { key: 'jobs.manage' }
];

export const permissions: PermissionDefinition[] = [...modules.flatMap((module) => module.permissions), ...core];
export const permissionKeys = permissions.map((permission) => permission.key);
const byKey = new Map(permissions.map((permission) => [permission.key, permission]));

/** Adds everything the chosen permissions depend on, and drops keys the code no longer knows. */
export function withRequirements(keys: Iterable<string>): string[] {
  const result = new Set<string>();
  const visit = (key: string) => {
    const definition = byKey.get(key);
    if (!definition || result.has(key)) return;
    result.add(key);
    definition.requires?.forEach(visit);
  };
  for (const key of keys) visit(key);
  return permissionKeys.filter((key) => result.has(key));
}

/** Rows of the permission matrix: `invoices` with its verbs. */
export const permissionAreas = [...Map.groupBy(permissions, (permission) => permission.key.split('.')[0]).entries()].map(
  ([area, items]) => ({ area, permissions: items })
);

const admin: NavItem[] = [
  { href: '/team', label: 'team.nav', icon: IconUserCog, permission: 'members.read', group: 'admin' },
  { href: '/settings', label: 'settings.nav', icon: IconSettings, permission: 'settings.manage', group: 'admin' },
  { href: '/audit', label: 'audit.nav', icon: IconHistory, permission: 'audit.read', group: 'admin' },
  { href: '/jobs', label: 'jobs.nav', icon: IconAdjustments, permission: 'jobs.manage', group: 'admin' }
];

export const navigation: NavItem[] = [...modules.flatMap((module) => module.nav), ...admin];
