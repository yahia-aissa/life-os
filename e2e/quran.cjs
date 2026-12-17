const path = require('path');
const OUT = process.env.E2E_OUT || path.join(__dirname, '.out');
const FIX = path.join(__dirname, 'fixtures');
require('fs').mkdirSync(OUT, { recursive: true });
const { chromium } = require('playwright');
const S = OUT + '/q-';
const BASE = process.env.E2E_BASE || 'http://localhost:5173';
(async () => {
  const browser = await chromium.launch();
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  page.setDefaultTimeout(8000);
  const errors = [];
  page.on('pageerror', (e) => errors.push('pageerror ' + e.message));
  page.on('console', (m) => { if (m.type() === 'error') errors.push('console ' + m.text()); });
  let fails = 0;
  const step = async (name, fn) => { try { await fn(); console.log('ok  ', name); } catch (e) { fails++; console.log('FAIL', name, e.message.slice(0, 500)); await page.screenshot({ path: S + 'fail-' + name.replace(/\W+/g, '_') + '.png', fullPage: true }); } };
  const dialog = () => page.getByRole('dialog').last();
  const main = () => page.getByRole('main');
  const side = () => page.getByRole('complementary', { name: 'الشريط الجانبي' });
  const wait = (ms = 400) => page.waitForTimeout(ms);

  await step('not in the sidebar (no new heading); found by Ctrl+K', async () => {
    await page.goto(BASE + '/areas'); await wait(1200);
    await page.goto(BASE + '/'); await wait(1200);
    if (await side().getByText('القرآن الكريم').count()) throw new Error('listed in the sidebar');
    if (await side().getByText('الوحدات المتخصصة').count()) throw new Error('new heading');
    await page.keyboard.press('Control+k');
    await page.keyboard.type('قرآن');
    await wait(400);
    await page.getByRole('option', { name: /القرآن الكريم/ }).first().click();
    await main().getByRole('heading', { name: 'القرآن الكريم' }).waitFor();
    await main().getByText(/رواية ورش عن نافع/).waitFor();
    await page.screenshot({ path: S + '01-empty.png', fullPage: true });
  });
  await step('pin to quick access', async () => {
    await side().getByRole('button', { name: 'إضافة اختصار' }).click();
    await dialog().getByRole('textbox').fill('القرآن');
    await dialog().getByRole('button', { name: /القرآن الكريم/ }).first().click();
    await side().getByRole('list', { name: 'الاختصارات' }).getByRole('link', { name: 'القرآن الكريم' }).waitFor();
    while (await page.getByRole('dialog').count()) { await page.keyboard.press('Escape'); await wait(200); }
  });
  await step('settings: wird, life area by id', async () => {
    await main().getByRole('button', { name: 'الإعدادات' }).click();
    await dialog().getByLabel('وحدة الورد').selectOption('hizb');
    await dialog().getByLabel('مقدار الورد').fill('1');
    const area = dialog().locator('select').nth(1);
    await area.locator('option').nth(1).waitFor({ state: 'attached' });
    const opts = await area.locator('option').allTextContents();
    await area.selectOption({ index: 1 });
    await dialog().getByRole('button', { name: 'حفظ' }).click();
    await wait(300);
    console.log('     area chosen:', opts[1]);
  });
  await step('prior memorization: whole surahs and a range; union shown', async () => {
    await main().getByRole('tab', { name: 'الحفظ' }).click();
    await main().getByRole('button', { name: 'محفوظ سابق' }).click();
    await dialog().getByLabel('من سورة').selectOption('112');
    await dialog().getByLabel('إلى سورة').selectOption('114');
    await dialog().getByRole('button', { name: 'حفظ' }).click();
    await wait(300);
    await main().getByText(/15 آية/).first().waitFor();
    await main().getByRole('button', { name: 'تسجيل حفظ جديد' }).click();
    await dialog().getByLabel('من: السورة').selectOption('1');
    await dialog().getByLabel('إلى الآية').fill('7');
    await dialog().getByRole('button', { name: 'حفظ' }).click();
    await wait(300);
    await main().getByText(/22 آية/).first().waitFor();
    await page.screenshot({ path: S + '02-memorize.png', fullPage: true });
  });
  await step('review list and a review with mastery', async () => {
    await main().getByRole('button', { name: 'أضف للمراجعة' }).first().click();
    await main().getByRole('tab', { name: 'المراجعة' }).click();
    await main().getByRole('button', { name: 'سجّل مراجعة' }).first().click();
    await dialog().getByRole('radio', { name: 'يحتاج تثبيتاً' }).click();
    await dialog().getByRole('button', { name: 'حفظ' }).click();
    await wait(300);
    await main().getByText('يحتاج تثبيتاً').first().waitFor();
    await page.screenshot({ path: S + '03-review.png', fullPage: true });
  });
  await step('khatma: start, wird of one hizb, position saved after reload', async () => {
    await main().getByRole('tab', { name: 'التلاوة والختمة' }).click();
    await main().getByRole('button', { name: 'بدء ختمة جديدة' }).click();
    await main().getByRole('button', { name: 'قرأت ورد اليوم' }).click();
    await wait(500);
    await page.reload(); await wait(1200);
    const txt = await main().innerText();
    const m = txt.match(/موضع التوقف: ([^\n·]+)/);
    console.log('     position after one hizb:', m && m[1]);
    if (!m || /الفَاتِحة 1/.test(m[1])) throw new Error('position not saved');
    await page.screenshot({ path: S + '04-khatma.png', fullPage: true });
  });
  await step('log shows the sessions; Today widget', async () => {
    await main().getByRole('tab', { name: 'سجل الأنشطة' }).click();
    await main().getByText(/تلاوة ·/).first().waitFor();
    await main().getByText(/مراجعة ·/).first().waitFor();
    await main().getByText(/حفظ ·/).first().waitFor();
    await page.screenshot({ path: S + '05-log.png', fullPage: true });
    await page.goto(BASE + '/'); await wait(1500);
    await main().getByRole('heading', { name: 'القرآن اليوم' }).waitFor();
  });
  await step('area page lists the Quran', async () => {
    await page.goto(BASE + '/areas'); await wait(800);
    await page.locator('main a[href^="/areas?id="]').first().click();
    await wait(800);
    await main().getByText('القرآن الكريم').first().waitFor();
  });
  await step('routine step can point to a Quran activity', async () => {
    await page.goto(BASE + '/habits?tab=routines&edit=new'); await wait(900);
    await main().getByRole('button', { name: 'عنصر مرتبط' }).click();
    await dialog().getByPlaceholder(/ابحث عن/).fill('القرآن');
    await dialog().getByRole('button', { name: /ورد التلاوة/ }).first().click();
    await main().getByText(/ورد التلاوة/).first().waitFor();
  });
  await step('phone + light', async () => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto(BASE + '/quran'); await wait(1000);
    await page.screenshot({ path: S + '06-phone.png', fullPage: true });
    await page.evaluate(() => localStorage.setItem('lifeos.theme', 'light'));
    await page.goto(BASE + '/quran?tab=recite'); await wait(1000);
    await page.screenshot({ path: S + '07-light.png', fullPage: true });
    await page.evaluate(() => localStorage.setItem('lifeos.theme', 'dark'));
  });
  console.log('fails', fails, 'errors', JSON.stringify(errors.slice(0, 6)));
  await browser.close();
})();
