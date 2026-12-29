import { getTranslations } from 'next-intl/server';
import { Panel } from '@/components/page';
import { withOrg, type Context } from '@/core/context/context';
import { listNumbering } from '@/core/documents/numbering';
import { documentSettings } from '@/core/documents/settings';
import { listTaxRates } from '@/core/documents/tax-rates';
import { readSettings } from '@/core/settings/settings';
import { todayIn } from '@/lib/dates';
import { DocumentSettingsForm } from './document-settings-form';
import { LogoPanel } from './logo-panel';
import { NumberingForm } from './numbering-form';
import { OrganisationForm } from './organisation-form';
import { TaxRates } from './tax-rates';

export function OrganisationSection({ ctx }: { ctx: Context }) {
  const { name, nameEn, vatNumber, crNumber, buildingNo, street, district, city, postalCode, country, phone, email, website } = ctx.org;
  return (
    <>
      <LogoPanel orgId={ctx.org.id} logoFileId={ctx.org.logoFileId} />
      <OrganisationForm values={{ name, nameEn, vatNumber, crNumber, buildingNo, street, district, city, postalCode, country, phone, email, website }} />
    </>
  );
}

export async function DocumentsSection({ ctx }: { ctx: Context }) {
  const t = await getTranslations('settings');
  const { settings, numbering } = await withOrg(ctx, async (tx) => ({
    settings: await readSettings(tx, ctx.org.id, documentSettings),
    numbering: await listNumbering(tx)
  }));
  const year = todayIn(ctx.org.timezone).slice(0, 4);
  return (
    <>
      <DocumentSettingsForm values={settings} />
      {numbering.length > 0 && (
        <Panel title={t('numbering')}>
          <p className='mb-4 text-muted-foreground'>{t('numberingHint')}</p>
          <div className='space-y-4 divide-y [&>*:not(:last-child)]:pb-4'>
            {numbering.map((item) => (
              <NumberingForm key={`${item.kind}${item.prefix}${item.withYear}${item.padding}`} numbering={item} year={year} />
            ))}
          </div>
        </Panel>
      )}
    </>
  );
}

export async function TaxesSection({ ctx }: { ctx: Context }) {
  return <TaxRates rates={await withOrg(ctx, (tx) => listTaxRates(tx))} />;
}
