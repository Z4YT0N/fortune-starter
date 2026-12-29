import 'server-only';
import type { ModuleServer } from '../types';
import { SalesOverview } from './components/sales-chart';

export default {
  overview: [{ key: 'sales', permission: 'reports.read', order: 20, render: SalesOverview }]
} satisfies ModuleServer;
