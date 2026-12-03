// RTO / Returns entries (Vercel serverless, Upstash Redis). Same env vars as the other APIs:
//   UPSTASH_REDIS_REST_URL / UPSTASH_REDIS_REST_TOKEN (or KV_REST_API_URL / KV_REST_API_TOKEN), DSR_KEY, ADMIN_KEY or ADMIN_USERS.
// Anyone with the access key can add / edit entries (a newer version of the same entry wins); deleting an entry is admin-only.
const crypto = require('crypto');
const URL_ = () => process.env.UPSTASH_REDIS_REST_URL || process.env.KV_REST_API_URL;
const TOK = () => process.env.UPSTASH_REDIS_REST_TOKEN || process.env.KV_REST_API_TOKEN;
async function cmd(args) {
  const r = await fetch(URL_(), { method: 'POST', headers: { Authorization: 'Bearer ' + TOK(), 'Content-Type': 'application/json' }, body: JSON.stringify(args) });
  const j = await r.json().catch(() => ({}));
  if (!r.ok || j.error) throw new Error(j.error || 'Upstash HTTP ' + r.status);
  return j.result;
}
const eq = (x, y) => x.length === y.length && crypto.timingSafeEqual(Buffer.from(x), Buffer.from(y));
module.exports = async (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  try {
    if (!URL_() || !TOK()) return res.status(500).json({ error: 'Upstash environment variables are missing in Vercel' });
    const K = process.env.DSR_KEY;
    if (!K) return res.status(500).json({ error: 'DSR_KEY environment variable is missing in Vercel' });
    const k = String(req.headers['x-dsr-key'] || '');
    if (!eq(k, K)) return res.status(401).json({ error: 'Wrong access key' });
    const b = typeof req.body === 'string' ? JSON.parse(req.body || '{}') : (req.body || {});
    // admin identity (same rules as api/scan.js)
    const AK = process.env.ADMIN_KEY, AU = process.env.ADMIN_USERS || '', ak = String(req.headers['x-admin-key'] || '');
    let au = String(req.headers['x-admin-user'] || ''); try { au = decodeURIComponent(au); } catch (e) {} au = au.trim().slice(0, 40);
    let adminName = null;
    if (AU) { for (const p of AU.split(';')) { const i = p.indexOf('='); if (i < 1) continue; const n = p.slice(0, i).trim(), pw = p.slice(i + 1); if (n && pw && n.toLowerCase() === au.toLowerCase() && eq(ak, pw)) { adminName = n; break; } } }
    else if (AK && eq(ak, AK)) adminName = au || 'Admin';
    const isAdmin = !!adminName;
    const audit = async (op, detail) => { try { await cmd(['LPUSH', 'scan:audit', JSON.stringify(Object.assign({ t: Date.now(), u: adminName, op }, detail || {}))]); await cmd(['LTRIM', 'scan:audit', 0, 499]); } catch (e) {} };
    const okId = /^[A-Za-z0-9_-]{6,48}$/.test(String(b.id || ''));
    if (b.op === 'idx') return res.json({ ids: (await cmd(['LRANGE', 'rto:idx', 0, -1])) || [] });
    if (b.op === 'get') {
      if (!okId) return res.status(400).json({ error: 'Bad id' });
      const d = await cmd(['GET', 'rto:c:' + b.id]); if (d == null) return res.status(404).json({ error: 'Chunk missing' }); return res.json({ data: d });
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
