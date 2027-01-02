import { createHash } from 'node:crypto';
import { gzipSync } from 'node:zlib';
import { readFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { createClient } from '@supabase/supabase-js';
import * as webpush from 'web-push';
import '../public/fitness-core.js';
import { ICONS } from './icons.js';
import { clientIp, createRateLimiter, isPaymentConfirmed } from './security.js';
import { PUSH_PAYLOADS, resolveVapid, runPushTick, validSubscription } from './push.js';

const { validateRegistration, calcMissingStudents, resolveFeatureAccess, validateFeatureAccess } = globalThis.FitnessCore;

const { SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY, SUPABASE_SECRET_KEY } = process.env;
const port = Number(process.env.PORT || 3000);
const missingEnv = ['SUPABASE_URL','SUPABASE_PUBLISHABLE_KEY','SUPABASE_SECRET_KEY'].filter(k => !process.env[k]);
if (missingEnv.length || !Number.isInteger(port) || port < 1 || port > 65535) {
  throw new Error('Configuração do servidor incompleta: defina ' + (missingEnv.join(', ') || 'PORT válida') + ' no ambiente.');
}
let appOrigin, supabaseOrigin;
try {
  appOrigin = new URL(process.env.APP_URL || process.env.RENDER_EXTERNAL_URL || 'http://localhost:' + port).origin;
  supabaseOrigin = new URL(SUPABASE_URL).origin;
} catch { throw new Error('APP_URL/RENDER_EXTERNAL_URL ou SUPABASE_URL inválida no ambiente do servidor.'); }
if (!SUPABASE_PUBLISHABLE_KEY || !SUPABASE_SECRET_KEY ||
    SUPABASE_PUBLISHABLE_KEY === SUPABASE_SECRET_KEY ||
    !SUPABASE_PUBLISHABLE_KEY.startsWith('sb_publishable_') ||
    !SUPABASE_SECRET_KEY.startsWith('sb_secret_')) {
  throw new Error('Configure as chaves publishable e secret do Supabase no ambiente do servidor.');
}

const clientOptions = {
  auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
  global: { fetch: (input, options) => fetch(input, { ...options, signal: AbortSignal.any([AbortSignal.timeout(8000), ...(options?.signal ? [options.signal] : [])]) }) },
};
const admin = createClient(SUPABASE_URL, SUPABASE_SECRET_KEY, clientOptions);
const auth = createClient(SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY, clientOptions);
const redirectTo = new URL('/?senha=1', appOrigin).href;

// Web Push (lembrete na tela de bloqueio com o app fechado). A chave
// privada nunca sai do servidor: vem de VAPID_PUBLIC_KEY/PRIVATE_KEY se
// configuradas, senão é derivada do segredo já presente no ambiente.
const vapid = resolveVapid(process.env, SUPABASE_SECRET_KEY);
webpush.setVapidDetails(
  process.env.VAPID_SUBJECT ||
    (appOrigin.startsWith('https://') ? appOrigin : 'https://fitness-pro-xv8m.onrender.com'),
  vapid.publicKey, vapid.privateKey);

async function sendPush(sub, payload) {
  try {
    await webpush.sendNotification(
      { endpoint: sub.endpoint, keys: { p256dh: sub.p256dh, auth: sub.auth } },
      JSON.stringify(payload), { TTL: 3600, urgency: 'normal' });
    return 'sent';
  } catch (error) {
    if (error.statusCode === 404 || error.statusCode === 410) return 'gone';
    console.error('Falha no push', error.statusCode ?? error.code ?? 'erro');
    return 'failed';
  }
}

async function sendPushToUser(userId, payload) {
  const { data, error } = await admin.from('push_subscriptions')
    .select('endpoint, p256dh, auth').eq('user_id', userId).limit(10);
  if (error) throw error;
  let sent = 0;
  for (const sub of data || []) {
    const result = await sendPush(sub, payload);
    if (result === 'sent') sent++;
    if (result === 'gone') {
      await admin.from('push_subscriptions').delete().eq('endpoint', sub.endpoint);
    }
  }
  return sent;
}

// Agendador honesto no Render Free: roda a cada minuto enquanto o
// servidor está acordado; dormindo, nada sai até ele acordar (aí o tick
// de retomada envia o que venceu, treino com até 3h de atraso).
const pushMemory = new Map();
let pushTickRunning = false;
async function pushTick() {
  if (pushTickRunning) return;
  pushTickRunning = true;
  try {
    await runPushTick({ admin, send: sendPush, memory: pushMemory });
  } catch (error) {
    console.error('Falha no agendador de push', error.code ?? error.name ?? 'erro');
  } finally {
    pushTickRunning = false;
  }
}
setTimeout(pushTick, 15000).unref();
setInterval(pushTick, 60000).unref();

const html = (await readFile(new URL('../public/index.html', import.meta.url), 'utf8')).replace(/\r\n?/g, '\n');
const hashes = Array.from(html.matchAll(/<script\b[^>]*>([\s\S]*?)<\/script>/gi))
  .filter(([, body]) => body.trim())
  .map(([, body]) => "'sha256-" + createHash('sha256').update(body).digest('base64') + "'");
const assets = new Map([
  ['/', ['text/html; charset=utf-8', html]],
  ['/online.js', ['text/javascript; charset=utf-8', await readFile(new URL('../public/online.js', import.meta.url))]],
  ['/fitness-core.js', ['text/javascript; charset=utf-8', await readFile(new URL('../public/fitness-core.js', import.meta.url))]],
  ['/supabase.js', ['text/javascript; charset=utf-8', await readFile(new URL('../node_modules/@supabase/supabase-js/dist/umd/supabase.js', import.meta.url))]],
  ['/manifest.webmanifest', ['application/manifest+json; charset=utf-8', await readFile(new URL('../public/manifest.webmanifest', import.meta.url))]],
  ['/sw.js', ['text/javascript; charset=utf-8', await readFile(new URL('../public/sw.js', import.meta.url))]],
  ['/icon-192.png', ['image/png', Buffer.from(ICONS['icon-192'], 'base64')]],
  ['/icon-512.png', ['image/png', Buffer.from(ICONS['icon-512'], 'base64')]],
  ['/apple-touch-icon.png', ['image/png', Buffer.from(ICONS['apple-touch-icon'], 'base64')]],
]);

for (const [path, asset] of assets) {
  const body = Buffer.isBuffer(asset[1]) ? asset[1] : Buffer.from(asset[1]);
  asset[1] = body;
  asset.push(gzipSync(body, { level: 9 }), '"' + createHash('sha256').update(body).digest('base64').slice(0, 27) + '"');
}

function send(res, status, value) {
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8' });
  res.end(JSON.stringify(value));
}

class HttpError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

async function readJson(req) {
  if (req.headers['content-type']?.split(';')[0] !== 'application/json') {
    throw new HttpError(415, 'Envie JSON.');
  }
  let bytes = 0;
  const chunks = [];
  for await (const chunk of req.iterator({ destroyOnReturn: false })) {
    bytes += chunk.length;
    if (bytes > 4096) throw new HttpError(413, 'Solicitação muito grande.');
    chunks.push(chunk);
  }
  try {
    const data = JSON.parse(Buffer.concat(chunks).toString('utf8'));
    if (!data || typeof data !== 'object' || Array.isArray(data)) throw new Error();
    return data;
  } catch {
    throw new HttpError(400, 'JSON inválido.');
  }
}

async function requireUser(req) {
  const token = req.headers.authorization?.match(/^Bearer ([^\s]+)$/i)?.[1];
  if (!token) throw new HttpError(401, 'Entre novamente na sua conta.');
  const { data, error } = await auth.auth.getUser(token);
  if (error && (!error.status || error.status >= 500)) throw error;
  if (!data?.user || error) throw new HttpError(401, 'Entre novamente na sua conta.');
  return data.user;
}

async function requireOwner(req) {
  const token = req.headers.authorization?.match(/^Bearer ([^\s]+)$/i)?.[1];
  if (!token) throw new HttpError(401, 'Entre novamente na sua conta.');
  const { data, error } = await auth.auth.getUser(token);
  if (error && (!error.status || error.status >= 500)) throw error;
  if (!data?.user || error) throw new HttpError(401, 'Entre novamente na sua conta.');
  const role = await admin.from('user_roles').select('role')
    .eq('user_id', data.user.id).eq('role', 'owner').maybeSingle();
  if (role.error) throw role.error;
  if (!role.data) throw new HttpError(403, 'Acesso restrito ao Administrador Master.');
  return data.user;
}

async function listUsers(url) {
  const page = Number(url.searchParams.get('page') ?? '1');
  if (!Number.isSafeInteger(page) || page < 1 || page > 1000) throw new HttpError(400, 'Página inválida.');
  const { data, error } = await admin.auth.admin.listUsers({ page, perPage: 50 });
  if (error) throw error;
  if (!data.users.length) return { users: [], nextPage: null };
  const ids = data.users.map(user => user.id);
  const [profiles, roles] = await Promise.all([
    admin.from('profiles').select('id, full_name, training_access').in('id', ids),
    admin.from('user_roles').select('user_id, role').in('user_id', ids).neq('role', 'member'),
  ]);
  if (profiles.error || roles.error) throw profiles.error || roles.error;
  const byId = new Map(profiles.data.map(profile => [profile.id, profile]));
  const protectedIds = new Set(roles.data.map(role => role.user_id));
  return {
    users: data.users.map(user => ({
      id: user.id,
      email: user.email,
      name: byId.get(user.id)?.full_name,
      trainingAccess: byId.get(user.id)?.training_access ?? 'both',
      ...(() => { const a = resolveFeatureAccess(user.app_metadata, protectedIds.has(user.id));
        return { workoutAccess: a.workout, tafAccess: a.taf, dietAccess: a.diet }; })(),
      protected: protectedIds.has(user.id),
      confirmed: Boolean(user.email_confirmed_at),
    })),
    nextPage: data.nextPage,
  };
}


// Conta nova convidada pelo app nasce sem treino, TAF e dieta: o MASTER
// libera depois em Dados > Gerenciar usuários. app_metadata só o
// servidor altera, o aluno não consegue se liberar sozinho.
async function lockNewUserFeatures(userId) {
  if (!userId) return;
  const { error } = await admin.auth.admin.updateUserById(userId, {
    app_metadata: { workout_access: false, taf_access: false, diet_access: false },
  });
  if (error) console.error('Falha ao bloquear treino/TAF/dieta da conta nova', error.code ?? 'erro');
}

async function setUserFeatureAccess(id, body) {
  const patch = validateFeatureAccess(body);
  if (!patch) throw new HttpError(400, 'Informe workoutAccess, tafAccess e/ou dietAccess (true/false).');
  const roles = await admin.from('user_roles').select('role').eq('user_id', id).neq('role', 'member').limit(1);
  if (roles.error) throw roles.error;
  if (roles.data.length) throw new HttpError(403, 'Conta da equipe/MASTER sempre tem acesso total.');
  const { data, error } = await admin.auth.admin.getUserById(id);
  if (error?.status === 404 || !error && !data.user) throw new HttpError(404, 'Conta inexistente.');
  if (error) throw error;
  const app_metadata = { ...(data.user.app_metadata || {}), ...patch };
  const updated = await admin.auth.admin.updateUserById(id, { app_metadata });
  if (updated.error) throw updated.error;
  const access = resolveFeatureAccess(app_metadata, false);
  return { ok: true, workoutAccess: access.workout, tafAccess: access.taf, dietAccess: access.diet };
}

// Alerta de aluno sumido (MASTER): lê só a lista de treinos de cada conta
// para extrair a data do último treino. A resposta leva apenas nome/e-mail
// (já visíveis ao MASTER na lista de usuários) e dias sem treinar.
async function listMissingStudents(url) {
  const daysParam = Number(url.searchParams.get('days') ?? '7');
  const thresholdDays = [3, 7, 14, 30].includes(daysParam) ? daysParam : 7;
  const users = [];
  for (let page = 1; page <= 20; page++) {
    const { data, error } = await admin.auth.admin.listUsers({ page, perPage: 50 });
    if (error) throw error;
    users.push(...data.users);
    if (!data.nextPage || data.nextPage <= page || !data.users.length) break;
  }
  if (!users.length) return { thresholdDays, checked: 0, students: [] };
  const ids = users.map(user => user.id);
  const profilesById = new Map(), protectedIds = new Set(), workoutsById = new Map();
  for (let i = 0; i < ids.length; i += 100) {
    const chunk = ids.slice(i, i + 100);
    const [profiles, roles, states] = await Promise.all([
      admin.from('profiles').select('id, full_name').in('id', chunk),
      admin.from('user_roles').select('user_id, role').in('user_id', chunk).neq('role', 'member'),
      admin.from('fitness_state').select('user_id, workouts:snapshot->workouts').in('user_id', chunk),
    ]);
    if (profiles.error || roles.error || states.error) {
      throw profiles.error || roles.error || states.error;
    }
    for (const profile of profiles.data) profilesById.set(profile.id, profile);
    for (const role of roles.data) protectedIds.add(role.user_id);
    for (const state of states.data) {
      workoutsById.set(state.user_id,
        Array.isArray(state.workouts) ? state.workouts.map(workout => workout?.date) : []);
    }
  }
  const students = users.map(user => ({
    name: profilesById.get(user.id)?.full_name || null,
    email: user.email,
    protected: protectedIds.has(user.id),
    confirmed: Boolean(user.email_confirmed_at),
    workoutDates: workoutsById.get(user.id) || [],
  }));
  const checked = students.filter(student => !student.protected && student.confirmed).length;
  return { thresholdDays, checked, students: calcMissingStudents(students, thresholdDays) };
}

const uuid = '[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}';
const userRoute = new RegExp('^/api/admin/users/(' + uuid + ')(/reset)?$', 'i');
const requestRoute = new RegExp('^/api/admin/registration-requests/(' + uuid + ')/(approve|reject)$', 'i');

// Limite básico da rota pública: 5 solicitações por IP a cada hora.
// clientIp pega o primeiro IP válido da cadeia (o cliente), não o do proxy.
const rateLimiter = createRateLimiter();
function checkLimit(req, bucket, max, windowMs) {
  try {
    rateLimiter.check(bucket, clientIp(req), max, windowMs);
  } catch (error) {
    if (error.status === 429) throw new HttpError(429, error.message);
    throw error;
  }
}
function checkRequestLimit(req) { checkLimit(req, 'cadastro', 5, 3600_000); }

async function handleRegistrationRequest(req, res) {
  checkRequestLimit(req);
  const validation = validateRegistration(await readJson(req));
  if (!validation.ok) throw new HttpError(400, validation.error);
  const { name, email, trainingAccess } = validation.value;
  const { error } = await admin.from('registration_requests').insert({
    full_name: name,
    email,
    training_access: trainingAccess,
  });
  // Solicitação pendente duplicada: responde igual, sem revelar estado.
  if (error && error.code !== '23505') throw error;
  return send(res, 201, { ok: true });
}

async function listRegistrationRequests() {
  const { data, error } = await admin.from('registration_requests')
    .select('id, full_name, email, training_access, created_at')
    .eq('status', 'pending').order('created_at', { ascending: true }).limit(100);
  if (error) throw error;
  return {
    requests: data.map(row => ({
      id: row.id, name: row.full_name, email: row.email,
      trainingAccess: row.training_access, createdAt: row.created_at,
    })),
  };
}

async function reviewRegistrationRequest(id, decision, owner, body) {
  if (decision === 'approve' && !isPaymentConfirmed(body)) {
    throw new HttpError(400, 'Confirme o pagamento antes de aprovar e enviar o convite.');
  }
  const { data: request, error } = await admin.from('registration_requests')
    .select('id, full_name, email, training_access')
    .eq('id', id).eq('status', 'pending').maybeSingle();
  if (error) throw error;
  if (!request) throw new HttpError(404, 'Solicitação inexistente ou já revisada.');
  const claim = await admin.from('registration_requests')
    .update({ status: decision === 'approve' ? 'approved' : 'rejected', reviewed_at: new Date().toISOString() })
    .eq('id', id).eq('status', 'pending').select('id');
  if (claim.error) throw claim.error;
  if (!claim.data?.length) throw new HttpError(404, 'Solicitação inexistente ou já revisada.');
  if (decision === 'approve') {
    const invite = await admin.auth.admin.inviteUserByEmail(request.email, {
      redirectTo,
      data: { full_name: request.full_name, training_access: request.training_access },
    });
    if (invite.error) {
      await admin.from('registration_requests')
        .update({ status: 'pending', reviewed_at: null }).eq('id', id);
      if (invite.error.code === 'email_exists' || invite.error.code === 'user_already_exists') {
        throw new HttpError(409, 'Já existe uma conta com esse e-mail.');
      }
      throw invite.error;
    }
    await lockNewUserFeatures(invite.data?.user?.id);
    // Registro da confirmação de pagamento (migration 005). Antes de ela
    // rodar, as colunas não existem: o convite já saiu, então só ignora
    // o erro de coluna ausente em vez de falhar a aprovação.
    const recorded = await admin.from('registration_requests')
      .update({ payment_confirmed_at: new Date().toISOString(), payment_confirmed_by: owner.id })
      .eq('id', id);
    if (recorded.error && recorded.error.code !== '42703' && recorded.error.code !== 'PGRST204') {
      console.error('Falha ao registrar confirmação de pagamento', recorded.error.code ?? 'erro');
    }
  }
  return { ok: true };
}

async function handleAdmin(req, res, url) {
  checkLimit(req, 'admin', 120, 60_000);
  const owner = await requireOwner(req);
  if (url.pathname === '/api/admin/missing-students' && req.method === 'GET') {
    return send(res, 200, await listMissingStudents(url));
  }
  if (url.pathname === '/api/admin/registration-requests' && req.method === 'GET') {
    return send(res, 200, await listRegistrationRequests());
  }
  const review = url.pathname.match(requestRoute);
  if (review && req.method === 'POST') {
    const body = review[2] === 'approve' ? await readJson(req) : null;
    return send(res, 200, await reviewRegistrationRequest(review[1], review[2], owner, body));
  }
  if (url.pathname === '/api/admin/users') {
    if (req.method === 'GET') return send(res, 200, await listUsers(url));
    if (req.method === 'POST') {
      const { email, name, trainingAccess } = await readJson(req);
      if (typeof email !== 'string' || email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) ||
          typeof name !== 'string' || !name.trim() || name.length > 120 ||
          !['male', 'female', 'both'].includes(trainingAccess)) {
        throw new HttpError(400, 'Informe nome, e-mail válido e acesso de treino.');
      }
      const { data: invited, error } = await admin.auth.admin.inviteUserByEmail(email.toLowerCase(), {
        redirectTo,
        data: { full_name: name.trim(), training_access: trainingAccess },
      });
      if (error?.code === 'email_exists' || error?.code === 'user_already_exists') {
        throw new HttpError(409, 'Já existe uma conta com esse e-mail.');
      }
      if (error) throw error;
      await lockNewUserFeatures(invited?.user?.id);
      return send(res, 201, { ok: true });
    }
  }

  const accessRoute = url.pathname.match(new RegExp('^/api/admin/users/(' + uuid + ')/access$', 'i'));
  if (accessRoute && req.method === 'POST') {
    return send(res, 200, await setUserFeatureAccess(accessRoute[1], await readJson(req)));
  }

  const route = url.pathname.match(userRoute);
  if (route && ((req.method === 'DELETE' && !route[2]) || (req.method === 'POST' && route[2]))) {
    const id = route[1];
    const roles = await admin.from('user_roles').select('role').eq('user_id', id).neq('role', 'member').limit(1);
    if (roles.error) throw roles.error;
    if (roles.data.length) throw new HttpError(403, 'Gerencie contas da equipe pelo Supabase.');
    if (req.method === 'DELETE') {
      const { error } = await admin.auth.admin.deleteUser(id);
      if (error?.status === 404) throw new HttpError(404, 'Conta já removida ou inexistente.');
      if (error) throw error;
      return send(res, 200, { ok: true });
    }
    const { data, error } = await admin.auth.admin.getUserById(id);
    if (error?.status === 404 || !error && !data.user?.email) throw new HttpError(404, 'Conta sem e-mail disponível.');
    if (error) throw error;
    const authResult = data.user.email_confirmed_at
      ? await auth.auth.resetPasswordForEmail(data.user.email, { redirectTo })
      : await admin.auth.admin.inviteUserByEmail(data.user.email, { redirectTo });
    if (authResult.error) throw authResult.error;
    return send(res, 200, { ok: true });
  }

  throw new HttpError(404, 'Rota inexistente.');
}

