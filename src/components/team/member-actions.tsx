'use client';

import { IconDotsVertical } from '@tabler/icons-react';
import { useTranslations } from 'next-intl';
import { useState } from 'react';
import { toast } from 'sonner';
import type { Option } from '@/components/forms/fields';
import { AlertDialog, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from '@/components/ui/alert-dialog';
import { Button } from '@/components/ui/button';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger
} from '@/components/ui/dropdown-menu';
import { LoadingButton } from '@/components/ui/loading-button';
import { Sheet, SheetBody, SheetContent, SheetHeader, SheetTitle, SheetTrigger } from '@/components/ui/sheet';
import { changeMemberRole, inviteMember, resendInvitation, revokeInvitation, setMemberStatus } from '@/core/organisations/actions';
import { useAction } from '@/hooks/use-action';
import { submitProps, useActionForm } from '@/lib/form';
import { email, id, text, z } from '@/lib/validation';

const invitation = z.object({ name: text(100), email: email(), roleId: id() });

export function InviteSheet({ roles }: { roles: Option[] }) {
  const t = useTranslations('team');
  const [open, setOpen] = useState(false);
  return (
    <Sheet open={open} onOpenChange={setOpen}>
      <SheetTrigger render={<Button />}>{t('invite')}</SheetTrigger>
      <SheetContent className='max-w-md'>
        <SheetHeader>
          <SheetTitle>{t('invite')}</SheetTitle>
        </SheetHeader>
        <SheetBody>
          <InviteForm roles={roles} onDone={() => setOpen(false)} />
        </SheetBody>
      </SheetContent>
    </Sheet>
  );
}

function InviteForm({ roles, onDone }: { roles: Option[]; onDone: () => void }) {
  const t = useTranslations('team');
  const form = useActionForm({
    schema: invitation,
    defaultValues: { name: '', email: '', roleId: '' },
    action: inviteMember,
    onSuccess: () => {
      toast.success(t('inviteSent'));
      onDone();
    }
  });
  return (
    <form {...submitProps(form)} className='space-y-4'>
      <form.AppField name='name'>{(field) => <field.TextField label={t('name')} required autoFocus />}</form.AppField>
      <form.AppField name='email'>{(field) => <field.TextField ltr type='email' label={t('email')} required />}</form.AppField>
      <form.AppField name='roleId'>{(field) => <field.SelectField label={t('role')} options={roles} required />}</form.AppField>
      <form.AppForm>
        <form.SubmitButton className='w-full'>{t('invite')}</form.SubmitButton>
      </form.AppForm>
    </form>
  );
}

export function MemberActions({ member, roles }: { member: { id: string; name: string; roleId: string; status: 'active' | 'disabled' }; roles: Option[] }) {
  const t = useTranslations('team');
  const common = useTranslations('common');
  const [asking, setAsking] = useState(false);
  const role = useAction(changeMemberRole, { done: t('roleChanged') });
  const status = useAction(setMemberStatus, { done: t('statusChanged'), onSuccess: () => setAsking(false) });
  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger render={<Button variant='ghost' size='icon' aria-label={`${common('more')}: ${member.name}`} />}>
          <IconDotsVertical />
        </DropdownMenuTrigger>
        <DropdownMenuContent align='end' className='w-52'>
          <DropdownMenuGroup>
            <DropdownMenuLabel>{t('changeRole')}</DropdownMenuLabel>
            <DropdownMenuRadioGroup value={member.roleId} onValueChange={(roleId) => roleId !== member.roleId && role.run({ id: member.id, roleId })}>
              {roles.map((option) => (
                <DropdownMenuRadioItem key={option.value} value={option.value} disabled={role.pending}>
                  {option.label}
                </DropdownMenuRadioItem>
              ))}
            </DropdownMenuRadioGroup>
          </DropdownMenuGroup>
          <DropdownMenuSeparator />
          {member.status === 'active' ? (
            <DropdownMenuItem variant='destructive' onClick={() => setAsking(true)}>
              {t('disable')}
            </DropdownMenuItem>
          ) : (
            <DropdownMenuItem onClick={() => status.run({ id: member.id, status: 'active' })}>{t('enable')}</DropdownMenuItem>
          )}
        </DropdownMenuContent>
      </DropdownMenu>
      <AlertDialog open={asking} onOpenChange={setAsking}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{t('disableConfirm', { name: member.name })}</AlertDialogTitle>
            <AlertDialogDescription>{t('disableText')}</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <Button variant='outline' onClick={() => setAsking(false)}>
              {common('cancel')}
            </Button>
            <LoadingButton
              variant='destructive'
              loading={status.pending}
              disabled={status.pending}
              onClick={() => status.run({ id: member.id, status: 'disabled' })}
            >
              {t('disable')}
            </LoadingButton>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}

export function InvitationActions({ id }: { id: string }) {
  const t = useTranslations('team');
  const resend = useAction(resendInvitation, { done: t('inviteSent') });
  const revoke = useAction(revokeInvitation, { done: t('revoked') });
  return (
    <span className='flex gap-1.5'>
      <LoadingButton variant='outline' size='sm' loading={resend.pending} disabled={resend.pending} onClick={() => resend.run({ id })}>
        {t('resend')}
      </LoadingButton>
      <LoadingButton variant='ghost' size='sm' loading={revoke.pending} disabled={revoke.pending} onClick={() => revoke.run({ id })}>
        {t('revoke')}
      </LoadingButton>
    </span>
  );
}
