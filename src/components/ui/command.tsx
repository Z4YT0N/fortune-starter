'use client';

import * as React from 'react';
import { Command as CommandPrimitive } from 'cmdk';
import { IconSearch } from '@tabler/icons-react';
import { cn } from '@/lib/utils';

const Command = ({ className, ...props }: React.ComponentProps<typeof CommandPrimitive>) => (
  <CommandPrimitive className={cn('flex size-full flex-col overflow-hidden', className)} {...props} />
);

const CommandInput = ({ className, ...props }: React.ComponentProps<typeof CommandPrimitive.Input>) => (
  <div className='flex items-center gap-2 border-b px-3'>
    <IconSearch className='size-4 shrink-0 text-muted-foreground' />
    <CommandPrimitive.Input className={cn('h-10 w-full bg-transparent text-base outline-none placeholder:text-muted-foreground', className)} {...props} />
  </div>
);

const CommandList = ({ className, ...props }: React.ComponentProps<typeof CommandPrimitive.List>) => (
  <CommandPrimitive.List className={cn('max-h-80 overflow-y-auto p-1', className)} {...props} />
);

const CommandGroup = ({ className, ...props }: React.ComponentProps<typeof CommandPrimitive.Group>) => (
  <CommandPrimitive.Group
    className={cn(
      '**:[[cmdk-group-heading]]:px-2 **:[[cmdk-group-heading]]:py-1.5 **:[[cmdk-group-heading]]:text-xs **:[[cmdk-group-heading]]:text-muted-foreground',
      className
    )}
    {...props}
  />
);

const CommandItem = ({ className, ...props }: React.ComponentProps<typeof CommandPrimitive.Item>) => (
  <CommandPrimitive.Item
    className={cn(
      'flex cursor-default items-center gap-2 rounded-sm px-2 py-1.5 outline-none select-none data-[disabled=true]:opacity-50 data-[selected=true]:bg-accent',
      className
    )}
    {...props}
  />
);

export { Command, CommandGroup, CommandInput, CommandItem, CommandList };
