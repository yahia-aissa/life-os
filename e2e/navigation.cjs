const path = require('path');
const OUT = process.env.E2E_OUT || path.join(__dirname, '.out');
const FIX = path.join(__dirname, 'fixtures');
require('fs').mkdirSync(OUT, { recursive: true });
const { chromium } = require('playwright');
const S = OUT + '/n-';
const BASE = process.env.E2E_BASE || 'http://localhost:5173';
(async () => {
  const browser = await chromium.launch();
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  page.setDefaultTimeout(8000);
  const errors = [];
  page.on('pageerror', (e) => errors.push('pageerror ' + e.message));
  page.on('console', (m) => { if (m.type() === 'error') errors.push('console ' + m.text()); });
  let fails = 0;
  const step = async (name, fn) => { try { await fn(); console.log('ok  ', name); } catch (e) { fails++; console.log('FAIL', name, e.message.slice(0, 600)); await page.screenshot({ path: S + 'fail-' + name.replace(/\W+/g, '_') + '.png', fullPage: true }); } };
  const side = () => page.getByRole('complementary', { name: 'الشريط الجانبي' });
  const dialog = () => page.getByRole('dialog');
  const path = () => new URL(page.url()).pathname + new URL(page.url()).search;
  await page.goto(BASE + '/');
  await page.waitForTimeout(1500);
  await page.screenshot({ path: S + '01-home.png' });

  await step('every sidebar page opens', async () => {
    const links = side().locator('a[data-nav-item]');
    const hrefs = await links.evaluateAll((els) => els.map((e) => [e.getAttribute('href'), e.textContent.trim()]));
    if (hrefs.length < 15) throw new Error('only ' + hrefs.length + ' links: ' + JSON.stringify(hrefs));
    for (const [href, label] of hrefs) {
      await side().locator(`a[href="${href}"]`).first().click();
      await page.waitForTimeout(250);
      if (path() !== href) throw new Error(`${label}: went to ${path()} not ${href}`);
      await page.locator('main h1').first().waitFor();
      // a page and its active section are both marked; the clicked link must be one of them
      const cur = await side().locator('a[aria-current="page"]').evaluateAll((els) => els.map((e) => e.getAttribute('href')));
      if (!cur.includes(href)) throw new Error(`${label}: active is ${cur.join(', ')}`);
    }
    console.log('     pages:', hrefs.map((h) => h[1]).join(' | '));
  });
  await step('sidebar shows main headings only; sections are the page tabs', async () => {
    await page.goto(BASE + '/vision?tab=values');
    await page.waitForTimeout(600);
    if (await side().getByRole('link', { name: 'القيم والمبادئ' }).count()) throw new Error('section link in sidebar');
    if (await side().locator('ul[aria-label^="أقسام"]').count()) throw new Error('section list in sidebar');
    if ((await side().getByRole('link', { name: 'رؤيتي' }).getAttribute('aria-current')) !== 'page') throw new Error('parent not active');
    await page.getByRole('main').getByRole('tab', { name: 'القيم والمبادئ', selected: true }).waitFor();
    await page.getByRole('main').getByRole('tab', { name: 'لوحة الرؤية' }).click();
    if (path() !== '/vision?tab=board') throw new Error(path());
    await page.goto(BASE + '/learning?tab=books');
    await page.waitForTimeout(500);
    await page.getByRole('tab', { name: 'الكتب', selected: true }).waitFor();
    await page.getByRole('main').getByRole('tab', { name: 'المهارات' }).click();
    await page.getByRole('tab', { name: 'المهارات', selected: true }).waitFor();
    await page.screenshot({ path: S + '02-sections.png' });
  });
  await step('collapse group, persists, active stays visible', async () => {
    await page.goto(BASE + '/learning'); await page.waitForTimeout(600);
    const hdr = side().getByRole('button', { name: /المعرفة والتطوير/ });
    await hdr.click();
    if ((await hdr.getAttribute('aria-expanded')) !== 'false') throw new Error('not collapsed');
    await page.reload(); await page.waitForTimeout(800);
    if ((await side().getByRole('button', { name: /المعرفة والتطوير/ }).getAttribute('aria-expanded')) !== 'false') throw new Error('not persisted');
    // we are on /learning (inside the closed group): it is still shown and marked
    await side().locator('a[aria-current="page"][href="/learning"]').waitFor();
    await page.screenshot({ path: S + '03-group-closed.png' });
    await side().getByRole('button', { name: /المعرفة والتطوير/ }).click();
  });
  await step('compact mode, tooltip, persists', async () => {
    await side().getByRole('button', { name: 'تصغير الشريط الجانبي' }).click();
    await page.waitForTimeout(300);
    const w = await side().evaluate((e) => e.getBoundingClientRect().width);
    if (w > 90) throw new Error('width ' + w);
    await side().getByRole('link', { name: 'الأهداف' }).hover();
    await page.getByRole('tooltip').filter({ hasText: 'الأهداف' }).waitFor();
    await page.screenshot({ path: S + '04-compact.png' });
    await page.reload(); await page.waitForTimeout(800);
    await side().getByRole('button', { name: 'توسيع الشريط الجانبي' }).click();
    await page.keyboard.press('Control+\\');
    await side().getByRole('button', { name: 'توسيع الشريط الجانبي' }).waitFor();
    await page.keyboard.press('Control+\\');
    await side().getByRole('button', { name: 'تصغير الشريط الجانبي' }).waitFor();
  });
  await step('keyboard: arrows move between links', async () => {
    await side().getByRole('link', { name: 'المهام' }).focus();
    await page.keyboard.press('ArrowDown');
    const name = await page.evaluate(() => document.activeElement.textContent.trim());
    if (!/التقويم/.test(name)) throw new Error('focused ' + name);
  });
  await step('palette: create goal, task, project via quick actions', async () => {
    await page.keyboard.press('Control+k');
    await page.getByRole('combobox', { name: 'بحث شامل' }).fill('إطلاق مدونة شخصية');
    await dialog().getByRole('option', { name: /هدف جديد: «إطلاق مدونة شخصية»/ }).click();
    await page.waitForURL(/goals\?id=/);
    if (!path().startsWith('/goals?id=')) throw new Error(path());
    await page.getByRole('heading', { name: 'إطلاق مدونة شخصية' }).waitFor();
    await page.keyboard.press('Control+k');
    await page.getByRole('combobox', { name: 'بحث شامل' }).fill('شراء كتاب غداً');
    await dialog().getByRole('option', { name: /مهمة جديدة/ }).click();
    await page.waitForURL(/tasks/);
    if (path() !== '/tasks') throw new Error(path());
    await page.getByRole('tab', { name: /القادمة/ }).click();
    await page.getByText('شراء كتاب').first().waitFor();
    await page.keyboard.press('Control+k');
    await page.getByRole('combobox', { name: 'بحث شامل' }).fill('تصميم الموقع');
    await dialog().getByRole('option', { name: /مشروع جديد/ }).click();
    await page.waitForURL(/projects\?id=/);
    if (!path().startsWith('/projects?id=')) throw new Error(path());
    await page.getByText('تصميم الموقع').first().waitFor();
    await page.screenshot({ path: S + '05-projects.png' });
  });
  await step('palette: grouped results incl. pages', async () => {
    await page.keyboard.press('Control+k');
    await page.getByRole('combobox', { name: 'بحث شامل' }).fill('القيم');
    await dialog().getByRole('group', { name: 'الصفحات والأقسام' }).waitFor();
    await page.screenshot({ path: S + '06-palette.png' });
    await page.getByRole('combobox', { name: 'بحث شامل' }).fill('مدونة');
    await dialog().getByRole('group', { name: 'الأهداف' }).getByRole('option').first().waitFor();
    await page.keyboard.press('ArrowDown');
    await page.keyboard.press('ArrowUp');
    console.log('     selected:', (await page.locator('[role=option][aria-selected=true]').innerText()).replace(/\n/g, ' '), '| list:', (await page.getByRole('listbox').innerText()).replace(/\n+/g, ' | ').slice(0, 300));
    await page.keyboard.press('Enter');
    await page.waitForTimeout(400);
    if (!path().startsWith('/goals?id=')) throw new Error(path());
  });
  await step('pins: goal, area, page, project; reorder; remove; deleted item', async () => {
    await page.getByRole('button', { name: /تثبيت إطلاق مدونة شخصية/ }).click();
    await side().getByRole('list', { name: 'الاختصارات' }).getByRole('link', { name: 'إطلاق مدونة شخصية' }).waitFor();
    await page.goto(BASE + '/areas'); await page.waitForTimeout(600);
    await page.locator('main a[href^="/areas?id="]').first().click();
    await page.waitForTimeout(500);
    const areaName = (await page.locator('main h1').first().textContent()).trim();
    await page.getByRole('button', { name: new RegExp('تثبيت ' + areaName) }).click();
    await side().getByRole('button', { name: 'إضافة اختصار' }).click();
    console.log('     dlg:', JSON.stringify(await dialog().getByRole('button', { name: /التحليلات/ }).allTextContents()));
    await dialog().getByRole('button', { name: /التحليلات/ }).first().click();
    await page.waitForTimeout(400);
    console.log('     after:', JSON.stringify(await side().getByRole('list', { name: 'الاختصارات' }).locator('li').allTextContents()));
    await page.goto(BASE + '/projects'); await page.waitForTimeout(600);
    await page.getByRole('button', { name: /تثبيت تصميم الموقع/ }).click();
    const q = side().getByRole('list', { name: 'الاختصارات' });
    await q.getByRole('link', { name: 'تصميم الموقع' }).waitFor();
    let names = await q.locator('li').allTextContents();
    if (names.length !== 4) throw new Error('pins ' + names);
    // keyboard reorder: move the last one up
    await q.getByRole('button', { name: 'إعادة ترتيب تصميم الموقع' }).focus();
    await page.keyboard.press('ArrowUp');
    await page.waitForTimeout(300);
    names = await q.locator('li').allTextContents();
    if (!names[2].includes('تصميم الموقع')) throw new Error('order ' + names);
    await q.getByRole('button', { name: 'إزالة اختصار التحليلات' }).click({ force: true });
    await page.waitForTimeout(300);
    if ((await q.locator('li').count()) !== 3) throw new Error('remove failed');
    await page.screenshot({ path: S + '07-pins.png' });
    // delete the pinned goal: the shortcut stays, marked unavailable
    await q.getByRole('link', { name: 'إطلاق مدونة شخصية' }).click();
    await page.getByRole('main').getByRole('button', { name: 'المزيد' }).click();
    await page.getByRole('button', { name: 'حذف…' }).click();
    await page.getByRole('button', { name: 'تأكيد الحذف' }).click();
    await q.getByText('عنصر غير متاح').waitFor();
    await q.getByRole('button', { name: 'إزالة اختصار عنصر غير متاح' }).click();
    await page.waitForTimeout(500);
    await page.reload(); await page.waitForTimeout(800);
    if ((await side().getByRole('list', { name: 'الاختصارات' }).locator('li').count()) !== 2) throw new Error('not persisted');
  });
  await step('link a page to an area', async () => {
    await page.goto(BASE + '/areas'); await page.waitForTimeout(600);
    await page.locator('main a[href^="/areas?id="]').first().click();
    await page.getByRole('button', { name: 'ربط صفحة' }).click();
    await dialog().getByRole('button', { name: /^التعلم/ }).first().click();
    await page.getByRole('main').getByText('التعلم').first().waitFor();
  });
  await step('settings: hide quick access + layout', async () => {
    await side().getByRole('link', { name: 'الإعدادات' }).click();
    await page.getByRole('switch', { name: /إظهار «الوصول السريع»/ }).click();
    if (await side().getByRole('heading', { name: 'الوصول السريع' }).count()) throw new Error('still visible');
    await page.getByRole('switch', { name: /إظهار «الوصول السريع»/ }).click();
    await side().getByRole('heading', { name: 'الوصول السريع' }).waitFor();
    await page.screenshot({ path: S + '08-settings.png', fullPage: true });
  });
  await step('old deep links keep working', async () => {
    await page.goto(BASE + '/goals?tab=goals&view=tree'); await page.waitForTimeout(600);
    await page.getByRole('radio', { name: 'شجرة', checked: true }).waitFor();
    if ((await side().getByRole('link', { name: 'الأهداف' }).getAttribute('aria-current')) !== 'page') throw new Error('goals not active');
    await page.goto(BASE + '/areas?tab=wheel'); await page.waitForTimeout(600);
    await page.getByText('عجلة الحياة').first().waitFor();
  });
  await step('tablet: automatic compact', async () => {
    await page.evaluate(() => { const p = JSON.parse(localStorage.getItem('lifeos.nav') || '{}'); p.compact = null; localStorage.setItem('lifeos.nav', JSON.stringify(p)); });
    await page.setViewportSize({ width: 1024, height: 800 });
    await page.reload(); await page.waitForTimeout(800);
    const w = await side().evaluate((e) => e.getBoundingClientRect().width);
    if (w > 90) throw new Error('width ' + w);
    await page.screenshot({ path: S + '09-tablet.png' });
  });
  await step('phone: bottom bar + side menu', async () => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto(BASE + '/'); await page.waitForTimeout(800);
    await page.getByRole('navigation', { name: 'التنقل السفلي' }).getByRole('button', { name: 'القائمة' }).click();
    const menu = page.getByRole('dialog', { name: 'القائمة' });
    await menu.getByRole('button', { name: /المتابعة والتقييم/ }).waitFor();
    await page.screenshot({ path: S + '10-phone-menu.png' });
    await menu.getByRole('list', { name: 'المتابعة والتقييم' }).getByRole('link', { name: 'التحليلات' }).click();
    await menu.waitFor({ state: 'detached' });
    if (path() !== '/analytics') throw new Error(path());
    const ow = await page.evaluate(() => document.documentElement.scrollWidth);
    if (ow > 395) throw new Error('overflow ' + ow);
    await page.screenshot({ path: S + '11-phone.png' });
  });
  await step('light theme', async () => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.evaluate(() => localStorage.setItem('lifeos.theme', 'light'));
    await page.evaluate(() => { const p = JSON.parse(localStorage.getItem('lifeos.nav') || '{}'); p.compact = false; localStorage.setItem('lifeos.nav', JSON.stringify(p)); });
    await page.goto(BASE + '/goals'); await page.waitForTimeout(900);
    await page.screenshot({ path: S + '12-light.png' });
    await page.evaluate(() => localStorage.setItem('lifeos.theme', 'dark'));
  });
  console.log('fails', fails, 'errors', JSON.stringify(errors.slice(0, 10)));
  await browser.close();
})();
