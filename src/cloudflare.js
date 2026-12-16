import { DurableObject } from 'cloudflare:workers';
import { GatewayHandler } from './worker.js';

export { default } from './worker.js';

export class RelayGateway extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env);
    this.handler = new GatewayHandler(ctx, env);
  }

  fetch(request) {
    return this.handler.fetch(request);
  }
}
