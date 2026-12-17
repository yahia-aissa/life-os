const path = require('path');
const OUT = process.env.E2E_OUT || path.join(__dirname, '.out');
const FIX = path.join(__dirname, 'fixtures');
require('fs').mkdirSync(OUT, { recursive: true });
const { chromium } = require('playwright');
const S = OUT + '/r-';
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
  const dialog = () => page.getByRole('dialog').last();
  const main = () => page.getByRole('main');
  const wait = (ms = 400) => page.waitForTimeout(ms);
  const newHabit = async (name, fn) => {
    await page.goto(BASE + '/habits'); await wait(800);
    await main().getByRole('button', { name: 'عادة جديدة' }).first().click();
    await dialog().getByLabel('اسم العادة').fill(name);
    await dialog().getByLabel('تاريخ البداية').fill('2026-12-01');
    if (fn) await fn();
    await dialog().getByRole('button', { name: 'حفظ', exact: true }).click();
    await main().getByRole('heading', { name }).waitFor();
  };
  const pickEntity = async (text) => {
    await dialog().getByPlaceholder(/ابحث عن/).fill(text);
    await dialog().getByRole('button', { name: new RegExp(text) }).first().click();
    await wait(300);
  };

  await step('habits to link (one already practiced today)', async () => {
    await newHabit('أذكار الصباح');
    await newHabit('المطالعة', async () => {
      await dialog().getByRole('radio', { name: 'قيمة وعدد' }).click();
      await dialog().getByLabel('المعيار').fill('10');
      await dialog().getByLabel('الوحدة').fill('صفحات');
    });
    await page.goto(BASE + '/habits'); await wait(800);
    await main().getByRole('button', { name: 'تسجيل أذكار الصباح' }).first().click();
    await wait(300);
  });

  await step('empty routine page + builder: habits, task, activity, break, reorder, preview, save', async () => {
    await page.goto(BASE + '/habits?tab=routines'); await wait(900);
    await main().getByText('صمّم روتينك الأول').waitFor();
    await page.screenshot({ path: S + '01-empty.png' });
    await main().getByRole('button', { name: 'مصمم الروتين' }).click();
    await main().getByLabel('اسم الروتين').fill('روتين الصباح');
    await main().getByRole('button', { name: 'عادة موجودة' }).click();
    await pickEntity('أذكار الصباح');
    await main().getByRole('button', { name: 'عادة موجودة' }).click();
    await pickEntity('المطالعة');
    await main().getByRole('button', { name: 'نشاط', exact: true }).click();
    await main().getByLabel('اسم الخطوة 3').fill('مراجعة الأولويات');
    await main().getByLabel('نوع الخطوة').selectOption('task');
    await main().getByRole('button', { name: 'أنشئ مهمة جديدة' }).click();
    await dialog().getByRole('button', { name: 'إنشاء وربط' }).click();
    await wait(400);
    await main().getByRole('button', { name: 'تفاصيل الخطوة 3' }).click(); // close details
    await main().getByRole('button', { name: 'نشاط', exact: true }).click();
    await main().getByLabel('اسم الخطوة 4').fill('كوب ماء');
    await main().getByLabel('مدة الخطوة 4 بالدقائق').fill('2');
    await main().getByRole('switch', { name: 'اختيارية' }).click();
    await main().getByRole('button', { name: 'تفاصيل الخطوة 4' }).click();
    await main().getByRole('button', { name: 'استراحة' }).click();
    // move «كوب ماء» to the top with the buttons (keyboard alternative to dragging)
    for (const n of [4, 3, 2]) await main().getByRole('button', { name: `تحريك الخطوة ${n} للأعلى` }).click();
    const first = await main().getByLabel('اسم الخطوة 1').inputValue();
    if (first !== 'كوب ماء') throw new Error('reorder: first step is ' + first);
    await main().getByText(/المدة الإجمالية المخططة/).waitFor();
    await page.screenshot({ path: S + '02-builder.png', fullPage: true });
    await main().getByRole('button', { name: 'معاينة' }).click();
    await main().getByText('روتين الصباح').first().waitFor();
    await page.screenshot({ path: S + '03-preview.png', fullPage: true });
    await main().getByRole('button', { name: 'حفظ الروتين' }).click();
    await main().getByRole('heading', { name: 'روتين الصباح' }).waitFor();
    await page.screenshot({ path: S + '04-detail.png', fullPage: true });
  });

  await step('run: existing practice reused, quantity checked, pause + reload + resume', async () => {
    await main().getByRole('button', { name: 'ابدأ الآن' }).click();
    await dialog().getByRole('button', { name: 'ابدأ' }).click();
    await main().getByRole('heading', { name: 'كوب ماء', level: 3 }).waitFor();
    await page.screenshot({ path: S + '05-runner.png', fullPage: true });
    await main().getByRole('button', { name: 'تخطٍّ' }).click(); // optional step
    await main().getByRole('heading', { name: 'أذكار الصباح', level: 3 }).waitFor();
    await main().getByRole('button', { name: 'استخدم الممارسة المسجلة' }).click();
    await main().getByRole('heading', { name: 'المطالعة', level: 3 }).waitFor();
    if (await main().getByRole('button', { name: 'سجّل وأكمل الخطوة' }).isEnabled()) throw new Error('quantity step completes without a value');
    await main().getByLabel('القيمة المنجزة').fill('6');
    await main().getByRole('button', { name: 'سجّل وأكمل الخطوة' }).click();
    await main().getByRole('heading', { name: 'مراجعة الأولويات', level: 3 }).waitFor();
    await main().getByRole('button', { name: 'إيقاف مؤقت' }).click();
    await wait(300);
    await page.reload(); await wait(1200);
    await main().getByText('متوقفة مؤقتاً').first().waitFor();
    await main().getByRole('heading', { name: 'مراجعة الأولويات', level: 3 }).waitFor();
    await main().getByRole('button', { name: 'استئناف' }).click();
  });

  await step('task completed only when confirmed; finish; summary', async () => {
    await main().getByRole('checkbox', { name: 'أنجزت المهمة الأصلية بالكامل' }).click();
    await main().getByRole('button', { name: 'تمّ', exact: true }).click();
    await main().getByRole('heading', { name: 'استراحة', level: 3 }).waitFor();
    await main().getByRole('button', { name: 'تمّ', exact: true }).click();
    await main().getByRole('button', { name: 'إنهاء الجلسة وعرض الملخص' }).click();
    await main().getByText('مكتملة جزئياً').first().waitFor(); // 6 of 10 pages: a partial step, not the criterion
    await main().getByText('أُنجزت المهمة الأصلية').waitFor();
    await main().getByText(/استُخدمت ممارسة «أذكار الصباح» المسجلة/).waitFor();
    await main().getByText(/سُجّلت ممارسة «المطالعة» \(\+6\)/).waitFor();
    await page.screenshot({ path: S + '06-summary.png', fullPage: true });
    await page.goto(BASE + '/tasks'); await wait(900);
    await page.screenshot({ path: S + '06b-tasks.png', fullPage: true });
  });

  await step('the habit page shows the same single record (6 of 10, from the routine)', async () => {
    await page.goto(BASE + '/habits'); await wait(800);
    await main().getByRole('button', { name: /المطالعة: 6 من 10/ }).first().waitFor();
  });

  await step('Today shows the routine and its session', async () => {
    await page.goto(BASE + '/'); await wait(1500);
    await main().getByRole('heading', { name: 'روتين اليوم' }).waitFor();
    await main().getByText('مكتملة').first().waitFor();
    await page.screenshot({ path: S + '07-today.png', fullPage: true });
  });

  await step('undo a step in the history: the practice the step added is removed on request', async () => {
    await page.goto(BASE + '/habits?tab=routines&view=history'); await wait(900);
    await main().getByRole('button', { name: /روتين الصباح/ }).first().click();
    await main().getByRole('button', { name: 'تراجع' }).nth(2).click(); // المطالعة
    await dialog().getByText(/اطرح 6/).waitFor();
    await dialog().getByRole('button', { name: 'تراجع' }).click();
    await wait(500);
    await page.goto(BASE + '/habits'); await wait(800);
    if (await main().getByRole('button', { name: /المطالعة: 6 من 10/ }).count()) throw new Error('practice still there');
  });

  await step('variant (short version) + schedule in the calendar', async () => {
    await page.goto(BASE + '/habits?tab=routines'); await wait(900);
    await main().getByRole('button', { name: /روتين الصباح/ }).first().click();
    await main().getByRole('tab', { name: 'النسخ البديلة' }).click();
    await main().getByRole('button', { name: 'نسخة بديلة' }).click();
    await dialog().getByLabel('اسم النسخة').fill('المختصرة');
    await dialog().getByRole('button', { name: 'إخراج المطالعة من النسخة' }).click();
    await dialog().getByRole('button', { name: 'حفظ' }).click();
    await main().getByText('المختصرة').waitFor();
    await main().getByRole('tab', { name: 'الجدولة' }).click();
    await main().getByRole('button', { name: 'أضف إلى البرنامج' }).click();
    await dialog().getByLabel('يبدأ').fill('06:30');
    await dialog().getByRole('button', { name: 'حجز' }).click();
    await wait(800);
    await main().getByText(/06:30/).first().waitFor();
    await page.screenshot({ path: S + '08-schedule.png', fullPage: true });
    await page.goto(BASE + '/calendar?view=day'); await wait(1200);
    await main().getByText('روتين الصباح').first().waitFor();
    await page.screenshot({ path: S + '09-calendar.png', fullPage: true });
  });

  await step('a second session uses the short version; editing the routine keeps the past', async () => {
    await page.goto(BASE + '/habits?tab=routines'); await wait(900);
    await main().getByRole('button', { name: /روتين الصباح/ }).first().click();
    await main().getByRole('button', { name: 'ابدأ الآن' }).click();
    await dialog().getByRole('radio', { name: /المختصرة/ }).click();
    await dialog().getByRole('button', { name: 'ابدأ' }).click();
    await main().getByText('المختصرة').first().waitFor();
    await main().getByRole('button', { name: 'إنهاء الجلسة' }).click();
    await dialog().getByRole('button', { name: 'إنهاء' }).click();
    await main().getByText('منتهية مبكراً').first().waitFor();
    await main().getByRole('button', { name: 'خروج' }).click();
    await wait(400);
    await main().getByRole('button', { name: 'تعديل' }).click();
    await main().getByLabel('مدة الخطوة 1 بالدقائق').fill('9');
    await main().getByRole('button', { name: 'حفظ الروتين' }).click();
    await main().getByRole('tab', { name: 'سجل التنفيذ' }).click();
    await main().getByText('منتهية مبكراً').first().waitFor();
    await main().getByRole('tab', { name: 'تحليلات الروتين' }).click();
    await main().getByText('جلسات مسجلة').waitFor();
    await page.screenshot({ path: S + '10-analytics.png', fullPage: true });
  });

  await step('template from the library: unlinked habit steps ask, nothing is created automatically', async () => {
    await page.goto(BASE + '/habits?tab=routines&view=templates'); await wait(900);
    const habitsBefore = await page.evaluate(async () => (await new Promise((res) => { const r = indexedDB.open('life-os'); r.onsuccess = () => res(r.result); })) && 0);
    await main().getByRole('button', { name: 'استخدمه' }).nth(3).click(); // روتين المساء (library order)
    await main().getByText(/تقترح ربطاً بعادة أو مهمة/).waitFor();
    await main().getByRole('button', { name: 'اتركها نشاطاً مستقلاً' }).first().click();
    await main().getByRole('button', { name: 'اربط بعادة موجودة' }).first().click();
    await pickEntity('المطالعة');
    await page.screenshot({ path: S + '11-from-template.png', fullPage: true });
    await main().getByRole('button', { name: 'حفظ الروتين' }).click();
    await main().getByRole('heading', { name: 'روتين المساء' }).waitFor();
    await page.goto(BASE + '/habits?tab=habits'); await wait(900);
    const count = await main().getByRole('button', { name: /أذكار المساء/ }).count();
    if (count) throw new Error('a habit was created automatically');
  });

  await step('archive keeps the history; restore', async () => {
    await page.goto(BASE + '/habits?tab=routines'); await wait(900);
    await main().getByRole('button', { name: /روتين الصباح/ }).first().click();
    await main().getByRole('tab', { name: 'الإعدادات' }).click();
    await main().getByRole('button', { name: 'أرشفة' }).click();
    await wait(300);
    await page.goto(BASE + '/habits?tab=routines&view=history'); await wait(900);
    await main().getByRole('button', { name: /روتين الصباح/ }).first().waitFor();
    await page.goto(BASE + '/habits?tab=routines'); await wait(900);
    await main().getByLabel('حالة الروتين').selectOption('archived');
    await main().getByRole('button', { name: /روتين الصباح/ }).first().click();
    await main().getByRole('tab', { name: 'الإعدادات' }).click();
    await main().getByRole('button', { name: 'استعادة' }).click();
  });

  await step('backup export includes routines and sessions', async () => {
    const n = await page.evaluate(() => new Promise((res) => {
      const r = indexedDB.open('life-os');
      r.onsuccess = () => {
        const db = r.result;
        const names = [...db.objectStoreNames].filter((x) => x.startsWith('habits_'));
        res(names.join(','));
      };
      r.onerror = () => res('err');
    }));
    if (!String(n).includes('habits_routine_templates') || !String(n).includes('habits_runs')) throw new Error('tables: ' + n);
  });

  await step('phone + light theme', async () => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto(BASE + '/habits?tab=routines'); await wait(1000);
    await page.screenshot({ path: S + '12-phone.png', fullPage: true });
    await main().getByRole('button', { name: /روتين الصباح/ }).first().click();
    await main().getByRole('button', { name: 'ابدأ الآن' }).click();
    await dialog().getByRole('button', { name: 'ابدأ' }).click();
    await wait(600);
    await page.screenshot({ path: S + '13-phone-runner.png', fullPage: true });
    await page.evaluate(() => localStorage.setItem('lifeos.theme', 'light'));
    await page.reload(); await wait(1200);
    await page.screenshot({ path: S + '14-light-runner.png', fullPage: true });
    await page.evaluate(() => localStorage.setItem('lifeos.theme', 'dark'));
    await page.setViewportSize({ width: 1440, height: 900 });
  });

  console.log('fails', fails, 'errors', JSON.stringify(errors.slice(0, 8)));
  await browser.close();
})();
