import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
await import('../public/fitness-core.js');
const core = globalThis.FitnessCore;
const html = fs.readFileSync(new URL('../public/index.html', import.meta.url), 'utf8');
const server = fs.readFileSync(new URL('../src/server.js', import.meta.url), 'utf8');
const online = fs.readFileSync(new URL('../public/online.js', import.meta.url), 'utf8');

test('validateAiKey aceita formato OpenAI e recusa lixo', () => {
  assert.equal(core.validateAiKey('sk-' + 'a'.repeat(40)), true);
  assert.equal(core.validateAiKey(''), false);
  assert.equal(core.validateAiKey('minha-senha'), false);
});

test('contexto da IA não leva nome, e-mail nem fotos', () => {
  const ctx = core.buildAiContext({
    goal: 2500, waterGoal: 3000, water: 1000, weeklyWorkoutGoal: 5, activeRoutine: 'B',
    workouts: [{ date: '01/01/2027', title: 'Peito' }], weights: [{ date: '01/01/2027', value: 94 }],
    loads: [{ name: 'Supino', kg: 80 }], sleepEntries: [{ date: '2027-01-01', hours: 7, quality: 4 }],
    progressPhotos: [{ src: 'data:image/jpeg;base64,SEGREDO' }], name: 'Leone', email: 'x@y.z',
  });
  const text = JSON.stringify(ctx);
  assert.ok(!text.includes('SEGREDO') && !text.includes('Leone') && !text.includes('x@y.z'));
  assert.equal(ctx.metaCalorias, 2500);
  assert.equal(ctx.ultimosTreinos[0].titulo, 'Peito');
});

test('fallback por regras usa dados do usuário', () => {
  const ctx = core.buildAiContext({ water: 500, waterGoal: 2500, weeklyWorkoutGoal: 4, workouts: [{}] });
  assert.match(core.ruleAnswer('Como está minha hidratação?', ctx), /500 ml/);
  assert.match(core.ruleAnswer('treino da semana', ctx), /4 treinos/);
});

test('parseAiResponse extrai texto e tolera vazio', () => {
  assert.equal(core.parseAiResponse({ choices: [{ message: { content: ' Bora ' } }] }), 'Bora');
  assert.equal(core.parseAiResponse({}), null);
});

test('chave só no aparelho: localStorage, fora do servidor e apagada no logout', () => {
  assert.match(html, /fitnessPro_ai_key/);
  assert.match(html, /https:\/\/api\.openai\.com\/v1\/chat\/completions/);
  assert.match(html, /só neste aparelho/);
  assert.ok(!server.includes('fitnessPro_ai_key'));
  assert.match(server, /connect-src 'self' https:\/\/api\.openai\.com/);
  assert.match(online, /key === 'fitnessPro_ai_key'/);
  // chave nunca entra no snapshot salvo (data)
  assert.ok(!/data\.aiKey|data\.openai/i.test(html));
});
