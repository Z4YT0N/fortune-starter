import { notFound } from 'next/navigation';
import { DocumentsSection, OrganisationSection, TaxesSection } from '@/components/settings/sections';
import { definePage } from '@/core/context/define-page';
import { moduleServers } from '@/modules/server';

/** The platform's own sections come first; each module can add its own. */
export default definePage({ permission: 'settings.manage' }, ({ ctx, params }) => {
  switch (params.section) {
    case 'organisation':
      return <OrganisationSection ctx={ctx} />;
    case 'documents':
      return <DocumentsSection ctx={ctx} />;
    case 'taxes':
      return <TaxesSection ctx={ctx} />;
  }
  const section = moduleServers.flatMap((module) => module.settings ?? []).find((item) => item.key === params.section);
  if (!section) notFound();
  const Section = section.render;
  return <Section ctx={ctx} />;
});
