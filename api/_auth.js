// Shared login / role helpers for all api/*.js functions (the leading "_" keeps Vercel from exposing it as a route).
// Env vars: UPSTASH_REDIS_REST_URL + UPSTASH_REDIS_REST_TOKEN (or KV_REST_API_URL / KV_REST_API_TOKEN)
//   ADMIN_USERS = "Ravi=pass1;Amit=pass2"   (these are the ADMINS: only they create users, assign roles and delete)
//   or ADMIN_KEY = one shared admin password (login with any admin name)
//   AUTH_SECRET = long random text used to sign login sessions (if missing, DSR_KEY is used, then ADMIN_KEY)
const crypto = require('crypto');
const URL_ = () => process.env.UPSTASH_REDIS_REST_URL || process.env.KV_REST_API_URL;
const TOK = () => process.env.UPSTASH_REDIS_REST_TOKEN || process.env.KV_REST_API_TOKEN;
async function cmd(args) {
  const r = await fetch(URL_(), { method: 'POST', headers: { Authorization: 'Bearer ' + TOK(), 'Content-Type': 'application/json' }, body: JSON.stringify(args) });
  const j = await r.json().catch(() => ({}));
  if (!r.ok || j.error) throw new Error(j.error || 'Upstash HTTP ' + r.status);
  return j.result;
}
// Every menu of the tool. "users" (Users & Roles) is admin-only and is not listed here.
const MENUS = [
  ['master', 'Master'], ['order', 'Order Data'], ['invoice', 'Invoice'], ['fm', 'FM Mile'], ['shipped', 'Order Shipped'],
  ['lastmile', 'Last Mile'], ['report', 'Report Dashboard'], ['view', 'View & Download'], ['scan', 'Manifest Scan'], ['rto', 'RTO / Returns'], ['club', 'China Club']
];
const MENU_KEYS = MENUS.map(m => m[0]);
const DSR_WRITE = ['master', 'order', 'invoice', 'fm', 'shipped', 'lastmile', 'view']; // menus that may save the DSR to the cloud
const DEFAULT_ROLES = {
  'DSR Operator': ['master', 'order', 'invoice', 'fm', 'shipped', 'lastmile', 'report', 'view'],
  'Scanner': ['scan'],
  'RTO Operator': ['rto'],
  'China Club': ['club'],
  'Viewer': ['report', 'view']
};
const eq = (x, y) => { x = String(x); y = String(y); const a = Buffer.from(x), b = Buffer.from(y); return a.length === b.length && crypto.timingSafeEqual(a, b); };
const secret = () => process.env.AUTH_SECRET || process.env.DSR_KEY || process.env.ADMIN_KEY || '';
const b64u = s => Buffer.from(s).toString('base64url');
function sign(p) { const body = b64u(JSON.stringify(p)); return body + '.' + crypto.createHmac('sha256', secret()).update(body).digest('base64url'); }
function verify(t) {
  t = String(t || ''); const i = t.indexOf('.'); if (i < 1 || !secret()) return null;
  const body = t.slice(0, i), sg = t.slice(i + 1), ok = crypto.createHmac('sha256', secret()).update(body).digest('base64url');
  if (!eq(sg, ok)) return null;
  try { const p = JSON.parse(Buffer.from(body, 'base64url').toString()); return p && p.exp > Date.now() ? p : null; } catch (e) { return null; }
}
// Admins from the environment
function envAdmins() {
  const AU = process.env.ADMIN_USERS || '', AK = process.env.ADMIN_KEY, list = [];
  if (AU) for (const p of AU.split(';')) { const i = p.indexOf('='); if (i < 1) continue; const n = p.slice(0, i).trim(), pw = p.slice(i + 1); if (n && pw) list.push({ name: n, pw }); }
  return { list, shared: !AU && AK ? AK : null, configured: !!(list.length || (!AU && AK)) };
}
const hashPw = (pw, salt) => { salt = salt || crypto.randomBytes(16).toString('hex'); return salt + ':' + crypto.scryptSync(String(pw), salt, 32).toString('hex'); };
const checkPw = (pw, stored) => { const i = String(stored || '').indexOf(':'); if (i < 1) return false; return eq(hashPw(pw, stored.slice(0, i)), stored); };
// Users + roles (cached for 30 s per server instance so a big upload does not cost thousands of Redis calls)
let cache = null;
const flat = a => { const o = {}; for (let i = 0; i + 1 < (a || []).length; i += 2) { try { o[a[i]] = JSON.parse(a[i + 1]); } catch (e) {} } return o; };
async function state(force) {
  if (!force && cache && Date.now() - cache.t < 30000) return cache;
  let roles = flat(await cmd(['HGETALL', 'auth:roles']));
  if (!Object.keys(roles).length) { // first use: create the starter roles
    for (const [n, m] of Object.entries(DEFAULT_ROLES)) { roles[n] = { menus: m }; await cmd(['HSET', 'auth:roles', n, JSON.stringify(roles[n])]); }
  }
  cache = { t: Date.now(), users: flat(await cmd(['HGETALL', 'auth:users'])), roles };
  return cache;
}
const dropCache = () => { cache = null; };
const mk = (name, admin, menus) => ({ name, admin, menus: new Set(admin ? MENU_KEYS : menus), can: m => admin || menus.includes(m), canAny: l => admin || l.some(m => menus.includes(m)) });
// Who is calling? Returns a context or null (not logged in / session expired / user disabled).
async function ctx(req) {
  const p = verify(req.headers['x-auth-token']); if (!p) return null;
  if (p.adm) {
    const E = envAdmins(); if (!E.configured) return null;
    if (!E.shared && !E.list.some(a => a.name.toLowerCase() === String(p.u).toLowerCase())) return null;
    return mk(p.u, true, []);
  }
  const s = await state(), u = s.users[String(p.u).toLowerCase()];
  if (!u || u.active === false) return null;
  const r = s.roles[u.role]; if (!r) return null;
  return mk(u.name, false, r.menus || []);
}
const audit = async (who, op, detail) => { try { await cmd(['LPUSH', 'scan:audit', JSON.stringify(Object.assign({ t: Date.now(), u: who, op }, detail || {}))]); await cmd(['LTRIM', 'scan:audit', 0, 499]); } catch (e) {} };
module.exports = { cmd, MENUS, MENU_KEYS, DSR_WRITE, DEFAULT_ROLES, eq, sign, verify, envAdmins, hashPw, checkPw, state, dropCache, ctx, audit, URL_, TOK };
