const path = require('path');
const OUT = process.env.E2E_OUT || path.join(__dirname, '.out');
const FIX = path.join(__dirname, 'fixtures');
require('fs').mkdirSync(OUT, { recursive: true });
const { chromium } = require('playwright');
const out = OUT + '/';
const B = process.env.E2E_BASE || 'http://localhost:5173';
(async () => {
  const b = await chromium.launch();
  const ctx = await b.newContext({ viewport: { width: 1360, height: 900 } });
  const p = await ctx.newPage();
  const errs = []; p.on('pageerror', e => errs.push('pageerror: ' + e.message)); p.on('console', m => m.type() === 'error' && errs.push(m.text()));
  const wait = (ms = 400) => p.waitForTimeout(ms);
  const step = async (name, fn) => { try { await fn(); console.log('ok  ', name); } catch (e) { console.log('FAIL', name, e.message.split('\n')[0]); } };

  await p.goto(B + '/areas'); await wait(1200);
  await step('grid shows 10 default areas', async () => { const n = await p.locator('article').count(); if (n !== 10) throw new Error('cards=' + n); });

  // goal in "work" via the goals page
  await step('create goal with area', async () => {
    await p.goto(B + '/goals'); await wait(800);
    await p.getByRole('button', { name: 'هدف جديد' }).click();
    const d = p.locator('[role=dialog]');
    await d.locator('input').first().fill('إطلاق Bakka Creative');
    await d.getByLabel('مجال الحياة').selectOption('work');
    await d.getByRole('button', { name: 'حفظ' }).click(); await wait();
  });

  // area detail: quick add tasks, sub-area, vision
  await step('open area detail', async () => { await p.goto(B + '/areas'); await wait(800); await p.getByRole('link', { name: 'العمل وريادة الأعمال' }).click(); await wait(800); });
  await step('quick add tasks', async () => {
    await p.getByRole('tab', { name: 'المهام' }).click(); await wait();
    for (const t of ['تصميم شعار المتجر', 'التواصل مع أول عميل']) { await p.getByLabel('مهمة جديدة').fill(t); await p.keyboard.press('Enter'); await wait(500); }
    const n = await p.locator('li').filter({ hasText: 'تصميم شعار المتجر' }).count(); if (!n) throw new Error('task not listed');
  });
  await step('add sub-area', async () => {
    await p.getByRole('tab', { name: 'المجالات الفرعية' }).click(); await wait();
    await p.getByRole('button', { name: 'مجال فرعي' }).click();
    await p.locator('[role=dialog] input').first().fill('Bakka Creative');
    await p.getByRole('radio', { name: 'كهرماني' }).click();
    await p.locator('[role=dialog]').getByRole('button', { name: 'حفظ' }).click(); await wait();
    if (!(await p.getByRole('link', { name: /Bakka Creative/ }).count())) throw new Error('sub-area missing');
  });
  await step('write vision', async () => {
    await p.getByRole('tab', { name: 'الرؤية والطموحات' }).click(); await wait();
    await p.getByLabel('رؤيتي في هذا المجال').fill('أن أبني وكالة إبداعية ناجحة تخدم العملاء بإتقان.');
    await p.getByRole('tab', { name: 'نظرة عامة' }).click(); await wait(600);
    if (!(await p.getByText('أن أبني وكالة إبداعية').count())) throw new Error('vision not saved');
  });
  await step('cycle prevented in dialog', async () => {
    await p.getByRole('button', { name: 'تعديل' }).first().click(); await wait();
    const opts = await p.locator('[role=dialog] select option').allTextContents();
    if (opts.some(o => o.includes('Bakka'))) throw new Error('child offered as parent');
    await p.locator('[role=dialog]').getByRole('button', { name: 'إلغاء' }).click();
  });
  await p.screenshot({ path: out + 'area-detail.png', fullPage: true });

  // wheel: two ratings
  const rate = async (date, values) => {
    await p.goto(B + '/areas?tab=wheel'); await wait(800);
    await p.getByRole('button', { name: 'تقييم جديد' }).click(); await wait();
    const d = p.locator('[role=dialog]');
    await d.locator('input[type=date]').fill(date);
    for (const [area, v] of Object.entries(values)) await d.getByRole('radiogroup', { name: `الرضا عن ${area}` }).getByRole('radio', { name: String(v), exact: true }).click();
    await d.getByRole('button', { name: /حفظ/ }).click(); await wait();
  };
  const names = ['الجانب الروحي والإيماني', 'الصحة والرياضة', 'العمل وريادة الأعمال', 'العمل الجمعوي والمجتمعي', 'التعلم والتطوير المعرفي', 'التطوير الشخصي', 'العائلة والعلاقات الاجتماعية', 'الإدارة المالية الشخصية', 'المواهب والهوايات', 'الترفيه والاستجمام'];
  await step('rate wheel (previous)', () => rate('2026-11-13', Object.fromEntries(names.map((n, i) => [n, [6, 4, 5, 3, 6, 5, 7, 4, 5, 3][i]]))));
  await step('rate wheel (current)', () => rate('2026-12-13', Object.fromEntries(names.map((n, i) => [n, [7, 5, 6, 4, 7, 6, 8, 5, 6, 5][i]]))));
  await p.screenshot({ path: out + 'wheel.png', fullPage: true });

  await step('grid shows satisfaction and counts', async () => {
    await p.goto(B + '/areas'); await wait(1000);
    const card = p.locator('article').filter({ hasText: 'العمل وريادة الأعمال' });
    const t = await card.innerText();
    if (!t.includes('6/10') || !t.includes('Bakka Creative')) throw new Error(t.replace(/\n/g, ' | '));
  });
  await p.screenshot({ path: out + 'areas-grid.png', fullPage: true });

  await step('drag to reorder', async () => {
    const before = await p.locator('article h3').allTextContents();
    const h = p.getByRole('button', { name: `ترتيب «${before[0]}»` });
    const target = p.locator('article').nth(2);
    const hb = await h.boundingBox(); const tb = await target.boundingBox();
    await p.mouse.move(hb.x + hb.width / 2, hb.y + hb.height / 2); await p.mouse.down();
    await p.mouse.move(tb.x + tb.width / 2, tb.y + tb.height / 2, { steps: 8 }); await p.mouse.up(); await wait(700);
    const after = await p.locator('article h3').allTextContents();
    if (after[2] !== before[0]) throw new Error(after.slice(0, 3).join(' / '));
  });
  await step('list view', async () => { await p.getByRole('radio', { name: 'قائمة' }).click(); await wait(500); });
  await p.screenshot({ path: out + 'areas-list.png', fullPage: true });
  await p.getByRole('radio', { name: 'شبكة' }).click();

  await step('archive and restore', async () => {
    await p.goto(B + '/areas?id=leisure'); await wait(700);
    await p.getByRole('button', { name: 'تعديل' }).first().click();
    await p.locator('[role=dialog]').getByRole('button', { name: 'أرشفة' }).click(); await wait();
    await p.goto(B + '/areas'); await wait(800);
    if ((await p.locator('article').count()) !== 9) throw new Error('not archived');
    await p.getByRole('button', { name: 'استعادة' }).click(); await wait(600);
    if ((await p.locator('article').count()) !== 10) throw new Error('not restored');
  });

  // light theme + mobile
  await p.evaluate(() => localStorage.setItem('lifeos.theme', 'light'));
  await p.goto(B + '/areas'); await wait(1000);
  await p.screenshot({ path: out + 'areas-light.png', fullPage: false });
  await p.goto(B + '/areas?tab=wheel'); await wait(900);
  await p.screenshot({ path: out + 'wheel-light.png', fullPage: false });
  await p.evaluate(() => localStorage.setItem('lifeos.theme', 'dark'));
  await p.setViewportSize({ width: 390, height: 844 });
  await p.goto(B + '/areas'); await wait(1000);
  await p.screenshot({ path: out + 'areas-mobile.png', fullPage: true });
  await p.goto(B + '/areas?id=work'); await wait(1000);
  await p.screenshot({ path: out + 'detail-mobile.png', fullPage: true });
  await p.goto(B + '/areas?tab=wheel'); await wait(1000);
  await p.screenshot({ path: out + 'wheel-mobile.png', fullPage: true });
  console.log('errors:', JSON.stringify(errs.slice(0, 10)));
  await b.close();
})();
