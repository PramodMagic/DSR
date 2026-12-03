// Login + user / role management. Only an admin can create users, set roles, reset passwords, disable or delete users.
// Admins are defined in Vercel (ADMIN_USERS or ADMIN_KEY); everybody else is created by an admin inside the tool (👥 Users & Roles).
const A = require('./_auth');
const NAME = /^[A-Za-z0-9][A-Za-z0-9 ._-]{1,29}$/;
const TTL = 12 * 3600e3;
module.exports = async (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  try {
    if (!A.URL_() || !A.TOK()) return res.status(500).json({ error: 'Upstash environment variables are missing in Vercel' });
    const E = A.envAdmins();
    if (!E.configured) return res.status(500).json({ error: 'ADMIN_USERS (or ADMIN_KEY) environment variable is missing in Vercel. Add it, then redeploy.' });
    if (!(process.env.AUTH_SECRET || process.env.DSR_KEY || process.env.ADMIN_KEY)) return res.status(500).json({ error: 'AUTH_SECRET environment variable is missing in Vercel' });
    const b = typeof req.body === 'string' ? JSON.parse(req.body || '{}') : (req.body || {});
    const out = c => ({ name: c.name, admin: c.admin, menus: [...c.menus] });

    if (b.op === 'login') {
      const u = String(b.u || '').trim().slice(0, 40), p = String(b.p || '');
      if (!u || !p) return res.status(400).json({ error: 'Enter the user name and the password' });
      const fk = 'auth:fail:' + u.toLowerCase(), n = Number(await A.cmd(['GET', fk]) || 0);
      if (n >= 8) return res.status(429).json({ error: 'Too many wrong attempts. Try again after 15 minutes.' });
      const bad = async () => { await A.cmd(['INCR', fk]); await A.cmd(['EXPIRE', fk, 900]); return res.status(401).json({ error: 'Wrong user name or password' }); };
      let c = null, tok;
      const ea = E.list.find(a => a.name.toLowerCase() === u.toLowerCase());
      if (ea) { if (!A.eq(p, ea.pw)) return bad(); c = { name: ea.name, admin: true, menus: new Set(A.MENU_KEYS) }; tok = A.sign({ u: ea.name, adm: 1, exp: Date.now() + TTL }); }
      else if (E.shared) { if (!A.eq(p, E.shared)) return bad(); c = { name: u, admin: true, menus: new Set(A.MENU_KEYS) }; tok = A.sign({ u, adm: 1, exp: Date.now() + TTL }); }
      else {
        const s = await A.state(true), r = s.users[u.toLowerCase()];
        if (!r || !A.checkPw(p, r.pw)) return bad();
        if (r.active === false) return res.status(403).json({ error: 'This user is disabled. Ask the admin.' });
        const role = s.roles[r.role]; if (!role) return res.status(403).json({ error: 'Your role was removed. Ask the admin.' });
        c = { name: r.name, admin: false, menus: new Set(role.menus || []) }; tok = A.sign({ u: r.name, exp: Date.now() + TTL });
      }
      await A.cmd(['DEL', fk]);
      return res.json({ token: tok, user: out(c), role: c.admin ? 'Admin' : (await A.state()).users[c.name.toLowerCase()].role });
    }

    const c = await A.ctx(req);
    if (!c) return res.status(401).json({ error: 'Please log in again' });
    if (b.op === 'me') { const s = await A.state(); return res.json({ user: out(c), role: c.admin ? 'Admin' : (s.users[c.name.toLowerCase()] || {}).role, menus: A.MENUS }); }
    if (b.op === 'change-password') {
      if (c.admin) return res.status(400).json({ error: 'Admin passwords are changed in Vercel (ADMIN_USERS / ADMIN_KEY)' });
      const np = String(b.np || ''); if (np.length < 6) return res.status(400).json({ error: 'New password must be at least 6 characters' });
      const s = await A.state(true), r = s.users[c.name.toLowerCase()];
      if (!r || !A.checkPw(String(b.op0 || ''), r.pw)) return res.status(403).json({ error: 'Old password is wrong' });
      r.pw = A.hashPw(np); await A.cmd(['HSET', 'auth:users', c.name.toLowerCase(), JSON.stringify(r)]); A.dropCache(); return res.json({ ok: true });
    }

    // ---- admin only below ----
    if (!c.admin) return res.status(403).json({ error: 'Only the admin can do this' });
    const s = await A.state(true);
    if (b.op === 'list') return res.json({ menus: A.MENUS, roles: Object.entries(s.roles).map(([name, r]) => ({ name, menus: r.menus || [], users: Object.values(s.users).filter(u => u.role === name).length })), users: Object.values(s.users).map(u => ({ name: u.name, role: u.role, active: u.active !== false, created: u.created, by: u.by })).sort((a, z) => a.name.localeCompare(z.name)) });
    if (b.op === 'role-save') {
      const n = String(b.name || '').trim(); if (!NAME.test(n)) return res.status(400).json({ error: 'Role name: 2-30 letters / numbers' });
      const m = (Array.isArray(b.menus) ? b.menus : []).filter(x => A.MENU_KEYS.includes(x)); if (!m.length) return res.status(400).json({ error: 'Select at least one menu' });
      const isNew = !s.roles[n]; await A.cmd(['HSET', 'auth:roles', n, JSON.stringify({ menus: m })]); A.dropCache(); await A.audit(c.name, isNew ? 'created role' : 'changed role', { role: n, menus: m }); return res.json({ ok: true });
    }
    if (b.op === 'role-delete') {
      const n = String(b.name || ''); if (!s.roles[n]) return res.status(404).json({ error: 'No such role' });
      const used = Object.values(s.users).filter(u => u.role === n).length; if (used) return res.status(400).json({ error: used + ' user(s) still have this role. Move them to another role first.' });
      await A.cmd(['HDEL', 'auth:roles', n]); A.dropCache(); await A.audit(c.name, 'deleted role', { role: n }); return res.json({ ok: true });
    }
    if (b.op === 'user-create') {
      const n = String(b.name || '').trim(), pw = String(b.password || ''), role = String(b.role || '');
      if (!NAME.test(n)) return res.status(400).json({ error: 'User name: 2-30 letters / numbers (no special characters)' });
      if (pw.length < 6) return res.status(400).json({ error: 'Password must be at least 6 characters' });
      if (!s.roles[role]) return res.status(400).json({ error: 'Select a role' });
      if (s.users[n.toLowerCase()] || E.list.some(a => a.name.toLowerCase() === n.toLowerCase())) return res.status(400).json({ error: 'This user name already exists' });
      await A.cmd(['HSET', 'auth:users', n.toLowerCase(), JSON.stringify({ name: n, role, active: true, pw: A.hashPw(pw), created: Date.now(), by: c.name })]); A.dropCache();
      await A.audit(c.name, 'created user', { user: n, role }); return res.json({ ok: true });
    }
    if (b.op === 'user-update') {
      const k = String(b.name || '').toLowerCase(), u = s.users[k]; if (!u) return res.status(404).json({ error: 'No such user' });
      const ch = {};
      if (b.role != null) { if (!s.roles[b.role]) return res.status(400).json({ error: 'No such role' }); u.role = b.role; ch.role = b.role; }
      if (b.active != null) { u.active = !!b.active; ch.active = u.active; }
      if (b.password) { if (String(b.password).length < 6) return res.status(400).json({ error: 'Password must be at least 6 characters' }); u.pw = A.hashPw(String(b.password)); ch.password = 'reset'; }
      await A.cmd(['HSET', 'auth:users', k, JSON.stringify(u)]); A.dropCache(); await A.audit(c.name, 'changed user', Object.assign({ user: u.name }, ch)); return res.json({ ok: true });
    }
    if (b.op === 'user-delete') {
      const k = String(b.name || '').toLowerCase(), u = s.users[k]; if (!u) return res.status(404).json({ error: 'No such user' });
      await A.cmd(['HDEL', 'auth:users', k]); A.dropCache(); await A.audit(c.name, 'deleted user', { user: u.name }); return res.json({ ok: true });
    }
    return res.status(400).json({ error: 'Unknown op' });
  } catch (e) { return res.status(500).json({ error: String(e.message || e) }); }
};
