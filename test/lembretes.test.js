import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import '../public/fitness-core.js';

const { sanitizeReminders, waterReminderDue, workoutReminderDue } = globalThis.FitnessCore;
const at = (day, h, m = 0) => new Date(2027, 0, day, h, m); // jan/2027: dia 1 = sexta

test('sanitizeReminders aplica padrões e descarta lixo', () => {
  const r = sanitizeReminders({ waterStart: '99:99', workoutDays: [1, 1, 9, 'x', 5], workoutEnabled: 'sim' });
  assert.equal(r.waterStart, '08:00');
  assert.deepEqual(r.workoutDays, [1, 5]);
  assert.equal(r.workoutEnabled, false);
  assert.equal(sanitizeReminders(null).workoutTime, '18:00');
});

test('água: só dentro da janela e após o intervalo', () => {
  const cfg = { waterEnabled: true, waterMinutes: 60, waterStart: '08:00', waterEnd: '20:00', lastWaterAt: null };
  assert.equal(waterReminderDue(cfg, at(1, 7, 59)), false);
  assert.equal(waterReminderDue(cfg, at(1, 8, 0)), true);
  assert.equal(waterReminderDue(cfg, at(1, 20, 1)), false);
  assert.equal(waterReminderDue({ ...cfg, waterEnabled: false }, at(1, 10)), false);
  const last = at(1, 10).getTime();
  assert.equal(waterReminderDue({ ...cfg, lastWaterAt: last }, at(1, 10, 59)), false);
  assert.equal(waterReminderDue({ ...cfg, lastWaterAt: last }, at(1, 11, 0)), true);
  assert.equal(waterReminderDue({ ...cfg, waterStart: '20:00', waterEnd: '08:00' }, at(1, 10)), false);
});

test('treino: dia da semana, horário e uma vez por dia', () => {
  const cfg = { workoutEnabled: true, workoutTime: '18:00', workoutDays: [5], lastWorkoutKey: null };
  assert.equal(workoutReminderDue(cfg, at(1, 17, 59)), false); // sexta, antes
  assert.equal(workoutReminderDue(cfg, at(1, 18, 0)), true); // sexta, no horário
  assert.equal(workoutReminderDue({ ...cfg, lastWorkoutKey: '2027-01-01' }, at(1, 19)), false);
  assert.equal(workoutReminderDue(cfg, at(2, 18, 0)), false); // sábado fora dos dias
  assert.equal(workoutReminderDue({ ...cfg, workoutEnabled: false }, at(1, 18)), false);
});

test('card de lembretes, SW push/clique e push gated no servidor', () => {
  const html = readFileSync(new URL('../public/index.html', import.meta.url), 'utf8');
  const sw = readFileSync(new URL('../public/sw.js', import.meta.url), 'utf8');
  const server = readFileSync(new URL('../src/server.js', import.meta.url), 'utf8');
  const migration = readFileSync(
    new URL('../supabase/migrations/006_push_subscriptions.sql', import.meta.url), 'utf8');
  for (const id of ['reminders-card', 'rem-water-interval', 'rem-water-start', 'rem-water-end',
    'rem-workout-time', 'rem-workout-days', 'rem-permission', 'rem-test', 'reminders-platform']) {
    assert.ok(html.includes(`id="${id}"`), id);
  }
  assert.ok(html.includes('tela de bloqueio'));
  assert.ok(sw.includes("addEventListener('push'"));
  assert.ok(sw.includes("addEventListener('notificationclick'"));
  assert.ok(sw.includes('fitness-pro-v22'));
  assert.ok(server.includes('/api/push/config'));
  assert.ok(server.includes('/api/push/subscribe'));
  assert.ok(server.includes('VAPID_PUBLIC_KEY'));
  assert.ok(migration.includes('push_subscriptions'));
  assert.ok(migration.includes('enable row level security'));
});
