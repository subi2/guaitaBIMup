/* ============================================================
   v0.61 · PROJECTE (B-model): la base del model.
   Tres entrades combinables sobre el mateix model S.model.bm:
   estructurador (parcel·la, urbanisme, nivells, eixos), envolvent i espais.
   La geometria del B-model és 2D per nivell (src/bm-core.js, Clipper2).
   ============================================================ */
const gBM = new THREE.Group(); gBM.name = 'bmodel'; scene.add(gBM);
const BMCOL = { site: 0x00E5FF, build: 0xD7F74A, env: 0xFFE100, cell: 0xFF2DCB };
const matBmSite = new THREE.LineDashedMaterial({ color: BMCOL.site, dashSize: 0.6, gapSize: 0.3, depthTest: false, transparent: true });
const matBmBuild = new THREE.LineBasicMaterial({ color: BMCOL.build, depthTest: false, transparent: true });
function bmEnsure() { if (!S.model.bm) S.model.bm = BM.newBM(); else BM.fixBM(S.model.bm); return S.model.bm; }
const bmLv = () => S.model.levels;
const bmArea = v => fmt(v, 2) + ' m²';

/* ---------- sincronització (cada refreshAll) ---------- */
let BM_ENV_SIG = '';
function bmSync() {
  if (!S.model) return; const bm = bmEnsure();
  /* v0.62 · l'envolvent automàtica es recalcula quan canvien parcel·la, urbanisme o nivells */
  const sig = JSON.stringify([bm.site.pts, bm.site.front, bm.urb, bm.str.h, S.model.levels.map(l => [l.id, l.elev, l.role])]);
  if (sig !== BM_ENV_SIG || !Object.keys(bm.env).length) { BM_ENV_SIG = sig; bm.env = bm.site.pts ? BM.envDefault(bm, bmLv()) : {}; }
  for (const k of Object.keys(bm.envMan || {})) if (!S.model.levels.some(l => String(l.id) === String(k))) delete bm.envMan[k];
  /* espais amb nivells que ja no existeixen o amb el cap per sota de la base */
  const LV = S.model.levels;
  bm.cells = bm.cells.filter(c => LV.some(l => l.id === c.lv));
  for (const c of bm.cells) if (c.lvTop != null) { const b = LV.find(l => l.id === c.lv), t = LV.find(l => l.id === c.lvTop); if (!t || t.elev <= b.elev + 1e-6) c.lvTop = null; }
  bmGridFollow();
  bmBuildSync();
}
/* v0.66 · els vèrtexs d'espai que són sobre un eix el segueixen quan l'eix es desplaça (paral·lelament) */
let BM_GRID_PREV = null, BM_GRID_MODEL = null;
function bmGridFollow() {
  const cur = new Map(S.model.grids.map(g => [g.id, { a: g.a.slice(), b: g.b.slice() }]));
  if (BM_GRID_MODEL !== S.model || !BM_GRID_PREV) { BM_GRID_PREV = cur; BM_GRID_MODEL = S.model; return 0; }
  const bm = S.model.bm; let n = 0;
  for (const [id, g] of cur) {
    const o = BM_GRID_PREV.get(id); if (!o || (Math.hypot(o.a[0] - g.a[0], o.a[1] - g.a[1]) < 1e-9 && Math.hypot(o.b[0] - g.b[0], o.b[1] - g.b[1]) < 1e-9)) continue;
    const d0 = [o.b[0] - o.a[0], o.b[1] - o.a[1]], d1 = [g.b[0] - g.a[0], g.b[1] - g.a[1]], L0 = Math.hypot(d0[0], d0[1]), L1 = Math.hypot(d1[0], d1[1]); if (L0 < 1e-9 || L1 < 1e-9) continue;
    if (Math.abs(d0[0] * d1[1] - d0[1] * d1[0]) / (L0 * L1) > 1e-6) continue; /* només desplaçaments paral·lels */
    const nn = [-d0[1] / L0, d0[0] / L0], off = (g.a[0] - o.a[0]) * nn[0] + (g.a[1] - o.a[1]) * nn[1]; if (Math.abs(off) < 1e-9) continue;
    const mv = r => r.map(p => BM.distLine(p, o.a, o.b) < 1e-3 ? (n++, [p[0] + nn[0] * off, p[1] + nn[1] * off]) : p);
    for (const c of bm.cells) { c.pts = BM.ccw(mv(c.pts)); c.holes = (c.holes || []).map(h => BM.cw(mv(h))); }
  }
  BM_GRID_PREV = cur; return n;
}

/* ---------- representació ---------- */
function bmRing3(r, z, mat) {
  const pts = r.map(p => new THREE.Vector3(p[0], p[1], z)); pts.push(pts[0].clone());
  const l = new THREE.Line(new THREE.BufferGeometry().setFromPoints(pts), mat); l.computeLineDistances(); l.renderOrder = 5; gBM.add(l); return l;
}
const matBmEnv = new THREE.MeshBasicMaterial({ color: BMCOL.env, transparent: true, opacity: 0.08, depthWrite: false, side: THREE.DoubleSide });
const matBmEnvL = new THREE.LineBasicMaterial({ color: BMCOL.env, transparent: true, opacity: 0.55 });
/* prisma translúcid d'un multipolígon entre z0 i z1 */
function bmPrism(mp, z0, z1, mat, matL, cellId) {
  for (const pc of BM.pieces(mp)) {
    const sh = new THREE.Shape(pc.outer.map(p => new THREE.Vector2(p[0], p[1])));
    for (const h of pc.holes) sh.holes.push(new THREE.Path(h.map(p => new THREE.Vector2(p[0], p[1]))));
    const g = new THREE.ExtrudeGeometry(sh, { depth: Math.max(0.01, z1 - z0), bevelEnabled: false }); g.translate(0, 0, z0);
    const m = new THREE.Mesh(g, mat); m.renderOrder = 2; m.userData.bm = 1; if (cellId != null) m.userData.cell = cellId; gBM.add(m);
    if (matL) { const e = new THREE.LineSegments(new THREE.EdgesGeometry(g, 20), matL); gBM.add(e); }
  }
}
/* caixa del B-model (parcel·la, envolvent i espais) per ajustar la vista */
function bmBox() {
  const bm = S.model && S.model.bm; if (!bm) return null; const rings = [], L = bmLv(); let z1 = 0;
  if (bm.site.pts) rings.push(bm.site.pts);
  for (const l of BM.floorLevels(L)) { const e = BM.envOf(bm, l.id); if (e.length) { rings.push(...e); z1 = Math.max(z1, bmLvTop(l)); } }
  for (const c of bm.cells) { rings.push(c.pts); z1 = Math.max(z1, bmCellZ(c)[1]); }
  if (!rings.length) return null; const b = BM.bbox(rings); return { min: [b[0], b[1], 0], max: [b[2], b[3], Math.max(z1, 0.1)] };
}
function bmLvTop(l) { const n = BM.nextLv(bmLv(), l.id); return n ? n.elev : l.elev + (+S.model.bm.str.h || 3); }
let BM_EVAL = null, BM_ROOFS = null, BM_FNS = null;
function bmRender() {
  disposeGroup(gBM); BM_EVAL = null; BM_ROOFS = null; BM_FNS = null; const bm = S.model && S.model.bm; if (!bm || S.show.bm === false) return;
  if (bm.site.pts && bm.site.pts.length > 2) {
    bmRing3(bm.site.pts, 0.01, matBmSite);
    for (const r of BM.buildable(bm.site.pts, bm.urb, bm.site.front)) bmRing3(r, 0.02, matBmBuild);
  }
  if (S.show.bmEnv !== false) for (const l of BM.floorLevels(bmLv())) { if (l.hidden) continue; const mp = BM.envOf(bm, l.id); if (mp.length) bmPrism(mp, l.elev, bmLvTop(l), matBmEnv, matBmEnvL); }
  BM_ERR = new Set(); try { for (const x of bmEvaluate()) if (x.lvl === 'err') x.ids.forEach(id => BM_ERR.add(id)); } catch (e) { }
  if (S.show.bmCells !== false) for (const c of bm.cells) bmRenderCell(c);
  bmWallPreview(bm);
  if (typeof LABELS !== 'undefined') { const box = $('labels'); box.querySelectorAll('.bmlab').forEach(x => x.remove()); LABELS = LABELS.filter(x => !x.el.classList.contains('bmlab')); bmLabels(); }
}
let BM_ERR = new Set();

