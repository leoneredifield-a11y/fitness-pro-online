import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import '../public/fitness-core.js';

const { resolveFeatureAccess, validateFeatureAccess } = globalThis.FitnessCore;
const html = readFileSync(new URL('../public/index.html', import.meta.url), 'utf8');
const online = readFileSync(new URL('../public/online.js', import.meta.url), 'utf8');
const server = readFileSync(new URL('../src/server.js', import.meta.url), 'utf8');
const sw = readFileSync(new URL('../public/sw.js', import.meta.url), 'utf8');
const migration = readFileSync(
  new URL('../supabase/migrations/007_liberacao_taf_dieta.sql', import.meta.url), 'utf8');

test('MASTER sempre vê TAF e dieta', () => {
  assert.deepEqual(resolveFeatureAccess({ taf_access: false, diet_access: false }, true),
    { taf: true, diet: true });
});

test('sem liberação explícita, quem já usava continua liberado', () => {
  assert.deepEqual(resolveFeatureAccess({}, false), { taf: true, diet: true });
  assert.deepEqual(resolveFeatureAccess(null, false), { taf: true, diet: true });
  assert.deepEqual(resolveFeatureAccess(undefined, false), { taf: true, diet: true });
});

test('false explícito bloqueia só o tópico desligado', () => {
  assert.deepEqual(resolveFeatureAccess({ taf_access: false }, false), { taf: false, diet: true });
  assert.deepEqual(resolveFeatureAccess({ diet_access: false }, false), { taf: true, diet: false });
  assert.deepEqual(resolveFeatureAccess({ taf_access: true, diet_access: false }, false),
    { taf: true, diet: false });
});

test('validação do corpo da rota do MASTER', () => {
  assert.deepEqual(validateFeatureAccess({ tafAccess: true }), { taf_access: true });
  assert.deepEqual(validateFeatureAccess({ dietAccess: false }), { diet_access: false });
  assert.equal(validateFeatureAccess({}), null);
  assert.equal(validateFeatureAccess({ tafAccess: 'sim' }), null);
  assert.equal(validateFeatureAccess(null), null);
});

test('servidor: rota do MASTER grava em app_metadata e conta nova nasce bloqueada', () => {
  assert.match(server, /\/api\/admin\/users\/\(.*\)\/access/);
  assert.match(server, /updateUserById\(id, \{ app_metadata \}\)/);
  assert.match(server, /app_metadata: \{ taf_access: false, diet_access: false \}/);
  // os dois caminhos de convite bloqueiam a conta nova
  assert.equal((server.match(/lockNewUserFeatures\(/g) || []).length, 3);
  assert.match(server, /Conta da equipe\/MASTER sempre tem acesso total/);
});

test('MASTER liga/desliga por aluno em Gerenciar usuários', () => {
  assert.match(online, /\['tafAccess', 'TAF liberado'\], \['dietAccess', 'Dieta liberada'\]/);
  assert.match(online, /'\/api\/admin\/users\/' \+ user\.id \+ '\/access'/);
  assert.match(online, /resolveFeatureAccess\(\s*session\.user\.app_metadata, Boolean\(roles\.data\)\)/);
});

test('aluno sem liberação vê aviso e conteúdo oculto; outros tópicos livres', () => {
  assert.match(html, /Peça a liberação ao MASTER para acessar/);
  assert.match(html, /section\.feature-is-locked>\*\{display:none!important\}/);
  assert.match(html, /\['taf',FEATURE_ACCESS\.taf/);
  assert.match(html, /\['food',FEATURE_ACCESS\.diet/);
  // nenhuma outra aba entra na lista de bloqueio
  assert.doesNotMatch(html, /\['workout',FEATURE_ACCESS/);
  assert.doesNotMatch(html, /\['hydration',FEATURE_ACCESS/);
});

test('migration 007 preserva dados antigos e barra gravação sem liberação', () => {
  assert.match(migration, /meta -> 'taf_access' = 'false'::jsonb/);
  assert.match(migration, /meta -> 'diet_access' = 'false'::jsonb/);
  assert.match(migration, /old_snapshot -> 'taf'/);
  assert.match(migration, /old_snapshot -> 'meals'/);
  assert.match(migration, /if not is_master then/);
});

test('SW v25 para o celular pegar a versão nova', () => {
  assert.ok(sw.includes('fitness-pro-v25'));
});
