import { readFileSync, watch } from 'node:fs';
import { resolve } from 'node:path';

import { applyRelayDefaults, validateConfig } from './config-schema.js';
export { validateConfig } from './config-schema.js';

function expand(value, env) {
  if (typeof value === 'string') {
    return value.replace(/\$\{([A-Za-z_][A-Za-z0-9_]*)\}/g, (match, name) =>
      Object.prototype.hasOwnProperty.call(env, name) ? String(env[name]) : match
    );
  }
  if (Array.isArray(value)) return value.map((item) => expand(item, env));
  if (value && typeof value === 'object') {
    return Object.fromEntries(Object.entries(value).map(([key, item]) => [key, expand(item, env)]));
  }
  return value;
}

export function loadConfig(path, env = process.env) {
  const file = resolve(path);
  const raw = JSON.parse(readFileSync(file, 'utf8'));
  const config = expand(raw, env);

  config.server = {
    host: '127.0.0.1',
    port: 8787,
    token: '',
    ...config.server,
  };
  config.server.port = Number(config.server.port);
  if (env.QUOTA_RELAY_HOST) config.server.host = env.QUOTA_RELAY_HOST;
  if (env.QUOTA_RELAY_PORT) config.server.port = Number(env.QUOTA_RELAY_PORT);
  if (env.QUOTA_RELAY_TOKEN) config.server.token = env.QUOTA_RELAY_TOKEN;

  applyRelayDefaults(config);
  config.accounts = config.accounts ?? [];
  config.models = config.models ?? [];
  config.dataDir = resolve(config.dataDir ?? './data');

  const errors = validateConfig(config);
  if (errors.length) throw new Error(`Invalid config (${file}):\n- ${errors.join('\n- ')}`);
  return config;
}

export { buildModelRoutes } from './model-routes.js';

export function watchConfig(path, onChange, onError) {
  let timer;
  const watcher = watch(resolve(path), () => {
    clearTimeout(timer);
    timer = setTimeout(() => {
      try {
        onChange(loadConfig(path));
      } catch (error) {
        onError?.(error);
      }
    }, 250);
  });
  return () => {
    clearTimeout(timer);
    watcher.close();
  };
}
