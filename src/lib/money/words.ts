import { currencyExponent } from './currency';
import { minorToDecimal } from './decimal';

type Gender = 'm' | 'f';
/** one, two, 3-10 (genitive plural), 11-99 (accusative singular), hundreds (genitive singular) */
type Forms = [one: string, two: string, few: string, many: string, hundred: string];
type Unit = { ar: Forms; gender: Gender; en: [string, string] };

const RIYAL: Forms = ['ريال', 'ريالان', 'ريالات', 'ريالاً', 'ريال'];
const DIRHAM: Forms = ['درهم', 'درهمان', 'دراهم', 'درهماً', 'درهم'];
const DINAR: Forms = ['دينار', 'ديناران', 'دنانير', 'ديناراً', 'دينار'];
const HALALA: Forms = ['هللة', 'هللتان', 'هللات', 'هللة', 'هللة'];
const FILS: Forms = ['فلس', 'فلسان', 'فلوس', 'فلساً', 'فلس'];
const BAISA: Forms = ['بيسة', 'بيستان', 'بيسات', 'بيسة', 'بيسة'];
const PIASTRE: Forms = ['قرش', 'قرشان', 'قروش', 'قرشاً', 'قرش'];

const CURRENCIES: Record<string, { major: Unit; suffix: string; minor: Unit }> = {
  SAR: {
    major: { ar: RIYAL, gender: 'm', en: ['Saudi riyal', 'Saudi riyals'] },
    suffix: 'سعودي',
    minor: { ar: HALALA, gender: 'f', en: ['halala', 'halalas'] }
  },
  QAR: {
    major: { ar: RIYAL, gender: 'm', en: ['Qatari riyal', 'Qatari riyals'] },
    suffix: 'قطري',
    minor: { ar: DIRHAM, gender: 'm', en: ['dirham', 'dirhams'] }
  },
  OMR: { major: { ar: RIYAL, gender: 'm', en: ['Omani rial', 'Omani rials'] }, suffix: 'عماني', minor: { ar: BAISA, gender: 'f', en: ['baisa', 'baisas'] } },
  AED: { major: { ar: DIRHAM, gender: 'm', en: ['UAE dirham', 'UAE dirhams'] }, suffix: 'إماراتي', minor: { ar: FILS, gender: 'm', en: ['fils', 'fils'] } },
  KWD: { major: { ar: DINAR, gender: 'm', en: ['Kuwaiti dinar', 'Kuwaiti dinars'] }, suffix: 'كويتي', minor: { ar: FILS, gender: 'm', en: ['fils', 'fils'] } },
  BHD: {
    major: { ar: DINAR, gender: 'm', en: ['Bahraini dinar', 'Bahraini dinars'] },
    suffix: 'بحريني',
    minor: { ar: FILS, gender: 'm', en: ['fils', 'fils'] }
  },
  EGP: {
    major: { ar: ['جنيه', 'جنيهان', 'جنيهات', 'جنيهاً', 'جنيه'], gender: 'm', en: ['Egyptian pound', 'Egyptian pounds'] },
    suffix: 'مصري',
    minor: { ar: PIASTRE, gender: 'm', en: ['piastre', 'piastres'] }
  }
};

const ONES_M = ['', 'واحد', 'اثنان', 'ثلاثة', 'أربعة', 'خمسة', 'ستة', 'سبعة', 'ثمانية', 'تسعة', 'عشرة'];
const ONES_F = ['', 'واحدة', 'اثنتان', 'ثلاث', 'أربع', 'خمس', 'ست', 'سبع', 'ثمان', 'تسع', 'عشر'];
const TEENS_M = ['', 'أحد عشر', 'اثنا عشر', 'ثلاثة عشر', 'أربعة عشر', 'خمسة عشر', 'ستة عشر', 'سبعة عشر', 'ثمانية عشر', 'تسعة عشر'];
const TEENS_F = ['', 'إحدى عشرة', 'اثنتا عشرة', 'ثلاث عشرة', 'أربع عشرة', 'خمس عشرة', 'ست عشرة', 'سبع عشرة', 'ثماني عشرة', 'تسع عشرة'];
const TENS = ['', '', 'عشرون', 'ثلاثون', 'أربعون', 'خمسون', 'ستون', 'سبعون', 'ثمانون', 'تسعون'];
const HUNDREDS = ['', 'مائة', 'مائتان', 'ثلاثمائة', 'أربعمائة', 'خمسمائة', 'ستمائة', 'سبعمائة', 'ثمانمائة', 'تسعمائة'];
const SCALES: Forms[] = [
  ['ألف', 'ألفان', 'آلاف', 'ألفاً', 'ألف'],
  ['مليون', 'مليونان', 'ملايين', 'مليوناً', 'مليون'],
  ['مليار', 'ملياران', 'مليارات', 'ملياراً', 'مليار'],
  ['تريليون', 'تريليونان', 'تريليونات', 'تريليوناً', 'تريليون']
];

