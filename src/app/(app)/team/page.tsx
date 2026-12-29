import { IconShieldCheck } from '@tabler/icons-react';
import { getTranslations } from 'next-intl/server';
import { PageHeader, Panel } from '@/components/page';
import { Status } from '@/components/status';
import { InvitationActions, InviteSheet, MemberActions } from '@/components/team/member-actions';
import { Day, Ltr, Name } from '@/components/values';
import { definePage } from '@/core/context/define-page';
import { listMembers, listPendingInvitations, listRoles } from '@/core/organisations/queries';
import { todayIn } from '@/lib/dates';
import { localName } from '@/lib/text';

export default definePage({ permission: 'members.read' }, async ({ ctx }) => {
  const t = await getTranslations('team');
  const canManage = ctx.can('members.manage');
  const [members, roles, invitations] = await Promise.all([listMembers(ctx), listRoles(ctx), canManage ? listPendingInvitations(ctx) : []]);
  // Only roles within the person's own reach: the server and the database refuse the others.
  const reachable = roles.filter((role) => (role.isOwner ? ctx.member.isOwner : role.permissions.every(ctx.can)));
  const options = reachable.map((role) => ({ value: role.id, label: localName(role, ctx.locale) }));
  const roleName = (row: { roleName: string; roleNameEn: string | null }) => localName({ name: row.roleName, nameEn: row.roleNameEn }, ctx.locale);
  return (
    <>
      <PageHeader title={t('members')}>{canManage && <InviteSheet roles={options} />}</PageHeader>
      <Panel flush>
        <ul>
          {members.map((member) => {
            const self = member.userId === ctx.user.id;
            const inReach = reachable.some((role) => role.id === member.roleId);
            return (
              <li
                key={member.id}
                className='grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-4 gap-y-0.5 border-b px-4 py-2.5 last:border-0 md:grid-cols-[minmax(0,1fr)_10rem_7rem_7rem_2.5rem]'
              >
                <div className='min-w-0'>
                  <p className='flex items-center gap-1.5 font-medium'>
                    <Name className='truncate'>{member.name}</Name>
                    {self && <span className='text-sm font-normal text-muted-foreground'>({t('you')})</span>}
                    {member.twoFactorEnabled && <IconShieldCheck className='size-4 shrink-0 text-success' role='img' aria-label={t('twoFactorOn')} />}
                  </p>
                  <Ltr className='block truncate text-sm text-muted-foreground rtl:text-right'>{member.email}</Ltr>
                </div>
                <span className='max-md:order-3 max-md:text-sm max-md:text-muted-foreground'>{roleName(member)}</span>
                <span className='max-md:order-4'>
                  <Status tone={member.status === 'active' ? 'success' : 'neutral'}>{t(member.status)}</Status>
                </span>
                <span className='hidden text-muted-foreground md:block'>
                  <Day value={todayIn(ctx.org.timezone, member.createdAt)} />
                </span>
                <span className='justify-self-end'>
                  {canManage && !self && inReach && (
                    <MemberActions member={{ id: member.id, name: member.name, roleId: member.roleId, status: member.status }} roles={options} />
                  )}
                </span>
              </li>
            );
          })}
        </ul>
      </Panel>
      {invitations.length > 0 && (
        <Panel title={t('pending')} flush className='mt-4'>
          <ul>
            {invitations.map((invitation) => (
              <li key={invitation.id} className='flex flex-wrap items-center gap-x-6 gap-y-1 border-b px-4 py-2.5 last:border-0'>
                <div className='min-w-0 flex-1'>
                  <Name className='block truncate font-medium'>{invitation.name}</Name>
                  <Ltr className='block truncate text-sm text-muted-foreground rtl:text-right'>{invitation.email}</Ltr>
                </div>
                <span>{roleName(invitation)}</span>
                <span className='text-sm text-muted-foreground'>
                  {invitation.expired ? (
                    <Status tone='warning'>{t('expired')}</Status>
                  ) : (
                    <>
                      {t('expires')} <Day value={todayIn(ctx.org.timezone, invitation.expiresAt)} />
                    </>
                  )}
                </span>
                <InvitationActions id={invitation.id} />
              </li>
            ))}
          </ul>
        </Panel>
      )}
    </>
  );
});
