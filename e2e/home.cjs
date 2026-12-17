const path = require('path');
const OUT = process.env.E2E_OUT || path.join(__dirname, '.out');
require('fs').mkdirSync(OUT, { recursive: true });
const { chromium } = require('playwright');
const BASE = process.env.E2E_BASE || 'http://localhost:5173';
const S = OUT + '/home-';
const day = (n) => { const d = new Date(); d.setDate(d.getDate() + n); return d.toLocaleDateString('en-CA'); };
(async () => {
  const browser = await chromium.launch();
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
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
  const card = (key) => main().locator(`[data-widget="${key}"]`);
  const quickAdd = async (type, text) => {
    await card('core-pages:quick-actions').getByLabel('نوع العنصر').selectOption({ label: type });
    await card('core-pages:quick-actions').getByLabel('نص العنصر').fill(text);
    await card('core-pages:quick-actions').getByLabel('نص العنصر').press('Enter'); await wait(600);
  };

  await step('Today tab: greeting, numbers, priorities, tasks, schedule, habits, quick add, from your modules', async () => {
    await page.goto(BASE + '/'); await wait(1200);
    for (const k of ['core-pages:pulse', 'planning:priorities', 'planning:today-tasks', 'calendar:today-schedule', 'habits:today-habits', 'core-pages:quick-actions', 'core-pages:elsewhere']) await card(k).waitFor();
    if (await card('core-pages:day-summary').count()) throw new Error('day summary should be off by default');
    if (await card('goals:focus-goals').count()) throw new Error('focus goals moved to overview');
  });

  await step('quick add writes to the tasks module; checking it on Today shows at once everywhere', async () => {
    await quickAdd('مهمة جديدة', 'تسليم التقرير اليوم !1');
    await card('planning:priorities').getByText('تسليم التقرير').waitFor();
    await card('planning:today-tasks').getByText('تسليم التقرير').waitFor();
    await card('planning:priorities').getByRole('checkbox').first().click(); await wait(600);
    await card('planning:today-tasks').getByText(/1 \/ 1 منجزة/).waitFor();
    await page.goto(BASE + '/tasks'); await wait(700);
    await main().getByRole('tab', { name: /المنجزة/ }).click(); await wait(300);
    await main().getByText('تسليم التقرير').waitFor();
  });

  await step('other days: navigate, only day-following cards, the day own tasks; back to today', async () => {
    await page.goto(BASE + '/'); await wait(800);
    await quickAdd('مهمة جديدة', 'شراء هدية غداً');
    await main().getByRole('button', { name: 'اليوم التالي' }).click(); await wait(700);
    if (!page.url().includes('date=' + day(1))) throw new Error(page.url());
    await main().getByRole('heading', { name: 'يوم قادم' }).waitFor();
    await card('planning:today-tasks').getByText('شراء هدية').waitFor();
    await main().getByText(/تخص اليوم الحالي فقط/).waitFor();
    if (await card('core-pages:quick-actions').count()) throw new Error('today-only card shown on another day');
    await main().getByRole('button', { name: 'اليوم', exact: true }).last().click(); await wait(600);
    if (page.url().includes('date=')) throw new Error('not back to today');
  });

  await step('specialized modules: a family occasion today shows under «من وحداتك»; one in 5 days in the overview', async () => {
    await page.goto(BASE + '/family?tab=occasions'); await wait(800);
    for (const [title, d] of [['عقيقة ابن العم', day(0)], ['ميلاد سلمى', day(5)]]) {
      await main().getByRole('button', { name: 'مناسبة', exact: true }).click();
      await dialog().getByRole('radio', { name: 'اجتماعية' }).click();
      await dialog().getByLabel('العنوان').fill(title);
      await dialog().getByLabel('التاريخ').fill(d);
      await dialog().getByRole('button', { name: 'حفظ' }).click(); await wait(500);
    }
    await page.goto(BASE + '/'); await wait(1000);
    await card('core-pages:elsewhere').getByText('عقيقة ابن العم').waitFor();
  });

  await step('customize: hide, reorder, turn on the day summary — kept after reload', async () => {
    await main().getByRole('button', { name: 'تخصيص' }).click();
    await dialog().getByRole('switch', { name: 'إضافة سريعة' }).click();
    await dialog().getByRole('switch', { name: 'حصيلة اليوم' }).click();
    await dialog().getByRole('button', { name: 'تحريك عادات اليوم للأعلى' }).click();
    await dialog().getByRole('button', { name: 'تحريك عادات اليوم للأعلى' }).click();
    await dialog().getByRole('button', { name: 'تم' }).click(); await wait(400);
    await page.reload(); await wait(1200);
    if (await card('core-pages:quick-actions').count()) throw new Error('hidden card shown');
    await card('core-pages:day-summary').waitFor();
    await card('core-pages:day-summary').getByText(/مهام منجزة/).waitFor();
    const order = await main().locator('[data-widget]').evaluateAll((els) => els.map((e) => e.getAttribute('data-widget')));
    // habits moved up twice: now before the routine and Quran cards that came before it by default
    if (!(order.indexOf('habits:today-habits') < order.indexOf('habits:today-routines') && order.indexOf('habits:today-habits') < order.indexOf('quran:today-quran'))) throw new Error('order not kept: ' + order.join(','));
  });

  await step('Overview tab (sidebar): focus goals, projects, areas, progress, upcoming, reviews, modules', async () => {
    await side().getByRole('link', { name: 'النظرة الشاملة' }).click(); await wait(1000);
    if (!page.url().includes('tab=overview')) throw new Error(page.url());
    for (const k of ['goals:focus-goals', 'goals:active-projects', 'areas:areas-overview', 'core-pages:period-progress', 'core-pages:upcoming', 'reviews:upcoming-reviews', 'core-pages:modules-summary']) await card(k).waitFor();
    await card('core-pages:upcoming').getByText('ميلاد سلمى').waitFor();
    await card('reviews:upcoming-reviews').getByText('المراجعة الشهرية').waitFor();
    await card('core-pages:period-progress').getByText(/هذا الأسبوع/).waitFor();
    await main().getByLabel('الفترة').selectOption('month'); await wait(600);
    await card('core-pages:period-progress').getByText(/هذا الشهر/).waitFor();
    await card('core-pages:modules-summary').getByText(/المهام|نشاط/).first().waitFor();
    await page.screenshot({ path: S + 'overview.png', fullPage: true });
  });

  await step('a goal added from the overview appears in focus goals at once', async () => {
    await page.goto(BASE + '/goals'); await wait(800);
    await main().getByRole('button', { name: 'هدف جديد' }).first().click();
    await dialog().getByLabel('الهدف', { exact: true }).fill('إتقان العربية الفصحى');
    await dialog().getByRole('button', { name: /تفاصيل إضافية/ }).click();
    await dialog().getByLabel('الحالة').selectOption('active');
    await dialog().getByRole('button', { name: 'حفظ', exact: true }).click(); await wait(700);
    await page.goto(BASE + '/?tab=overview'); await wait(1000);
    await card('goals:focus-goals').getByText('إتقان العربية الفصحى').waitFor();
  });

  await step('reset to the default layout; phone layout', async () => {
    await page.goto(BASE + '/'); await wait(800);
    await main().getByRole('button', { name: 'تخصيص' }).click();
    await dialog().getByRole('button', { name: 'الترتيب الافتراضي' }).click();
    await dialog().getByRole('button', { name: 'تم' }).click(); await wait(500);
    await card('core-pages:quick-actions').waitFor();
    await page.screenshot({ path: S + 'today.png', fullPage: true });
    await page.setViewportSize({ width: 390, height: 844 });
    for (const u of ['/', '/?tab=overview', '/?date=' + day(1)]) {
      await page.goto(BASE + u); await wait(900);
      if (await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 1)) throw new Error('overflow ' + u);
    }
    await page.goto(BASE + '/'); await wait(800);
    await page.screenshot({ path: S + 'phone.png', fullPage: true });
  });

  console.log('errors:', errors.length, errors.slice(0, 5));
  console.log(fails ? `${fails} FAILED` : 'ALL PASSED');
  await browser.close();
})();
