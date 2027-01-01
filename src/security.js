import { isIP } from 'node:net';

// O Render (proxy) acrescenta o IP dele ao fim da cadeia X-Forwarded-For;
// o primeiro IP válido é o cliente. Usar o último transformava o limite
// por pessoa num limite global compartilhado por todo mundo.
export function clientIp(req) {
  const chain = String(req?.headers?.['x-forwarded-for'] ?? '')
    .split(',').map(value => value.trim()).filter(Boolean);
  for (const candidate of chain) {
    const normalized = candidate.replace(/^\[|\]$/g, '').replace(/^::ffff:/i, '');
    if (isIP(normalized)) return normalized;
  }
  const remote = String(req?.socket?.remoteAddress ?? '').replace(/^::ffff:/i, '');
  return isIP(remote) ? remote : 'desconhecido';
}

// Aprovação de cadastro só com confirmação explícita de pagamento.
// Qualquer outro valor (ausente, texto, 1) não confirma.
export function isPaymentConfirmed(body) {
  return Boolean(body) && typeof body === 'object' && !Array.isArray(body) &&
    body.paymentConfirmed === true;
}

// Limitador de tentativas em memória, por chave (bucket + IP).
export function createRateLimiter({ now = () => Date.now() } = {}) {
  const attempts = new Map();
  return {
    check(bucket, key, max, windowMs) {
      const id = bucket + ':' + key;
      const current = now();
      const recent = (attempts.get(id) ?? []).filter(time => current - time < windowMs);
      if (recent.length >= max) {
        const error = new Error('Muitas solicitações. Tente novamente mais tarde.');
        error.status = 429;
        throw error;
      }
      recent.push(current);
      attempts.set(id, recent);
      if (attempts.size > 10000) {
        for (const [k, v] of attempts) {
          if (!v.some(time => current - time < windowMs)) attempts.delete(k);
        }
      }
    },
  };
}
