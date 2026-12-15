#!/usr/bin/env node
import { loadConfig, watchConfig } from './config.js';
import { createLogger, redact } from './logger.js';
import { Ledger } from './ledger.js';
import { AccountPool } from './pool.js';
import { Router } from './router.js';
import { Metrics } from './metrics.js';
import { IdempotencyStore } from './idempotency.js';
import { createRelayServer } from './server.js';

const VERSION = '0.1.0';

function parseArgs(argv) {
  const [command = 'start', ...rest] = argv;
  const options = { command };
  for (let index = 0; index < rest.length; index++) {
    if (rest[index] === '--config') options.config = rest[++index];
    else if (rest[index] === '--json') options.json = true;
    else if (rest[index] === '--help' || rest[index] === '-h') options.help = true;
  }
  options.config ??= process.env.QUOTA_RELAY_CONFIG ?? './config/example.json';
  return options;
}

function usage() {
  return `quota-relay v${VERSION}

Usage:
  quota-relay start   [--config path]   Start the OpenAI-compatible gateway
  quota-relay check   [--config path]   Validate a configuration file
  quota-relay status  [--config path] [--json]   Show today's usage summary
  quota-relay models  [--config path]   List logical models and their candidates
`;
}

async function main() {
  const options = parseArgs(process.argv.slice(2));
  if (options.help) {
    process.stdout.write(usage());
    return;
  }

  const config = loadConfig(options.config);

  if (options.command === 'check') {
    process.stdout.write(`Config OK: ${config.accounts.length} account(s), ${config.models.length} model alias(es)\n`);
    for (const account of config.accounts) {
      process.stdout.write(`  - ${account.id}: ${account.baseUrl} [${redact(account.apiKey)}]\n`);
    }
    return;
  }

  if (options.command === 'models') {
    const pool = new AccountPool(config.accounts, config.relay);
    const router = new Router(config, pool);
    for (const route of router.list()) {
      process.stdout.write(`${route.name} (${route.strategy ?? config.relay.strategy})\n`);
      for (const candidate of route.candidates) {
        process.stdout.write(`  -> ${candidate.accountId} / ${candidate.model}\n`);
      }
    }
    return;
  }

  if (options.command === 'status') {
    const ledger = new Ledger(config.dataDir);
    if (options.json) process.stdout.write(JSON.stringify(ledger.summary(), null, 2) + '\n');
    else {
      const summary = ledger.summary();
      process.stdout.write(`Date: ${summary.date}\nTurns: ${summary.turns} | Calls: ${summary.calls} | Failures: ${summary.failures} | Rescues: ${summary.rescues}\n`);
      process.stdout.write(`Tokens: ${summary.tokens.prompt} prompt / ${summary.tokens.completion} completion | Avg latency: ${summary.avgLatencyMs}ms\n`);
    }
    return;
  }

  if (options.command !== 'start') {
    process.stderr.write(`Unknown command: ${options.command}\n${usage()}`);
    process.exitCode = 1;
    return;
  }

  const logger = createLogger(process.env.QUOTA_RELAY_LOG_LEVEL ?? 'info');
  const ledger = new Ledger(config.dataDir);
  const pool = new AccountPool(config.accounts, config.relay);
  const router = new Router(config, pool);
  const metrics = new Metrics();
  const idem = new IdempotencyStore();
  const relay = createRelayServer({ config, pool, router, ledger, metrics, idem, logger });

  relay.server.listen(config.server.port, config.server.host, () => {
    logger.info('quota-relay started', {
      version: VERSION,
      address: `http://${config.server.host}:${config.server.port}`,
      accounts: config.accounts.length,
      models: router.list().length,
    });
  });

  const stopWatch = watchConfig(
    options.config,
    (next) => relay.updateConfig(next),
    (error) => logger.error('config reload failed; keeping previous config', { error: error.message })
  );

  const shutdown = () => {
    stopWatch();
    relay.server.close(() => {
      logger.info('quota-relay stopped');
      process.exit(0);
    });
    setTimeout(() => process.exit(0), 5000).unref();
  };
  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);
}

main().catch((error) => {
  process.stderr.write(`${error.message}\n`);
  process.exitCode = 1;
});
