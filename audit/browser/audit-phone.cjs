const { chromium } = require('playwright');
const BASE = 'http://localhost:5173';
const PAGES = [
  '/', '/vision', ...['mission', 'visions', 'self', 'values', 'roles', 'board', 'legacy', 'review'].map((t) => `/vision?tab=${t}`),
  '/areas', '/areas?tab=wheel', '/goals', '/goals?tab=goals', '/goals?tab=goals&view=tree', '/goals?tab=periods', '/goals?tab=reports',
  '/projects', '/tasks', '/calendar', ...['planner', 'templates', 'seasons', 'time'].map((t) => `/calendar?tab=${t}`),
  '/habits', ...['habits', 'log', 'analytics', 'routines'].map((t) => `/habits?tab=${t}`), '/habits?tab=routines&view=history', '/habits?tab=routines&view=analytics',
  '/learning', '/learning?tab=books', '/learning?tab=skills', '/notes', '/journal', '/reviews', '/analytics', '/assistant', '/settings',
];

(async () => {
  const b = await chromium.launch();
  for (const theme of ['dark', 'light']) {
    const p = await (await b.newContext({ viewport: { width: 375, height: 812 }, isMobile: true, hasTouch: true })).newPage();
    const errs = [];
    p.on('pageerror', (e) => errs.push(e.message));
    await p.goto(BASE + '/'); await p.evaluate((t) => localStorage.setItem('lifeos.theme', t), theme);
    const over = [];
    for (const path of PAGES) {
      await p.goto(BASE + path); await p.waitForTimeout(700);
      const r = await p.evaluate(() => ({ sw: document.documentElement.scrollWidth, w: window.innerWidth, wide: [...document.querySelectorAll('main *')].filter((e) => e.getBoundingClientRect().right > window.innerWidth + 2 || e.getBoundingClientRect().left < -2).filter((e) => getComputedStyle(e).position !== 'fixed' && !e.closest('[class*=overflow-x-auto]')).slice(0, 2).map((e) => (e.tagName + '.' + String(e.className).slice(0, 50))) }));
      if (r.sw > r.w + 1 || r.wide.length) over.push(`${path} scroll=${r.sw}/${r.w} ${r.wide.join(' | ')}`);
    }
    console.log(theme, 'pages with horizontal overflow:', over.length); over.forEach((o) => console.log('  ', o));
    console.log(theme, 'errors:', errs.length);
  }
  await b.close();
})();
