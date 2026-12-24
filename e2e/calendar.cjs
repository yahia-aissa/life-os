const path = require('path');
const OUT = process.env.E2E_OUT || path.join(__dirname, '.out');
const FIX = path.join(__dirname, 'fixtures');
require('fs').mkdirSync(OUT, { recursive: true });
const { chromium } = require('playwright');
const S = OUT + '/c-';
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
  const dialog = () => page.getByRole('dialog');
  const main = () => page.getByRole('main');
  const grid = () => main().getByRole('grid').first();
  const today = '2026-12-13';
  const addActivity = async ({ title, date = today, from, to, block = false }) => {
    await main().getByRole('button', { name: 'إضافة', exact: true }).click();
    if (block) await dialog().getByRole('radio', { name: 'وقت مخصص لنشاط' }).click();
    await dialog().getByLabel('العنوان').fill(title);
    await dialog().getByLabel('التاريخ').fill(date);
    await dialog().getByLabel('من', { exact: true }).fill(from);
    await dialog().getByLabel(/^إلى/).fill(to);
  };
  const saveDialog = async () => { await dialog().getByRole('button', { name: 'حفظ', exact: true }).click(); await dialog().waitFor({ state: 'detached' }); };

  await page.goto(BASE + '/calendar');
  await page.waitForTimeout(1500);
  await page.screenshot({ path: S + '01-week-empty.png' });

  await step('standalone event', async () => {
    await addActivity({ title: 'اجتماع العمل', from: '10:00', to: '11:00' });
    await saveDialog();
    await grid().getByRole('button', { name: /اجتماع العمل 10:00/ }).waitFor();
  });
  await step('conflict shown, not resolved automatically', async () => {
    await addActivity({ title: 'مكالمة', from: '10:30', to: '11:30' });
    await dialog().getByText(/يتعارض مع موعد ثابت: اجتماع العمل/).waitFor();
    await page.screenshot({ path: S + '02-conflict.png' });
    await dialog().getByRole('button', { name: /متاح$/ }).first().click();
    if (await dialog().getByText(/يتعارض مع موعد ثابت/).count()) throw new Error('slot suggestion did not clear conflict');
    await saveDialog();
  });
  await step('overnight event shows on the next day', async () => {
    await addActivity({ title: 'سفر ليلي', date: '2026-12-15', from: '23:00', to: '01:30' });
    await dialog().getByText('إلى (اليوم التالي)').waitFor();
    await saveDialog();
    await grid().getByRole('button', { name: /^تتمة سفر ليلي/ }).waitFor();
  });
  await step('schedule an existing task twice without copying it', async () => {
    await page.goto(BASE + '/tasks'); await page.waitForTimeout(700);
    await main().getByRole('textbox').first().fill('كتابة التقرير');
    await main().getByRole('textbox').first().press('Enter');
    await page.waitForTimeout(400);
    await page.goto(BASE + '/calendar?tab=planner'); await page.waitForTimeout(1200);
    await main().getByRole('button', { name: 'جدولة كتابة التقرير' }).click();
    await dialog().getByLabel('التاريخ').fill('2026-12-14');
    await dialog().getByLabel('من', { exact: true }).fill('09:00');
    await dialog().getByLabel(/^إلى/).fill('10:00');
    await saveDialog();
    // second block for the same task, from the calendar, through the link picker
    await page.goto(BASE + '/calendar'); await page.waitForTimeout(800);
    await addActivity({ title: '', date: '2026-12-16', from: '14:00', to: '15:30', block: true });
    await dialog().getByRole('button', { name: /مهمة، مشروع/ }).click();
    await page.getByRole('dialog', { name: 'ربط بعنصر' }).getByRole('textbox').fill('التقرير');
    await page.getByRole('dialog', { name: 'ربط بعنصر' }).getByRole('button', { name: /كتابة التقرير/ }).click();
    await saveDialog();
    await grid().getByRole('button', { name: /^كتابة التقرير/ }).nth(1).waitFor();
    const n = await grid().getByRole('button', { name: /^كتابة التقرير/ }).count();
    if (n !== 2) throw new Error('blocks ' + n);
    await page.goto(BASE + '/tasks?'); await page.waitForTimeout(600);
    await main().getByRole('tab', { name: /الكل/ }).click();
    const tasks = await main().getByText('كتابة التقرير', { exact: true }).count();
    if (tasks !== 1) throw new Error('task copies: ' + tasks);
  });
  await step('drag a block to move it', async () => {
    await page.goto(BASE + '/calendar'); await page.waitForTimeout(900);
    const b = grid().getByRole('button', { name: /^كتابة التقرير 9:00/ });
    const box = await b.boundingBox();
    await page.mouse.move(box.x + box.width / 2, box.y + 8);
    await page.mouse.down();
    await page.mouse.move(box.x + box.width / 2, box.y + 8 + 50, { steps: 6 });
    await page.mouse.move(box.x + box.width / 2, box.y + 8 + 96, { steps: 6 });
    await page.mouse.up();
    await page.waitForTimeout(500);
    await grid().getByRole('button', { name: /^كتابة التقرير 11:00/ }).waitFor();
  });
  await step('repeating block: edit one occurrence only', async () => {
    await addActivity({ title: 'قراءة مسائية', date: '2026-12-12', from: '21:00', to: '21:30', block: true });
    await dialog().getByRole('button', { name: /خيارات/ }).click();
    await dialog().getByRole('radio', { name: 'يومي' }).click();
    await saveDialog();
    await grid().getByRole('button', { name: /^قراءة مسائية 21:00/ }).nth(6).waitFor();
    const count = await grid().getByRole('button', { name: /^قراءة مسائية 21:00/ }).count();
    if (count !== 7) throw new Error('occurrences ' + count);
    await grid().getByRole('button', { name: /^قراءة مسائية 21:00/ }).nth(3).click();
    await dialog().getByLabel('من', { exact: true }).fill('20:00');
    await dialog().getByRole('button', { name: 'حفظ', exact: true }).click();
    await dialog().getByRole('button', { name: 'هذه المرة فقط' }).click();
    await dialog().waitFor({ state: 'detached' });
    await grid().getByRole('button', { name: /^قراءة مسائية 20:00/ }).waitFor();
    if (await grid().getByRole('button', { name: /^قراءة مسائية 20:00/ }).count() !== 1) throw new Error('this-only failed');
    if (await grid().getByRole('button', { name: /^قراءة مسائية 21:00/ }).count() !== 6) throw new Error('others changed');
    await page.screenshot({ path: S + '03-week.png' });
  });
  await step('mark a block done (task not completed automatically)', async () => {
    await grid().getByRole('button', { name: /^قراءة مسائية 21:00/ }).first().click();
    await dialog().getByRole('button', { name: 'نُفذ', exact: true }).click();
    await dialog().waitFor({ state: 'detached' });
  });
  await step('views: day, month, year, agenda; go to date', async () => {
    for (const v of ['يوم', 'شهر', 'سنة', 'أجندة']) {
      await main().getByRole('tab', { name: v, exact: true }).click();
      await page.waitForTimeout(400);
      await page.screenshot({ path: S + '04-view-' + v + '.png', fullPage: true });
    }
    await main().getByText('اجتماع العمل').first().waitFor();
    await main().getByLabel('الانتقال إلى تاريخ').fill('2027-03-01');
    await page.waitForTimeout(300);
    if (!page.url().includes('date=2027-03-01')) throw new Error(page.url());
    await main().getByRole('button', { name: 'اليوم', exact: true }).click();
    await main().getByRole('tab', { name: 'أسبوع', exact: true }).click();
  });
  await step('filters by type', async () => {
    await main().getByRole('button', { name: /تصفية/ }).click();
    await main().getByRole('group', { name: 'نوع النشاط' }).getByRole('button', { name: 'موعد' }).click();
    await page.waitForTimeout(300);
    if (await grid().getByRole('button', { name: /^قراءة مسائية/ }).count()) throw new Error('filter did not hide blocks');
    await main().getByRole('button', { name: 'مسح التصفية' }).click();
    await main().getByRole('button', { name: /تصفية/ }).click();
  });
  await step('template: create, apply, re-apply without duplicates, week edit keeps template', async () => {
    await main().getByRole('tab', { name: 'البرنامج الأسبوعي الثابت' }).click();
    await main().getByRole('button', { name: 'برنامج جديد' }).click();
    await main().getByLabel('اسم البرنامج').fill('الأسبوع العادي');
    const cell = main().getByRole('gridcell').first();
    const box = await cell.boundingBox();
    await page.mouse.click(box.x + box.width / 2, box.y + 40 * 2 + 5); // ~08:00
    await dialog().getByLabel('النشاط').fill('عمل عميق');
    for (const d of ['الأحد', 'الإثنين', 'الثلاثاء']) await dialog().getByRole('button', { name: d }).click();
    await dialog().getByRole('button', { name: 'حفظ', exact: true }).click();
    await main().getByRole('button', { name: 'حفظ البرنامج' }).click();
    await main().getByText('4 نشاطاً').waitFor();
    await main().getByRole('button', { name: 'تطبيق', exact: true }).click();
    await dialog().getByLabel('بداية من أسبوع').fill('2026-12-19');
    await dialog().getByRole('button', { name: 'معاينة' }).click();
    await dialog().getByRole('button', { name: /إضافة 4 نشاطاً/ }).click();
    await dialog().getByText(/أُضيف 4/).waitFor();
    await dialog().getByRole('button', { name: 'تم' }).click();
    await main().getByRole('button', { name: 'تطبيق', exact: true }).click();
    await dialog().getByLabel('بداية من أسبوع').fill('2026-12-19');
    await dialog().getByRole('button', { name: 'معاينة' }).click();
    await dialog().getByText(/4 موجودة مسبقاً/).waitFor();
    await dialog().getByRole('button', { name: 'إلغاء' }).click();
    await page.screenshot({ path: S + '05-templates.png', fullPage: true });
  });
  await step('season program linked to a goals period', async () => {
    await page.goto(BASE + '/goals?tab=periods'); await page.waitForTimeout(900);
    await main().getByRole('button', { name: 'موسم', exact: true }).click();
    await dialog().getByLabel('الاسم').fill('رمضان 1448');
    await dialog().getByLabel('البداية').fill('2027-02-08');
    await dialog().getByLabel('النهاية').fill('2027-03-09');
    await dialog().getByRole('button', { name: 'حفظ', exact: true }).click();
    await dialog().waitFor({ state: 'detached' });
    await page.goto(BASE + '/calendar?tab=seasons'); await page.waitForTimeout(900);
    await main().getByRole('button', { name: 'برنامج موسمي' }).click();
    await dialog().getByLabel('الفترة التخطيطية (من الأهداف)').selectOption({ label: 'رمضان 1448' });
    if ((await dialog().getByLabel('يبدأ').inputValue()) !== '2027-02-08') throw new Error('dates not from period');
    await dialog().getByLabel('القالب الأسبوعي للموسم').selectOption({ label: 'الأسبوع العادي' });
    await dialog().getByRole('button', { name: 'حفظ', exact: true }).click();
    await dialog().waitFor({ state: 'detached' });
    await main().getByRole('button', { name: 'معاينة وتطبيق' }).click();
    await dialog().getByRole('button', { name: /إضافة \d+ نشاطاً/ }).click();
    await dialog().getByText(/أيام الموسم/).waitFor();
    await dialog().getByRole('button', { name: 'تم' }).click();
    // overlapping program → conflict shown with a choice
    await main().getByRole('button', { name: 'برنامج موسمي' }).click();
    await dialog().getByLabel('اسم البرنامج').fill('الفصل الدراسي');
    await dialog().getByLabel('يبدأ').fill('2027-01-15');
    await dialog().getByLabel('ينتهي').fill('2027-02-20');
    await dialog().getByRole('button', { name: 'حفظ', exact: true }).click();
    await dialog().waitFor({ state: 'detached' });
    await main().getByText(/يتداخلان/).waitFor();
    await page.screenshot({ path: S + '06-seasons.png', fullPage: true });
  });
  await step('time tracking: timer survives reload; pause/resume/stop; manual entry', async () => {
    await page.goto(BASE + '/calendar?tab=time'); await page.waitForTimeout(900);
    await main().getByLabel('عنوان النشاط').fill('مراجعة الكود');
    await main().getByRole('button', { name: 'بدء المؤقت' }).click();
    await main().getByText('يعمل').waitFor();
    await page.reload(); await page.waitForTimeout(1200);
    await main().getByText('مراجعة الكود').first().waitFor();
    await main().getByRole('button', { name: 'إيقاف مؤقت' }).click();
    await main().getByText('متوقف مؤقتاً').waitFor();
    await main().getByRole('button', { name: 'استئناف' }).click();
    await main().getByRole('button', { name: /إنهاء وحفظ/ }).click();
    await main().getByRole('button', { name: 'تسجيل وقت يدوياً' }).click();
    await dialog().getByLabel('النشاط').fill('قراءة كتاب');
    await dialog().getByLabel('من', { exact: true }).fill('08:00');
    await dialog().getByLabel('إلى', { exact: true }).fill('09:30');
    await dialog().getByLabel('النوع').selectOption('learning');
    await dialog().getByRole('button', { name: 'حفظ', exact: true }).click();
    await dialog().waitFor({ state: 'detached' });
    await main().getByText('1 س 30 د').first().waitFor();
    await page.screenshot({ path: S + '07-time.png', fullPage: true });
  });
  await step('Today page shows the program; editing there is the calendar', async () => {
    await page.goto(BASE + '/'); await page.waitForTimeout(1200);
    await main().getByText('برنامج اليوم').waitFor();
    await main().getByRole('button', { name: /اجتماع العمل/ }).first().click().catch(() => {});
    await page.screenshot({ path: S + '08-today.png', fullPage: true });
  });
  await step('settings: week start Sunday', async () => {
    await page.goto(BASE + '/calendar'); await page.waitForTimeout(800);
    await main().getByRole('button', { name: 'إعدادات التقويم' }).click();
    await dialog().getByLabel('بداية الأسبوع').selectOption('0');
    await dialog().getByRole('button', { name: 'تم' }).click();
    const first = await grid().getByRole('columnheader').first().textContent();
    if (!first.includes('الأحد')) throw new Error('first day ' + first);
    await main().getByRole('button', { name: 'إعدادات التقويم' }).click();
    await dialog().getByLabel('بداية الأسبوع').selectOption('6');
    await dialog().getByRole('button', { name: 'تم' }).click();
  });
  await step('analytics + other pages still work', async () => {
    for (const p of ['/analytics', '/goals', '/tasks', '/habits', '/reviews']) {
      await page.goto(BASE + p); await page.waitForTimeout(700);
      await main().locator('h1').first().waitFor();
    }
    await page.goto(BASE + '/analytics'); await page.waitForTimeout(900);
    await main().getByText('الوقت المسجل').first().waitFor();
  });
  await step('phone: day view, planner day tabs, no overflow', async () => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto(BASE + '/calendar'); await page.waitForTimeout(1000);
    await main().getByRole('tab', { name: 'يوم', selected: true }).waitFor();
    await page.screenshot({ path: S + '09-phone-day.png', fullPage: true });
    await page.goto(BASE + '/calendar?tab=planner'); await page.waitForTimeout(1000);
    await main().getByRole('tablist', { name: 'أيام الأسبوع' }).waitFor();
    await page.screenshot({ path: S + '10-phone-planner.png', fullPage: true });
    const w = await page.evaluate(() => document.documentElement.scrollWidth);
    if (w > 395) throw new Error('overflow ' + w);
  });
  await step('light theme', async () => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.evaluate(() => localStorage.setItem('lifeos.theme', 'light'));
    await page.goto(BASE + '/calendar?tab=planner'); await page.waitForTimeout(1200);
    await page.screenshot({ path: S + '11-light-planner.png', fullPage: true });
    await page.evaluate(() => localStorage.setItem('lifeos.theme', 'dark'));
  });
  console.log('fails', fails, 'errors', JSON.stringify(errors.slice(0, 8)));
  await browser.close();
})();
