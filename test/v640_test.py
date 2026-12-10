# SPDX-License-Identifier: AGPL-3.0-only
# v0.64.0 · programa de necessitats
from playwright.sync_api import sync_playwright
import sys
VER = sys.argv[1] if len(sys.argv) > 1 else '0.64.0'
res = {"ok": 0, "fail": 0}
def chk(c, m):
    res["ok" if c else "fail"] += 1; print(("OK  " if c else "FAIL") + " " + m)
FN = "guaitaBIMup-espai_v" if tuple(map(int, VER.split("."))) >= (0, 67, 0) else "guaitaBIMup_v"
URL = "file:///home/claude/g3d/out/%s%s.html" % (FN, VER)
SITE = """(()=>{const bm=S.model.bm;bm.site.pts=[[0,0],[12,0],[12,10],[0,10]];bm.site.front=0;Object.assign(bm.urb,{amr:7,plantes:2,recF:0,recP:0,recL:0});Object.assign(bm.str,{span:4,h0:3,h:3});bmGenerateStructure();setLevel(S.model.levels[0].id);})()"""
CSV = "Nom;Funció;Superfície (m2);Nivell;Quantitat;Adjacent;A prop;Lluny\nEstar;Estar;30;PB;1;Cuina;Rebedor;\nCuina;Cuina;14;PB;1;Estar;;Dormitori\nRebedor;Circulació;8;PB;1;;Estar;\nBany;Higiene;6;PB;1;;;\nDormitori;Dormir;14;P1;3;;;Cuina\nBany P1;Higiene;6;1;1;Dormitori 1;;\n"
with sync_playwright() as p:
    b = p.chromium.launch(executable_path="/usr/bin/google-chrome", args=["--no-sandbox", "--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader"])
    pg = b.new_page(viewport={"width": 1600, "height": 950}); errs = []; pg.on("pageerror", lambda e: errs.append(str(e))); ev = pg.evaluate; W = lambda t=250: pg.wait_for_timeout(t)
    pg.goto(URL + "?nou"); W(1000); ev(SITE); W()
    ev("t=>{S.model.bm.prog.rows=BM.parseCSV(t);refreshAll();}", CSV)
    chk(ev("S.model.bm.prog.rows.length") == 8, 'CSV: 8 espais (3 dormitoris expandits)')
    chk(ev("S.model.bm.prog.rows.map(r=>bmRowLevel(r).name)") == ['PB'] * 4 + ['P1'] * 4, 'nivells del programa: PB i P1 (per nom i per índex)')
    ev("bmSketch();0"); W()
    cs = ev("S.model.bm.cells.map(c=>[c.name,S.model.levels.find(l=>l.id===c.lv).name,Math.round(BM.cellArea(c)*10)/10,c.prog!=null])")
    print(cs)
    chk(len([x for x in cs if x[3]]) == 8, 'esbós: 8 espais vinculats al programa')
    chk(abs(sum(x[2] for x in cs if x[1] == 'PB') - 120) < 0.5 and abs(sum(x[2] for x in cs if x[1] == 'P1') - 120) < 0.5, 'l’esbós omple l’envolvent de cada nivell (120 m²)')
    chk(len([x for x in cs if x[0] == 'Espai lliure']) == 2, 'la superfície sobrant queda com a «Espai lliure» a cada nivell')
    dev = ev("BM.progCompare(S.model.bm).map(x=>Math.abs(x.dev))")
    chk(max(dev) < 0.5, 'desviacions acotades (talls ajustats als eixos; màx. %.0f %%)' % (max(dev) * 100))
    ev("LAY.act[2]='prj';renderTray();0"); W()
    chk('Programa' in ev("document.body.innerText"), 'secció Programa al panell')
    ev("bmProgDlg();0"); W()
    chk(ev("!!document.querySelector('.bmgraph circle')") and ev("document.querySelectorAll('.bmgraph circle').length") == 8, 'graf de bombolles amb 8 nodes')
    chk(ev("document.querySelectorAll('.bmgraph line').length") >= 4, 'relacions dibuixades')
    chk(ev("document.querySelectorAll('.bmtab tr').length") == 10, 'taula programa vs model')
    ev("$('dlg').classList.remove('show');0")
    # regenerar: substitueix els espais automàtics, conserva els manuals
    ev("""(()=>{const r=K.addPolyline(S.model,S.model.root,[[0,0,0],[4,0,0],[4,4,0],[0,4,0]],true);clearSel();S.sel.faces.add(r.faces[0].id);bmCellFromSel();})()""")
    nb = ev("S.model.bm.cells.length"); ev("bmSketch(S.model.levels[0].id);0")
    pb = ev("S.model.bm.cells.filter(c=>c.lv===S.model.levels[0].id).map(c=>[c.name,!!c.auto,Math.round(BM.cellArea(c))])")
    chk(len([x for x in pb if not x[1]]) == 1 and len([x for x in pb if x[1]]) == 5 and abs(sum(x[2] for x in pb) - 120) <= 1, 'regenerar PB: es conserva l’espai manual i els automàtics omplen la resta %s' % pb)
    chk(ev("S.model.bm.cells.filter(c=>c.lv===S.model.levels[1].id).length") == 5, 'P1 no s’ha tocat')
    ev("undo();0")
    chk(ev("S.model.bm.cells.length") == nb, 'desfer l’esbós')
    chk(ev("VERSION") == VER, 'versió ' + VER)
    chk(not errs, 'sense errors de pàgina ' + str(errs[:3]))
    b.close()
print(res); sys.exit(1 if res["fail"] else 0)
