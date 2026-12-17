// The real pages for Google (scripts/static_pages.mjs) must match index.html: a forgotten rerun fails here.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { build } from '../scripts/static_pages.mjs';

test('real pages and sitemap are up to date with index.html', () => {
  for (const [f, s] of Object.entries(build())) assert.equal(readFileSync(f, 'utf8'), s, `${f} is out of date: run node scripts/static_pages.mjs`);
});

test('a page opens its view and points Google at itself', () => {
  const s = build()['photography/gnawa/index.html'];
  assert.match(s, /<base href="\.\.\/\.\.\/">/);
  assert.match(s, /'#photography\/gnawa'\);<\/script>/);
  assert.match(s, /<link rel="canonical" href="https:\/\/blue-ghoudron\.github\.io\/Portoflio\/photography\/gnawa\/">/);
  assert.match(s, /<title>Gnawa — Photography · Mohamed Ghoujlami \(SKIMART\)<\/title>/);
});
