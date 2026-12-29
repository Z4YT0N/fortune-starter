import { redirect } from 'next/navigation';
import { definePage } from '@/core/context/define-page';

export default definePage({ permission: 'settings.manage' }, () => redirect('/settings/organisation'));
