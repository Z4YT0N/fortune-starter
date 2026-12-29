import 'server-only';
import { formatAmount, currencyExponent, parseDecimal, toMinor } from '@/lib/money';
import { localName } from '@/lib/text';
import type { ModuleServer } from '../types';
import { productsList } from './list';
import { findProducts } from './queries';

export default {
  lists: [productsList],
  search: [
    {
      group: 'catalog.nav',
      permission: 'products.read',
      find: async (tx, q, ctx) => {
        const currency = ctx.org.baseCurrency;
        return (await findProducts(tx, q, 5)).map((row) => ({
          id: row.id,
          title: localName(row, ctx.locale),
          subtitle: formatAmount(toMinor(parseDecimal(row.unitPrice), currencyExponent(currency)), currency),
          href: ctx.can('products.write') ? `/products/${row.id}` : `/products?q=${encodeURIComponent(row.name)}`
        }));
      }
    }
  ]
} satisfies ModuleServer;
