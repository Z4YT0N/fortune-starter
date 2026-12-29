import { getTranslations } from 'next-intl/server';
import { AuditTable } from '@/components/audit-table';
import { PageHeader } from '@/components/page';
import { auditList } from '@/core/audit/list';
import { definePage } from '@/core/context/define-page';
import { loadList } from '@/core/lists/define-list';
import { listMembers } from '@/core/organisations/queries';
import { listViews } from '@/core/saved-views/queries';

export default definePage({ permission: 'audit.read' }, async ({ ctx, search }) => {
  const [t, data, views, members] = await Promise.all([
    getTranslations('audit'),
    loadList(ctx, auditList, search),
    listViews(ctx, 'audit'),
    ctx.can('members.read') ? listMembers(ctx) : []
  ]);
  return (
    <>
      <PageHeader title={t('title')} />
      <AuditTable data={data} views={views} people={members.map((member) => ({ value: member.userId, label: member.name }))} />
    </>
  );
});
