/** A permission the code knows about. The catalogue is assembled in `src/modules/index.ts`. */
export type PermissionDefinition = {
  /** `<area>.<verb>`, for example `invoices.issue`. Stored in the database: never rename one in place. */
  key: string;
  /** Permissions this one is useless without. Granted together with it. */
  requires?: readonly string[];
};
