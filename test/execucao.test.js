import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

const html = readFileSync(new URL('../public/index.html', import.meta.url), 'utf8');
const exercicios = ['agachamento', 'supino', 'remada', 'desenvolvimento', 'rosca', 'triceps'];

test('aba Execução existe e aponta para a seção', () => {
  assert.ok(html.includes('data-tab="execucao"'));
  assert.ok(html.includes('<section id="execucao" class="hidden">'));
});

test('6 cards com placeholder de vídeo pronto para receber o arquivo', () => {
  for (const slug of exercicios) {
    assert.ok(html.includes(`id="exec-${slug}"`), slug);
    assert.ok(html.includes(`data-video-src="videos/${slug}.mp4"`), slug);
  }
  assert.equal((html.match(/Vídeo em breve/g) || []).length, 6);
});

test('cada card tem passo a passo, erros comuns e dica', () => {
  assert.equal((html.match(/Passo a passo/g) || []).length, 6);
  assert.equal((html.match(/Erros comuns/g) || []).length, 6);
  for (const nome of ['Agachamento livre', 'Supino reto com barra', 'Remada curvada com barra',
    'Desenvolvimento com halteres', 'Rosca direta', 'Tríceps na polia com corda']) {
    assert.ok(html.includes(nome), nome);
  }
});

test('sem IDs duplicados na seção de execução', () => {
  const ids = [...html.matchAll(/ id="(exec-[^"]+)"/g)].map(m => m[1]);
  assert.equal(new Set(ids).size, ids.length);
});
