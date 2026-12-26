'use strict';
const crypto = require('crypto');
const { SignJWT, jwtVerify } = require('jose');
const db = require('./db');

const COOKIE = 'webdev_app_session';
const NONCE_COOKIE = 'adegan_oauth_nonce';
const SESSION_DAYS = 30;

function secret() {
  const s = process.env.MANUS_JWT_SECRET;
  if (!s) throw new Error('MANUS_JWT_SECRET belum tersedia');
  return new TextEncoder().encode(s);
}
function cookieOpts(req, maxAgeSec) {
  const host = String(req.headers['x-forwarded-host'] || req.headers.host || '').split(':')[0];
  const plainLocal = /^(localhost|127\.0\.0\.1)$/.test(host);
  return {
    httpOnly: true, path: '/', maxAge: maxAgeSec,
    secure: !plainLocal,
    sameSite: plainLocal ? 'lax' : 'none',
  };
}
function clearCookie(res, req, name) {
  const o = cookieOpts(req, 0); delete o.maxAge; res.clearCookie(name, o);
}
function safeReturnPath(p) {
  const s = String(p || '/admin');
  return /^\/(?!\/)[\w\-/?=&%.]*$/.test(s) ? s : '/admin';
}

async function verifySessionToken(token) {
  const { payload } = await jwtVerify(token, secret(), { algorithms: ['HS256'] });
  if (payload.appId !== process.env.MANUS_PROJECT_ID) throw new Error('app mismatch');
  if (!payload.openId) throw new Error('no openId');
  return { openId: String(payload.openId), name: payload.name ? String(payload.name) : null };
}

async function userFromInfo(info) {
  if (!info || !info.openId) throw new Error('identitas tidak valid');
  const email = info.email ? String(info.email) : null;
  let user = await db.getUserByOpenId(info.openId);
  user = await db.upsertUser({ openId: info.openId, name: info.name, email });
  const shouldBeAdmin = db.adminEmail() && email && email.toLowerCase() === db.adminEmail();
  const wantRole = shouldBeAdmin ? 'admin' : 'user';
  if (user.role !== wantRole) { await db.setRole(info.openId, wantRole); user.role = wantRole; }
  return user;
}

// Gateway (Preview/non-public publish) bisa menyuntikkan session; sinkronkan pengguna baru.
async function syncWithGateway(token) {
  const res = await fetch(`${process.env.MANUS_OAUTH_API_URL}/webdev.v1.WebDevAuthPublicService/GetUserInfoWithJwt`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, redirect: 'error',
    body: JSON.stringify({ jwtToken: token, projectId: process.env.MANUS_PROJECT_ID }),
    signal: AbortSignal.timeout(15000),
  });
  if (!res.ok) throw new Error('gateway sync gagal');
  return userFromInfo(await res.json());
}

async function currentUser(req) {
  const token = req.cookies ? req.cookies[COOKIE] : null;
  if (!token) return null;
  let payload;
  try { payload = await verifySessionToken(token); } catch { return null; }
  let user = await db.getUserByOpenId(payload.openId);
  if (!user) {
    try { user = await syncWithGateway(token); } catch { return null; }
  }
  return user;
}
function requireAdmin() {
  return async (req, res, next) => {
    try {
      const user = await currentUser(req);
      if (!user || !db.isAdmin(user)) return res.status(403).json({ error: 'Akses khusus pemilik. Masuk dengan akun pemilik.' });
      req.user = user; next();
    } catch { res.status(500).json({ error: 'Gagal memeriksa sesi' }); }
  };
}

function startLogin(req, res) {
  if (!process.env.MANUS_OAUTH_PORTAL_URL || !process.env.MANUS_PROJECT_ID) return res.status(503).json({ error: 'Login belum tersedia' });
  const origin = String(req.query.origin || '');
  if (!/^https?:\/\/[^/\s]+$/.test(origin)) return res.status(400).json({ error: 'Origin tidak valid' });
  const nonce = crypto.randomBytes(24).toString('hex');
  const returnTo = safeReturnPath(req.query.returnTo);
  res.cookie(NONCE_COOKIE, JSON.stringify({ nonce, returnTo }), cookieOpts(req, 600));
  const state = Buffer.from(JSON.stringify({ redirectUri: origin + '/api/oauth/callback', nonce, returnTo })).toString('base64url');
  const url = new URL(process.env.MANUS_OAUTH_PORTAL_URL.replace(/\/$/, '') + '/app-auth');
  url.searchParams.set('appId', process.env.MANUS_PROJECT_ID);
  url.searchParams.set('redirectUri', origin + '/api/oauth/callback');
  url.searchParams.set('state', state);
  url.searchParams.set('responseType', 'code');
  res.redirect(url.toString());
}

async function oauthCallback(req, res) {
  const code = String(req.query.code || '');
  let state;
  try { state = JSON.parse(Buffer.from(String(req.query.state || ''), 'base64url').toString('utf8')); } catch { return res.status(400).send('State tidak valid'); }
  let stored = null;
  try { stored = JSON.parse(req.cookies[NONCE_COOKIE] || 'null'); } catch { /* abaikan */ }
  clearCookie(res, req, NONCE_COOKIE);
  if (!stored || !state || !state.nonce || stored.nonce !== state.nonce) return res.status(400).send('Sesi login tidak cocok. Silakan ulangi login.');
  try {
    const tok = await fetch(`${process.env.MANUS_OAUTH_API_URL}/webdev.v1.WebDevAuthPublicService/ExchangeToken`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, redirect: 'error',
      body: JSON.stringify({ clientId: process.env.MANUS_PROJECT_ID, grantType: 'authorization_code', code, redirectUri: state.redirectUri }),
      signal: AbortSignal.timeout(15000),
    });
    if (!tok.ok) throw new Error('exchange gagal');
    const t = await tok.json();
    if (!t.accessToken) throw new Error('token kosong');
    const infoRes = await fetch(`${process.env.MANUS_OAUTH_API_URL}/webdev.v1.WebDevAuthPublicService/GetUserInfo`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, redirect: 'error',
      body: JSON.stringify({ accessToken: t.accessToken }), signal: AbortSignal.timeout(15000),
    });
    if (!infoRes.ok) throw new Error('identitas gagal');
    const info = await infoRes.json();
    const user = await userFromInfo(info);
    const jwt = await new SignJWT({ openId: user.openId, name: user.name || '', appId: process.env.MANUS_PROJECT_ID })
      .setProtectedHeader({ alg: 'HS256' }).setIssuedAt().setExpirationTime(`${SESSION_DAYS}d`).sign(secret());
    res.cookie(COOKIE, jwt, cookieOpts(req, SESSION_DAYS * 86400));
    res.redirect(safeReturnPath(state.returnTo || stored.returnTo));
  } catch (e) {
    console.warn('[auth] oauth gagal', e.message);
    res.redirect('/admin?login_error=1');
  }
}

function logout(req, res) { clearCookie(res, req, COOKIE); res.json({ ok: true }); }

module.exports = { currentUser, requireAdmin, startLogin, oauthCallback, logout, safeReturnPath, verifySessionToken };
