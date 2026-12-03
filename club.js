/* China Club: invoice (.xls / .xlsx) -> Club format. Self-contained; touches no other menu.
   Part 1 = file readers + club builder (also tested in Node). Part 2 = the menu (browser only). */
(function (root) {
  'use strict';
  const HEAD = ['Date', 'invoice number', 'CFF ORDER NO.', 'ISTORE ORDER NO.', 'SHOPPERR ORDER NO.', 'SKU', 'DESCRIPTION', 'QTY', 'UNIT PRICE', 'TOTAL PRICE', 'TOTAL PRICE(RMB)', 'Received Date'];
  const MON = { jan: 1, feb: 2, mar: 3, apr: 4, may: 5, jun: 6, jul: 7, aug: 8, sep: 9, oct: 10, nov: 11, dec: 12 };
  const serial = (y, m, d) => Math.round(Date.UTC(y, m - 1, d) / 86400000) + 25569;
  const fromSerial = n => { const d = new Date(Math.round((n - 25569) * 86400000)); return { y: d.getUTCFullYear(), m: d.getUTCMonth() + 1, d: d.getUTCDate() }; };
  const p2 = n => String(n).padStart(2, '0');
  const showDate = n => { if (!n) return ''; const o = fromSerial(n); return p2(o.d) + '-' + Object.keys(MON)[o.m - 1].replace(/^./, c => c.toUpperCase()) + '-' + o.y };
  const isoDate = n => { if (!n) return ''; const o = fromSerial(n); return o.y + '-' + p2(o.m) + '-' + p2(o.d) };
  const fromIso = s => { const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s || ''); return m ? serial(+m[1], +m[2], +m[3]) : 0 };
  const validYmd = (y, m, d) => y >= 2000 && y < 2100 && m >= 1 && m <= 12 && d >= 1 && d <= 31;

  /* ---------------- .xls (BIFF8 inside an OLE container) ---------------- */
  function cat(parts) { let n = 0; parts.forEach(p => n += p.length); const o = new Uint8Array(n); let k = 0; parts.forEach(p => { o.set(p, k); k += p.length }); return o }
  function cfb(u8) {
    const dv = new DataView(u8.buffer, u8.byteOffset, u8.byteLength);
    if (!(u8[0] === 0xD0 && u8[1] === 0xCF && u8[2] === 0x11 && u8[3] === 0xE0)) throw new Error('Not an Excel .xls file');
    const ss = 1 << dv.getUint16(0x1E, true), mss = 1 << dv.getUint16(0x20, true), nfat = dv.getUint32(0x2C, true), dir0 = dv.getUint32(0x30, true), cutoff = dv.getUint32(0x38, true), mf0 = dv.getUint32(0x3C, true), dif0 = dv.getUint32(0x44, true), ndif = dv.getUint32(0x48, true);
    const sec = i => u8.subarray((i + 1) * ss, (i + 1) * ss + ss), END = 0xFFFFFFFA;
    const difat = []; for (let i = 0; i < 109; i++) difat.push(dv.getUint32(0x4C + i * 4, true));
    let d = dif0; for (let k = 0; k < ndif && d < END; k++) { const s = sec(d), sv = new DataView(s.buffer, s.byteOffset, s.byteLength); for (let j = 0; j < ss / 4 - 1; j++) difat.push(sv.getUint32(j * 4, true)); d = sv.getUint32(ss - 4, true) }
    const fat = []; difat.slice(0, nfat).forEach(f => { if (f >= END) return; const s = sec(f), sv = new DataView(s.buffer, s.byteOffset, s.byteLength); for (let j = 0; j < ss / 4; j++) fat.push(sv.getUint32(j * 4, true)) });
    const chain = (st, tab) => { const o = []; let c = st, g = 0; while (c < END && g++ < 1e6) { o.push(c); c = tab[c] } return o };
    const readChain = st => cat(chain(st, fat).map(sec));
    const dirs = readChain(dir0), ents = [];
    for (let o = 0; o + 128 <= dirs.length; o += 128) {
      const e = new DataView(dirs.buffer, dirs.byteOffset + o, 128), nl = Math.max(0, e.getUint16(0x40, true) - 2);
      let nm = ''; for (let i = 0; i < nl; i += 2) nm += String.fromCharCode(e.getUint16(i, true));
      ents.push({ name: nm, type: dirs[o + 0x42], start: e.getUint32(0x74, true), size: e.getUint32(0x78, true) });
    }
    const root = ents[0], mini = readChain(root.start).subarray(0, root.size);
    const mfb = readChain(mf0), mv = new DataView(mfb.buffer, mfb.byteOffset, mfb.byteLength), mfat = []; for (let i = 0; i + 4 <= mfb.length; i += 4) mfat.push(mv.getUint32(i, true));
    const stream = e => e.size < cutoff ? cat(chain(e.start, mfat).map(i => mini.subarray(i * mss, i * mss + mss))).subarray(0, e.size) : readChain(e.start).subarray(0, e.size);
    const w = ents.find(e => e.type === 2 && /^(Workbook|Book)$/i.test(e.name));
    if (!w) throw new Error('No Excel workbook found inside the file');
    return stream(w);
  }
  function readXls(buf) {
    const u8 = cfb(new Uint8Array(buf)), dv = new DataView(u8.buffer, u8.byteOffset, u8.byteLength), recs = [];
    for (let p = 0; p + 4 <= u8.length;) { const id = dv.getUint16(p, true), len = dv.getUint16(p + 2, true); recs.push([id, p + 4, len]); p += 4 + len }
    const dec = (o, n, wide) => { let s = ''; for (let i = 0; i < n; i++) s += wide ? String.fromCharCode(dv.getUint16(o + i * 2, true)) : String.fromCharCode(u8[o + i]); return s };
    const sheets = []; let sst = [];
    for (let i = 0; i < recs.length; i++) {
      const [id, o, len] = recs[i];
      if (id === 0x85) { const pos = dv.getUint32(o, true), cch = u8[o + 6], fl = u8[o + 7]; sheets.push({ pos, name: dec(o + 8, cch, fl & 1), rows: [] }) }
      else if (id === 0xFC) { // shared strings, may continue in CONTINUE records
        const ch = [u8.subarray(o, o + len)]; let j = i + 1; while (j < recs.length && recs[j][0] === 0x3C) { ch.push(u8.subarray(recs[j][1], recs[j][1] + recs[j][2])); j++ }
        let ci = 0, cur = ch[0], pos = 8; const uniq = new DataView(cur.buffer, cur.byteOffset, cur.byteLength).getUint32(4, true);
        const nx = () => { ci++; cur = ch[ci]; pos = 0 }, b = () => { if (pos >= cur.length) nx(); return cur[pos++] }, w16 = () => b() | (b() << 8);
        const skip = n => { while (n > 0) { if (pos >= cur.length) nx(); const t = Math.min(n, cur.length - pos); pos += t; n -= t } };
        for (let k = 0; k < uniq && ci < ch.length; k++) {
          const cch = w16(), fl = b(); let runs = 0, ext = 0; if (fl & 8) runs = w16(); if (fl & 4) ext = b() | (b() << 8) | (b() << 16) | (b() * 16777216);
          let wide = fl & 1, n = cch, s = '';
          while (n > 0) { if (pos >= cur.length) { nx(); wide = cur[pos++] & 1 } const av = cur.length - pos, by = wide ? 2 : 1, t = Math.min(n, Math.max(1, Math.floor(av / by)));
            for (let q = 0; q < t; q++) s += wide ? String.fromCharCode(cur[pos + q * 2] | (cur[pos + q * 2 + 1] << 8)) : String.fromCharCode(cur[pos + q]); pos += t * by; n -= t }
          skip(runs * 4); skip(ext); sst.push(s);
        }
        i = j - 1;
      }
    }
    const rk = v => { let x; if (v & 2) x = v >> 2; else { const b = new DataView(new ArrayBuffer(8)); b.setUint32(4, (v & 0xFFFFFFFC) >>> 0, true); x = b.getFloat64(0, true) } return (v & 1) ? x / 100 : x };
    let cur = null, pendStr = null;
    const put = (r, c, v) => { if (!cur) return; (cur.rows[r] || (cur.rows[r] = []))[c] = v };
    for (const [id, o, len] of recs) {
      if (id === 0x809) { const t = dv.getUint16(o + 2, true); cur = t === 0x10 ? (sheets.find(s => s.pos === o - 4) || null) : null; continue }
      if (!cur || ![0xFD, 0x203, 0x27E, 0xBD, 0x204, 0x6, 0x207].includes(id)) continue;
      const r = len >= 4 ? dv.getUint16(o, true) : 0, c = len >= 4 ? dv.getUint16(o + 2, true) : 0;
      if (id === 0xFD) put(r, c, sst[dv.getUint32(o + 6, true)]);
      else if (id === 0x203) put(r, c, dv.getFloat64(o + 6, true));
      else if (id === 0x27E) put(r, c, rk(dv.getUint32(o + 6, true)));
      else if (id === 0xBD) { const last = dv.getUint16(o + len - 2, true); for (let k = 0, cc = c; cc <= last; cc++, k++) put(r, cc, rk(dv.getUint32(o + 4 + k * 6 + 2, true))) }
      else if (id === 0x204) { const cch = dv.getUint16(o + 6, true), fl = u8[o + 8]; put(r, c, dec(o + 9, cch, fl & 1)) }
      else if (id === 0x6) { if (u8[o + 12] === 0xFF && u8[o + 13] === 0xFF) { if (u8[o + 6] === 0) pendStr = [r, c]; else if (u8[o + 6] === 1) put(r, c, !!u8[o + 8]) } else put(r, c, dv.getFloat64(o + 6, true)) }
      else if (id === 0x207 && pendStr) { const cch = dv.getUint16(o, true), fl = u8[o + 2]; put(pendStr[0], pendStr[1], dec(o + 3, cch, fl & 1)); pendStr = null }
    }
    return sheets.map(s => ({ name: s.name, rows: Array.from(s.rows, r => r ? Array.from(r, v => v == null ? '' : v) : []) }));
  }
  /* ---------------- .xlsx ---------------- */
  function readXlsxBook(buf) {
    const z = root.fflate.unzipSync(new Uint8Array(buf)), tx = n => z[n] ? root.fflate.strFromU8(z[n]) : '';
    const un = s => s.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&amp;/g, '&');
    const tt = x => { let s = '', m; const re = /<t[^>]*>([\s\S]*?)<\/t>/g; while ((m = re.exec(x))) s += m[1]; return un(s) };
    const sh = []; { const re = /<si>([\s\S]*?)<\/si>/g; let m; const x = tx('xl/sharedStrings.xml'); while ((m = re.exec(x))) sh.push(tt(m[1])) }
    const rels = {}; { const re = /<Relationship\b[^>]*>/g; let m; const x = tx('xl/_rels/workbook.xml.rels'); while ((m = re.exec(x))) { const id = /Id="([^"]*)"/.exec(m[0]), tg = /Target="([^"]*)"/.exec(m[0]); if (id && tg) rels[id[1]] = tg[1].replace(/^\//, '').replace(/^(?!xl\/)/, 'xl/') } }
    const out = []; const re = /<sheet\b[^>]*>/g; let m; const wx = tx('xl/workbook.xml');
    while ((m = re.exec(wx))) {
      const nm = /name="([^"]*)"/.exec(m[0]), id = /r:id="([^"]*)"/.exec(m[0]); if (!nm || !id) continue;
      const x = tx(rels[id[1]]), rows = []; const cre = /<c\b([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g; let c;
      while ((c = cre.exec(x))) {
        const ref = /r="([A-Z]+)(\d+)"/.exec(c[1]); if (!ref) continue; const t = (/\bt="([^"]*)"/.exec(c[1]) || [])[1], inner = c[2] || '';
        let v = ''; const vm = /<v>([\s\S]*?)<\/v>/.exec(inner);
        if (t === 's' && vm) v = sh[+vm[1]]; else if (t === 'inlineStr') v = tt(inner); else if (t === 'str' && vm) v = un(vm[1]); else if (vm) v = t === 'b' ? !!+vm[1] : (isNaN(+vm[1]) ? un(vm[1]) : +vm[1]);
        let ci = 0; for (const ch of ref[1]) ci = ci * 26 + ch.charCodeAt(0) - 64; (rows[+ref[2] - 1] || (rows[+ref[2] - 1] = []))[ci - 1] = v;
      }
      out.push({ name: un(nm[1]), rows: Array.from(rows, r => r ? Array.from(r, v => v == null ? '' : v) : []) });
    }
    return out;
  }
  const readBook = buf => new Uint8Array(buf)[0] === 0x50 ? readXlsxBook(buf) : readXls(buf); // 'PK' = .xlsx, otherwise old .xls

  /* ---------------- invoice -> club rows ---------------- */
  const norm = s => String(s == null ? '' : s).trim().toLowerCase().replace(/\s+/g, ' ');
  const num = v => { if (typeof v === 'number') return v; const n = parseFloat(String(v).replace(/[, $¥]/g, '')); return isNaN(n) ? 0 : n };
  const r2 = n => Math.round(n * 100) / 100;
  function parseDate(v) {
    if (typeof v === 'number' && v > 30000 && v < 80000) return Math.floor(v);
    const s = String(v || '').trim(); let m;
    if ((m = /(\d{1,2})[-\/. ]([A-Za-z]{3})[a-z]*[-\/. ,]+(\d{4})/.exec(s)) && MON[m[2].toLowerCase()]) return serial(+m[3], MON[m[2].toLowerCase()], +m[1]);
    if ((m = /(\d{4})[-\/.](\d{1,2})[-\/.](\d{1,2})/.exec(s)) && validYmd(+m[1], +m[2], +m[3])) return serial(+m[1], +m[2], +m[3]);
    if ((m = /(\d{1,2})[-\/.](\d{1,2})[-\/.](\d{4})/.exec(s)) && validYmd(+m[3], +m[2], +m[1])) return serial(+m[3], +m[2], +m[1]);
    return 0;
  }
  // Received date = the date of the folder / file name (e.g. 2026-12-02_CommercialInvoice--....xls)
  function dateFromName(p) {
    let m = /(\d{4})[-_.\/](\d{1,2})[-_.\/](\d{1,2})/.exec(p); if (m && validYmd(+m[1], +m[2], +m[3])) return serial(+m[1], +m[2], +m[3]);
    m = /(?:^|[^\d])(\d{1,2})[-_.](\d{1,2})[-_.](\d{4})(?!\d)/.exec(p); if (m && validYmd(+m[3], +m[2], +m[1])) return serial(+m[3], +m[2], +m[1]);
    m = /(?:^|[^\d])(\d{4})(\d{2})(\d{2})(?!\d)/.exec(p); if (m && validYmd(+m[1], +m[2], +m[3])) return serial(+m[1], +m[2], +m[3]);
    return 0;
  }
  function extract(book) {
    let det = null, inv = null;
    for (const sh of book) {
      for (let r = 0; r < Math.min(sh.rows.length, 20); r++) {
        const cells = (sh.rows[r] || []).map(norm);
        if (!det && cells.includes('cff order no.') && cells.includes('sku') && cells.includes('qty')) { det = { sh, hr: r, ix: n => cells.indexOf(n) } }
        if (!inv && cells.includes('product code') && cells.includes('qty') && cells.includes('description')) { inv = { sh, hr: r, ix: n => cells.indexOf(n) } }
      }
    }
    if (!det) throw new Error('Order sheet not found (needs the columns invoice number / CFF ORDER NO. / SKU / QTY)');
    // header facts from the invoice (Worksheet) sheet
    let invNo = '', invDate = 0, tQty = null, tUsd = null, invLines = 0;
    if (inv) {
      for (let r = 0; r < inv.hr; r++) for (const v of (inv.sh.rows[r] || [])) {
        const s = String(v || ''); let m;
        if (!invNo && (m = /invoice\s*(?:number|no\.?)\s*[:：]\s*([^\s\n]+)/i.exec(s))) invNo = m[1];
        if (!invDate && (m = /^\s*(?:invoice\s*)?date\s*[:：]\s*(.+)$/im.exec(s))) invDate = parseDate(m[1]);
      }
      const q = inv.ix('qty'), tp = inv.ix('total price');
      for (let r = inv.hr + 1; r < inv.sh.rows.length; r++) {
        const row = inv.sh.rows[r] || [];
        if (/^total/i.test(String(row[0] || '').trim())) { tQty = num(row[q]); tUsd = num(row[tp]); break }
        if (row[q] !== undefined && row[q] !== '' && num(row[q]) > 0) invLines++;
      }
    }
    const g = n => det.ix(n), c = { inv: g('invoice number'), cff: g('cff order no.'), ist: g('istore order no.'), shp: g('shopperr order no.'), sku: g('sku'), des: g('description'), qty: g('qty'), up: g('unit price'), tp: g('total price'), rmb: g('total price(rmb)') };
    const rows = []; let q = 0, usd = 0, rmb = 0;
    for (let r = det.hr + 1; r < det.sh.rows.length; r++) {
      const w = det.sh.rows[r] || []; if (!w.some(v => v !== '' && v != null)) continue;
      const qty = num(w[c.qty]); if (!qty && (w[c.sku] === '' || w[c.sku] == null)) continue;
      const sk = w[c.sku], skv = typeof sk === 'number' && Number.isInteger(sk) ? sk : String(sk == null ? '' : sk).trim();
      const unit = num(w[c.up]), tot = c.tp >= 0 && w[c.tp] !== '' ? num(w[c.tp]) : r2(unit * qty), rm = c.rmb >= 0 ? num(w[c.rmb]) : 0;
      const no = String(w[c.inv] || '').trim() || invNo;
      rows.push([invDate, no, String(w[c.cff] || '').trim(), String(w[c.ist] || '').trim(), String(w[c.shp] || '').trim(), skv, String(w[c.des] || '').trim(), qty, unit, tot, rm, 0]);
      q += qty; usd += tot; rmb += rm;
    }
    if (!rows.length) throw new Error('No order lines found in the file');
    const no = invNo || rows[0][1], warn = [], wrows = [];
    if (inv) {
      const ix = n => inv.ix(n), cs = { sn: ix('s/no.'), bx: ix('box no.'), ds: ix('description'), pc: ix('product code'), hs: ix('hs code'), nw: ix('n.w(kg)'), gw: ix('g.w(kg)'), q: ix('qty'), up: ix('unit price'), tp: ix('total price') };
      const val = (row, i) => i >= 0 && row[i] !== undefined && row[i] !== '' && row[i] !== null ? row[i] : '';
      let sn = '', bx = '';
      const wt = v => typeof v === 'number' ? Math.round(v * 10000) / 10000 : v;
      for (let r = inv.hr + 1; r < inv.sh.rows.length; r++) {
        const row = inv.sh.rows[r] || [];
        if (/^total/i.test(String(row[0] || '').trim())) break;
        if (!(num(row[cs.q]) > 0) && !String(row[cs.pc] || '').trim()) continue;
        if (val(row, cs.sn) !== '') sn = val(row, cs.sn); if (val(row, cs.bx) !== '') bx = String(val(row, cs.bx)).trim(); // merged box cells -> repeat on every row
        wrows.push([sn, no, bx, String(val(row, cs.ds)).trim(), String(val(row, cs.pc)).trim(), String(val(row, cs.hs)).trim(), wt(val(row, cs.nw)), wt(val(row, cs.gw)), num(row[cs.q]), num(row[cs.up]), cs.tp >= 0 && row[cs.tp] !== '' ? num(row[cs.tp]) : r2(num(row[cs.up]) * num(row[cs.q]))]);
      }
    }
    if (!inv) warn.push('Worksheet (invoice) sheet missing - invoice date is blank');
    else if (!invDate) warn.push('Invoice date not found in Worksheet');
    if (tQty != null && Math.abs(tQty - q) > 1e-6) warn.push('Qty differs: invoice ' + tQty + ' vs lines ' + q);
    if (tUsd != null && Math.abs(tUsd - usd) > 0.011) warn.push('Total differs: invoice ' + tUsd + ' vs lines ' + r2(usd));
    if (inv && invLines && invLines !== rows.length) warn.push('Line count differs: invoice ' + invLines + ' vs lines ' + rows.length);
    return { inv: no, invDate, rows, wrows, qty: q, usd: r2(usd), rmb: r2(rmb), tQty, tUsd, checked: tQty != null, warn };
  }

  /* ---------------- club Excel ---------------- */
  const ex = s => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  const cn = n => { let s = ''; n++; while (n > 0) { const m = (n - 1) % 26; s = String.fromCharCode(65 + m) + s; n = (n - m - 1) / 26 } return s };
  const XH = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n', NS = 'xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"';
  const STY = XH + `<styleSheet ${NS}><numFmts count="1"><numFmt numFmtId="164" formatCode="dd\\-mmm\\-yyyy"/></numFmts><fonts count="3"><font><sz val="10"/><name val="Arial"/></font><font><b/><sz val="10"/><color rgb="FFFFFFFF"/><name val="Arial"/></font><font><b/><sz val="10"/><name val="Arial"/></font></fonts><fills count="3"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill><fill><patternFill patternType="solid"><fgColor rgb="FF1E6B52"/><bgColor indexed="64"/></patternFill></fill></fills><borders count="2"><border><left/><right/><top/><bottom/><diagonal/></border><border><left style="thin"><color rgb="FFBFBFBF"/></left><right style="thin"><color rgb="FFBFBFBF"/></right><top style="thin"><color rgb="FFBFBFBF"/></top><bottom style="thin"><color rgb="FFBFBFBF"/></bottom><diagonal/></border></borders><cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs><cellXfs count="6"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/><xf numFmtId="0" fontId="1" fillId="2" borderId="1" xfId="0" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="center" vertical="center" wrapText="1"/></xf><xf numFmtId="0" fontId="0" fillId="0" borderId="1" xfId="0" applyBorder="1" applyAlignment="1"><alignment vertical="center"/></xf><xf numFmtId="164" fontId="0" fillId="0" borderId="1" xfId="0" applyNumberFormat="1" applyBorder="1" applyAlignment="1"><alignment horizontal="center" vertical="center"/></xf><xf numFmtId="2" fontId="0" fillId="0" borderId="1" xfId="0" applyNumberFormat="1" applyBorder="1" applyAlignment="1"><alignment vertical="center"/></xf><xf numFmtId="1" fontId="0" fillId="0" borderId="1" xfId="0" applyNumberFormat="1" applyBorder="1" applyAlignment="1"><alignment horizontal="center" vertical="center"/></xf></cellXfs></styleSheet>`;
  const HEAD_W = ['S/NO.', 'Invoice Number', 'BOX NO.', 'DESCRIPTION', 'PRODUCT CODE', 'HS CODE', 'N.W(KG)', 'G.W(KG)', 'QTY', 'UNIT PRICE', 'TOTAL PRICE'];
  function sheetXml(head, rows, S, W, dateCols) {
    let x = XH + `<worksheet ${NS}><sheetViews><sheetView workbookViewId="0"><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews><sheetFormatPr defaultRowHeight="15"/><cols>` + W.map((w, i) => `<col min="${i + 1}" max="${i + 1}" width="${w}" customWidth="1"/>`).join('') + '</cols><sheetData>';
    x += '<row r="1" ht="30" customHeight="1">' + head.map((h, i) => `<c r="${cn(i)}1" s="1" t="inlineStr"><is><t>${ex(h)}</t></is></c>`).join('') + '</row>';
    rows.forEach((r, i) => { const rn = i + 2; x += `<row r="${rn}">`; for (let c = 0; c < head.length; c++) { const v = r[c], ref = cn(c) + rn;
      if (typeof v === 'number' && isFinite(v)) { if (dateCols.includes(c) && !v) x += `<c r="${ref}" s="${S[c]}"/>`; else x += `<c r="${ref}" s="${S[c]}"><v>${v}</v></c>` }
      else if (v === '' || v == null) x += `<c r="${ref}" s="${S[c]}"/>`; else x += `<c r="${ref}" s="${S[c]}" t="inlineStr"><is><t xml:space="preserve">${ex(v)}</t></is></c>` } x += '</row>' });
    return x + `</sheetData><autoFilter ref="A1:${cn(head.length - 1)}${rows.length + 1}"/><pageMargins left="0.4" right="0.4" top="0.5" bottom="0.5" header="0.3" footer="0.3"/></worksheet>`;
  }
  // clubRows -> "Sheet1" (club format); wRows -> "Worksheet" (invoice lines, box no. repeated). Returns a Uint8Array (.xlsx) with both sheets in ONE file.
  function buildClubXlsx(clubRows, wRows) {
    const sheets = [];
    if (wRows && wRows.length) sheets.push({ name: 'Worksheet', xml: sheetXml(HEAD_W, wRows, [5, 2, 2, 2, 2, 2, 4, 4, 5, 4, 4], [8, 18, 22, 34, 16, 13, 10, 10, 7, 11, 12], []) });
    sheets.push({ name: 'Sheet1', xml: sheetXml(HEAD, clubRows, [3, 2, 2, 2, 2, 5, 2, 5, 4, 4, 4, 3], [13, 18, 22, 20, 26, 12, 34, 7, 11, 12, 16, 14], [0, 11]) });
    const n = sheets.length, f = {
      '[Content_Types].xml': XH + '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>' + sheets.map((_, i) => `<Override PartName="/xl/worksheets/sheet${i + 1}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`).join('') + '</Types>',
      '_rels/.rels': XH + '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>',
      'xl/workbook.xml': XH + `<workbook ${NS} xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets>` + sheets.map((s, i) => `<sheet name="${s.name}" sheetId="${i + 1}" r:id="rId${i + 1}"/>`).join('') + '</sheets></workbook>',
      'xl/_rels/workbook.xml.rels': XH + '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' + sheets.map((_, i) => `<Relationship Id="rId${i + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet${i + 1}.xml"/>`).join('') + `<Relationship Id="rId${n + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>`,
      'xl/styles.xml': STY };
    sheets.forEach((s, i) => f[`xl/worksheets/sheet${i + 1}.xml`] = s.xml);
    return root.fflate.zipSync(Object.fromEntries(Object.entries(f).map(([k, v]) => [k, root.fflate.strToU8(v)])), { level: 6 });
  }
  const pack = (c, w) => { const z = root.fflate.gzipSync(root.fflate.strToU8(JSON.stringify({ c, w: w || [] })), { level: 6 }); let s = ''; for (let i = 0; i < z.length; i += 8192) s += String.fromCharCode.apply(null, z.subarray(i, i + 8192)); return root.btoa(s) };
  const unpack = b => { const s = root.atob(b), u = new Uint8Array(s.length); for (let i = 0; i < s.length; i++) u[i] = s.charCodeAt(i); const o = JSON.parse(root.fflate.strFromU8(root.fflate.gunzipSync(u))); return Array.isArray(o) ? { c: o, w: [] } : o };
  root.ClubCore = { HEAD, HEAD_W, readBook, readXls, extract, buildClubXlsx, dateFromName, showDate, isoDate, fromIso, pack, unpack, r2 };
  if (typeof module !== 'undefined') module.exports = root.ClubCore;
})(typeof window !== 'undefined' ? window : globalThis);

/* ---------------- Part 2: the "China Club" menu (browser only) ---------------- */
(function () {
  'use strict';
  if (typeof document === 'undefined' || typeof AUTH === 'undefined' || !AUTH.u || !AUTH.can(12) || !document.getElementById('p12')) return;
  const C = ClubCore, q = s => document.querySelector(s), qa = s => [...document.querySelectorAll(s)], esc = AUTH.esc;
  const nb = document.createElement('button'); nb.dataset.n = 12; nb.innerHTML = '<span class="n">12</span><span class="t">🧾 China Club</span>'; nb.onclick = () => { show(12); histLoad() }; q('#nav').append(nb);
  const st = document.createElement('style');
  st.textContent = '#p12 .cl-drop{display:flex;flex-direction:column;align-items:center;gap:4px;border:2px dashed var(--bd,#cbd5e1);border-radius:16px;padding:26px 14px;cursor:pointer;text-align:center;background:var(--cd2,#f8fafc);margin:10px 0}#p12 .cl-drop b{font-size:16px}#p12 .cl-drop span{font-size:12px;opacity:.7}#p12 .cl-drop.on,#p12 .cl-drop:hover{border-color:#16a34a;background:rgba(22,163,74,.08)}#p12 .cl-ok{color:#16a34a;font-weight:700}#p12 .cl-w{color:#d97706;font-weight:700}#p12 .cl-er{color:#dc2626;font-weight:700}#p12 td input[type=date]{padding:4px 6px;font-size:12px;width:auto}#p12 .mnc span{display:inline-block;color:#fff;border-radius:999px;padding:5px 12px;margin:2px 4px 2px 0;font-weight:700;font-size:13px}#p12 .cl-msg{margin:8px 0;min-height:18px;font-size:13px}';
  document.head.append(st);
  const P = q('#p12');
  P.innerHTML = `<div class="card"><h3>🧾 China Club <span class="mu">· invoice → club format</span></h3>
  <div class="mu" style="margin-bottom:6px">Upload the commercial invoice files (.xls or .xlsx). Both sheets of each file (Worksheet + order sheet) are merged into ONE Club sheet. <b>Date</b> = invoice date from the Worksheet, <b>Received Date</b> = the date in the file / folder name (e.g. <i>2026-12-02_CommercialInvoice…</i>).</div>
  <div class="row" style="align-items:flex-end"><label class="fld"><span>Received date (used only when a file name has no date)</span><input type="date" id="cl_rd"></label></div>
  <label class="cl-drop" id="cl_drop"><b>📤 Click here to upload invoice files</b><span>or drag and drop · select many files together</span><input id="cl_f" type="file" accept=".xls,.xlsx" multiple hidden></label>
  <div class="cl-msg" id="cl_msg"></div><div id="cl_files"></div><div class="mnc" id="cl_tot"></div>
  <div class="row" id="cl_act" style="display:none"><button class="big" id="cl_dl">⬇ Download Club Excel</button><button class="g" id="cl_clear">✖ Clear all</button></div><div id="cl_prev"></div></div>
  <div class="card"><h3>📚 Old reports <span class="mu">· download any earlier Club report</span></h3>
  <div class="row"><label class="fld"><span>Received from</span><input type="date" id="ch_from"></label><label class="fld"><span>Received to</span><input type="date" id="ch_to"></label><label class="fld"><span>Search invoice / file</span><input type="text" id="ch_q" placeholder="e.g. 20261201001HZ"></label><label class="fld" id="ch_ul" style="display:none"><span>User</span><select id="ch_u"></select></label></div>
  <div class="cl-msg" id="ch_msg"></div><div class="sc" style="max-height:48vh"><table class="mnt" id="ch_t"></table></div>
  <div class="row" style="margin-top:10px"><button class="big" id="ch_dl">⬇ Download selected (one Excel)</button><button class="g" id="ch_all">⬇ Download all shown (one Excel)</button><button class="g" id="ch_rf">⟳ Refresh</button></div></div>`;
  const api = async (op, b) => { const r = await fetch('/api/club', { method: 'POST', headers: { 'Content-Type': 'application/json', 'x-auth-token': AUTH.tok() }, body: JSON.stringify({ op, ...(b || {}) }) }); let j = {}; try { j = await r.json() } catch (e) { } if (!r.ok) throw new Error(j.error || ('HTTP ' + r.status + (r.status === 404 ? ' (api/club.js is not uploaded)' : ''))); return j };
  const dl = (u8, name) => { const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([u8], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' })); a.download = name; document.body.append(a); a.click(); setTimeout(() => { URL.revokeObjectURL(a.href); a.remove() }, 4000) };
  const msg = (id, t, k) => { const e = q(id); e.className = 'cl-msg ' + (k === 'ok' ? 'cl-ok' : k === 'w' ? 'cl-w' : k === 'er' ? 'cl-er' : ''); e.innerHTML = t };
  const fmtN = n => (Math.round(n * 100) / 100).toLocaleString('en-IN');
  const stamp = t => { const d = new Date(t); return d.toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' }) + ' ' + d.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' }) };
  const isoToShow = s => C.showDate(C.fromIso(s));
  let F = [], savedKey = '', H = { items: [] }, sel = new Set(), seq = 0;
  const eff = f => f.rd || C.fromIso(q('#cl_rd').value);
  /* ---- upload ---- */
  async function addFiles(list) {
    const bad = []; let added = 0;
    for (const f of list) {
      if (!/\.(xls|xlsx)$/i.test(f.name)) { bad.push(f.name + ' (not an Excel file)'); continue }
      try {
        const res = C.extract(C.readBook(await f.arrayBuffer()));
        if (F.some(x => x.res.inv === res.inv)) { bad.push(f.name + ' (invoice ' + res.inv + ' is already added)'); continue }
        const rd = C.dateFromName(f.webkitRelativePath || f.name), dup = H.items.find(m => (m.inv || []).includes(res.inv));
        F.push({ id: ++seq, name: f.name, res, rd, auto: !!rd, dup: dup ? stamp(dup.t) : '' }); added++;
      } catch (e) { bad.push(f.name + ' (' + e.message + ')') }
    }
    msg('#cl_msg', (added ? '✅ ' + added + ' file(s) added. ' : '') + (bad.length ? '<span class="cl-er">Skipped: ' + bad.map(esc).join('; ') + '</span>' : ''), added && !bad.length ? 'ok' : '');
    drawFiles();
  }
  const inp = q('#cl_f'), dz = q('#cl_drop');
  inp.onchange = () => { addFiles([...inp.files]); inp.value = '' };
  ['dragenter', 'dragover'].forEach(e => dz.addEventListener(e, ev => { ev.preventDefault(); dz.classList.add('on') }));
  ['dragleave', 'drop'].forEach(e => dz.addEventListener(e, ev => { ev.preventDefault(); dz.classList.remove('on') }));
  dz.addEventListener('drop', ev => addFiles([...ev.dataTransfer.files]));
  q('#cl_rd').onchange = drawFiles;
  q('#cl_clear').onclick = () => { if (F.length && confirm('Remove all uploaded files from this list?')) { F = []; savedKey = ''; msg('#cl_msg', ''); drawFiles() } };
  function allW() { const o = []; F.forEach(f => f.res.wrows.forEach(r => o.push(r))); return o }
  function allRows() { const o = []; F.forEach(f => { const d = eff(f); f.res.rows.forEach(r => { const x = r.slice(); x[11] = d; o.push(x) }) }); return o }
  function drawFiles() {
    const has = F.length > 0; q('#cl_act').style.display = has ? '' : 'none';
    if (!has) { q('#cl_files').innerHTML = ''; q('#cl_tot').innerHTML = ''; q('#cl_prev').innerHTML = ''; return }
    q('#cl_files').innerHTML = '<div class="sc" style="max-height:34vh"><table class="mnt"><tr><th>#</th><th>File</th><th>Invoice no.</th><th>Invoice date</th><th>Received date</th><th>Lines</th><th>Qty</th><th>USD</th><th>Check</th><th></th></tr>' + F.map((f, i) => {
      const r = f.res, chk = (r.warn.length ? '<span class="cl-w">⚠ ' + r.warn.map(esc).join('; ') + '</span>' : (r.checked ? '<span class="cl-ok">✓ matches invoice total</span>' : '')) + (f.dup ? '<br><span class="cl-w">⚠ already saved on ' + esc(f.dup) + '</span>' : '');
      return `<tr><td>${i + 1}</td><td>${esc(f.name)}</td><td><b>${esc(r.inv)}</b></td><td>${r.invDate ? C.showDate(r.invDate) : '<span class="cl-er">missing</span>'}</td><td><input type="date" data-rd="${f.id}" value="${C.isoDate(eff(f))}">${f.auto ? '' : ' <span class="mu">manual</span>'}</td><td>${r.rows.length}</td><td>${fmtN(r.qty)}</td><td>${fmtN(r.usd)}</td><td>${chk}</td><td><button class="g" data-rm="${f.id}" title="Remove">✕</button></td></tr>`
    }).join('') + '</table></div>';
    const rows = allRows(), sum = i => rows.reduce((a, r) => a + (+r[i] || 0), 0);
    q('#cl_tot').innerHTML = `<span style="background:#475569">Files: ${F.length}</span><span style="background:#2563eb">Lines: ${rows.length}</span><span style="background:#16a34a">Qty: ${fmtN(sum(7))}</span><span style="background:#d97706">Total USD: ${fmtN(sum(9))}</span><span style="background:#7c3aed">Total RMB: ${fmtN(sum(10))}</span>`;
    const pv = rows.slice(0, 60), wv = allW().slice(0, 60);
    q('#cl_prev').innerHTML = '<h4 style="margin:12px 0 6px">👁 Sheet1 (Club) preview <span class="mu">(first ' + pv.length + ' of ' + rows.length + ' lines)</span></h4><div class="sc" style="max-height:36vh"><table class="mnt"><tr>' + C.HEAD.map(h => '<th>' + esc(h) + '</th>').join('') + '</tr>' + pv.map(r => '<tr>' + r.map((v, c) => '<td>' + ((c === 0 || c === 11) ? (v ? C.showDate(v) : '<span class="cl-er">?</span>') : esc(v)) + '</td>').join('') + '</tr>').join('') + '</table></div>'
      + '<h4 style="margin:12px 0 6px">👁 Worksheet preview <span class="mu">(box no. repeated on every row · first ' + wv.length + ' of ' + allW().length + ' lines)</span></h4><div class="sc" style="max-height:36vh"><table class="mnt"><tr>' + C.HEAD_W.map(h => '<th>' + esc(h) + '</th>').join('') + '</tr>' + wv.map(r => '<tr>' + r.map(v => '<td>' + esc(v) + '</td>').join('') + '</tr>').join('') + '</table></div>';
  }
  q('#cl_files').addEventListener('change', e => { const i = e.target.dataset.rd; if (i) { const f = F.find(x => x.id == i); if (f) { f.rd = C.fromIso(e.target.value); f.auto = false; savedKey = ''; drawFiles() } } });
  q('#cl_files').addEventListener('click', e => { const b = e.target.closest('[data-rm]'); if (b) { F = F.filter(x => x.id != b.dataset.rm); savedKey = ''; drawFiles() } });
  /* ---- download + save to history ---- */
  q('#cl_dl').onclick = async () => {
    if (!F.length) return;
    const miss = F.filter(f => !eff(f)); if (miss.length) return msg('#cl_msg', '❌ Received date is missing for ' + miss.map(f => esc(f.name)).join(', ') + '. Pick the date above or in the table.', 'er');
    const rows = allRows(), rds = [...new Set(F.map(f => C.isoDate(eff(f))))].sort(), invs = F.map(f => f.res.inv);
    dl(C.buildClubXlsx(rows, allW()), 'China_Club_' + rds[0] + (rds.length > 1 ? '_to_' + rds[rds.length - 1] : '') + '_' + invs.length + 'inv.xlsx');
    const key = invs.join(',') + '|' + rds.join(',');
    if (key === savedKey) return msg('#cl_msg', '✅ Downloaded again (this report is already in Old reports).', 'ok');
    try {
      const sum = i => rows.reduce((a, r) => a + (+r[i] || 0), 0), id = 'c' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
      await api('save', { id, data: C.pack(rows, allW()), meta: { rd: rds, inv: invs, files: F.map(f => f.name), n: rows.length, q: sum(7), usd: C.r2(sum(9)), rmb: C.r2(sum(10)) } });
      savedKey = key; msg('#cl_msg', '✅ Downloaded and saved to <b>Old reports</b>.', 'ok'); histLoad();
    } catch (e) { msg('#cl_msg', '⚠ Downloaded, but could not save to Old reports: ' + esc(e.message), 'w') }
  };
  /* ---- old reports ---- */
  const shown = () => {
    const f = C.fromIso(q('#ch_from').value), t = C.fromIso(q('#ch_to').value), s = q('#ch_q').value.trim().toLowerCase(), u = AUTH.u.admin ? q('#ch_u').value : '';
    return H.items.filter(m => (!f || (m.rd || []).some(d => C.fromIso(d) >= f)) && (!t || (m.rd || []).some(d => C.fromIso(d) <= t)) && (!s || (m.inv || []).concat(m.files || []).join(' ').toLowerCase().includes(s)) && (!u || m.by === u));
  };
  function drawHist() {
    const L = shown(); const ul = q('#ch_ul');
    if (AUTH.u.admin) { ul.style.display = ''; const cur = q('#ch_u').value, us = [...new Set(H.items.map(m => m.by))].sort(); q('#ch_u').innerHTML = '<option value="">All users</option>' + us.map(x => `<option${x === cur ? ' selected' : ''}>${esc(x)}</option>`).join('') }
    q('#ch_t').innerHTML = '<tr><th><input type="checkbox" id="ch_sa"></th><th>Saved on</th>' + (AUTH.u.admin ? '<th>By</th>' : '') + '<th>Received date</th><th>Invoices</th><th>Lines</th><th>Qty</th><th>USD</th><th></th></tr>' + (L.map(m => `<tr><td><input type="checkbox" data-s="${m.id}"${sel.has(m.id) ? ' checked' : ''}></td><td>${stamp(m.t)}</td>${AUTH.u.admin ? '<td>' + esc(m.by) + '</td>' : ''}<td>${(m.rd || []).map(isoToShow).join(', ')}</td><td title="${esc((m.inv || []).join(', '))}">${esc((m.inv || []).slice(0, 2).join(', '))}${(m.inv || []).length > 2 ? ' +' + (m.inv.length - 2) : ''}</td><td>${m.n}</td><td>${fmtN(m.q)}</td><td>${fmtN(m.usd)}</td><td><button class="g" data-g="${m.id}">⬇ Excel</button>${AUTH.u.admin ? ' <button class="g" data-x="${m.id}" title="Delete (admin)">🗑</button>' : ''}</td></tr>`).join('') || '<tr><td colspan="9">No reports yet. Upload invoice files above and press Download.</td></tr>');
    msg('#ch_msg', L.length + ' report(s) shown' + (sel.size ? ' · ' + sel.size + ' ticked' : ''));
  }
  async function histLoad() { try { H = await api('list'); sel = new Set([...sel].filter(i => H.items.some(m => m.id === i))); drawHist() } catch (e) { msg('#ch_msg', '❌ ' + esc(e.message), 'er') } }
  ['ch_from', 'ch_to', 'ch_q', 'ch_u'].forEach(i => q('#' + i).addEventListener('input', drawHist));
  q('#ch_rf').onclick = histLoad;
  q('#ch_t').addEventListener('change', e => { if (e.target.id === 'ch_sa') { shown().forEach(m => e.target.checked ? sel.add(m.id) : sel.delete(m.id)); drawHist() } else if (e.target.dataset.s) { e.target.checked ? sel.add(e.target.dataset.s) : sel.delete(e.target.dataset.s); drawHist() } });
  async function fetchRows(ids) { let c = [], w = []; for (const id of ids) { const j = await api('get', { id }), o = C.unpack(j.data); c = c.concat(o.c); w = w.concat(o.w || []) } return { c, w } }
  const nameFor = items => { const rds = [...new Set(items.flatMap(m => m.rd || []))].sort(); return 'China_Club_' + (rds[0] || 'report') + (rds.length > 1 ? '_to_' + rds[rds.length - 1] : '') + '_' + items.reduce((a, m) => a + (m.inv || []).length, 0) + 'inv.xlsx' };
  async function dlItems(items) { if (!items.length) return msg('#ch_msg', 'Nothing to download', 'w'); msg('#ch_msg', '⏳ Preparing Excel…'); try { { const o = await fetchRows(items.map(m => m.id)); dl(C.buildClubXlsx(o.c, o.w), nameFor(items)) }; msg('#ch_msg', '✅ Downloaded ' + items.length + ' report(s)', 'ok') } catch (e) { msg('#ch_msg', '❌ ' + esc(e.message), 'er') } }
  q('#ch_dl').onclick = () => { const L = H.items.filter(m => sel.has(m.id)); if (!L.length) return msg('#ch_msg', 'Tick the reports you want first (or use "Download all shown").', 'w'); dlItems(L) };
  q('#ch_all').onclick = () => dlItems(shown());
  q('#ch_t').addEventListener('click', async e => {
    const g = e.target.closest('[data-g]'), x = e.target.closest('[data-x]');
    if (g) dlItems(H.items.filter(m => m.id === g.dataset.g));
    if (x && AUTH.u.admin && confirm('Delete this saved report permanently?')) { try { await api('delete', { id: x.dataset.x }); sel.delete(x.dataset.x); histLoad() } catch (er) { msg('#ch_msg', '❌ ' + esc(er.message), 'er') } }
  });
  window.__clubHist = histLoad;
})();
