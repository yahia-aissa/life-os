const path = require('path');
const OUT = process.env.E2E_OUT || path.join(__dirname, '.out');
require('fs').mkdirSync(OUT, { recursive: true });
const { chromium } = require('playwright');
const BASE = process.env.E2E_BASE || 'http://localhost:5173';
const S = OUT + '/news-';
// a test feed served by the test itself (no real site, nothing shown that the test did not provide)
const RSS = `<?xml version="1.0"?><rss version="2.0"><channel><title>Test feed</title>
<item><title>مقال تجريبي أول</title><link>https://feeds.test/a1</link><pubDate>${new Date().toUTCString()}</pubDate></item>
<item><title>مقال تجريبي ثانٍ</title><link>https://feeds.test/a2</link></item></channel></rss>`;
(async () => {
  const browser = await chromium.launch();
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  page.setDefaultTimeout(8000);
  await page.route('https://feeds.test/rss', (r) => r.fulfill({ status: 200, contentType: 'application/rss+xml', headers: { 'access-control-allow-origin': '*' }, body: RSS }));
  await page.route('https://closed.test/rss', (r) => r.abort('failed'));
  const errors = [];
  page.on('pageerror', (e) => errors.push('pageerror ' + e.message));
  page.on('console', (m) => { if (m.type() === 'error' && !/closed\.test|ERR_FAILED/.test(m.text())) errors.push('console ' + m.text()); });
  let fails = 0;
  const step = async (name, fn) => { try { await fn(); console.log('ok  ', name); } catch (e) { fails++; console.log('FAIL', name, e.message.replace(/\x1b\[[0-9;]*m/g, '').slice(0, 600)); await page.screenshot({ path: S + 'fail-' + name.replace(/\W+/g, '_') + '.png', fullPage: true }); while (await page.getByRole('dialog').count()) { await page.keyboard.press('Escape'); await page.waitForTimeout(150); } } };
  const dialog = () => page.getByRole('dialog').last();
  const main = () => page.getByRole('main');
  const side = () => page.getByRole('complementary', { name: 'الشريط الجانبي' });
  const wait = (ms = 400) => page.waitForTimeout(ms);
  const section = (name) => main().getByRole('tab', { name }).click().then(() => wait(400));

  await step('reached from the learning section in the sidebar', async () => {
    await page.goto(BASE + '/learning'); await wait(900);
    await side().getByRole('link', { name: 'الأخبار والمعرفة' }).click(); await wait(600);
    if (!page.url().includes('tab=news')) throw new Error(page.url());
    await main().getByText('لا مقالات محفوظة').waitFor();
  });

  await step('interests: suggested ones (no duplicates) and a custom one', async () => {
    await section('الاهتمامات');
    await main().getByRole('button', { name: 'أضف المقترحة الناقصة' }).click(); await wait(300);
    await main().getByRole('button', { name: 'أضف المقترحة الناقصة' }).click(); await wait(300);
    if ((await main().getByRole('button', { name: 'الذكاء الاصطناعي', exact: true }).count()) !== 1) throw new Error('duplicate');
    await main().getByLabel('اهتمام جديد').fill('التاريخ'); await main().getByLabel('اهتمام جديد').press('Enter'); await wait(300);
    await main().getByRole('button', { name: 'التاريخ', exact: true }).waitFor();
  });

  await step('a source with an RSS feed: check, read, save an item', async () => {
    await section('المصادر');
    await main().getByRole('button', { name: 'مصدر', exact: true }).click();
    await dialog().getByLabel('الاسم').fill('موقع تجريبي');
    await dialog().getByLabel('رابط الموقع').fill('https://feeds.test');
    await dialog().getByLabel(/رابط الخلاصة/).fill('https://feeds.test/rss');
    await dialog().getByRole('button', { name: 'تحقق' }).click(); await wait(600);
    await dialog().getByText(/تعمل: 2/).waitFor();
    await dialog().getByRole('checkbox', { name: 'الذكاء الاصطناعي' }).click();
    await dialog().getByRole('button', { name: 'حفظ' }).click(); await wait(500);
    await main().getByRole('button', { name: 'قراءة الخلاصة' }).click(); await wait(800);
    await main().getByText('مقال تجريبي أول').waitFor();
    await main().getByRole('button', { name: 'حفظ' }).first().click(); await wait(500);
    await main().getByText('محفوظ').first().waitFor();
  });

  await step('a site that refuses browser reading: an honest message, no items', async () => {
    await main().getByRole('button', { name: 'مصدر', exact: true }).click();
    await dialog().getByLabel('الاسم').fill('موقع مغلق');
    await dialog().getByLabel('رابط الموقع').fill('https://closed.test');
    await dialog().getByLabel(/رابط الخلاصة/).fill('https://closed.test/rss');
    await dialog().getByRole('button', { name: 'حفظ' }).click(); await wait(500);
    await main().getByRole('button', { name: 'قراءة الخلاصة' }).last().click(); await wait(800);
    await main().getByRole('alert').filter({ hasText: 'تعذّر قراءة الخلاصة' }).waitFor();
  });

  await step('save an article by hand; the same link is refused', async () => {
    await main().getByRole('button', { name: 'مقال', exact: true }).click();
    await dialog().getByLabel('رابط المقال').fill('https://economy.test/inflation');
    await dialog().getByLabel('العنوان').fill('فهم التضخم ببساطة');
    await dialog().getByRole('checkbox', { name: 'الاقتصاد' }).click();
    await dialog().getByRole('button', { name: 'حفظ' }).click(); await wait(500);
    await main().getByRole('button', { name: 'مقال', exact: true }).click();
    await dialog().getByLabel('رابط المقال').fill('https://economy.test/inflation');
    await dialog().getByLabel('العنوان').fill('نسخة');
    await dialog().getByRole('button', { name: 'حفظ' }).click(); await wait(400);
    await dialog().getByRole('alert').filter({ hasText: 'محفوظ مسبقاً' }).waitFor();
    await page.keyboard.press('Escape'); await wait(300);
  });

  await step('reading list: later / read / favourite, filters by interest and source', async () => {
    await section('المقالات وقائمة القراءة');
    await main().getByText('فهم التضخم ببساطة').waitFor();
    await main().getByText('مقال تجريبي أول').waitFor();
    await main().getByLabel('الاهتمام').selectOption({ label: 'الاقتصاد' }); await wait(300);
    if (await main().getByText('مقال تجريبي أول').count()) throw new Error('interest filter');
    await main().getByLabel('الاهتمام').selectOption(''); await main().getByLabel('المصدر').selectOption({ label: 'موقع تجريبي' }); await wait(300);
    if (await main().getByText('فهم التضخم ببساطة').count()) throw new Error('source filter');
    await main().getByLabel('المصدر').selectOption(''); await wait(300);
    await main().getByRole('button', { name: 'قرأته' }).first().click(); await wait(400);
    await main().getByRole('radio', { name: /^مقروءة \(1\)/ }).click(); await wait(300);
    await main().getByRole('button', { name: /إضافة .* إلى المفضلة/ }).first().click(); await wait(300);
    await main().getByRole('radio', { name: /^المفضلة \(1\)/ }).waitFor();
  });

  await step('article page: a takeaway turned into a linked note', async () => {
    await main().getByRole('radio', { name: /^الكل/ }).click(); await wait(300);
    await main().getByRole('button', { name: /^فهم التضخم ببساطة / }).click(); await wait(500);
    await main().getByLabel('فائدة جديدة').fill('التضخم ارتفاع عام في الأسعار يقلل القدرة الشرائية');
    await main().getByRole('button', { name: 'إضافة' }).click(); await wait(400);
    await main().getByRole('button', { name: 'ملاحظة' }).click(); await wait(700);
    await main().getByRole('link', { name: /فائدة: فهم التضخم/ }).waitFor();
    await page.screenshot({ path: S + 'article.png', fullPage: true });
    await page.goto(BASE + '/notes'); await wait(800);
    await main().getByText(/فائدة: فهم التضخم/).first().waitFor();
  });

  await step('Ctrl+K finds the article and opens its page; the courses tab no longer lists articles', async () => {
    await page.keyboard.press('Control+k'); await wait(300);
    await page.keyboard.type('التضخم'); await wait(700);
    await page.getByRole('dialog').getByText('فهم التضخم ببساطة', { exact: true }).first().click(); await wait(800);
    if (!page.url().includes('article=')) throw new Error(page.url());
    await page.goto(BASE + '/learning?tab=courses'); await wait(800);
    if (await main().getByText('فهم التضخم ببساطة').count()) throw new Error('article in courses');
  });

  await step('phone layout', async () => {
    await page.setViewportSize({ width: 390, height: 844 });
    for (const t of ['', '&section=sources', '&section=interests']) {
      await page.goto(BASE + '/learning?tab=news' + t); await wait(700);
      if (await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 1)) throw new Error('overflow ' + t);
    }
    await page.goto(BASE + '/learning?tab=news'); await wait(600);
    await page.screenshot({ path: S + 'phone.png', fullPage: true });
    await page.setViewportSize({ width: 1440, height: 900 });
  });

  console.log('errors:', errors.length, errors.slice(0, 5));
  console.log(fails ? `${fails} FAILED` : 'ALL PASSED');
  await browser.close();
})();
