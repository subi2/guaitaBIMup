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
}

/* ---------- representació ---------- */
function bmRing3(r, z, mat) {
  const pts = r.map(p => new THREE.Vector3(p[0], p[1], z)); pts.push(pts[0].clone());
  const l = new THREE.Line(new THREE.BufferGeometry().setFromPoints(pts), mat); l.computeLineDistances(); l.renderOrder = 5; gBM.add(l); return l;
}
const matBmEnv = new THREE.MeshBasicMaterial({ color: BMCOL.env, transparent: true, opacity: 0.08, depthWrite: false, side: THREE.DoubleSide });
const matBmEnvL = new THREE.LineBasicMaterial({ color: BMCOL.env, transparent: true, opacity: 0.55 });
/* prisma translúcid d'un multipolígon entre z0 i z1 */
function bmPrism(mp, z0, z1, mat, matL) {
  for (const pc of BM.pieces(mp)) {
    const sh = new THREE.Shape(pc.outer.map(p => new THREE.Vector2(p[0], p[1])));
    for (const h of pc.holes) sh.holes.push(new THREE.Path(h.map(p => new THREE.Vector2(p[0], p[1]))));
    const g = new THREE.ExtrudeGeometry(sh, { depth: Math.max(0.01, z1 - z0), bevelEnabled: false }); g.translate(0, 0, z0);
    const m = new THREE.Mesh(g, mat); m.renderOrder = 2; m.userData.bm = 1; gBM.add(m);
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
function bmRender() {
  disposeGroup(gBM); const bm = S.model && S.model.bm; if (!bm || S.show.bm === false) return;
  if (bm.site.pts && bm.site.pts.length > 2) {
    bmRing3(bm.site.pts, 0.01, matBmSite);
    for (const r of BM.buildable(bm.site.pts, bm.urb, bm.site.front)) bmRing3(r, 0.02, matBmBuild);
  }
  if (S.show.bmEnv !== false) for (const l of BM.floorLevels(bmLv())) { if (l.hidden) continue; const mp = BM.envOf(bm, l.id); if (mp.length) bmPrism(mp, l.elev, bmLvTop(l), matBmEnv, matBmEnvL); }
  if (S.show.bmCells !== false) for (const c of bm.cells) bmRenderCell(c);
}

/* ---------- espais (v0.63) ---------- */
S.bmSel = new Set();
const BM_FN_COLS = ['#D7F74A', '#FF2DCB', '#00E5FF', '#FFE100', '#FF8A3D', '#8C7CFF', '#3DDC97', '#FF5E7A', '#5EB1FF', '#C9A26B'];
function bmFnColor(fn) { let h = 0; for (const ch of String(fn || '—')) h = (h * 31 + ch.charCodeAt(0)) >>> 0; return BM_FN_COLS[h % BM_FN_COLS.length]; }
const BM_MATS = new Map();
function bmCellMat(col, sel) { const k = col + sel; if (!BM_MATS.has(k)) BM_MATS.set(k, [new THREE.MeshBasicMaterial({ color: col, transparent: true, opacity: sel ? 0.55 : 0.28, depthWrite: false, side: THREE.DoubleSide }), new THREE.LineBasicMaterial({ color: sel ? 0xffffff : col, transparent: true, opacity: sel ? 1 : 0.8 })]); return BM_MATS.get(k); }
function bmCellZ(c) { const L = bmLv(), b = L.find(l => l.id === c.lv), t = BM.cellTop(c, L); const z0 = b ? b.elev : 0; return [z0, t ? t.elev : z0 + (+S.model.bm.str.h || 3)]; }
/* plans de la cara inferior de les cobertes que neixen al nivell de cap de la cel·la */
function bmRoofPlanes(c) {
  const t = BM.cellTop(c, bmLv()); if (!t) return []; const out = [];
  eachContainer(S.model.root, [0, 0, 0], (cc, off) => { for (const g of cc.groups.values()) { if (!g.par || g.par.type !== 'roof' || g.par.lv !== t.id) continue;
    const o = V.add(off, g.t || [0, 0, 0]);
    for (const f of g.faces.values()) { if (f.n[2] > -0.05) continue; const p = V.add(g.verts.get(f.loop[0]).p, o), pl = BM.planeFromFace(f.n, p); if (pl && !out.some(q => Math.abs(q.a - pl.a) < 1e-6 && Math.abs(q.b - pl.b) < 1e-6 && Math.abs(q.c - pl.c) < 1e-4)) out.push(pl); } } });
  return out;
}
function bmCellPieces(c) { return BM.roofPieces(BM.cellMP(c), bmRoofPlanes(c)); }
function bmCellVolume(c) { const [z0, z1] = bmCellZ(c); return bmCellPieces(c).reduce((s, p) => s + BM.pieceVolume(p, z0, z1), 0); }
function bmRenderCell(c) {
  const [z0, z1] = bmCellZ(c), sel = S.bmSel.has(c.id), [m, ml] = bmCellMat(bmFnColor(c.fn || c.name), sel), g = 0.03;
  for (const pc of bmCellPieces(c)) {
    if (!pc.plane) { bmPrism([pc.outer].concat(pc.holes), z0 + g, z1 - g, m, ml); continue; }
    /* prisma amb la tapa sobre el pla de la coberta */
    const zt = p => Math.max(z0 + 2 * g, BM.planeZ(pc.plane, p) - g), pos = [], add = (a, b, cc) => pos.push(...a, ...b, ...cc);
    const sh = new THREE.Shape(pc.outer.map(p => new THREE.Vector2(p[0], p[1]))); for (const h of pc.holes) sh.holes.push(new THREE.Path(h.map(p => new THREE.Vector2(p[0], p[1]))));
    const tg = new THREE.ShapeGeometry(sh), tp = tg.attributes.position, idx = tg.index ? tg.index.array : [...Array(tp.count).keys()];
    for (let i = 0; i < idx.length; i += 3) { const P = [0, 1, 2].map(k => [tp.getX(idx[i + k]), tp.getY(idx[i + k])]); add(...P.map(p => [p[0], p[1], z0 + g])); add(...P.map(p => [p[0], p[1], zt(p)])); }
    tg.dispose();
    for (const ring of [pc.outer].concat(pc.holes)) for (let i = 0; i < ring.length; i++) { const a = ring[i], b = ring[(i + 1) % ring.length]; add([a[0], a[1], z0 + g], [b[0], b[1], z0 + g], [b[0], b[1], zt(b)]); add([a[0], a[1], z0 + g], [b[0], b[1], zt(b)], [a[0], a[1], zt(a)]); }
    const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    const mesh = new THREE.Mesh(geo, m); mesh.renderOrder = 3; gBM.add(mesh); gBM.add(new THREE.LineSegments(new THREE.EdgesGeometry(geo, 20), ml));
  }
}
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
    '<label class="bmf"><span>Programa</span><select id="bcP">' + prog + '</select></label>' + kv([['Superfície', bmArea(BM.cellArea(c))], ['Volum', fmt(bmCellVolume(c), 2) + ' m³']]) + '<div class="bmbtns"><button class="btn acc" id="bcOk">Aplica</button></div>');
  $('bcOk').onclick = () => { pushUndo(); c.name = $('bcN').value.trim() || c.name; c.fn = $('bcF').value.trim(); c.lv = +$('bcL').value; const t = $('bcT').value; if (t === '' || +t === c.lv) c.lvTop = null; else BM.cellDouble(bm, c.id, +t, bmLv()); c.prog = $('bcP').value ? +$('bcP').value : null; $('dlg').classList.remove('show'); refreshAll(); };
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
  const gen = BM.levelsFrom(bm.urb, bm.str), L = S.model.levels.slice().sort((a, b) => a.elev - b.elev), kept = [];
  gen.forEach((g, i) => { let l = L[i]; if (!l) { l = { id: S.model.nid++ }; S.model.levels.push(l); } Object.assign(l, { name: g.name, elev: g.elev, role: g.role, bm: true }); kept.push(l.id); });
  for (const l of L.slice(gen.length)) { if (!l.bm) continue; if (bmLevelUsed(l.id)) { l.bm = false; continue; } S.model.levels.splice(S.model.levels.indexOf(l), 1); }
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

/* ---------- panell «Projecte» ---------- */
function bmPanel(b) {
  const bm = bmEnsure(), sA = bm.site.pts ? Math.abs(BM.area(bm.site.pts)) : 0;
  const bl = bm.site.pts ? BM.mpArea(BM.buildable(bm.site.pts, bm.urb, bm.site.front)) : 0, nl = S.model.levels.filter(l => l.bm).length, ng = S.model.grids.filter(g => g.bm).length;
  const sec = (t, body) => '<div class="bmsec"><h4>' + t + '</h4>' + body + '</div>';
  b.innerHTML = sec('Estructurador', kv([['Parcel·la', sA ? bmArea(sA) + (bm.site.ref ? ' · ' + esc(bm.site.ref) : '') : '—'], ['Àrea edificable', bl ? bmArea(bl) : '—'], ['AMR · plantes', fmt(bm.urb.amr, 2) + ' m · ' + bm.urb.plantes], ['Nivells · eixos', nl + ' · ' + ng]]) +
    '<div class="bmbtns"><button class="btn sm" data-a="str">Estructurador…</button><button class="btn sm" data-a="gen">Genera nivells i eixos</button></div>') +
    sec('Envolvent', bmEnvTable(bm) + '<div class="bmbtns"><button class="btn sm" data-a="eadd" title="Afegeix la cara horitzontal seleccionada a l’envolvent del nivell de treball">+ cara</button><button class="btn sm" data-a="esub" title="Resta la cara seleccionada de l’envolvent del nivell de treball">− cara</button><button class="btn sm" data-a="ereset" title="Torna a l’envolvent automàtica (urbanisme) del nivell de treball">Automàtica</button><button class="btn sm" data-a="eup" title="Copia l’envolvent del nivell de treball als nivells superiors">Copia amunt</button></div>');
  b.innerHTML += sec('Espais', bmCellsTable(bm) + '<div class="bmbtns"><button class="btn sm" data-a="cnew" title="Converteix les cares horitzontals seleccionades en espais del nivell de treball (encaix: l’espai nou retalla els existents)">Cara → espai</button><button class="btn sm" data-a="csplit" title="Divideix els espais amb les línies seleccionades">Divideix</button><button class="btn sm" data-a="cmerge">Uneix</button><button class="btn sm" data-a="cdbl" title="Doble alçada: l’espai travessa el nivell superior">Doble alçada</button><button class="btn sm" data-a="cdel">Esborra</button></div>');
  b.querySelectorAll('button[data-a]').forEach(x => x.onclick = () => ({ str: bmStructDlg, gen: bmGenerateStructure, eadd: () => bmEnvOp('add'), esub: () => bmEnvOp('sub'), ereset: () => bmEnvOp('reset'), eup: bmEnvCopyUp, cnew: () => bmCellFromSel(), csplit: bmCellsSplitSel, cmerge: bmCellsMerge, cdbl: bmCellDouble, cdel: bmCellsDelete })[x.dataset.a]());
  b.querySelectorAll('.bmrow[data-c]').forEach(r => { const id = +r.dataset.c; r.onclick = e => { if (e.ctrlKey || e.metaKey || e.shiftKey) { S.bmSel.has(id) ? S.bmSel.delete(id) : S.bmSel.add(id); } else S.bmSel = new Set([id]); bmRender(); renderTray(); }; r.ondblclick = () => bmCellEdit(id); });
  b.querySelectorAll('.bmrow[data-lv]').forEach(r => r.onclick = () => { setLevel(+r.dataset.lv); });
}
function bmEnvTable(bm) {
  const F = BM.floorLevels(bmLv()).slice().reverse(); let tot = 0;
  const rows = F.map(l => { const a = BM.mpArea(BM.envOf(bm, l.id)); tot += a; return '<div class="bmrow' + (l.id === S.level ? ' on' : '') + '" data-lv="' + l.id + '"><b style="background:#FFE100;opacity:' + (a ? 1 : .2) + '"></b><span>' + esc(l.name) + (bm.envMan[l.id] ? ' <span class="dim">· manual</span>' : '') + '</span><em>' + fmt(a, 2) + ' m²</em></div>'; }).join('');
  const ev = BM.evaluate(bm, bmLv(), []).filter(x => ['edif', 'ocup', 'amr'].includes(x.code));
  return '<div class="bmlist">' + rows + '</div>' + kv([['Sostre', bmArea(tot)]]) + ev.map(x => '<div class="bmev ' + x.lvl + '"><i>' + (x.lvl === 'ok' ? '✓' : x.lvl === 'err' ? '✕' : '!') + '</i><span>' + esc(x.msg) + '</span></div>').join('');
}
function bmMenu() {
  return [{ l: 'Estructurador…', f: bmStructDlg }, { l: 'Parcel·la', sub: [{ l: 'Des de la cara seleccionada', f: bmSiteFromSel }, { l: 'Importa GML del Cadastre…', f: bmImportGML }] }, { l: 'Importa paràmetres urbanístics (JSON)…', f: bmImportUrb }, { l: 'Genera nivells i eixos', f: bmGenerateStructure }, { sep: 1 },
    { l: 'Envolvent', sub: [{ l: 'Afegeix la cara seleccionada (nivell de treball)', f: () => bmEnvOp('add') }, { l: 'Resta la cara seleccionada (nivell de treball)', f: () => bmEnvOp('sub') }, { l: 'Substitueix per la cara seleccionada', f: () => bmEnvOp('set') }, { l: 'Buida el nivell de treball', f: () => bmEnvOp('clear') }, { l: 'Torna a l’envolvent automàtica', f: () => bmEnvOp('reset') }, { sep: 1 }, { l: 'Copia als nivells superiors', f: bmEnvCopyUp }, { l: 'Importa volumetria (JSON / GeoJSON)…', f: bmImportEnv }, { sep: 1 }, { l: 'Mostra l’envolvent', f: () => { S.show.bmEnv = S.show.bmEnv === false; refreshAll(); }, ck: () => S.show.bmEnv !== false }] }, { sep: 1 },
    { l: 'Espais', sub: [{ l: 'Converteix la cara seleccionada en espai', f: () => bmCellFromSel() }, { l: 'Divideix espais amb les línies seleccionades', f: bmCellsSplitSel }, { l: 'Uneix els espais seleccionats', f: bmCellsMerge }, { l: 'Doble alçada (activa/desactiva)', f: bmCellDouble }, { l: 'Edita l’espai seleccionat…', f: () => { const c = bmSelCells()[0]; if (c) bmCellEdit(c.id); else toast('Selecciona un espai al panell Projecte'); } }, { l: 'Esborra els espais seleccionats', f: bmCellsDelete }, { sep: 1 }, { l: 'Mostra els espais', f: () => { S.show.bmCells = S.show.bmCells === false; refreshAll(); }, ck: () => S.show.bmCells !== false }] }, { sep: 1 },
    { l: 'Mostra el B-model', f: () => { S.show.bm = S.show.bm === false; refreshAll(); }, ck: () => S.show.bm !== false }];
}
