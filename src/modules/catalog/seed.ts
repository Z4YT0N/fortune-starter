import { withContext } from '@/core/db/client';
import { listTaxRates } from '@/core/documents/tax-rates';
import type { Demo } from '../types';
import { products } from './schema';

const goods: [name: string, nameEn: string, unit: string, price: string, sku: string][] = [
  ['مكتب إداري خشبي 160 سم', 'Executive desk 160 cm', 'قطعة', '1450', 'DSK-160'],
  ['مكتب موظف 120 سم', 'Staff desk 120 cm', 'قطعة', '690', 'DSK-120'],
  ['كرسي مكتبي طبي', 'Ergonomic office chair', 'قطعة', '845.50', 'CHR-ERG'],
  ['كرسي انتظار ثلاثي', 'Three-seat waiting chair', 'قطعة', '560', 'CHR-W3'],
  ['طاولة اجتماعات 10 أشخاص', 'Meeting table for 10', 'قطعة', '3200', 'TBL-M10'],
  ['خزانة ملفات معدنية 4 أدراج', 'Steel filing cabinet, 4 drawers', 'قطعة', '725', 'CAB-4D'],
  ['وحدة تخزين مفتوحة', 'Open storage unit', 'قطعة', '480', 'STR-OP'],
  ['لوح أبيض مغناطيسي 180×120', 'Magnetic whiteboard 180×120', 'قطعة', '315', 'WB-180'],
  ['إضاءة مكتبية LED', 'LED desk lamp', 'قطعة', '129.75', 'LMP-LED'],
  ['قاطع مكتبي زجاجي', 'Glass office partition', 'متر مربع', '385', 'PRT-GL'],
  ['سجاد مكتبي بلاطات', 'Carpet tiles', 'متر مربع', '62.25', 'CRP-TL'],
  ['ستارة رول', 'Roller blind', 'متر مربع', '94', 'BLD-RL']
];
const services: [name: string, nameEn: string, unit: string, price: string][] = [
  ['تركيب وتجميع الأثاث', 'Furniture assembly', 'ساعة', '120'],
  ['تصميم توزيع المكاتب', 'Office layout design', 'مشروع', '2800'],
  ['صيانة دورية', 'Periodic maintenance', 'شهر', '950'],
  ['نقل وتوصيل داخل المدينة', 'Delivery within the city', 'يوم', '350']
];
const rows = [
  ...goods.map(([name, nameEn, unit, unitPrice, sku]) => ({ kind: 'product' as const, name, nameEn, unit, unitPrice, sku })),
  ...services.map(([name, nameEn, unit, unitPrice]) => ({ kind: 'service' as const, name, nameEn, unit, unitPrice }))
];

export async function seed({ me }: Demo) {
  await withContext(me, async (tx) => {
    const [standard] = await listTaxRates(tx);
    await tx.insert(products).values(rows.map((row) => ({ ...row, orgId: me.orgId, createdBy: me.userId, taxRateId: standard.id })));
  });
}