/* ---------- espais (v0.63) ---------- */
S.bmSel = new Set();
const BM_FN_COLS = ['#D7F74A', '#FF2DCB', '#00E5FF', '#FFE100', '#FF8A3D', '#8C7CFF', '#3DDC97', '#FF5E7A', '#5EB1FF', '#C9A26B'];
/* colors per funció: per ordre d'aparició al programa i als espais (sense col·lisions fins a 10 funcions) */
function bmFnColor(fn) {
  const bm = S.model && S.model.bm, k = String(fn || '—').toLowerCase();
  if (bm) { if (!BM_FNS) { BM_FNS = new Map(); for (const x of bm.prog.rows.map(r => r.fn || r.name).concat(bm.cells.map(c => c.fn || c.name))) { const t = String(x || '—').toLowerCase(); if (!BM_FNS.has(t)) BM_FNS.set(t, BM_FNS.size); } } const i = BM_FNS.get(k); if (i != null) return BM_FN_COLS[i % BM_FN_COLS.length]; }
  let h = 0; for (const ch of k) h = (h * 31 + ch.charCodeAt(0)) >>> 0; return BM_FN_COLS[h % BM_FN_COLS.length];
}
const BM_MATS = new Map(), matBmErr = new THREE.LineBasicMaterial({ color: 0xFF5E5E });
function bmCellMat(col, sel) { const k = col + sel; if (!BM_MATS.has(k)) BM_MATS.set(k, [new THREE.MeshBasicMaterial({ color: col, transparent: true, opacity: sel ? 0.55 : 0.28, depthWrite: false, side: THREE.DoubleSide }), new THREE.LineBasicMaterial({ color: sel ? 0xffffff : col, transparent: true, opacity: sel ? 1 : 0.8 })]); return BM_MATS.get(k); }
function bmCellZ(c) { const L = bmLv(), b = L.find(l => l.id === c.lv), t = BM.cellTop(c, L); const z0 = b ? b.elev : 0; return [z0, t ? t.elev : z0 + (+S.model.bm.str.h || 3)]; }
/* plans de la cara inferior de les cobertes que neixen al nivell de cap de la cel·la */
function bmRoofCollect() { /* plans per nivell, un cop per refresc */
  const m = new Map();
  eachContainer(S.model.root, [0, 0, 0], (cc, off) => { for (const g of cc.groups.values()) { if (!g.par || g.par.type !== 'roof') continue;
    const o = V.add(off, g.t || [0, 0, 0]), out = m.get(g.par.lv) || []; m.set(g.par.lv, out);
    for (const f of g.faces.values()) { if (f.n[2] > -0.05) continue; const p = V.add(g.verts.get(f.loop[0]).p, o), pl = BM.planeFromFace(f.n, p); if (pl && !out.some(q => Math.abs(q.a - pl.a) < 1e-6 && Math.abs(q.b - pl.b) < 1e-6 && Math.abs(q.c - pl.c) < 1e-4)) out.push(pl); } } });
  return m;
}
function bmRoofPlanes(c) { const t = BM.cellTop(c, bmLv()); if (!t) return []; if (!BM_ROOFS) BM_ROOFS = bmRoofCollect(); return BM_ROOFS.get(t.id) || []; }
function bmCellPieces(c) { return BM.roofPieces(BM.cellMP(c), bmRoofPlanes(c)); }
function bmCellVolume(c) { const [z0, z1] = bmCellZ(c); return bmCellPieces(c).reduce((s, p) => s + BM.pieceVolume(p, z0, z1), 0); }
function bmRenderCell(c) {
  const [z0, z1] = bmCellZ(c), sel = S.bmSel.has(c.id), [m, ml0] = bmCellMat(bmFnColor(c.fn || c.name), sel), g = 0.03, ml = BM_ERR.has(c.id) && !sel ? matBmErr : ml0;
  for (const pc of bmCellPieces(c)) {
    if (!pc.plane) { bmPrism([pc.outer].concat(pc.holes), z0 + g, z1 - g, m, ml, c.id); continue; }
    /* prisma amb la tapa sobre el pla de la coberta */
    const zt = p => Math.max(z0 + 2 * g, BM.planeZ(pc.plane, p) - g), pos = [], add = (a, b, cc) => pos.push(...a, ...b, ...cc);
    const sh = new THREE.Shape(pc.outer.map(p => new THREE.Vector2(p[0], p[1]))); for (const h of pc.holes) sh.holes.push(new THREE.Path(h.map(p => new THREE.Vector2(p[0], p[1]))));
    const tg = new THREE.ShapeGeometry(sh), tp = tg.attributes.position, idx = tg.index ? tg.index.array : [...Array(tp.count).keys()];
    for (let i = 0; i < idx.length; i += 3) { const P = [0, 1, 2].map(k => [tp.getX(idx[i + k]), tp.getY(idx[i + k])]); add(...P.map(p => [p[0], p[1], z0 + g])); add(...P.map(p => [p[0], p[1], zt(p)])); }
    tg.dispose();
    for (const ring of [pc.outer].concat(pc.holes)) for (let i = 0; i < ring.length; i++) { const a = ring[i], b = ring[(i + 1) % ring.length]; add([a[0], a[1], z0 + g], [b[0], b[1], z0 + g], [b[0], b[1], zt(b)]); add([a[0], a[1], z0 + g], [b[0], b[1], zt(b)], [a[0], a[1], zt(a)]); }
    const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    const mesh = new THREE.Mesh(geo, m); mesh.renderOrder = 3; mesh.userData.cell = c.id; gBM.add(mesh); gBM.add(new THREE.LineSegments(new THREE.EdgesGeometry(geo, 20), ml));
  }
}
/* v0.67 · selecció d'espais al 3D (quan el clic no toca geometria del model) i etiquetes */
const BM_RAY = new THREE.Raycaster();
function bmPickCell(mx, my) {
  if (!S.model || !S.model.bm || S.show.bm === false || S.show.bmCells === false) return null;
  const r = mouseRay(mx, my); BM_RAY.set(new THREE.Vector3(...r.o), new THREE.Vector3(...r.d));
  const hs = BM_RAY.intersectObjects(gBM.children.filter(o => o.isMesh && o.userData.cell != null), false);
  return hs.length ? hs[0].object.userData.cell : null;
}
function bmSelCell(id, mode) {
  if (mode === 'replace' || !mode) S.bmSel = new Set([id]); else if (S.bmSel.has(id) && mode !== 'add') S.bmSel.delete(id); else S.bmSel.add(id);
  bmRender(); renderTray(); const c = S.model.bm.cells.find(x => x.id === id);
  if (c) $('stHint').textContent = 'Espai «' + c.name + '» · ' + fmt(BM.cellArea(c), 2) + ' m² · doble clic: edita · Supr: esborra';
}
function bmLabels() {
  const bm = S.model && S.model.bm; if (!bm || S.show.bm === false || S.show.bmCells === false || S.show.bmLabels === false) return;
  const L = bmLv(), act = S.level, box = $('labels');
  for (const c of bm.cells) {
    if (!BM.cellSpan(c, L).includes(act)) continue; let p = BM.centroid(c.pts); if (!BM.pip(p, c.pts)) p = bmInnerPoint(c.pts);
    const z = bmCellZ(c)[0] + 0.15, d = el('div', 'lab bmlab' + (S.bmSel.has(c.id) ? ' sel' : ''), esc(c.name) + '<i>' + fmt(BM.cellArea(c), 2) + ' m²</i>');
    box.appendChild(d); LABELS.push({ el: d, p: [p[0], p[1], z] });
  }
  updLabels();
}
function bmInnerPoint(r) { const b = BM.bbox([r]), y = (b[1] + b[3]) / 2, xs = []; for (let i = 0; i < r.length; i++) { const a = r[i], q = r[(i + 1) % r.length]; if ((a[1] > y) !== (q[1] > y)) xs.push(a[0] + (y - a[1]) * (q[0] - a[0]) / (q[1] - a[1])); } xs.sort((u, v) => u - v); return xs.length >= 2 ? [(xs[0] + xs[1]) / 2, y] : r[0]; }
if (typeof rebuildAnnot === 'function') { const _rbA = rebuildAnnot; rebuildAnnot = function () { _rbA.apply(this, arguments); bmLabels(); }; }
function bmSelCells() { const bm = bmEnsure(); return bm.cells.filter(c => S.bmSel.has(c.id)); }
function bmNextName(bm) { let n = bm.cells.length + 1; while (bm.cells.some(c => c.name === 'Espai ' + n)) n++; return 'Espai ' + n; }
/* cara(es) horitzontal(s) seleccionada(es) → espai(s) al nivell de treball, amb encaix */
function bmCellFromSel(keepFace) {
  const bm = bmEnsure(), l = bmActLv(); if (!l) { toast('Tria un nivell de planta com a nivell de treball'); return; }
  const { c, off } = ctxInfo(), fs = [...S.sel.faces].map(id => c.faces.get(id)).filter(f => f && Math.abs(f.n[2]) > 0.99);
  if (!fs.length) { toast('Selecciona una o més cares horitzontals (rectangle, polígon…)'); return; }
  pushUndo(); S.bmSel.clear(); let n = 0;
  for (const f of fs) {
    const P = v => { const p = c.verts.get(v).p; return [p[0] + off[0], p[1] + off[1]]; };
    const cell = BM.newCell(bm, { name: bmNextName(bm), lv: l.id, pts: f.loop.map(P) }); cell.holes = (f.holes || []).map(h => BM.cw(BM.cleanRing(h.map(P))));
    if (BM.cellArea(cell) < 0.01) continue; BM.cellAdd(bm, cell, bmLv()); S.bmSel.add(cell.id); n++;
    if (!keepFace) bmDropFace(c, f);
  }
  clearSel(); refreshAll(); toast(n + (n === 1 ? ' espai creat' : ' espais creats') + ' a ' + l.name + ' (encaix amb els existents)');
}
/* divideix els espais amb les línies seleccionades (rectes esteses dins de cada espai que travessen) */
/* treu la cara convertida i les seves arestes que cap altra cara no fa servir (el dibuix no partirà els espais següents) */
function bmDropFace(c, f) {
  const ids = []; for (const lp of [f.loop].concat(f.holes || [])) for (let i = 0; i < lp.length; i++) { const e = K.edgeBetween(c, lp[i], lp[(i + 1) % lp.length]); if (e) ids.push(e.id); }
  K.removeFace(c, f.id);
  for (const id of ids) { const e = c.edges.get(id); if (!e) continue; let used = false; for (const g of c.faces.values()) for (const lp of [g.loop].concat(g.holes || [])) for (let i = 0; i < lp.length && !used; i++) { const a = lp[i], b = lp[(i + 1) % lp.length]; if ((a === e.a && b === e.b) || (a === e.b && b === e.a)) used = true; } if (!used) K.removeEdge(S.model, c, id); }
  K.cleanupVerts(c);
}
function bmCellsSplitSel() {
  const bm = bmEnsure(), l = bmActLv(); if (!l) return; const { c, off } = ctxInfo(), es = [...S.sel.edges].map(id => c.edges.get(id)).filter(Boolean);
  if (!es.length) { toast('Selecciona una o més línies que travessin els espais'); return; }
  pushUndo(); let n = 0; S.bmSel.clear();
  for (const e of es) { const a = c.verts.get(e.a).p, b = c.verts.get(e.b).p; for (const id of BM.cellsSplit(bm, [a[0] + off[0], a[1] + off[1]], [b[0] + off[0], b[1] + off[1]], bmLv(), l.id)) { S.bmSel.add(id); n++; } }
  refreshAll(); toast(n ? 'Espais dividits: ' + n + ' peces' : 'Cap espai travessat per la línia al nivell ' + l.name);
}
function bmCellsMerge() {
  const bm = bmEnsure(), ids = [...S.bmSel]; if (ids.length < 2) { toast('Selecciona dos o més espais contigus al panell'); return; }
  pushUndo(); const r = BM.cellsMerge(bm, ids); if (!r) { S.undo.pop(); toast('No es poden unir: han de ser contigus i tenir els mateixos nivells'); return; }
  S.bmSel = new Set([r.id]); refreshAll(); toast('Espais units: ' + r.name);
}
function bmCellDouble() {
  const bm = bmEnsure(), cs = bmSelCells(); if (!cs.length) { toast('Selecciona un espai'); return; }
  pushUndo(); const L = bmLv();
  for (const c of cs) { if (c.lvTop != null) { c.lvTop = null; continue; } const n1 = BM.nextLv(L, c.lv), n2 = n1 && BM.nextLv(L, n1.id); if (n2) BM.cellDouble(bm, c.id, n2.id, L); }
  refreshAll(); toast(cs.some(c => c.lvTop != null) ? 'Doble alçada aplicada' : 'Alçada simple');
}
function bmCellsDelete() { const bm = bmEnsure(); if (!S.bmSel.size) return; pushUndo(); bm.cells = bm.cells.filter(c => !S.bmSel.has(c.id)); S.bmSel.clear(); refreshAll(); }
function bmCellEdit(id) {
  const bm = bmEnsure(), c = bm.cells.find(x => x.id === id); if (!c) return; const L = bmLv().slice().sort((a, b) => a.elev - b.elev);
  const lvO = (v, none) => (none ? '<option value="">' + none + '</option>' : '') + L.map(l => '<option value="' + l.id + '"' + (l.id === v ? ' selected' : '') + '>' + esc(l.name) + '</option>').join('');
  const fns = [...new Set(bm.cells.map(x => x.fn).concat(bm.prog.rows.map(r => r.fn)).filter(Boolean))];
  const prog = '<option value="">—</option>' + bm.prog.rows.map(r => '<option value="' + r.id + '"' + (r.id === c.prog ? ' selected' : '') + '>' + esc(r.name) + (r.area ? ' · ' + fmt(r.area, 2) + ' m²' : '') + '</option>').join('');
  dlg('<h3>Espai</h3><label class="bmf"><span>Nom</span><input type="text" id="bcN" value="' + esc(c.name) + '" style="grid-column:2/4"></label><label class="bmf"><span>Funció</span><input type="text" id="bcF" list="bcFl" value="' + esc(c.fn || '') + '" style="grid-column:2/4"><datalist id="bcFl">' + fns.map(f => '<option value="' + esc(f) + '">').join('') + '</datalist></label>' +
    '<label class="bmf"><span>Nivell de base</span><select id="bcL">' + lvO(c.lv) + '</select></label><label class="bmf"><span>Nivell de cap (dobles alçades)</span><select id="bcT">' + lvO(c.lvTop, 'Immediat superior') + '</select></label>' +
    '<label class="bmf"><span>Programa</span><select id="bcP">' + prog + '</select></label>' + kv([['Superfície', bmArea(BM.cellArea(c))], ['Volum', fmt(bmCellVolume(c), 2) + ' m³']]) + '<div class="bmbtns"><button class="btn" id="bcW">Murs de l’espai…</button><button class="btn acc" id="bcOk">Aplica</button></div>');
  $('bcW').onclick = () => bmCellWallsDlg(c.id);
  $('bcOk').onclick = () => {
    const nl = +$('bcL').value, t = $('bcT').value, Lb = bmLv().find(l => l.id === nl), Lt = t === '' ? null : bmLv().find(l => l.id === +t);
    if (Lt && Lt.elev <= Lb.elev + 1e-6) { toast('El nivell de cap ha de ser per sobre del de base'); return; }
    pushUndo(); c.name = $('bcN').value.trim() || c.name; c.fn = $('bcF').value.trim(); c.prog = $('bcP').value ? +$('bcP').value : null;
    if (nl !== c.lv) { bm.cells.splice(bm.cells.indexOf(c), 1); c.lv = nl; c.lvTop = null; BM.cellAdd(bm, c, bmLv()); } /* canvi de nivell: torna a encaixar */
    if (!Lt) c.lvTop = null; else if (Lt.id !== c.lvTop) BM.cellDouble(bm, c.id, Lt.id, bmLv());
    $('dlg').classList.remove('show'); refreshAll(); };
}
function bmCellsTable(bm) {
  const l = bmActLv(), L = bmLv(); if (!l) return '<p class="dim">Tria un nivell de planta.</p>';
  const cs = BM.cellsAt(bm, l.id, L); let tot = 0;
  const rows = cs.map(c => { const a = BM.cellArea(c); tot += a; return '<div class="bmrow' + (S.bmSel.has(c.id) ? ' on' : '') + '" data-c="' + c.id + '" title="Clic: selecciona · Ctrl/Maj+clic: afegeix · Doble clic: edita"><b style="background:' + bmFnColor(c.fn || c.name) + '"></b><span>' + esc(c.name) + (c.fn ? ' <span class="dim">· ' + esc(c.fn) + '</span>' : '') + (c.lvTop != null ? ' <span class="dim">· doble alçada</span>' : '') + (c.lv !== l.id ? ' <span class="dim">(ve de ' + esc((L.find(x => x.id === c.lv) || {}).name || '') + ')</span>' : '') + '</span><em>' + fmt(a, 2) + '</em></div>'; }).join('');
  return '<div class="dim" style="font-size:11px">' + esc(l.name) + ' · ' + cs.length + ' espais · ' + bmArea(tot) + '</div><div class="bmlist">' + (rows || '<p class="dim">Sense espais en aquest nivell. Dibuixa un rectangle o polígon i converteix-lo en espai.</p>') + '</div>';
}

/* ---------- envolvent (v0.62) ---------- */
function bmSelRing() {
  const { c, off } = ctxInfo(); const f = [...S.sel.faces].map(id => c.faces.get(id)).find(f => f && Math.abs(f.n[2]) > 0.99);
  if (!f) return null; const m = [BM.ccw(BM.cleanRing(f.loop.map(v => { const p = c.verts.get(v).p; return [p[0] + off[0], p[1] + off[1]]; })))];
  for (const h of f.holes || []) m.push(BM.cw(BM.cleanRing(h.map(v => { const p = c.verts.get(v).p; return [p[0] + off[0], p[1] + off[1]]; }))));
  return m;
}
function bmActLv() { const l = S.model.levels.find(x => x.id === S.level); return l && l.role !== 'roof' ? l : null; }
function bmEnvOp(op) {
  const bm = bmEnsure(), l = bmActLv(); if (!l) { toast('Tria un nivell de planta (no la coberta) com a nivell de treball'); return; }
  let mp = null; if (op !== 'reset' && op !== 'clear') { mp = bmSelRing(); if (!mp) { toast('Selecciona una cara horitzontal'); return; } }
  pushUndo(); const cur = BM.envOf(bm, l.id);
  const nv = op === 'add' ? BM.union(cur, mp) : op === 'sub' ? BM.diff(cur, mp) : op === 'set' ? BM.unionAll([mp]) : op === 'clear' ? [] : null;
  if (op === 'reset') delete bm.envMan[l.id]; else bm.envMan[l.id] = nv;
  refreshAll(); toast('Envolvent de ' + l.name + ': ' + bmArea(BM.mpArea(BM.envOf(bm, l.id))));
}
function bmEnvCopyUp() {
  const bm = bmEnsure(), l = bmActLv(); if (!l) return; pushUndo(); const src = BM.envOf(bm, l.id);
  for (const u of BM.floorLevels(bmLv())) if (u.elev > l.elev + 1e-6) bm.envMan[u.id] = JSON.parse(JSON.stringify(src));
  refreshAll(); toast('Envolvent de ' + l.name + ' copiada als nivells superiors');
}
/* volumetria externa (p. ex. guaitaQuery): {levels:[{name|elev, pts|rings}]} o GeoJSON amb properties.level / elev */
function bmImportEnv() {
  bmPickFile('.json,.geojson,application/json', (txt, name) => {
    let o; try { o = JSON.parse(txt); } catch (e) { toast('JSON no vàlid: ' + name); return; }
    const items = [];
    if (Array.isArray(o.levels)) for (const x of o.levels) items.push({ name: x.name, elev: x.elev, rings: x.rings || [x.pts] });
    if (Array.isArray(o.features)) for (const f of o.features) { const g = f.geometry || {}, pr = f.properties || {}; const polys = g.type === 'MultiPolygon' ? g.coordinates : g.type === 'Polygon' ? [g.coordinates] : []; for (const P of polys) items.push({ name: pr.level || pr.nivell || pr.planta, elev: pr.elev ?? pr.cota ?? pr.z, rings: P }); }
    const bm = bmEnsure(), F = BM.floorLevels(bmLv()), org = bm.site.origin || [0, 0]; let n = 0; pushUndo(); const acc = {};
    for (const it of items) {
      let l = it.name != null ? F.find(x => String(x.name).toLowerCase() === String(it.name).toLowerCase()) : null;
      if (!l && it.elev != null) l = F.slice().sort((a, b) => Math.abs(a.elev - it.elev) - Math.abs(b.elev - it.elev))[0];
      if (!l) continue; const big = it.rings.some(r => r.some(p => Math.abs(p[0]) > 1e5));
      const mp = it.rings.filter(r => r && r.length > 2).map((r, i) => { const q = BM.cleanRing(r.map(p => big ? [p[0] - org[0], p[1] - org[1]] : [p[0], p[1]])); return i ? BM.cw(q) : BM.ccw(q); });
      acc[l.id] = BM.union(acc[l.id] || [], mp); n++;
    }
    Object.assign(bm.envMan, acc); refreshAll(); toast(n ? 'Volumetria importada: ' + Object.keys(acc).length + ' nivells' : 'No s’ha reconegut cap nivell al fitxer');
  });
}

