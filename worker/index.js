import { BODY_MAX, validateFeedback } from '../src/feedback.js';

const HEADERS = { 'cache-control': 'no-store', 'x-content-type-options': 'nosniff' };

function reply(status, body = null, extra = {}) {
  const headers = { ...HEADERS, ...extra };
  if (body === null) return new Response(null, { status, headers });
  return new Response(JSON.stringify(body), { status, headers: { ...headers, 'content-type': 'application/json; charset=utf-8' } });
}

async function feedback(request, env) {
  if (request.method !== 'POST') return reply(405, { error: 'Use POST.' }, { allow: 'POST' });
  if (!/^application\/json\s*(;|$)/i.test(request.headers.get('content-type') ?? '')) return reply(415, { error: 'Send JSON.' });
  // The address is only the limiter's key; it is never stored.
  if (env.FEEDBACK_LIMIT) {
    const { success } = await env.FEEDBACK_LIMIT.limit({ key: request.headers.get('cf-connecting-ip') ?? 'unknown' });
    if (!success) return reply(429, { error: 'Too many messages. Try again in a minute.' });
  }
  if (Number(request.headers.get('content-length') ?? 0) > BODY_MAX) return reply(413, { error: 'Too large.' });
  const text = await request.text();
  if (new TextEncoder().encode(text).length > BODY_MAX) return reply(413, { error: 'Too large.' });
  let body;
  try {
    body = JSON.parse(text);
  } catch {
    return reply(400, { error: 'Invalid JSON.' });
  }
  const { value, error } = validateFeedback(body);
  if (error) return reply(400, { error });
  const date = new Date().toISOString();
  await env.FEEDBACK.put(`fb:${date}:${crypto.randomUUID().slice(0, 8)}`, JSON.stringify({ ...value, date }));
  return reply(204);
}

export default {
  async fetch(request, env) {
    const { pathname } = new URL(request.url);
    if (pathname === '/api/feedback') return feedback(request, env);
    if (pathname.startsWith('/api/')) return reply(404, { error: 'Not found.' });
    // Paths that match no static file reach the Worker too; the assets give them their usual 404.
    return env.ASSETS.fetch(request);
  },
};
