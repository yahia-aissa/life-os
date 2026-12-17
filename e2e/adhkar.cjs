const path = require('path');
const OUT = process.env.E2E_OUT || path.join(__dirname, '.out');
const FIX = path.join(__dirname, 'fixtures');
require('fs').mkdirSync(OUT, { recursive: true });
const { chromium } = require('playwright');
const S = OUT + '/z-';
const BASE = process.env.E2E_BASE || 'http://localhost:5173';
(async () => {
  const browser = await chromium.launch();
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  page.setDefaultTimeout(8000);
  const errors = [];
  page.on('pageerror', (e) => errors.push('pageerror ' + e.message));
  page.on('console', (m) => { if (m.type() === 'error') errors.push('console ' + m.text()); });
  let fails = 0;
  const step = async (name, fn) => { try { await fn(); console.log('ok  ', name); } catch (e) { fails++; console.log('FAIL', name, e.message.replace(/\x1b\[[0-9;]*m/g, '').slice(0, 500)); await page.screenshot({ path: S + 'fail-' + name.replace(/\W+/g, '_') + '.png', fullPage: true }); while (await page.getByRole('dialog').count()) { await page.keyboard.press('Escape'); await page.waitForTimeout(150); } } };
  const dialog = () => page.getByRole('dialog').last();
  const main = () => page.getByRole('main');
  const side = () => page.getByRole('complementary', { name: 'الشريط الجانبي' });
  const wait = (ms = 400) => page.waitForTimeout(ms);

  await step('habit to link; not in the sidebar; found by Ctrl+K', async () => {
    await page.goto(BASE + '/areas'); await wait(900);
    await page.goto(BASE + '/habits'); await wait(800);
    await main().getByRole('button', { name: 'عادة جديدة' }).first().click();
    await dialog().getByLabel('اسم العادة').fill('أذكار الصباح');
    await dialog().getByRole('button', { name: 'حفظ', exact: true }).click();
    await wait(500);
    await page.goto(BASE + '/'); await wait(1000);
    if (await side().getByText('الأذكار والأدعية').count()) throw new Error('in sidebar');
    await page.keyboard.press('Control+k'); await page.keyboard.type('أذكار'); await wait(400);
    await page.getByRole('option', { name: /الأذكار والأدعية/ }).first().click();
    await main().getByRole('heading', { name: 'الأذكار والأدعية' }).waitFor();
    await page.screenshot({ path: S + '01-overview.png', fullPage: true });
  });
  await step('settings: area + link morning to the habit', async () => {
    await main().getByRole('button', { name: 'الإعدادات', exact: true }).first().click();
    const area = dialog().locator('select').first();
    await area.locator('option').nth(1).waitFor({ state: 'attached' });
    await area.selectOption({ index: 1 });
    await dialog().getByLabel('عادة أذكار الصباح').selectOption({ label: 'أذكار الصباح' });
    await dialog().getByRole('button', { name: 'حفظ' }).click();
    await wait(300);
  });
  await step('reading mode: counter, auto-advance, Quran card, source, favorite', async () => {
    await page.goto(BASE + '/adhkar?read=morning'); await wait(900);
    await main().getByText('1 / 24').waitFor();
    await main().getByRole('button', { name: /عدّاد التكرار: بقي 1 من 1/ }).click();
    await main().getByText('2 / 24').waitFor();
    await main().getByText('آية الكرسي').waitFor();
    await main().getByText(/اقرأها من مصحفك/).waitFor();
    await page.keyboard.press('Space');
    await main().getByText('3 / 24').waitFor();
    // a 3x item: three taps
    for (let i = 0; i < 3; i++) { await page.keyboard.press('Space'); await wait(120); }
    await main().getByText('4 / 24').waitFor();
    await main().getByRole('button', { name: 'المصدر' }).click();
    await main().getByText(/التخريج/).waitFor();
    await main().getByRole('button', { name: 'إضافة إلى المفضلة' }).click();
    await page.screenshot({ path: S + '02-reader.png', fullPage: true });
    await page.reload(); await wait(900); // counts survive a reload on this device
    await main().getByText(/^1 \/ 24$/).waitFor();
  });
  await step('finish the set → linked habit recorded once', async () => {
    for (let k = 0; k < 30; k++) {
      if (await main().getByText(/أتممت/).count()) break;
      const last = await main().getByRole('button', { name: 'إنهاء' }).count();
      if (last) { await main().getByRole('button', { name: 'إنهاء' }).click(); await wait(300); break; }
      await main().getByRole('button', { name: 'التالي' }).click(); await wait(60);
    }
    await main().getByText(/أتممت أذكار الصباح/).waitFor();
    await main().getByText(/سُجّلت ممارسة العادة المرتبطة/).waitFor();
    await page.goto(BASE + '/habits'); await wait(900);
    await main().getByRole('button', { name: 'إلغاء تسجيل أذكار الصباح' }).first().waitFor();
  });
  await step('duas by topic, personal dua apart, favorites, search', async () => {
    await page.goto(BASE + '/adhkar?tab=duas'); await wait(800);
    await main().getByRole('button', { name: 'الهم والكرب والشدائد' }).click();
    await main().getByText('دعاء الهم والحزن').first().waitFor();
    await main().getByRole('button', { name: 'إضافة إلى المفضلة' }).first().click();
    await page.getByRole('button', { name: 'دعاء شخصي' }).first().click();
    await dialog().getByLabel('العنوان (اختياري)').fill('لوالديّ');
    await dialog().getByLabel('نص الدعاء').fill('اللهم اغفر لوالديّ وارحمهما');
    await dialog().getByRole('button', { name: 'حفظ' }).click();
    await main().getByRole('button', { name: /أدعيتي/ }).click();
    await main().getByText('لوالديّ').first().waitFor();
    await page.screenshot({ path: S + '03-duas.png', fullPage: true });
    await main().getByRole('tab', { name: 'المفضلة' }).click();
    if ((await main().getByRole('button', { name: 'إزالة من المفضلة' }).count()) < 2) throw new Error('favorites');
    await main().getByLabel('بحث في الأذكار والأدعية').fill('لوالدي');
    await main().getByText('دعاء شخصي').first().waitFor();
  });
  await step('Today card; routine step can point to an adhkar set', async () => {
    await page.goto(BASE + '/'); await wait(1300);
    await main().getByRole('heading', { name: 'الأذكار' }).waitFor();
    await page.goto(BASE + '/habits?tab=routines&edit=new'); await wait(900);
    await main().getByRole('button', { name: 'عنصر مرتبط' }).click();
    await dialog().getByPlaceholder(/ابحث عن/).fill('أذكار المساء');
    await dialog().getByRole('button', { name: /أذكار المساء/ }).first().click();
    await main().getByText(/أذكار المساء/).first().waitFor();
  });
  await step('area page lists the module', async () => {
    await page.goto(BASE + '/areas'); await wait(800);
    await page.locator('main a[href^="/areas?id="]').first().click(); await wait(900);
    await main().getByText('الأذكار والأدعية').first().waitFor();
  });
  await step('phone + light', async () => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto(BASE + '/adhkar?read=evening'); await wait(1000);
    await page.screenshot({ path: S + '04-phone-reader.png', fullPage: true });
    await page.evaluate(() => localStorage.setItem('lifeos.theme', 'light'));
    await page.goto(BASE + '/adhkar'); await wait(1000);
    await page.screenshot({ path: S + '05-light.png', fullPage: true });
    await page.evaluate(() => localStorage.setItem('lifeos.theme', 'dark'));
  });
  console.log('fails', fails, 'errors', JSON.stringify(errors.slice(0, 6)));
  await browser.close();
})();
