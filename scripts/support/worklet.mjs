import assert from 'node:assert/strict';
import { API } from 'typescript/unstable/sync';
import { createVirtualFileSystem } from 'typescript/unstable/fs';
import { SyntaxKind } from 'typescript/unstable/ast';
export function assertStandaloneWorklet(source) {
  const root = '/worklet'; const file = root + '/asset.js';
  const api = new API({ cwd: root, fs: createVirtualFileSystem({
    [root + '/tsconfig.json']: JSON.stringify({ compilerOptions: { allowJs: true, noLib: true, noResolve: true }, files: ['asset.js'] }),
    [file]: source,
  }) });
  try {
    using snapshot = api.updateSnapshot({ openProjects: [root + '/tsconfig.json'] });
    const program = snapshot.getProjects()[0].program;
    assert.equal(program.getSyntacticDiagnostics(file).length, 0, 'Invalid AudioWorklet JavaScript.');
    const callee = node => node.kind === SyntaxKind.ParenthesizedExpression ? callee(node.expression) : node;
    const visit = node => {
      const dependency = node.kind === SyntaxKind.ImportDeclaration ||
        (node.kind === SyntaxKind.ExportDeclaration && node.moduleSpecifier) ||
        (node.kind === SyntaxKind.CallExpression && (node.expression.kind === SyntaxKind.ImportKeyword ||
          (callee(node.expression).kind === SyntaxKind.Identifier && callee(node.expression).text === 'require')));
      assert(!dependency, 'The AudioWorklet must load without module dependencies.');
      node.forEachChild(visit);
    };
    visit(program.getSourceFile(file));
  } finally { api.close(); }
}
