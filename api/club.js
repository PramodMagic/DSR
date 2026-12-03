// China Club reports (history). Needs login + the "China Club" menu. A user sees only his own reports; the admin sees all and is the only one who can delete.
const A = require('./_auth');
module.exports = async (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  try {
    if (!A.URL_() || !A.TOK()) return res.status(500).json({ error: 'Upstash environment variables are missing in Vercel' });
    const c = await A.ctx(req);
    if (!c) return res.status(401).json({ error: 'Please log in again' });
    if (!c.can('club')) return res.status(403).json({ error: 'Your role has no access to China Club' });
    const b = typeof req.body === 'string' ? JSON.parse(req.body || '{}') : (req.body || {});
    const okId = /^[A-Za-z0-9_-]{6,40}$/;
    const metas = async () => { const o = {}; const a = await A.cmd(['HGETALL', 'club:idx']) || []; for (let i = 0; i + 1 < a.length; i += 2) { try { o[a[i]] = JSON.parse(a[i + 1]) } catch (e) {} } return o };
    const mine = m => c.admin || String(m.by).toLowerCase() === c.name.toLowerCase();
    if (b.op === 'list') return res.json({ items: Object.values(await metas()).filter(mine).sort((x, y) => y.t - x.t) });
    if (b.op === 'save') {
      if (!okId.test(String(b.id || ''))) return res.status(400).json({ error: 'Bad id' });
      const d = String(b.data || ''); if (!d || d.length > 900000) return res.status(413).json({ error: 'Report is too big to save (' + Math.round(d.length / 1024) + ' KB). Add fewer files at a time.' });
      const m = b.meta || {}, meta = { id: b.id, t: Date.now(), by: c.name, rd: (m.rd || []).slice(0, 60), inv: (m.inv || []).slice(0, 60), files: (m.files || []).slice(0, 60), n: +m.n || 0, q: +m.q || 0, usd: +m.usd || 0, rmb: +m.rmb || 0 };
      await A.cmd(['SET', 'club:d:' + b.id, d]); await A.cmd(['HSET', 'club:idx', b.id, JSON.stringify(meta)]);
      return res.json({ ok: true, meta });
    }
    if (b.op === 'get') {
      if (!okId.test(String(b.id || ''))) return res.status(400).json({ error: 'Bad id' });
      const m = (await metas())[b.id]; if (!m || !mine(m)) return res.status(404).json({ error: 'Report not found' });
      return res.json({ data: await A.cmd(['GET', 'club:d:' + b.id]), meta: m });
    }
    if (b.op === 'delete') {
      if (!c.admin) return res.status(403).json({ error: 'Only the admin can delete' });
      if (!okId.test(String(b.id || ''))) return res.status(400).json({ error: 'Bad id' });
      await A.cmd(['DEL', 'club:d:' + b.id]); await A.cmd(['HDEL', 'club:idx', b.id]); await A.audit(c.name, 'deleted club report', { id: b.id });
      return res.json({ ok: true });
    }
    return res.status(400).json({ error: 'Unknown op' });
  } catch (e) { return res.status(500).json({ error: String(e.message || e) }); }
};
