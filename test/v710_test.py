# SPDX-License-Identifier: AGPL-3.0-only
# v0.71.0 · murs generats sota cobertes inclinades
from playwright.sync_api import sync_playwright
import sys
VER = sys.argv[1] if len(sys.argv) > 1 else '0.71.0'
res = {"ok": 0, "fail": 0}
def chk(c, m):
    res["ok" if c else "fail"] += 1; print(("OK  " if c else "FAIL") + " " + m)
URL = "file:///home/claude/g3d/out/guaitaBIMup-espai_v%s.html" % VER
SETUP = """(()=>{const bm=S.model.bm;bm.site.pts=[[0,0],[10,0],[10,6],[0,6]];Object.assign(bm.urb,{amr:7,plantes:1,recF:0,recP:0,recL:0});Object.assign(bm.str,{span:5,h0:3,h:3});bmGenerateStructure();
 const L=S.model.levels[0].id;setLevel(L);bm.cells.push(BM.newCell(bm,{name:'Golfa',lv:L,pts:[[0,0],[10,0],[10,6],[0,6]]}));bm.gen.walls=true;refreshAll();})()"""
with sync_playwright() as p:
    b = p.chromium.launch(executable_path="/usr/bin/google-chrome", args=["--no-sandbox", "--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader"])
    pg = b.new_page(viewport={"width": 1600, "height": 950}); errs = []; pg.on("pageerror", lambda e: errs.append(str(e))); ev = pg.evaluate; W = lambda t=250: pg.wait_for_timeout(t)
    pg.goto(URL + "?nou"); W(1000); ev(SETUP); W()
    chk(ev("bmGenGroups().filter(g=>g.par.type==='wall').every(g=>g.par.hm==='lvl')"), 'sense coberta: murs fins al nivell de sobre')
    # coberta a dues aigües al nivell Coberta (z = 3), pendent 50 % a les arestes llargues
    ev("""(()=>{const top=S.model.levels[1];const g=makeRoof([[-0.3,-0.3],[10.3,-0.3],[10.3,6.3],[-0.3,6.3]],top.id,0,0.2);g.par.sl[0]={on:true,v:50};g.par.sl[2]={on:true,v:50};refreshAll();window._R=g.id;})()""")
    W(400)
    chk(ev("bmGenGroups().filter(g=>g.par.type==='wall').every(g=>g.par.hm==='lvl')"), 'coberta amb cara inferior plana: murs fins al nivell')
    ev("(()=>{const g=S.model.root.groups.get(_R);pushUndo();g.par.under='par';refreshAll();})()"); W(300)
    hm = ev("bmGenGroups().filter(g=>g.par.type==='wall').map(g=>[g.par.hm,!!S.model.root.groups.get(g.par.hr)])")
    chk(len(hm) == 4 and all(x == ['roof', True] for x in hm), 'els 4 murs passen a «fins a la coberta» %s' % hm)
    zt = ev("(()=>{const g=bmGenGroups().find(g=>g.par.type==='wall'&&Math.abs(g.par.a[0]-g.par.b[0])<1e-6);return K.bbox(g).max[2]})()")
    chk(zt > 4.0, 'el mur piñó (testa) puja fins al carener (z màx %.2f > 4)' % zt)
    zl = ev("(()=>{const g=bmGenGroups().find(g=>g.par.type==='wall'&&Math.abs(g.par.a[1]-g.par.b[1])<1e-6);return K.bbox(g).max[2]})()")
    chk(zl < 3.6, 'el mur de façana llarga es queda a l’alero (z màx %.2f)' % zl)
    ev("(()=>{const bm=S.model.bm;pushUndo();bm.gen.roofWalls=false;refreshAll();})()")
    chk(ev("bmGenGroups().filter(g=>g.par.type==='wall').every(g=>g.par.hm==='lvl')"), 'opció desactivada: murs fins al nivell')
    ev("undo();0")
    chk(ev("bmGenGroups().filter(g=>g.par.type==='wall').every(g=>g.par.hm==='roof')"), 'desfer torna a fins a la coberta')
    chk(not ev("bmGenGroups().some(g=>g.par.type==='slab'&&g.name==='Coberta plana')"), 'no hi ha forjat de coberta plana sota la coberta inclinada')
    chk(ev("VERSION") == VER, 'versió ' + VER)
    chk(not errs, 'sense errors de pàgina ' + str(errs[:3]))
    b.close()
print(res); sys.exit(1 if res["fail"] else 0)