const server = createServer(async (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'no-referrer');
  res.setHeader('Strict-Transport-Security', 'max-age=31536000; includeSubDomains');
  res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');
  res.setHeader('Cross-Origin-Opener-Policy', 'same-origin');
  res.setHeader('Cross-Origin-Resource-Policy', 'same-origin');
  res.setHeader('Content-Security-Policy', [
    "default-src 'none'", "base-uri 'none'", "frame-ancestors 'none'",
    "form-action 'self'", "style-src 'self' 'unsafe-inline'", "img-src 'self' data: blob:",
    "connect-src 'self' https://api.openai.com " + supabaseOrigin, "script-src 'self' " + hashes.join(' '),
    "worker-src 'self'", "manifest-src 'self'",
  ].join('; '));

  try {
    const url = new URL(req.url, appOrigin);
    const asset = assets.get(url.pathname);
    if (asset && ['GET', 'HEAD'].includes(req.method)) {
      const [type, body, gz, etag] = asset;
      const headers = { 'Content-Type': type, ETag: etag, Vary: 'Accept-Encoding' };
      headers['Cache-Control'] = 'no-cache';
      if (req.headers['if-none-match'] === etag) { res.writeHead(304, headers); return res.end(); }
      const useGzip = /\bgzip\b/.test(req.headers['accept-encoding'] ?? '') && gz.length < body.length;
      if (useGzip) headers['Content-Encoding'] = 'gzip';
      const payload = useGzip ? gz : body;
      headers['Content-Length'] = payload.length;
      res.writeHead(200, headers);
      return res.end(req.method === 'HEAD' ? undefined : payload);
    }
    if (url.pathname === '/health' && ['GET', 'HEAD'].includes(req.method)) {
      return send(res, 200, { ok: true });
    }
    if (url.pathname === '/api/config' && ['GET', 'HEAD'].includes(req.method)) {
      return send(res, 200, { url: SUPABASE_URL, key: SUPABASE_PUBLISHABLE_KEY, redirectTo });
    }
    if (url.pathname === '/api/push/config' && ['GET', 'HEAD'].includes(req.method)) {
      return send(res, 200, { configured: true, publicKey: vapid.publicKey });
    }
    if (url.pathname === '/api/push/subscribe' && req.method === 'POST') {
      checkLimit(req, 'push', 60, 3600_000);
      const user = await requireUser(req);
      const sub = validSubscription(await readJson(req));
      if (!sub) throw new HttpError(400, 'Assinatura de push inválida.');
      const { error } = await admin.from('push_subscriptions').upsert({
        user_id: user.id, endpoint: sub.endpoint, p256dh: sub.p256dh, auth: sub.auth,
        user_agent: String(req.headers['user-agent'] || '').slice(0, 300),
        updated_at: new Date().toISOString(),
      }, { onConflict: 'endpoint' });
      if (error) throw new HttpError(503, 'Push indisponível no banco (migration 006 pendente).');
      return send(res, 200, { ok: true });
    }
    if (url.pathname === '/api/push/unsubscribe' && req.method === 'POST') {
      checkLimit(req, 'push', 60, 3600_000);
      const user = await requireUser(req);
      const body = await readJson(req);
      const endpoint = typeof body.endpoint === 'string' ? body.endpoint.slice(0, 1000) : '';
      if (!endpoint) throw new HttpError(400, 'Informe a assinatura.');
      const { error } = await admin.from('push_subscriptions')
        .delete().eq('user_id', user.id).eq('endpoint', endpoint);
      if (error) throw error;
      return send(res, 200, { ok: true });
    }
    if (url.pathname === '/api/push/test' && req.method === 'POST') {
      checkLimit(req, 'push-test', 20, 3600_000);
      const user = await requireUser(req);
      await readJson(req).catch(() => ({}));
      const sent = await sendPushToUser(user.id, PUSH_PAYLOADS.test);
      return send(res, 200, { ok: true, sent });
    }
    if (url.pathname === '/api/registration-requests' && req.method === 'POST') {
      return await handleRegistrationRequest(req, res);
    }
    if (url.pathname.startsWith('/api/admin/')) return await handleAdmin(req, res, url);
    send(res, 404, { error: 'Rota inexistente.' });
  } catch (error) {
    if (!error.status || error.status >= 500) {
      console.error('Falha na requisição', error.code ?? error.name ?? 'erro');
    }
    const status = error instanceof HttpError ? error.status : error.status === 429 ? 429 : 503;
    if (!res.headersSent) send(res, status, {
      error: error instanceof HttpError ? error.message : 'Serviço indisponível. Tente novamente.',
    });
  }
});
server.headersTimeout = 30000;
server.requestTimeout = 60000;
server.listen(port, '0.0.0.0', () => console.log('Fitness Pro ouvindo na porta ' + port));
process.on('SIGTERM', () => { server.close(); setTimeout(() => process.exit(0), 10000).unref(); });
