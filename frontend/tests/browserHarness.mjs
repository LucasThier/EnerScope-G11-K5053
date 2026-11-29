/*
 * Shared start-up of the *-browser.mjs scripts: each one gets its own Vite server on a free port of its own and a
 * headless Chrome, and closing the browser closes both. The API is mocked by each script with Playwright routes; the
 * `/api` proxy of vite.config.ts (the local backend) is pointed at a dead port, so a request a script forgot to mock
 * fails instead of reaching a real backend.
 *
 * Port: `--port=5231` (or `--port 5231`), else BROWSER_PORT, else 5231. PLAYWRIGHT_MODULE: path to Playwright's
 * index.mjs when it is not resolvable as `playwright`. PW_CHANNEL: `chrome` (default, the installed one) or
 * `chromium` (Playwright's own). BROWSER_CPU_THROTTLE=4 runs every page with the CPU four times slower, to shake out
 * steps that depend on timing.
 */
import { connect } from 'node:net';
import { fileURLToPath, pathToFileURL } from 'node:url';

export const DEFAULT_BROWSER_PORT = 5231;
/** The development server, PostgreSQL and the backend of whoever runs the scripts. */
export const RESERVED_PORTS = [5173, 5432, 8080];
const DEAD_API = 'http://127.0.0.1:9';

export function assertAllowedPort(port) {
  if (RESERVED_PORTS.includes(port)) {
    throw new Error(`El puerto ${port} está reservado (${RESERVED_PORTS.join(', ')}: Vite de desarrollo, PostgreSQL y backend). Usá otro, por ejemplo ${DEFAULT_BROWSER_PORT}.`);
  }
}

export function resolveBrowserPort(argv = process.argv.slice(2), env = process.env) {
  if (env.APP_URL) {
    throw new Error('APP_URL ya no se usa: cada script levanta su propio Vite. Quitá la variable y elegí el puerto con BROWSER_PORT o --port.');
  }
  const flag = argv.findIndex((arg) => arg === '--port' || arg.startsWith('--port='));
  const raw = flag === -1 ? env.BROWSER_PORT || String(DEFAULT_BROWSER_PORT)
    : argv[flag] === '--port' ? argv[flag + 1] : argv[flag].slice('--port='.length);
  const port = Number(raw);
  if (!/^\d+$/.test(raw ?? '') || port < 1024 || port > 65535) {
    throw new Error(`Puerto inválido: «${raw ?? ''}». Tiene que ser un número entre 1024 y 65535.`);
  }
  assertAllowedPort(port);
  return port;
}

/** A connection attempt on both loopbacks: a server bound to `*` does not always make a second bind fail. */
export async function assertPortFree(port) {
  const answers = (host) => new Promise((resolve) => {
    const socket = connect({ port, host });
    const done = (value) => { socket.destroy(); resolve(value); };
    socket.once('connect', () => done(true));
    socket.once('error', () => done(false));
    socket.setTimeout(1000, () => done(false));
  });
  if ((await Promise.all(['127.0.0.1', '::1'].map(answers))).some(Boolean)) {
    throw new Error(`El puerto ${port} no está libre. Cerrá lo que lo usa o elegí otro con BROWSER_PORT o --port.`);
  }
}

export async function loadPlaywright() {
  const path = process.env.PLAYWRIGHT_MODULE;
  let loaded;
  try {
    loaded = await import(path ? pathToFileURL(path).href : 'playwright');
  } catch (error) {
    throw new Error('No se pudo cargar Playwright. No es dependencia del proyecto: indicá PLAYWRIGHT_MODULE=/ruta/a/playwright/index.mjs.', { cause: error });
  }
  return loaded.chromium ?? loaded.default.chromium;
}

async function startVite(port) {
  const { createServer } = await import('vite');
  const server = await createServer({
    root: fileURLToPath(new URL('..', import.meta.url)),
    // Its own dependency cache: it must not rewrite the one of a development server running at the same time.
    cacheDir: 'node_modules/.cache/vite-browser-tests',
    logLevel: 'error',
    server: { host: '127.0.0.1', port, strictPort: true, proxy: { '/api': { target: DEAD_API } } },
  });
  if (server.config.server.proxy?.['/api']?.target !== DEAD_API) {
    await server.close();
    throw new Error('El proxy /api de Vite sigue apuntando a un backend; no se corre el script.');
  }
  await server.listen();
  return server;
}

/** Every page of the browser opens with the CPU `rate` times slower (Chrome DevTools protocol). */
function throttle(browser, rate) {
  const newContext = browser.newContext.bind(browser);
  browser.newContext = async (options) => {
    const context = await newContext(options);
    const newPage = context.newPage.bind(context);
    context.newPage = async () => {
      const page = await newPage();
      const session = await context.newCDPSession(page);
      await session.send('Emulation.setCPUThrottlingRate', { rate });
      return page;
    };
    return context;
  };
}

export async function startBrowserApp({ args = [] } = {}) {
  const port = resolveBrowserPort();
  await assertPortFree(port);
  const chromium = await loadPlaywright();
  const server = await startVite(port);
  const channel = process.env.PW_CHANNEL || 'chrome';
  let browser;
  try {
    browser = await chromium.launch({ headless: true, args, ...(channel === 'chromium' ? {} : { channel }) });
  } catch (error) {
    await server.close();
    throw error;
  }
  const rate = Number(process.env.BROWSER_CPU_THROTTLE) || 1;
  if (rate > 1) {
    throttle(browser, rate);
    console.log(`CPU ${rate} veces más lenta.`);
  }
  // The scripts close the browser in their `finally`; that closes Vite too. A script that dies without one takes the
  // in-process Vite with it, and Playwright kills its Chrome.
  const closeBrowser = browser.close.bind(browser);
  browser.close = async () => {
    try { await closeBrowser(); } finally { await server.close(); }
  };
  for (const signal of ['SIGINT', 'SIGTERM']) {
    process.once(signal, () => { void browser.close().finally(() => process.exit(1)); });
  }
  return { browser, APP: `http://127.0.0.1:${port}` };
}

/** `GET /projects/{id}/access` with every right (or none of the writing ones) over the given versions. */
export function projectAccess(projectId, versionIds, { canEdit = true } = {}) {
  return {
    projectId, platformAdmin: canEdit, projectRole: null, projectPermissions: [], canManageProject: canEdit, canCreateRootVersions: canEdit,
    versions: versionIds.map((versionId) => ({
      versionId, versionName: versionId, source: canEdit ? 'PLATFORM_ADMIN' : 'PROJECT_FALLBACK', roles: [], effectiveRole: null, editableVerticals: [],
      canView: true, canEdit, canEditConnections: canEdit, canSimulate: canEdit, canManage: canEdit, canManageRoles: canEdit,
      canViewEconomicResults: true, canViewEconomicConfiguration: true, canEditEconomicConfiguration: canEdit,
    })),
  };
}

/** A scenario as `/projects/{p}/versions/{v}/scenarios` lists it. */
export function scenarioSummary(id, versionId, name, extra = {}) {
  const when = '2030-01-01T00:00:00Z';
  return { id, versionId, name, defaultScenario: false, configured: true, draftPending: false, status: 'UP_TO_DATE', latestEvaluatedAt: null, createdAt: when, lastModified: when, ...extra };
}