/* ---------- estructurador ---------- */
function bmFrontAngle(bm) {
  const r = bm.site.pts; if (!r || r.length < 3) return 0;
  const R = BM.ccw(r), i = (bm.site.front || 0) % R.length, a = R[i], b = R[(i + 1) % R.length];
  let t = Math.atan2(b[1] - a[1], b[0] - a[0]); while (t > Math.PI / 2) t -= Math.PI; while (t <= -Math.PI / 2) t += Math.PI; return t;
}
function bmGridAngle(bm) { return bm.str.rot != null && isFinite(bm.str.rot) ? bm.str.rot : bmFrontAngle(bm); }
function bmGenerateStructure() {
  const bm = bmEnsure(); pushUndo();
  /* reutilitza només els nivells generats abans (per ordre) o un nivell propi a la mateixa cota; els altres nivells de l'usuari no es toquen */
  const gen = BM.levelsFrom(bm.urb, bm.str), L = S.model.levels.slice().sort((a, b) => a.elev - b.elev), old = L.filter(l => l.bm), kept = [], used = new Set();
  gen.forEach((g, i) => {
    let l = old[i] && !used.has(old[i].id) ? old[i] : L.find(x => !x.bm && !used.has(x.id) && Math.abs(x.elev - g.elev) < 1e-3);
    if (!l) { l = { id: S.model.nid++ }; S.model.levels.push(l); }
    const name = !l.bm && l.name && !/^Nivell \d+$/.test(l.name) ? l.name : g.name; used.add(l.id);
    Object.assign(l, { name, elev: g.elev, role: g.role, bm: true }); kept.push(l.id);
  });
  for (const l of old) { if (used.has(l.id)) continue; if (bmLevelUsed(l.id)) { l.bm = false; continue; } S.model.levels.splice(S.model.levels.indexOf(l), 1); }
  S.model.levels.sort((a, b) => a.elev - b.elev);
  S.model.grids = S.model.grids.filter(g => !g.bm);
  const reg = bm.site.pts ? BM.buildable(bm.site.pts, bm.urb, bm.site.front) : [];
  for (const g of BM.gridsFrom(reg.length ? reg : (bm.site.pts ? [bm.site.pts] : []), +bm.str.span, bmGridAngle(bm))) S.model.grids.push({ id: S.model.nid++, name: g.name, a: g.a, b: g.b, bm: true });
  if (!S.model.levels.some(l => l.id === S.level)) S.level = kept[0];
  bm.env = {}; refreshAll(); buildMenus(); fitView();
  toast('Estructura generada: ' + gen.length + ' nivells i ' + S.model.grids.filter(g => g.bm).length + ' eixos');
}
function bmLevelUsed(id) {
  let used = false; const bm = S.model.bm;
  if (bm && bm.cells.some(c => c.lv === id || c.lvTop === id)) return true;
  eachContainer(S.model.root, [0, 0, 0], c => { for (const g of c.groups.values()) if (g.level === id || (g.par && (g.par.lv === id || g.par.hl === id))) used = true; });
  return used;
}
/* parcel·la des de la cara seleccionada (o la primera cara horitzontal seleccionada) */
function bmSiteFromSel() {
  const { c, off } = ctxInfo(); const f = [...S.sel.faces].map(id => c.faces.get(id)).find(f => f && Math.abs(f.n[2]) > 0.99);
  if (!f) { toast('Selecciona una cara horitzontal (p. ex. la parcel·la importada d’un DXF o dibuixada)'); return; }
  const bm = bmEnsure(); pushUndo();
  bm.site.pts = BM.ccw(BM.cleanRing(f.loop.map(v => { const p = c.verts.get(v).p; return [p[0] + off[0], p[1] + off[1]]; })));
  bm.site.src = 'cad'; bm.site.front = bmLongestFront(bm.site.pts); bm.env = {}; refreshAll();
  toast('Parcel·la definida: ' + bmArea(Math.abs(BM.area(bm.site.pts))));
}
/* per defecte, el front és l'aresta més propera a l'eix X negatiu (carrer avall a la vista en planta) */
function bmLongestFront(r) { let k = 0, best = Infinity; for (let i = 0; i < r.length; i++) { const y = (r[i][1] + r[(i + 1) % r.length][1]) / 2; if (y < best - 1e-6) { best = y; k = i; } } return k; }
function bmPickFile(accept, fn) {
  const i = document.createElement('input'); i.type = 'file'; i.accept = accept;
  i.onchange = () => { const f = i.files && i.files[0]; if (!f) return; const r = new FileReader(); r.onload = () => fn(String(r.result), f.name); r.readAsText(f); }; i.click();
}
function bmImportGML() {
  bmPickFile('.gml,.xml,application/gml+xml', (txt, name) => {
    const g = BM.parseGML(txt); if (!g) { toast('No s’ha trobat cap polígon al fitxer «' + name + '»'); return; }
    const bm = bmEnsure(); pushUndo(); Object.assign(bm.site, { pts: g.ring, src: 'gml', ref: g.ref || name, origin: g.origin, srs: g.srs, front: bmLongestFront(g.ring) });
    bm.env = {}; refreshAll(); fitView(); toast('Parcel·la cadastral importada' + (g.ref ? ' (' + g.ref + ')' : '') + ': ' + bmArea(Math.abs(BM.area(g.ring))));
  });
}
function bmImportUrb() {
  bmPickFile('.json,application/json', (txt, name) => {
    let o; try { o = JSON.parse(txt); } catch (e) { toast('JSON no vàlid: ' + name); return; }
    const u = BM.parseUrbJSON(o.urbanisme || o.urb || o.parametres || o); const bm = bmEnsure(); pushUndo(); Object.assign(bm.urb, u); bm.env = {}; refreshAll();
    toast('Paràmetres urbanístics importats: ' + Object.keys(u).length); if ($('dlg').classList.contains('show')) bmStructDlg();
  });
}
const BM_URB = [['amr', 'Alçada màxima reguladora (AMR)', 'm', 0.1], ['plantes', 'Nombre de plantes (PB+n → n+1)', '', 1], ['ocup', 'Ocupació màxima', '%', 1], ['edif', 'Edificabilitat', 'm²st/m²s', 0.01], ['recF', 'Reculada de façana (front)', 'm', 0.1], ['recP', 'Reculada de fons', 'm', 0.1], ['recL', 'Reculada lateral', 'm', 0.1], ['atic', 'Reculada de l’àtic (0 = sense àtic)', 'm', 0.1]];
const BM_STR = [['span', 'Llum màxima entre eixos', 'm', 0.1], ['h0', 'Alçada de la planta baixa', 'm', 0.05], ['h', 'Alçada entre plantes', 'm', 0.05]];
function bmStructDlg() {
  const bm = bmEnsure(), sA = bm.site.pts ? Math.abs(BM.area(bm.site.pts)) : 0, B = bm.site.pts ? BM.mpArea(BM.buildable(bm.site.pts, bm.urb, bm.site.front)) : 0;
  const inp = (grp, k, l, u, st) => { const v = grp === 'urb' && k === 'ocup' ? bm.urb.ocup * 100 : bm[grp][k]; return '<label class="bmf"><span>' + esc(l) + '</span><input type="number" step="' + st + '" data-g="' + grp + '" data-k="' + k + '" value="' + (+(+v || 0).toFixed(3)) + '"><i>' + esc(u) + '</i></label>'; };
  const R = bm.site.pts ? BM.ccw(bm.site.pts) : [], edges = R.map((p, i) => { const q = R[(i + 1) % R.length]; return '<option value="' + i + '"' + (i === (bm.site.front || 0) % R.length ? ' selected' : '') + '>Aresta ' + (i + 1) + ' · ' + fmt(Math.hypot(q[0] - p[0], q[1] - p[1]), 2) + ' m</option>'; }).join('');
  const rot = bm.str.rot != null && isFinite(bm.str.rot) ? (bm.str.rot * 180 / Math.PI).toFixed(2) : '';
  dlg('<h3>Estructurador del projecte</h3>' +
    '<div class="bmgrid"><div><h4>Parcel·la</h4>' + (sA ? '<p>' + bmArea(sA) + ' · ' + R.length + ' arestes' + (bm.site.ref ? '<br><span class="dim">' + esc(bm.site.ref) + '</span>' : '') + '<br>Àrea edificable: <b>' + bmArea(B) + '</b></p><label class="bmf"><span>Aresta de façana (front)</span><select id="bmFront">' + edges + '</select></label>' : '<p class="dim">Sense parcel·la.</p>') +
    '<div class="bmbtns"><button class="btn sm" id="bmSel">Des de la cara seleccionada</button><button class="btn sm" id="bmGml">Importa GML del Cadastre…</button></div>' +
    '<h4>Retícula</h4>' + BM_STR.map(x => inp('str', ...x)).join('') + '<label class="bmf"><span>Orientació dels eixos (buit = segons la façana)</span><input type="number" step="0.5" id="bmRot" value="' + rot + '"><i>°</i></label></div>' +
    '<div><h4>Paràmetres urbanístics (NN.UU.)</h4>' + BM_URB.map(x => inp('urb', ...x)).join('') + '<div class="bmbtns"><button class="btn sm" id="bmUrbJ">Importa JSON…</button></div></div></div>' +
    '<p class="dim">Genera: substitueix els nivells i eixos generats abans (els nivells que ja tenen elements es conserven).</p><div class="bmbtns"><button class="btn" id="bmApply">Aplica</button><button class="btn acc" id="bmGen">Aplica i genera nivells i eixos</button></div>');
  const read = () => { pushUndo(); $('dlgBox').querySelectorAll('input[data-g]').forEach(i => { const v = parseFloat(i.value); if (!isFinite(v)) return; bm[i.dataset.g][i.dataset.k] = i.dataset.k === 'ocup' ? v / 100 : v; });
    const r = parseFloat($('bmRot').value); bm.str.rot = isFinite(r) ? r * Math.PI / 180 : null; if ($('bmFront')) bm.site.front = +$('bmFront').value; bm.env = {}; };
  $('bmSel').onclick = () => { $('dlg').classList.remove('show'); bmSiteFromSel(); };
  $('bmGml').onclick = () => { $('dlg').classList.remove('show'); bmImportGML(); };
  $('bmUrbJ').onclick = () => bmImportUrb();
  $('bmApply').onclick = () => { read(); refreshAll(); bmStructDlg(); };
  $('bmGen').onclick = () => { read(); $('dlg').classList.remove('show'); bmGenerateStructure(); };
}

/* ---------- programa de necessitats (v0.64) ---------- */
function bmImportCSV() {
  bmPickFile('.csv,.tsv,.txt,text/csv', (txt, name) => {
    const rows = BM.parseCSV(txt); if (!rows.length) { toast('No s’ha trobat cap espai a «' + name + '»'); return; }
    const bm = bmEnsure(); pushUndo(); bm.prog.rows = rows; bm.prog.src = name; for (const c of bm.cells) if (c.prog != null && !rows.some(r => r.id === c.prog)) c.prog = null;
    refreshAll(); toast('Programa importat: ' + rows.length + ' espais · ' + bmArea(rows.reduce((s, r) => s + (r.area || 0), 0))); bmProgDlg();
  });
}
/* nivell d'una fila del programa: nom del nivell, índex de planta (0 = PB) o «PB», «P1»… */
function bmRowLevel(r) {
  const F = BM.floorLevels(bmLv()), t = String(r.lv || '').trim().toLowerCase(); if (!F.length) return null; if (!t) return F[0];
  const byName = F.find(l => l.name.toLowerCase() === t); if (byName) return byName;
  if (/^(pb|pl?\.?\s*baixa|planta baja|baja|bajos|ground|0)$/.test(t)) return F[0];
  const m = /(-?\d+)/.exec(t); if (m) { const k = +m[1]; if (k >= 0 && k < F.length) return F[k]; }
  return F[0];
}
function bmGridLines() { return S.model.grids.map(g => ({ a: g.a, b: g.b })); }
/* esbós: per a cada nivell, reparteix la regió lliure (envolvent menys espais manuals) entre les files del programa */
function bmSketch(onlyLv) {
  const bm = bmEnsure(); if (!bm.prog.rows.length) { toast('Importa primer un programa de necessitats (CSV)'); return; }
  pushUndo(); const L = bmLv(), g = BM.graph(bm.prog.rows), byLv = new Map(); let made = 0, warn = [];
  for (const r of bm.prog.rows) { const l = bmRowLevel(r); if (!l || (onlyLv != null && l.id !== onlyLv)) continue; if (!byLv.has(l.id)) byLv.set(l.id, []); byLv.get(l.id).push(r); }
  for (const [lid, rows] of byLv) {
    bm.cells = bm.cells.filter(c => !(c.lv === lid && c.auto));
    let reg = BM.envOf(bm, lid); if (!reg.length && bm.site.pts) reg = BM.buildable(bm.site.pts, bm.urb, bm.site.front);
    const man = BM.cellsAt(bm, lid, L).map(BM.cellMP); if (man.length) reg = BM.diff(reg, BM.unionAll(man));
    const RA = BM.mpArea(reg), need = rows.reduce((s, r) => s + (r.area || 10), 0); if (RA < 0.5) { warn.push((L.find(l => l.id === lid) || {}).name + ': sense superfície lliure'); continue; }
    if (need > RA * 1.02) warn.push((L.find(l => l.id === lid) || {}).name + ': programa ' + fmt(need, 2) + ' m² > lliure ' + fmt(RA, 2) + ' m²');
    const ord = BM.graphOrder(g, rows.map(r => r.id)), items = ord.map(id => { const r = rows.find(x => x.id === id); return { id, area: r.area || 10 }; });
    /* si sobra superfície, una peça «Espai lliure» (circulacions, reserva) evita inflar el programa */
    if (RA > need * 1.05) items.push({ id: -1, area: RA - need });
    for (const pc of BM.sketch(reg, items, bmGridAngle(bm), bmGridLines(), Math.min(0.8, (+bm.str.span || 6) / 6))) {
      const r = pc.item && rows.find(x => x.id === pc.item.id), c = r ? BM.newCell(bm, { name: r.name, fn: r.fn, lv: lid, pts: pc.outer, prog: r.id }) : BM.newCell(bm, { name: 'Espai lliure', fn: 'Lliure', lv: lid, pts: pc.outer });
      c.holes = pc.holes.map(BM.cw); c.auto = true; bm.cells.push(c); if (r) made++;
    }
  }
  refreshAll(); toast(made + ' espais generats des del programa' + (warn.length ? ' · ' + warn.join(' · ') : ''));
}
function bmProgAssignByName() {
  const bm = bmEnsure(); pushUndo(); let n = 0; const low = s => String(s || '').toLowerCase().trim();
  for (const c of bm.cells) { if (c.prog != null) continue; const r = bm.prog.rows.find(r => low(r.name) === low(c.name) && !bm.cells.some(o => o.prog === r.id)); if (r) { c.prog = r.id; if (!c.fn) c.fn = r.fn; n++; } }
  refreshAll(); toast(n + ' espais vinculats al programa pel nom');
}
function bmGraphSVG(bm, W, H) {
  const g = BM.graph(bm.prog.rows); if (!g.nodes.length) return '<p class="dim">Sense programa.</p>';
  const P = BM.bubbles(g, 300), rad = n => Math.sqrt(n.area / Math.PI), xs = [], ys = [];
  for (const n of g.nodes) { const p = P.get(n.id), r = rad(n); xs.push(p[0] - r, p[0] + r); ys.push(p[1] - r, p[1] + r); }
  const x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys), k = Math.min((W - 20) / (x1 - x0 || 1), (H - 20) / (y1 - y0 || 1));
  const T = p => [10 + (p[0] - x0) * k, 10 + (p[1] - y0) * k], cmp = new Map(BM.progCompare(bm).map(x => [x.row.id, x]));
  let s = '<svg class="bmgraph" viewBox="0 0 ' + W + ' ' + H + '" width="' + W + '" height="' + H + '">';
  for (const l of g.links) { const a = T(P.get(l.s)), b = T(P.get(l.t)); s += '<line x1="' + a[0] + '" y1="' + a[1] + '" x2="' + b[0] + '" y2="' + b[1] + '" stroke="' + (l.k === 'far' ? '#FF5E5E' : '#D6FB41') + '" stroke-width="' + (l.k === 'adj' ? 2.5 : 1.2) + '"' + (l.k === 'adj' ? '' : ' stroke-dasharray="' + (l.k === 'far' ? '2 4' : '6 4') + '"') + '/>'; }
  for (const n of g.nodes) { const p = T(P.get(n.id)), r = Math.max(6, rad(n) * k), c = cmp.get(n.id), done = c && c.cells.length;
    s += '<g><circle cx="' + p[0] + '" cy="' + p[1] + '" r="' + r + '" fill="' + bmFnColor(n.fn || n.name) + '" fill-opacity="' + (done ? 0.75 : 0.3) + '" stroke="#0E1116"/><text x="' + p[0] + '" y="' + (p[1] + 4) + '" text-anchor="middle" font-size="11" fill="#E7EAEE">' + esc(n.name) + '</text></g>'; }
  return s + '</svg>';
}
function bmProgDlg() {
  const bm = bmEnsure(), cmp = BM.progCompare(bm), tot = bm.prog.rows.reduce((s, r) => s + (r.area || 0), 0), real = cmp.reduce((s, x) => s + x.real, 0);
  const rows = cmp.map(x => { const d = x.dev, cls = d == null ? '' : Math.abs(d) > 0.15 ? 'warn' : 'ok', l = bmRowLevel(x.row);
    return '<tr><td><b style="display:inline-block;width:9px;height:9px;border-radius:2px;background:' + bmFnColor(x.row.fn || x.row.name) + '"></b> ' + esc(x.row.name) + '</td><td class="dim">' + esc(x.row.fn || '') + '</td><td>' + esc(l ? l.name : '') + '</td><td class="num">' + (x.row.area != null ? fmt(x.row.area, 2) : '—') + '</td><td class="num">' + (x.cells.length ? fmt(x.real, 2) : '—') + '</td><td class="num ' + cls + '">' + (d == null || !x.cells.length ? '' : (d > 0 ? '+' : '') + fmt(d * 100, 2) + ' %') + '</td></tr>'; }).join('');
  dlg('<h3>Programa de necessitats' + (bm.prog.src ? ' <span class="dim">· ' + esc(bm.prog.src) + '</span>' : '') + '</h3><div class="bmgrid"><div><table class="bmtab"><tr><th>Espai</th><th>Funció</th><th>Nivell</th><th>Objectiu m²</th><th>Real m²</th><th>Desv.</th></tr>' + rows + '<tr><th colspan="3">Total</th><th class="num">' + fmt(tot, 2) + '</th><th class="num">' + fmt(real, 2) + '</th><th></th></tr></table>' +
    '<p class="dim" style="margin-top:8px">CSV: columnes nom, funció, superfície (m²) o volum (m³), nivell, quantitat i relacions (adjacent, a prop, lluny; diversos noms separats per «|»). Separador «;» o «,».</p></div><div>' + bmGraphSVG(bm, 400, 360) + '<p class="dim">— adjacent · - - a prop · ··· lluny · ple = ja té espai</p></div></div>' +
    '<div class="bmbtns"><button class="btn" id="bpCsv">Importa CSV…</button><button class="btn" id="bpName">Vincula espais pel nom</button><button class="btn acc" id="bpSk">Genera esbós d’espais</button></div>');
  $('bpCsv').onclick = bmImportCSV; $('bpName').onclick = () => { bmProgAssignByName(); bmProgDlg(); }; $('bpSk').onclick = () => { $('dlg').classList.remove('show'); bmSketch(); };
}

