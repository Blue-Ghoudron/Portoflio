// The real pages for Google (scripts/static_pages.mjs) must match index.html: a forgotten rerun fails here.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { build, made } from '../scripts/static_pages.mjs';

const ROOT = fileURLToPath(new URL('..', import.meta.url));  // any working folder

test('real pages and sitemap are up to date with index.html', () => {
  const files = build();
  for (const [f, s] of Object.entries(files)) assert.equal(readFileSync(join(ROOT, f), 'utf8'), s, `${f} is out of date: run node scripts/static_pages.mjs`);
  for (const f of made()) assert.ok(f in files, `${f} is left over (project renamed or removed): run node scripts/static_pages.mjs`);
});

test('a page opens its view and points Google at itself', () => {
  const s = build()['photography/gnawa/index.html'];
  assert.match(s, /<base href="\.\.\/\.\.\/">/);
  assert.doesNotMatch(s, /<script>if \(!location.hash\)/);  // no # route added: the router reads the address itself
  assert.match(s, /<link rel="canonical" href="https:\/\/blue-ghoudron\.github\.io\/Portoflio\/photography\/gnawa\/">/);
  assert.match(s, /<title>Gnawa — Photography · Mohamed Ghoujlami \(SKIMART\)<\/title>/);
});
