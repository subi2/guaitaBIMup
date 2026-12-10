# SPDX-License-Identifier: AGPL-3.0-only
# v0.66.0 · avaluació i coherència entre enfocaments
from playwright.sync_api import sync_playwright
import sys
VER = sys.argv[1] if len(sys.argv) > 1 else '0.66.0'
res = {"ok": 0, "fail": 0}
def chk(c, m):
    res["ok" if c else "fail"] += 1; print(("OK  " if c else "FAIL") + " " + m)
FN = "guaitaBIMup-espai_v" if tuple(map(int, VER.split("."))) >= (0, 67, 0) else "guaitaBIMup_v"
URL = "file:///home/claude/g3d/out/%s%s.html" % (FN, VER)
SETUP = """(()=>{const bm=S.model.bm;bm.site.pts=[[0,0],[12,0],[12,10],[0,10]];bm.site.front=0;Object.assign(bm.urb,{amr:7,plantes:2,recF:0,recP:0,recL:0,edif:2,ocup:1});Object.assign(bm.str,{span:6,h0:3,h:3});bmGenerateStructure();
 const L=S.model.levels[0].id;bm.cells.push(BM.newCell(bm,{name:'A',lv:L,pts:[[0,0],[6.2,0],[6.2,5],[0,5]]}),BM.newCell(bm,{name:'B',lv:L,pts:[[6.2,0],[12,0],[12,5],[6.2,5]]}),BM.newCell(bm,{name:'Fora',lv:L,pts:[[0,5],[6,5],[6,11],[0,11]]}));refreshAll();})()"""
with sync_playwright() as p:
    b = p.chromium.launch(executable_path="/usr/bin/google-chrome", args=["--no-sandbox", "--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader"])
    pg = b.new_page(viewport={"width": 1600, "height": 950}); errs = []; pg.on("pageerror", lambda e: errs.append(str(e))); ev = pg.evaluate; W = lambda t=250: pg.wait_for_timeout(t)
    pg.goto(URL + "?nou"); W(1000); ev(SETUP); W()
    E = ev("bmEvaluate().map(x=>[x.lvl,x.code,x.ids.length])")
    print(E)
    chk(['err', 'fora', 1] in E, 'avaluació: espai fora de l’envolvent')
    chk(any(x[1] == 'grid' for x in E), 'avaluació: vèrtexs fora dels eixos')
    chk(any(x[1] == 'edif' and x[0] == 'ok' for x in E), 'avaluació: edificabilitat correcta')
    chk(ev("BM_ERR.size") == 1, 'l’espai amb error es marca en vermell al 3D')
    ev("LAY.act[2]='prj';renderTray();0"); W()
    chk(ev("document.querySelectorAll('.bmev[data-ev]').length") == len(E), 'llista d’avaluació al panell')
    ev("[...document.querySelectorAll('.bmev.err')][0].click();0"); W()
    chk(ev("[...S.bmSel].map(id=>S.model.bm.cells.find(c=>c.id===id).name)") == ['Fora'], 'clic a l’error selecciona l’espai')
    # ajust als eixos (A i B: el límit 6,2 passa a 6)
    ev("S.bmSel.clear();bmSnapGrids(true);0")
    A = ev("S.model.bm.cells.map(c=>[c.name,Math.round(BM.cellArea(c)*100)/100])")
    chk(['A', 30.0] in A and ['B', 30.0] in A, 'ajust als eixos: A i B de 30 m² %s' % A)
    ev("undo();0")
    chk(abs(ev("BM.cellArea(S.model.bm.cells[0])") - 31) < 1e-6, 'desfer l’ajust')
    ev("S.bmSel.clear();bmSnapGrids(true);0")
    # moure un eix: els espais el segueixen
    gx = ev("S.model.grids.find(g=>Math.abs(g.a[0]-6)<1e-6&&Math.abs(g.b[0]-6)<1e-6).id")
    ev("id=>{pushUndo();const g=S.model.grids.find(x=>x.id===id);g.a[0]+=1;g.b[0]+=1;refreshAll();}", gx)
    A2 = ev("S.model.bm.cells.map(c=>[c.name,Math.round(BM.cellArea(c)*100)/100])")
    chk(['A', 35.0] in A2 and ['B', 25.0] in A2, 'moure l’eix 2 a x=7: A 35 m², B 25 m² %s' % A2)
    ev("undo();0")
    A3 = ev("S.model.bm.cells.map(c=>[c.name,Math.round(BM.cellArea(c)*100)/100])")
    chk(['A', 30.0] in A3 and ['B', 30.0] in A3, 'desfer el moviment de l’eix no desplaça dues vegades %s' % A3)
    ev("pushUndo();S.model.grids.find(x=>x.id===%d).a[0]+=0;refreshAll();0" % gx)
    chk(['A', 30.0] in ev("S.model.bm.cells.map(c=>[c.name,Math.round(BM.cellArea(c)*100)/100])"), 'refrescar sense moure no toca res')
    # amb murs: el mur segueix l'eix
    ev("S.model.bm.gen.walls=true;refreshAll();0")
    ev("id=>{pushUndo();const g=S.model.grids.find(x=>x.id===id);g.a[0]+=0.5;g.b[0]+=0.5;refreshAll();}", gx)
    chk(ev("bmGenGroups().some(g=>g.name==='Envà'&&Math.abs(g.par.a[0]-6.5)<1e-6&&Math.abs(g.par.b[0]-6.5)<1e-6)"), 'l’envà generat segueix l’eix (x = 6,5)')
    chk('Avaluació' in ev("[...document.querySelectorAll('#menubar .mi .lb')].map(x=>x.textContent).join('|')"), 'submenú Avaluació')
    chk(ev("VERSION") == VER, 'versió ' + VER)
    chk(not errs, 'sense errors de pàgina ' + str(errs[:3]))
    b.close()
print(res); sys.exit(1 if res["fail"] else 0)
