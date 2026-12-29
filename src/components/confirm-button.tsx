'use client';

import { useTranslations } from 'next-intl';
import { useState, type ComponentProps, type ReactNode } from 'react';
import {
  AlertDialog,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger
} from '@/components/ui/alert-dialog';
import { Button } from '@/components/ui/button';
import { LoadingButton } from '@/components/ui/loading-button';
import type { ActionResult } from '@/core/context/define-action';
import { useAction } from '@/hooks/use-action';

type Props<Input, T> = Omit<ComponentProps<typeof Button>, 'title' | 'action'> & {
  /** The question. Say what will happen, not "are you sure". */
  title: string;
  text?: ReactNode;
  /** The same word as the button that opened it. */
  confirm: string;
  destructive?: boolean;
  action: (input: Input) => Promise<ActionResult<T>>;
  input: Input;
  done?: string;
  onSuccess?: (data: T) => void;
};

/** A button for something that cannot be taken back. */
export function ConfirmButton<Input, T>({ title, text, confirm, destructive, action, input, done, onSuccess, children, ...button }: Props<Input, T>) {
  const t = useTranslations('common');
  const [open, setOpen] = useState(false);
  const { run, pending } = useAction(action, {
    done,
    onSuccess: (data) => {
      setOpen(false);
      onSuccess?.(data);
    }
  });
  return (
    <AlertDialog open={open} onOpenChange={setOpen}>
      <AlertDialogTrigger render={<Button {...button} />}>{children}</AlertDialogTrigger>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>{title}</AlertDialogTitle>
          {text && <AlertDialogDescription>{text}</AlertDialogDescription>}
        </AlertDialogHeader>
        <AlertDialogFooter>
          <Button variant='outline' onClick={() => setOpen(false)}>
            {t('cancel')}
          </Button>
          <LoadingButton variant={destructive ? 'destructive' : 'default'} loading={pending} disabled={pending} onClick={() => run(input)}>
            {confirm}
          </LoadingButton>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
