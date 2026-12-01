import test from 'node:test';
import assert from 'node:assert/strict';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';
import { createLoader } from './loadModule.mjs';

const nodeRequire = createRequire(import.meta.url);
const { AxiosError } = nodeRequire('axios');
const root = fileURLToPath(new URL('../src/', import.meta.url));
const errors = createLoader()(resolve(root, 'api/errors.ts'));

test('the 409 of a merge with pending conflicts is shown with its own Spanish text', () => {
  const failure = new AxiosError('Request failed', 'ERR_BAD_REQUEST', undefined, undefined, {
    status: 409,
    statusText: '',
    headers: {},
    config: {},
    data: {
      success: false,
      message: 'La versión tiene conflictos pendientes y no se puede mergear.',
      data: { code: 'VERSION_HAS_PENDING_CONFLICTS' },
    },
  });

  assert.equal(
    errors.getErrorMessage(failure, 'No se pudo mergear la versión'),
    'No se puede mergear: la versión tiene conflictos pendientes. Resolvelos y volvé a intentar.',
  );
});
