/*
 * `npm run test:browser`: every *-browser.mjs with a mocked API, one after the other, with a pass/fail line each and
 * a non-zero exit code if any fails. Not part of `npm test`: it needs Playwright and Chrome (browserHarness.mjs).
 *   npm run test:browser                              all of them
 *   npm run test:browser -- formInputs projectScoping only those
 *   npm run test:browser -- --bail                    stop at the first failure
 *   npm run test:browser -- --port 5240               port (also BROWSER_PORT; default 5231)
 * BROWSER_TIMEOUT_MS: limit per script (default 180000). Each script runs in its own process with its own Vite and
 * Chrome, which end with it: on an error, on the time limit and on Ctrl+C.
 */
import { spawn } from 'node:child_process';
import { readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { assertPortFree, loadPlaywright, resolveBrowserPort } from './browserHarness.mjs';

/** They need more than the mocked API; the reason is printed. */
const EXCLUDED = { 'routes-live': 'necesita una API real y credenciales (TEST_EMAIL, TEST_PASSWORD, APP_URL)' };
const SUFFIX = '-browser.mjs';
const KILL_GRACE_MS = 5000;

const directory = fileURLToPath(new URL('.', import.meta.url));
const argv = process.argv.slice(2);
const bail = argv.includes('--bail');
const names = argv.filter((arg, i) => !arg.startsWith('--') && argv[i - 1] !== '--port');
const all = readdirSync(directory).filter((file) => file.endsWith(SUFFIX)).map((file) => file.slice(0, -SUFFIX.length)).sort();
const unknown = names.filter((name) => !all.includes(name) || EXCLUDED[name]);
const selected = names.length ? all.filter((name) => names.includes(name)) : all.filter((name) => !EXCLUDED[name]);
const timeout = Number(process.env.BROWSER_TIMEOUT_MS) || 180_000;

let port;
try {
  if (unknown.length) throw new Error(`Script desconocido o excluido: ${unknown.join(', ')}. Disponibles: ${all.filter((name) => !EXCLUDED[name]).join(', ')}.`);
  port = resolveBrowserPort(argv);
  // Checked once here so that a missing Playwright or a busy port is one message and not one failure per script.
  await assertPortFree(port);
  await loadPlaywright();
} catch (error) {
  console.error(error.message);
  process.exit(2);
}

let current = null;
let interrupted = false;
function stop(child) {
  child.kill('SIGTERM');
  // Killing node also ends its Chrome (Playwright drives it through a pipe) and its in-process Vite.
  setTimeout(() => child.kill('SIGKILL'), KILL_GRACE_MS).unref();
}
for (const signal of ['SIGINT', 'SIGTERM']) {
  process.on(signal, () => { interrupted = true; if (current) stop(current); });
}

function run(name) {
  return new Promise((resolve) => {
    let expired = false;
    current = spawn(process.execPath, [directory + name + SUFFIX], {
      stdio: 'inherit',
      // Its own process group: Ctrl+C reaches only this runner, which stops the child once.
      detached: true,
      env: { ...process.env, BROWSER_PORT: String(port) },
    });
    const child = current;
    const timer = setTimeout(() => { expired = true; stop(child); }, timeout);
    child.on('exit', (code) => {
      clearTimeout(timer);
      current = null;
      resolve(expired ? { ok: false, detail: `pasó el límite de ${timeout / 1000} s` } : { ok: code === 0, detail: code === 0 ? '' : `código ${code}` });
    });
  });
}

const results = [];
for (const name of selected) {
  if (interrupted || (bail && results.some((result) => !result.ok))) break;
  console.log(`\n▶ ${name}${SUFFIX} (puerto ${port})`);
  const started = Date.now();
  const result = await run(name);
  results.push({ name, ...result, seconds: Math.round((Date.now() - started) / 1000) });
}

console.log('\nResumen');
for (const { name, ok, seconds, detail } of results) console.log(`  ${ok ? 'PASA ' : 'FALLA'}  ${name}  ${seconds} s${detail ? `  (${detail})` : ''}`);
for (const name of selected.slice(results.length)) console.log(`  SIN CORRER  ${name}`);
if (!names.length) for (const [name, reason] of Object.entries(EXCLUDED)) console.log(`  EXCLUIDO  ${name}: ${reason}`);
const failed = results.filter((result) => !result.ok).length;
console.log(`${results.length - failed} de ${selected.length} pasan, ${failed} fallan.`);
process.exit(failed || results.length < selected.length ? 1 : 0);
