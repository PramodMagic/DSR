// Manifest Scan sync (Vercel Hobby + Upstash). Needs login + the "Manifest Scan" menu in the user's role.
// Non-admin may remove single scans (pure 'del' chunks, max 20); date deletes (clr / clear-date / clear) are admin-only.
// Stores small chunks of scan records so a scan done on a mobile can be downloaded later from a computer (and the other way round).
const A = require('./_auth');
const { cmd, URL_, TOK } = A;
module.exports = async (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  try {
    if (!URL_() || !TOK()) return res.status(500).json({ error: 'Upstash environment variables are missing in Vercel' });
    const c = await A.ctx(req);
    if (!c) return res.status(401).json({ error: 'Please log in again' });
    if (!c.can('scan')) return res.status(403).json({ error: 'Your role has no access to Manifest Scan' });
    const b = typeof req.body === 'string' ? JSON.parse(req.body || '{}') : (req.body || {});
    const isAdmin = c.admin, adminName = isAdmin ? c.name : null, configured = true;
    const noAdmin = () => res.status(403).json({ error: 'Only the admin can delete' });
    const audit = (op, detail) => A.audit(adminName, op, detail);
    if (b.op === 'admin-check') return isAdmin ? res.json({ ok: true, name: adminName }) : noAdmin();
    if (b.op === 'audit-list') { if (!isAdmin) return noAdmin(); const l = (await cmd(['LRANGE', 'scan:audit', 0, 199])) || []; return res.json({ list: l.map(x => { try { return JSON.parse(x); } catch (e) { return null; } }).filter(Boolean) }); }
    const id = String(b.id || ''), okId = /^[A-Za-z0-9_-]{6,48}$/.test(id);
    if (b.op === 'meta-get') { const m = await cmd(['GET', 'scan:meta']); return res.json({ meta: m ? JSON.parse(m) : null }); }
    if (b.op === 'meta-set') {
      if (typeof b.data !== 'string' || b.data.length > 20000) return res.status(400).json({ error: 'Bad meta' });
      await cmd(['SET', 'scan:meta', b.data]); return res.json({ ok: true });
    }
    if (b.op === 'addr-get') { const m = await cmd(['GET', 'scan:addr']); return res.json({ list: m ? JSON.parse(m) : null }); }
    if (b.op === 'addr-set') {
      if (typeof b.data !== 'string' || b.data.length > 50000) return res.status(400).json({ error: 'Bad list' });
      let data = b.data;
      if (!isAdmin) { // non-admin can add addresses but never remove one
        try { const old = JSON.parse((await cmd(['GET', 'scan:addr'])) || '[]'), nw = JSON.parse(b.data); data = JSON.stringify(old.concat(nw.filter(x => !old.includes(x)))); } catch (e) { return res.status(400).json({ error: 'Bad list' }); }
      }
      if (isAdmin) { try { const old = JSON.parse((await cmd(['GET', 'scan:addr'])) || '[]'), nw = JSON.parse(b.data), rem = old.filter(x => !nw.includes(x)); if (rem.length) await audit('delete address', { n: rem.length, a: rem.map(x => String(x).slice(0, 60)) }); } catch (e) {} }
      await cmd(['SET', 'scan:addr', data]); return res.json({ ok: true });
    }
    if (b.op === 'add') {
      if (!okId || typeof b.data !== 'string' || b.data.length > 900000) return res.status(400).json({ error: 'Bad chunk' });
      if (!isAdmin) { let arr; try { arr = JSON.parse(b.data); } catch (e) { return res.status(400).json({ error: 'Bad chunk' }); } if (!Array.isArray(arr)) return res.status(400).json({ error: 'Bad chunk' }); if (arr.some(x => x && x.clr)) return noAdmin(); const dl = arr.filter(x => x && x.del); if (dl.length && (dl.length !== arr.length || dl.length > 20)) return noAdmin(); }
      await cmd(['SET', 'scan:c:' + id, b.data]); await cmd(['RPUSH', 'scan:idx', id]);
      if (isAdmin) { try { const arr = JSON.parse(b.data), dl = arr.filter(x => x && x.del).length; if (dl) await audit('removed scans', { n: dl }); } catch (e) {} }
      return res.json({ ok: true });
    }
    if (b.op === 'idx') { const l = await cmd(['LRANGE', 'scan:idx', 0, -1]); return res.json({ ids: l || [] }); }
    if (b.op === 'get') {
      if (!okId) return res.status(400).json({ error: 'Bad chunk' });
      const d = await cmd(['GET', 'scan:c:' + id]); if (d == null) return res.status(404).json({ error: 'Chunk missing' }); return res.json({ data: d });
    }
    if (b.op === 'get-many') { // fast sync: several chunks in ONE request (one Redis MGET)
      const ids = (Array.isArray(b.ids) ? b.ids : []).map(String).slice(0, 30); if (!ids.length || ids.some(x => !/^[A-Za-z0-9_-]{1,80}$/.test(x))) return res.status(400).json({ error: 'Bad chunk' });
      const r = await cmd(['MGET', ...ids.map(x => 'scan:c:' + x)]); return res.json({ items: ids.map((x, i) => ({ id: x, data: r[i] })) });
    }
    if ((b.op === 'clear-date' || b.op === 'clear') && !isAdmin) return noAdmin();
    if (b.op === 'clear-date') { // delete the chunks of one date (ids are prefixed YYYY-MM-DD_)
      const d = String(b.d || ''); if (!/^\d{4}-\d{2}-\d{2}$/.test(d)) return res.status(400).json({ error: 'Bad date' });
      const l = ((await cmd(['LRANGE', 'scan:idx', 0, -1])) || []).filter(x => String(x).startsWith(d + '_'));
      if (l.length) { await cmd(['DEL', ...l.map(x => 'scan:c:' + x)]); for (const x of l) await cmd(['LREM', 'scan:idx', 0, x]); }
      await audit('deleted date', { d, chunks: l.length });
      return res.json({ ok: true, removed: l.length });
    }
    if (b.op === 'clear') {
      const l = (await cmd(['LRANGE', 'scan:idx', 0, -1])) || [];
      const ks = l.map(x => 'scan:c:' + x).concat(['scan:idx', 'scan:meta']);
      await cmd(['DEL', ...ks]); await audit('cleared everything'); return res.json({ ok: true });
    }
    return res.status(400).json({ error: 'Unknown op' });
  } catch (e) { return res.status(500).json({ error: String(e.message || e) }); }
};
