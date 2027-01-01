import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { clientIp, createRateLimiter, isPaymentConfirmed } from '../src/security.js';

const read = path => readFileSync(new URL(path, import.meta.url), 'utf8');
const server = read('../src/server.js');
const online = read('../public/online.js');
const migration005 = read('../supabase/migrations/005_seguranca_master_unico.sql');

test('clientIp usa o primeiro IP da cadeia, nao o do proxy', () => {
  const req = {
    headers: { 'x-forwarded-for': '203.0.113.7, 10.0.0.1, 172.16.0.1' },
    socket: { remoteAddress: '172.16.0.1' },
  };
  assert.equal(clientIp(req), '203.0.113.7');
});

test('clientIp ignora lixo na cadeia e cai para o socket', () => {
  assert.equal(clientIp({ headers: { 'x-forwarded-for': 'lixo, 198.51.100.9' }, socket: {} }), '198.51.100.9');
  assert.equal(clientIp({ headers: {}, socket: { remoteAddress: '::ffff:192.0.2.5' } }), '192.0.2.5');
  assert.equal(clientIp({ headers: {}, socket: {} }), 'desconhecido');
  assert.equal(clientIp({ headers: { 'x-forwarded-for': '2001:db8::1' }, socket: {} }), '2001:db8::1');
});

test('pagamento confirmado exige true booleano explicito', () => {
  assert.equal(isPaymentConfirmed({ paymentConfirmed: true }), true);
  for (const body of [{}, { paymentConfirmed: false }, { paymentConfirmed: 'true' },
    { paymentConfirmed: 1 }, null, undefined, [], 'true']) {
    assert.equal(isPaymentConfirmed(body), false);
  }
});

test('rate limiter bloqueia na 6a tentativa da hora e libera apos a janela', () => {
  let now = 1_000_000;
  const limiter = createRateLimiter({ now: () => now });
  for (let i = 0; i < 5; i++) limiter.check('cadastro', '203.0.113.7', 5, 3600_000);
  assert.throws(() => limiter.check('cadastro', '203.0.113.7', 5, 3600_000),
    error => error.status === 429);
  // Outro IP nao e afetado (limite nao e global).
  limiter.check('cadastro', '198.51.100.9', 5, 3600_000);
  now += 3600_001;
  limiter.check('cadastro', '203.0.113.7', 5, 3600_000);
});

test('servidor: admin exige MASTER e aprovacao exige pagamento', () => {
  assert.match(server, /eq\('role', 'owner'\)/);
  assert.match(server, /Acesso restrito ao Administrador Master/);
  assert.match(server, /isPaymentConfirmed\(body\)/);
  assert.match(server, /Confirme o pagamento antes de aprovar/);
  // Limite da rota publica conta a tentativa antes de validar.
  const rota = server.slice(server.indexOf('handleRegistrationRequest'));
  assert.ok(rota.indexOf('checkRequestLimit') < rota.indexOf('validateRegistration'));
});

test('cliente: checkbox de pagamento e rascunho apagado ao sair/trocar conta', () => {
  assert.match(online, /Pagamento confirmado/);
  assert.match(online, /paymentConfirmed: true/);
  assert.match(online, /function clearDrafts\(\)/);
  assert.match(online, /startsWith\('fitnessPro_draft_'\)/);
  const logout = online.slice(online.indexOf("$('logout').onclick"));
  assert.match(logout, /clearDrafts\(\)/);
  const troca = online.slice(online.indexOf('onAuthStateChange'));
  assert.match(troca, /clearDrafts\(\)/);
});

test('migration 005: MASTER unico, pai conferido, leitura so MASTER, grants', () => {
  assert.match(migration005, /user_roles_single_owner_idx/);
  assert.match(migration005, /where role = 'owner'/);
  assert.match(migration005, /payment_confirmed_at/);
  assert.match(migration005, /profile_select_own_or_owner/);
  assert.match(migration005, /subscriptions_read_self_or_owner/);
  assert.doesNotMatch(migration005, /has_staff_access\(\)\s*\)\s*;/);
  // Filho confere o pai nas tres tabelas legadas.
  assert.match(migration005, /workout_plans p\s+where p\.id = plan_id/);
  assert.match(migration005, /workout_sessions s\s+where s\.id = session_id/);
  assert.match(migration005, /revoke all on public\.registration_requests|registration_requests\s+from public, anon/);
  assert.match(migration005, /grant select, insert, update on public\.registration_requests to service_role/);
});

test('nenhuma chave secreta no cliente publico', () => {
  for (const path of ['../public/index.html', '../public/online.js', '../public/fitness-core.js']) {
    assert.doesNotMatch(read(path), /sb_secret_|service_role/i, path);
  }
});
