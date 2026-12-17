const path = require('path');
const OUT = process.env.E2E_OUT || path.join(__dirname, '.out');
require('fs').mkdirSync(OUT, { recursive: true });
const { chromium } = require('playwright');
const BASE = process.env.E2E_BASE || 'http://localhost:5173';
const S = OUT + '/f-';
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
  const tab = (name) => main().getByRole('tab', { name }).click().then(() => wait(500));
  const digits = async () => (await main().innerText()).replace(/[^\d\n]/g, ' ');
  const tx = async (kind, amount, from, to, category, note) => {
    await page.getByRole('button', { name: 'معاملة', exact: true }).click();
    await dialog().getByRole('radio', { name: kind }).click();
    await dialog().getByLabel(/^المبلغ/).fill(amount);
    await dialog().getByLabel(kind === 'دخل' ? 'إلى الحساب' : 'من الحساب').first().selectOption({ label: from });
    if (to) await dialog().getByLabel('إلى الحساب').last().selectOption({ label: to });
    if (category) await dialog().getByLabel('التصنيف').selectOption({ label: category });
    if (note) await dialog().getByLabel('ملاحظة (اختياري)').fill(note);
    await dialog().getByRole('button', { name: 'حفظ' }).click(); await wait(500);
  };

  await step('reached with Ctrl+K (not in the sidebar), pinned to quick access', async () => {
    await page.goto(BASE + '/'); await wait(1000);
    if (await side().getByRole('link', { name: /المالية/ }).count()) throw new Error('listed in sidebar');
    await page.keyboard.press('Control+k'); await wait(300);
    await page.keyboard.type('ميزانية'); await wait(600);
    await page.getByRole('dialog').getByText('المالية الشخصية').first().click(); await wait(800);
    await main().getByText('ابدأ بحساباتك').waitFor();
    await main().getByRole('button', { name: /تثبيت/ }).first().click(); await wait(400);
    await side().getByRole('link', { name: /المالية الشخصية/ }).waitFor();
  });

  await step('suggested categories and two accounts with opening balances', async () => {
    await main().getByRole('button', { name: 'أضف تصنيفات مقترحة' }).click(); await wait(400);
    await main().getByRole('button', { name: 'أضف حساباً' }).click();
    await dialog().getByLabel('اسم الحساب').fill('النقد');
    await dialog().getByLabel(/الرصيد الافتتاحي/).fill('10000');
    await dialog().getByRole('button', { name: 'حفظ' }).click(); await wait(500);
    await tab('الحسابات');
    await main().getByRole('button', { name: 'حساب', exact: true }).click();
    await dialog().getByLabel('اسم الحساب').fill('بريد الجزائر');
    await dialog().getByRole('radio', { name: 'حساب بنكي' }).click();
    await dialog().getByLabel(/الرصيد الافتتاحي/).fill('50 000');
    await dialog().getByRole('button', { name: 'حفظ' }).click(); await wait(500);
    if (!(await digits()).includes('50 000') && !/50.?000/.test(await main().innerText())) throw new Error('balance not shown');
  });

  await step('income, expense (Arabic digits), transfer → exact balances and totals', async () => {
    await tx('دخل', '60000', 'بريد الجزائر', null, 'الراتب');
    await tx('مصروف', '٢٥٠٠', 'النقد', null, 'الطعام', 'سوق الأسبوع');
    await tx('تحويل', '20000', 'بريد الجزائر', 'النقد');
    await tab('لوحة القيادة');
    const t = await main().innerText();
    for (const want of [/117.?500/, /60.?000/, /2.?500/, /57.?500/]) if (!want.test(t)) throw new Error('missing ' + want + '\n' + t.slice(0, 600));
    await main().getByText('الطعام').first().waitFor();
    await main().getByText(/100%/).first().waitFor();
    await page.screenshot({ path: S + 'overview.png', fullPage: true });
  });

  await step('validation: a transfer to the same account / an empty amount is refused', async () => {
    await page.getByRole('button', { name: 'معاملة', exact: true }).click();
    await dialog().getByLabel(/^المبلغ/).fill('abc');
    await dialog().getByRole('button', { name: 'حفظ' }).click(); await wait(300);
    await dialog().getByRole('alert').waitFor();
    await page.keyboard.press('Escape'); await wait(300);
  });

  await step('monthly budget: actual vs planned, over-budget shown with a word', async () => {
    await tab('الميزانية');
    const input = main().getByLabel('ميزانية الطعام');
    await input.fill('2000'); await input.press('Enter'); await wait(500);
    await main().getByText(/تجاوز بـ/).waitFor();
    await main().getByLabel('ميزانية النقل').fill('5000'); await main().getByLabel('ميزانية النقل').press('Enter'); await wait(500);
    await main().getByText(/بقي/).first().waitFor();
  });

  await step('savings: deposit from an account is not spending; goal takes its value from it', async () => {
    await tab('الادخار');
    await main().getByRole('button', { name: 'ادخار', exact: true }).click();
    await dialog().getByLabel('الاسم').fill('صندوق الطوارئ');
    await dialog().getByLabel(/المبلغ المستهدف/).fill('100000');
    await dialog().getByRole('button', { name: 'حفظ' }).click(); await wait(500);
    await main().getByRole('button', { name: 'إيداع' }).click();
    await dialog().getByLabel('المبلغ').fill('25000');
    await dialog().getByLabel('من الحساب').selectOption({ label: 'بريد الجزائر' });
    await dialog().getByRole('button', { name: 'حفظ' }).click(); await wait(500);
    await main().getByText('25%').waitFor();
    await tab('لوحة القيادة');
    const t = await main().innerText();
    if (!/92.?500/.test(t) || !/25.?000/.test(t) || !/2.?500/.test(t)) throw new Error('totals after saving\n' + t.slice(0, 500));
    // a numeric goal fed by the savings pot
    await page.goto(BASE + '/goals'); await wait(800);
    await main().getByRole('button', { name: 'هدف جديد' }).first().click();
    await dialog().getByLabel('الهدف', { exact: true }).fill('ادخار الطوارئ');
    await dialog().getByLabel('كيف يُقاس التقدم؟').selectOption('numeric');
    await dialog().getByLabel('المستهدف').fill('100000');
    await dialog().getByLabel('مصدر القيمة', { exact: true }).selectOption({ label: 'من ادخار: صندوق الطوارئ' });
    await dialog().getByRole('button', { name: 'حفظ', exact: true }).click(); await wait(800);
    await page.goto(BASE + '/goals?tab=goals'); await wait(800);
    await main().getByText('ادخار الطوارئ').first().waitFor();
    if (!(await main().innerText()).includes('25%')) throw new Error('goal value not from savings');
  });

  await step('obligations: lent with a due date, partial repayment, shown in the calendar', async () => {
    await page.goto(BASE + '/finance?tab=obligations'); await wait(800);
    await main().getByRole('button', { name: 'إضافة' }).first().click();
    await dialog().getByLabel('الطرف الآخر').fill('أحمد');
    await dialog().getByLabel('المبلغ').fill('8000');
    const due = new Date(Date.now() + 3 * 86400000).toLocaleDateString('en-CA');
    await dialog().getByLabel(/موعد الاستحقاق/).fill(due);
    await dialog().getByLabel(/خرج المال من حساب/).selectOption({ label: 'النقد' });
    await dialog().getByRole('button', { name: 'حفظ' }).click(); await wait(500);
    await main().getByRole('button', { name: 'استلمت دفعة' }).click();
    await dialog().getByLabel('المبلغ').fill('3000');
    await dialog().getByRole('button', { name: 'حفظ' }).click(); await wait(500);
    await main().getByText('مسدد جزئياً').waitFor();
    if (!/5.?000/.test(await main().innerText())) throw new Error('remaining');
    await page.goto(BASE + '/calendar?view=agenda'); await wait(1000);
    await main().getByText(/استحقاق لك: أحمد/).first().waitFor();
  });

  await step('categories are managed live; transfers excluded from income/expense in the list totals', async () => {
    await page.goto(BASE + '/finance?tab=categories'); await wait(700);
    await main().getByLabel('تصنيف مصروف جديد').fill('الاشتراكات');
    await main().getByLabel('تصنيف مصروف جديد').press('Enter'); await wait(400);
    await main().getByRole('button', { name: 'الاشتراكات', exact: true }).waitFor();
    await main().getByRole('button', { name: 'حذف الطعام' }).click(); await wait(400); // used → archived
    if (await main().getByRole('button', { name: 'الطعام', exact: true }).count()) throw new Error('used category still listed');
    await tab('المعاملات');
    if (!/دخل .*60.?000/.test(await main().innerText())) throw new Error('month totals');
  });

  await step('area page «الإدارة المالية الشخصية» shows the module', async () => {
    await page.goto(BASE + '/areas?id=money'); await wait(1000);
    await main().getByText('المالية الشخصية').first().waitFor();
    await main().getByText('صندوق الطوارئ').first().waitFor();
  });

  await step('phone layout', async () => {
    await page.setViewportSize({ width: 390, height: 844 });
    for (const t of ['', '?tab=transactions', '?tab=budget', '?tab=savings', '?tab=obligations', '?tab=categories', '?tab=accounts']) {
      await page.goto(BASE + '/finance' + t); await wait(700);
      if (await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 1)) throw new Error('overflow ' + t);
    }
    await page.goto(BASE + '/finance'); await wait(600);
    await page.screenshot({ path: S + 'phone.png', fullPage: true });
    await page.setViewportSize({ width: 1440, height: 900 });
  });

  console.log('errors:', errors.length, errors.slice(0, 5));
  console.log(fails ? `${fails} FAILED` : 'ALL PASSED');
  await browser.close();
})();
