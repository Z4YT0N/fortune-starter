import 'server-only';
import { headers } from 'next/headers';
import { redirect } from 'next/navigation';
import type { ReactNode } from 'react';
import { NoPermission } from '@/components/states';
import { getContext, type Context } from './context';

type Search = Record<string, string | string[] | undefined>;
type PageProps = { params: Promise<Record<string, string>>; searchParams: Promise<Search> };

/**
 * Every page behind sign-in is made with this. `permission` is required: write `null` for a page that any
 * member may open. tests/unit/entry-points.test.ts fails for a page that is not wrapped.
 */
export function definePage(
  options: { permission: string | null },
  render: (page: { ctx: Context; params: Record<string, string>; search: Search }) => Promise<ReactNode> | ReactNode
) {
  return async function Page({ params, searchParams }: PageProps) {
    const ctx = await requireContext();
    if (options.permission && !ctx.can(options.permission)) return <NoPermission />;
    return render({ ctx, params: await params, search: await searchParams });
  };
}

/** A page that opens without sign-in. `because` says why that is safe. */
export function definePublicPage(
  _: { because: string },
  render: (page: { params: Record<string, string>; search: Record<string, string | undefined> }) => Promise<ReactNode> | ReactNode
) {
  return async function Page({ params, searchParams }: PageProps) {
    // A name repeated in the address arrives as a list; public pages only ever use the first.
    const search = Object.entries(await searchParams).map(([key, value]) => [key, Array.isArray(value) ? value[0] : value]);
    return render({ params: await params, search: Object.fromEntries(search) });
  };
}

/** Sends people without a session to sign in, and back to the page they wanted afterwards. */
export async function requireContext(): Promise<Context> {
  const ctx = await getContext();
  if (ctx) return ctx;
  const wanted = (await headers()).get('x-path');
  redirect(wanted && wanted !== '/' ? `/sign-in?next=${encodeURIComponent(wanted)}` : '/sign-in');
}
