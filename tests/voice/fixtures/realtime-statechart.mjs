import assert from 'node:assert/strict';

// Deliberately independent of machine.ts: bitsets name two renderer generations;
// receipts, volatile scope identity and durable evidence have separate lifetimes.
export const initial = (sideband = false) => ({ sideband, clearAck: false, awaitingCreated: false, current: false, phase: 'idle', unknown: false, waiting: false, response: 0, epoch: 0,
  issued: 0, retired: 0, owner: -1, seen: 0, pending: false, targets: 0, acks: 0,
  deadline: false, handle: 'none', permit: false, buffer: false, fenced: false, closed: false });
export const actions = ['input', 'prepare', 'invoke', 'created', 'created-late', 'render', 'done', 'cancelled', 'clear0', 'clear1', 'plan',
  'ack0', 'ack1', 'finish0', 'finish1', 'expire', 'timeout', 'clone', 'context', 'audio', 'buffer-cleared', 'buffer-drained', 'restart', 'replace', 'close'];
export function step(s, action, mutation = '') {
  if (s.closed) return null;
  const n = { ...s }; const effects = [];
  const finish = id => {
    if (s.phase !== 'interrupting' || s.pending || s.current) return false;
    if (s.owner !== id && mutation !== 'wrong-finish') return false;
    if ((s.acks & s.targets) !== s.targets && !(mutation === 'first-truncate' && s.acks)) return false;
    if (s.sideband && s.buffer && !s.clearAck) return false;
    n.retired |= s.issued; n.phase = s.waiting ? 'preparing' : 'idle'; n.waiting = false;
    n.awaitingCreated = false; n.owner = -1; n.targets = 0; n.acks = 0; n.buffer = false; n.unknown = false;
    n.handle = n.phase === 'preparing' ? 'live' : 'none'; n.permit = n.phase === 'preparing';
    effects.push('finish'); return true;
  };
  switch (action) {
    case 'input':
      if (s.unknown) return null;
      if (s.phase === 'idle') { n.phase = 'preparing'; n.handle = 'live'; n.permit = true; n.deadline = false; }
      else if (!s.waiting) n.waiting = true; else return null;
      break;
    case 'prepare': if (s.phase !== 'preparing' || s.deadline || s.handle !== 'live') return null; n.phase = 'creating'; n.handle = 'none'; n.permit = false; break;
    case 'invoke': if (s.phase !== 'creating' || s.permit) return null; n.permit = true; break;
    case 'created': if (s.phase !== 'creating') return null; n.phase = 'active'; n.awaitingCreated = false; n.current = true; n.deadline = false; n.buffer = s.sideband; n.fenced = false; break;
    case 'created-late':
      if (s.phase !== 'interrupting' || !s.awaitingCreated) return null;
      n.awaitingCreated = false; n.current = true; n.buffer = s.sideband; effects.push('cancel'); if (s.sideband) effects.push('buffer-clear'); break;
    case 'render': if (s.phase !== 'active' || s.issued & (1 << s.response)) return null; n.issued |= 1 << s.response; break;
    case 'done': if (s.phase !== 'active') return null; n.phase = 'idle'; n.response = 1 - s.response; n.current = false; n.deadline = false; n.permit = false; break;
    case 'cancelled': if (s.phase !== 'interrupting' || !s.current || s.awaitingCreated) return null; n.current = false; n.awaitingCreated = false; break;
    case 'clear0': case 'clear1': {
      const id = Number(action.at(-1)); if (s.seen & (1 << id)) return null;
      if (s.phase === 'creating' && s.permit) { n.current = true; n.awaitingCreated = true; }
      n.phase = 'interrupting'; n.pending = true; n.owner = id; n.seen |= 1 << id;
      n.fenced = mutation !== 'clear-fence'; n.clearAck = s.phase === 'interrupting' && s.clearAck; n.handle = 'none'; n.permit = false; break;
    }
    case 'plan': if (!s.pending) return null; n.pending = false; n.targets |= s.sideband ? 0 : s.issued & ~s.retired; break;
    case 'ack0': case 'ack1': {
      const bit = 1 << Number(action.at(-1)); if (s.pending || !(s.targets & bit) || (s.acks & bit)) return null;
      n.acks |= bit; break;
    }
    case 'finish0': case 'finish1': if (!finish(Number(action.at(-1)))) return null; break;
    case 'buffer-cleared': if (!s.sideband || !s.buffer || s.phase !== 'interrupting' || s.clearAck) return null; n.clearAck = true; break;
    case 'buffer-drained': if (!s.buffer || s.phase === 'interrupting') return null; n.buffer = false; break;
    case 'expire': if (s.deadline || !['preparing', 'creating', 'interrupting'].includes(s.phase)) return null; n.deadline = true; n.handle = 'none'; n.permit = false; break;
    case 'timeout': if (!['creating', 'interrupting'].includes(s.phase) || s.unknown) return null; n.unknown = true; break;
    case 'clone': if (s.handle !== 'live') return null; n.handle = 'clone'; break;
    case 'context':
      if ((s.handle !== 'live' || s.deadline || s.phase !== 'preparing') && mutation !== 'stale-scope') return null;
      effects.push('context'); break;
    case 'audio': if ((!s.fenced && s.phase === 'active') || (mutation === 'clear-fence' && s.phase === 'interrupting' && !s.fenced)) effects.push('audio'); else return null; break;
    case 'restart': if (s.unknown && s.handle === 'none' && !s.permit) return null; n.unknown = s.phase !== 'idle'; n.handle = 'none'; n.permit = false; break;
    case 'replace': if (s.epoch) return null; return { state: { ...initial(s.sideband), epoch: 1, retired: s.retired | s.issued }, effects: ['replace'] };
    case 'close': return { state: { ...s, closed: true, awaitingCreated: false, handle: 'none', permit: false, buffer: false, waiting: false }, effects: ['close'] };
    default: throw new Error('unknown model action');
  }
  if (JSON.stringify(n) === JSON.stringify(s) && effects.length === 0) return null;
  return { state: n, effects };
}
export function invariant(before, action, result) {
  const s = result.state;
  assert(!(s.retired & ~3)); assert(!(s.issued & ~3));
  assert(!s.pending || s.phase === 'interrupting');
  if (result.effects.includes('audio')) assert(before.phase === 'active' && !before.fenced, 'clear fencing');
  if (result.effects.includes('context')) assert(before.handle === 'live' && !before.deadline && before.phase === 'preparing', 'scope admission');
  if (result.effects.includes('finish')) {
    assert.equal(before.owner, Number(action.at(-1)), 'interrupt identity');
    assert.equal(before.acks & before.targets, before.targets, 'all truncations');
    assert.equal(s.retired & before.issued, before.issued, 'captured retirement');
  }
  if (result.effects.includes('buffer-clear')) assert(s.sideband && s.phase === 'interrupting' && s.buffer, 'late buffer owner');
  if (s.closed) assert(!s.permit && s.handle === 'none' && !s.buffer && !s.waiting);
}
export const key = s => JSON.stringify(s);

