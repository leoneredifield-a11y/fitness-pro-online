import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  deriveVapidKeys, dueReminders, fromB64url, publicKeyFromPrivate,
  resolveVapid, runPushTick, tzParts, validSubscription,
} from '../src/push.js';

test('VAPID derivado é estável, válido e depende do segredo', () => {
  const a = deriveVapidKeys('segredo-de-teste');
  const b = deriveVapidKeys('segredo-de-teste');
  const c = deriveVapidKeys('outro-segredo');
  assert.deepEqual(a, b);
  assert.notEqual(a.publicKey, c.publicKey);
  assert.equal(fromB64url(a.publicKey).length, 65);
  assert.equal(fromB64url(a.publicKey)[0], 4);
  assert.equal(fromB64url(a.privateKey).length, 32);
  assert.equal(publicKeyFromPrivate(a.privateKey), a.publicKey);
});

test('VAPID do ambiente válido tem prioridade; inválido cai para derivação', () => {
  const envKeys = deriveVapidKeys('chave-do-dono');
  const fromEnv = resolveVapid(
    { VAPID_PUBLIC_KEY: envKeys.publicKey, VAPID_PRIVATE_KEY: envKeys.privateKey },
    'segredo-do-servidor');
  assert.equal(fromEnv.source, 'env');
  assert.equal(fromEnv.publicKey, envKeys.publicKey);
  const broken = resolveVapid(
    { VAPID_PUBLIC_KEY: 'lixo', VAPID_PRIVATE_KEY: 'lixo' }, 'segredo-do-servidor');
  assert.equal(broken.source, 'derived');
  assert.equal(broken.publicKey, deriveVapidKeys('segredo-do-servidor').publicKey);
});

test('validSubscription exige endpoint https e chaves no tamanho certo', () => {
  const keys = deriveVapidKeys('x');
  const good = { endpoint: 'https://push.example/abc',
    keys: { p256dh: keys.publicKey, auth: Buffer.alloc(16, 7).toString('base64url') } };
  assert.ok(validSubscription(good));
  assert.equal(validSubscription({ ...good, endpoint: 'http://push.example/abc' }), null);
  assert.equal(validSubscription({ endpoint: good.endpoint, keys: { p256dh: 'curta', auth: good.keys.auth } }), null);
  assert.equal(validSubscription(null), null);
});

test('tzParts lê o horário local do usuário, não o do servidor', () => {
  // 2027-01-01T21:00Z = 18:00 em São Paulo (UTC-3), sexta-feira.
  const parts = tzParts(new Date('2027-01-01T21:00:00Z'), 'America/Sao_Paulo');
  assert.equal(parts.dayKey, '2027-01-01');
  assert.equal(parts.weekday, 5);
  assert.equal(parts.minutesOfDay, 18 * 60);
  assert.equal(tzParts(new Date('2027-01-01T21:00:00Z'), 'fuso/quebrado').minutesOfDay, 18 * 60);
});

const cfg = {
  waterEnabled: true, waterMinutes: 60,
  reminders: { waterStart: '08:00', waterEnd: '20:00', workoutEnabled: true,
    workoutTime: '18:00', workoutDays: [5], lastWaterAt: null,
    lastWorkoutKey: null, timezone: 'America/Sao_Paulo' },
};

test('dueReminders: água na janela/intervalo e treino no dia/horário', () => {
  const at = iso => dueReminders(cfg, new Date(iso), {}).due;
  assert.deepEqual(at('2027-01-01T21:00:00Z'), ['water', 'workout']); // 18h local
  assert.deepEqual(at('2027-01-01T10:00:00Z'), []); // 07h local, fora da janela
  assert.deepEqual(at('2027-01-02T21:00:00Z'), ['water']); // sábado: sem treino
  // Treino mais de 3h atrasado não sai; água fora da janela também não.
  assert.deepEqual(at('2027-01-02T00:30:00Z'), []); // 21h30 local
  // Intervalo da água respeita o último registro do snapshot.
  const recent = { ...cfg, reminders: { ...cfg.reminders,
    lastWaterAt: new Date('2027-01-01T20:30:00Z').getTime() } };
  assert.deepEqual(dueReminders(recent, new Date('2027-01-01T21:00:00Z'), {}).due, ['workout']);
});

test('dueReminders: memória do servidor impede repetição', () => {
  const now = new Date('2027-01-01T21:00:00Z');
  const memory = { waterAt: now.getTime(), workoutKey: '2027-01-01' };
  assert.deepEqual(dueReminders(cfg, now, memory).due, []);
});

test('runPushTick envia, apaga assinatura morta e não repete no tick seguinte', async () => {
  const deleted = [];
  const admin = {
    from(table) {
      const chain = {
        select: () => chain, limit: () => chain, in: () => chain,
        eq: (col, value) => { if (table === 'push_subscriptions') deleted.push(value); return chain; },
        delete: () => chain,
        then(resolve) {
          if (table === 'push_subscriptions' && !deleted.length && chain._select !== false) {
            return resolve({ data: [
              { user_id: 'u1', endpoint: 'https://push/1', p256dh: 'a', auth: 'b' },
              { user_id: 'u1', endpoint: 'https://push/2', p256dh: 'a', auth: 'b' },
            ], error: null });
          }
          if (table === 'fitness_state') {
            return resolve({ data: [{ user_id: 'u1', reminders: cfg.reminders,
              water_enabled: true, water_minutes: 60 }], error: null });
          }
          return resolve({ data: null, error: null });
        },
      };
      return chain;
    },
  };
  const sentPayloads = [];
  const send = async (sub, payload) => {
    sentPayloads.push(payload.tag);
    return sub.endpoint.endsWith('/2') ? 'gone' : 'sent';
  };
  const memory = new Map();
  const now = new Date('2027-01-01T21:00:00Z');
  const first = await runPushTick({ admin, send, now, memory });
  assert.equal(first.sent, 2); // água + treino no aparelho vivo
  assert.equal(first.removed, 2);
  assert.deepEqual(sentPayloads.sort(),
    ['fitness-agua', 'fitness-agua', 'fitness-treino', 'fitness-treino']);
  assert.ok(deleted.includes('https://push/2'));
  sentPayloads.length = 0;
  const second = await runPushTick({ admin, send, now, memory });
  assert.equal(second.sent, 0);
  assert.deepEqual(sentPayloads, []);
});

test('servidor/cliente/SW do push fechado, sem chave privada no cliente', () => {
  const server = readFileSync(new URL('../src/server.js', import.meta.url), 'utf8');
  const html = readFileSync(new URL('../public/index.html', import.meta.url), 'utf8');
  const sw = readFileSync(new URL('../public/sw.js', import.meta.url), 'utf8');
  for (const route of ['/api/push/config', '/api/push/subscribe',
    '/api/push/unsubscribe', '/api/push/test']) {
    assert.ok(server.includes(route), route);
  }
  assert.ok(server.includes('runPushTick'));
  assert.ok(server.includes('setInterval(pushTick, 60000)'));
  assert.ok(!html.includes('VAPID_PRIVATE'));
  assert.ok(html.includes('/api/push/test'));
  assert.ok(html.includes('tela de bloqueio'));
  assert.ok(sw.includes('fitness-pro-v22'));
  assert.ok(sw.includes('data.tag'));
});
