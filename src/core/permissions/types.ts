import type { TablerIcon } from '@tabler/icons-react';

/** A permission the code knows about. */
export type PermissionDefinition = {
  /** `<area>.<verb>`, for example `invoices.issue`. Stored in the database: never rename one in place. */
  key: string;
  /** Permissions this one is useless without. Granting it grants them too. */
  requires?: readonly string[];
};

export type NavItem = {
  href: string;
  /** Message key: `<module>.nav.<label>`. */
  label: string;
  icon: TablerIcon;
  permission: string;
  group: 'sales' | 'finance' | 'admin';
};

/** What a module tells the rest of the app about itself. Safe to import in the browser. */
export type ModuleManifest = {
  key: string;
  /** Modules this one cannot work without. `pnpm kit remove` refuses to break them. */
  requires?: readonly string[];
  /** Folders under `src/app` that belong to this module and leave with it. */
  routes: readonly string[];
  permissions: readonly PermissionDefinition[];
  nav: readonly NavItem[];
};
