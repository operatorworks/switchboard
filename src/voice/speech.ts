import type { SpeechClause } from './contracts.js';
import { identifier } from './validation.js';
/** Conservative prose parser. Host selection is required; this is not a secret detector. */
export function createSpeechParser(messageId: string, revision: number, omission: (reason: string) => void, maxChars = 4096) {
  identifier(messageId);
  let pending = ''; let offset = 0; let inFence = false; let jsonBlock = false; let omitted = false;
  function take(final: boolean): SpeechClause[] {
    const result: SpeechClause[] = [];
    while (pending) {
      const newline = pending.indexOf('\n');
      // Markdown blocks/links/JSON/reasoning are withheld through their line boundary.
      const unsafe = /[`~[\]{}<>|#*]/u.test(pending.slice(0, newline < 0 ? undefined : newline));
      if (inFence || jsonBlock || unsafe) {
        if (newline < 0 && !final) break;
        const count = newline < 0 ? pending.length : newline + 1; const line = pending.slice(0, count);
        if ((line.match(/```|~~~/gu)?.length ?? 0) % 2) inFence = !inFence;
        if (!inFence && /^[ \t]*[[{]/u.test(line)) jsonBlock = true;
        if (jsonBlock && /[\]}][,;]?\s*$/u.test(line)) jsonBlock = false;
        omission('non-prose'); pending = pending.slice(count); offset += count; continue;
      }
      // Periods require a following whitespace and uppercase next sentence, or final completion.
      // This intentionally withholds ambiguous abbreviations/numbers and trailing partial tokens.
      const region = newline < 0 ? pending : pending.slice(0, newline + 1);
      const match = /[!?](?=\s)|\.(?=\s+[A-Z])/u.exec(region);
      const count = match ? match.index + 1 : final && newline < 0 ? pending.length : newline >= 0 ? newline + 1 : 0;
      if (!count) break;
      const raw = pending.slice(0, count); const text = raw.trim();
      const start = offset + raw.indexOf(text);
      if (text) result.push({ messageId, revision, start, end: start + text.length, text });
      pending = pending.slice(count); offset += count;
    }
    return result;
  }
  return {
    push(delta: string): SpeechClause[] {
      if (omitted) return [];
      if (pending.length + delta.length > maxChars) { omitted = true; pending = ''; omission('unterminated-prose-limit'); return []; }
      pending += delta; return take(false);
    },
    finish: () => omitted ? [] : take(true),
  };
}
