import { appendFile } from 'node:fs/promises';
import { existsSync, mkdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { emptyStats, applyEntry, summarize } from './usage.js';

function dateKey(date = new Date()) {
  return date.toISOString().slice(0, 10);
}

export class Ledger {
  constructor(dir) {
    this.dir = dir;
    mkdirSync(dir, { recursive: true });
    this.today = dateKey();
    this.stats = emptyStats(this.today);
    this.pending = Promise.resolve();
    this.rebuild();
  }

  rebuild() {
    const file = join(this.dir, `${this.today}.jsonl`);
    if (!existsSync(file)) return;
    for (const line of readFileSync(file, 'utf8').split('\n')) {
      if (!line.trim()) continue;
      try {
        applyEntry(this.stats, JSON.parse(line));
      } catch {
        // A partially written final line is ignored.
      }
    }
  }

  record(entry) {
    const ts = new Date().toISOString();
    const date = ts.slice(0, 10);
    const line = JSON.stringify({ ts, ...entry }) + '\n';
    // Serialize appends without blocking the event loop. Surface failures to
    // the caller while allowing the next write to proceed after a disk error.
    const write = this.pending.then(async () => {
      await appendFile(join(this.dir, date + '.jsonl'), line);
      if (date !== this.today) {
        this.today = date;
        this.stats = emptyStats(date);
      }
      applyEntry(this.stats, entry);
    });
    this.pending = write.catch(() => {});
    return write;
  }

  summary() {
    const date = dateKey();
    return summarize(date === this.today ? this.stats : emptyStats(date));
  }
}
