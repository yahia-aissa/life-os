const path = require('path');
const OUT = process.env.E2E_OUT || path.join(__dirname, '.out');
require('fs').mkdirSync(OUT, { recursive: true });
const { chromium } = require('playwright');
const { execFileSync } = require('child_process');
const BASE = process.env.E2E_BASE || 'http://localhost:5173';
const S = OUT + '/weekly-';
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
  // click in the editor grid of a given column index (0 = first day) at about `hour`
  const addAt = async (col, hour) => {
    const cell = main().getByRole('gridcell').nth(col);
    const box = await cell.boundingBox();
    const startHour = 7;
    await page.mouse.click(box.x + box.width / 2, box.y + 40 * (hour - startHour) + 5);
    await dialog().getByLabel('النشاط').waitFor();
  };

  await step('the tab is «البرنامج الأسبوعي الثابت» (calendar)', async () => {
    await page.goto(BASE + '/calendar'); await wait(900);
    await main().getByRole('tab', { name: 'البرنامج الأسبوعي الثابت' }).click(); await wait(500);
    await main().getByText('لا برامج بعد').waitFor();
  });

  await step('a program: work Sat→Wed (one activity, five days), Quran tied to Fajr, colour, area', async () => {
    await main().getByRole('button', { name: 'برنامج جديد' }).click();
    await main().getByLabel('اسم البرنامج').fill('البرنامج العادي');
    await addAt(0, 9);
    await dialog().getByLabel('النشاط').fill('العمل');
    for (const d of ['الأحد', 'الإثنين', 'الثلاثاء', 'الأربعاء']) await dialog().getByRole('button', { name: d }).click();
    await dialog().getByLabel('إلى: الساعة').fill('13:00');
    await dialog().getByLabel('المجال').selectOption('work');
    await dialog().getByRole('button', { name: 'حفظ', exact: true }).click(); await wait(300);
    await addAt(5, 9);
    await dialog().getByLabel('النشاط').fill('ورد القرآن');
    await dialog().getByLabel('من: ساعة أم صلاة').selectOption('fajr');
    await dialog().getByLabel('من: دقائق بعد الصلاة').fill('15');
    await dialog().getByRole('radio', { name: 'زمردي' }).click();
    await dialog().getByRole('button', { name: 'حفظ', exact: true }).click(); await wait(300);
    await main().getByRole('button', { name: 'حفظ البرنامج' }).click(); await wait(600);
    await main().getByText('البرنامج العادي').waitFor();
    await main().getByText('6 نشاطاً').waitFor();
  });

  await step('set active; copy for a season and keep the original active', async () => {
    await main().getByRole('button', { name: 'اجعله النشط' }).click(); await wait(400);
    await main().getByText('البرنامج النشط', { exact: true }).waitFor();
    await main().getByRole('button', { name: 'نسخ', exact: true }).click(); await wait(500);
    await main().getByText('البرنامج العادي (نسخة)').waitFor();
    if ((await main().getByText('البرنامج النشط', { exact: true }).count()) !== 1) throw new Error('more than one active');
  });

  // the sheet: every activity's text whole and inside its card (nothing cut, nothing dropped)
  const badCards = () => page.evaluate(() => [...document.querySelectorAll('.ws-card')].filter((c) => {
    const text = c.firstElementChild, a = c.getBoundingClientRect(), t = text.getBoundingClientRect();
    return !['full', 'line', 'area'].includes(c.dataset.fit) || t.top < a.top - 0.5 || t.bottom > a.bottom + 0.5 || t.left < a.left - 0.5 || t.right > a.right + 0.5 || text.scrollWidth > text.clientWidth + 1;
  }).map((c) => `${c.title} [${c.dataset.fit}]`));
  // prints the open sheet: right paper, one page, white to the edges, whole text
  const print = async (name, size) => {
    await main().getByLabel('مقاس الورق').selectOption(size); await wait(200);
    await page.evaluate(() => { window.__prints = 0; window.print = () => { window.__prints++; }; });
    await main().getByRole('button', { name: 'طباعة / PDF' }).click();
    if ((await page.evaluate(() => window.__prints)) !== 1) throw new Error('the print dialog did not open');
    await page.emulateMedia({ media: 'print' });
    const bad = await badCards();
    const file = `${S}${name}-${size}.pdf`;
    await page.pdf({ path: file, preferCSSPageSize: true, printBackground: true });
    await page.emulateMedia({ media: 'screen' });
    if (bad.length) throw new Error(`${size} text: ${bad.join(' | ')}`);
    const info = execFileSync('pdfinfo', [file]).toString();
    const [w, h] = /Page size:\s+([\d.]+) x ([\d.]+)/.exec(info).slice(1).map(Number);
    const want = size === 'A4' ? [842, 595] : [1191, 842];
    if (Math.abs(w - want[0]) > 3 || Math.abs(h - want[1]) > 3) throw new Error(`${size} page ${w}x${h}`);
    if (!/Pages:\s+1\b/.test(info)) throw new Error(`${size} not one page: ${info}`);
    execFileSync('pdftoppm', ['-png', '-r', '60', '-singlefile', file, file.replace('.pdf', '')]);
    // 120 dpi: the resolution at which a sliver of the page behind the sheet shows on both papers
    const pgm = execFileSync('pdftoppm', ['-gray', '-r', '120', '-singlefile', file], { maxBuffer: 1 << 24 });
    const [, W, H] = /^P5\s+(\d+)\s+(\d+)\s+255\s/.exec(pgm.subarray(0, 40).toString('latin1')).map(Number);
    const px = pgm.subarray(pgm.length - W * H);
    for (let y = 0; y < H; y++) for (const x of [0, W - 1]) if (px[y * W + x] < 250) throw new Error(`${size} dark edge at ${x},${y}`);
    for (let x = 0; x < W; x++) for (const y of [0, H - 1]) if (px[y * W + x] < 250) throw new Error(`${size} dark edge at ${x},${y}`);
  };

  await step('the sheet: work is one card across five days; prayer-tied Quran shows its rule', async () => {
    await main().getByRole('button', { name: 'الجدول والطباعة' }).first().click(); await wait(600);
    const sheet = main().getByRole('list', { name: /جدول البرنامج العادي/ });
    const work = sheet.getByRole('listitem').filter({ hasText: 'العمل' });
    await work.first().waitFor();
    if ((await work.count()) !== 1) throw new Error('work not merged: ' + await work.count());
    if (!/السبت إلى الأربعاء/.test(await work.first().getAttribute('aria-label'))) throw new Error(await work.first().getAttribute('aria-label'));
    await sheet.getByText('08:00 – 13:00').or(sheet.getByText('09:00 – 13:00')).first().waitFor();
    await sheet.getByText(/بعد الفجر بـ15 د/).waitFor();
    if (await sheet.getByText('العمل وريادة الأعمال').isVisible().catch(() => false)) throw new Error('area names are off by default');
    await main().getByRole('switch', { name: 'أسماء المجالات' }).click(); await wait(200);
    await sheet.getByText('العمل وريادة الأعمال').first().waitFor();
    await main().getByRole('switch', { name: 'أسماء المجالات' }).click();
    await main().getByRole('switch', { name: /دمج الأنشطة/ }).click(); await wait(300);
    if ((await work.count()) !== 5) throw new Error('unmerge: ' + await work.count());
    await main().getByRole('switch', { name: /دمج الأنشطة/ }).click(); await wait(300);
    const bad = await badCards(); if (bad.length) throw new Error(bad.join(' | '));
    await page.screenshot({ path: S + 'sheet.png', fullPage: true });
  });

  await step('print: A4 and A3 landscape, one page each, white to the edges', async () => {
    for (const size of ['A4', 'A3']) await print('plain', size);
    // the PDF is offered under the program's name, and the page gets its own title back
    const titles = await page.evaluate(() => { const own = document.title; window.dispatchEvent(new Event('beforeprint')); const during = document.title; window.dispatchEvent(new Event('afterprint')); return [during, document.title === own]; });
    if (titles[0] !== 'البرنامج العادي' || !titles[1]) throw new Error('title ' + titles);
    await main().getByRole('button', { name: 'البرامج' }).click(); await wait(300);
  });

  await step('a full month: short and long activities all readable; prayer times of the month it names', async () => {
    const at = (h, m = 0) => h * 60 + m;
    const blocks = [];
    const add = (days, start, end, title, color, anchor = null) => days.forEach((weekday) => blocks.push({ id: `m${blocks.length}`, weekday, start, end, title, kind: 'block', category: 'focus', flex: 'flexible', ref: null, areaId: null, notes: '', color, anchor }));
    const week = [6, 0, 1, 2, 3, 4];
    add(week, at(6), at(6, 15), 'أذكار الصباح', 'emerald');
    add(week, at(6, 15), at(7), 'مشي', 'lime');
    add([6, 0, 1, 2, 3], at(8), at(12, 30), 'دوام', 'sky');
    add([4], at(8), at(12, 30), 'بحث', 'indigo');
    add(week, at(13), at(14), 'غداء + استراحة', 'gold');
    add(week, at(14), at(17), 'مشروع التخرج & مراجعة الدروس', 'coral');
    add(week, at(17, 30), at(18), 'نزهة', 'sky', { end: { prayer: 'maghrib', offset: 0 } });
    add([6, 1, 3], at(18, 20), at(20), 'لغة إنجليزية', 'violet');
    add([0, 2, 4], at(18, 20), at(20), 'رياضة', 'rose');
    add([6], at(20), at(20, 30), 'مراجعة محفوظات الأسبوع', 'teal');
    add([0, 1, 2, 3, 4], at(20), at(22), 'قراءة + كتابة + تحضير برنامج اليوم التالي ثم النوم', 'amber');
    add([5], at(9), at(24), 'العائلة', 'orange');
    await page.evaluate((t) => new Promise((ok, no) => {
      const open = indexedDB.open('life-os');
      open.onsuccess = () => { const tx = open.result.transaction('calendar_templates', 'readwrite'); const now = new Date().toISOString(); tx.objectStore('calendar_templates').put({ ...t, id: 'e2e-month', description: '', createdAt: now, updatedAt: now, deletedAt: null, archivedAt: null }); tx.oncomplete = () => { open.result.close(); ok(); }; tx.onerror = () => no(tx.error); };
    }), { name: 'برنامج شهر فيفري 2028', blocks });
    await page.reload(); await wait(900);
    await main().locator('div').filter({ hasText: /^برنامج شهر فيفري 2028/ }).last().waitFor();
    const card = main().getByText('برنامج شهر فيفري 2028', { exact: true }).locator('xpath=ancestor::div[.//button][1]');
    await card.getByRole('button', { name: 'الجدول والطباعة' }).click(); await wait(600);
    const sheet = main().getByRole('list', { name: /جدول برنامج شهر فيفري 2028/ });
    await sheet.getByText(/^.?17:30.? – المغرب$/).first().waitFor();
    await main().getByText(/أوقات الصلاة محسوبة لـفيفري 2028/).waitFor();
    if ((await sheet.getByRole('listitem').count()) !== 16) throw new Error('cards ' + await sheet.getByRole('listitem').count());
    const bad = await badCards(); if (bad.length) throw new Error(bad.join(' | '));
    for (const size of ['A4', 'A3']) await print('month', size);
    await main().getByRole('button', { name: 'تعديل' }).click(); await wait(500);
  });

  await step('correct an activity once for all its days', async () => {
    await main().getByText('مشي').first().click();
    await dialog().getByLabel('النشاط', { exact: true }).fill('مشي سريع');
    await dialog().getByRole('switch', { name: /كل الأيام التي يتكرر فيها \(6\)/ }).click();
    await dialog().getByRole('radio', { name: 'وردي' }).click();
    await dialog().getByRole('button', { name: 'حفظ', exact: true }).click(); await wait(300);
    await main().getByRole('button', { name: 'حفظ البرنامج' }).click(); await wait(500);
    const saved = await page.evaluate(() => new Promise((ok) => { const open = indexedDB.open('life-os'); open.onsuccess = () => { const q = open.result.transaction('calendar_templates').objectStore('calendar_templates').get('e2e-month'); q.onsuccess = () => { open.result.close(); ok(q.result.blocks.filter((b) => /مشي/.test(b.title)).map((b) => `${b.title}|${b.color}|${b.start}`)); }; }; }));
    if (saved.length !== 6 || new Set(saved).size !== 1 || saved[0] !== 'مشي سريع|rose|375') throw new Error(JSON.stringify(saved));
  });

  await step('apply the program to a real week: prayer-tied time follows that day', async () => {
    await main().getByRole('button', { name: 'تطبيق', exact: true }).first().click();
    await dialog().getByLabel('البرنامج').selectOption({ label: 'البرنامج العادي' });
    await dialog().getByRole('button', { name: 'معاينة' }).click(); await wait(500);
    await dialog().getByRole('button', { name: /إضافة 6 نشاطاً/ }).click(); await wait(600);
    await dialog().getByText(/أُضيف/).waitFor();
    await dialog().getByRole('button', { name: 'تم' }).click();
    // the activities are ordinary calendar events now (prayer-tied times computed for each date: unit tests)
    await page.goto(BASE + '/calendar?view=agenda'); await wait(1000);
    await main().getByText('ورد القرآن').first().waitFor();
    await main().getByText('العمل').first().waitFor();
  });

  await step('phone layout', async () => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto(BASE + '/calendar?tab=templates'); await wait(800);
    if (await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 1)) throw new Error('overflow');
  });

  console.log('errors:', errors.length, errors.slice(0, 5));
  console.log(fails ? `${fails} FAILED` : 'ALL PASSED');
  await browser.close();
})();
