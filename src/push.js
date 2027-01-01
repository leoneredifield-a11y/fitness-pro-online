// Web Push do Fitness Pro: chaves VAPID, decisão de lembretes por fuso
// horário do usuário e o tick do agendador. Sem segredo no cliente/repo:
// a chave privada VAPID é derivada no servidor (HKDF) do segredo que já
// vive só no ambiente do Render, ou vem de VAPID_PUBLIC_KEY/PRIVATE_KEY
// se o dono preferir configurar as próprias.
import { createECDH, hkdfSync } from 'node:crypto';
import '../public/fitness-core.js';

const { sanitizeReminders } = globalThis.FitnessCore;

const b64url = buf => Buffer.from(buf).toString('base64url');
export const fromB64url = value =>
  Buffer.from(String(value || '').replace(/-/g, '+').replace(/_/g, '/'), 'base64');

// Ordem da curva P-256 menos 1, para mapear o material derivado num
// escalar privado válido (1..n-1) de forma determinística.
const P256_ORDER_MINUS_1 =
  BigInt('0xffffffff00000000ffffffffffffffffbce6faada7179e84f3b9cac2fc632551') - 1n;

export function deriveVapidKeys(secret) {
  const material = Buffer.from(hkdfSync(
    'sha256', Buffer.from(String(secret), 'utf8'),
    Buffer.from('fitness-pro', 'utf8'), Buffer.from('vapid-v1', 'utf8'), 32));
  const scalar = (BigInt('0x' + material.toString('hex')) % P256_ORDER_MINUS_1) + 1n;
  const privateKey = Buffer.from(scalar.toString(16).padStart(64, '0'), 'hex');
  const ecdh = createECDH('prime256v1');
  ecdh.setPrivateKey(privateKey);
  return { publicKey: b64url(ecdh.getPublicKey(null, 'uncompressed')),
    privateKey: b64url(privateKey) };
}

export function publicKeyFromPrivate(privateKeyB64) {
  const ecdh = createECDH('prime256v1');
  ecdh.setPrivateKey(fromB64url(privateKeyB64));
  return b64url(ecdh.getPublicKey(null, 'uncompressed'));
}

// VAPID do ambiente tem prioridade; par inválido cai para a derivação,
// para o push nunca ficar desligado por configuração quebrada.
export function resolveVapid(env, fallbackSecret) {
  const pub = env.VAPID_PUBLIC_KEY, priv = env.VAPID_PRIVATE_KEY;
  if (pub && priv) {
    try {
      if (fromB64url(pub).length === 65 && publicKeyFromPrivate(priv) === pub) {
        return { publicKey: pub, privateKey: priv, source: 'env' };
      }
    } catch { /* cai para a derivação abaixo */ }
  }
  return { ...deriveVapidKeys(fallbackSecret), source: 'derived' };
}

export function validSubscription(body) {
  if (!body || typeof body !== 'object' || Array.isArray(body)) return null;
  const endpoint = typeof body.endpoint === 'string' ? body.endpoint : '';
  const keys = body.keys && typeof body.keys === 'object' ? body.keys : {};
  if (endpoint.length > 1000 || !/^https:\/\/[^\s]+$/.test(endpoint)) return null;
  const p256dh = fromB64url(keys.p256dh), auth = fromB64url(keys.auth);
  if (p256dh.length !== 65 || p256dh[0] !== 4 || auth.length < 16 || auth.length > 64) {
    return null;
  }
  return { endpoint, p256dh: String(keys.p256dh), auth: String(keys.auth) };
}

const WEEKDAYS = { Sun: 0, Mon: 1, Tue: 2, Wed: 3, Thu: 4, Fri: 5, Sat: 6 };

export function tzParts(now, timeZone) {
  let parts;
  try {
    parts = new Intl.DateTimeFormat('en-US', {
      timeZone: timeZone || 'America/Sao_Paulo', weekday: 'short',
      year: 'numeric', month: '2-digit', day: '2-digit',
      hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
    }).formatToParts(now);
  } catch {
    return tzParts(now, 'America/Sao_Paulo');
  }
  const get = type => parts.find(part => part.type === type)?.value;
  return {
    dayKey: `${get('year')}-${get('month')}-${get('day')}`,
    weekday: WEEKDAYS[get('weekday')] ?? 0,
    minutesOfDay: Number(get('hour')) * 60 + Number(get('minute')),
  };
}

