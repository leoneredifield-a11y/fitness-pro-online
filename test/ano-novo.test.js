import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import '../public/fitness-core.js';
const { shouldShowNewYear2027 } = globalThis.FitnessCore;
const html = readFileSync(new URL('../public/index.html', import.meta.url), 'utf8');
const sw = readFileSync(new URL('../public/sw.js', import.meta.url), 'utf8');

test('virada 2027: janela 31/12/2026 a 07/01/2027, uma vez por dia', () => {
  assert.equal(shouldShowNewYear2027(new Date(2026, 11, 30), null), false);
  assert.equal(shouldShowNewYear2027(new Date(2026, 11, 31), null), true);
  assert.equal(shouldShowNewYear2027(new Date(2027, 0, 1), null), true);
  assert.equal(shouldShowNewYear2027(new Date(2027, 0, 1), '2027-01-01'), false);
  assert.equal(shouldShowNewYear2027(new Date(2027, 0, 2), '2027-01-01'), true);
  assert.equal(shouldShowNewYear2027(new Date(2027, 0, 7), null), true);
  assert.equal(shouldShowNewYear2027(new Date(2027, 0, 8), null), false);
  assert.equal(shouldShowNewYear2027(new Date(2027, 5, 1), '2027-06-01', true), true);
});

test('virada 2027: overlay com ano, fogos, botão Entrar e Caveira', () => {
  assert.ok(html.includes('id="new-year-2027"'));
  assert.ok(html.includes('<div class="ny-year" id="ny-title">2027</div>'));
  assert.ok(html.includes('id="ny-fireworks"'));
  assert.ok(html.includes('id="new-year-enter"'));
  assert.ok(html.includes('Feliz Ano Novo!'));
  assert.ok(html.includes('💀'));
  // overlay vem antes do login, mas escondido por padrão (não bloqueia)
  assert.ok(html.indexOf('id="new-year-2027" hidden') < html.indexOf('id="login-gate"'));
});

test('virada 2027: uma vez por dia, Esc/toque fora, movimento reduzido', () => {
  assert.ok(html.includes("fitnessPro_newYear2027_lastShown"));
  assert.ok(html.includes("key>='2026-12-31'&&key<='2027-01-07'"));
  assert.ok(html.includes("e.key==='Escape'"));
  assert.ok(html.includes('prefers-reduced-motion: reduce'));
  assert.ok(html.includes('?fogos=2027') || html.includes("get('fogos')==='2027'"));
  assert.ok(sw.includes('fitness-pro-v21'));
});
