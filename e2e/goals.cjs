const path = require('path');
const OUT = process.env.E2E_OUT || path.join(__dirname, '.out');
const FIX = path.join(__dirname, 'fixtures');
require('fs').mkdirSync(OUT, { recursive: true });
const { chromium } = require('playwright');
const S = OUT + '/g-';
(async () => {
  const browser = await chromium.launch();
  const page = await browser.newPage({ viewport: { width: 1360, height: 900 } });
  page.setDefaultTimeout(8000);
  const errors = [];
  page.on('pageerror', (e) => errors.push('pageerror ' + e.message));
  page.on('console', (m) => { if (m.type() === 'error') errors.push('console ' + m.text()); });
  let fails = 0;
  const step = async (name, fn) => { try { await fn(); console.log('ok  ', name); } catch (e) { fails++; console.log('FAIL', name, e.message.slice(0, 500)); await page.screenshot({ path: S + 'fail-' + name.replace(/\W+/g, '_') + '.png', fullPage: true }); } };
  const dialog = () => page.getByRole('dialog');
  const save = async () => { await dialog().getByRole('button', { name: 'حفظ', exact: true }).click(); await dialog().waitFor({ state: 'detached' }); };
  await page.goto((process.env.E2E_BASE || 'http://localhost:5173') + '/goals');
  await page.waitForTimeout(1500);
  await page.screenshot({ path: S + '01-empty.png', fullPage: true });

  await step('create annual parent', async () => {
    await page.getByRole('button', { name: 'أنشئ هدفك الأول' }).click();
    await dialog().getByLabel('الهدف', { exact: true }).fill('إطلاق المتجر الإلكتروني');
    await dialog().getByLabel('كيف يُقاس التقدم؟').selectOption('children');
    await dialog().getByRole('radio', { name: 'عالية' }).click();
    await page.screenshot({ path: S + '02-dialog.png', fullPage: true });
    await save();
    await page.getByRole('heading', { name: 'إطلاق المتجر الإلكتروني' }).waitFor();
  });

  await step('add monthly child (manual 40, weight 2)', async () => {
    await page.getByRole('button', { name: 'هدف فرعي' }).first().click();
    await dialog().getByLabel('الهدف', { exact: true }).fill('تصميم واجهة المتجر');
    await dialog().getByLabel('المستوى الزمني').selectOption('monthly');
    await dialog().getByLabel('الفترة', { exact: true }).selectOption('m-2026-12');
    await dialog().getByLabel('النسبة الحالية (%)').fill('40');
    await dialog().getByRole('button', { name: /تفاصيل إضافية/ }).click();
    await dialog().getByLabel('الوزن بين الأهداف الشقيقة').fill('2');
    await save();
  });
  await step('add numeric child (decrease)', async () => {
    await page.getByRole('button', { name: 'هدف فرعي' }).first().click();
    await dialog().getByLabel('الهدف', { exact: true }).fill('تقليل تكلفة الاستضافة');
    await dialog().getByLabel('كيف يُقاس التقدم؟').selectOption('numeric');
    await dialog().getByRole('radio', { name: 'تقليل' }).click();
    await dialog().getByLabel('البداية').fill('100');
    await dialog().getByLabel('المستهدف').fill('50');
    await dialog().getByLabel('الحالية', { exact: true }).fill('100');
    await dialog().getByLabel('الوحدة').fill('دولار');
    await save();
  });
  await step('parent progress = weighted children', async () => {
    await page.getByRole('tab', { name: /الأهداف الفرعية/ }).click();
    // (40×2 + 0×1)/3 = 26.67 → 27%
    await page.getByText('27%').first().waitFor();
    await page.screenshot({ path: S + '03-children.png', fullPage: true });
  });
  await step('update numeric child progress', async () => {
    await page.getByRole('button', { name: /تقليل تكلفة الاستضافة/ }).click();
    await page.getByLabel('القيمة الحالية').fill('75');
    await page.getByRole('button', { name: 'تسجيل' }).click();
    await page.getByText('50%').first().waitFor();
    await page.getByRole('tab', { name: 'السجل' }).click();
    await page.getByText(/القيمة الحالية: 75/).waitFor();
    await page.screenshot({ path: S + '04-history.png', fullPage: true });
  });
  await step('breadcrumb back to parent shows 43%', async () => {
    await page.getByRole('navigation', { name: 'مسار الهدف' }).getByRole('button', { name: 'إطلاق المتجر الإلكتروني' }).click();
    // (40×2 + 50×1)/3 = 43.3
    await page.getByText('43%').first().waitFor();
  });
  await step('weekly grandchild', async () => {
    await page.getByRole('tab', { name: /الأهداف الفرعية/ }).click();
    await page.getByRole('button', { name: /تصميم واجهة المتجر/ }).click();
    await page.getByRole('button', { name: 'هدف فرعي' }).first().click();
    await dialog().getByLabel('الهدف', { exact: true }).fill('الصفحة الرئيسية');
    await dialog().getByLabel('كيف يُقاس التقدم؟').selectOption('binary');
    await save();
    await page.getByRole('tab', { name: /الأهداف الفرعية/ }).click();
    await page.getByRole('button', { name: /الصفحة الرئيسية/ }).click();
    await page.getByRole('navigation', { name: 'مسار الهدف' }).getByText('إطلاق المتجر الإلكتروني').waitFor();
    await page.getByRole('button', { name: 'إكمال' }).click();
    await dialog().getByLabel('النتيجة النهائية').fill('صفحة منشورة');
    await dialog().getByRole('button', { name: 'تأكيد الإكمال' }).click();
    await page.getByText(/اكتمل في/).waitFor();
    await page.getByRole('button', { name: 'إعادة فتح' }).click();
    await page.getByRole('tab', { name: 'السجل' }).click();
    await page.getByText(/إعادة فتح/).first().waitFor();
    await page.getByRole('button', { name: 'إكمال' }).click();
    await dialog().getByRole('button', { name: 'تأكيد الإكمال' }).click();
  });
  await step('cycle prevented in move dialog', async () => {
    await page.getByRole('navigation', { name: 'مسار الهدف' }).getByRole('button', { name: 'إطلاق المتجر الإلكتروني' }).click();
    await page.getByRole('button', { name: 'نقل' }).click();
    const opts = await dialog().getByLabel('الهدف الرئيسي').locator('option').allTextContents();
    if (opts.some((o) => /تصميم واجهة|الصفحة الرئيسية/.test(o))) throw new Error('descendants offered as parent: ' + opts);
    await dialog().getByRole('button', { name: 'إلغاء' }).click();
  });
  await step('standalone goal, KRs', async () => {
    await page.getByRole('button', { name: 'الأهداف', exact: true }).click();
    await page.getByRole('button', { name: 'هدف جديد' }).click();
    await dialog().getByLabel('الهدف', { exact: true }).fill('قراءة 24 كتاباً');
    await dialog().getByRole('radio', { name: 'OKR' }).click();
    await dialog().getByLabel('النتيجة', { exact: true }).fill('كتب منجزة');
    await dialog().getByLabel('المستهدف').fill('24');
    await dialog().getByLabel('الوحدة').fill('كتاب');
    await save();
    await page.getByRole('button', { name: 'زيادة كتب منجزة' }).click();
    await page.getByRole('button', { name: 'زيادة كتب منجزة' }).click();
    await page.getByText('8%').first().waitFor();
    await page.getByRole('button', { name: 'بدء التنفيذ' }).click();
    await page.getByRole('button', { name: 'إلى التركيز' }).click();
    await page.getByText(/أُضيف إلى تركيز/).waitFor();
  });
  await step('overview dashboard', async () => {
    await page.getByRole('button', { name: 'الأهداف', exact: true }).click();
    await page.getByRole('tab', { name: 'لوحة الأهداف' }).waitFor();
    await page.getByRole('tab', { name: 'شهر' }).click();
    await page.getByText('ديسمبر 2026').first().waitFor();
    await page.screenshot({ path: S + '05-overview-month.png', fullPage: true });
    await page.getByRole('tab', { name: 'سنة' }).click();
    await page.screenshot({ path: S + '06-overview-year.png', fullPage: true });
  });
  await step('views', async () => {
    await page.getByRole('tab', { name: 'كل الأهداف' }).click();
    await page.getByLabel('الحالة', { exact: true }).selectOption('');
    for (const [label, name] of [['بطاقات', 'grid'], ['قائمة', 'list'], ['شجرة', 'tree'], ['لوحة الحالات', 'kanban'], ['خط زمني', 'timeline']]) {
      await page.getByRole('radio', { name: label }).click();
      await page.waitForTimeout(300);
      await page.screenshot({ path: S + '07-view-' + name + '.png', fullPage: true });
    }
    await page.getByRole('radio', { name: 'شجرة' }).click();
    await page.getByRole('tree').getByRole('treeitem').first().waitFor();
    const n = await page.getByRole('treeitem').count();
    if (n < 5) throw new Error('tree items ' + n);
  });
  await step('tree: collapse, branch focus, add child', async () => {
    await page.getByRole('main').getByRole('button', { name: 'طي', exact: true }).first().click();
    await page.getByRole('main').getByRole('button', { name: 'توسيع', exact: true }).first().click();
    await page.getByRole('button', { name: 'التركيز على فرع تصميم واجهة المتجر' }).click({ force: true });
    await page.getByText('عرض فرع واحد فقط').waitFor();
    await page.getByRole('button', { name: 'عرض الشجرة كاملة' }).click();
    await page.getByRole('button', { name: 'هدف فرعي لـقراءة 24 كتاباً' }).click({ force: true });
    await dialog().getByLabel('الهدف', { exact: true }).fill('قراءة كتاب في الإدارة');
    await save();
  });
  await step('kanban move status via select', async () => {
    await page.getByRole('radio', { name: 'لوحة الحالات' }).click();
    await page.setViewportSize({ width: 600, height: 900 });
    await page.getByLabel('نقل قراءة كتاب في الإدارة إلى حالة').selectOption('paused');
    await page.getByRole('region', { name: 'متوقف مؤقتاً' }).getByText('قراءة كتاب في الإدارة').waitFor();
    await page.setViewportSize({ width: 1360, height: 900 });
  });
  await step('season + seasonal goal (overlapping months)', async () => {
    await page.getByRole('tab', { name: 'الفترات والمراجعات' }).click();
    await page.getByRole('button', { name: 'موسم', exact: true }).click();
    await dialog().getByLabel('الاسم').fill('رمضان 1448');
    await dialog().getByLabel('البداية').fill('2027-02-08');
    await dialog().getByLabel('النهاية').fill('2027-03-09');
    await save();
    await page.getByRole('button', { name: /رمضان 1448/ }).first().click();
    await page.getByRole('button', { name: 'هدف جديد' }).click();
    await dialog().getByLabel('الهدف', { exact: true }).fill('ختمتان في رمضان');
    await save();
    await page.getByRole('navigation', { name: 'مسار الهدف' }).getByRole('button', { name: 'الأهداف' }).click();
    await page.getByRole('tab', { name: 'الفترات والمراجعات' }).click();
    await page.getByText('ختمتان في رمضان').first().waitFor();
    await page.screenshot({ path: S + '08-season.png', fullPage: true });
  });
  await step('past month review moves goal', async () => {
    await page.getByRole('tab', { name: 'لوحة الأهداف' }).click();
    await page.getByRole('tab', { name: 'شهر' }).click();
    await page.getByRole('button', { name: 'الفترة السابقة' }).click();
    await page.getByText('نوفمبر 2026').first().waitFor();
    await page.getByRole('button', { name: 'هدف جديد' }).click();
    await dialog().getByLabel('الهدف', { exact: true }).fill('تنظيم الملفات');
    await dialog().getByLabel('النسبة الحالية (%)').fill('60');
    await save();
    await page.getByRole('navigation', { name: 'مسار الهدف' }).getByRole('button', { name: 'الأهداف' }).click();
    await page.getByRole('tab', { name: 'الفترات والمراجعات' }).click();
    await page.getByText(/انتهت نوفمبر 2026/).waitFor();
    await page.getByRole('button', { name: 'مراجعة الفترة' }).click();
    await dialog().getByLabel('قرار تنظيم الملفات').selectOption('move');
    await dialog().getByLabel('الفترة الجديدة لـتنظيم الملفات').selectOption('m-2026-12');
    await dialog().getByLabel('الدروس المستفادة').fill('ابدأ مبكراً');
    await page.screenshot({ path: S + '09-review.png', fullPage: true });
    await dialog().getByRole('button', { name: 'حفظ المراجعة' }).click();
    await dialog().waitFor({ state: 'detached' });
    await page.getByRole('button', { name: /مراجعة/ }).filter({ hasText: 'مكتملة' }).click();
    await page.getByText('ابدأ مبكراً').waitFor();
    await page.getByText(/نقل إلى فترة جديدة/).waitFor();
  });
  await step('archive, delete, restore', async () => {
    await page.getByRole('tab', { name: 'كل الأهداف' }).click();
    await page.getByRole('tab', { name: 'الكل' }).click();
    await page.getByRole('radio', { name: 'قائمة' }).click();
    await page.getByRole('button', { name: /تنظيم الملفات/ }).click();
    await page.getByRole('tab', { name: 'السجل' }).click();
    await page.getByText(/مراجعة نوفمبر 2026/).first().waitFor();
    await page.getByRole('main').getByRole('button', { name: 'المزيد' }).click();
    await page.getByRole('button', { name: 'أرشفة' }).click();
    await page.getByText(/أُرشف الهدف/).waitFor();
    await page.getByRole('main').getByRole('button', { name: 'المزيد' }).click();
    await page.getByRole('button', { name: 'حذف…' }).click();
    await page.getByRole('button', { name: 'تأكيد الحذف' }).click();
    await page.getByRole('tab', { name: 'كل الأهداف' }).click();
    await page.getByRole('button', { name: /المحذوفة/ }).click();
    await page.getByRole('button', { name: 'استعادة' }).click();
    await page.getByLabel('إظهار المؤرشفة').check();
    await page.getByRole('button', { name: /تنظيم الملفات/ }).waitFor();
  });
  await step('reports', async () => {
    await page.getByRole('tab', { name: 'التقارير' }).click();
    await page.getByText('نسبة الإكمال').waitFor();
    await page.screenshot({ path: S + '10-reports.png', fullPage: true });
  });
  await step('reload persistence', async () => {
    await page.reload();
    await page.waitForTimeout(1200);
    await page.getByRole('tab', { name: 'كل الأهداف' }).click();
    await page.getByRole('radio', { name: 'قائمة', checked: true }).waitFor();
    await page.getByRole('button', { name: /إطلاق المتجر الإلكتروني/ }).waitFor();
  });
  await step('focus goals on the home overview', async () => {
    // since ADR-0022 the focus goals card lives on the Overview tab of the home page
    await page.goto((process.env.E2E_BASE || 'http://localhost:5173') + '/?tab=overview');
    await page.waitForTimeout(1500);
    await page.getByText('أهداف في التركيز').waitFor();
    await page.getByRole('link', { name: /قراءة 24 كتاباً/ }).waitFor();
  });
  await step('areas page still works', async () => {
    await page.goto((process.env.E2E_BASE || 'http://localhost:5173') + '/areas');
    await page.waitForTimeout(1000);
  });
  await step('mobile', async () => {
    const m = page; await m.setViewportSize({ width: 390, height: 844 });
    m.on('pageerror', (e) => errors.push('m pageerror ' + e.message));
    await m.goto((process.env.E2E_BASE || 'http://localhost:5173') + '/goals');
    await m.waitForTimeout(1500);
    await m.screenshot({ path: S + '11-m-overview.png', fullPage: true });
    await m.getByRole('tab', { name: 'كل الأهداف' }).click();
    await m.getByRole('radio', { name: 'شجرة' }).click();
    await m.screenshot({ path: S + '12-m-tree.png', fullPage: true });
    await m.getByRole('tree').getByRole('button', { name: 'إطلاق المتجر الإلكتروني', exact: true }).click();
    await m.waitForTimeout(500);
    await m.screenshot({ path: S + '13-m-detail.png', fullPage: true });
    const w = await m.evaluate(() => document.documentElement.scrollWidth);
    if (w > 395) throw new Error('horizontal overflow ' + w);
  });
  await step('light theme', async () => {
    await page.setViewportSize({ width: 1360, height: 900 });
    await page.evaluate(() => localStorage.setItem('lifeos.theme', 'light'));
    await page.goto((process.env.E2E_BASE || 'http://localhost:5173') + '/goals');
    await page.waitForTimeout(1200);
    await page.screenshot({ path: S + '14-light-overview.png', fullPage: true });
    await page.getByRole('tab', { name: 'كل الأهداف' }).click();
    await page.getByRole('radio', { name: 'خط زمني' }).click();
    await page.screenshot({ path: S + '15-light-timeline.png', fullPage: true });
  });
  console.log('fails', fails, 'errors', JSON.stringify(errors.slice(0, 10)));
  await browser.close();
})();
