// SPDX-License-Identifier: AGPL-3.0-only
// Tests del nucli del B-model: node test/bm_core_test.js
const fs = require('fs'), path = require('path');
global.window = global; eval(fs.readFileSync(path.join(__dirname, '../dist/clipper2.bundle.js'), 'utf8'));
const BM = require('../src/bm-core.js');
let ok = 0, fail = 0; const chk = (c, m) => { c ? ok++ : fail++; console.log((c ? 'OK   ' : 'FAIL ') + m); };
const near = (a, b, t) => Math.abs(a - b) <= (t || 1e-3);
const sq = (x, y, w, h) => [[x, y], [x + w, y], [x + w, y + h], [x, y + h]];

// booleanes
chk(near(BM.mpArea(BM.union([sq(0, 0, 100, 100)], [sq(50, 50, 100, 100)])), 17500), 'unió de dos quadrats = 17500');
chk(near(BM.mpArea(BM.diff([sq(0, 0, 100, 100)], [sq(50, 50, 100, 100)])), 7500), 'diferència = 7500');
chk(near(BM.mpArea(BM.inter([sq(0, 0, 100, 100)], [sq(50, 50, 100, 100)])), 2500), 'intersecció = 2500');
chk(near(BM.mpArea(BM.diff([sq(0, 0, 10, 10)], [sq(3, 3, 2, 2)])), 96), 'forat: 100 − 4 = 96');

// àrea edificable
const B = BM.buildable(sq(0, 0, 20, 30), { recF: 3, recP: 3, recL: 2 }, 0);
chk(near(BM.mpArea(B), 16 * 24, 0.01), 'rectangle 20×30, front 3 / fons 3 / laterals 2 → 16×24 = 384 (' + BM.mpArea(B).toFixed(3) + ')');
const L = [[0, 0], [20, 0], [20, 10], [10, 10], [10, 20], [0, 20]];
const BL = BM.buildable(L, { recF: 1, recP: 1, recL: 1 }, 0), aL = BM.mpArea(BL);
// L amb reculada uniforme d'1 m: (18×8) + (8×10) més el quart de cercle del racó còncau (1 − π/4): la distància es mesura al vèrtex
chk(near(aL, 18 * 8 + 8 * 10 + (1 - Math.PI / 4), 0.01), 'parcel·la en L no convexa amb reculada 1 m (' + aL.toFixed(3) + ')');
chk(BL.every(r => r.every(p => BM.pip(p, L) || L.some((q, i) => BM.distLine(p, q, L[(i + 1) % L.length]) < 1e-3))), 'l’àrea edificable queda dins la parcel·la');

// estructurador
const lv = BM.levelsFrom({ amr: 13.5, plantes: 4 }, { h0: 4, h: 3 });
chk(JSON.stringify(lv.map(l => l.elev)) === '[0,4,7,10,13]' && lv[4].role === 'roof', 'nivells PB+3 (0,4,7,10) + coberta 13');
const lv2 = BM.levelsFrom({ amr: 10, plantes: 5 }, { h0: 4, h: 3 });
chk(lv2.filter(l => l.role === 'floor').length === 3 && lv2[3].elev === 10, 'l’AMR limita les plantes (10 m → 3 plantes)');
const G = BM.gridsFrom([sq(0, 0, 20, 12)], 6, 0);
chk(G.filter(g => g.dir === 'x').length === 5 && G.filter(g => g.dir === 'y').length === 3, 'eixos d’un 20×12 amb llum 6: 5 + 3');
chk(near(G[1].a[0], 5), 'eixos equidistants (5 m)');
chk(near(BM.principalAngle([[0, 0], [10, 10], [9, 11], [-1, 1]]), Math.PI / 4), 'orientació principal 45°');

// GML i JSON urbanístic
const gml = '<cp:CadastralParcel><cp:nationalCadastralReference>4998315CF5549H</cp:nationalCadastralReference><gml:posList srsDimension="2">431000 4580000 431020 4580000 431020 4580030 431000 4580030 431000 4580000</gml:posList></cp:CadastralParcel>';
const g = BM.parseGML(gml);
chk(g && near(BM.area(g.ring), 600) && g.origin[0] === 431000 && g.ref === '4998315CF5549H', 'GML cadastral: anella local, origen i referència');
const u = BM.parseUrbJSON({ AMR: '13,5', plantes: 'PB+3', ocupacio: 60, reculades: { front: 3, fons: 4, laterals: 2 } });
chk(u.amr === 13.5 && u.plantes === 4 && near(u.ocup, 0.6) && u.recP === 4, 'JSON urbanístic: AMR, PB+3, ocupació en %, reculades');

