import { withContext } from '@/core/db/client';
import type { Demo } from '../types';
import { customers } from './schema';

/** Fictional companies and people. The numbers have the right format and belong to nobody. */
const cities: [city: string, district: string, postalCode: string][] = [
  ['الرياض', 'حي الملقا', '13521'],
  ['جدة', 'حي الروضة', '23434'],
  ['الدمام', 'حي الشاطئ', '32413'],
  ['الأحساء', 'حي المبرز', '36342'],
  ['المدينة المنورة', 'حي العزيزية', '42313'],
  ['أبها', 'حي المنهل', '62521']
];

const businesses: [name: string, nameEn: string][] = [
  ['مؤسسة ركن الياسمين للمقاولات', 'Rukn Al Yasmin Contracting'],
  ['شركة ضفاف الخليج للتطوير العقاري', 'Dhifaf Real Estate Development Co.'],
  ['مجموعة سنابل الذهبية الغذائية', 'Golden Sanabel Food Group'],
  ['شركة مدار التقنية المحدودة', 'Madar Technology Ltd.'],
  ['مؤسسة وادي السدر للتجارة', 'Wadi Al Sidr Trading Est.'],
  ['شركة بيت الهندسة للاستشارات', 'Engineering House Consultants'],
  ['مستوصف رعاية الأسرة الطبي', 'Family Care Medical Clinic'],
  ['مدارس منارة الجيل الأهلية', 'Manarat Al Jeel Schools'],
  ['شركة نقاء للخدمات البيئية', 'Naqaa Environmental Services'],
  ['فندق واحة المسافر', 'Traveller Oasis Hotel'],
  ['شركة صروح البناء الحديث', 'Modern Soroh Construction Co.'],
  ['مؤسسة نبض المدينة للإعلان', 'City Pulse Advertising'],
  ['شركة تروية للأنظمة الزراعية', 'Tarwiya Irrigation Systems'],
  ['مطاعم مذاق الديرة', 'Mathaq Al Deera Restaurants'],
  ['شركة مسارات النقل السريع', 'Masarat Express Transport Co.'],
  ['مؤسسة أركان الأثاث المكتبي', 'Arkan Office Furniture Est.'],
  ['شركة لبنة للمواد الإنشائية', 'Labina Building Materials Co.'],
  ['مركز ميزان للاستشارات المالية', 'Mizan Financial Advisory']
];
const individuals = ['عبدالرحمن المطيري', 'هند الزهراني', 'يوسف العنزي', 'لمى الشهري', 'تركي السبيعي', 'منال الرشيدي'];

const pad = (value: number, length: number) => String(value).padStart(length, '0');

const rows = [
  ...businesses.map(([name, nameEn], index) => {
    const [city, district, postalCode] = cities[index % cities.length];
    return {
      type: 'business' as const,
      name,
      nameEn,
      email: `accounts${index + 1}@customer.example`,
      phone: `05000001${pad(index + 1, 2)}`,
      vatNumber: `3${pad(1000000 + index * 7919, 9)}00003`,
      idScheme: 'CRN',
      idNumber: `1010${pad(100000 + index * 731, 6)}`,
      buildingNo: pad(2000 + index * 137, 4),
      street: ['شارع الأمير سلطان', 'طريق الملك فهد', 'شارع التحلية'][index % 3],
      district,
      city,
      postalCode,
      country: 'SA'
    };
  }),
  ...individuals.map((name, index) => ({
    type: 'individual' as const,
    name,
    phone: `05000002${pad(index + 1, 2)}`,
    city: cities[index % cities.length][0],
    country: 'SA'
  }))
];

export async function seed({ me }: Demo) {
  await withContext(me, (tx) => tx.insert(customers).values(rows.map((row) => ({ ...row, orgId: me.orgId, createdBy: me.userId }))));
}