/* ---------- construcció derivada (v0.65) ----------
   Els murs, forjats i pilars surten de les cares entre espais i dels eixos: són grups paramètrics
   normals (par.bmk = clau de cara) i es regeneren quan canvien espais, nivells, eixos o tipus. */
let BM_GEN_SIG = '', BM_GEN_MODEL = null, BM_GEN_KEYS = null;
function bmGenGroups() { const o = []; for (const g of S.model.root.groups.values()) if (g.par && g.par.bmk) o.push(g); return o; }
/* v0.72 · si l'usuari ha editat el gruix o la justificació d'un mur generat (panell de paràmetres), es guarda com a excepció de la cara */
function bmHarvestEdits(bm, present) {
  for (const g of present) { const p = g.par, o = p._bm; if (p.type !== 'wall' || !o) continue; let ch = false; const fo = Object.assign({}, bm.fo[p.bmk]);
    if (Math.abs(p.t - o.t) > 1e-9) { fo.t = p.t; ch = true; }
    if (p.just !== o.just) { const ext = /:x:/.test(p.bmk); delete fo.off; fo.place = p.just === 'l' ? (ext ? 'in' : 'l') : p.just === 'r' ? (ext ? 'out' : 'r') : 'c'; p.just = 'c'; ch = true; }
    else if (p.jo != null && o.jo != null && Math.abs(p.jo - o.jo) > 1e-9) { fo.off = p.jo; delete fo.place; ch = true; }
    if (ch) { bm.fo[p.bmk] = fo; p._bm = { t: p.t, jo: p.jo, just: p.just }; } }
}
function bmBuildSync(force) {
  /* v0.72.1 · mentre s'arrossega un agafador del B-model no es regenera (es fa un cop en deixar-lo anar) */
  if (!force && typeof GRIP !== 'undefined' && GRIP.drag && GRIP.drag.d && (GRIP.drag.d.end || GRIP.drag.d.key === 'wo')) return;
  const bm = S.model.bm, on = bm.gen.walls || bm.gen.slabs || bm.gen.cols, present = bmGenGroups(); bmHarvestEdits(bm, present);
  const roofs = []; for (const g of S.model.root.groups.values()) if (g.par && g.par.type === 'roof') roofs.push([g.id, g.par.lv, g.par.pts, g.par.ov, g.par.ovs, g.par.under, (g.par.sl || []).map(s => s && s.on)]);
  const sig = JSON.stringify([bm.gen, bm.ft, bm.fo, bm.str.h, bm.envMan, roofs, bm.cells.map(c => [c.id, c.lv, c.lvTop, c.pts, c.holes]), S.model.levels.map(l => [l.id, l.elev, l.role]), S.model.grids.map(g => [g.a, g.b]), bm.gen.cols ? Object.keys(bm.env).map(k => BM.envOf(bm, +k)) : 0]);
  const keys = new Set(present.map(g => g.par.bmk));
  /* model obert o restaurat (desfer/refer): es confia en el seu estat i no es regenera */
  if (BM_GEN_MODEL !== S.model) { BM_GEN_MODEL = S.model; BM_GEN_SIG = sig; BM_GEN_KEYS = keys; if (!(on && !present.length)) return; }
  if (!on && !present.length) { BM_GEN_SIG = sig; BM_GEN_KEYS = keys; return; }
  const missing = BM_GEN_KEYS && [...BM_GEN_KEYS].some(k => !keys.has(k));
  if (!force && sig === BM_GEN_SIG && !missing) return;
  BM_GEN_SIG = sig; bmRegenerate(); BM_GEN_KEYS = new Set(bmGenGroups().map(g => g.par.bmk));
}
function bmHoleFree(pc, d) { /* el forjat paramètric no admet forats: es parteix per una recta que passa pel forat */
  if (!pc.holes.length || (d || 0) > 6) return [pc];
  const c = BM.centroid(pc.holes[0]), P = BM.splitMP([pc.outer].concat(pc.holes), [c[0], c[1] - 1], [c[0], c[1] + 1]); if (!P) return [pc];
  return [].concat(...P.map(q => bmHoleFree(q, (d || 0) + 1)));
}
function bmRegenerate() {
  const bm = S.model.bm, L = bmLv(), root = S.model.root, old = new Map();
  /* conserva obertures i components allotjats per clau de cara */
  const hosted = [];
  for (const g of bmGenGroups()) { old.set(g.par.bmk, g); }
  for (const g of root.groups.values()) if (g.par && g.par.type === 'comp' && g.par.host != null) { const H = root.groups.get(g.par.host); if (H && H.par && H.par.bmk) hosted.push([g, H.par.bmk]); }
  const selKeys = [...old.values()].filter(g => S.sel.groups.has(g.id)).map(g => g.par.bmk);
  /* v0.72.1 · si una cara canvia de geometria (agafadors, eixos), la clau nova hereta obertures, excepcions i selecció de la vella:
     mateix nivell i mateixos espais, paral·lela, i amb més solapament en projecció */
  const baseOf = k => k.split(':').slice(0, 3).join(':'), segOld = [...old.values()].filter(g => g.par.type === 'wall');
  const heir = (sg) => { const b = baseOf(sg.key), d = [sg.b[0] - sg.a[0], sg.b[1] - sg.a[1]], L0 = Math.hypot(d[0], d[1]) || 1, u = [d[0] / L0, d[1] / L0]; let best = null, bo = 0.05;
    for (const g of segOld) { if (baseOf(g.par.bmk) !== b || old.get(sg.key)) continue; const e = [g.par.b[0] - g.par.a[0], g.par.b[1] - g.par.a[1]], L1 = Math.hypot(e[0], e[1]) || 1; if (Math.abs((e[0] * u[0] + e[1] * u[1]) / L1) < 0.999) continue;
      const s = x => (x[0] - sg.a[0]) * u[0] + (x[1] - sg.a[1]) * u[1], lo = Math.max(0, Math.min(s(g.par.a), s(g.par.b))), hi = Math.min(L0, Math.max(s(g.par.a), s(g.par.b))); if (hi - lo > bo) { bo = hi - lo; best = g; } }
    return best; };
  const used = new Set();
  for (const g of old.values()) root.groups.delete(g.id);
  const made = new Map(), mk = (key, par, label, ifc, lv, name) => { const o = old.get(key); par.bmk = key; par._bm = { t: par.t, jo: par.jo, just: par.just }; /* v0.72 · valors generats, per detectar edicions de l'usuari */ if (o && o.par.openings && par.type === 'wall') par.openings = o.par.openings; const g = addPar(root, par, label, ifc, lv); if (o) { g.tag = o.tag; if (o.psets) g.psets = o.psets; g.cut = o.cut; } g.name = name || label; made.set(key, g); return g; };
  /* v0.71 · cobertes del nivell de cap: els murs generats que queden a sota hi arriben (com els murs manuals «fins a una coberta») */
  const roofs = []; for (const g of root.groups.values()) if (g.par && g.par.type === 'roof' && g.par.pts && g.par.pts.length > 2) roofs.push({ g, mp: BM.offset([BM.ccw(g.par.pts)], Math.max(0.05, Math.max(...roofOvs(g.par)) + 0.05)) });
  /* només cobertes amb la cara inferior inclinada (sota una de plana, el mur va fins al nivell) */
  const roofOver = (lvId, p) => roofs.find(r => r.g.par.lv === lvId && r.g.par.under !== 'flat' && (r.g.par.sl || []).some(s => s && s.on) && r.mp.some(ring => BM.area(ring) > 0 && BM.pip(p, ring)));
  if (bm.gen.walls) {
    for (const sg of BM.topology(bm, L)) {
      if (!old.get(sg.key) && !bm.fo[sg.key]) { const h = heir(sg); if (h && !used.has(h.par.bmk)) { used.add(h.par.bmk); old.set(sg.key, h); if (bm.fo[h.par.bmk]) { bm.fo[sg.key] = bm.fo[h.par.bmk]; delete bm.fo[h.par.bmk]; } const i = selKeys.indexOf(h.par.bmk); if (i >= 0) selKeys[i] = sg.key; for (const hh of hosted) if (hh[1] === h.par.bmk) hh[1] = sg.key; } }
      const w = BM.wallOf(bm, sg); if (w.open) continue; const ext = sg.r == null, lv = L.find(l => l.id === sg.lv), nx = BM.nextLv(L, sg.lv);
      const h = nx ? nx.elev - lv.elev : (+bm.str.h || 3);
      /* l'eix del mur és el límit de l'espai; jo el desplaça (positiu cap a l'espai s.l) */
      const mid = [(sg.a[0] + sg.b[0]) / 2, (sg.a[1] + sg.b[1]) / 2], R = nx && bm.gen.roofWalls !== false ? roofOver(nx.id, mid) : null;
      mk(sg.key, { type: 'wall', a: sg.a.slice(), b: sg.b.slice(), t: w.t, just: 'c', jo: w.off, hm: R ? 'roof' : nx ? 'lvl' : 'fix', hr: R ? R.g.id : undefined, h, hl: nx ? nx.id : null, bo: 0, to: 0, lv: sg.lv, openings: [] }, ext ? 'Façana' : 'Envà', 'IfcWall', sg.lv);
    }
  }
  if (bm.gen.slabs) {
    const S0 = BM.sortLv(L)[0];
    for (const l of BM.sortLv(L)) {
      let reg = BM.slabRegion(bm, l.id, L); if (!reg.length) continue;
      if (l.role === 'roof') { const cov = []; for (const g of root.groups.values()) if (g.par && g.par.type === 'roof' && g.par.lv === l.id) cov.push([BM.ccw(g.par.pts)]); if (cov.length) reg = BM.diff(reg, BM.unionAll(cov)); }
      const base = l === S0, k0 = l.id + ':slab'; let i = 0;
      for (const pc of BM.pieces(reg)) for (const q of bmHoleFree(pc)) { if (BM.area(q.outer) < 0.05) continue; const key = k0 + ':' + (++i);
        mk(key, { type: 'slab', kind: base ? 'base' : 'floor', pts: q.outer.map(p => p.slice()), t: (base ? bm.ft.base.t : bm.ft.slab.t), off: 0, face: 'top', lv: l.id }, base ? 'Llosa' : l.role === 'roof' ? 'Coberta plana' : 'Forjat', base ? 'IfcSlab' : l.role === 'roof' ? 'IfcRoof' : 'IfcSlab', l.id); }
    }
  }
  if (bm.gen.cols) {
    const G = S.model.grids, ang = bmGridAngle(bm);
    for (const l of BM.floorLevels(L)) {
      const env = BM.envOf(bm, l.id), cs = BM.cellsAt(bm, l.id, L); if (!env.length && !cs.length) continue; const reg = cs.length ? BM.unionAll(cs.map(BM.cellMP)) : env, nx = BM.nextLv(L, l.id);
      for (let i = 0; i < G.length; i++) for (let j = i + 1; j < G.length; j++) {
        const p = bmLineX(G[i], G[j]); if (!p) continue; if (!reg.some(r => BM.area(r) > 0 && (BM.pip(p, r) || r.some((q, k) => BM.distLine(p, q, r[(k + 1) % r.length]) < 1e-3 && bmOnSeg(p, q, r[(k + 1) % r.length]))))) continue;
        if (reg.some(r => BM.area(r) < 0 && BM.pip(p, r))) continue;
        const key = l.id + ':col:' + G[i].id + 'x' + G[j].id;
        mk(key, { type: 'column', p, w: bm.ft.col ? bm.ft.col.w : 0.3, d: bm.ft.col ? bm.ft.col.w : 0.3, shape: 'rect', rot: ang, hm: nx ? 'lvl' : 'fix', h: nx ? nx.elev - l.elev : 3, hl: nx ? nx.id : null, bo: 0, to: 0, lv: l.id }, 'Pilar', 'IfcColumn', l.id, 'Pilar ' + G[i].name + '-' + G[j].name);
      }
    }
  }
  /* components allotjats: per clau; si la cara ha canviat, al mur nou que solapa el vell; si no n'hi ha, queden lliures */
  for (const [g, k] of hosted) {
    let n = made.get(k);
    if (!n) { const o = old.get(k); if (o) n = [...made.values()].find(w => w.par.type === 'wall' && w.par.lv === o.par.lv && bmSegOverlap(o.par, w.par)); }
    if (n) g.par.host = n.id; else { delete g.par.host; delete g.par.s; delete g.par.sill; delete g.par.flip; }
  }
  for (const id of [...S.sel.groups]) if (!root.groups.has(id)) S.sel.groups.delete(id);
  for (const k of selKeys) { const n = made.get(k); if (n) S.sel.groups.add(n.id); } /* la selecció segueix el mur regenerat */
  if (bm.gen.walls) { const live = new Set(BM.topology(bm, L).map(s => s.key)); for (const k of Object.keys(bm.fo)) if (!live.has(k)) delete bm.fo[k]; } /* excepcions de cares que ja no existeixen */
}
function bmSegOverlap(p, q) { /* dos murs col·lineals que se solapen més de 5 cm */
  const d = [p.b[0] - p.a[0], p.b[1] - p.a[1]], L = Math.hypot(d[0], d[1]); if (L < 1e-6) return false; const u = [d[0] / L, d[1] / L];
  if (BM.distLine(q.a, p.a, p.b) > 1e-3 || BM.distLine(q.b, p.a, p.b) > 1e-3) return false;
  const s = x => (x[0] - p.a[0]) * u[0] + (x[1] - p.a[1]) * u[1], lo = Math.max(0, Math.min(s(q.a), s(q.b))), hi = Math.min(L, Math.max(s(q.a), s(q.b))); return hi - lo > 0.05;
}
function bmLineX(g, h) { const r = [g.b[0] - g.a[0], g.b[1] - g.a[1]], s = [h.b[0] - h.a[0], h.b[1] - h.a[1]], den = r[0] * s[1] - r[1] * s[0]; if (Math.abs(den) < 1e-9) return null; const t = ((h.a[0] - g.a[0]) * s[1] - (h.a[1] - g.a[1]) * s[0]) / den, u = ((h.a[0] - g.a[0]) * r[1] - (h.a[1] - g.a[1]) * r[0]) / den; if (t < -1e-9 || t > 1 + 1e-9 || u < -1e-9 || u > 1 + 1e-9) return null; return [g.a[0] + r[0] * t, g.a[1] + r[1] * t]; }
function bmOnSeg(p, a, b) { const d = [b[0] - a[0], b[1] - a[1]], L2 = d[0] * d[0] + d[1] * d[1] || 1, t = ((p[0] - a[0]) * d[0] + (p[1] - a[1]) * d[1]) / L2; return t >= -1e-6 && t <= 1 + 1e-6; }
function bmGenToggle(k) { const bm = bmEnsure(); pushUndo(); bm.gen[k] = !bm.gen[k]; refreshAll(); }
function bmSelGen() { const { c } = ctxInfo(); return [...S.sel.groups].map(id => c.groups.get(id)).filter(g => g && g.par && g.par.bmk); }
function bmFaceOff() { const gs = bmSelGen().filter(g => g.par.type === 'wall'); if (!gs.length) { toast('Selecciona murs generats pel B-model'); return; } const bm = bmEnsure(); pushUndo(); for (const g of gs) bm.fo[g.par.bmk] = Object.assign({}, bm.fo[g.par.bmk], { open: true }); clearSel(); refreshAll(); toast(gs.length + ' cares sense mur (obertes)'); }
function bmFaceThick() {
  const gs = bmSelGen().filter(g => g.par.type === 'wall'); if (!gs.length) { toast('Selecciona murs generats pel B-model'); return; }
  dlg('<h3>Gruix de les cares seleccionades</h3><label class="bmf"><span>Gruix</span><input type="number" step="0.01" id="bmFt" value="' + gs[0].par.t + '"><i>m</i></label><p class="dim">Buit o 0 = gruix per defecte del tipus.</p><div class="bmbtns"><button class="btn acc" id="bmFtOk">Aplica</button></div>');
  $('bmFtOk').onclick = () => { const v = parseFloat($('bmFt').value), bm = bmEnsure(); pushUndo(); for (const g of gs) { const o = Object.assign({}, bm.fo[g.par.bmk]); if (v > 0) o.t = v; else delete o.t; bm.fo[g.par.bmk] = o; } $('dlg').classList.remove('show'); refreshAll(); };
}
/* v0.73 · murs d'un espai: posició del gruix cara a cara, abans o després de generar els murs.
   L'elecció es desa a bm.fo (la mateixa excepció que fan servir els murs generats i el quadre de superfícies)
   i s'aplica a la cara a tots els nivells que travessa l'espai. */
