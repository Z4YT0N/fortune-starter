import { getTranslations } from 'next-intl/server';
import { PageHeader } from '@/components/page';
import { NewRole, RoleMatrix } from '@/components/team/role-matrix';
import { definePage } from '@/core/context/define-page';
import { listRoles } from '@/core/organisations/queries';

export default definePage({ permission: 'members.read' }, async ({ ctx }) => {
  const t = await getTranslations('team');
  const roles = await listRoles(ctx);
  const canManage = ctx.can('roles.manage');
  return (
    <>
      <PageHeader title={t('roles')}>{canManage && <NewRole />}</PageHeader>
      <RoleMatrix
        // Fresh state whenever the saved roles change.
        key={JSON.stringify(roles)}
        roles={roles}
        held={ctx.permissions}
        canManage={canManage}
      />
    </>
  );
});
