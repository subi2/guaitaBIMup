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
function bmLvTop(l) { const n = BM.nextLv(bmLv(), l.id); return n ? n.elev : l.elev + (+S.model.bm.str.h || 3); }
function bmRender() {
  disposeGroup(gBM); const bm = S.model && S.model.bm; if (!bm || S.show.bm === false) return;
  if (bm.site.pts && bm.site.pts.length > 2) {
    bmRing3(bm.site.pts, 0.01, matBmSite);
    for (const r of BM.buildable(bm.site.pts, bm.urb, bm.site.front)) bmRing3(r, 0.02, matBmBuild);
  }
  if (S.show.bmEnv !== false) for (const l of BM.floorLevels(bmLv())) { if (l.hidden) continue; const mp = BM.envOf(bm, l.id); if (mp.length) bmPrism(mp, l.elev, bmLvTop(l), matBmEnv, matBmEnvL); }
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
  b.querySelectorAll('button[data-a]').forEach(x => x.onclick = () => ({ str: bmStructDlg, gen: bmGenerateStructure, eadd: () => bmEnvOp('add'), esub: () => bmEnvOp('sub'), ereset: () => bmEnvOp('reset'), eup: bmEnvCopyUp })[x.dataset.a]());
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
    { l: 'Mostra el B-model', f: () => { S.show.bm = S.show.bm === false; refreshAll(); }, ck: () => S.show.bm !== false }];
}