// envolvent
const bm = BM.newBM(); bm.site.pts = sq(0, 0, 20, 30); Object.assign(bm.urb, { amr: 13.5, plantes: 4, recF: 3, recP: 3, recL: 2, atic: 2 });
const LV = BM.levelsFrom(bm.urb, bm.str).map((l, i) => Object.assign(l, { id: 100 + i }));
const E = BM.envDefault(bm, LV); bm.env = E;
chk(near(BM.mpArea(E[100]), 384, 0.01) && near(BM.mpArea(E[103]), 12 * 20, 0.01), 'envolvent: planta tipus 384 m², àtic reculat 2 m = 240 m²');
chk(near(BM.mpArea(BM.envOp(E[100], sq(3, 3, 4, 4), 'sub')), 384 - 16, 0.01), 'restar una cara de l’envolvent');

// cel·les: encaix, divisió, unió, doble alçada
bm.cells = [];
bm.cells.push(BM.newCell(bm, { name: 'A', lv: 100, pts: sq(0, 0, 10, 10) }), BM.newCell(bm, { name: 'B', lv: 100, pts: sq(10, 0, 10, 10) }));
const C = BM.newCell(bm, { name: 'C', lv: 100, pts: sq(5, 2, 10, 4) });
BM.cellAdd(bm, C, LV);
const ar = n => BM.cellArea(bm.cells.find(c => c.name === n));
chk(near(ar('A'), 80) && near(ar('B'), 80) && near(ar('C'), 40), 'encaix: C (40 m²) retalla A i B, sense àrees negatives');
chk(bm.cells.every(c => BM.cellArea(c) > 0), 'cap cel·la amb àrea negativa');
const nA = bm.cells.length; BM.cellsSplit(bm, [-1, 8], [25, 8], LV, 100);
chk(bm.cells.length === nA + 2, 'divisió per línia: A i B queden partides (' + bm.cells.length + ')');
const tot = bm.cells.reduce((s, c) => s + BM.cellArea(c), 0); chk(near(tot, 200), 'la divisió conserva l’àrea total');
const bm2 = BM.newBM(); bm2.cells.push(BM.newCell(bm2, { name: 'X', lv: 100, pts: sq(0, 0, 5, 5) }), BM.newCell(bm2, { name: 'Y', lv: 100, pts: sq(5, 0, 5, 5) }));
const m = BM.cellsMerge(bm2, bm2.cells.map(c => c.id)); chk(m && bm2.cells.length === 1 && near(BM.cellArea(m), 50), 'unió de dues cel·les contigües');
const bm3 = BM.newBM(); bm3.cells.push(BM.newCell(bm3, { name: 'Sala', lv: 100, pts: sq(0, 0, 6, 6) }), BM.newCell(bm3, { name: 'Dalt', lv: 101, pts: sq(0, 0, 10, 6) }));
BM.cellDouble(bm3, bm3.cells[0].id, 102, LV);
chk(near(BM.cellArea(bm3.cells.find(c => c.name === 'Dalt')), 24) && JSON.stringify(BM.cellSpan(bm3.cells[0], LV)) === '[100,101]', 'doble alçada: travessa P1 i hi resta la cel·la de dalt');

// topologia d'una planta 2×2
const bm4 = BM.newBM(); [[0, 0], [5, 0], [0, 5], [5, 5]].forEach(([x, y], i) => bm4.cells.push(BM.newCell(bm4, { name: 'E' + i, lv: 100, pts: sq(x, y, 5, 5) })));
const T = BM.topology(bm4, LV).filter(s => s.lv === 100);
chk(T.filter(s => s.r != null).length === 4 && T.filter(s => s.r == null).length === 8, 'topologia 2×2: 4 cares interiors i 8 de façana');
chk(new Set(T.map(s => s.key)).size === T.length, 'claus de cara úniques');
chk(near(BM.mpArea(BM.slabRegion(bm4, 100, LV)), 100), 'zona de forjat = 100 m²');

