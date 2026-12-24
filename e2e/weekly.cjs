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

  await step('timetable: work merged across five days; prayer-tied Quran shows its rule', async () => {
    await main().getByRole('button', { name: 'الجدول والطباعة' }).first().click(); await wait(600);
    const table = main().getByRole('table', { name: /جدول البرنامج العادي/ });
    await table.waitFor();
    const work = table.locator('td', { hasText: 'العمل' });
    if ((await work.count()) !== 1) throw new Error('work not merged: ' + await work.count());
    if ((await work.first().getAttribute('colspan')) !== '5') throw new Error('colspan ' + await work.first().getAttribute('colspan'));
    await table.getByText(/بعد الفجر بـ15 د/).waitFor();
    await main().getByRole('switch', { name: /دمج الأنشطة/ }).click(); await wait(300);
    if ((await table.locator('td', { hasText: 'العمل' }).count()) !== 5) throw new Error('unmerge');
    await main().getByRole('switch', { name: /دمج الأنشطة/ }).click(); await wait(300);
    await page.screenshot({ path: S + 'table.png', fullPage: true });
  });

  await step('print sheet: A4 and A3 landscape PDFs with the merged table, wall design', async () => {
    for (const size of ['A4', 'A3']) {
      await main().getByLabel('مقاس الورق').selectOption(size);
      await page.evaluate(() => { window.print = () => {}; });
      await main().getByRole('button', { name: 'طباعة / PDF' }).click(); await wait(400);
      await page.emulateMedia({ media: 'print' });
      const file = `${S}${size}.pdf`;
      await page.pdf({ path: file, preferCSSPageSize: true, printBackground: true });
      await page.emulateMedia({ media: 'screen' });
      const info = execFileSync('pdfinfo', [file]).toString();
      const m = /Page size:\s+([\d.]+) x ([\d.]+)/.exec(info);
      const [w, h] = [Number(m[1]), Number(m[2])];
      const want = size === 'A4' ? [842, 595] : [1191, 842];
      if (Math.abs(w - want[0]) > 3 || Math.abs(h - want[1]) > 3) throw new Error(`${size} page ${w}x${h}`);
      if (!/Pages:\s+1\b/.test(info)) throw new Error(`${size} not one page: ${info}`);
      execFileSync('pdftoppm', ['-png', '-r', '60', '-singlefile', file, `${S}${size}`]);
      await page.evaluate(() => window.dispatchEvent(new Event('afterprint'))); await wait(200);
    }
  });

  await step('apply the program to a real week: prayer-tied time follows that day', async () => {
    await main().getByRole('button', { name: 'البرامج' }).click(); await wait(400);
    await main().getByRole('button', { name: 'تطبيق', exact: true }).first().click();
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