const bmKeyTail = k => k.split(':').slice(1).join(':');
function bmCellSegs(c) { const L = bmLv(); return BM.topology(bmEnsure(), L).filter(s => s.lv === c.lv && (s.l === c.id || s.r === c.id)); }
function bmSetPlace(bm, key, place) {
  const tail = bmKeyTail(key), keys = BM.topology(bm, bmLv()).filter(s => bmKeyTail(s.key) === tail).map(s => s.key);
  for (const k of keys.length ? keys : [key]) { const fo = Object.assign({}, bm.fo[k]); delete fo.off; if (place) fo.place = place; else delete fo.place; if (Object.keys(fo).length) bm.fo[k] = fo; else delete bm.fo[k]; }
}
let BM_HL = null;
function bmHighlight(s) {
  if (BM_HL) { gBM.remove(BM_HL); BM_HL.geometry.dispose(); BM_HL = null; } if (!s) return;
  const z = (bmLv().find(l => l.id === s.lv) || { elev: 0 }).elev + 0.05;
  BM_HL = new THREE.Line(new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(s.a[0], s.a[1], z), new THREE.Vector3(s.b[0], s.b[1], z)]), new THREE.LineBasicMaterial({ color: 0xffffff, depthTest: false, linewidth: 3 }));
  BM_HL.renderOrder = 9; gBM.add(BM_HL);
}
function bmCellWallsDlg(id) {
  const bm = bmEnsure(), c = bm.cells.find(x => x.id === (id != null ? id : [...S.bmSel][0])); if (!c) { toast('Selecciona un espai'); return; }
  const segs = bmCellSegs(c), nm = cid => esc(((bm.cells.find(x => x.id === cid) || {}).name) || '');
  const cur = s => { const fo = bm.fo[s.key] || {}; return fo.place || (fo.off != null ? 'off' : ''); };
  const optsOf = s => { if (s.r == null) return [['', 'Per defecte (' + ({ out: 'cap a fora', c: 'centrat', in: 'cap a dins' })[bm.ft.ext.place || 'out'] + ')'], ['out', 'Cap a fora'], ['c', 'Centrat'], ['in', 'Cap a dins']];
    const me = s.l === c.id ? 'l' : 'r', other = me === 'l' ? 'r' : 'l', nb = s.l === c.id ? s.r : s.l;
    return [['', 'Per defecte (' + ({ c: 'centrat', l: 'cap a l’espai esquerre', r: 'cap a l’espai dret' })[bm.ft.int.place || 'c'] + ')'], [me, 'Cap a aquest espai'], ['c', 'Centrat'], [other, 'Cap a «' + nm(nb) + '»']]; };
  const rows = segs.map((s, i) => { const len = Math.hypot(s.b[0] - s.a[0], s.b[1] - s.a[1]), w = BM.wallOf(bm, s), v = cur(s);
    return '<tr data-i="' + i + '"><td>' + (i + 1) + '</td><td>' + (s.r == null ? 'Façana' : 'Amb «' + nm(s.l === c.id ? s.r : s.l) + '»') + '</td><td class="num">' + bmF(len) + '</td><td class="num">' + bmF(w.t) + '</td><td><select data-k="' + esc(s.key) + '">' + optsOf(s).map(([k, l]) => '<option value="' + k + '"' + (k === v ? ' selected' : '') + '>' + l + '</option>').join('') + (v === 'off' ? '<option value="off" selected>Desfasament ' + bmF(w.off) + ' m</option>' : '') + '</select></td></tr>'; }).join('');
  dlg('<h3>Murs de l’espai «' + esc(c.name) + '»</h3><p class="dim">On va el gruix de cada cara. Es pot triar abans de generar els murs (la vista mostra el gruix amb línies discontínues) i també després. Passa el ratolí per una fila per veure la cara.</p><table class="bmtab"><tr><th>#</th><th>Cara</th><th>m</th><th>Gruix</th><th>Posició del gruix</th></tr>' + rows + '</table>' +
    '<div class="bmbtns"><button class="btn sm" data-all="in">Tot cap a dins de l’espai</button><button class="btn sm" data-all="c">Tot centrat</button><button class="btn sm" data-all="out">Tot fora de l’espai</button><button class="btn sm" data-all="">Tot per defecte</button><button class="btn acc" id="bmCwOk">Aplica</button></div>');
  const box = $('dlgBox');
  box.querySelectorAll('tr[data-i]').forEach(r => { r.onmouseenter = () => bmHighlight(segs[+r.dataset.i]); r.onmouseleave = () => bmHighlight(null); });
  box.querySelectorAll('button[data-all]').forEach(bt => bt.onclick = () => box.querySelectorAll('tr[data-i]').forEach(r => { const s = segs[+r.dataset.i], sel = r.querySelector('select'), a = bt.dataset.all;
    const me = s.l === c.id ? 'l' : 'r', other = me === 'l' ? 'r' : 'l'; sel.value = a === '' ? '' : s.r == null ? a : a === 'in' ? me : a === 'out' ? other : 'c'; }));
  $('bmCwOk').onclick = () => { pushUndo(); box.querySelectorAll('select[data-k]').forEach(sel => { if (sel.value === 'off') return; bmSetPlace(bm, sel.dataset.k, sel.value); }); bmHighlight(null); $('dlg').classList.remove('show'); refreshAll(); toast('Posició dels murs de «' + c.name + '» desada'); };
}
/* vista prèvia del gruix quan els murs no estan generats: les dues cares del mur futur, discontínues */
const matBmPrev = new THREE.LineDashedMaterial({ color: 0xBFC6CF, dashSize: 0.12, gapSize: 0.08, transparent: true, opacity: 0.85, depthTest: false });
function bmWallPreview(bm) {
  if (bm.gen.walls || S.show.bmWallPrev === false || S.show.bmCells === false) return; const L = bmLv(), lv = L.find(l => l.id === S.level); if (!lv) return; const z = lv.elev + 0.03;
  for (const s of BM.topology(bm, L)) { if (s.lv !== lv.id) continue; const w = BM.wallOf(bm, s); if (w.open) continue;
    const d = [s.b[0] - s.a[0], s.b[1] - s.a[1]], len = Math.hypot(d[0], d[1]) || 1, n = [-d[1] / len, d[0] / len];
    for (const o of [w.off - w.t / 2, w.off + w.t / 2]) { if (Math.abs(o) < 1e-6) continue; const P = q => new THREE.Vector3(q[0] + n[0] * o, q[1] + n[1] * o, z);
      const ln = new THREE.Line(new THREE.BufferGeometry().setFromPoints([P(s.a), P(s.b)]), matBmPrev); ln.computeLineDistances(); ln.renderOrder = 6; gBM.add(ln); } }
}

/* ---------- v0.74 · coberta sobre els espais i voladís per façana o espai ---------- */
/* gruix exterior de façana que cal cobrir sobre una aresta de la planta (segons la posició de cada mur) */
function bmFacadeOut(bm, a, b, lvId) {
  let out = 0; const d = [b[0] - a[0], b[1] - a[1]], L = Math.hypot(d[0], d[1]) || 1, u = [d[0] / L, d[1] / L];
  for (const s of BM.topology(bm, bmLv())) { if (s.r != null || (lvId != null && s.lv !== lvId)) continue;
    if (BM.distLine(s.a, a, b) > 1e-3 || BM.distLine(s.b, a, b) > 1e-3) continue; const t0 = (s.a[0] - a[0]) * u[0] + (s.a[1] - a[1]) * u[1], t1 = (s.b[0] - a[0]) * u[0] + (s.b[1] - a[1]) * u[1];
    if (Math.min(L, Math.max(t0, t1)) - Math.max(0, Math.min(t0, t1)) < 0.01) continue; const w = BM.wallOf(bm, s); if (w.open) continue; out = Math.max(out, Math.max(0, Math.min(w.t, w.t / 2 - w.off))); }
  return out;
}
function bmRoofFromCells() {
  const bm = bmEnsure(), cs = bmSelCells().length ? bmSelCells() : BM.cellsAt(bm, S.level, bmLv()); if (!cs.length) { toast('Selecciona els espais que ha de cobrir la coberta'); return; }
  const tops = new Set(cs.map(c => (BM.cellTop(c, bmLv()) || {}).id)); if (tops.size !== 1 || [...tops][0] == null) { toast('Els espais han d’acabar al mateix nivell'); return; }
  const P = BM.pieces(BM.unionAll(cs.map(BM.cellMP))); if (P.length !== 1) { toast('Els espais seleccionats han de formar una sola planta contínua'); return; }
  dlg('<h3>Coberta sobre ' + cs.length + (cs.length === 1 ? ' espai' : ' espais') + '</h3><label class="bmf"><span>Forma</span><select id="brF"><option value="4">A quatre aigües (totes les arestes)</option><option value="2">A dues aigües (arestes llargues)</option><option value="1">D’un pendent (aresta més llarga)</option><option value="0">Plana</option></select></label>' +
    '<label class="bmf"><span>Pendent</span><input type="number" step="1" id="brS" value="' + (OPT.roofSlope || 30) + '"><i>%</i></label><label class="bmf"><span>Voladís (a més del gruix de façana)</span><input type="number" step="0.05" id="brO" value="0.4"><i>m</i></label><label class="bmf"><span>Gruix</span><input type="number" step="0.01" id="brT" value="' + (OPT.roofT || 0.3) + '"><i>m</i></label>' +
    '<p class="dim">Cada aresta cobreix com a mínim la part exterior del mur de façana que té a sota; el voladís s’hi afegeix. Després es pot ajustar aresta per aresta al panell de la coberta.</p><div class="bmbtns"><button class="btn acc" id="brOk">Crea la coberta</button></div>');
  $('brOk').onclick = () => {
    const form = +$('brF').value, sl = parseFloat($('brS').value) || 30, ov = Math.max(0, parseFloat($('brO').value) || 0), t = parseFloat($('brT').value) || 0.3, top = [...tops][0];
    const R = BM.ccw(P[0].outer), n = R.length, len = i => Math.hypot(R[(i + 1) % n][0] - R[i][0], R[(i + 1) % n][1] - R[i][1]), Lmax = Math.max(...R.map((q, i) => len(i)));
    const lvBase = cs[0].lv, ovs = R.map((a, i) => +(bmFacadeOut(bm, a, R[(i + 1) % n], null) + ov).toFixed(3));
    $('dlg').classList.remove('show'); const g = makeRoof(R, top, 0, t); pushUndo();
    g.par.ovs = ovs; g.par.ov = ov; g.par.under = form ? 'par' : 'flat';
    g.par.sl = R.map((q, i) => ({ on: form === 4 || (form === 2 && len(i) > Lmax * 0.6) || (form === 1 && len(i) === Lmax), v: sl }));
    if (form === 1) { let k = g.par.sl.findIndex(s => s.on); g.par.sl.forEach((s, i) => { s.on = i === k; }); }
    S.undo.pop(); refreshAll(); toast('Coberta creada sobre ' + cs.map(c => c.name).join(', '));
  };
}
/* voladís d'una coberta existent: a totes les arestes, a les d'una façana (mateixa orientació) o a les que toquen un espai */
function bmRoofOvDlg(g) {
  g = g || (() => { const { c } = ctxInfo(); return [...S.sel.groups].map(id => c.groups.get(id)).find(x => x && x.par && x.par.type === 'roof'); })(); if (!g) { toast('Selecciona una coberta'); return; }
  const bm = bmEnsure(), par = g.par; roofFix(par); const R = par.pts, n = R.length, ang = i => Math.atan2(R[(i + 1) % n][1] - R[i][1], R[(i + 1) % n][0] - R[i][0]) * 180 / Math.PI;
  const dirName = i => { const a = (ang(i) - 90 + 360) % 360; return ['Est', 'Nord-est', 'Nord', 'Nord-oest', 'Oest', 'Sud-oest', 'Sud', 'Sud-est'][Math.round(a / 45) % 8]; };
  const L = bmLv(), cells = bm.cells.filter(c => { const t = BM.cellTop(c, L); return t && t.id === par.lv; });
  dlg('<h3>Voladís de la coberta</h3><label class="bmf"><span>Voladís</span><input type="number" step="0.05" id="boV" value="' + (+par.ov || 0) + '"><i>m</i></label>' +
    '<label class="bmf"><span>On</span><select id="boW"><option value="all">A totes les arestes</option>' + R.map((q, i) => '<option value="e' + i + '">Arestes de la façana de l’aresta ' + (i + 1) + ' (' + dirName(i) + ')</option>').join('') + cells.map(c => '<option value="c' + c.id + '">Arestes sobre l’espai «' + esc(c.name) + '»</option>').join('') + '</select></label>' +
    '<label class="bmf" style="grid-template-columns:18px 1fr"><input type="checkbox" id="boF" checked><span style="color:inherit">Suma-hi el gruix exterior de la façana de sota</span></label><div class="bmbtns"><button class="btn" id="boClr">Torna al voladís general</button><button class="btn acc" id="boOk">Aplica</button></div>');
  const sel = w => { if (w === 'all') return R.map((q, i) => i); if (w[0] === 'e') { const k = +w.slice(1), a0 = ang(k); return R.map((q, i) => i).filter(i => Math.abs(((ang(i) - a0 + 540) % 360) - 180) < 2); }
    const c = bm.cells.find(x => x.id === +w.slice(1)), ring = c ? c.pts : []; /* arestes de la coberta que comparteixen un tram (col·lineal i solapat) amb el límit de l'espai */
    return R.map((q, i) => i).filter(i => ring.some((p, k) => { const p2 = ring[(k + 1) % ring.length]; return BM.distLine(R[i], p, p2) < 1e-3 && BM.distLine(R[(i + 1) % n], p, p2) < 1e-3 && bmSegOverlap({ a: R[i], b: R[(i + 1) % n] }, { a: p, b: p2 }); })); };
  $('boOk').onclick = () => { const v = Math.max(0, parseFloat($('boV').value) || 0), idx = sel($('boW').value); if (!idx.length) { toast('Cap aresta de la coberta coincideix amb aquesta selecció'); return; }
    pushUndo(); if (!Array.isArray(par.ovs)) par.ovs = R.map(() => null); for (const i of idx) par.ovs[i] = +(v + ($('boF').checked ? bmFacadeOut(bm, R[i], R[(i + 1) % n], null) : 0)).toFixed(3);
    $('dlg').classList.remove('show'); refreshAll(); toast('Voladís aplicat a ' + idx.length + (idx.length === 1 ? ' aresta' : ' arestes')); };
  $('boClr').onclick = () => { pushUndo(); par.ovs = null; $('dlg').classList.remove('show'); refreshAll(); };
}

