const path = require('path');
const OUT = process.env.E2E_OUT || path.join(__dirname, '.out');
const FIX = path.join(__dirname, 'fixtures');
require('fs').mkdirSync(OUT, { recursive: true });
const { chromium } = require('playwright');
const S = OUT + '/v-';
const BASE = process.env.E2E_BASE || 'http://localhost:5173';
const WAV = FIX + '/tone.wav';
(async () => {
  const browser = await chromium.launch({ args: ['--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream'] });
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  await context.grantPermissions(['microphone'], { origin: BASE });
  const page = await context.newPage();
  page.setDefaultTimeout(8000);
  const errors = [];
  page.on('pageerror', (e) => errors.push('pageerror ' + e.message));
  page.on('console', (m) => { if (m.type() === 'error') errors.push('console ' + m.text()); });
  let fails = 0;
  const step = async (name, fn) => { try { await fn(); console.log('ok  ', name); } catch (e) { fails++; console.log('FAIL', name, e.message.replace(/\x1b\[[0-9;]*m/g, '').slice(0, 600)); await page.screenshot({ path: S + 'fail-' + name.replace(/\W+/g, '_') + '.png', fullPage: true }); while (await page.getByRole('dialog').count()) { await page.keyboard.press('Escape'); await page.waitForTimeout(150); } } };
  const dialog = () => page.getByRole('dialog').last();
  const main = () => page.getByRole('main');
  const side = () => page.getByRole('complementary', { name: 'الشريط الجانبي' });
  const wait = (ms = 400) => page.waitForTimeout(ms);
  const tab = (name) => main().getByRole('tab', { name }).click().then(() => wait(500));

  await step('not in the sidebar; reached with Ctrl+K; pinned to quick access', async () => {
    await page.goto(BASE + '/'); await wait(1000);
    if (await side().getByRole('link', { name: /الإنشاد/ }).count()) throw new Error('listed in sidebar');
    await page.keyboard.press('Control+k'); await wait(300);
    await page.keyboard.type('إنشاد'); await wait(600);
    await page.getByRole('dialog').getByText('الإنشاد والتطوير الفني').first().click(); await wait(800);
    if (!page.url().includes('/vocal')) throw new Error('url ' + page.url());
    await main().getByText('ابدأ برنامجك الفني').waitFor();
    await main().getByRole('button', { name: /تثبيت/ }).first().click(); await wait(500);
    await side().getByRole('link', { name: /الإنشاد والتطوير الفني/ }).waitFor();
  });

  await step('program: exercises by category', async () => {
    await main().getByRole('button', { name: 'تمرين', exact: true }).first().click();
    await dialog().getByLabel('التمرين').fill('الهمهمة على درجة واحدة');
    await dialog().getByLabel('المدة المقترحة (دقائق)').fill('5');
    await dialog().getByRole('button', { name: 'حفظ' }).click(); await wait(400);
    await tab('البرنامج التدريبي');
    await main().getByRole('button', { name: 'إضافة تمرين: التنفس' }).click();
    await dialog().getByLabel('التمرين').fill('شهيق 4 - حبس 4 - زفير 8');
    await dialog().getByRole('button', { name: 'حفظ' }).click(); await wait(400);
    await main().getByText('2 تمريناً في البرنامج · نحو 15 دقيقة للحصة الكاملة').waitFor();
  });

  await step('artistic skill created in learning and attached to an exercise (practice)', async () => {
    await tab('لوحة القيادة');
    await main().getByRole('button', { name: 'مهارة', exact: true }).click();
    await dialog().getByLabel('المهارة').fill('الصولفاج');
    await dialog().getByRole('button', { name: 'إضافة' }).click(); await wait(600);
    await main().getByRole('link', { name: /الصولفاج/ }).waitFor();
    await tab('البرنامج التدريبي');
    await main().getByRole('button', { name: /^الهمهمة على درجة واحدة ·/ }).click();
    await dialog().getByLabel('المهارة التي يخدمها').selectOption({ label: 'الصولفاج' });
    await dialog().getByRole('button', { name: 'حفظ' }).click(); await wait(600);
    await main().getByRole('link', { name: 'الصولفاج' }).click(); await wait(800);
    if (!page.url().includes('tab=skills&skill=')) throw new Error('not on skill page ' + page.url());
    await main().getByText('لغات').count(); // no-op
    await main().getByRole('link', { name: 'الهمهمة على درجة واحدة' }).waitFor();
    await main().getByText(/فنون/).first().waitFor();
  });

  await step('schedule in the calendar → upcoming trainings', async () => {
    await page.goto(BASE + '/vocal'); await wait(800);
    await main().getByRole('button', { name: 'جدولة' }).click();
    for (const d of ['الأحد', 'الإثنين', 'الثلاثاء', 'الأربعاء', 'الخميس', 'الجمعة', 'السبت']) await dialog().getByRole('button', { name: d }).click();
    await dialog().getByLabel('الوقت').fill('23:00');
    await dialog().getByRole('button', { name: 'إضافة إلى التقويم' }).click(); await wait(900);
    if ((await main().getByText('التدريب الصوتي').count()) < 3) throw new Error('upcoming not shown');
  });

  await step('library: nasheed with maqam and mood; link; attached audio file plays', async () => {
    await tab('المكتبة الإنشادية');
    await main().getByRole('button', { name: 'نشيد', exact: true }).click();
    await dialog().getByLabel('عنوان النشيد').fill('طلع البدر علينا');
    await dialog().getByLabel('المقام').fill('بياتي');
    await dialog().getByLabel('الطابع').fill('مديح نبوي');
    await dialog().getByRole('button', { name: 'حفظ' }).click(); await wait(700);
    if (!page.url().includes('piece=')) throw new Error('not on piece page');
    await main().getByRole('heading', { name: 'طلع البدر علينا' }).waitFor();
    await main().getByRole('button', { name: 'رابط', exact: true }).click();
    await dialog().getByLabel('الرابط').fill('ftp://x');
    await dialog().getByRole('button', { name: 'حفظ' }).click(); await wait(300);
    await dialog().getByRole('alert').waitFor();
    await dialog().getByLabel('العنوان (اختياري)').fill('أداء مرجعي');
    await dialog().getByLabel('الرابط').fill('https://example.com/nasheed');
    await dialog().getByRole('button', { name: 'حفظ' }).click(); await wait(400);
    await main().getByRole('link', { name: 'أداء مرجعي' }).waitFor();
    await main().getByLabel('إرفاق ملف بالنشيد').setInputFiles(WAV); await wait(900);
    await main().getByText('tone.wav').waitFor();
    await main().locator('audio').first().waitFor({ state: 'attached' });
  });

  await step('recording with the microphone, linked to the nasheed', async () => {
    await main().getByRole('button', { name: 'تسجيل', exact: true }).click();
    await dialog().getByRole('button', { name: 'ابدأ التسجيل' }).click(); await wait(1600);
    await dialog().getByRole('button', { name: /إيقاف/ }).click(); await wait(900);
    await dialog().locator('audio').waitFor({ state: 'attached' });
    await dialog().getByLabel('ملاحظة (اختياري)').fill('أول تسجيل');
    await dialog().getByRole('button', { name: 'حفظ' }).click(); await wait(700);
    await main().getByText('أول تسجيل').waitFor();
    await main().getByText('تسجيلاتي لهذا النشيد (1)').waitFor();
  });

  await step('uploaded recording; recordings timeline and filter', async () => {
    await tab('التسجيلات');
    await main().getByRole('button', { name: 'تسجيل', exact: true }).click();
    await dialog().getByLabel('رفع ملف صوتي').setInputFiles(WAV); await wait(600);
    await dialog().getByRole('button', { name: 'حفظ' }).click(); await wait(600);
    await main().getByText('tone').first().waitFor();
    await main().getByLabel('تصفية بالنشيد').selectOption({ label: 'طلع البدر علينا' }); await wait(300);
    if ((await main().locator('li audio').count()) !== 1) throw new Error('filter');
    await page.screenshot({ path: S + 'recordings.png', fullPage: true });
  });

  await step('practice session with time tracking → log, dashboard, calendar', async () => {
    await main().getByRole('button', { name: 'حصة تدريب' }).click();
    await dialog().getByLabel('المدة بالدقائق').fill('40');
    await dialog().getByRole('switch', { name: /تتبع الوقت/ }).click();
    await dialog().getByRole('button', { name: 'شهيق 4 - حبس 4 - زفير 8' }).click();
    await dialog().getByRole('button', { name: 'طلع البدر علينا' }).click();
    await dialog().getByLabel('ملاحظات').fill('النفس أطول');
    await dialog().getByRole('button', { name: 'حفظ' }).click(); await wait(800);
    await tab('سجل التدريبات');
    await main().getByText('النفس أطول').waitFor();
    await main().getByText('· في تتبع الوقت').waitFor();
    await tab('لوحة القيادة');
    await main().getByText('40 د').first().waitFor();
    await main().getByText(/حصة 40 د/).waitFor();
    await page.screenshot({ path: S + 'dashboard.png', fullPage: true });
    await page.goto(BASE + '/calendar?tab=time'); await wait(900);
    await main().getByText('التدريب الصوتي').first().waitFor();
  });

  await step('shows in the «المواهب والهوايات» area page', async () => {
    await page.goto(BASE + '/areas?id=talents'); await wait(1000);
    await main().getByText('الإنشاد والتطوير الفني').first().waitFor();
  });

  await step('phone layout', async () => {
    await page.setViewportSize({ width: 390, height: 844 });
    for (const t of ['', '?tab=program', '?tab=library', '?tab=recordings']) {
      await page.goto(BASE + '/vocal' + t); await wait(700);
      if (await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 1)) throw new Error('overflow ' + t);
    }
    await page.goto(BASE + '/vocal'); await wait(600);
    await page.screenshot({ path: S + 'phone.png', fullPage: true });
    await page.setViewportSize({ width: 1440, height: 900 });
  });

  await step('delete the nasheed: recordings and sessions stay', async () => {
    await page.goto(BASE + '/vocal?tab=library'); await wait(700);
    await main().getByRole('button', { name: /طلع البدر علينا/ }).click(); await wait(500);
    await main().getByRole('button', { name: 'حذف النشيد' }).click();
    await dialog().getByRole('button', { name: 'حذف' }).click(); await wait(600);
    await main().getByText('المكتبة الإنشادية فارغة').waitFor();
    await tab('التسجيلات');
    if ((await main().locator('audio').count()) !== 2) throw new Error('recordings lost');
  });

  console.log('errors:', errors.length, errors.slice(0, 5));
  console.log(fails ? `${fails} FAILED` : 'ALL PASSED');
  await browser.close();
})();
