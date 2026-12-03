// RTO / Returns entries (Vercel serverless, Upstash Redis). Needs login + the "RTO / Returns" menu in the user's role.
// Users with the menu can add / edit entries (a newer version of the same entry wins); deleting an entry is admin-only.
const A = require('./_auth');
const { cmd, URL_, TOK } = A;
module.exports = async (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  try {
    if (!URL_() || !TOK()) return res.status(500).json({ error: 'Upstash environment variables are missing in Vercel' });
    const c = await A.ctx(req);
    if (!c) return res.status(401).json({ error: 'Please log in again' });
    if (!c.can('rto')) return res.status(403).json({ error: 'Your role has no access to RTO / Returns' });
    const b = typeof req.body === 'string' ? JSON.parse(req.body || '{}') : (req.body || {});
    const isAdmin = c.admin, adminName = isAdmin ? c.name : null;
    const audit = (op, detail) => A.audit(adminName, op, detail);
    const okId = /^[A-Za-z0-9_-]{6,48}$/.test(String(b.id || ''));
    if (b.op === 'idx') return res.json({ ids: (await cmd(['LRANGE', 'rto:idx', 0, -1])) || [] });
    if (b.op === 'get') {
      if (!okId) return res.status(400).json({ error: 'Bad id' });
      const d = await cmd(['GET', 'rto:c:' + b.id]); if (d == null) return res.status(404).json({ error: 'Chunk missing' }); return res.json({ data: d });
    }
    if (b.op === 'get-many') {
      const ids = (Array.isArray(b.ids) ? b.ids : []).map(String).slice(0, 30); if (!ids.length || ids.some(x => !/^[A-Za-z0-9_-]{6,48}$/.test(x))) return res.status(400).json({ error: 'Bad id' });
      const m = await cmd(['MGET', ...ids.map(x => 'rto:c:' + x)]); return res.json({ items: ids.map((x, i) => ({ id: x, data: m[i] })) });
    }
    if (b.op === 'add') {
      if (!okId || typeof b.data !== 'string' || b.data.length > 900000) return res.status(400).json({ error: 'Bad chunk' });
      let arr; try { arr = JSON.parse(b.data); } catch (e) { return res.status(400).json({ error: 'Bad chunk' }); }
      if (!Array.isArray(arr)) return res.status(400).json({ error: 'Bad chunk' });
      const dl = arr.filter(x => x && x.del);
      if (dl.length && !isAdmin) return res.status(403).json({ error: 'Only the admin can delete RTO entries' });
      await cmd(['SET', 'rto:c:' + b.id, b.data]); await cmd(['RPUSH', 'rto:idx', b.id]);
      if (dl.length) await audit('deleted RTO entries', { n: dl.length });
      return res.json({ ok: true });
    }
    return res.status(400).json({ error: 'Unknown op' });
  } catch (e) { return res.status(500).json({ error: String(e.message || e) }); }
};