/* v0.72 · posició del mur respecte al límit de l'espai */
function bmFacePlaceDlg() {
  const gs = bmSelGen().filter(g => g.par.type === 'wall'); if (!gs.length) { toast('Selecciona murs generats pel B-model'); return; }
  const bm = bmEnsure(), segs = new Map(BM.topology(bm, bmLv()).map(s => [s.key, s])), ext = gs.every(g => (segs.get(g.par.bmk) || {}).r == null), s0 = segs.get(gs[0].par.bmk);
  const nm = id => esc(((bm.cells.find(c => c.id === id) || {}).name) || '');
  const w0 = s0 ? BM.wallOf(bm, s0) : { off: 0, t: gs[0].par.t };
  const anyExt = gs.some(g => (segs.get(g.par.bmk) || {}).r == null), multiInt = gs.length > 1 && !ext;
  /* amb diversos murs interiors (o barrejats) l'esquerra/dreta de cadascun és diferent: només centrat o desfasament zero */
  const opts = ext ? [['out', 'Cap a fora (cara interior al límit)'], ['c', 'Centrat al límit'], ['in', 'Cap a dins de l’espai (cara exterior al límit)']] :
    multiInt || anyExt ? [['c', 'Centrat al límit']] : [['c', 'Centrat entre els espais'], ['l', 'Dins de «' + (s0 ? nm(s0.l) : '') + '»'], ['r', 'Dins de «' + (s0 ? nm(s0.r) : '') + '»']];
  dlg('<h3>Posició ' + (gs.length > 1 ? 'de ' + gs.length + ' murs' : 'del mur') + '</h3><p class="dim">El límit de l’espai no es mou: només canvia on queda el gruix del mur.</p>' + opts.map(([k, l]) => '<label class="bmf" style="grid-template-columns:18px 1fr"><input type="radio" name="bmPl" value="' + k + '"><span style="color:inherit">' + l + '</span></label>').join('') +
    (multiInt || (anyExt && !ext) ? '<p class="dim">Amb diversos murs entre espais, la posició cap a un espai concret es tria mur a mur.</p>' : '<label class="bmf" style="grid-template-columns:18px 1fr 84px 54px"><input type="radio" name="bmPl" value="off"><span style="color:inherit">Desfasament de l’eix</span><input type="number" step="0.01" id="bmPlOff" value="' + (+w0.off.toFixed(3)) + '"><i>m</i></label><p class="dim">Positiu: cap a ' + (ext ? 'dins de l’espai' : '«' + (s0 ? nm(s0.l) : '') + '»') + '. També pots arrossegar l’agafador del mur seleccionat.</p>') +
    '<div class="bmbtns"><button class="btn" id="bmPlDef">Per defecte del tipus</button><button class="btn acc" id="bmPlOk">Aplica</button></div>');
  const cur = (bm.fo[gs[0].par.bmk] || {}).place || ((bm.fo[gs[0].par.bmk] || {}).off != null ? 'off' : null); if (cur) { const r = document.querySelector('input[name=bmPl][value="' + cur + '"]'); if (r) r.checked = true; }
  if ($('bmPlOff')) $('bmPlOff').oninput = () => { document.querySelector('input[name=bmPl][value=off]').checked = true; };
  $('bmPlOk').onclick = () => { const v = (document.querySelector('input[name=bmPl]:checked') || {}).value; if (!v) return; pushUndo();
    for (const g of gs) { const fo = Object.assign({}, bm.fo[g.par.bmk]); delete fo.place; delete fo.off; if (v === 'off') { const x = parseFloat($('bmPlOff').value); if (isFinite(x)) fo.off = x; } else fo.place = v; bm.fo[g.par.bmk] = fo; }
    $('dlg').classList.remove('show'); refreshAll(); };
  $('bmPlDef').onclick = () => { pushUndo(); for (const g of gs) { const fo = Object.assign({}, bm.fo[g.par.bmk]); delete fo.place; delete fo.off; bm.fo[g.par.bmk] = fo; } $('dlg').classList.remove('show'); refreshAll(); };
}
function bmFaceReset() { const bm = bmEnsure(); pushUndo(); bm.fo = {}; refreshAll(); toast('Excepcions de cara esborrades'); }
function bmTypesDlg() {
  const bm = bmEnsure(), f = (k, l, v) => '<label class="bmf"><span>' + l + '</span><input type="number" step="0.01" data-ft="' + k + '" value="' + v + '"><i>m</i></label>';
  const sel = (k, opts) => '<label class="bmf"><span>Posició</span><select data-fp="' + k + '">' + opts.map(([v, l]) => '<option value="' + v + '"' + ((bm.ft[k].place || (k === 'ext' ? 'out' : 'c')) === v ? ' selected' : '') + '>' + l + '</option>').join('') + '</select></label>';
  dlg('<h3>Tipus constructius per defecte</h3>' + f('ext', 'Mur de façana', bm.ft.ext.t) + sel('ext', [['out', 'Cap a fora'], ['c', 'Centrat'], ['in', 'Cap a dins']]) + f('int', 'Envà entre espais', bm.ft.int.t) + sel('int', [['c', 'Centrat'], ['l', 'Cap a l’espai esquerre'], ['r', 'Cap a l’espai dret']]) + f('slab', 'Forjat', bm.ft.slab.t) + f('base', 'Llosa de planta baixa', bm.ft.base.t) + f('col', 'Pilar (costat)', bm.ft.col ? bm.ft.col.w : 0.3) + '<div class="bmbtns"><button class="btn acc" id="bmTyOk">Aplica</button></div>');
  $('bmTyOk').onclick = () => { pushUndo(); $('dlgBox').querySelectorAll('input[data-ft]').forEach(i => { const v = parseFloat(i.value); if (!(v > 0)) return; if (i.dataset.ft === 'col') bm.ft.col = { w: v }; else bm.ft[i.dataset.ft] = Object.assign({}, bm.ft[i.dataset.ft], { t: v }); });
    $('dlgBox').querySelectorAll('select[data-fp]').forEach(s => { bm.ft[s.dataset.fp] = Object.assign({}, bm.ft[s.dataset.fp], { place: s.value }); }); $('dlg').classList.remove('show'); refreshAll(); };
}
/* espais per a l'exportació IFC (IfcSpace) */
function bmSpaceEls() {
  const bm = S.model && S.model.bm; if (!bm || !bm.cells.length) return []; const out = [];
  BM_ROOFS = null;
  for (const c of bm.cells) {
    if (!BM.cellSpan(c, bmLv()).length) continue;
    const [z0, z1] = bmCellZ(c), pcs = bmCellPieces(c), faces = [], zt = (pc, p) => pc.plane ? Math.max(z0 + 0.01, BM.planeZ(pc.plane, p)) : z1;
    const edgeKey = (a, b) => [a, b].map(p => p[0].toFixed(4) + ',' + p[1].toFixed(4)).join('|'), cnt = new Map();
    for (const pc of pcs) for (const r of [pc.outer].concat(pc.holes)) for (let i = 0; i < r.length; i++) { const a = r[i], b = r[(i + 1) % r.length]; cnt.set(edgeKey(a, b), 1); }
    for (const pc of pcs) {
      faces.push({ o: pc.outer.slice().reverse().map(p => [p[0], p[1], z0]), h: pc.holes.map(h => h.slice().reverse().map(p => [p[0], p[1], z0])), n: [0, 0, -1], mat: null });
      faces.push({ o: pc.outer.map(p => [p[0], p[1], zt(pc, p)]), h: pc.holes.map(h => h.map(p => [p[0], p[1], zt(pc, p)])), n: [0, 0, 1], mat: null });
      for (const r of [pc.outer].concat(pc.holes)) for (let i = 0; i < r.length; i++) { const a = r[i], b = r[(i + 1) % r.length]; if (cnt.has(edgeKey(b, a))) continue; const d = [b[0] - a[0], b[1] - a[1]], L = Math.hypot(d[0], d[1]) || 1;
        faces.push({ o: [[a[0], a[1], z0], [b[0], b[1], z0], [b[0], b[1], zt(pc, b)], [a[0], a[1], zt(pc, a)]], h: [], n: [d[1] / L, -d[0] / L, 0], mat: null }); }
    }
    const r = bm.prog.rows.find(x => x.id === c.prog), A = BM.cellArea(c);
    out.push({ kind: 'bim', name: c.name, ifc: 'IfcSpace', level: c.lv, tag: 0, id: 'bmsp' + c.id, faces, edges: [],
      ps: { Pset_SpaceCommon: { Reference: c.fn || '' }, Pset_guaitaBIMup_Espai: Object.assign({ Funcio: c.fn || '', Superficie: +A.toFixed(3), Volum: +bmCellVolume(c).toFixed(3) }, r && r.area ? { SuperficieObjectiu: r.area } : {}) } });
  }
  return out;
}

/* ---------- agafadors dels espais (v0.70) ----------
   Vèrtexs i arestes de l'espai seleccionat. Els vèrtexs coincidents dels espais veïns del mateix nivell
   es mouen alhora (el límit compartit es manté); en deixar-lo anar, l'espai s'encaixa amb els altres. */
