'use client';

import { IconDotsVertical } from '@tabler/icons-react';
import { useLocale, useTranslations } from 'next-intl';
import { Fragment, useState } from 'react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from '@/components/ui/dropdown-menu';
import { LoadingButton } from '@/components/ui/loading-button';
import { deleteRole, saveRole } from '@/core/organisations/actions';
import type { RoleWithPermissions } from '@/core/organisations/queries';
import { permissionAreas, permissions as catalogue, withRequirements } from '@/core/permissions/catalogue';
import { useAction } from '@/hooks/use-action';
import { submitProps, useActionForm } from '@/lib/form';
import { localName } from '@/lib/text';
import { optionalText, text, z } from '@/lib/validation';

type Role = RoleWithPermissions;

/** Everything that needs `key`, directly or through another permission. */
function dependents(key: string, found = new Set([key])): Set<string> {
  for (const item of catalogue) {
    if (!found.has(item.key) && item.requires?.includes(key)) dependents(item.key, found.add(item.key));
  }
  return found;
}

const sameSet = (a: string[], b: string[]) => a.length === b.length && a.every((key) => b.includes(key));

/** Permissions down, roles across. Changes are kept here until they are saved together. */
export function RoleMatrix({ roles, held, canManage }: { roles: Role[]; held: string[]; canManage: boolean }) {
  const t = useTranslations('team');
  const common = useTranslations('common');
  const names = useTranslations('permissions');
  const locale = useLocale();
  const [draft, setDraft] = useState(() => Object.fromEntries(roles.map((role) => [role.id, role.permissions])));
  const [renaming, setRenaming] = useState<Role | null>(null);
  const changed = roles.filter((role) => !role.isOwner && !sameSet(role.permissions, draft[role.id]));
  const save = useAction(
    async (_: null) => {
      for (const role of changed) {
        const result = await saveRole({ id: role.id, name: role.name, nameEn: role.nameEn, permissions: draft[role.id] });
        if (!result.ok) return result;
      }
      return { ok: true as const, data: null };
    },
    { done: t('roleSaved') }
  );
  const remove = useAction(deleteRole, { done: common('deleted') });
  // A role that holds more than you do is out of reach.
  const editable = (role: Role) => canManage && !role.isOwner && role.permissions.every((key) => held.includes(key));

  const toggle = (role: Role, key: string, on: boolean) =>
    setDraft((current) => {
      const now = current[role.id];
      const gone = on ? null : dependents(key);
      return { ...current, [role.id]: gone ? now.filter((item) => !gone.has(item)) : withRequirements([...now, key]) };
    });

  return (
    <div className='rounded-lg border bg-card'>
      <div className='overflow-x-auto'>
        <table className='w-full'>
          <thead>
            <tr className='border-b align-bottom'>
              <th scope='col' className='sticky start-0 z-10 min-w-44 bg-card px-4 py-2 text-start text-sm font-medium text-muted-foreground'>
                {t('permissions')}
              </th>
              {roles.map((role) => (
                <th key={role.id} scope='col' className='min-w-28 px-3 py-2 text-center font-semibold'>
                  <span className='flex items-center justify-center gap-0.5'>
                    {localName(role, locale)}
                    {editable(role) && (
                      <DropdownMenu>
                        <DropdownMenuTrigger render={<Button variant='ghost' size='icon-sm' aria-label={`${common('more')}: ${localName(role, locale)}`} />}>
                          <IconDotsVertical />
                        </DropdownMenuTrigger>
                        <DropdownMenuContent align='end' className='w-40'>
                          <DropdownMenuItem onClick={() => setRenaming(role)}>{common('edit')}</DropdownMenuItem>
                          <DropdownMenuItem variant='destructive' disabled={role.members > 0 || remove.pending} onClick={() => remove.run({ id: role.id })}>
                            {t('deleteRole')}
                          </DropdownMenuItem>
                        </DropdownMenuContent>
                      </DropdownMenu>
                    )}
                  </span>
                  <span className='block text-sm font-normal text-muted-foreground'>{t('memberCount', { count: role.members })}</span>
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {permissionAreas.map(({ area, permissions }) => (
              <Fragment key={area}>
                <tr className='border-b bg-muted/60'>
                  <th scope='rowgroup' colSpan={roles.length + 1} className='px-4 py-1.5 text-start text-sm font-semibold'>
                    <span className='sticky start-4'>{names(`areas.${area as 'customers'}`)}</span>
                  </th>
                </tr>
                {permissions.map(({ key }) => {
                  const label = names(`verbs.${key.split('.')[1] as 'read'}`);
                  return (
                    <tr key={key} className='border-b last:border-0'>
                      <th scope='row' className='sticky start-0 z-10 bg-card px-4 py-1.5 text-start font-normal'>
                        {label}
                      </th>
                      {roles.map((role) => (
                        <td key={role.id} className='px-3 py-1.5 text-center'>
                          <Checkbox
                            className='mx-auto'
                            aria-label={`${localName(role, locale)}: ${names(`areas.${area as 'customers'}`)}, ${label}`}
                            title={editable(role) && !held.includes(key) ? t('cannotGrant') : undefined}
                            checked={role.isOwner || draft[role.id].includes(key)}
                            disabled={!editable(role) || !held.includes(key)}
                            onCheckedChange={(on) => toggle(role, key, Boolean(on))}
                          />
                        </td>
                      ))}
                    </tr>
                  );
                })}
              </Fragment>
            ))}
          </tbody>
        </table>
      </div>
      <div className='sticky bottom-0 z-20 flex min-h-13 items-center gap-2 rounded-b-lg border-t bg-card px-4 py-2'>
        <p className='text-sm text-muted-foreground'>{t('ownerNote')}</p>
        {changed.length > 0 && (
          <span className='ms-auto flex gap-2'>
            <Button variant='outline' onClick={() => setDraft(Object.fromEntries(roles.map((role) => [role.id, role.permissions])))}>
              {common('cancel')}
            </Button>
            <LoadingButton loading={save.pending} disabled={save.pending} onClick={() => save.run(null)}>
              {common('save')}
            </LoadingButton>
          </span>
        )}
      </div>
      <RoleDialog key={renaming?.id} role={renaming ?? undefined} open={Boolean(renaming)} onOpenChange={(open) => !open && setRenaming(null)} />
    </div>
  );
}

export function NewRole() {
  const t = useTranslations('team');
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button onClick={() => setOpen(true)}>{t('newRole')}</Button>
      <RoleDialog key={String(open)} open={open} onOpenChange={setOpen} />
    </>
  );
}

const roleName = z.object({ name: text(60), nameEn: optionalText(60) });

function RoleDialog({ role, open, onOpenChange }: { role?: Role; open: boolean; onOpenChange: (open: boolean) => void }) {
  const t = useTranslations('team');
  const common = useTranslations('common');
  const locale = useLocale();
  const form = useActionForm({
    schema: roleName,
    defaultValues: { name: role?.name ?? '', nameEn: (role?.nameEn ?? '') as string | null | undefined },
    action: (values) => saveRole({ id: role?.id, ...values, permissions: role?.permissions ?? [] }),
    onSuccess: () => {
      toast.success(t('roleSaved'));
      onOpenChange(false);
    }
  });
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{role ? localName(role, locale) : t('newRole')}</DialogTitle>
        </DialogHeader>
        <form {...submitProps(form)} className='space-y-4'>
          <form.AppField name='name'>{(field) => <field.TextField label={t('roleName')} required autoFocus />}</form.AppField>
          <form.AppField name='nameEn'>{(field) => <field.TextField label={t('roleNameEn')} />}</form.AppField>
          <form.AppForm>
            <form.SubmitButton>{common('save')}</form.SubmitButton>
          </form.AppForm>
        </form>
      </DialogContent>
    </Dialog>
  );
}
