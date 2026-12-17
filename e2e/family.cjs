const path = require('path');
const OUT = process.env.E2E_OUT || path.join(__dirname, '.out');
require('fs').mkdirSync(OUT, { recursive: true });
const { chromium } = require('playwright');
const BASE = process.env.E2E_BASE || 'http://localhost:5173';
const S = OUT + '/fam-';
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
  const tab = (name) => main().getByRole('tab', { name }).click().then(() => wait(500));
  const addPerson = async (name, relation, group, phone) => {
    await main().getByRole('button', { name: 'شخص', exact: true }).click();
    await dialog().getByLabel('الاسم').fill(name);
    await dialog().getByLabel('الصلة (اختياري)').fill(relation);
    if (group) await dialog().getByRole('checkbox', { name: group }).click();
    if (phone) await dialog().getByLabel('الهاتف (اختياري)').fill(phone);
    await dialog().getByRole('button', { name: 'حفظ' }).click(); await wait(500);
  };

  await step('reached with Ctrl+K (not in the sidebar), pinned to quick access', async () => {
    await page.goto(BASE + '/'); await wait(1000);
    if (await side().getByRole('link', { name: /العائلة والعلاقات/ }).count()) throw new Error('listed in sidebar');
    await page.keyboard.press('Control+k'); await wait(300);
    await page.keyboard.type('صلة الرحم'); await wait(600);
    await page.getByRole('dialog').getByText('العائلة والعلاقات').first().click(); await wait(800);
    await main().getByText('ابدأ بمن حولك').waitFor();
    await main().getByRole('button', { name: /تثبيت/ }).first().click(); await wait(400);
    await side().getByRole('link', { name: /العائلة والعلاقات/ }).waitFor();
  });

  await step('directory: custom groups, people with optional details, filter by group', async () => {
    await tab('دليل العلاقات');
    for (const g of ['العائلة', 'الأصدقاء']) { await main().getByLabel('مجموعة جديدة').fill(g); await main().getByLabel('مجموعة جديدة').press('Enter'); await wait(300); }
    await addPerson('أمي', 'أم', 'العائلة', '0550 11 22 33');
    await addPerson('خالد', 'صديق', 'الأصدقاء');
    await main().getByRole('button', { name: /^الأصدقاء \(1\)/ }).click(); await wait(300);
    if (await main().getByText('أمي').count()) throw new Error('group filter');
    await main().getByRole('button', { name: /^الكل/ }).click(); await wait(300);
  });

  await step('person page: birthday (title from the name), an activity with time, a responsibility (task)', async () => {
    await main().getByRole('button', { name: /أمي/ }).click(); await wait(500);
    await main().getByRole('link', { name: /0550 11 22 33/ }).waitFor();
    await main().getByRole('button', { name: 'مناسبة' }).click();
    await dialog().getByLabel('التاريخ').fill('1962-' + day(5).slice(5));
    await dialog().getByRole('button', { name: 'حفظ' }).click(); await wait(500);
    await main().getByText('ميلاد أمي').waitFor();
    await main().getByRole('button', { name: 'نشاط', exact: true }).click();
    await dialog().getByLabel('العنوان').fill('زيارة أمي');
    await dialog().getByLabel('التاريخ (اختياري)').fill(day(2));
    await dialog().getByLabel('من').fill('17:00');
    await dialog().getByLabel('إلى').fill('19:00');
    await dialog().getByRole('button', { name: 'حفظ' }).click(); await wait(500);
    await main().getByText('زيارة أمي').waitFor();
    await main().getByRole('button', { name: 'مسؤولية' }).click();
    await dialog().getByLabel('المسؤولية').fill('موعد طبيب الوالدة');
    await dialog().getByLabel('الموعد (اختياري)').fill(day(4));
    await dialog().getByRole('button', { name: 'حفظ' }).click(); await wait(700);
    await main().getByRole('checkbox', { name: 'موعد طبيب الوالدة' }).waitFor();
    await page.screenshot({ path: S + 'person.png', fullPage: true });
  });

  await step('the responsibility is a real task in «المهام»', async () => {
    await page.goto(BASE + '/tasks'); await wait(800);
    await main().getByRole('tab', { name: /القادمة/ }).click(); await wait(400);
    await main().getByText('موعد طبيب الوالدة').first().waitFor();
  });

  await step('an idea without a date; overview shows occasions, activities, responsibilities', async () => {
    await page.goto(BASE + '/family?tab=activities'); await wait(700);
    await main().getByRole('button', { name: 'نشاط', exact: true }).click();
    await dialog().getByRole('radio', { name: 'نزهة' }).click();
    await dialog().getByLabel('العنوان').fill('نزهة إلى البحر');
    await dialog().getByRole('button', { name: 'حفظ' }).click(); await wait(500);
    await main().getByText('أفكار بلا موعد').waitFor();
    await main().getByText('نزهة إلى البحر').waitFor();
    await tab('النظرة العامة');
    for (const t of ['ميلاد أمي', 'زيارة أمي', 'موعد طبيب الوالدة', 'بعد 5 أيام']) await main().getByText(t).first().waitFor();
    await page.screenshot({ path: S + 'overview.png', fullPage: true });
  });

  await step('family goals and projects come from the life area', async () => {
    await page.goto(BASE + '/goals'); await wait(800);
    await main().getByRole('button', { name: 'هدف جديد' }).first().click();
    await dialog().getByLabel('الهدف', { exact: true }).fill('زيارة الأقارب كل شهر');
    await dialog().getByLabel('مجال الحياة').selectOption('family');
    await dialog().getByRole('button', { name: 'حفظ', exact: true }).click(); await wait(800);
    await page.goto(BASE + '/family?tab=goals'); await wait(900);
    await main().getByText('زيارة الأقارب كل شهر').waitFor();
  });

  await step('the calendar shows the birthday and the visit (by reference)', async () => {
    await page.goto(BASE + '/calendar?view=agenda'); await wait(1000);
    await main().getByText(/ميلاد أمي/).first().waitFor();
    await main().getByText('زيارة أمي').first().waitFor();
  });

  await step('privacy: search shows the relation, never the phone', async () => {
    await page.goto(BASE + '/'); await wait(600);
    await page.keyboard.press('Control+k'); await wait(300);
    await page.keyboard.type('أمي'); await wait(700);
    const t = await page.getByRole('dialog').innerText();
    if (t.includes('0550')) throw new Error('phone in search');
    if (!t.includes('أم')) throw new Error('person not found');
    await page.keyboard.press('Escape');
  });

  await step('mark the visit done; area page shows the module', async () => {
    await page.goto(BASE + '/family'); await wait(800);
    await main().getByRole('button', { name: 'تم', exact: true }).first().click(); await wait(500);
    await page.goto(BASE + '/areas?id=family'); await wait(1000);
    await main().getByText('العائلة والعلاقات').first().waitFor();
  });

  await step('phone layout', async () => {
    await page.setViewportSize({ width: 390, height: 844 });
    for (const t of ['', '?tab=people', '?tab=occasions', '?tab=activities', '?tab=responsibilities', '?tab=goals']) {
      await page.goto(BASE + '/family' + t); await wait(700);
      if (await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 1)) throw new Error('overflow ' + t);
    }
    await page.goto(BASE + '/family'); await wait(600);
    await page.screenshot({ path: S + 'phone.png', fullPage: true });
    await page.setViewportSize({ width: 1440, height: 900 });
  });

  console.log('errors:', errors.length, errors.slice(0, 5));
  console.log(fails ? `${fails} FAILED` : 'ALL PASSED');
  await browser.close();
})();
