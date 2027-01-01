import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const html = readFileSync(new URL('../public/index.html', import.meta.url), 'utf8');
const sw = readFileSync(new URL('../public/sw.js', import.meta.url), 'utf8');

test('dashboard: hierarquia, vidro e luz ambiente na Visão geral', () => {
  assert.match(html, /Dashboard \/ Visão geral/);
  assert.match(html, /#home::before/);
  assert.match(html, /liquid glass/); assert.match(html, /backdrop-filter:blur\(20px\) saturate\(165%\)/);
  assert.match(html, /font-variant-numeric:tabular-nums/);
  assert.match(html, /#home \.readiness-num\{font-size:clamp\(62px/);
});

test('dashboard: funções e dados reais preservados', () => {
  for (const id of ['today-workout-btn','athlete-attributes','athlete-panel','athlete-readiness','streak-workout','daily-dashboard','home-water-percent']) {
    assert.ok(html.includes(`id="${id}"`), id);
  }
  assert.match(sw, /fitness-pro-v12/);
});
