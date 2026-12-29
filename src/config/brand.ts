/**
 * The brand as plain values, for places CSS variables cannot reach: e-mails, PDFs, the browser's theme
 * colour. Written by `pnpm kit init` together with `src/styles/brand.css`.
 */
export const brand = {
  color: '#17505c',
  /** Text on top of `color`. */
  onColor: '#ffffff',
  /** Files in `public/`. The organisation can upload its own logo for documents. */
  logo: '/brand/logo.svg',
  mark: '/brand/mark.svg'
};
