import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const html = readFileSync(new URL('../public/index.html', import.meta.url), 'utf8');
const sw = readFileSync(new URL('../public/sw.js', import.meta.url), 'utf8');

test('caixinha do exercício vira caveira quando concluída, sem check comum', () => {
  assert.match(html, /<input type="checkbox" class="skull-check" data-ex="\$\{i\}"/);
  assert.match(html, /#ex-list input\.skull-check\{appearance:none;-webkit-appearance:none;width:38px;height:38px/);
  assert.match(html, /#ex-list input\.skull-check::after\{content:"💀"/);
  assert.match(html, /#ex-list input\.skull-check:checked::after\{opacity:1/);
  // a caveira só vale na lista de exercícios: rotina diária segue checkbox comum
  assert.match(html, /data-check="\$\{i\}"/);
  assert.doesNotMatch(html, /class="skull-check" data-check/);
});

test('concluir série/exercício no modo enxuto usa caveira no lugar do check', () => {
  assert.match(html, /Concluir série 💀/);
  assert.match(html, /Concluir exercício 💀/);
  assert.match(html, /Tudo feito 💀/);
  assert.doesNotMatch(html, /Concluir (série|exercício) ✓/);
});

test('service worker sobe de versão para o aparelho atualizar', () => {
  assert.match(sw, /fitness-pro-v22/);
});
