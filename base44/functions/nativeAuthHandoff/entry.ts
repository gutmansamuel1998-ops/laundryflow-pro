import { createClientFromRequest } from 'npm:@base44/sdk@0.8.54';

// One-time hand-off for signing in to the native shell.
//
// The app signs in through the phone's browser, so the browser has to give the app the access token.
// The token never travels in the app link: another app on Android can claim that scheme. Instead the
// return page stores the token here and puts only a random one-time code in the link; the app redeems
// that code together with a secret it generated and never shared (`verifier`). An app that intercepts
// the link holds the code but not the verifier, so the code is useless to it. A record lives for five
// minutes and is deleted the moment it is redeemed.

const VALUE = /^[A-Za-z0-9_-]{16,64}$/;
const TOKEN = /^[A-Za-z0-9._~+/=-]{20,4096}$/;
const TTL_MS = 5 * 60 * 1000;

function fail(status, error) {
  return Response.json({ error }, { status });
}

// Compares without stopping at the first differing character.
function same(a, b) {
  if (typeof a !== 'string' || typeof b !== 'string' || a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i += 1) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

// Called by the return page in the phone's browser, as the person who just signed in.
async function create(base44, body) {
  const user = await base44.auth.me().catch((e) => (e.status === 401 ? null : Promise.reject(e)));
  if (!user) return fail(401, 'Unauthorized');
  const state = body && body.state;
  const verifier = body && body.verifier;
  const token = body && body.token;
  if (!VALUE.test(state) || !VALUE.test(verifier) || !TOKEN.test(token)) return fail(400, 'invalid request');
  const code = crypto.randomUUID().replace(/-/g, '');
  const expires_at = new Date(Date.now() + TTL_MS).toISOString();
  await base44.asServiceRole.entities.NativeAuthHandoff.create({ code, state, verifier, token, expires_at });
  // Anything past its few minutes is dead weight; drop it on the way through.
  await base44.asServiceRole.entities.NativeAuthHandoff.deleteMany({
    expires_at: { $lt: new Date(Date.now() - 60_000).toISOString() },
  });
  return Response.json({ code });
}

// Called by the app, which has no session yet: the code plus the verifier are the check.
async function redeem(base44, body) {
  const code = body && body.code;
  const state = body && body.state;
  const verifier = body && body.verifier;
  if (!VALUE.test(code) || !VALUE.test(state) || !VALUE.test(verifier)) return fail(400, 'invalid request');
  const rows = await base44.asServiceRole.entities.NativeAuthHandoff.filter({ code });
  const record = Array.isArray(rows) ? rows[0] : rows && rows.items ? rows.items[0] : null;
  if (!record) return fail(404, 'not found');
  if (!same(record.state, state) || !same(record.verifier, verifier)) return fail(403, 'Forbidden');
  if (new Date(record.expires_at).getTime() < Date.now()) {
    await base44.asServiceRole.entities.NativeAuthHandoff.delete(record.id);
    return fail(410, 'expired');
  }
  await base44.asServiceRole.entities.NativeAuthHandoff.delete(record.id); // one use only
  return Response.json({ token: record.token });
}

export default async function (req) {
  try {
    const base44 = createClientFromRequest(req);
    const body = await req.json().catch(() => ({}));
    const action = body && body.action;
    if (action === 'create') return await create(base44, body);
    if (action === 'redeem') return await redeem(base44, body);
    return fail(400, 'unknown action');
  } catch (error) {
    return Response.json({ error: error.message }, { status: 500 });
  }
}