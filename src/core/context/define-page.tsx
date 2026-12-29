import 'server-only';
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

export async function requireContext(): Promise<Context> {
  return (await getContext()) ?? redirect('/sign-in');
}