function bmGripPartners(c, p) {
  const L = bmLv(), span = BM.cellSpan(c, L), out = [];
  for (const o of S.model.bm.cells) { if (o === c || !BM.cellSpan(o, L).some(x => span.includes(x))) continue;
    for (const ring of [o.pts].concat(o.holes || [])) ring.forEach((q, k) => { if (Math.hypot(q[0] - p[0], q[1] - p[1]) < 1e-6) out.push([ring, k]); }); }
  return out;
}
function bmGripDefs(c) {
  const z = bmCellZ(c)[0], P = c.pts, n = P.length, out = [], W = q => [q[0], q[1], z];
  const end = () => { const bm = S.model.bm; c.pts = BM.ccw(BM.cleanRing(c.pts)); for (const o of bm.cells) { o.pts = BM.ccw(BM.cleanRing(o.pts)); }
    if (BM.cellArea(c) < 0.01) { bm.cells.splice(bm.cells.indexOf(c), 1); S.bmSel.clear(); toast('L’espai ha quedat sense superfície i s’ha esborrat'); refreshAll(); return; }
    bm.cells.splice(bm.cells.indexOf(c), 1); BM.cellAdd(bm, c, bmLv()); bm.cells = bm.cells.filter(o => BM.cellArea(o) >= 0.01); refreshAll(); };
  const delV = i => { if (c.pts.length <= 3) { toast('Un espai necessita almenys tres vèrtexs'); return; } pushUndo(); c.pts.splice(i, 1); end(); };
  const split = i => { pushUndo(); const a = c.pts[i], b = c.pts[(i + 1) % c.pts.length]; c.pts.splice(i + 1, 0, [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2]); refreshAll(); };
  for (let i = 0; i < n; i++) {
    const a = P[i], b = P[(i + 1) % n], a0 = a.slice(), b0 = b.slice(), pa = bmGripPartners(c, a0), pb = bmGripPartners(c, b0), m = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
    out.push({ key: 'cv' + i, cls: 'v', p: W(a), mode: 'xy', z, title: 'Arrossega el vèrtex de l’espai (els veïns el segueixen; s’enganxa als eixos) · Alt+clic: esborra', del: () => delV(i), end,
      set: q => { c.pts[i] = [q[0], q[1]]; for (const [r, k] of pa) r[k] = [q[0], q[1]]; } });
    const e = [b[0] - a[0], b[1] - a[1]], l = Math.hypot(e[0], e[1]) || 1, nn = [e[1] / l, -e[0] / l];
    out.push({ key: 'ce' + i, cls: 'e', p: W(m), mode: 'xy', z, title: 'Arrossega l’aresta en paral·lel · doble clic: afegeix un vèrtex', split: () => split(i), end,
      set: q => { const d = (q[0] - m[0]) * nn[0] + (q[1] - m[1]) * nn[1], A = [a0[0] + nn[0] * d, a0[1] + nn[1] * d], B = [b0[0] + nn[0] * d, b0[1] + nn[1] * d]; c.pts[i] = A; c.pts[(i + 1) % c.pts.length] = B; for (const [r, k] of pa) r[k] = A.slice(); for (const [r, k] of pb) r[k] = B.slice(); } });
  }
  return out;
}
if (typeof gripTarget === 'function') {
  const _gT = gripTarget; gripTarget = function () { const r = _gT.apply(this, arguments); if (r) return r;
    if (S.tool !== 'select' || selCount() || !S.bmSel || S.bmSel.size !== 1 || !S.model.bm) return null; const c = S.model.bm.cells.find(x => S.bmSel.has(x.id)); return c ? { g: { __cell: c }, c: S.model.root, off: [0, 0, 0] } : null; };
  const _gD = gripDefs; gripDefs = function (g, off) { if (g && g.__cell) return bmGripDefs(g.__cell); if (g && g.par && g.par.bmk && g.par.type === 'wall') return bmWallGrip(g); return _gD.apply(this, arguments); };
  const _gU = gripUp; gripUp = function () { const D = GRIP.drag; _gU.apply(this, arguments); if (D && D.moved && D.d.end) D.d.end(); };
  /* enganxament: a més dels punts del model, vèrtexs d'altres espais i els eixos (projecció perpendicular) */
  const _gS = gripSnap; gripSnap = function (mx, my, d) {
    let best = _gS.apply(this, arguments); const t = gripTarget(); if (!t || !t.g || !t.g.__cell || !S.model.bm) return best;
    const sd = p => { const s = toScreen(p); return s.z > 1 ? Infinity : Math.hypot(s.x - mx, s.y - my); }; let bd = best ? sd([best.p[0], best.p[1], d.z]) : 11;
    for (const o of S.model.bm.cells) { if (o === t.g.__cell) continue; for (const q of o.pts) { const dd = sd([q[0], q[1], d.z]); if (dd < bd - 0.5) { bd = dd; best = { p: q.slice(), label: 'Vèrtex de «' + o.name + '»' }; } } }
    if (!best && S.show.grids) { const ray = mouseRay(mx, my); if (Math.abs(ray.d[2]) > 1e-6) { const k = (d.z - ray.o[2]) / ray.d[2], q = [ray.o[0] + ray.d[0] * k, ray.o[1] + ray.d[1] * k];
      for (const g of S.model.grids) { const pr = (() => { const dd = [g.b[0] - g.a[0], g.b[1] - g.a[1]], L2 = dd[0] * dd[0] + dd[1] * dd[1] || 1, tt = ((q[0] - g.a[0]) * dd[0] + (q[1] - g.a[1]) * dd[1]) / L2; return [g.a[0] + dd[0] * tt, g.a[1] + dd[1] * tt]; })();
        const ds = sd([pr[0], pr[1], d.z]); if (ds < 8) { best = { p: pr, label: 'Sobre l’eix ' + g.name }; break; } } } }
    return best; };
}

/* v0.72 · agafador del mur generat: arrossegar perpendicularment el desplaça respecte al límit (s'enganxa a cara interior, eix i cara exterior) */
function bmWallGrip(g) {
  const p = g.par, d = [p.b[0] - p.a[0], p.b[1] - p.a[1]], L = Math.hypot(d[0], d[1]) || 1, n = [-d[1] / L, d[0] / L], m = [(p.a[0] + p.b[0]) / 2, (p.a[1] + p.b[1]) / 2], z = parZ(S.model, p).base, jo = p.jo || 0, t = p.t;
  return [{ key: 'wo', cls: 'e', p: [m[0] + n[0] * jo, m[1] + n[1] * jo, z], mode: 'xy', z, title: 'Arrossega per moure el mur respecte al límit de l’espai (s’enganxa: cara al límit, centrat) · Ctrl: lliure',
    end: () => refreshAll(),
    set: q => { let o = (q[0] - m[0]) * n[0] + (q[1] - m[1]) * n[1], snap = null; if (!GRIP.drag || !GRIP.drag.ctrl) for (const [s, k] of [[t / 2, 1], [0, 0], [-t / 2, -1]]) if (Math.abs(o - s) < Math.max(0.02, t * 0.15)) { o = s; snap = k; } o = Math.round(o * 1000) / 1000;
      /* enganxat a una cara o a l'eix: es guarda com a posició (segueix el gruix si canvia); lliure: desfasament */
      const bm = S.model.bm, fo = Object.assign({}, bm.fo[p.bmk]), ext = /:x:/.test(p.bmk); delete fo.place; delete fo.off;
      if (snap === null) fo.off = o; else fo.place = snap === 0 ? 'c' : snap > 0 ? (ext ? 'in' : 'l') : (ext ? 'out' : 'r');
      bm.fo[p.bmk] = fo; p.jo = o; p._bm = { t: p.t, jo: o, just: p.just }; } }];
}

