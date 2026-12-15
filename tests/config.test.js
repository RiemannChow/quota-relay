import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { buildModelRoutes, loadConfig, validateConfig } from '../src/config.js';

const minimal = () => ({
  accounts: [{ id: 'a', baseUrl: 'https://example.test/v1', apiKey: 'sk-test', models: ['model-a'] }],
  models: [],
});

test('validateConfig rejects duplicate account ids and unknown references', () => {
  const config = minimal();
  config.accounts.push({ ...config.accounts[0], id: 'a' });
  assert.ok(validateConfig(config).some((error) => error.includes('duplicate account id')));

  const broken = minimal();
  broken.models = [{ name: 'alias', candidates: [{ accountId: 'missing', model: 'x' }] }];
  assert.ok(validateConfig(broken).some((error) => error.includes('unknown account')));
});

test('validateConfig rejects unsupported strategies', () => {
  const config = minimal();
  config.relay = { strategy: 'magic' };
  assert.ok(validateConfig(config).some((error) => error.includes('relay.strategy')));
});

test('loadConfig expands environment variables and applies env overrides', () => {
  const dir = mkdtempSync(join(tmpdir(), 'qr-config-'));
  const file = join(dir, 'config.json');
  writeFileSync(file, JSON.stringify({
    ...minimal(),
    server: { token: '${MY_TOKEN}' },
    accounts: [{ ...minimal().accounts[0], apiKey: '${MY_KEY}' }],
  }));
  const config = loadConfig(file, { MY_TOKEN: 't-123', MY_KEY: 'sk-123', QUOTA_RELAY_PORT: '9999' });
  assert.equal(config.server.token, 't-123');
  assert.equal(config.accounts[0].apiKey, 'sk-123');
  assert.equal(config.server.port, 9999);
  assert.equal(config.relay.strategy, 'adaptive');
});

test('buildModelRoutes auto-discovers upstream models and merges aliases', () => {
  const config = minimal();
  config.accounts.push({ id: 'b', baseUrl: 'https://b.test/v1', apiKey: 'k', models: ['model-a', 'model-b'] });
  config.models = [{ name: 'auto', strategy: 'cheapest', candidates: [{ accountId: 'b', model: 'model-b' }] }];

  const routes = buildModelRoutes(config);
  assert.deepEqual(routes.get('model-a').candidates, [
    { accountId: 'a', model: 'model-a' },
    { accountId: 'b', model: 'model-a' },
  ]);
  assert.equal(routes.get('model-b').candidates.length, 1);
  assert.equal(routes.get('auto').strategy, 'cheapest');
  assert.equal(routes.get('auto').candidates[0].accountId, 'b');
});
