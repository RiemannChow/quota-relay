import { readFileSync, watch } from 'node:fs';
import { resolve } from 'node:path';

const STRATEGIES = new Set(['adaptive', 'round-robin', 'priority', 'cheapest']);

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

export function validateConfig(config) {
  const errors = [];
  if (!config || typeof config !== 'object') return ['config must be a JSON object'];

  if (!Array.isArray(config.accounts)) errors.push('accounts must be an array');
  else {
    const seen = new Set();
    for (const [index, account] of config.accounts.entries()) {
      const where = `accounts[${index}]`;
      if (!account.id || typeof account.id !== 'string') errors.push(`${where}.id is required`);
      else if (seen.has(account.id)) errors.push(`duplicate account id: ${account.id}`);
      else seen.add(account.id);
      if (!account.baseUrl || !/^https?:\/\//i.test(account.baseUrl)) {
        errors.push(`${where}.baseUrl must be an http(s) URL`);
      }
      if (typeof account.apiKey !== 'string' || !account.apiKey) errors.push(`${where}.apiKey is required`);
      if (account.models !== undefined && !Array.isArray(account.models)) errors.push(`${where}.models must be an array`);
      for (const key of ['reserve', 'reserveRequests']) {
        if (account[key] !== undefined && (!Number.isSafeInteger(account[key]) || account[key] < 0)) {
          errors.push(`${where}.${key} must be a non-negative integer`);
        }
      }
      for (const key of ['priority', 'costMultiplier', 'weight']) {
        if (account[key] !== undefined && !Number.isFinite(account[key])) errors.push(`${where}.${key} must be a number`);
      }
    }
  }

  const strategy = config.relay?.strategy;
  if (strategy !== undefined && !STRATEGIES.has(strategy)) {
    errors.push(`relay.strategy must be one of ${[...STRATEGIES].join(', ')}`);
  }
  for (const key of ['cooldownMs', 'maxCooldownMs', 'maxAttempts', 'timeoutMs', 'reserveRatio']) {
    const value = config.relay?.[key];
    if (value !== undefined && (!Number.isFinite(value) || value < 0)) errors.push(`relay.${key} must be a non-negative number`);
  }

  const ids = new Set((config.accounts ?? []).map((account) => account.id));
  if (!Array.isArray(config.models)) errors.push('models must be an array');
  else {
    for (const [index, model] of config.models.entries()) {
      const where = `models[${index}]`;
      if (!model.name || typeof model.name !== 'string') errors.push(`${where}.name is required`);
      if (model.strategy !== undefined && !STRATEGIES.has(model.strategy)) errors.push(`${where}.strategy is invalid`);
      if (model.candidates !== undefined) {
        if (!Array.isArray(model.candidates)) errors.push(`${where}.candidates must be an array`);
        else {
          for (const candidate of model.candidates) {
            if (!ids.has(candidate.accountId)) errors.push(`${where} references unknown account: ${candidate.accountId}`);
            if (!candidate.model || typeof candidate.model !== 'string') errors.push(`${where} candidate.model is required`);
          }
        }
      }
    }
  }
  return errors;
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

  config.relay = {
    strategy: 'adaptive',
    cooldownMs: 60_000,
    maxCooldownMs: 600_000,
    maxAttempts: 3,
    timeoutMs: 120_000,
    reserveRatio: 0.02,
    ...config.relay,
  };
  config.accounts = config.accounts ?? [];
  config.models = config.models ?? [];
  config.dataDir = resolve(config.dataDir ?? './data');

  const errors = validateConfig(config);
  if (errors.length) throw new Error(`Invalid config (${file}):\n- ${errors.join('\n- ')}`);
  return config;
}

export function buildModelRoutes(config) {
  const routes = new Map();
  const add = (name, strategy, candidates) => {
    if (!routes.has(name)) routes.set(name, { name, strategy: strategy ?? null, candidates: [] });
    const route = routes.get(name);
    if (strategy) route.strategy = strategy;
    for (const candidate of candidates) {
      const exists = route.candidates.some(
        (item) => item.accountId === candidate.accountId && item.model === candidate.model
      );
      if (!exists) route.candidates.push({ ...candidate });
    }
  };

  for (const account of config.accounts) {
    for (const model of account.models ?? []) add(model, null, [{ accountId: account.id, model }]);
  }
  for (const model of config.models ?? []) {
    const autoCandidates = routes.get(model.name)?.candidates ?? [];
    add(model.name, model.strategy, model.candidates?.length ? model.candidates : autoCandidates);
  }
  return routes;
}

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