/** 1 to 999. */
function belowThousand(value: number, gender: Gender): string {
  const rest = value % 100;
  const parts = [HUNDREDS[Math.floor(value / 100)]];
  if (rest > 0 && rest <= 10) parts.push((gender === 'f' ? ONES_F : ONES_M)[rest]);
  else if (rest < 20) parts.push((gender === 'f' ? TEENS_F : TEENS_M)[rest - 10] ?? '');
  else {
    parts.push((gender === 'f' ? ONES_F : ONES_M)[rest % 10]);
    parts.push(TENS[Math.floor(rest / 10)]);
  }
  return parts.filter(Boolean).join(' و');
}

/** The counted noun changes with the last two digits of the number. */
function countedForm(value: bigint, forms: Forms): string {
  const rest = Number(value % 100n);
  if (rest >= 3 && rest <= 10) return forms[2];
  if (rest >= 11) return forms[3];
  return forms[4];
}

/** Duals lose their final nun before the counted noun: مائتان becomes مائتا ريال. */
const beforeNoun = (text: string) => text.replace(/(مائت|ألف|مليون|مليار|تريليون)ان$/, '$1ا');

function numberArabic(value: bigint, gender: Gender): string {
  const parts: string[] = [];
  for (let index = SCALES.length - 1; index >= 0; index--) {
    const group = Number((value / 1000n ** BigInt(index + 1)) % 1000n);
    if (group === 1) parts.push(SCALES[index][0]);
    else if (group === 2) parts.push(SCALES[index][1]);
    else if (group) parts.push(`${beforeNoun(belowThousand(group, 'm'))} ${countedForm(BigInt(group), SCALES[index])}`);
  }
  const last = Number(value % 1000n);
  if (last) parts.push(belowThousand(last, gender));
  return parts.join(' و') || 'صفر';
}

/** A number with its noun and the noun's adjective: «ثلاثة ريالات سعودية». */
function countArabic(value: bigint, unit: Unit, suffix = ''): string {
  const { ar: forms, gender } = unit;
  const adjective = (ending: string) => (suffix ? ` ${suffix}${ending}` : '');
  const rest = value % 100n;
  // One and two are said through the noun itself, also at the end of a larger number.
  if (rest === 1n || rest === 2n) {
    const small = rest === 1n ? `${forms[0]}${adjective('')} ${gender === 'f' ? 'واحدة' : 'واحد'}` : `${forms[1]}${adjective('ان')}`;
    return value > 2n ? `${numberArabic(value - rest, gender)} و${small}` : small;
  }
  const ending = rest >= 3n && rest <= 10n ? 'ة' : rest >= 11n ? 'اً' : '';
  return `${beforeNoun(numberArabic(value, gender))} ${countedForm(value, forms)}${adjective(ending)}`;
}

const EN_ONES = [
  '',
  'one',
  'two',
  'three',
  'four',
  'five',
  'six',
  'seven',
  'eight',
  'nine',
  'ten',
  'eleven',
  'twelve',
  'thirteen',
  'fourteen',
  'fifteen',
  'sixteen',
  'seventeen',
  'eighteen',
  'nineteen'
];
const EN_TENS = ['', '', 'twenty', 'thirty', 'forty', 'fifty', 'sixty', 'seventy', 'eighty', 'ninety'];
const EN_SCALES = ['', ' thousand', ' million', ' billion', ' trillion'];

function numberEnglish(value: bigint): string {
  if (value === 0n) return 'zero';
  const parts: string[] = [];
  for (let index = EN_SCALES.length - 1; index >= 0; index--) {
    const group = Number((value / 1000n ** BigInt(index)) % 1000n);
    if (!group) continue;
    const rest = group % 100;
    const words = [
      group >= 100 ? `${EN_ONES[Math.floor(group / 100)]} hundred` : '',
      rest < 20 ? EN_ONES[rest] : [EN_TENS[Math.floor(rest / 10)], EN_ONES[rest % 10]].filter(Boolean).join('-')
    ];
    parts.push(words.filter(Boolean).join(' ') + EN_SCALES[index]);
  }
  return parts.join(' ');
}

/** The amount written out, for the foot of a document: «فقط ألف ومائة وخمسون ريالاً سعودياً لا غير». */
export function amountInWords(amount: number, currency: string, locale: string): string {
  const [whole, fraction = '0'] = minorToDecimal(amount, currencyExponent(currency)).split('.');
  const major = BigInt(whole);
  const minor = BigInt(fraction);
  const known = CURRENCIES[currency];
  if (!known) return '';

  if (locale !== 'ar') {
    const name = (value: bigint, unit: Unit) => `${numberEnglish(value)} ${unit.en[value === 1n ? 0 : 1]}`;
    const text = minor && major ? `${name(major, known.major)} and ${name(minor, known.minor)}` : name(minor || major, minor ? known.minor : known.major);
    return `${text[0].toUpperCase()}${text.slice(1)} only`;
  }

  const majorText = countArabic(major, known.major, known.suffix);
  const minorText = countArabic(minor, known.minor);
  const text = minor && major ? `${majorText} و${minorText}` : minor ? minorText : majorText;
  return `فقط ${text} لا غير`;
}