/* ---------- quadre de superfícies (v0.68) ---------- */
const bmF = v => (Math.round(v * 100) / 100).toLocaleString('ca-ES', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
/* files en format de llistat (també per al Taller i el CSV) */
function bmAreaList(kind) {
  const T = BM.areaTable(bmEnsure(), bmLv());
  if (kind === 'lv') return { title: 'Quadre de superfícies per nivell', head: ['Nivell', 'Espais', 'Útil m²', 'Construïda m²'], rows: T.levels.map(l => [l.name, l.n, bmF(l.util), bmF(l.constr)]).concat([['Total', T.levels.reduce((s, l) => s + l.n, 0), bmF(T.tot.util), bmF(T.tot.constr)]]) };
  if (kind === 'fn') return { title: 'Superfície útil per funció', head: ['Funció', 'Útil m²'], rows: T.fns.map(f => [f.fn, bmF(f.util)]) };
  return { title: 'Quadre de superfícies', head: ['Nivell', 'Espai', 'Funció', 'Útil m²', 'Objectiu m²', 'Desv.'], rows: T.rows.map(r => [r.lvName, r.name, r.fn, bmF(r.util), r.target ? bmF(r.target) : '', r.dev == null ? '' : (r.dev > 0 ? '+' : '') + bmF(r.dev * 100) + ' %']) };
}
const bmCSV = L => '\uFEFF' + [L.head].concat(L.rows).map(r => r.map(v => { let s = String(v == null ? '' : v); if (/^[=+\-@\t\r]/.test(s) && !/^[+\-]?[\d.,]+( %)?$/.test(s)) s = "'" + s; /* evita fórmules en obrir el CSV */ return /[;"\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s; }).join(';')).join('\r\n');
function bmAreasDlg() {
  const tab = L => '<h4>' + esc(L.title) + '</h4><table class="bmtab"><tr>' + L.head.map(h => '<th>' + esc(h) + '</th>').join('') + '</tr>' + L.rows.map(r => '<tr>' + r.map((v, i) => '<td' + (i >= L.head.length - 3 && /m²|Desv/.test(L.head[i]) || /m²/.test(L.head[i]) ? ' class="num"' : '') + '>' + esc(String(v)) + '</td>').join('') + '</tr>').join('') + '</table>';
  const A = bmAreaList('cell'), B = bmAreaList('lv'), C = bmAreaList('fn');
  dlg('<h3>Quadre de superfícies</h3><div class="bmgrid"><div>' + tab(A) + '</div><div>' + tab(B) + tab(C) + '<p class="dim" style="margin-top:8px">Útil: superfície de l’espai menys la part dels murs que hi entra (segons el gruix i la posició de cada cara). Construïda: espais que neixen al nivell més la part exterior de les façanes. Les dobles alçades compten al nivell on neixen.</p></div></div>' +
    '<div class="bmbtns"><button class="btn" id="baCsv">Exporta CSV (espais)</button><button class="btn" id="baCsv2">Exporta CSV (nivells)</button><button class="btn" id="baCopy">Copia (tabulat)</button></div>');
  const name = s => baseName() + '-' + s + '.csv';
  $('baCsv').onclick = () => download(name('superficies-espais'), bmCSV(A), 'text/csv');
  $('baCsv2').onclick = () => download(name('superficies-nivells'), bmCSV(B), 'text/csv');
  $('baCopy').onclick = () => { const t = [A.head].concat(A.rows).map(r => r.join('\t')).join('\n'); try { navigator.clipboard.writeText(t).then(() => toast('Quadre copiat')); } catch (e) { toast('No s’ha pogut copiar'); } };
}
/* node «Quadre de superfícies» per als llistats dels plànols (Taller) */
if (typeof NT !== 'undefined' && typeof gListData === 'function') {
  NT.lsurf = { cat: 'lst', name: 'Quadre de superfícies', ico: '▦', ins: [], out: 'list' };
  NDEF.lsurf = () => ({ name: 'Quadre de superfícies', kind: 'cell' });
  NF.lsurf = [['kind', 'Contingut', 'sel', () => [['cell', 'Per espai'], ['lv', 'Per nivell'], ['fn', 'Per funció']], 1], ['name', 'Títol', 'text', null, 0]];
  const _gl = gListData; gListData = function (l) { if (l.t === 'lsurf') { const L = bmAreaList(l.p.kind || 'cell'); if (l.p.name && l.p.name !== 'Quadre de superfícies') L.title = l.p.name; return L; } return _gl.apply(this, arguments); };
  if (typeof GX !== 'undefined') GX.lsurf = (n, b, d) => { gWide(d, 470); const L = gListData(n), w = el('div', 'gc-tw'); w.onwheel = e => e.stopPropagation(); const sm = el('div', 'gc-sum'); sm.innerHTML = 'Del B-model · ' + L.rows.length + ' files'; b.appendChild(sm); w.appendChild(gListTable(L, 10)); b.appendChild(w); gListBtn(n, b, L); };
  if (typeof GI !== 'undefined') GI.lsurf = (n, ins) => { const s = el('section'), L = gListData(n); s.appendChild(el('h5', '', esc(L.title))); s.appendChild(gListTable(L)); s.appendChild(el('div', 'gc-sum', 'Connecta’l a «Llistats» d’un plànol per dibuixar-lo.')); ins.appendChild(s); };
  if (typeof GSPT !== 'undefined' && !GSPT.planols.includes('lsurf')) GSPT.planols.push('lsurf');
}

/* ---------- avaluació i coherència (v0.66) ---------- */
/* una sola avaluació per refresc (render, panell i clics la comparteixen) */
function bmEvaluate() { if (!BM_EVAL) BM_EVAL = BM.evaluate(bmEnsure(), bmLv(), S.model.grids); return BM_EVAL; }
function bmEvalPick(ids) {
  const bm = bmEnsure(), cs = bm.cells.filter(c => ids.includes(c.id)); if (!cs.length) return;
  S.bmSel = new Set(cs.map(c => c.id)); if (!cs.some(c => BM.cellSpan(c, bmLv()).includes(S.level))) setLevel(cs[0].lv); else { bmRender(); renderTray(); }
}
function bmSnapGrids(all) {
  const bm = bmEnsure(); if (!S.model.grids.length) { toast('No hi ha eixos'); return; }
  const ids = all || !S.bmSel.size ? null : [...S.bmSel], tol = Math.max(0.05, Math.min(0.6, (+bm.str.span || 6) / 10));
  pushUndo(); const n = BM.snapToGrids(bm, S.model.grids, tol, ids); refreshAll(); toast(n ? n + ' vèrtexs ajustats als eixos (tolerància ' + fmt(tol, 2) + ' m)' : 'Cap vèrtex prou a prop d’un eix');
}
function bmEvalHTML(bm) {
  const ev = bmEvaluate(), ic = { err: '✕', warn: '!', ok: '✓', info: 'i' }, ord = { err: 0, warn: 1, info: 2, ok: 3 };
  if (!ev.length) return '<p class="dim">Res a avaluar encara.</p>';
  const n = k => ev.filter(x => x.lvl === k).length;
  return '<div class="dim" style="font-size:11px">' + n('err') + ' errors · ' + n('warn') + ' avisos · ' + n('ok') + ' correctes</div><div class="bmlist">' + ev.slice().sort((a, b) => ord[a.lvl] - ord[b.lvl]).map((x, i) => '<div class="bmev ' + x.lvl + '" data-ev="' + i + '" title="' + (x.ids.length ? 'Clic: selecciona els espais' : '') + '"><i>' + ic[x.lvl] + '</i><span>' + esc(x.msg) + '</span></div>').join('') + '</div>';
}

/* ---------- límits d'espai a l'IFC (v0.69) ----------
   IfcRelSpaceBoundary entre cada IfcSpace i el mur o forjat generat que el limita, amb la geometria
   de la cara com a IfcCurveBoundedPlane en coordenades de l'espai (relatives a la planta). */
function bmBoundaries(x) {
  const bm = S.model && S.model.bm; if (!bm || !bm.cells.length) return 0;
  const { E, G, oh, idOf, rf } = x, L = bmLv(), byKey = new Map(bmGenGroups().map(g => [g.par.bmk, g])); let n = 0;
  const P3 = p => E('IFCCARTESIANPOINT((' + p.map(rf).join(',') + '))'), D3 = d => E('IFCDIRECTION((' + d.map(rf).join(',') + '))');
  const plane = (o, z, xd) => E('IFCPLANE(' + E('IFCAXIS2PLACEMENT3D(' + P3(o) + ',' + D3(z) + ',' + D3(xd) + ')') + ')');
  const cbp = (pl, pts2) => { const ps = pts2.map(p => E('IFCCARTESIANPOINT((' + rf(p[0]) + ',' + rf(p[1]) + '))')); ps.push(ps[0]); return E('IFCCURVEBOUNDEDPLANE(' + pl + ',' + E('IFCPOLYLINE((' + ps.join(',') + '))') + ',())'); };
  const rel = (sp, elId, geo, ext, tag) => { E('IFCRELSPACEBOUNDARY(' + G('sb' + tag) + ',' + oh + ',$,$,' + sp + ',' + elId + ',' + E('IFCCONNECTIONSURFACEGEOMETRY(' + geo + ',$)') + ',.PHYSICAL.,' + (ext ? '.EXTERNAL.' : '.INTERNAL.') + ')'); n++; };
  for (const s of BM.topology(bm, L)) {
    const g = byKey.get(s.key), el = g && idOf.get(g.id); if (!el) continue;
    const d = [s.b[0] - s.a[0], s.b[1] - s.a[1]], len = Math.hypot(d[0], d[1]); if (len < 1e-4) continue; const u = [d[0] / len, d[1] / len, 0];
    for (const cid of [s.l, s.r]) {
      if (cid == null) continue; const c = bm.cells.find(q => q.id === cid), sp = idOf.get('bmsp' + cid); if (!c || !sp) continue;
      const [z0, z1] = bmCellZ(c), lb = L.find(l => l.id === s.lv), zb = (lb ? lb.elev : z0) - z0, zt = Math.min(z1, BM.nextLv(L, s.lv) ? BM.nextLv(L, s.lv).elev : z1) - z0;
      const nIn = cid === s.l ? [-u[1], u[0], 0] : [u[1], -u[0], 0]; /* normal cap a dins de l'espai; X = u, Z = −normal (cap al mur), Y = amunt */
      const zdir = [-nIn[0], -nIn[1], 0], yv = [zdir[1] * u[2] - zdir[2] * u[1], zdir[2] * u[0] - zdir[0] * u[2], zdir[0] * u[1] - zdir[1] * u[0]], up = yv[2] >= 0 ? 1 : -1;
      const xd = up > 0 ? u : [-u[0], -u[1], 0], o = up > 0 ? [s.a[0], s.a[1], zb] : [s.b[0], s.b[1], zb];
      rel(sp, el, cbp(plane(o, zdir, xd), [[0, 0], [len, 0], [len, zt - zb], [0, zt - zb]]), s.r == null, s.key + ':' + cid);
    }
  }
  for (const g of byKey.values()) {
    if (g.par.type !== 'slab') continue; const el = idOf.get(g.id); if (!el) continue; const slab = [BM.ccw(g.par.pts)];
    for (const c of bm.cells) {
      const t = BM.cellTop(c, L), bot = c.lv === g.par.lv, top = t && t.id === g.par.lv; if (!bot && !top) continue; const sp = idOf.get('bmsp' + c.id); if (!sp) continue;
      const [z0, z1] = bmCellZ(c), z = bot ? 0 : z1 - z0, k = 0;
      BM.pieces(BM.inter(BM.cellMP(c), slab)).forEach((pc, i) => { if (BM.area(pc.outer) < 0.01) return; const ring = bot ? pc.outer.slice().reverse() : pc.outer;
        rel(sp, el, cbp(plane([0, 0, z], bot ? [0, 0, -1] : [0, 0, 1], [1, 0, 0]), ring.map(p => [p[0], bot ? -p[1] : p[1]])), false, 'h' + g.par.bmk + ':' + c.id + ':' + i); });
    }
  }
  return n;
}

/* ---------- panell «Projecte» ---------- */
function bmPanel(b) {
  const bm = bmEnsure(), sA = bm.site.pts ? Math.abs(BM.area(bm.site.pts)) : 0;
  const bl = bm.site.pts ? BM.mpArea(BM.buildable(bm.site.pts, bm.urb, bm.site.front)) : 0, nl = S.model.levels.filter(l => l.bm).length, ng = S.model.grids.filter(g => g.bm).length;
  const sec = (t, body) => '<div class="bmsec"><h4>' + t + '</h4>' + body + '</div>';
  b.innerHTML = sec('Estructurador', kv([['Parcel·la', sA ? bmArea(sA) + (bm.site.ref ? ' · ' + esc(bm.site.ref) : '') : '—'], ['Àrea edificable', bl ? bmArea(bl) : '—'], ['AMR · plantes', fmt(bm.urb.amr, 2) + ' m · ' + bm.urb.plantes], ['Nivells · eixos', nl + ' · ' + ng]]) +
    '<div class="bmbtns"><button class="btn sm" data-a="str">Estructurador…</button><button class="btn sm" data-a="gen">Genera nivells i eixos</button></div>') +
    sec('Envolvent', bmEnvTable(bm) + '<div class="bmbtns"><button class="btn sm" data-a="eadd" title="Afegeix la cara horitzontal seleccionada a l’envolvent del nivell de treball">+ cara</button><button class="btn sm" data-a="esub" title="Resta la cara seleccionada de l’envolvent del nivell de treball">− cara</button><button class="btn sm" data-a="ereset" title="Torna a l’envolvent automàtica (urbanisme) del nivell de treball">Automàtica</button><button class="btn sm" data-a="eup" title="Copia l’envolvent del nivell de treball als nivells superiors">Copia amunt</button></div>');
  b.innerHTML += sec('Espais', bmCellsTable(bm) + '<div class="bmbtns"><button class="btn sm" data-a="cnew" title="Converteix les cares horitzontals seleccionades en espais del nivell de treball (encaix: l’espai nou retalla els existents)">Cara → espai</button><button class="btn sm" data-a="csplit" title="Divideix els espais amb les línies seleccionades">Divideix</button><button class="btn sm" data-a="cmerge">Uneix</button><button class="btn sm" data-a="cdbl" title="Doble alçada: l’espai travessa el nivell superior">Doble alçada</button><button class="btn sm" data-a="cwall" title="Posició del gruix de cada cara de l’espai seleccionat">Murs…</button><button class="btn sm" data-a="cdel">Esborra</button></div>');
  { const cmp = BM.progCompare(bm), tot = bm.prog.rows.reduce((s, r) => s + (r.area || 0), 0), real = cmp.reduce((s, x) => s + x.real, 0), miss = cmp.filter(x => !x.cells.length).length;
    b.innerHTML += sec('Superfícies', (() => { const T = BM.areaTable(bm, bmLv()); return T.levels.length ? kv([['Útil', bmArea(T.tot.util)], ['Construïda', bmArea(T.tot.constr)]]) : '<p class="dim">Sense espais.</p>'; })() + '<div class="bmbtns"><button class="btn sm" data-a="areas">Quadre de superfícies…</button></div>');
    b.innerHTML += sec('Programa', (bm.prog.rows.length ? kv([['Espais', bm.prog.rows.length + (miss ? ' · ' + miss + ' sense assignar' : '')], ['Objectiu', bmArea(tot)], ['Real', bmArea(real)]]) : '<p class="dim">Importa un CSV amb el programa de necessitats.</p>') + '<div class="bmbtns"><button class="btn sm" data-a="pcsv">Importa CSV…</button><button class="btn sm" data-a="pdlg">Programa i graf…</button><button class="btn sm" data-a="psk">Genera esbós</button></div>'); }
  { const n = bmGenGroups(), cnt = t => n.filter(g => g.par.type === t).length, ck = (k, l) => '<label class="ag" style="margin-right:10px"><input type="checkbox" data-g="' + k + '"' + (bm.gen[k] ? ' checked' : '') + '> ' + l + '</label>';
    b.innerHTML += sec('Construcció', '<div>' + ck('walls', 'Murs') + ck('slabs', 'Forjats') + ck('cols', 'Pilars als eixos') + '</div>' + kv([['Generats', cnt('wall') + ' murs · ' + cnt('slab') + ' forjats · ' + cnt('column') + ' pilars']]) + '<div class="bmbtns"><button class="btn sm" data-a="ftypes">Tipus…</button><button class="btn sm" data-a="foff" title="Deixa sense mur les cares dels murs generats seleccionats">Cara oberta</button><button class="btn sm" data-a="fthk">Gruix de cara…</button><button class="btn sm" data-a="fpos" title="On queda el gruix del mur respecte al límit dels espais">Posició…</button><button class="btn sm" data-a="roof" title="Crea una coberta sobre els espais seleccionats que cobreix les façanes">Coberta…</button></div>'); }
  b.innerHTML += sec('Avaluació', bmEvalHTML(bm) + '<div class="bmbtns"><button class="btn sm" data-a="snap" title="Ajusta als eixos propers els vèrtexs dels espais seleccionats (o de tots)">Ajusta als eixos</button></div>');
  { const evs = bmEvaluate().slice().sort((a, b) => ({ err: 0, warn: 1, info: 2, ok: 3 })[a.lvl] - ({ err: 0, warn: 1, info: 2, ok: 3 })[b.lvl]); b.querySelectorAll('.bmev[data-ev]').forEach(r => { const x = evs[+r.dataset.ev]; if (x && x.ids.length) r.onclick = () => bmEvalPick(x.ids); }); }
  b.querySelectorAll('input[data-g]').forEach(i => i.onchange = () => bmGenToggle(i.dataset.g));
  b.querySelectorAll('button[data-a]').forEach(x => x.onclick = () => ({ roof: bmRoofFromCells, cwall: () => bmCellWallsDlg(), fpos: bmFacePlaceDlg, areas: bmAreasDlg, snap: () => bmSnapGrids(false), ftypes: bmTypesDlg, foff: bmFaceOff, fthk: bmFaceThick, str: bmStructDlg, gen: bmGenerateStructure, eadd: () => bmEnvOp('add'), esub: () => bmEnvOp('sub'), ereset: () => bmEnvOp('reset'), eup: bmEnvCopyUp, cnew: () => bmCellFromSel(), csplit: bmCellsSplitSel, cmerge: bmCellsMerge, cdbl: bmCellDouble, cdel: bmCellsDelete, pcsv: bmImportCSV, pdlg: bmProgDlg, psk: () => bmSketch() })[x.dataset.a]());
  b.querySelectorAll('.bmrow[data-c]').forEach(r => { const id = +r.dataset.c; r.onclick = e => { if (e.ctrlKey || e.metaKey || e.shiftKey) { S.bmSel.has(id) ? S.bmSel.delete(id) : S.bmSel.add(id); } else S.bmSel = new Set([id]); bmRender(); renderTray(); }; r.ondblclick = () => bmCellEdit(id); });
  b.querySelectorAll('.bmrow[data-lv]').forEach(r => r.onclick = () => { setLevel(+r.dataset.lv); });
}
function bmEnvTable(bm) {
  const F = BM.floorLevels(bmLv()).slice().reverse(); let tot = 0;
  const rows = F.map(l => { const a = BM.mpArea(BM.envOf(bm, l.id)); tot += a; return '<div class="bmrow' + (l.id === S.level ? ' on' : '') + '" data-lv="' + l.id + '"><b style="background:#FFE100;opacity:' + (a ? 1 : .2) + '"></b><span>' + esc(l.name) + (bm.envMan[l.id] ? ' <span class="dim">· manual</span>' : '') + '</span><em>' + fmt(a, 2) + ' m²</em></div>'; }).join('');
  const ev = bmEvaluate().filter(x => ['edif', 'ocup', 'amr'].includes(x.code));
  return '<div class="bmlist">' + rows + '</div>' + kv([['Sostre', bmArea(tot)]]) + ev.map(x => '<div class="bmev ' + x.lvl + '"><i>' + (x.lvl === 'ok' ? '✓' : x.lvl === 'err' ? '✕' : '!') + '</i><span>' + esc(x.msg) + '</span></div>').join('');
}
function bmMenu() {
  return [{ l: 'Estructurador…', f: bmStructDlg }, { l: 'Parcel·la', sub: [{ l: 'Des de la cara seleccionada', f: bmSiteFromSel }, { l: 'Importa GML del Cadastre…', f: bmImportGML }] }, { l: 'Importa paràmetres urbanístics (JSON)…', f: bmImportUrb }, { l: 'Genera nivells i eixos', f: bmGenerateStructure }, { sep: 1 },
    { l: 'Envolvent', sub: [{ l: 'Afegeix la cara seleccionada (nivell de treball)', f: () => bmEnvOp('add') }, { l: 'Resta la cara seleccionada (nivell de treball)', f: () => bmEnvOp('sub') }, { l: 'Substitueix per la cara seleccionada', f: () => bmEnvOp('set') }, { l: 'Buida el nivell de treball', f: () => bmEnvOp('clear') }, { l: 'Torna a l’envolvent automàtica', f: () => bmEnvOp('reset') }, { sep: 1 }, { l: 'Copia als nivells superiors', f: bmEnvCopyUp }, { l: 'Importa volumetria (JSON / GeoJSON)…', f: bmImportEnv }, { sep: 1 }, { l: 'Mostra l’envolvent', f: () => { S.show.bmEnv = S.show.bmEnv === false; refreshAll(); }, ck: () => S.show.bmEnv !== false }] }, { sep: 1 },
    { l: 'Espais', sub: [{ l: 'Converteix la cara seleccionada en espai', f: () => bmCellFromSel() }, { l: 'Divideix espais amb les línies seleccionades', f: bmCellsSplitSel }, { l: 'Uneix els espais seleccionats', f: bmCellsMerge }, { l: 'Doble alçada (activa/desactiva)', f: bmCellDouble }, { l: 'Edita l’espai seleccionat…', f: () => { const c = bmSelCells()[0]; if (c) bmCellEdit(c.id); else toast('Selecciona un espai al panell Projecte'); } }, { l: 'Murs de l’espai (posició del gruix)…', f: () => bmCellWallsDlg() }, { l: 'Esborra els espais seleccionats', f: bmCellsDelete }, { sep: 1 }, { l: 'Mostra el gruix dels murs (sense generar)', f: () => { S.show.bmWallPrev = S.show.bmWallPrev === false; refreshAll(); }, ck: () => S.show.bmWallPrev !== false }, { l: 'Mostra els espais', f: () => { S.show.bmCells = S.show.bmCells === false; refreshAll(); }, ck: () => S.show.bmCells !== false }, { l: 'Mostra les etiquetes d’espai', f: () => { S.show.bmLabels = S.show.bmLabels === false; refreshAll(); }, ck: () => S.show.bmLabels !== false }] }, { sep: 1 },
    { l: 'Programa', sub: [{ l: 'Importa programa de necessitats (CSV)…', f: bmImportCSV }, { l: 'Programa i graf de relacions…', f: bmProgDlg }, { l: 'Genera esbós d’espais (tots els nivells)', f: () => bmSketch() }, { l: 'Genera esbós al nivell de treball', f: () => bmSketch(S.level) }, { l: 'Vincula espais pel nom', f: bmProgAssignByName }] }, { sep: 1 },
    { l: 'Quadre de superfícies…', f: bmAreasDlg }, { sep: 1 },
    { l: 'Construcció', sub: [{ l: 'Genera murs', f: () => bmGenToggle('walls'), ck: () => S.model.bm && S.model.bm.gen.walls }, { l: 'Genera forjats', f: () => bmGenToggle('slabs'), ck: () => S.model.bm && S.model.bm.gen.slabs }, { l: 'Genera pilars als eixos', f: () => bmGenToggle('cols'), ck: () => S.model.bm && S.model.bm.gen.cols }, { l: 'Murs fins a la coberta inclinada', f: () => { const bm = bmEnsure(); pushUndo(); bm.gen.roofWalls = bm.gen.roofWalls === false; refreshAll(); }, ck: () => S.model.bm && S.model.bm.gen.roofWalls !== false }, { sep: 1 }, { l: 'Coberta sobre els espais seleccionats…', f: bmRoofFromCells }, { l: 'Voladís de la coberta seleccionada…', f: () => bmRoofOvDlg() }, { sep: 1 }, { l: 'Tipus constructius per defecte…', f: bmTypesDlg }, { l: 'Deixa oberta la cara (murs seleccionats)', f: bmFaceOff }, { l: 'Gruix de la cara (murs seleccionats)…', f: bmFaceThick }, { l: 'Posició del mur respecte a l’espai…', f: bmFacePlaceDlg }, { l: 'Esborra les excepcions de cara', f: bmFaceReset }] }, { sep: 1 },
    { l: 'Avaluació', sub: [{ l: 'Ajusta els espais seleccionats als eixos', f: () => bmSnapGrids(false) }, { l: 'Ajusta tots els espais als eixos', f: () => bmSnapGrids(true) }, { l: 'Mostra l’avaluació', f: () => { LAY.act[tabColOf('prj')] = 'prj'; laySave(); renderTray(); } }] }, { sep: 1 },
    { l: 'Mostra el B-model', f: () => { S.show.bm = S.show.bm === false; refreshAll(); }, ck: () => S.show.bm !== false }];
}
