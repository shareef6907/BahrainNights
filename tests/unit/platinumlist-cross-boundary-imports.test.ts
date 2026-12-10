/**
 * Guard: the platinumlist-api package is ESM ("type": "module") but the root
 * package and src/lib are CommonJS-scoped. A *named* import across that
 * boundary fails at runtime with:
 *
 *   SyntaxError: The requested module '../../src/lib/entities.js'
 *   does not provide an export named 'decodeHtmlEntities'
 *
 * Named imports across the boundary only work when the target module is
 * compiled to CommonJS. Since src/lib is consumed as CommonJS elsewhere, the
 * safe pattern (already used in shared.ts) is a default import plus a
 * destructuring cast.
 *
 * This test fails on the broken import and passes on the fixed one. It also
 * smoke-imports the modules so a runtime-only breakage cannot slip through.
 */

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const REPO_ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const PKG_DIR = join(REPO_ROOT, 'scripts', 'platinumlist-api');

const CROSS_BOUNDARY = /from\s+['"](\.\.\/\.\.\/src\/[^'"]+)['"]/g;

/** Named-import bindings from a cross-boundary module: `import { a, b } from '../../src/...'`. */
function namedCrossBoundaryImports(source: string): string[] {
  const found: string[] = [];
  const pattern = /import\s*\{([^}]*)\}\s*from\s*['"](\.\.\/\.\.\/src\/[^'"]+)['"]/g;
  let match: RegExpExecArray | null;
  while ((match = pattern.exec(source)) !== null) {
    const [, bindings, specifier] = match;
    for (const raw of bindings.split(',')) {
      const binding = raw.trim().split(/\s+as\s+/)[0].trim();
      if (binding) found.push(`${binding} <- ${specifier}`);
    }
  }
  return found;
}

test('no named imports cross the ESM/CommonJS boundary in scripts/platinumlist-api', () => {
  const offenders: string[] = [];

  for (const file of readdirSync(PKG_DIR)) {
    if (!file.endsWith('.ts')) continue;
    if (file === 'index.ts') continue; // index.ts runs main() on import; never import it here
    const source = readFileSync(join(PKG_DIR, file), 'utf8');
    for (const binding of namedCrossBoundaryImports(source)) {
      offenders.push(`${file}: ${binding}`);
    }
  }

  assert.deepEqual(
    offenders,
    [],
    `Named imports across the ESM/CommonJS boundary fail at runtime. ` +
      `Use the default-import + destructuring pattern instead (see shared.ts).`,
  );
});

test('the cross-boundary modules actually load and expose functions', async () => {
  // The specifiers are held in variables on purpose. A *literal* import here
  // would pull scripts/platinumlist-api into the root TypeScript program, and
  // the root program type-checks that package with the Next.js compiler —
  // which rejects its default-import pattern (TS1192). The package is
  // deliberately excluded from the root tsconfig, so it must stay out of it.
  // A non-literal specifier still resolves at runtime (tsx maps it to the
  // .ts file) but TypeScript cannot follow it, so the program is untouched.
  const utilsSpecifier = '../../scripts/platinumlist-api/utils.ts';
  const sharedSpecifier = '../../scripts/platinumlist-api/shared.ts';

  const utils = (await import(utilsSpecifier)) as Record<string, unknown>;
  assert.equal(typeof utils.cleanDescription, 'function');
  assert.equal(typeof utils.mapEventCategory, 'function');

  const shared = (await import(sharedSpecifier)) as Record<string, unknown>;
  assert.equal(typeof shared.generateEventSlug, 'function');
});
