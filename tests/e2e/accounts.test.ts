import type { Browser } from 'puppeteer-core';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { appCode, APP_URL, lastMessage, launch, linkIn, PASSWORD, person } from './browser';

let browser: Browser;
beforeAll(async () => {
  browser = await launch();
});
afterAll(() => browser?.close());

describe('accounts', () => {
  it('refuses a wrong password and a disabled account', async () => {
    const visitor = await person(browser);
    await visitor.signIn('viewer@ofoq.example', 'not-the-password');
    await visitor.see('البريد أو كلمة المرور غير صحيحة');
    await visitor.signIn('former@ofoq.example');
    await visitor.see('هذا الحساب موقوف');
    await visitor.close();
  });

  it('offers only the sign-in addresses the app uses itself', async () => {
    const visitor = await person(browser);
    await visitor.signIn('sales@ofoq.example');
    await visitor.at('/');
    const statuses = await visitor.page.evaluate(() =>
      Promise.all([
        fetch('/api/auth/list-sessions').then((response) => response.status),
        ...['update-user', 'change-email', 'delete-user', 'sign-up/email', 'revoke-sessions'].map((name) =>
          fetch(`/api/auth/${name}`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: '{"name":"x"}' }).then(
            (response) => response.status
          )
        )
      ])
    );
    expect(new Set(statuses)).toEqual(new Set([404]));
    await visitor.close();
  });

  it('brings a person back to the page they asked for', async () => {
    const visitor = await person(browser);
    await visitor.open('/team/roles');
    await visitor.fill('البريد الإلكتروني', 'manager@ofoq.example');
    await visitor.fill('كلمة المرور', PASSWORD);
    await visitor.press('تسجيل الدخول');
    await visitor.at('/team/roles');
    await visitor.close();
  });

  it('invites a person, who then sees only what the role allows', async () => {
    const owner = await person(browser);
    await owner.signIn('owner@ofoq.example');
    await owner.at('/');
    await owner.open('/team');
    await owner.press('دعوة عضو');
    await owner.fill('الاسم *', 'عبير السالم');
    await owner.fill('البريد الإلكتروني *', 'New.Person@Ofoq.example');
    await owner.choose('الدور *', 'مبيعات');
    await owner.page.locator('form button[type=submit]').click();
    await owner.see('أُرسلت الدعوة');

    const link = linkIn(await lastMessage('new.person@ofoq.example'));
    const guest = await person(browser);
    await guest.open(link);
    await guest.fill('كلمة المرور الجديدة', 'a-long-new-password');
    await guest.press('إنشاء الحساب');
    await guest.at('/');
    const menu = await guest.text();
    expect(menu).toContain('الرئيسية');
    expect(menu).not.toContain('الإعدادات');
    expect(menu).not.toContain('سجل النشاط');
    await guest.open('/settings/organisation');
    await guest.see('لا تملك صلاحية فتح هذه الصفحة');
    expect(await guest.page.evaluate(() => fetch('/api/export/audit').then((response) => response.status))).toBe(403);

    // The link worked once.
    const other = await person(browser);
    await other.open(link);
    await other.see('الدعوة غير صالحة');

    // Disabling a person ends their work at once.
    await owner.open('/team');
    await owner.press('المزيد: عبير السالم');
    await owner.press('إيقاف الحساب', 'menuitem');
    await owner.page.locator('[role=alertdialog] ::-p-text(إيقاف الحساب)').click();
    await owner.see('تم تحديث الحساب');
    await guest.open('/account');
    expect(guest.page.url()).toContain('/sign-in');
    await Promise.all([owner.close(), guest.close(), other.close()]);
  });

  it('resets a password and signs the old devices out', async () => {
    const before = await person(browser);
    await before.signIn('viewer@ofoq.example');
    await before.at('/');
    const visitor = await person(browser);
    await visitor.open('/forgot-password');
    await visitor.fill('البريد الإلكتروني', 'viewer@ofoq.example');
    await visitor.press('إرسال الرابط');
    await visitor.see('راجع بريدك');
    const link = linkIn(await lastMessage('viewer@ofoq.example'));
    await visitor.open(link);
    await visitor.fill('كلمة المرور الجديدة', 'another-password-2');
    await visitor.fill('تأكيد كلمة المرور', 'another-password-2');
    await visitor.press('حفظ كلمة المرور');
    await visitor.see('تم تغيير كلمة المرور');
    await before.open('/account');
    expect(before.page.url()).toContain('/sign-in');
    await visitor.signIn('viewer@ofoq.example', 'another-password-2');
    await visitor.at('/');
    // The link worked once.
    await visitor.open(link);
    await visitor.fill('كلمة المرور الجديدة', 'third-password-33');
    await visitor.fill('تأكيد كلمة المرور', 'third-password-33');
    await visitor.press('حفظ كلمة المرور');
    await visitor.see('الرابط غير صالح أو انتهت صلاحيته');
    await Promise.all([before.close(), visitor.close()]);
  });

  it('adds a second step to signing in', async () => {
    const user = await person(browser);
    await user.signIn('manager@ofoq.example');
    await user.at('/');
    await user.open('/account');
    await user.press('تفعيل');
    await user.page.locator('[role=dialog] input').fill(PASSWORD);
    await user.press('متابعة');
    const secret = await user.page.locator('[role=dialog] bdi').waitHandle();
    const key = await secret.evaluate((node) => node.textContent!);
    await user.page.locator('[role=dialog] input').fill(appCode(key));
    await user.page.locator('[role=dialog] button[type=submit]').click();
    await user.see('احفظ الرموز الاحتياطية');
    const codes = await user.page.$$eval('[role=dialog] li', (items) => items.map((item) => item.textContent!));
    expect(codes.length).toBeGreaterThanOrEqual(8);
    await user.press('حفظت الرموز');
    await user.close();

    const again = await person(browser);
    await again.signIn('manager@ofoq.example');
    await again.see('رمز التحقق');
    // The password alone opens nothing.
    expect(await again.page.evaluate((url) => fetch(`${url}/api/notifications`).then((response) => response.status), APP_URL)).toBe(401);
    await again.fill('الرمز', '000000');
    await again.press('تأكيد');
    await again.see('الرمز غير صحيح');
    await again.press('استخدام رمز احتياطي');
    await again.fill('الرمز الاحتياطي', codes[0]);
    await again.press('تأكيد');
    await again.at('/');
    // The manager may read the log, and finds it there.
    await again.open('/audit');
    await again.see('فعّل التحقق بخطوتين');
    await again.close();

    // Nobody can make a device skip the second step, also not with a request of their own.
    const sly = await person(browser);
    await sly.signIn('manager@ofoq.example');
    await sly.see('رمز التحقق');
    const status = await sly.page.evaluate((code) => {
      const headers = { 'content-type': 'application/json' };
      return fetch('/api/auth/two-factor/verify-backup-code', { method: 'POST', headers, body: JSON.stringify({ code, trustDevice: true }) }).then(
        (r) => r.status
      );
    }, codes[1]);
    expect(status).toBe(200);
    await sly.page.evaluate(() => fetch('/api/auth/sign-out', { method: 'POST', headers: { 'content-type': 'application/json' }, body: '{}' }));
    await sly.signIn('manager@ofoq.example');
    await sly.see('رمز التحقق');
    await sly.close();
  });
});
