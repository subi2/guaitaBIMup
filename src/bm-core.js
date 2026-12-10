/* ============================================================
   guaitaBIMup — NUCLI del B-model (sense DOM)
   Model d'edifici per subdivisió de l'espai (K. Agger, CIB W78 1998/2002):
   estructurador (parcel·la, urbanisme, nivells, eixos), envolvent per nivell,
   cel·les d'espai, programa de necessitats i avaluació.
   Geometria 2D per nivell amb Clipper2 (enters, SCALE = 1e4 → 0,1 mm).
   Multipolígon MP = [anella…]: exteriors CCW (àrea > 0), forats CW.
   ============================================================ */
const BM = (() => {
  const SC = 1e4;
  let C = null;
  const CL = () => C || (C = (typeof Clipper2 !== 'undefined' ? Clipper2 : globalThis.Clipper2));
  const d2 = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);
  const area = r => { let s = 0; for (let i = 0; i < r.length; i++) { const a = r[i], b = r[(i + 1) % r.length]; s += a[0] * b[1] - b[0] * a[1]; } return s / 2; };
  const mpArea = mp => (mp || []).reduce((s, r) => s + area(r), 0);
  const ccw = r => area(r) < 0 ? r.slice().reverse() : r.slice();
  const cw = r => area(r) > 0 ? r.slice().reverse() : r.slice();
  const cross3 = (a, b, c) => (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);

  function cleanRing(r) {
    let o = [];
    for (const p of r) if (!o.length || d2(o[o.length - 1], p) > 1e-6) o.push([p[0], p[1]]);
    if (o.length > 1 && d2(o[0], o[o.length - 1]) <= 1e-6) o.pop();
    let ch = true;
    while (ch && o.length >= 3) {
      ch = false;
      for (let i = 0; i < o.length; i++) {
        const a = o[(i + o.length - 1) % o.length], b = o[i], c = o[(i + 1) % o.length];
        if (Math.abs(cross3(a, b, c)) < 1e-8 * Math.max(1, d2(a, c))) { o.splice(i, 1); ch = true; break; }
      }
    }
    return o;
  }
  function toPaths(mp) {
    const L = CL(), P = new L.Paths64();
    for (const r of mp || []) { if (!r || r.length < 3) continue; const a = []; for (const p of r) a.push(Math.round(p[0] * SC), Math.round(p[1] * SC)); P.push(L.Clipper.makePath(a)); }
    return P;
  }
  function fromPaths(P) {
    const out = [];
    for (const path of P) { const r = cleanRing(path.map(q => [q.x / SC, q.y / SC])); if (r.length >= 3 && Math.abs(area(r)) > 1e-6) out.push(r); }
    return out;
  }
  const FR = () => CL().FillRule.NonZero;
  const norm = mp => (mp || []).filter(r => r && r.length >= 3);
  const union = (A, B) => fromPaths(CL().Clipper.Union(toPaths(norm(A)), toPaths(norm(B)), FR()));
  const unionAll = list => fromPaths(CL().Clipper.Union(toPaths([].concat(...list.map(norm))), undefined, FR()));
  const diff = (A, B) => fromPaths(CL().Clipper.Difference(toPaths(norm(A)), toPaths(norm(B)), FR()));
  const inter = (A, B) => fromPaths(CL().Clipper.Intersect(toPaths(norm(A)), toPaths(norm(B)), FR()));
  /* franja de distància d al voltant de les arestes (Minkowski amb un disc): exacta, sense els errors de l'offset intern del port JS */
  function bands(rings, dOf) {
    const L = CL(), out = new L.Paths64();
    for (const r of rings) for (let i = 0; i < r.length; i++) {
      const d = dOf(i, r); if (!(d > 1e-6)) continue; const a = r[i], b = r[(i + 1) % r.length];
      const P = new L.Paths64(); P.push(L.Clipper.makePath([Math.round(a[0] * SC), Math.round(a[1] * SC), Math.round(b[0] * SC), Math.round(b[1] * SC)]));
      /* el port JS pren el delta dels camins oberts com l'amplada total */
      for (const q of L.Clipper.InflatePaths(P, 2 * d * SC, L.JoinType.Round, L.EndType.Round)) out.push(L.Clipper.isPositive(q) ? q : q.slice().reverse());
    }
    return out;
  }
  /* desplaçament d'un polígon (d < 0 = cap endins, d > 0 = cap enfora), amb cantonades rodones cap enfora */
  function offset(mp, d) {
    mp = norm(mp); if (!mp.length || !d) return mp;
    const L = CL(), B = bands(mp, () => Math.abs(d)); if (!B.length) return mp;
    const U = L.Clipper.Union(B, undefined, FR());
    return fromPaths(d < 0 ? L.Clipper.Difference(toPaths(mp), U, FR()) : L.Clipper.Union(toPaths(mp), U, FR()));
  }
  /* separa un MP en peces: [{outer, holes}] */
  function pieces(mp) {
    const outs = mp.filter(r => area(r) > 0), holes = mp.filter(r => area(r) < 0);
    const res = outs.map(o => ({ outer: o, holes: [] }));
    for (const h of holes) { const p = h[0]; const t = res.find(x => pip(p, x.outer)); if (t) t.holes.push(h); }
    return res.sort((a, b) => area(b.outer) - area(a.outer));
  }
  function pip(p, poly) {
    let ins = false;
    for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) { const a = poly[i], b = poly[j]; if ((a[1] > p[1]) !== (b[1] > p[1]) && p[0] < (b[0] - a[0]) * (p[1] - a[1]) / (b[1] - a[1]) + a[0]) ins = !ins; }
    return ins;
  }
  const centroid = r => { let A = 0, x = 0, y = 0; for (let i = 0; i < r.length; i++) { const a = r[i], b = r[(i + 1) % r.length], c = a[0] * b[1] - b[0] * a[1]; A += c; x += (a[0] + b[0]) * c; y += (a[1] + b[1]) * c; } return Math.abs(A) < 1e-12 ? r[0].slice() : [x / (3 * A), y / (3 * A)]; };
  const rot = (p, a) => { const c = Math.cos(a), s = Math.sin(a); return [p[0] * c - p[1] * s, p[0] * s + p[1] * c]; };
  const bbox = rings => { const b = [Infinity, Infinity, -Infinity, -Infinity]; for (const r of rings) for (const p of r) { b[0] = Math.min(b[0], p[0]); b[1] = Math.min(b[1], p[1]); b[2] = Math.max(b[2], p[0]); b[3] = Math.max(b[3], p[1]); } return b; };

  /* ---------- model ---------- */
  function newBM() {
    return { v: 1, nid: 1, site: { pts: null, src: 'manual', ref: '', front: 0, origin: null },
      urb: { amr: 13.5, plantes: 4, ocup: 1, edif: 0, recF: 0, recP: 3, recL: 0, atic: 0 },
      str: { span: 6, h0: 4, h: 3, rot: null }, env: {}, envMan: {}, cells: [], prog: { rows: [] },
      ft: { ext: { t: 0.3 }, int: { t: 0.1 }, slab: { t: 0.3 }, base: { t: 0.4 } }, fo: {}, gen: { walls: false, slabs: false, cols: false } };
  }
  /* completa i sanitiza un bm llegit d'un fitxer (els números han de ser números: es fan servir en HTML) */
  function fixBM(b) {
    const n = newBM(); if (!b || typeof b !== 'object') return n; for (const k of Object.keys(n)) if (b[k] == null) b[k] = n[k];
    for (const k of ['site', 'urb', 'str', 'ft', 'gen']) b[k] = Object.assign({}, n[k], b[k]);
    const N = v => { const x = +v; return isFinite(x) ? x : 0; };
    for (const k of Object.keys(n.urb)) b.urb[k] = N(b.urb[k]);
    for (const k of ['span', 'h0', 'h']) b.str[k] = N(b.str[k]); if (b.str.rot != null) b.str.rot = isFinite(+b.str.rot) ? +b.str.rot : null;
    const PL = ['in', 'out', 'c', 'l', 'r'];
    for (const k of Object.keys(b.ft)) { const o = b.ft[k] || {}; b.ft[k] = k === 'col' ? { w: N(o.w) || 0.3 } : Object.assign({ t: N(o.t) || n.ft[k] && n.ft[k].t || 0.1 }, PL.includes(o.place) ? { place: o.place } : {}); }
    b.site.front = N(b.site.front) | 0; b.nid = N(b.nid) || 1;
    for (const c of b.cells || []) { c.id = N(c.id); c.lv = N(c.lv); if (c.lvTop != null) c.lvTop = N(c.lvTop); if (c.prog != null) c.prog = N(c.prog); }
    for (const r of (b.prog && b.prog.rows) || []) { r.id = N(r.id); if (r.area != null) r.area = N(r.area); }
    for (const k of Object.keys(b.fo || {})) { const o = b.fo[k] || {}; if (o.off === true) { o.open = true; delete o.off; } if (o.t != null) o.t = N(o.t); if (o.off != null) o.off = N(o.off); if (o.place != null && !['in', 'out', 'c', 'l', 'r'].includes(o.place)) delete o.place; b.fo[k] = o; } /* v0.68: «cara oberta» passa d'off a open */
    return b;
  }

  /* ---------- estructurador ---------- */
  function principalAngle(r) {
    let best = 0, L = -1;
    for (let i = 0; i < r.length; i++) { const a = r[i], b = r[(i + 1) % r.length], l = d2(a, b); if (l > L) { L = l; best = Math.atan2(b[1] - a[1], b[0] - a[0]); } }
    while (best > Math.PI / 2) best -= Math.PI; while (best <= -Math.PI / 2) best += Math.PI;
    return best;
  }
  /* àrea edificable: parcel·la menys la franja de reculada de cada aresta (distància real, també amb parcel·les no convexes) */
  function buildable(site, rec, front) {
    if (!site || site.length < 3) return [];
    const r = ccw(cleanRing(site)), L = CL(), n = r.length;
    const fr = (front || 0) % n, fa = r[fr], fb = r[(fr + 1) % n], fn = [fb[1] - fa[1], -(fb[0] - fa[0])], fl = Math.hypot(fn[0], fn[1]) || 1;
    const B = bands([r], i => { const a = r[i], b = r[(i + 1) % n], nn = [(b[1] - a[1]), -(b[0] - a[0])], l = Math.hypot(nn[0], nn[1]) || 1, dot = (nn[0] * fn[0] + nn[1] * fn[1]) / (l * fl);
      return i === fr ? (rec.recF || 0) : dot < -0.7 ? (rec.recP || 0) : (rec.recL || 0); });
    const S = toPaths([r]);
    return B.length ? fromPaths(L.Clipper.Difference(S, L.Clipper.Union(B, undefined, FR()), FR())) : [r];
  }
  function levelsFrom(urb, str) {
    const h0 = +str.h0 || 4, h = +str.h || 3, amr = +urb.amr || 0; let n = Math.max(1, Math.round(+urb.plantes || 1));
    const top = k => h0 + (k - 1) * h;
    while (n > 1 && amr > 0 && top(n) > amr + 1e-6) n--;
    const out = [];
    for (let i = 0; i < n; i++) out.push({ name: i === 0 ? 'PB' : 'P' + i, elev: i === 0 ? 0 : h0 + (i - 1) * h, role: 'floor' });
    out.push({ name: 'Coberta', elev: top(n), role: 'roof' });
    return out;
  }
  function gridsFrom(mp, span, ang) {
    const rings = norm(mp).filter(r => area(r) > 0); if (!rings.length || !(span > 0.5)) return [];
    const loc = rings.map(r => r.map(p => rot(p, -ang))), b = bbox(loc), W = b[2] - b[0], H = b[3] - b[1], ex = 1.5, out = [];
    const nx = Math.max(1, Math.ceil(W / span - 1e-6)), ny = Math.max(1, Math.ceil(H / span - 1e-6));
    for (let i = 0; i <= nx; i++) { const x = b[0] + W * i / nx; out.push({ name: String(i + 1), a: rot([x, b[1] - ex], ang), b: rot([x, b[3] + ex], ang), dir: 'x' }); }
    for (let j = 0; j <= ny; j++) { const y = b[1] + H * j / ny; out.push({ name: String.fromCharCode(65 + (j % 26)) + (j >= 26 ? Math.floor(j / 26) : ''), a: rot([b[0] - ex, y], ang), b: rot([b[2] + ex, y], ang), dir: 'y' }); }
    return out;
  }
  /* GML INSPIRE de parcel·la cadastral (gml:posList o gml:coordinates) */
  function parseGML(text) {
    if (!text) return null;
    let m = /<(?:\w+:)?posList[^>]*>([\s\S]*?)<\/(?:\w+:)?posList>/.exec(text), nums;
    if (m) { const dim = (/srsDimension="(\d)"/.exec(m[0]) || [0, 2])[1] | 0; nums = m[1].trim().split(/\s+/).map(Number); const r = []; for (let i = 0; i + 1 < nums.length; i += dim) r.push([nums[i], nums[i + 1]]); return finishGML(r, text); }
    m = /<(?:\w+:)?coordinates[^>]*>([\s\S]*?)<\/(?:\w+:)?coordinates>/.exec(text);
    if (m) return finishGML(m[1].trim().split(/\s+/).map(t => t.split(',').map(Number)), text);
    return null;
  }
  function finishGML(r, text) {
    r = r.filter(p => isFinite(p[0]) && isFinite(p[1])); if (r.length < 3) return null;
    const b = bbox([r]), o = [Math.floor(b[0]), Math.floor(b[1])];
    const ring = ccw(cleanRing(r.map(p => [p[0] - o[0], p[1] - o[1]])));
    const ref = (/(?:nationalCadastralReference|localId)[^>]*>([^<]+)</.exec(text) || [])[1] || '';
    const srs = (/srsName="([^"]+)"/.exec(text) || [])[1] || '';
    return { ring, origin: o, ref: ref.trim(), srs };
  }
  function parseUrbJSON(o) {
    const u = {}, num = v => { if (v == null) return null; const n = parseFloat(String(v).replace(',', '.')); return isFinite(n) ? n : null; };
    const pick = (...ks) => { for (const k of ks) for (const kk of Object.keys(o)) if (kk.toLowerCase().replace(/[^a-z]/g, '') === k) return o[kk]; return null; };
    const a = num(pick('amr', 'alcadamaxima', 'alturamaxima', 'alcadareguladora', 'hmax')); if (a != null) u.amr = a;
    let p = pick('plantes', 'numplantes', 'plantas', 'numeroplantes', 'nplantes', 'floors');
    if (typeof p === 'string' && /pb\s*\+\s*\d+/i.test(p)) p = 1 + parseInt(p.replace(/.*\+\s*/, ''), 10);
    if (num(p) != null) u.plantes = num(p);
    let oc = num(pick('ocupacio', 'ocupacion', 'ocupaciomaxima', 'occupancy')); if (oc != null) u.ocup = oc > 1 ? oc / 100 : oc;
    const e = num(pick('edificabilitat', 'edificabilidad', 'ied', 'far')); if (e != null) u.edif = e;
    const r = pick('reculades', 'retranqueos', 'setbacks') || {};
    const rf = num(r.front ?? r.frontal ?? r.facana ?? pick('reculadafront')), rp = num(r.fons ?? r.fondo ?? r.back ?? pick('reculadafons')), rl = num(r.laterals ?? r.lateral ?? r.side ?? pick('reculadalateral'));
    if (rf != null) u.recF = rf; if (rp != null) u.recP = rp; if (rl != null) u.recL = rl;
    const at = num(pick('atic', 'atico', 'reculadaatic')); if (at != null) u.atic = at;
    return u;
  }

  /* ---------- nivells ---------- */
  const sortLv = levels => levels.slice().sort((a, b) => a.elev - b.elev);
  function nextLv(levels, id) { const L = sortLv(levels), i = L.findIndex(l => l.id === id); return i >= 0 && i + 1 < L.length ? L[i + 1] : null; }
  const lvById = (levels, id) => levels.find(l => l.id === id) || null;
  function cellTop(cell, levels) { return cell.lvTop != null ? lvById(levels, cell.lvTop) : nextLv(levels, cell.lv); }
  /* nivells que travessa una cel·la (des del de base, fins abans del de cap) */
  function cellSpan(cell, levels) {
    const L = sortLv(levels), b = lvById(levels, cell.lv); if (!b) return [];
    const t = cellTop(cell, levels), te = t ? t.elev : b.elev + 1e-3;
    return L.filter(l => l.elev >= b.elev - 1e-6 && l.elev < te - 1e-6).map(l => l.id);
  }
  const cellsAt = (bm, lvId, levels) => bm.cells.filter(c => cellSpan(c, levels).includes(lvId));
  const floorLevels = (levels) => sortLv(levels).filter(l => l.role !== 'roof');

  /* ---------- envolvent ---------- */
  function envDefault(bm, levels) {
    const out = {}, B = buildable(bm.site.pts, bm.urb, bm.site.front), F = floorLevels(levels), amr = +bm.urb.amr || Infinity;
    F.forEach((l, i) => {
      const nx = nextLv(levels, l.id), top = nx ? nx.elev : l.elev + (+bm.str.h || 3);
      if (l.elev >= amr - 1e-6) return;
      let mp = B;
      if (i === F.length - 1 && F.length > 1 && +bm.urb.atic > 0) mp = offset(B, -bm.urb.atic);
      if (top > amr + 1e-6) mp = mp; /* la comprovació d'AMR la fa l'avaluació */
      out[l.id] = mp;
    });
    return out;
  }
  function envOf(bm, lvId) { return bm.envMan && bm.envMan[lvId] ? bm.envMan[lvId] : (bm.env[lvId] || []); }
  function envOp(mp, ring, op) { return op === 'sub' ? diff(mp, [ccw(ring)]) : op === 'int' ? inter(mp, [ccw(ring)]) : union(mp, [ccw(ring)]); }

  /* ---------- cel·les ---------- */
  const cellMP = c => [c.pts].concat(c.holes || []);
  const cellArea = c => mpArea(cellMP(c));
  function setCellMP(c, piece) { c.pts = ccw(piece.outer); c.holes = piece.holes.map(cw); }
  function newCell(bm, o) { return Object.assign({ id: bm.nid++, name: 'Espai', fn: '', lv: null, lvTop: null, pts: [], holes: [], prog: null }, o, { pts: ccw(cleanRing(o.pts)) }); }
  /* afegeix una cel·la i fa l'encaix: la nova resta de les existents que comparteixen nivells */
  function cellAdd(bm, cell, levels) {
    const span = new Set(cellSpan(cell, levels)), out = [];
    /* una cel·la que travessa nivells que la nova no ocupa (doble alçada) mana: la nova s'hi encaixa */
    for (const o of bm.cells) { const os = cellSpan(o, levels); if (!os.some(x => span.has(x)) || os.every(x => span.has(x))) continue;
      const P = pieces(diff(cellMP(cell), cellMP(o))); if (!P.length) return out; setCellMP(cell, P[0]); }
    for (const o of bm.cells.slice()) {
      if (!cellSpan(o, levels).some(x => span.has(x))) continue;
      const P = pieces(diff(cellMP(o), cellMP(cell)));
      if (!P.length) { bm.cells.splice(bm.cells.indexOf(o), 1); continue; }
      if (Math.abs(mpArea([P[0].outer].concat(P[0].holes)) - cellArea(o)) < 1e-6 && P.length === 1) continue;
      setCellMP(o, P[0]); out.push(o.id);
      for (let k = 1; k < P.length; k++) { const n = newCell(bm, { name: o.name + ' (' + (k + 1) + ')', fn: o.fn, lv: o.lv, lvTop: o.lvTop, pts: P[k].outer }); n.holes = P[k].holes.map(cw); bm.cells.push(n); out.push(n.id); }
    }
    bm.cells.push(cell); return out;
  }
  /* parteix una anella amb la recta a-b (estesa); retorna les peces dels dos costats */
  function splitMP(mp, a, b) {
    const d = [b[0] - a[0], b[1] - a[1]], L = Math.hypot(d[0], d[1]); if (L < 1e-6) return null;
    const u = [d[0] / L, d[1] / L], n = [-u[1], u[0]], bb = bbox(mp), R = 4 * Math.max(bb[2] - bb[0], bb[3] - bb[1], 1) + d2(a, [bb[0], bb[1]]);
    const P = (s, t) => [a[0] + u[0] * s + n[0] * t, a[1] + u[1] * s + n[1] * t];
    const left = [P(-R, 0), P(R, 0), P(R, R), P(-R, R)], right = [P(-R, -R), P(R, -R), P(R, 0), P(-R, 0)];
    const big = x => mpArea([x.outer].concat(x.holes)) >= 0.01, A = pieces(inter(mp, [left])).filter(big), B = pieces(inter(mp, [right])).filter(big);
    return A.length && B.length ? A.concat(B) : null;
  }
  /* divideix les cel·les que el segment a-b travessa realment */
  function cellsSplit(bm, a, b, levels, lvId) {
    const made = [], segHits = c => { const r = cellMP(c); return r.some(ring => ring.some((p, i) => segX(a, b, p, ring[(i + 1) % ring.length]))); };
    for (const c of bm.cells.slice()) {
      if (lvId != null && !cellSpan(c, levels).includes(lvId)) continue;
      if (!segHits(c)) continue;
      const P = splitMP(cellMP(c), a, b); if (!P) continue;
      setCellMP(c, P[0]); made.push(c.id);
      for (let k = 1; k < P.length; k++) { const n = newCell(bm, { name: c.name + ' ' + String.fromCharCode(65 + k), fn: c.fn, lv: c.lv, lvTop: c.lvTop, pts: P[k].outer }); n.holes = P[k].holes.map(cw); bm.cells.push(n); made.push(n.id); }
    }
    return made;
  }
  function segX(a, b, c, d) {
    const d1 = cross3(c, d, a), d2_ = cross3(c, d, b), d3 = cross3(a, b, c), d4 = cross3(a, b, d);
    return ((d1 > 0) !== (d2_ > 0)) && ((d3 > 0) !== (d4 > 0));
  }
  function cellsMerge(bm, ids) {
    const cs = bm.cells.filter(c => ids.includes(c.id)); if (cs.length < 2) return null;
    if (new Set(cs.map(c => c.lv + ':' + c.lvTop)).size > 1) return null;
    const P = pieces(unionAll(cs.map(cellMP))); if (P.length !== 1) return null;
    setCellMP(cs[0], P[0]); for (const c of cs.slice(1)) bm.cells.splice(bm.cells.indexOf(c), 1);
    return cs[0];
  }
  function cellDouble(bm, id, lvTopId, levels) {
    const c = bm.cells.find(x => x.id === id); if (!c) return null;
    c.lvTop = lvTopId; const span = cellSpan(c, levels).filter(x => x !== c.lv);
    for (const o of bm.cells.slice()) {
      if (o === c || !span.includes(o.lv)) continue;
      const P = pieces(diff(cellMP(o), cellMP(c)));
      if (!P.length) { bm.cells.splice(bm.cells.indexOf(o), 1); continue; }
      setCellMP(o, P[0]);
      for (let k = 1; k < P.length; k++) { const n = newCell(bm, { name: o.name + ' (' + (k + 1) + ')', fn: o.fn, lv: o.lv, lvTop: o.lvTop, pts: P[k].outer }); n.holes = P[k].holes.map(cw); bm.cells.push(n); }
    }
    return c;
  }

  /* ---------- topologia derivada: cares verticals per nivell ----------
     segs: { key, lv, a, b, l, r } — l = cel·la a l'esquerra (interior), r = cel·la veïna o null (exterior) */
  function topology(bm, levels) {
    const segs = [], E = 1e-4;
    for (const L of floorLevels(levels)) {
      const cs = cellsAt(bm, L.id, levels), edges = [];
      for (const c of cs) cellMP(c).forEach((ring, ri) => { const rr = ri === 0 ? ccw(ring) : cw(ring); for (let i = 0; i < rr.length; i++) edges.push({ c: c.id, a: rr[i], b: rr[(i + 1) % rr.length] }); });
      const cnt = {};
      for (const e of edges) {
        const d = [e.b[0] - e.a[0], e.b[1] - e.a[1]], len = Math.hypot(d[0], d[1]); if (len < 1e-6) continue;
        const u = [d[0] / len, d[1] / len], iv = [];
        for (const f of edges) {
          if (f.c === e.c) continue;
          const da = (f.a[0] - e.a[0]) * u[1] - (f.a[1] - e.a[1]) * u[0], db = (f.b[0] - e.a[0]) * u[1] - (f.b[1] - e.a[1]) * u[0];
          if (Math.abs(da) > E || Math.abs(db) > E) continue;
          let s0 = (f.a[0] - e.a[0]) * u[0] + (f.a[1] - e.a[1]) * u[1], s1 = (f.b[0] - e.a[0]) * u[0] + (f.b[1] - e.a[1]) * u[1];
          if (s1 >= s0) continue; /* han d'anar en sentit contrari */
          const lo = Math.max(0, s1), hi = Math.min(len, s0); if (hi - lo > 1e-4) iv.push([lo, hi, f.c]);
        }
        iv.sort((x, y) => x[0] - y[0]);
        const P = s => [e.a[0] + u[0] * s, e.a[1] + u[1] * s]; let t = 0;
        /* clau geomètrica i estable: nivell, cel·les i extrems arrodonits al mm (no depèn de l'ordre dels vèrtexs) */
        const push = (s0, s1, r) => { if (s1 - s0 < 1e-4) return; if (r != null && r < e.c) return; const A = P(s0), B = P(s1), k = q => Math.round(q[0] * 1000) + ',' + Math.round(q[1] * 1000), ends = [k(A), k(B)].sort().join('_');
          const base = L.id + ':' + (r == null ? e.c + ':x' : e.c + '-' + r) + ':' + ends; cnt[base] = (cnt[base] || 0) + 1; segs.push({ key: base + (cnt[base] > 1 ? '#' + cnt[base] : ''), lv: L.id, a: A, b: B, l: e.c, r }); };
        for (const [lo, hi, r] of iv) { if (lo > t) push(t, lo, null); push(Math.max(lo, t), hi, r); t = Math.max(t, hi); }
        if (t < len) push(t, len, null);
      }
    }
    return segs;
  }
  /* mur d'una cara: gruix i desplaçament de l'eix respecte al límit (positiu = cap a l'espai de l'esquerra, s.l)
     per defecte: envà centrat (0) i façana cap a fora (−t/2). bm.fo[key] = { t, off, place } ho canvia. */
  function wallOf(bm, s) {
    const fo = bm.fo[s.key] || {}, ext = s.r == null, ty = ext ? bm.ft.ext : bm.ft.int, t = +fo.t > 0 ? +fo.t : ty.t;
    /* posició per defecte del tipus (v0.72): façana 'out' | 'c' | 'in'; envà 'c' | 'l' | 'r' */
    const dp = ty.place || (ext ? 'out' : 'c'); let off = dp === 'in' || dp === 'l' ? t / 2 : dp === 'out' || dp === 'r' ? -t / 2 : 0;
    if (fo.place === 'in') off = t / 2; else if (fo.place === 'out') off = -t / 2; else if (fo.place === 'c') off = 0;
    else if (fo.place === 'r') off = -t / 2; else if (fo.place === 'l') off = t / 2;
    if (fo.off != null && isFinite(+fo.off) && fo.place == null) off = +fo.off;
    return { t, off, open: !!fo.open };
  }
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  /* quadre de superfícies: útil per espai (àrea − part dels murs que hi entra), construïda per nivell */
  function areaTable(bm, levels) {
    const segs = topology(bm, levels), rows = [], lvs = [], fns = new Map(), L = floorLevels(levels);
    const intr = new Map();
    for (const s of segs) { const w = wallOf(bm, s); if (w.open) continue; const len = Math.hypot(s.b[0] - s.a[0], s.b[1] - s.a[1]), k = s.lv + ':';
      intr.set(k + s.l, (intr.get(k + s.l) || 0) + len * clamp(w.off + w.t / 2, 0, w.t)); if (s.r != null) intr.set(k + s.r, (intr.get(k + s.r) || 0) + len * clamp(w.t / 2 - w.off, 0, w.t)); }
    for (const l of L) {
      const cs = bm.cells.filter(c => c.lv === l.id); if (!cs.length) continue; let util = 0;
      for (const c of cs) { const A = cellArea(c), u = Math.max(0, A - (intr.get(l.id + ':' + c.id) || 0)), r = bm.prog.rows.find(x => x.id === c.prog);
        rows.push({ lv: l.id, lvName: l.name, cell: c.id, name: c.name, fn: c.fn || '', area: A, util: u, target: r && r.area || null, dev: r && r.area ? (u - r.area) / r.area : null }); util += u;
        const f = c.fn || '—'; fns.set(f, (fns.get(f) || 0) + u); }
      /* construïda: espais que neixen al nivell + la part exterior dels murs de façana */
      const bands = [];
      for (const s of segs) { if (s.lv !== l.id || s.r != null || !cs.some(c => c.id === s.l)) continue; const w = wallOf(bm, s); if (w.open) continue; const out = clamp(w.t / 2 - w.off, 0, w.t); if (out < 1e-6) continue;
        const d = [s.b[0] - s.a[0], s.b[1] - s.a[1]], len = Math.hypot(d[0], d[1]) || 1, u = [d[0] / len, d[1] / len], n = [u[1], -u[0]], a = [s.a[0] - u[0] * out, s.a[1] - u[1] * out], b = [s.b[0] + u[0] * out, s.b[1] + u[1] * out];
        bands.push([[a[0], a[1]], [b[0], b[1]], [b[0] + n[0] * out, b[1] + n[1] * out], [a[0] + n[0] * out, a[1] + n[1] * out]]); }
      const constr = mpArea(unionAll(cs.map(cellMP).concat(bands.map(r => [ccw(r)]))));
      lvs.push({ lv: l.id, name: l.name, util, constr, n: cs.length });
    }
    const tot = { util: lvs.reduce((s, x) => s + x.util, 0), constr: lvs.reduce((s, x) => s + x.constr, 0) };
    return { rows, levels: lvs, fns: [...fns].map(([fn, util]) => ({ fn, util })).sort((a, b) => b.util - a.util), tot };
  }
  /* zona de forjat a un nivell: cel·les que hi neixen + cel·les que hi acaben */
  function slabRegion(bm, lvId, levels) {
    const parts = [];
    for (const c of bm.cells) { const t = cellTop(c, levels); if (c.lv === lvId || (t && t.id === lvId)) parts.push(cellMP(c)); }
    return parts.length ? unionAll(parts) : [];
  }

  /* ---------- adaptació a coberta ----------
     plans z = a·x + b·y + c (cara inferior de la coberta); la superfície és el mínim dels plans
     (cobertes convexes: a dues aigües, a quatre, d'un pendent). Retorna peces amb el seu pla. */
  const planeZ = (pl, p) => pl.a * p[0] + pl.b * p[1] + pl.c;
  function halfPlane(n, k, R) { /* {p : n·p <= k} dins un quadrat de costat 2R */
    const L = Math.hypot(n[0], n[1]); if (L < 1e-12) return k >= 0 ? [[-R, -R], [R, -R], [R, R], [-R, R]] : null;
    const u = [n[0] / L, n[1] / L], t = [-u[1], u[0]], o = [u[0] * k / L, u[1] * k / L];
    const P = (s, w) => [o[0] + t[0] * s + u[0] * w, o[1] + t[1] * s + u[1] * w];
    return [P(-R, -2 * R), P(R, -2 * R), P(R, 0), P(-R, 0)];
  }
  function roofPieces(mp, planes) {
    mp = norm(mp); if (!planes || !planes.length) return pieces(mp).map(p => Object.assign(p, { plane: null }));
    const b = bbox(mp), R = 4 * (Math.abs(b[0]) + Math.abs(b[1]) + Math.abs(b[2]) + Math.abs(b[3]) + 10), out = [];
    planes.forEach((pi, i) => {
      let reg = mp;
      for (let j = 0; j < planes.length && reg.length; j++) { if (j === i) continue; const pj = planes[j];
        /* pi(p) <= pj(p)  ⇔  (ai−aj)x + (bi−bj)y <= cj − ci  (empat: guanya l'índex menor) */
        const hp = halfPlane([pi.a - pj.a, pi.b - pj.b], pj.c - pi.c + (j < i ? -1e-9 : 1e-9), R); if (!hp) { reg = []; break; } reg = inter(reg, [hp]); }
      for (const pc of pieces(reg)) out.push(Object.assign(pc, { plane: pi }));
    });
    return out;
  }
  function planeFromFace(n, p) { if (Math.abs(n[2]) < 1e-6) return null; return { a: -n[0] / n[2], b: -n[1] / n[2], c: p[2] + (n[0] * p[0] + n[1] * p[1]) / n[2] }; }
  /* volum d'una cel·la entre z0 i el pla (o z1 si no n'hi ha); l'alçada mitjana d'un pla sobre un polígon és la del centroide */
  function pieceVolume(pc, z0, z1) { const A = mpArea([pc.outer].concat(pc.holes)); if (!pc.plane) return A * (z1 - z0); const c = centroid(pc.outer); return A * Math.max(0, planeZ(pc.plane, c) - z0); }

  /* ---------- programa de necessitats ---------- */
  function parseCSV(text) {
    text = String(text || '').replace(/^﻿/, ''); const lines = text.split(/\r?\n/).filter(l => l.trim()); if (!lines.length) return [];
    const h = lines[0], cnt = ch => (h.match(new RegExp('\\' + ch, 'g')) || []).length;
    const del = cnt('\t') > 0 ? '\t' : cnt(';') >= cnt(',') ? ';' : ',';
    const split = l => { const o = []; let cur = '', q = false; for (let i = 0; i < l.length; i++) { const ch = l[i]; if (q) { if (ch === '"' && l[i + 1] === '"') { cur += '"'; i++; } else if (ch === '"') q = false; else cur += ch; } else if (ch === '"') q = true; else if (ch === del) { o.push(cur.trim()); cur = ''; } else cur += ch; } o.push(cur.trim()); return o; };
    const H = split(h).map(x => x.toLowerCase());
    const col = re => H.findIndex(x => re.test(x));
    const ix = { name: col(/^(nom|nombre|name|espai|espacio|space|estancia|local)/), fn: col(/(funci|uso|^ús|^us$|use|tipus|tipo|type|categ)/), area: col(/(sup|m2|m²|area|àrea)/), vol: col(/(vol|m3|m³)/), lv: col(/(niv|planta|level|floor|pis)/), qty: col(/(quant|cant|qty|unit|^n$|^n[uú]m|^nº)/), adj: col(/(adjac|contig|ady|connect)/), near: col(/(prop|cerca|near|proxim|pròxim)/), far: col(/(lluny|lejos|far|allun|alej)/) };
    if (ix.name < 0) ix.name = 0;
    const num = v => { if (v == null || v === '') return null; const s = String(v).replace(/\s/g, ''); const n = parseFloat(del !== ',' && /^\d{1,3}(\.\d{3})+(,\d+)?$/.test(s) ? s.replace(/\./g, '').replace(',', '.') : s.replace(',', '.')); return isFinite(n) ? n : null; };
    const list = v => v ? String(v).split(/[|/+]/).map(x => x.trim()).filter(Boolean) : [];
    const rows = []; let id = 1;
    for (const l of lines.slice(1)) {
      const c = split(l), g = k => ix[k] >= 0 ? c[ix[k]] : '';
      const name = g('name'); if (!name) continue;
      const q = Math.max(1, Math.round(num(g('qty')) || 1));
      for (let k = 0; k < q; k++) rows.push({ id: id++, name: q > 1 ? name + ' ' + (k + 1) : name, base: name, fn: g('fn') || name, area: num(g('area')), vol: num(g('vol')), lv: g('lv') || '', adj: list(g('adj')), near: list(g('near')), far: list(g('far')) });
    }
    for (const r of rows) if (r.area == null && r.vol != null) r.area = r.vol / 2.7;
    return rows;
  }
  function graph(rows) {
    const nodes = rows.map(r => ({ id: r.id, name: r.name, fn: r.fn, area: r.area || 10, lv: r.lv }));
    const low = s => String(s).toLowerCase(), links = [], seen = new Set();
    const match = (tok) => rows.filter(r => low(r.name) === low(tok) || low(r.base) === low(tok) || low(r.fn) === low(tok));
    for (const r of rows) for (const [k, w] of [['adj', 3], ['near', 1], ['far', -2]]) for (const tok of r[k]) for (const t of match(tok)) {
      if (t.id === r.id) continue; const key = Math.min(r.id, t.id) + '-' + Math.max(r.id, t.id) + k; if (seen.has(key)) continue; seen.add(key); links.push({ s: r.id, t: t.id, w, k });
    }
    return { nodes, links };
  }
  /* diagrama de bombolles: força determinista */
  function bubbles(g, iters) {
    const N = g.nodes.length, P = new Map(), rad = n => Math.sqrt(n.area / Math.PI);
    g.nodes.forEach((n, i) => { const a = 2 * Math.PI * i / Math.max(1, N), R = 2 + N * 0.6; P.set(n.id, [Math.cos(a) * R, Math.sin(a) * R]); });
    for (let it = 0; it < (iters || 300); it++) {
      const F = new Map(g.nodes.map(n => [n.id, [0, 0]])), k = 1 - it / (iters || 300);
      for (let i = 0; i < N; i++) for (let j = i + 1; j < N; j++) {
        const A = g.nodes[i], B = g.nodes[j], p = P.get(A.id), q = P.get(B.id), dx = q[0] - p[0], dy = q[1] - p[1], d = Math.hypot(dx, dy) || 1e-3, min = rad(A) + rad(B) + 0.3;
        if (d < min) { const f = (min - d) * 0.5; F.get(A.id)[0] -= dx / d * f; F.get(A.id)[1] -= dy / d * f; F.get(B.id)[0] += dx / d * f; F.get(B.id)[1] += dy / d * f; }
      }
      for (const l of g.links) {
        const p = P.get(l.s), q = P.get(l.t); if (!p || !q) continue; const A = g.nodes.find(n => n.id === l.s), B = g.nodes.find(n => n.id === l.t);
        const dx = q[0] - p[0], dy = q[1] - p[1], d = Math.hypot(dx, dy) || 1e-3, want = l.w > 0 ? rad(A) + rad(B) + 0.3 : (rad(A) + rad(B)) * 3;
        const f = (d - want) * 0.05 * Math.abs(l.w) * (l.w > 0 ? 1 : d < want ? 1 : 0);
        F.get(l.s)[0] += dx / d * f; F.get(l.s)[1] += dy / d * f; F.get(l.t)[0] -= dx / d * f; F.get(l.t)[1] -= dy / d * f;
      }
      for (const n of g.nodes) { const p = P.get(n.id), f = F.get(n.id); f[0] -= p[0] * 0.01; f[1] -= p[1] * 0.01; p[0] += f[0] * (0.3 + 0.7 * k); p[1] += f[1] * (0.3 + 0.7 * k); }
    }
    return P;
  }
  /* ordre seguint el graf: comença pel node més connectat i segueix veïns per pes */
  function graphOrder(g, ids) {
    const set = new Set(ids), deg = new Map(ids.map(i => [i, 0]));
    for (const l of g.links) if (l.w > 0 && set.has(l.s) && set.has(l.t)) { deg.set(l.s, deg.get(l.s) + l.w); deg.set(l.t, deg.get(l.t) + l.w); }
    const out = [], left = new Set(ids);
    while (left.size) {
      let cur = [...left].sort((a, b) => deg.get(b) - deg.get(a))[0];
      const q = [cur];
      while (q.length) { const x = q.shift(); if (!left.has(x)) continue; left.delete(x); out.push(x); const nb = g.links.filter(l => l.w > 0 && (l.s === x || l.t === x)).sort((a, b) => b.w - a.w).map(l => l.s === x ? l.t : l.s).filter(y => left.has(y)); q.push(...nb); }
    }
    return out;
  }
  /* esbós d'espais: treemap per bisecció dins la regió, talls ajustats als eixos */
  function sketch(region, items, ang, axes, snapTol) {
    const reg = norm(region).filter(r => area(r) > 0); if (!reg.length || !items.length) return [];
    const regL = norm(region).map(r => r.map(p => rot(p, -ang))), b = bbox(regL.filter(r => area(r) > 0)), tol = snapTol == null ? 0.6 : snapTol;
    const ax = { x: [], y: [] }; for (const a of axes || []) { const p = rot(a.a, -ang), q = rot(a.b, -ang); if (Math.abs(p[0] - q[0]) < 1e-3) ax.x.push(p[0]); else if (Math.abs(p[1] - q[1]) < 1e-3) ax.y.push(p[1]); }
    const snap = (v, lst, lo, hi) => { let best = v, bd = tol; for (const s of lst) { const dd = Math.abs(s - v); if (dd < bd && s > lo + 0.5 && s < hi - 0.5) { bd = dd; best = s; } } return best; };
    const R = (x0, y0, x1, y1) => [[x0, y0], [x1, y0], [x1, y1], [x0, y1]], A = (x0, y0, x1, y1) => mpArea(inter(regL, [R(x0, y0, x1, y1)])), out = [];
    const rec = (its, x0, y0, x1, y1) => {
      if (its.length === 1) {
        /* totes les peces de la intersecció: la més gran és l'espai, la resta queda lliure */
        const P = pieces(inter(regL, [R(x0, y0, x1, y1)])).map(pc => ({ outer: pc.outer.map(p => rot(p, ang)), holes: pc.holes.map(h => h.map(p => rot(p, ang))) }));
        P.forEach((pc, k) => out.push({ item: k === 0 ? its[0] : null, outer: pc.outer, holes: pc.holes })); return;
      }
      const tot = its.reduce((s, i) => s + i.area, 0); let acc = 0, best = 1, bd = Infinity;
      for (let i = 0; i < its.length - 1; i++) { acc += its[i].area; const dd = Math.abs(acc - tot / 2); if (dd < bd) { bd = dd; best = i + 1; } }
      const L = its.slice(0, best), Rr = its.slice(best), fa = L.reduce((s, i) => s + i.area, 0) / tot, all = A(x0, y0, x1, y1), vert = x1 - x0 >= y1 - y0;
      /* el tall es busca per bisecció sobre l'àrea real (regió ∩ rectangle), no sobre el rectangle */
      let lo = vert ? x0 : y0, hi = vert ? x1 : y1;
      for (let it = 0; it < 24 && all > 0; it++) { const m = (lo + hi) / 2, a = vert ? A(x0, y0, m, y1) : A(x0, y0, x1, m); if (a / all < fa) lo = m; else hi = m; }
      const m0 = (lo + hi) / 2;
      if (vert) { const xm = snap(m0, ax.x, x0, x1); rec(L, x0, y0, xm, y1); rec(Rr, xm, y0, x1, y1); }
      else { const ym = snap(m0, ax.y, y0, y1); rec(L, x0, y0, x1, ym); rec(Rr, x0, ym, x1, y1); }
    };
    rec(items, b[0], b[1], b[2], b[3]);
    return out;
  }
  function progCompare(bm) {
    return bm.prog.rows.map(r => {
      const cs = bm.cells.filter(c => c.prog === r.id), real = cs.reduce((s, c) => s + cellArea(c), 0);
      return { row: r, cells: cs.map(c => c.id), real, dev: r.area ? (real - r.area) / r.area : null };
    });
  }

  /* ---------- avaluació ---------- */
  function evaluate(bm, levels, grids) {
    const out = [], add = (lvl, code, msg, ids) => out.push({ lvl, code, msg, ids: ids || [] }), F = floorLevels(levels), fmt = v => (Math.round(v * 100) / 100).toLocaleString('ca');
    const siteA = bm.site.pts ? Math.abs(area(bm.site.pts)) : 0;
    if (!siteA) add('warn', 'site', 'Falta la parcel·la: sense parcel·la no es poden comprovar ocupació ni edificabilitat.');
    let sostre = 0; const envA = {};
    for (const l of F) { envA[l.id] = mpArea(envOf(bm, l.id)); sostre += envA[l.id]; }
    if (siteA && bm.urb.edif > 0) { const mx = bm.urb.edif * siteA; add(sostre > mx + 0.01 ? 'err' : 'ok', 'edif', 'Sostre de l’envolvent ' + fmt(sostre) + ' m² · màxim ' + fmt(mx) + ' m² (' + fmt(bm.urb.edif) + ' m²st/m²s)'); }
    if (siteA && bm.urb.ocup > 0 && bm.urb.ocup < 1 && F.length) { const oc = mpArea(unionAll(F.map(l => envOf(bm, l.id)))) / siteA; add(oc > bm.urb.ocup + 1e-4 ? 'err' : 'ok', 'ocup', 'Ocupació ' + fmt(oc * 100) + ' % · màxim ' + fmt(bm.urb.ocup * 100) + ' %'); }
    if (bm.urb.amr > 0) {
      const used = F.filter(l => envA[l.id] > 0.01 || cellsAt(bm, l.id, levels).length);
      let top = 0; for (const l of used) { const n = nextLv(levels, l.id); top = Math.max(top, n ? n.elev : l.elev + (+bm.str.h || 3)); }
      for (const c of bm.cells) { const t = cellTop(c, levels); if (t) top = Math.max(top, t.elev); }
      if (used.length) add(top > bm.urb.amr + 1e-6 ? 'err' : 'ok', 'amr', 'Alçada ' + fmt(top) + ' m · AMR ' + fmt(bm.urb.amr) + ' m');
    }
    for (const c of bm.cells) {
      for (const lid of cellSpan(c, levels)) { const e = envOf(bm, lid); if (!e.length) continue; const fora = mpArea(diff(cellMP(c), e)); if (fora > 0.05) { add('err', 'fora', '«' + c.name + '» surt de l’envolvent (' + fmt(fora) + ' m²) al nivell ' + (lvById(levels, lid) || {}).name, [c.id]); break; } }
    }
    for (const l of F) { const cs = cellsAt(bm, l.id, levels); for (let i = 0; i < cs.length; i++) for (let j = i + 1; j < cs.length; j++) { const a = mpArea(inter(cellMP(cs[i]), cellMP(cs[j]))); if (a > 0.01) add('err', 'solap', '«' + cs[i].name + '» i «' + cs[j].name + '» se solapen ' + fmt(a) + ' m²', [cs[i].id, cs[j].id]); } }
    if (bm.prog.rows.length) {
      const segs = topology(bm, levels);
      for (const p of progCompare(bm)) {
        if (!p.cells.length) { add('warn', 'prog', 'Programa: «' + p.row.name + '» sense espai assignat', []); continue; }
        if (p.dev != null && Math.abs(p.dev) > 0.15) add('warn', 'dev', 'Programa: «' + p.row.name + '» ' + fmt(p.real) + ' m² (objectiu ' + fmt(p.row.area) + ', ' + (p.dev > 0 ? '+' : '') + fmt(p.dev * 100) + ' %)', p.cells);
      }
      const g = graph(bm.prog.rows), cellOf = id => bm.cells.filter(c => c.prog === id).map(c => c.id);
      for (const l of g.links) {
        if (l.k !== 'adj') continue; const A = cellOf(l.s), B = cellOf(l.t); if (!A.length || !B.length) continue;
        const ok = segs.some(s => s.r != null && ((A.includes(s.l) && B.includes(s.r)) || (A.includes(s.r) && B.includes(s.l))));
        if (!ok) add('warn', 'adj', 'Programa: «' + bm.prog.rows.find(r => r.id === l.s).name + '» hauria de ser contigu a «' + bm.prog.rows.find(r => r.id === l.t).name + '»', A.concat(B));
      }
    }
    if (grids && grids.length && bm.cells.length) {
      let off = 0; const offC = [];
      for (const c of bm.cells) { const r = c.pts; let n = 0; for (let i = 0; i < r.length; i++) { const a = r[i], b = r[(i + 1) % r.length]; if (!grids.some(g => distLine(a, g.a, g.b) < 0.02 && distLine(b, g.a, g.b) < 0.02)) n++; } if (n) { off += n; offC.push(c.id); } }
      if (off) add('info', 'grid', off + ' arestes d’espai fora dels eixos', offC);
    }
    return out;
  }
  function distLine(p, a, b) { const d = [b[0] - a[0], b[1] - a[1]], L = Math.hypot(d[0], d[1]) || 1; return Math.abs((p[0] - a[0]) * d[1] - (p[1] - a[1]) * d[0]) / L; }
  function projLine(p, a, b) { const d = [b[0] - a[0], b[1] - a[1]], L2 = d[0] * d[0] + d[1] * d[1] || 1, t = ((p[0] - a[0]) * d[0] + (p[1] - a[1]) * d[1]) / L2; return [a[0] + d[0] * t, a[1] + d[1] * t]; }
  function lineLine(a, b, c, d) { const r = [b[0] - a[0], b[1] - a[1]], s = [d[0] - c[0], d[1] - c[1]], den = r[0] * s[1] - r[1] * s[0]; if (Math.abs(den) < 1e-9) return null; const t = ((c[0] - a[0]) * s[1] - (c[1] - a[1]) * s[0]) / den; return [a[0] + r[0] * t, a[1] + r[1] * t]; }
  /* ajusta els vèrtexs de les cel·les als eixos propers (i a les seves interseccions) */
  function snapToGrids(bm, grids, tol, ids) {
    let n = 0;
    const f = p => { const near = grids.map(g => ({ g, d: distLine(p, g.a, g.b) })).filter(x => x.d < tol && x.d > 1e-7).sort((x, y) => x.d - y.d); const on = grids.filter(g => distLine(p, g.a, g.b) <= 1e-7);
      const all = on.concat(near.map(x => x.g)); if (!near.length) return p;
      if (all.length >= 2) { const q = lineLine(all[0].a, all[0].b, all[1].a, all[1].b); if (q && d2(q, p) < tol * 1.5) { n++; return q; } }
      n++; return projLine(p, near[0].g.a, near[0].g.b); };
    for (const c of bm.cells) { if (ids && !ids.includes(c.id)) continue; c.pts = ccw(cleanRing(c.pts.map(f))); c.holes = (c.holes || []).map(h => cw(cleanRing(h.map(f)))); }
    return n;
  }

  return { SC, area, mpArea, ccw, cw, cleanRing, union, unionAll, diff, inter, offset, pieces, pip, centroid, bbox, rot,
    newBM, fixBM, principalAngle, buildable, levelsFrom, gridsFrom, parseGML, parseUrbJSON,
    sortLv, nextLv, cellTop, cellSpan, cellsAt, floorLevels, envDefault, envOf, envOp,
    cellMP, cellArea, newCell, cellAdd, roofPieces, planeFromFace, planeZ, pieceVolume, splitMP, cellsSplit, cellsMerge, cellDouble, topology, slabRegion, wallOf, areaTable,
    parseCSV, graph, bubbles, graphOrder, sketch, progCompare, evaluate, snapToGrids, distLine };
})();
if (typeof module !== 'undefined') module.exports = BM;
