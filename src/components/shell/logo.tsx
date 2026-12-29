import { appConfig } from '@/config/app';
import { brand } from '@/config/brand';

/** The product's mark and name. Replace the files in `public/brand`. */
export const Logo = ({ locale, className }: { locale: string; className?: string }) => (
  <span className={`flex items-center gap-2.5 font-semibold ${className ?? ''}`}>
    {/* oxlint-disable-next-line nextjs/no-img-element -- a small local SVG gains nothing from the image optimiser */}
    <img src={brand.mark} alt='' width={26} height={26} />
    <span className='truncate'>{locale === 'ar' ? appConfig.name : appConfig.nameEn}</span>
  </span>
);
