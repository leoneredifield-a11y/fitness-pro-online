import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const html = readFileSync(new URL('../public/index.html', import.meta.url), 'utf8');
const sw = readFileSync(new URL('../public/sw.js', import.meta.url), 'utf8');

test('treino masculino C inclui búlgaro, elevação pélvica e abdutora', () => {
  assert.match(html, /C:\{title:'Treino C · Pernas e glúteos',items:\[[^\]]*'Búlgaro','Elevação pélvica','Cadeira abdutora'/);
});

test('ficha masculina já salva recebe os exercícios uma vez, sem duplicar', () => {
  assert.match(html, /gluteosMasculinoV1/);
  assert.match(html, /for \(const ex of \['Búlgaro', 'Elevação pélvica', 'Cadeira abdutora'\]\)/);
  assert.match(html, /if \(!legDay\.items\.some/);
});

test('mapa muscular acende glúteos com os três exercícios', () => {
  assert.match(html, /gluteos:\/glúteo\|elevação pélvica\|búlgaro\|bulgaro\|abdut\|coice\|sumô\/i/);
});

test('service worker sobe de versão para o aparelho atualizar', () => {
  assert.match(sw, /fitness-pro-v21/);
});
