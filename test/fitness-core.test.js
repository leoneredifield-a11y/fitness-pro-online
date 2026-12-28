import { test } from 'node:test';
import assert from 'node:assert/strict';
import '../public/fitness-core.js';

const { calcStreak, daysSinceLast, formatPace, paceSecondsPerKm, validateRegistration } = globalThis.FitnessCore;

test('pace do TAF: 3 km em 15 min = 5:00 min/km', () => {
  assert.equal(paceSecondsPerKm(3, 15 * 60), 300);
  assert.equal(formatPace(3, 15 * 60), '5:00 min/km');
  assert.equal(formatPace(0, 600), '—');
  assert.equal(formatPace(5, 0), '—');
});

test('pace arredonda segundos sem virar 5:00 no lugar de 6:00', () => {
  assert.equal(formatPace(1, 359.6), '6:00 min/km');
  assert.equal(formatPace(2.4, 863), '6:00 min/km');
  assert.equal(formatPace(1, 354), '5:54 min/km');
});

test('streak ignora datas inexistentes que rolariam para outro mês', () => {
  assert.equal(calcStreak(['2026-02-30'], new Date(2026, 2, 2)), 0);
  assert.equal(calcStreak(['30/02/2026'], new Date(2026, 2, 2)), 0);
});

test('streak conta dias consecutivos até hoje', () => {
  const hoje = new Date(2026, 11, 26);
  assert.equal(calcStreak(['24/12/2026', '25/12/2026', '26/12/2026'], hoje), 3);
  assert.equal(calcStreak(['2026-12-25', '2026-12-26'], hoje), 2);
});

test('streak sobrevive se hoje ainda não registrou, quebra após um dia parado', () => {
  const hoje = new Date(2026, 11, 26);
  assert.equal(calcStreak(['24/12/2026', '25/12/2026'], hoje), 2);
  assert.equal(calcStreak(['23/12/2026', '24/12/2026'], hoje), 0);
  assert.equal(calcStreak([], hoje), 0);
  assert.equal(calcStreak(['data-invalida'], hoje), 0);
});

test('validação de solicitação de cadastro aceita dados válidos e normaliza', () => {
  const result = validateRegistration({ name: '  Ana  ', email: ' ANA@Exemplo.com ', trainingAccess: 'female' });
  assert.equal(result.ok, true);
  assert.deepEqual(result.value, { name: 'Ana', email: 'ana@exemplo.com', trainingAccess: 'female' });
});

test('validação de solicitação de cadastro recusa dados inválidos', () => {
  for (const input of [
    { name: '', email: 'ana@exemplo.com', trainingAccess: 'female' },
    { name: 'Ana', email: 'sem-arroba', trainingAccess: 'female' },
    { name: 'Ana', email: 'ana@exemplo.com', trainingAccess: 'both' },
    { name: 'Ana', email: 'ana@exemplo.com' },
    null,
    {},
  ]) {
    const result = validateRegistration(input);
    assert.equal(result.ok, false);
    assert.match(result.error, /Informe nome/);
  }
});

test('daysSinceLast calcula dias desde o último treino do grupo', () => {
  const hoje = new Date(2026, 11, 28);
  assert.equal(daysSinceLast(['21/12/2026', '28/12/2026'], hoje), 0);
  assert.equal(daysSinceLast(['20/12/2026', '10/12/2026'], hoje), 8);
  assert.equal(daysSinceLast(['2026-12-21'], hoje), 7);
  assert.equal(daysSinceLast([], hoje), null);
  assert.equal(daysSinceLast(['30/02/2026', 'lixo'], hoje), null);
  assert.equal(daysSinceLast(['01/01/2027'], hoje), 0);
});
