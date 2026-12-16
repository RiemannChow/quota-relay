import { buildModelRoutes } from './model-routes.js';

export class Router {
  constructor(config, pool) {
    this.pool = pool;
    this.update(config);
  }

  update(config) {
    this.config = config;
    this.routes = buildModelRoutes(config);
  }

  resolve(name) {
    return this.routes.get(name) ?? null;
  }

  list() {
    return [...this.routes.values()];
  }

  select(name, options = {}) {
    const route = this.resolve(name);
    if (!route || !route.candidates.length) return null;
    const strategy = options.strategy ?? route.strategy ?? this.config.relay.strategy;
    const picked = this.pool.select(route.candidates, strategy, options);
    return picked ? { ...picked, route } : null;
  }

  toOpenAIModels() {
    return {
      object: 'list',
      data: this.list().map((route) => ({
        id: route.name,
        object: 'model',
        created: 0,
        owned_by: 'quota-relay',
        candidates: route.candidates.length,
      })),
    };
  }
}
