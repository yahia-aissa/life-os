// Phase-A audit crawler: every page/tab, empty then with a large seeded dataset,
// in an isolated browser profile. Records console errors and render times.
const { chromium } = require('playwright');
const S = require('os').tmpdir() + '/life-os-audit-';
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
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const page = await ctx.newPage();
  page.setDefaultTimeout(20000);
  const errors = [];
  let current = '';
  page.on('pageerror', (e) => errors.push(`${current} pageerror ${e.message}`));
  page.on('console', (m) => { if (m.type() === 'error' || m.type() === 'warning') errors.push(`${current} ${m.type()} ${m.text().slice(0, 200)}`); });
  await page.goto(BASE + '/'); await page.waitForTimeout(1500);
  if (SEED) console.log('seeded', JSON.stringify(await seed(page)));

  const stable = async () => {
    const t0 = Date.now();
    let last = -1, same = 0;
    while (Date.now() - t0 < 20000) {
      const n = await page.evaluate(() => (document.querySelector('main')?.innerText.length ?? 0) + document.querySelectorAll('[aria-label="يحمّل"], .animate-pulse').length * 100000);
      if (n === last && n > 0) { if (++same >= 3) break; } else same = 0;
      last = n;
      await page.waitForTimeout(100);
    }
    return Date.now() - t0 - 300;
  };
  const times = [];
  for (const p of PAGES) {
    current = p;
    const t0 = Date.now();
    await page.goto(BASE + p, { waitUntil: 'domcontentloaded' });
    const settle = await stable();
    times.push([p, Date.now() - t0, settle]);
    const name = p.replace(/[^a-z]+/gi, '_') || 'today';
    if (!SEED) await page.screenshot({ path: `${S}${name}.png`, fullPage: true });
  }
  // client-side navigation through the sidebar
  current = 'spa';
  await page.goto(BASE + '/'); await stable();
  const side = page.getByRole('complementary', { name: 'الشريط الجانبي' });
  const spa = [];
  for (const label of ['الأهداف', 'المهام', 'التقويم والبرنامج', 'العادات والروتين', 'المراجعات', 'التحليلات', 'اليوم']) {
    const t0 = Date.now();
    await side.getByRole('link', { name: label, exact: true }).first().click();
    await stable();
    spa.push([label, Date.now() - t0]);
  }
  const mem = await page.evaluate(() => (performance.memory ? Math.round(performance.memory.usedJSHeapSize / 1048576) : null));
  console.log(SEED ? 'SEEDED' : 'EMPTY', 'page load (ms total / settle):');
  for (const [p, total, s] of times) console.log(`  ${String(total).padStart(6)} ${String(s).padStart(6)}  ${p}`);
  console.log('sidebar navigation (ms):', spa.map(([l, t]) => `${l}=${t}`).join(' '));
  console.log('JS heap MB:', mem);
  const uniq = [...new Set(errors)];
  console.log('errors/warnings:', uniq.length); uniq.slice(0, 30).forEach((e) => console.log('  ', e));
  await browser.close();
})();
