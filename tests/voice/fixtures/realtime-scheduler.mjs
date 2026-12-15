import assert from 'node:assert/strict';

export function deferred() {
  let release; const promise = new Promise(resolve => { release = resolve; });
  return { promise, release };
}
export class RealtimeScheduler {
  constructor(seed, disabled = new Set()) { this.disabled = disabled; this.seed = seed; this.integer = seed || 1; this.time = 0; this.wall = 1000; this.serial = 0; this.events = new Map(); this.timers = new Map(); this.trace = []; }
  random() { let x = this.integer; x ^= x << 13; x ^= x >>> 17; x ^= x << 5; this.integer = x >>> 0; return this.integer; }
  add(id, run) { if (this.disabled.has(id)) return; assert(!this.events.has(id), id); this.events.set(id, run); }
  schedule = (ms, callback) => {
    const id = `timer:${++this.serial}`; this.timers.set(id, { due: this.time + ms, callback });
    return () => { this.timers.delete(id); this.events.delete(id); };
  };
  clock = { now: () => this.time, utc: () => this.wall, schedule: this.schedule };
  advance(ms) {
    this.time += ms; this.wall += ms;
    for (const [id, timer] of this.timers) if (timer.due <= this.time && !this.events.has(id)) this.add(id, () => { this.timers.delete(id); timer.callback(); });
  }
  hold(id) { const held = deferred(); this.add(id, () => held.release()); return held.promise; }
  async checkpoint() { for (let i = 0; i < 96; i++) await Promise.resolve(); }
  async choose() {
    const enabled = [...this.events.keys()].sort(); assert(enabled.length, 'no enabled scheduler choice');
    const id = enabled[this.random() % enabled.length]; this.trace.push({ enabled, chosen: id });
    const run = this.events.get(id); this.events.delete(id); await run(); await this.checkpoint(); return id;
  }
  async releaseAll() { while (this.events.size) { const id = [...this.events.keys()].sort()[0]; const run = this.events.get(id); this.events.delete(id); await run(); await this.checkpoint(); } }
  diagnostic(error) {
    // Payload-free causal prefix. The caller replays deletions to minimize it.
    error.trace = this.trace; error.signature = error.message;
    error.message += ` seed=${this.seed} choices=${this.trace.map(x => x.chosen).join(',')}`; return error;
  }
}

// Deletion minimization replays the real scenario and retains only removals that
// reproduce the same assertion. Release/control choices stay as prerequisites.
export async function minimizeChoices(trace, reproduces) {
  const candidates = [...new Set(trace.map(row => row.chosen).filter(id => /^(provider|stale):/.test(id)))];
  const disabled = new Set();
  for (const id of candidates) {
    const trial = new Set([...disabled, id]);
    if (await reproduces(trial)) disabled.add(id);
  }
  return disabled;
}