// programa
const csv = 'Nombre;Uso;Superficie (m2);Planta;Cantidad;Adyacente\nSalón;Estar;25,5;PB;1;Cocina\nCocina;Cocina;12;PB;1;Salón\nDormitorio;Dormir;10;P1;2;\n';
const rows = BM.parseCSV(csv);
chk(rows.length === 4 && rows[0].area === 25.5 && rows[2].name === 'Dormitorio 1' && rows[0].lv === 'PB', 'CSV en castellà amb ; i coma decimal, quantitat expandida');
const gr = BM.graph(rows); chk(gr.links.length === 1 && gr.links[0].k === 'adj', 'graf: una relació d’adjacència (sense duplicar)');
const pos = BM.bubbles(gr, 200); chk(pos.size === 4 && [...pos.values()].every(p => isFinite(p[0])), 'bombolles calculades');
const items = rows.map(r => ({ id: r.id, area: r.area }));
const sk = BM.sketch([sq(0, 0, 10, 5.75)], items, 0, [], 0);
chk(sk.length === 4 && near(sk.reduce((s, x) => s + BM.area(x.outer), 0), 57.5, 0.01), 'esbós: 4 espais que cobreixen la regió');
chk(sk.every(x => Math.abs(BM.area(x.outer) - x.item.area) / x.item.area < 0.15), 'esbós: àrees proporcionals (±15 %)');
const csv2 = 'name,area,level\n"Hall, main",8.5,0\n'; const r2 = BM.parseCSV(csv2); chk(r2[0].name === 'Hall, main' && r2[0].area === 8.5, 'CSV amb comes i cometes');

// avaluació i ajust als eixos
const bm5 = BM.newBM(); bm5.site.pts = sq(0, 0, 20, 30); Object.assign(bm5.urb, { edif: 1, ocup: 0.5, amr: 13.5 }); bm5.env = BM.envDefault(bm5, LV);
bm5.cells.push(BM.newCell(bm5, { name: 'Fora', lv: 100, pts: sq(-2, 0, 5, 5) }));
const ev = BM.evaluate(bm5, LV, []);
chk(ev.some(x => x.code === 'edif' && x.lvl === 'err') && ev.some(x => x.code === 'ocup' && x.lvl === 'err'), 'avaluació: sostre i ocupació excedits');
chk(ev.some(x => x.code === 'fora' && x.ids.length === 1), 'avaluació: espai fora de l’envolvent');
const bm6 = BM.newBM(); bm6.cells.push(BM.newCell(bm6, { name: 'S', lv: 100, pts: sq(0.2, -0.1, 5.7, 6.3) }));
const n6 = BM.snapToGrids(bm6, BM.gridsFrom([sq(0, 0, 12, 6)], 6, 0), 0.5);
chk(n6 > 0 && near(bm6.cells[0].pts[0][0], 0) && near(BM.cellArea(bm6.cells[0]), 36), 'ajust als eixos: la cel·la queda 6×6');

