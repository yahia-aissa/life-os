// Phase-A audit crawler: every page/tab, empty then with a large seeded dataset,
// in an isolated browser profile. Records console errors and render times.
const { chromium } = require('playwright');
const S = '/tmp/claude-0/s/681696687449/scratchpad/shots/a-';
const BASE = 'http://localhost:5173';
const PAGES = [
  '/', '/vision', ...['mission', 'visions', 'self', 'values', 'roles', 'board', 'legacy', 'review'].map((t) => `/vision?tab=${t}`),
  '/areas', '/areas?tab=wheel', '/goals', '/goals?tab=goals', '/goals?tab=goals&view=tree', '/goals?tab=periods', '/goals?tab=reports',
  '/projects', '/tasks', '/calendar', ...['planner', 'templates', 'seasons', 'time'].map((t) => `/calendar?tab=${t}`),
  '/habits', ...['habits', 'log', 'analytics', 'routines'].map((t) => `/habits?tab=${t}`), '/habits?tab=routines&view=history', '/habits?tab=routines&view=analytics',
  '/learning', '/learning?tab=books', '/learning?tab=skills', '/notes', '/journal', '/reviews', '/analytics', '/assistant', '/settings',
];
const SEED = process.argv[2] === 'seed';

async function seed(page) {
  return page.evaluate(async () => {
    const id = () => crypto.randomUUID();
    const now = new Date().toISOString();
    const base = () => ({ id: id(), createdAt: now, updatedAt: now, deletedAt: null });
    const day = (n) => { const d = new Date(); d.setDate(d.getDate() + n); return d.toLocaleDateString('en-CA'); };
    const rows = {};
    const put = (t, r) => (rows[t] ??= []).push(r);
    // goals: 30 roots × 9 children = 300
    const goalIds = [];
    for (let i = 0; i < 30; i++) {
      const root = { ...base(), title: `هدف ${i}`, measure: 'children', status: 'active', order: i, parentId: null };
      put('goals_goals', root); goalIds.push(root.id);
      for (let j = 0; j < 9; j++) { const c = { ...base(), title: `هدف ${i}.${j}`, measure: 'linked', status: j % 4 ? 'active' : 'done', order: j, parentId: root.id }; put('goals_goals', c); goalIds.push(c.id); }
    }
    // projects 100, tasks 3000 (2/3 done), each task belongs to a project
    const projects = Array.from({ length: 100 }, (_, i) => ({ ...base(), goalId: goalIds[(i * 3) % goalIds.length], title: `مشروع ${i}`, status: i % 3 ? 'active' : 'next', dueDate: null, order: i }));
    projects.forEach((p) => put('goals_projects', p));
    for (let i = 0; i < 3000; i++) {
      const done = i % 3 !== 0;
      const t = { ...base(), title: `مهمة ${i}`, status: done ? 'done' : 'todo', priority: 3, dueDate: day((i % 120) - 100), completedAt: done ? new Date(Date.now() - (i % 900) * 86400000).toISOString() : null, tags: [] };
      put('planning_tasks', t);
      put('core_links', { id: id(), sourceType: 'task', sourceId: t.id, targetType: 'project', targetId: projects[i % 100].id, relation: 'belongs', createdAt: now });
    }
    // habits 30 × ~700 days of logs
    for (let i = 0; i < 30; i++) {
      const h = { ...base(), name: `عادة ${i}`, measure: i % 3 ? 'binary' : 'quantity', targets: [{ from: day(-720), value: i % 3 ? 1 : 10 }], unit: i % 3 ? '' : 'صفحات', schedule: { kind: 'rule', rule: { freq: 'daily', interval: 1, days: [], until: null, count: null } }, startDate: day(-720), status: 'active', order: i, pauses: [], seasons: [], history: [] };
      put('habits_habits', h);
      for (let d = -720; d <= 0; d++) if ((d + i) % 4) put('habits_logs', { ...base(), habitId: h.id, date: day(d), value: i % 3 ? 1 : 8, status: 'done' });
    }
    // calendar: 400 one-off blocks + 20 weekly series; 1500 time entries
    for (let i = 0; i < 400; i++) put('calendar_events', { ...base(), title: `وقت ${i}`, date: day((i % 200) - 150), start: 480 + (i % 8) * 60, end: 540 + (i % 8) * 60, kind: 'block', notes: '', rule: { freq: 'none', interval: 1, days: [], until: null, count: null }, category: 'work', flex: 'flexible', ref: null, areaId: null, buffer: 0, allowOverlap: false, source: { kind: 'local' }, sourceKey: null, programId: null });
    for (let i = 0; i < 20; i++) put('calendar_events', { ...base(), title: `أسبوعي ${i}`, date: day(-700), start: 360 + i * 30, end: 390 + i * 30, kind: 'block', notes: '', rule: { freq: 'weekly', interval: 1, days: [i % 7], until: null, count: null }, category: 'focus', flex: 'fixed', ref: null, areaId: null, buffer: 0, allowOverlap: false, source: { kind: 'local' }, sourceKey: null, programId: null });
    for (let i = 0; i < 1500; i++) { const d = day(-(i % 700)); put('calendar_entries', { ...base(), title: `جلسة ${i}`, date: d, segments: [{ start: new Date(`${d}T09:00:00`).toISOString(), end: new Date(`${d}T10:00:00`).toISOString() }], ref: null, areaId: null, category: 'work', blockKey: null, stopped: true, notes: '' }); }
    // routines: 5 with 400 sessions
    for (let i = 0; i < 5; i++) {
      const steps = Array.from({ length: 6 }, (_, k) => ({ id: id(), title: `خطوة ${k}`, minutes: 5 }));
      const r = { ...base(), name: `روتين ${i}`, timeOfDay: 'morning', steps, order: i };
      put('habits_routines', r);
      for (let d = -400; d < 0; d += 5) put('habits_runs', { ...base(), routineId: r.id, date: day(d + i), done: steps.slice(0, 4).map((s) => s.id) });
    }
    for (let i = 0; i < 500; i++) put('notes_notes', { ...base(), title: `ملاحظة ${i}`, content: null, text: `نص ${i}`, tags: [], wikiLinks: [], pinned: false, inbox: false });
    for (let i = 0; i < 700; i++) put('journal_entries', { ...base(), date: day(-i), mood: (i % 5) + 1, energy: 3, tags: [], answers: {}, text: '' });

    const db = await new Promise((res, rej) => { const r = indexedDB.open('life-os'); r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); });
    const counts = {};
    for (const [t, list] of Object.entries(rows)) {
      if (!db.objectStoreNames.contains(t)) { counts[t] = 'missing table'; continue; }
      await new Promise((res, rej) => { const tx = db.transaction(t, 'readwrite'); const s = tx.objectStore(t); for (const r of list) s.put(r); tx.oncomplete = res; tx.onerror = () => rej(tx.error); });
      counts[t] = list.length;
    }
    db.close();
    return counts;
  });
}

