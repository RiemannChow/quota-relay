// Keep the original byte stream intact. Retain at most one bounded SSE event.
const MAX_EVENT = 256 * 1024;

export class StreamUsage {
  decoder = new TextDecoder();
  pending = '';
  skipping = false;
  usage = {};

  push(chunk) {
    this.pending += this.decoder.decode(chunk, { stream: true });
    const events = this.pending.split(/\r?\n\r?\n/);
    this.pending = events.pop();
    for (const event of events) {
      if (!this.skipping && event.length <= MAX_EVENT) this.parse(event);
      this.skipping = false;
    }
    if (this.pending.length > MAX_EVENT) {
      this.pending = this.pending.slice(-3);
      this.skipping = true;
    }
  }

  parse(event) {
    if (!event.includes('"usage"')) return;
    const data = event.split(/\r?\n/)
      .filter(line => line.startsWith('data:'))
      .map(line => line.slice(5).trimStart())
      .join('\n');
    try {
      const usage = JSON.parse(data)?.usage;
      // A provider may repeat cumulative totals in several chunks.
      if (usage && typeof usage === 'object') this.usage = usage;
    } catch {
      // Non-JSON events still pass through to the client.
    }
  }

  finish() {
    if (!this.skipping) this.parse(this.pending + this.decoder.decode());
    return this.usage;
  }
}
