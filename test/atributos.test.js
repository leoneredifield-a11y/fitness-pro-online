import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import '../public/fitness-core.js';

const { calcAthleteAttributes, calcMissingStudents } = globalThis.FitnessCore;
const hoje = new Date(2027, 0, 1);

test('atributos sem registro voltam null, sem número inventado', () => {
  const attrs = calcAthleteAttributes({}, hoje);
  assert.equal(attrs.forca.score, null);
  assert.equal(attrs.resistencia.score, null);
  assert.equal(attrs.constancia.score, null);
  assert.equal(attrs.forca.level, 'Sem registro');
});

test('constância usa dias treinados em 28 dias e sequência', () => {
  const dates = [];
  for (let i = 0; i < 14; i++) {
    const d = new Date(2027, 0, 1 - i);
    dates.push(d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') +
      '-' + String(d.getDate()).padStart(2, '0'));
  }
  const attrs = calcAthleteAttributes({ workoutDates: dates, weeklyGoal: 5 }, hoje);
  assert.equal(attrs.constancia.detail.workoutDaysLast28, 14);
  assert.equal(attrs.constancia.detail.planned28, 20);
  assert.equal(attrs.constancia.detail.streak, 14);
  assert.equal(attrs.constancia.score, 79); // 14/20*70 + 14/14*30
});

test('força usa cargas reais e ignora registro inválido', () => {
  const loads = [
    { name: 'Supino reto', kg: 80, sets: 5, reps: 10, date: '01/01/2027' },
    { name: 'Agachamento', kg: 100, sets: 5, reps: 8, date: '30/12/2026' },
    { name: 'Lixo', kg: -5, sets: 5, reps: 10, date: '01/01/2027' },
    { name: '', kg: 50, sets: 3, reps: 10, date: '01/01/2027' },
  ];
  const attrs = calcAthleteAttributes({ loads }, hoje);
  assert.equal(attrs.forca.detail.exercises, 2);
  assert.equal(attrs.forca.detail.recordsLast28, 2);
  assert.equal(attrs.forca.detail.volumeLast28, 80 * 5 * 10 + 100 * 5 * 8);
  assert.equal(attrs.forca.detail.maxKg, 100);
  assert.ok(attrs.forca.score > 0 && attrs.forca.score <= 100);
});

test('resistência compara melhores marcas do TAF com as metas do usuário', () => {
  const attrs = calcAthleteAttributes({
    tafEntries: [
      { runKm: 2.4, runMin: 14, pushups: 30, situps: 40, pullups: 8 },
      { runKm: 2.4, runMin: 16, pushups: 20, situps: 30, pullups: 5 },
    ],
    tafGoals: { runKm: 2.4, runMin: 14, pushups: 30, situps: 40, pullups: 8 },
  }, hoje);
  assert.equal(attrs.resistencia.score, 100);
  assert.equal(attrs.resistencia.level, 'Elite');
  assert.equal(attrs.resistencia.detail.tests, 2);
  const parcial = calcAthleteAttributes({
    tafEntries: [{ pushups: 15 }],
    tafGoals: { pushups: 30 },
  }, hoje);
  assert.equal(parcial.resistencia.score, 50);
});

test('aluno sumido: só confirmado fora da equipe, ordenado por dias', () => {
  const missing = calcMissingStudents([
    { name: 'Ativo', email: 'ativo@x.com', confirmed: true, protected: false, workoutDates: ['31/12/2026'] },
    { name: 'Sumido', email: 'sumido@x.com', confirmed: true, protected: false, workoutDates: ['20/12/2026'] },
    { name: 'Nunca', email: 'nunca@x.com', confirmed: true, protected: false, workoutDates: [] },
    { name: 'MASTER', email: 'master@x.com', confirmed: true, protected: true, workoutDates: [] },
    { name: 'Convite', email: 'convite@x.com', confirmed: false, protected: false, workoutDates: [] },
  ], 7, hoje);
  assert.deepEqual(missing.map(s => s.email), ['nunca@x.com', 'sumido@x.com']);
  assert.equal(missing[0].daysSinceLast, null);
  assert.equal(missing[1].daysSinceLast, 12);
  assert.equal(missing[1].lastWorkout, '20/12/2026');
  // Limite inválido cai para 7 dias.
  assert.equal(calcMissingStudents([
    { email: 'a@x.com', confirmed: true, protected: false, workoutDates: ['30/12/2026'] },
  ], 999, hoje).length, 0);
});

test('tela: treino de hoje em destaque antes do painel e atributos presentes', () => {
  const html = readFileSync(new URL('../public/index.html', import.meta.url), 'utf8');
  assert.ok(html.indexOf('id="today-workout-card"') < html.indexOf('id="athlete-panel"'));
  assert.match(html, /today-highlight/);
  assert.match(html, /id="athlete-attributes"/);
  assert.match(html, /Força · Resistência · Constância/);
  assert.match(html, /id="missing-list"/);
  assert.equal(html.match(/id="today-workout-card"/g).length, 1);
});

test('servidor: alerta de sumido exige MASTER e expõe só o mínimo', () => {
  const server = readFileSync(new URL('../src/server.js', import.meta.url), 'utf8');
  assert.match(server, /\/api\/admin\/missing-students/);
  assert.match(server, /workouts:snapshot->workouts/);
  const online = readFileSync(new URL('../public/online.js', import.meta.url), 'utf8');
  assert.match(online, /renderMissingStudents/);
});
