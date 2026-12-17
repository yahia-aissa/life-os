const path = require('path');
const OUT = process.env.E2E_OUT || path.join(__dirname, '.out');
const FIX = path.join(__dirname, 'fixtures');
require('fs').mkdirSync(OUT, { recursive: true });
const { chromium } = require('playwright');
const S = OUT + '/sk-';
const BASE = process.env.E2E_BASE || 'http://localhost:5173';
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
  const wait = (ms = 400) => page.waitForTimeout(ms);

  await step('skills tab is reachable from the sidebar and starts empty', async () => {
    await page.goto(BASE + '/learning'); await wait(900);
    await page.getByRole('link', { name: 'المهارات' }).first().click(); await wait(600);
    if (!page.url().includes('tab=skills')) throw new Error('url ' + page.url());
    await main().getByText('ابدأ بمهارة واحدة').waitFor();
  });

  await step('add a skill: category, current and target level, priority → opens its page', async () => {
    await main().getByRole('button', { name: 'أضف مهارة' }).click();
    await dialog().getByLabel('المهارة').fill('اللغة الإنجليزية');
    await dialog().getByLabel('التصنيف').fill('لغات');
    await dialog().getByRole('radio', { name: 'مبتدئ' }).first().click();
    await dialog().getByRole('radio', { name: 'متقدم' }).nth(1).click();
    await dialog().getByRole('switch', { name: /أولوية/ }).click();
    await dialog().getByRole('button', { name: 'حفظ' }).click(); await wait(600);
    if (!page.url().includes('skill=')) throw new Error('not on skill page ' + page.url());
    await main().getByText('المستهدف:').waitFor();
    await main().getByRole('heading', { name: 'اللغة الإنجليزية' }).waitFor();
  });

  await step('target below current is refused', async () => {
    await main().getByRole('button', { name: 'تعديل', exact: true }).click();
    await dialog().getByRole('radio', { name: 'محترف' }).first().click();
    await dialog().getByRole('button', { name: 'حفظ' }).click(); await wait(300);
    await dialog().getByRole('alert').filter({ hasText: 'المستهدف' }).waitFor();
    await page.keyboard.press('Escape'); await wait(300);
  });

  await step('roadmap: stages and topics, toggle a topic → progress', async () => {
    await main().getByRole('button', { name: 'بناء المسار' }).click();
    await dialog().getByLabel('مواضيع المرحلة 1').fill('القواعد الأساسية\nالمفردات اليومية');
    await dialog().getByRole('button', { name: 'مرحلة', exact: true }).click();
    await dialog().getByLabel('عنوان المرحلة 2').fill('المحادثة');
    await dialog().getByLabel('مواضيع المرحلة 2').fill('محادثة قصيرة');
    await dialog().getByRole('button', { name: 'حفظ المسار' }).click(); await wait(500);
    await main().getByText('مسار التعلم · 0/3').waitFor();
    await main().getByRole('checkbox', { name: 'القواعد الأساسية' }).click(); await wait(400);
    await main().getByText('مسار التعلم · 1/3').waitFor();
    await main().getByText('33%').waitFor();
  });

  await step('self-assessment updates the current level and is kept in history', async () => {
    await main().getByRole('button', { name: 'قيّم مستواك' }).click();
    await dialog().getByRole('radio', { name: 'متوسط' }).click();
    await dialog().getByLabel(/ما الذي يدل/).fill('أفهم مقالات بسيطة');
    await dialog().getByRole('button', { name: 'حفظ التقييم' }).click(); await wait(500);
    await main().getByText('أفهم مقالات بسيطة').waitFor();
    if (!(await main().getByText(/الحالي: متوسط/).count())) throw new Error('level not updated');
  });

  await step('resources: a course with a link; a library book linked to the skill', async () => {
    await main().getByRole('button', { name: 'مورد', exact: true }).click();
    await dialog().getByRole('radio', { name: 'دورة' }).click();
    await dialog().getByLabel('العنوان').fill('دورة المحادثة');
    await dialog().getByLabel('الرابط (اختياري)').fill('ftp://x');
    await dialog().getByRole('button', { name: 'حفظ' }).click(); await wait(300);
    await dialog().getByRole('alert').waitFor();
    await dialog().getByLabel('الرابط (اختياري)').fill('https://example.com/course');
    await dialog().getByRole('button', { name: 'حفظ' }).click(); await wait(500);
    const a = main().getByRole('link', { name: 'دورة المحادثة' });
    if ((await a.getAttribute('href')) !== 'https://example.com/course') throw new Error('href');
    await main().getByRole('button', { name: 'مورد', exact: true }).click();
    await dialog().getByRole('radio', { name: 'كتاب' }).click();
    await dialog().getByLabel('العنوان').fill('English Grammar in Use');
    await dialog().getByRole('button', { name: 'حفظ' }).click(); await wait(500);
    await main().getByRole('link', { name: 'English Grammar in Use' }).waitFor();
  });

  await step('learning session with time tracking → one entry in the calendar', async () => {
    await main().getByRole('button', { name: 'جلسة تعلم' }).click();
    await dialog().getByLabel('المدة بالدقائق').fill('45');
    await dialog().getByRole('switch', { name: /تتبع الوقت/ }).click();
    await dialog().getByLabel('ما الذي تعلمته؟').fill('زمن المضارع التام');
    await dialog().getByRole('button', { name: 'حفظ' }).click(); await wait(800);
    await main().getByText('زمن المضارع التام').waitFor();
    await main().getByText('· في تتبع الوقت').waitFor();
    if ((await main().getByText('زمن المضارع التام').count()) !== 1) throw new Error('session duplicated');
  });

  await step('practice: new exercise task linked; note created and linked', async () => {
    await main().getByRole('button', { name: /تمرين جديد/ }).click(); await wait(700);
    await main().getByRole('link', { name: 'تمرين: اللغة الإنجليزية' }).waitFor();
    await main().getByRole('button', { name: 'ملاحظة جديدة' }).click(); await wait(700);
    await main().getByRole('link', { name: 'مهارة: اللغة الإنجليزية' }).waitFor();
  });

  await step('pin; dashboard shows priority, stats; All view summary; Ctrl+K finds the skill', async () => {
    await page.screenshot({ path: S + 'detail.png', fullPage: true });
    await main().getByRole('button', { name: /تثبيت/ }).first().click(); await wait(300);
    await main().getByRole('button', { name: 'المهارات' }).first().click(); await wait(600);
    await main().getByText('أولويات التعلم الحالية').waitFor();
    await main().getByText(/التالي: المفردات اليومية/).waitFor();
    await main().getByText('45 د').first().waitFor();
    await page.screenshot({ path: S + 'dashboard.png', fullPage: true });
    await page.goto(BASE + '/learning'); await wait(800);
    await main().getByRole('button', { name: 'اللغة الإنجليزية' }).click(); await wait(600);
    if (!page.url().includes('skill=')) throw new Error('summary link');
    await page.keyboard.press('Control+k'); await wait(300);
    await page.keyboard.type('الإنجليزية'); await wait(600);
    await page.getByRole('dialog').getByText('اللغة الإنجليزية').first().waitFor();
    await page.keyboard.press('Escape');
  });

  await step('the time entry exists in time tracking', async () => {
    await page.goto(BASE + '/calendar?tab=time'); await wait(900);
    await main().getByText('اللغة الإنجليزية').first().waitFor();
  });

  await step('phone layout', async () => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto(BASE + '/learning?tab=skills'); await wait(800);
    await page.screenshot({ path: S + 'phone.png', fullPage: true });
    const over = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 1);
    if (over) throw new Error('horizontal overflow');
    await page.setViewportSize({ width: 1440, height: 900 });
  });

  await step('delete skill (resources stay)', async () => {
    await page.goto(BASE + '/learning?tab=skills'); await wait(700);
    await main().getByRole('button', { name: /اللغة الإنجليزية/ }).last().click(); await wait(500);
    await main().getByRole('button', { name: 'حذف المهارة' }).click();
    await dialog().getByRole('button', { name: 'حذف' }).click(); await wait(600);
    await main().getByText('ابدأ بمهارة واحدة').waitFor();
    await page.goto(BASE + '/learning?tab=books'); await wait(700);
    await main().getByText('English Grammar in Use').first().waitFor();
  });

  console.log('errors:', errors.length, errors.slice(0, 5));
  console.log(fails ? `${fails} FAILED` : 'ALL PASSED');
  await browser.close();
})();
