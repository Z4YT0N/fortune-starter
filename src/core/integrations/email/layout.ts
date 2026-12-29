import { appConfig } from '@/config/app';
import { brand } from '@/config/brand';
import { html } from '@/lib/html';

type Content = {
  locale: string;
  title: string;
  body: string;
  action?: { label: string; url: string };
  note?: string;
};

/** One plain layout for every e-mail, with a text version. Tables and inline styles: mail clients need them. */
export function emailLayout({ locale, title, body, action, note }: Content): { html: string; text: string } {
  const rtl = locale === 'ar';
  const start = rtl ? 'right' : 'left';
  const font = "font-family:'IBM Plex Sans Arabic',Tahoma,Arial,sans-serif";
  const page = html`<!doctype html>
    <html lang="${locale}" dir="${rtl ? 'rtl' : 'ltr'}">
      <body style="margin:0;background:#f4f4f2;padding:32px 16px;${font}">
        <table role="presentation" width="100%" style="max-width:520px;margin:0 auto;background:#ffffff;border-radius:8px;border-top:4px solid ${brand.color}">
          <tr>
            <td style="padding:28px;text-align:${start};color:#1c1c1a;font-size:15px;line-height:1.8">
              <p style="margin:0 0 20px;font-size:13px;color:#6b6b66">${rtl ? appConfig.name : appConfig.nameEn}</p>
              <h1 style="margin:0 0 12px;font-size:20px;line-height:1.5">${title}</h1>
              <p style="margin:0 0 24px;white-space:pre-line">${body}</p>
              ${
                action
                  ? html`<p style="margin:0 0 24px">
                        <a
                          href="${action.url}"
                          style="display:inline-block;background:${brand.color};color:${brand.onColor};padding:10px 22px;border-radius:6px;text-decoration:none;font-weight:600"
                          >${action.label}</a
                        >
                      </p>
                      <p style="margin:0 0 8px;font-size:12px;color:#6b6b66;word-break:break-all" dir="ltr">${action.url}</p>`
                  : ''
              }
              ${note ? html`<p style="margin:0;font-size:12px;color:#6b6b66">${note}</p>` : ''}
            </td>
          </tr>
        </table>
      </body>
    </html>`;
  const text = [title, body, action && `${action.label}: ${action.url}`, note].filter(Boolean).join('\n\n');
  return { html: page.toString(), text };
}