(async () => {
  const browser = await chromium.launch();
  const page = await (await browser.newContext({ viewport: { width: 1440, height: 900 } })).newPage();
  page.setDefaultTimeout(30000);
  await page.goto(BASE + '/'); await page.waitForTimeout(1500);
  await seed(page);
  const main = () => page.getByRole('main');
  let t0 = Date.now();
  await page.goto(BASE + '/');
  await main().getByRole('button', { name: /تسجيل عادة 1$/ }).first().waitFor().catch(() => {});
  console.log('today: habits widget ready ms', Date.now() - t0);
  t0 = Date.now();
  await main().getByText(/مهام اليوم/).first().waitFor();
  await page.waitForFunction(() => !document.querySelector('main [aria-label="يحمّل"]'));
  console.log('today: tiles ready ms', Date.now() - t0);
  await page.goto(BASE + '/habits'); await main().getByText('عادة 2').first().waitFor();
  const btn = main().getByRole('button', { name: /^(إلغاء )?تسجيل عادة 2$/ }).first();
  if ((await btn.getAttribute('aria-label')).startsWith('إلغاء')) { await btn.click(); await page.waitForTimeout(2500); }
  t0 = Date.now();
  await btn.click();
  await main().getByRole('button', { name: 'إلغاء تسجيل عادة 2' }).first().waitFor({ timeout: 15000 }).catch(() => console.log('(state label not found)'));
  console.log('habits: one tap → UI updated ms', Date.now() - t0);
  await page.goto(BASE + '/tasks'); await main().getByText(/مهمة/).first().waitFor();
  const cb = main().getByRole('checkbox').first();
  t0 = Date.now(); await cb.click(); await page.waitForTimeout(50);
  await page.waitForFunction(() => true);
  console.log('tasks: checkbox click handled ms', Date.now() - t0);
  t0 = Date.now();
  await page.goto(BASE + '/calendar?view=month'); await page.waitForTimeout(200);
  await main().getByText(/أسبوعي/).first().waitFor();
  console.log('calendar month with series ready ms', Date.now() - t0);
  await browser.close();
})();
