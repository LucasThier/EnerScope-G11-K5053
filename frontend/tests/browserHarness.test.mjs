import assert from 'node:assert/strict';
import { createServer } from 'node:net';
import test from 'node:test';
import { DEFAULT_BROWSER_PORT, RESERVED_PORTS, assertPortFree, resolveBrowserPort } from './browserHarness.mjs';

test('the browser scripts take the port from the argument, then BROWSER_PORT, then a default that is not reserved', () => {
  assert.equal(resolveBrowserPort([], {}), DEFAULT_BROWSER_PORT);
  assert.ok(!RESERVED_PORTS.includes(DEFAULT_BROWSER_PORT));
  assert.equal(resolveBrowserPort([], { BROWSER_PORT: '5240' }), 5240);
  assert.equal(resolveBrowserPort(['--port', '5241'], { BROWSER_PORT: '5240' }), 5241);
  assert.equal(resolveBrowserPort(['formInputs', '--port=5242'], {}), 5242);
});

test('the development server, database and backend ports are refused from both sources', () => {
  assert.deepEqual(RESERVED_PORTS, [5173, 5432, 8080]);
  for (const port of RESERVED_PORTS) {
    assert.throws(() => resolveBrowserPort([], { BROWSER_PORT: String(port) }), /reservado/);
    assert.throws(() => resolveBrowserPort(['--port', String(port)], {}), /reservado/);
  }
});

test('a port that is not a usable number is refused', () => {
  for (const value of ['abc', '80', '70000', '5231.5', '']) {
    assert.throws(() => resolveBrowserPort([`--port=${value}`], {}), /Puerto inválido/);
  }
  assert.throws(() => resolveBrowserPort(['--port'], {}), /Puerto inválido/);
});

test('the retired APP_URL is refused, so a script is never pointed at a server it did not start', () => {
  assert.throws(() => resolveBrowserPort([], { APP_URL: 'http://localhost:5173' }), /APP_URL ya no se usa/);
});

test('a port with a server listening is reported as busy, and as free once it closes', async () => {
  const server = createServer((socket) => socket.destroy());
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address();
  await assert.rejects(assertPortFree(port), /no está libre/);
  await new Promise((resolve) => server.close(resolve));
  await assertPortFree(port);
});
