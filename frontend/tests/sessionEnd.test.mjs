import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { createRequire } from 'node:module';
import { createLoader } from './loadModule.mjs';

/*
 * Unsaved changes when the session ends: closing it asks first, and an expired one is announced on the sign-in screen.
 * The flows in a browser: valueChainEditor-browser.mjs and economic-browser.mjs.
 */
const require = createRequire(import.meta.url);
const root = fileURLToPath(new URL('../src/', import.meta.url));
const source = (name) => readFileSync(resolve(root, name), 'utf8');

let auth;
const load = createLoader((name) => {
  if (name.endsWith('/useAuth')) return { useAuth: () => auth };
  if (name.endsWith('/useTheme')) return { useTheme: () => ({ resolved: 'light' }) };
  if (name.endsWith('/useDocumentTitle')) return { useDocumentTitle: () => {} };
  if (name.endsWith('/LoginForm')) return { LoginForm: () => null };
  if (name.endsWith('/LoginScene')) return { LoginScene: () => null };
  if (name.endsWith('/Logo')) return { Logo: () => null };
  if (name === 'react-router-dom') return require('react-router-dom');
  return undefined;
});
const unsaved = load(resolve(root, 'components/editor/unsavedChanges.ts'));
const { DiscardChangesDialog } = load(resolve(root, 'components/editor/DiscardChangesDialog.tsx'));
const { LoginPage } = load(resolve(root, 'pages/LoginPage.tsx'));
const { MemoryRouter } = require('react-router-dom');

test('the leave guard is told when the session is what is being closed', () => {
  const registry = unsaved.createLeaveGuardRegistry();
  const seen = [];
  const unregister = registry.register((action, leaving) => seen.push(leaving));
  registry.run(() => assert.fail('the guard decides'), 'session');
  registry.run(() => assert.fail('the guard decides'));
  assert.deepEqual(seen, ['session', undefined]);
  unregister();
  let closed = false;
  registry.run(() => { closed = true; }, 'session');
  assert.equal(closed, true, 'with no guard the session closes at once');
});

test('a screen guarded by the router only asks before the session ends, and only with something to lose', () => {
  for (const [dirty, leaving, asks] of [[true, 'session', true], [false, 'session', false], [true, undefined, false], [false, undefined, false]]) {
    let asked;
    let ran = false;
    const action = () => { ran = true; };
    unsaved.sessionEndGuard(dirty, (pending) => { asked = pending; })(action, leaving);
    assert.deepEqual([asked === action, ran], [asks, !asks], `${dirty} ${leaving}`);
  }
});

test('closing the session goes through the guard of the screen on show', () => {
  const menu = source('components/layout/UserMenu.tsx');
  assert.match(menu, /closeAndFocusTrigger\(\);\s+guardLeave\(\(\) => void endSession\(\), 'session'\);/);
  assert.equal(menu.match(/await logout\(\)/g).length, 1);
  assert.match(source('hooks/ActiveProjectProvider.tsx'), /guardLeave: leaveGuards\.run,/);
  assert.match(source('pages/ScenarioConfigurationPage.tsx'), /registerLeaveGuard\(sessionEndGuard\(dirty\|\|busy,/);
});

test('the discard dialog keeps the node panel text unless a screen gives its own', () => {
  const render = (props) => renderToStaticMarkup(React.createElement(DiscardChangesDialog, {
    open: true, onKeepEditing() {}, onDiscard() {}, ...props,
  }));
  assert.match(render({}), /Los cambios del panel del nodo todavía no se guardaron/);
  const own = render({ description: 'Otro texto.' });
  assert.match(own, /Hay cambios sin guardar/);
  assert.match(own, /Otro texto\./);
  assert.doesNotMatch(own, /panel del nodo/);
});

test('the sign-in screen announces an expired session, and only then', () => {
  const render = (sessionExpired) => {
    auth = { isAuthenticated: false, isLoading: false, sessionExpired };
    return renderToStaticMarkup(React.createElement(MemoryRouter, null, React.createElement(LoginPage)));
  };
  assert.match(render(true), /<p role="status"[^>]*>Tu sesión venció\. Volvé a iniciar sesión\.<\/p>/);
  assert.doesNotMatch(render(false), /Tu sesión venció/);
});

test('only a session that could not be renewed counts as expired', () => {
  const provider = source('hooks/AuthProvider.tsx');
  assert.equal(provider.match(/setSessionExpired\(true\)/g).length, 1);
  assert.match(provider, /sessionLost: \(\) => \{\s+setSessionExpired\(true\);\s+setUser\(null\);/);
  assert.match(provider, /finally \{[^}]*setSessionExpired\(false\);\s+setUser\(null\);/);
});
