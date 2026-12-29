import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { appConfig } from '@/config/app';
import { PROGRAMMING_ERRORS } from '@/core/errors';
import { loadMessages } from '@/i18n/messages';
import { navigation, permissions } from '@/core/permissions/catalogue';

type Tree = { [key: string]: Tree | string | string[] };
const flatten = (tree: Tree, prefix = ''): Record<string, string> =>
  Object.assign(
    {},
    ...Object.entries(tree).map(([key, value]) =>
      typeof value === 'string' ? { [prefix + key]: value } : Array.isArray(value) ? { [prefix + key]: value.join() } : flatten(value, `${prefix}${key}.`)
    )
  );
const all = Object.fromEntries(await Promise.all(appConfig.locales.map(async (locale) => [locale, flatten((await loadMessages(locale)) as unknown as Tree)])));
const first = all[appConfig.locales[0]];

const code = ['src', 'scripts'].flatMap((folder) =>
  readdirSync(folder, { recursive: true, encoding: 'utf8' })
    .filter((file) => /\.(tsx?|sql)$/.test(file))
    .map((file) => readFileSync(path.join(folder, file), 'utf8'))
);
const used = (pattern: RegExp) => [...new Set(code.flatMap((text) => [...text.matchAll(pattern)].map((match) => match[1])))].toSorted();
const missing = (keys: string[]) => keys.filter((key) => !(key in first));

describe('interface texts', () => {
  it.each(appConfig.locales)('%s has the same keys and the same placeholders as the first language', (locale) => {
    expect(Object.keys(all[locale]).toSorted()).toEqual(Object.keys(first).toSorted());
    const names = (text: string) => [...new Set([...text.matchAll(/(?<!(?:other|one|two|few|many|=\d) )\{(\w+)[,}]/g)].map((match) => match[1]))].toSorted();
    for (const key of Object.keys(first)) expect({ key, names: names(all[locale][key]) }).toEqual({ key, names: names(first[key]) });
  });

  it('exist for every permission and menu item', () => {
    expect(missing(permissions.flatMap(({ key }) => [`permissions.areas.${key.split('.')[0]}`, `permissions.verbs.${key.split('.')[1]}`]))).toEqual([]);
    expect(missing(navigation.map((item) => item.label))).toEqual([]);
  });

  it('exist for every error the code or the database can raise', () => {
    expect(
      missing(
        [...used(/new AppError\(\s*['`](\w+)['`]/g), ...used(/app\.fail\('(\w+)'\)/g)]
          .filter((key) => key !== 'unexpected' && !PROGRAMMING_ERRORS.has(key))
          .map((key) => `errors.${key}`)
      )
    ).toEqual([]);
  });

  it('exist for every audited action, notification and job', () => {
    expect(missing(used(/action: '([a-z_]+\.[a-z_]+)'/g).map((key) => `audit.actions.${key}`))).toEqual([]);
    expect(missing(used(/^\s*type: '([a-z]+_[a-z_]+)',$/gm).map((key) => `notifications.types.${key}`))).toEqual([]);
    const jobs = used(/^\s*type: '([a-z]+\.[a-z_]+)',$/gm);
    expect(jobs.length).toBeGreaterThan(3);
    const named = (type: string) => [`jobs.types.${type.replaceAll('.', '_')}`, `${type.split('.')[0]}.job.${type.replaceAll('.', '_')}`];
    expect(jobs.filter((type) => !named(type).some((key) => key in first))).toEqual([]);
  });
});
