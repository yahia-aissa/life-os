// Runs the browser scenarios one after another against a running app
// (start it first with `pnpm dev`). Usage: pnpm e2e [name…]
// Env: E2E_BASE (default http://localhost:5173), E2E_OUT (screenshots on failure).
const { execFileSync } = require('child_process');
const path = require('path');
const ALL = ['navigation', 'goals', 'calendar', 'habits', 'routines', 'areas', 'quran', 'adhkar', 'library', 'skills', 'vocal', 'finance', 'family', 'news', 'home', 'weekly'];
const names = process.argv.slice(2).length ? process.argv.slice(2) : ALL;
let failed = 0;
for (const n of names) {
  console.log(`\n=== ${n}`);
  try {
    const out = execFileSync('node', [path.join(__dirname, `${n}.cjs`)], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'inherit'] });
    process.stdout.write(out);
    if (/FAIL/.test(out) || /errors:\s*[1-9]/.test(out) || /fails [1-9]/.test(out)) failed++;
  } catch (e) {
    process.stdout.write(String(e.stdout ?? ''));
    failed++;
  }
}
console.log(failed ? `\n${failed} scenario(s) failed` : '\nall scenarios passed');
process.exit(failed ? 1 : 0);