// coberta a dues aigües sobre una cel·la 10×6 (carener a y = 3, alero a z = 3, pendent 50 %)
const pl1 = { a: 0, b: 0.5, c: 3 }, pl2 = { a: 0, b: -0.5, c: 6 };
const RP = BM.roofPieces([sq(0, 0, 10, 6)], [pl1, pl2]);
chk(RP.length === 2 && near(BM.area(RP[0].outer), 30) && near(BM.area(RP[1].outer), 30), 'coberta a dues aigües: 2 peces de 30 m²');
const vol = RP.reduce((s, p) => s + BM.pieceVolume(p, 0, 3), 0);
chk(near(vol, 10 * 6 * 3 + 0.5 * 6 * 1.5 * 10), 'volum sota coberta = 180 + 45 = 225 (' + vol.toFixed(3) + ')');
const pf = BM.planeFromFace([0, -0.4472136, 0.8944272], [0, 0, 3]); chk(pf && near(pf.b, 0.5) && near(pf.c, 3), 'pla des d’una cara (normal i punt)');
// v0.66.1 · correccions de la revisió
const Lr = [[0, 0], [20, 0], [20, 10], [10, 10], [10, 20], [0, 20]];
const skL = BM.sketch([Lr], [{ id: 1, area: 100 }, { id: 2, area: 100 }, { id: 3, area: 100 }], 0, [], 0);
const aL3 = [1, 2, 3].map(i => skL.filter(x => x.item && x.item.id === i).reduce((s, x) => s + BM.area(x.outer), 0));
chk(aL3.every(a => Math.abs(a - 100) < 15) && near(skL.reduce((s, x) => s + BM.area(x.outer), 0), 300, 0.01), 'esbós en L: àrees reals ≈ 100 m² cadascun (' + aL3.map(a => a.toFixed(1)) + ') i res perdut');
const bm7 = BM.newBM(); const dh = BM.newCell(bm7, { name: 'DH', lv: 100, lvTop: 102, pts: sq(0, 0, 10, 10) }); bm7.cells.push(dh);
const nw = BM.newCell(bm7, { name: 'N', lv: 101, pts: sq(8, 0, 6, 4) }); BM.cellAdd(bm7, nw, LV);
chk(near(BM.cellArea(dh), 100) && near(BM.cellArea(nw), 16), 'encaix: la doble alçada no es perfora; la nova s’hi encaixa (24 − 8 = 16 m²)');
const rc = BM.parseCSV('name,area,qty\nA,1.250,1\n'); chk(rc[0].area === 1.25, 'CSV amb comes: «1.250» és 1,25');
const rn = BM.parseCSV('Nom;Superfície;Número\nB;10;3\n'); chk(rn.length === 3, 'capçalera «Número» = quantitat');
const bm8 = BM.newBM(); bm8.cells.push(BM.newCell(bm8, { name: 'S', lv: 100, pts: sq(0, 0, 5, 5) })); BM.cellsSplit(bm8, [-1, 0.00005], [6, 0.00005], LV, 100);
chk(bm8.cells.length === 1, 'divisió a 0,05 mm de la vora: no crea una cel·la esquinçall');
const bm9 = BM.newBM(); bm9.cells.push(BM.newCell(bm9, { name: 'a', lv: 100, pts: sq(0, 0, 5, 5) }), BM.newCell(bm9, { name: 'b', lv: 100, pts: sq(5, 0, 5, 5) }));
const k1 = BM.topology(bm9, LV).map(x => x.key).sort().join('|'); bm9.cells[0].pts = bm9.cells[0].pts.slice(2).concat(bm9.cells[0].pts.slice(0, 2));
chk(BM.topology(bm9, LV).map(x => x.key).sort().join('|') === k1, 'claus de cara estables si canvia el vèrtex inicial');
chk(BM.fixBM({ urb: { plantes: '<img src=x>' }, cells: [{ id: '3', lv: '5', pts: [] }] }).urb.plantes === 0, 'fixBM converteix en números els camps llegits del fitxer');
// v0.68 · quadre de superfícies (2 espais 5×5, envà 10 cm centrat, façana 30 cm cap a fora)
const bmA = BM.newBM(); bmA.cells.push(BM.newCell(bmA, { name: 'a', fn: 'Estar', lv: 100, pts: sq(0, 0, 5, 5) }), BM.newCell(bmA, { name: 'b', fn: 'Estar', lv: 100, pts: sq(5, 0, 5, 5) }));
const AT = BM.areaTable(bmA, LV);
chk(near(AT.rows[0].util, 25 - 5 * 0.05) && near(AT.rows[1].util, 25 - 0.25), 'útil = 25 − ½ envà (0,25 m²)');
chk(near(AT.levels[0].constr, 10.6 * 5.6, 1e-3), 'construïda = 10,6 × 5,6 (façana cap a fora, cantonades incloses) (' + AT.levels[0].constr.toFixed(4) + ')');
chk(AT.fns.length === 1 && near(AT.fns[0].util, 49.5), 'resum per funció');
const kx = BM.topology(bmA, LV).find(s => s.r != null).key; bmA.fo[kx] = { place: 'l' };
const AT2 = BM.areaTable(bmA, LV); chk(near(AT2.rows[0].util, 24.5) && near(AT2.rows[1].util, 25), 'envà desplaçat cap a «a»: a perd 0,5, b no perd res');
// v0.72 · posició dels murs
const sE = BM.topology(bmA, LV).find(s => s.r == null);
chk(near(BM.wallOf(bmA, sE).off, -0.15), 'façana per defecte: cap a fora (−t/2)');
bmA.ft.ext.place = 'in'; chk(near(BM.wallOf(bmA, sE).off, 0.15), 'tipus de façana «cap a dins»: +t/2');
bmA.fo[sE.key] = { off: 0.05 }; chk(near(BM.wallOf(bmA, sE).off, 0.05), 'desfasament propi d’una cara (5 cm)');
bmA.fo[sE.key] = { place: 'c' }; chk(near(BM.wallOf(bmA, sE).off, 0), 'cara centrada');
const AT3 = BM.areaTable(bmA, LV); chk(AT3.rows[0].util < 24.5, 'la posició afecta la superfície útil');
console.log('\n' + ok + ' OK · ' + fail + ' FAIL'); process.exit(fail ? 1 : 0);
