import assert from 'node:assert/strict';
import { createScanner, SyntaxKind } from 'typescript/unstable/ast';
export function assertStandaloneWorklet(source) {
  // Tokenize so comments and string literals cannot hide or invent dependencies.
  const scanner = createScanner(true, undefined, source); const tokens = [];
  for (let kind = scanner.scan(); kind !== SyntaxKind.EndOfFile; kind = scanner.scan()) tokens.push({ kind, text: scanner.getTokenValue() });
  for (let i = 0; i < tokens.length; i++) {
    const token = tokens[i]; const previous = tokens[i - 1]; const next = tokens[i + 1];
    if (previous?.kind === SyntaxKind.DotToken || previous?.kind === SyntaxKind.QuestionDotToken) continue;
    const importing = token.kind === SyntaxKind.ImportKeyword && next?.kind !== SyntaxKind.DotToken;
    const requiring = (token.kind === SyntaxKind.RequireKeyword || (token.kind === SyntaxKind.Identifier && token.text === 'require')) && next?.kind === SyntaxKind.OpenParenToken;
    let reexporting = false;
    if (token.kind === SyntaxKind.ExportKeyword) {
      if (next?.kind === SyntaxKind.AsteriskToken) reexporting = true;
      else if (next?.kind === SyntaxKind.OpenBraceToken) {
        let end = i + 2;
        while (end < tokens.length && tokens[end].kind !== SyntaxKind.CloseBraceToken) end++;
        reexporting = tokens[end + 1]?.kind === SyntaxKind.FromKeyword;
      }
    }
    assert(!importing && !requiring && !reexporting, 'The AudioWorklet must load without module dependencies.');
  }
}