// A separate bounded recovery chart keeps response identity and cancel intent
// independent of phase, without multiplying renderer/ACK state dimensions.
export const recoveryInitial = () => ({ phase: 'idle', owner: null, turns: 0, created: false, cancel: false, deadline: false, overflow: null });
export const recoveryActions = ['input', 'created', 'cancel', 'expire', 'active-proof', 'settled-proof', 'queue-overflow', 'apply-overflow', 'terminal', 'stray-error', 'audio'];
export function recoveryStep(s, action, mutation = '') {
  const n = { ...s }; const effects = [];
  const settled = () => { n.phase = 'idle'; n.owner = null; n.created = false; n.cancel = false; n.deadline = false; };
  switch (action) {
    case 'input': if (s.owner !== null || s.turns === 2) return null; n.owner = s.turns; n.turns++; n.phase = 'creating'; n.deadline = true; break;
    case 'created':
      if (s.owner === null || s.created) return null;
      n.created = true; n.phase = s.cancel ? 'cancelling' : 'active'; n.deadline = s.cancel;
      if (s.cancel) effects.push('cancel'); break;
    case 'cancel': if (s.owner === null || s.cancel) return null; n.cancel = true; if (s.phase !== 'unknown') { n.phase = 'cancelling'; n.deadline = true; } break;
    case 'expire': if (!s.deadline || s.phase === 'unknown') return null; n.phase = 'unknown'; n.deadline = false; if (mutation === 'cancel-intent-loss') n.cancel = false; break;
    case 'active-proof':
      if (s.phase !== 'unknown') return null;
      n.created = true; n.phase = s.cancel ? 'cancelling' : 'active'; n.deadline = s.cancel || mutation === 'active-deadline'; break;
    case 'settled-proof': if (s.phase !== 'unknown') return null; settled(); break;
    case 'queue-overflow': if (s.phase !== 'active' || s.overflow !== null) return null; n.overflow = s.owner; break;
    case 'apply-overflow':
      if (s.overflow === null) return null;
      n.overflow = null; if (s.owner === s.overflow || mutation === 'unbound-overflow') { n.phase = 'unknown'; n.cancel = true; n.deadline = false; } break;
    case 'terminal': if (!s.created) return null; settled(); break;
    case 'stray-error': if (mutation !== 'unowned-error') return null; n.phase = 'unknown'; n.deadline = false; break;
    case 'audio': if (s.phase !== 'active') return null; effects.push('audio'); break;
    default: throw new Error('Unknown recovery action');
  }
  if (key(n) === key(s) && !effects.length) return null;
  return { state: n, effects };
}
export function recoveryInvariant(before, action, { state: s, effects }) {
  assert(s.phase !== 'unknown' || s.owner !== null, 'unknown needs response identity');
  assert(s.phase !== 'active' || !s.deadline, 'active response has no create deadline');
  if (action === 'apply-overflow' && before.overflow !== before.owner) assert.equal(s.phase, before.phase, 'overflow owner');
  if (action === 'stray-error') assert.equal(s.phase, before.phase, 'cancel error owner');
  if (action === 'expire') assert.equal(s.cancel, before.cancel, 'durable cancel intent');
  if (effects.includes('audio')) assert(!before.cancel && before.owner !== null, 'cancel suppresses media');
}