const timeToMinutes = value => {
  const match = /^([01]\d|2[0-3]):([0-5]\d)$/.exec(String(value || ''));
  return match ? Number(match[1]) * 60 + Number(match[2]) : null;
};

// Quais lembretes vencem agora para um usuário. `memory` guarda o que o
// servidor já enviou neste processo (dedupe); o snapshot do usuário
// (lastWaterAt/lastWorkoutKey) cobre o disparo local com o app aberto.
// Treino atrasado mais de 3h não é enviado: lembrete velho só irrita.
export function dueReminders(cfg, now, memory = {}) {
  const r = sanitizeReminders(cfg?.reminders);
  const local = tzParts(now, r.timezone);
  const due = [];
  if (cfg?.waterEnabled === true) {
    const minutes = [30, 60, 90, 120, 180].includes(Number(cfg.waterMinutes))
      ? Number(cfg.waterMinutes) : 120;
    const start = timeToMinutes(r.waterStart), end = timeToMinutes(r.waterEnd);
    const last = Math.max(r.lastWaterAt || 0, memory.waterAt || 0);
    if (start !== null && end !== null && start < end &&
        local.minutesOfDay >= start && local.minutesOfDay <= end &&
        (last === 0 || now.getTime() - last >= minutes * 60000)) {
      due.push('water');
    }
  }
  const target = timeToMinutes(r.workoutTime);
  if (r.workoutEnabled && target !== null && r.workoutDays.includes(local.weekday) &&
      local.minutesOfDay >= target && local.minutesOfDay <= target + 180 &&
      r.lastWorkoutKey !== local.dayKey && memory.workoutKey !== local.dayKey) {
    due.push('workout');
  }
  return { due, dayKey: local.dayKey };
}

export const PUSH_PAYLOADS = {
  water: { title: 'Fitness Pro · Hidratação', tab: 'hydration', tag: 'fitness-agua',
    body: 'Hora de beber água. Registre seu consumo no aplicativo.' },
  workout: { title: 'Fitness Pro · Treino', tab: 'workout', tag: 'fitness-treino',
    body: 'Hora de treinar. Entre no app e comece o treino de hoje.' },
  test: { title: 'Fitness Pro · Teste', tab: 'home', tag: 'fitness-teste',
    body: 'Push funcionando com o app fechado. Bora treinar e beber água.' },
};

// Um ciclo do agendador: lê assinaturas, lê a configuração de lembretes
// do snapshot de cada usuário assinante e envia o que venceu.
// `send(subscription, payload)` é injetado (web-push no servidor).
export async function runPushTick({ admin, send, now = new Date(), memory = new Map() }) {
  const subs = await admin.from('push_subscriptions')
    .select('user_id, endpoint, p256dh, auth').limit(1000);
  if (subs.error) throw subs.error;
  if (!subs.data?.length) return { users: 0, sent: 0, removed: 0 };
  const byUser = new Map();
  for (const sub of subs.data) {
    if (!byUser.has(sub.user_id)) byUser.set(sub.user_id, []);
    byUser.get(sub.user_id).push(sub);
  }
  const states = await admin.from('fitness_state')
    .select('user_id, reminders:snapshot->reminders,' +
      ' water_enabled:snapshot->waterReminderEnabled,' +
      ' water_minutes:snapshot->waterReminderMinutes')
    .in('user_id', [...byUser.keys()]);
  if (states.error) throw states.error;
  const stateByUser = new Map((states.data || []).map(row => [row.user_id, row]));

  let sent = 0, removed = 0;
  for (const [userId, userSubs] of byUser) {
    const state = stateByUser.get(userId);
    if (!state) continue;
    const seen = memory.get(userId) || {};
    const { due, dayKey } = dueReminders({
      reminders: state.reminders,
      waterEnabled: state.water_enabled === true,
      waterMinutes: state.water_minutes,
    }, now, seen);
    for (const kind of due) {
      for (const sub of userSubs) {
        const result = await send(sub, PUSH_PAYLOADS[kind]);
        if (result === 'gone') {
          removed++;
          await admin.from('push_subscriptions').delete().eq('endpoint', sub.endpoint);
        } else if (result === 'sent') sent++;
      }
      // Marca antes de qualquer novo tick: mesmo se um aparelho falhar,
      // não repetir o mesmo lembrete a cada minuto.
      if (kind === 'water') seen.waterAt = now.getTime();
      if (kind === 'workout') seen.workoutKey = dayKey;
    }
    memory.set(userId, seen);
  }
  return { users: byUser.size, sent, removed };
}
