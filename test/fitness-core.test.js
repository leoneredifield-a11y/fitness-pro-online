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

const { calcMuscleRecovery, calcSleepScore, calcReadiness, calcWeeklyCompliance, validateSleepEntry, sleepSeries } = globalThis.FitnessCore;

test('recuperação muscular sobe com os dias de descanso', () => {
  assert.deepEqual(calcMuscleRecovery(0), { recovery: 35, fatigue: 65, status: 'Fadigado' });
  assert.equal(calcMuscleRecovery(1).recovery, 55);
  assert.equal(calcMuscleRecovery(2).status, 'Recuperando');
  assert.equal(calcMuscleRecovery(3).recovery, 90);
  assert.equal(calcMuscleRecovery(7).recovery, 100);
  assert.equal(calcMuscleRecovery(null), null);
  assert.equal(calcMuscleRecovery(undefined), null);
});

test('nota do sono combina duração e qualidade', () => {
  assert.equal(calcSleepScore(8, 5), 100);
  assert.equal(calcSleepScore(9, 5), 100);
  assert.equal(calcSleepScore(4, 1), 41);
  assert.ok(calcSleepScore(6, 3) > calcSleepScore(5, 2));
  assert.equal(calcSleepScore(0, 5), null);
  assert.equal(calcSleepScore(25, 5), null);
});

test('prontidão combina sono, recuperação e carga da semana', () => {
  const pronto = calcReadiness({ sleepScore: 100, avgRecovery: 100, workoutsLast7: 3, weeklyGoal: 5 });
  assert.equal(pronto.score, 100);
  assert.equal(pronto.partial, false);
  const cansado = calcReadiness({ sleepScore: 40, avgRecovery: 35, workoutsLast7: 7, weeklyGoal: 5 });
  assert.ok(cansado.score < 45);
  assert.match(cansado.label, /leve|Descanso/);
});

test('prontidão sem sono registrado é parcial e não inventa nota de sono', () => {
  const parcial = calcReadiness({ sleepScore: null, avgRecovery: 80, workoutsLast7: 2, weeklyGoal: 5 });
  assert.equal(parcial.partial, true);
  assert.equal(parcial.parts.sleep, null);
  assert.equal(parcial.score, 85);
  const vazio = calcReadiness({});
  assert.equal(vazio.partial, true);
  assert.ok(vazio.score >= 0 && vazio.score <= 100);
});

test('cumprimento semanal limita em 100% e conta o que falta', () => {
  assert.deepEqual(calcWeeklyCompliance(3, 5), { done: 3, goal: 5, percent: 60, remaining: 2 });
  assert.equal(calcWeeklyCompliance(7, 5).percent, 100);
  assert.equal(calcWeeklyCompliance(0, 0).goal, 5);
});

test('validação do registro de sono', () => {
  assert.deepEqual(validateSleepEntry({ date: '2026-12-30', hours: 7.5, quality: 4 }).value,
    { date: '2026-12-30', hours: 7.5, quality: 4 });
  assert.equal(validateSleepEntry({ date: '2026-02-30', hours: 8, quality: 5 }).ok, false);
  assert.equal(validateSleepEntry({ date: '2026-12-30', hours: 20, quality: 5 }).ok, false);
  assert.equal(validateSleepEntry({ date: '2026-12-30', hours: 8, quality: 6 }).ok, false);
  assert.equal(validateSleepEntry(null).ok, false);
});

test('série de sono preenche dias sem registro com null', () => {
  const hoje = new Date(2026, 11, 30);
  const serie = sleepSeries([{ date: '2026-12-30', hours: 7.5, quality: 4 }, { date: '2026-12-28', hours: 6, quality: 3 }], 7, hoje);
  assert.equal(serie.length, 7);
  assert.equal(serie[0].date, '2026-12-24');
  assert.equal(serie[0].hours, null);
  assert.equal(serie.at(-1).hours, 7.5);
  assert.equal(sleepSeries([], 30, hoje).length, 30);
});

test('banco Me motive: 120 frases em 6 categorias, sem duplicar', () => {
  const { MOTIVATION_CATEGORIES, MOTIVATION_QUOTES, quotesByCategory } = globalThis.FitnessCore;
  assert.equal(MOTIVATION_CATEGORIES.length, 6);
  assert.equal(MOTIVATION_QUOTES.length, 120);
  assert.equal(new Set(MOTIVATION_QUOTES.map(q => q.id)).size, 120);
  assert.equal(new Set(MOTIVATION_QUOTES.map(q => q.text)).size, 120);
  for (const category of MOTIVATION_CATEGORIES) {
    assert.equal(quotesByCategory(category.id).length, 20, category.id);
  }
  assert.equal(quotesByCategory('todas').length, 120);
  assert.equal(quotesByCategory('inexistente').length, 0);
});

test('sorteio Me motive respeita categoria e não repete a atual', () => {
  const { pickMotivationQuote } = globalThis.FitnessCore;
  const primeira = pickMotivationQuote({ category: 'taf', random: () => 0 });
  assert.equal(primeira.category, 'taf');
  const segunda = pickMotivationQuote({ category: 'taf', excludeId: primeira.id, random: () => 0 });
  assert.notEqual(segunda.id, primeira.id);
  assert.equal(pickMotivationQuote({ category: 'inexistente' }), null);
});

test('frase do dia é estável no dia e muda no dia seguinte', () => {
  const { quoteOfTheDay } = globalThis.FitnessCore;
  const manha = quoteOfTheDay(new Date(2026, 11, 30, 6, 0));
  const noite = quoteOfTheDay(new Date(2026, 11, 30, 23, 59));
  const amanha = quoteOfTheDay(new Date(2026, 11, 31, 6, 0));
  assert.equal(manha.id, noite.id);
  assert.notEqual(manha.id, amanha.id);
});
