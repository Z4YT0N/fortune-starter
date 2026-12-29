import 'server-only';
import { moduleServers } from '@/modules/server';
import { auditList } from '../audit/list';
import { jobsList } from '../jobs/list';
import type { AnyList } from './define-list';

/** Every list that can be exported, by its key. */
export const findList = (key: string): AnyList | undefined =>
  [auditList, jobsList, ...moduleServers.flatMap((module) => module.lists ?? [])].find((list) => list.key === key);
