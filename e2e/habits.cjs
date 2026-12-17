const path = require('path');
const OUT = process.env.E2E_OUT || path.join(__dirname, '.out');
const FIX = path.join(__dirname, 'fixtures');
require('fs').mkdirSync(OUT, { recursive: true });
const { chromium } = require('playwright');
const S = OUT + '/h-';
const BASE = process.env.E2E_BASE || 'http://localhost:5173';
(async () => {
  const browser = await chromium.launch();
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  page.setDefaultTimeout(8000); await page.clock.setFixedTime(new Date('2026-12-13T12:00:00'));
  const errors = [];
  page.on('pageerror', (e) => errors.push('pageerror ' + e.message));
  page.on('console', (m) => { if (m.type() === 'error') errors.push('console ' + m.text()); });
  let fails = 0;
  const step = async (name, fn) => { try { await fn(); console.log('ok  ', name); } catch (e) { fails++; console.log('FAIL', name, e.message.slice(0, 500)); await page.screenshot({ path: S + 'fail-' + name.replace(/\W+/g, '_') + '.png', fullPage: true }); } };
  const dialog = () => page.getByRole('dialog').last();
  const main = () => page.getByRole('main');
  const save = async () => { await dialog().getByRole('button', { name: 'حفظ', exact: true }).click(); await page.waitForTimeout(300); };
  const back = async () => { await page.goto(BASE + '/habits'); await page.waitForTimeout(700); };
  const newHabit = async (name, fn) => {
    await main().getByRole('button', { name: 'عادة جديدة' }).first().click();
    await dialog().getByLabel('اسم العادة').fill(name);
    await dialog().getByLabel('تاريخ البداية').fill('2026-12-01');
    if (fn) await fn();
    await save();
    await main().getByRole('heading', { name }).waitFor();
    await back();
  };

  await page.goto(BASE + '/habits'); await page.waitForTimeout(1500);
  await page.screenshot({ path: S + '01-empty.png' });

  await step('create binary, quantity, duration and 3-a-week habits', async () => {
    await newHabit('أذكار الصباح');
    await newHabit('المطالعة', async () => {
      await dialog().getByRole('radio', { name: 'قيمة وعدد' }).click();
      await dialog().getByLabel('المعيار').fill('10');
      await dialog().getByLabel('الوحدة').fill('صفحات');
    });
    await newHabit('الفرنسية', async () => {
      await dialog().getByRole('radio', { name: 'مدة زمنية' }).click();
      await dialog().getByLabel(/المدة المطلوبة/).fill('20');
    });
    await newHabit('تدريب إنشادي', async () => {
      await dialog().getByLabel('نوع التكرار').selectOption('quota-week');
      await dialog().getByLabel('عدد المرات').fill('3');
    });
    await main().getByText('مرنة — أي يوم في الفترة').waitFor();
    await page.screenshot({ path: S + '02-overview.png', fullPage: true });
  });
  await step('record full and partial; one record from several screens', async () => {
    await main().getByRole('button', { name: 'تسجيل أذكار الصباح' }).first().click();
    for (let i = 0; i < 4; i++) await main().getByRole('button', { name: 'زيادة المطالعة' }).first().click();
    await main().getByRole('button', { name: /المطالعة: 4 من 10/ }).first().waitFor();
    // the Today page records into the same record
    await page.goto(BASE + '/'); await page.waitForTimeout(1200);
    const w = main().getByRole('button', { name: 'زيادة المطالعة' });
    for (let i = 0; i < 6; i++) await w.first().click();
    await main().getByRole('button', { name: /المطالعة: 10 من 10/ }).waitFor();
    await page.goto(BASE + '/habits'); await page.waitForTimeout(800);
    await main().getByRole('button', { name: /^المطالعة/ }).first().click();
    await main().getByRole('heading', { name: 'سجل الممارسات' }).waitFor();
    const rows = await main().getByRole('button', { name: 'تصحيح' }).count();
    if (rows !== 1) throw new Error('records: ' + rows);
  });
  await step('correct yesterday; new criterion keeps the past', async () => {
    await main().getByLabel('يوم التسجيل').fill('2026-12-12');
    await main().getByRole('button', { name: /زيادة المطالعة/ }).click();
    await main().getByRole('button', { name: /المطالعة: 1 من 10/ }).click();
    await main().getByLabel('قيمة المطالعة').fill('10');
    await main().getByLabel('قيمة المطالعة').press('Enter');
    await page.waitForTimeout(300);
    await main().getByRole('button', { name: 'تعديل', exact: true }).click();
    await dialog().getByLabel('المعيار').fill('15');
    await dialog().getByText('النتائج قبل هذا التاريخ تبقى محسوبة بالمعيار السابق.').waitFor();
    await save();
    await page.waitForTimeout(400);
    // yesterday stays done at 10 (old criterion); today 10 is now partial against 15
    const list = main().getByRole('list').filter({ hasText: 'تصحيح' });
    const text = await list.innerText();
    if (!/السبت[\s\S]*مكتملة/.test(text) || !/الأحد[\s\S]*جزئية/.test(text)) throw new Error(text);
    await main().getByText(/المعيار 15 صفحات ابتداءً من/).waitFor();
  });
  await step('mark missed / rest; postpone', async () => {
    await back();
    await main().getByRole('button', { name: /^أذكار الصباح/ }).first().click();
    await main().getByLabel('يوم التسجيل').fill('2026-12-11');
    await main().getByLabel('حالة اليوم').selectOption('missed');
    await main().getByText('سُجّل: فائتة').waitFor();
    await main().getByLabel('يوم التسجيل').fill('2026-12-10');
    await main().getByLabel('حالة اليوم').selectOption('rest');
    await main().getByText('سُجّل: يوم راحة').waitFor();
    await page.screenshot({ path: S + '03-detail.png', fullPage: true });
  });
  await step('pause and resume', async () => {
    await main().getByRole('button', { name: 'توقف مؤقت…' }).click();
    await dialog().getByLabel(/السبب/).fill('سفر');
    await save();
    await main().getByText('متوقفة مؤقتاً').first().waitFor();
    await main().getByRole('button', { name: 'استئناف' }).click();
    await main().getByText('استؤنفت العادة.').waitFor();
  });
  await step('season from the goals periods; overlap asks which leads', async () => {
    await page.goto(BASE + '/goals?tab=periods'); await page.waitForTimeout(900);
    await main().getByRole('button', { name: 'موسم', exact: true }).click();
    await dialog().getByLabel('الاسم').fill('رمضان 1448');
    await dialog().getByLabel('البداية').fill('2027-02-08');
    await dialog().getByLabel('النهاية').fill('2027-03-09');
    await save();
    await back();
    await main().getByRole('button', { name: /^المطالعة/ }).first().click();
    await main().getByRole('button', { name: 'موسم', exact: true }).click();
    await dialog().getByRole('combobox', { name: /^الموسم/ }).selectOption({ label: 'رمضان 1448' });
    await dialog().getByLabel(/المعيار خلال الموسم/).fill('20');
    await save();
    await main().getByText(/رمضان 1448 ·/).waitFor();
    await main().getByRole('button', { name: 'موسم', exact: true }).click();
    await dialog().getByLabel('الاسم').fill('عطلة');
    await dialog().getByLabel('من', { exact: true }).fill('2027-03-01');
    await dialog().getByLabel('إلى', { exact: true }).fill('2027-03-15');
    await save();
    await main().getByText(/يتداخلان/).waitFor();
    await main().getByRole('alert').getByRole('button', { name: 'رمضان 1448' }).click();
    await page.waitForTimeout(300);
    if (await main().getByText(/يتداخلان/).count()) throw new Error('overlap not resolved');
  });
  await step('build-up plan: stages move only on request', async () => {
    await main().getByRole('button', { name: 'إنشاء خطة' }).click();
    await dialog().getByLabel('معيار المرحلة 1').fill('15');
    await dialog().getByRole('button', { name: 'مرحلة', exact: true }).click();
    await save();
    await main().getByRole('button', { name: 'اعتمادها' }).nth(1).click();
    await main().getByText(/انتقلت إلى المرحلة 2/).waitFor();
  });
  await step('link to a goal and a project (no value change)', async () => {
    await page.keyboard.press('Control+k');
    await page.getByRole('combobox', { name: 'بحث شامل' }).fill('قراءة 24 كتاباً');
    await page.getByRole('option', { name: /هدف جديد/ }).click();
    await page.waitForURL(/goals\?id=/);
    await page.keyboard.press('Control+k');
    await page.getByRole('combobox', { name: 'بحث شامل' }).fill('مشروع المكتبة');
    await page.getByRole('option', { name: /مشروع جديد/ }).click();
    await page.waitForURL(/projects\?id=/);
    await back();
    await main().getByRole('button', { name: /^المطالعة/ }).first().click();
    for (const q of ['قراءة 24', 'مشروع المكتبة']) {
      await main().getByRole('button', { name: 'ربط', exact: true }).click();
      await dialog().getByRole('textbox').fill(q);
      await dialog().getByRole('button', { name: new RegExp(q) }).first().click();
      await page.waitForTimeout(300);
    }
    await main().getByRole('link', { name: 'قراءة 24 كتاباً' }).waitFor();
    await main().getByRole('link', { name: 'مشروع المكتبة' }).waitFor();
  });
  await step('calendar block for a habit records the same practice', async () => {
    await page.goto(BASE + '/calendar'); await page.waitForTimeout(900);
    await main().getByRole('button', { name: 'إضافة', exact: true }).click();
    await dialog().getByRole('radio', { name: 'وقت مخصص لنشاط' }).click();
    await dialog().getByLabel('التاريخ').fill('2026-12-13');
    await dialog().getByLabel('من', { exact: true }).fill('19:00');
    await dialog().getByLabel(/^إلى/).fill('19:30');
    await dialog().getByRole('button', { name: /مهمة، مشروع/ }).click();
    await page.getByRole('dialog', { name: 'ربط بعنصر' }).getByRole('textbox').fill('الفرنسية');
    await page.getByRole('dialog', { name: 'ربط بعنصر' }).getByRole('button', { name: /الفرنسية/ }).click();
    await save();
    await main().getByRole('grid').first().getByRole('button', { name: /^الفرنسية 19:00/ }).click();
    await dialog().getByRole('button', { name: 'تسجيل ممارسة العادة' }).click();
    await dialog().getByRole('button', { name: 'سُجّلت الممارسة' }).waitFor();
    await dialog().getByRole('button', { name: 'إلغاء' }).click();
    await back();
    await main().getByRole('button', { name: /الفرنسية: 20 من 20/ }).first().waitFor();
  });
  await step('routine step linked to a habit records it', async () => {
    await main().getByRole('tab', { name: 'الروتين' }).click();
    await main().getByRole('button', { name: 'مصمم الروتين' }).click();
    await main().getByLabel('اسم الروتين').fill('تدريب صوتي');
    await main().getByRole('button', { name: 'عادة موجودة' }).click();
    await dialog().getByPlaceholder(/ابحث عن/).fill('تدريب إنشادي');
    await dialog().getByRole('button', { name: /تدريب إنشادي/ }).first().click();
    await main().getByRole('button', { name: 'حفظ الروتين' }).click();
    await main().getByRole('button', { name: 'ابدأ الآن' }).click();
    await dialog().getByRole('switch').click(); // no timer
    await dialog().getByRole('button', { name: 'ابدأ' }).click();
    await main().getByRole('button', { name: 'تمّ', exact: true }).click();
    await main().getByRole('button', { name: 'إنهاء الجلسة وعرض الملخص' }).click();
    await main().getByText('أنجزت كل الخطوات المطلوبة.').waitFor();
    await page.goto(BASE + '/habits'); await page.waitForTimeout(800);
    await main().getByRole('tab', { name: 'النظرة العامة' }).click();
    await main().getByText(/1 من 3 هذا الأسبوع/).first().waitFor();
  });
  await step('tracking log: weekly/monthly tables and heatmap', async () => {
    await main().getByRole('tab', { name: 'سجل المتابعة' }).click();
    await main().getByRole('button', { name: /أذكار الصباح .*: بلا تسجيل/ }).first().click();
    await page.waitForTimeout(300);
    await page.screenshot({ path: S + '04-log-week.png', fullPage: true });
    await main().getByRole('tab', { name: 'شهري' }).click();
    await page.screenshot({ path: S + '05-log-month.png', fullPage: true });
    await main().getByRole('tab', { name: 'الخريطة الحرارية' }).click();
    await main().getByRole('img', { name: /خريطة ممارسة/ }).first().waitFor();
  });
  await step('analytics', async () => {
    await main().getByRole('tab', { name: 'التحليلات' }).click();
    await main().getByText('الأيام الأسهل (آخر 12 أسبوعاً)').waitFor();
    await page.screenshot({ path: S + '06-analytics.png', fullPage: true });
  });
  await step('library: create from a template (nothing added before choosing)', async () => {
    await main().getByRole('button', { name: 'مكتبة القوالب' }).click();
    await dialog().getByRole('tab', { name: 'الصحة والنشاط' }).click();
    await dialog().getByRole('listitem').filter({ hasText: 'شرب الماء' }).getByRole('button', { name: 'استخدام' }).click();
    if ((await dialog().getByLabel('اسم العادة').inputValue()) !== 'شرب الماء') throw new Error('not prefilled');
    await save();
    await main().getByRole('heading', { name: 'شرب الماء' }).waitFor();
  });
  await step('habits review records decisions', async () => {
    await back();
    await main().getByRole('button', { name: 'مراجعة العادات' }).click();
    await dialog().getByLabel('قرار أذكار الصباح').selectOption('continue');
    await dialog().getByRole('button', { name: 'حفظ القرارات' }).click();
    await dialog().getByText(/حُفظت قراراتك/).waitFor();
    await dialog().getByRole('button', { name: 'تم' }).click();
    await main().getByRole('button', { name: /^أذكار الصباح/ }).first().click();
    await main().getByText('مراجعة: الاستمرار').waitFor();
  });
  await step('archive keeps history; restore', async () => {
    await main().getByRole('button', { name: 'أرشفة' }).click();
    await main().getByText(/أُرشفت العادة/).waitFor();
    await back();
    await main().getByRole('tab', { name: 'العادات' }).click();
    if (await main().getByRole('button', { name: /^أذكار الصباح/ }).count()) throw new Error('archived still listed');
    await main().getByLabel('الحالة').selectOption('all');
    await main().getByRole('button', { name: /^أذكار الصباح/ }).first().click();
    await main().getByRole('heading', { name: 'سجل الممارسات' }).waitFor();
    const n = await main().getByRole('button', { name: 'تصحيح' }).count();
    if (n < 3) throw new Error('history lost: ' + n);
    await main().getByRole('button', { name: 'استعادة' }).click();
    await main().getByText(/أُعيدت العادة/).waitFor();
  });
  await step('reload keeps everything', async () => {
    await page.reload(); await page.waitForTimeout(1200);
    await main().getByRole('heading', { name: 'أذكار الصباح' }).waitFor();
    await back();
    await main().getByRole('tab', { name: 'العادات' }).click();
    await main().getByRole('button', { name: /^شرب الماء/ }).first().waitFor();
    const c = await main().getByRole('button', { name: /^(أذكار الصباح|المطالعة|الفرنسية|تدريب إنشادي|شرب الماء)/ }).count();
    if (c < 5) throw new Error('habits ' + c);
    await page.screenshot({ path: S + '07-cards.png', fullPage: true });
  });
  await step('Today page shows required and flexible habits', async () => {
    await page.goto(BASE + '/'); await page.waitForTimeout(1200);
    await main().getByText('في أي وقت هذا الأسبوع/الشهر').waitFor();
    await page.screenshot({ path: S + '08-today.png', fullPage: true });
  });
  await step('other pages still work', async () => {
    for (const p of ['/goals', '/calendar?tab=planner', '/areas', '/analytics', '/reviews']) {
      await page.goto(BASE + p); await page.waitForTimeout(800);
      await main().locator('h1').first().waitFor();
    }
    await page.goto(BASE + '/analytics'); await page.waitForTimeout(900);
    await main().getByText('تحقيق العادات').first().waitFor();
  });
  await step('phone + light theme', async () => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto(BASE + '/habits'); await page.waitForTimeout(1000);
    await page.screenshot({ path: S + '09-phone.png', fullPage: true });
    const w = await page.evaluate(() => document.documentElement.scrollWidth);
    if (w > 395) throw new Error('overflow ' + w);
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.evaluate(() => localStorage.setItem('lifeos.theme', 'light'));
    await page.goto(BASE + '/habits?tab=log'); await page.waitForTimeout(1000);
    await page.screenshot({ path: S + '10-light-log.png', fullPage: true });
    await page.evaluate(() => localStorage.setItem('lifeos.theme', 'dark'));
  });
  console.log('fails', fails, 'errors', JSON.stringify(errors.slice(0, 8)));
  await browser.close();
})();
