import type { SpeechClause } from './contracts.js';
import { identifier } from './validation.js';
/** Conservative prose parser. Host selection is required; this is not a secret detector. */
export function createSpeechParser(messageId: string, revision: number, omission: (reason: string) => void, maxChars = 4096) {
  identifier(messageId);
  let pending = ''; let offset = 0; let fence: { marker: string; length: number } | null = null; let jsonDepth = 0; let jsonString = false; let escaped = false; let omitted = false;
  function take(final: boolean): SpeechClause[] {
    const result: SpeechClause[] = [];
    while (pending) {
      const newline = pending.indexOf('\n');
      // Markdown blocks/links/JSON/reasoning are withheld through their line boundary.
      const unsafe = /[`~[\]{}<>|#*]/u.test(pending.slice(0, newline < 0 ? undefined : newline));
      if (fence || jsonDepth > 0 || unsafe) {
        if (newline < 0 && !final) break;
        const count = newline < 0 ? pending.length : newline + 1; const line = pending.slice(0, count);
        const marker = /^[ \t]{0,3}(`{3,}|~{3,})(.*)$/u.exec(line.trimEnd());
        if (fence) {
          if (marker && marker[1]![0] === fence.marker && marker[1]!.length >= fence.length && !marker[2]!.trim()) fence = null;
        } else if (marker) fence = { marker: marker[1]![0]!, length: marker[1]!.length };
        else if (jsonDepth > 0 || /^[ \t]*[[{]/u.test(line)) {
          for (const char of line) {
            if (escaped) { escaped = false; continue; }
            if (jsonString && char === '\\') { escaped = true; continue; }
            if (char === '"') { jsonString = !jsonString; continue; }
            if (!jsonString && (char === '{' || char === '[')) jsonDepth++;
            if (!jsonString && (char === '}' || char === ']')) jsonDepth = Math.max(0, jsonDepth - 1);
          }
        }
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
