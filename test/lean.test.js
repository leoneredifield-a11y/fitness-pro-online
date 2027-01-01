import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
const coreSrc = readFileSync(new URL('../public/fitness-core.js', import.meta.url), 'utf8');
const ctx = {}; vm.createContext(ctx); vm.runInContext(coreSrc, ctx);
const { leanWorkout } = ctx.FitnessCore;
const plan = { title:'Treino A', items:['Supino reto','Crucifixo','Tríceps corda'],
  prescriptions:['5 séries · 12 / 12 / 12 / 6–9 / 6–9','4 séries · 15 / 15 / 12 / 12','3 séries · 12 / 12 / 10'] };

test('lean: exercício atual, reps da série e próximo passo', () => {
  const st = leanWorkout(plan, [], [], 1);
  assert.equal(st.current, 'Supino reto'); assert.equal(st.targetReps, '12');
  assert.equal(st.next, 'Crucifixo'); assert.equal(st.totalSets, 5); assert.equal(st.lastLoadKg, null);
  assert.equal(leanWorkout(plan, [], [], 4).targetReps, '6–9');
  assert.equal(leanWorkout(plan, [], [], 5).isLastSet, true);
});
test('lean: pula feitos, última carga e fim do treino', () => {
  const loads=[{name:'Crucifixo',kg:14},{name:'crucifixo',kg:16}];
  const st = leanWorkout(plan, [0], loads, 2);
  assert.equal(st.current, 'Crucifixo'); assert.equal(st.lastLoadKg, 16); assert.equal(st.doneCount, 1);
  assert.equal(leanWorkout(plan, [0,1,2], [], 1).finished, true);
  assert.equal(leanWorkout(null, [], [], 1).finished, true);
});
test('lean: tela enxuta liquid glass com botões grandes', () => {
  const html = readFileSync(new URL('../public/index.html', import.meta.url), 'utf8');
  const sw = readFileSync(new URL('../public/sw.js', import.meta.url), 'utf8');
  for (const id of ['lean-workout','lean-exercise','lean-big','lean-done-set','lean-rest'])
    assert.ok(html.includes(`id="${id}"`), id);
  assert.match(html, /Modo treino enxuto/);
  assert.match(html, /\.lean-big\{font-size:clamp\(64px/);
  assert.match(html, /\.lean-actions button\{min-height:68px/);
  assert.match(sw, /fitness-pro-v14/);
});
