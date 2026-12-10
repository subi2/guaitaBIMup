# SPDX-License-Identifier: AGPL-3.0-only
# v0.63.0 · espais (cel·les)
from playwright.sync_api import sync_playwright
import sys
VER = sys.argv[1] if len(sys.argv) > 1 else '0.63.0'
res = {"ok": 0, "fail": 0}
def chk(c, m):
    res["ok" if c else "fail"] += 1; print(("OK  " if c else "FAIL") + " " + m)
FN = "guaitaBIMup-espai_v" if tuple(map(int, VER.split("."))) >= (0, 67, 0) else "guaitaBIMup_v"
URL = "file:///home/claude/g3d/out/%s%s.html" % (FN, VER)
SITE = """(()=>{const bm=S.model.bm;bm.site.pts=[[0,0],[20,0],[20,30],[0,30]];bm.site.front=0;Object.assign(bm.urb,{amr:13.5,plantes:3,recF:0,recP:0,recL:0});Object.assign(bm.str,{span:5,h0:3,h:3});bmGenerateStructure();setLevel(S.model.levels[0].id);})()"""
FACE = """([x,y,w,h,z])=>{const r=K.addPolyline(S.model,S.model.root,[[x,y,z],[x+w,y,z],[x+w,y+h,z],[x,y+h,z]],true);clearSel();S.sel.faces.add(r.faces.find(f=>Math.abs(f.n[2])>0.99).id);return r.faces.length}"""
with sync_playwright() as p:
    b = p.chromium.launch(executable_path="/usr/bin/google-chrome", args=["--no-sandbox", "--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader"])
    pg = b.new_page(viewport={"width": 1600, "height": 950}); errs = []; pg.on("pageerror", lambda e: errs.append(str(e))); ev = pg.evaluate; W = lambda t=250: pg.wait_for_timeout(t)
    pg.goto(URL + "?nou"); W(1000); ev(SITE); W()
    ev(FACE, [0, 0, 10, 10, 0]); ev("bmCellFromSel();0")
    ev(FACE, [10, 0, 10, 10, 0]); ev("bmCellFromSel();0")
    chk(ev("S.model.bm.cells.length") == 2, 'dues cares → dos espais')
    chk(ev("S.model.root.faces.size") == 0 and ev("S.model.root.edges.size") == 0, 'les cares convertides i les seves arestes desapareixen del dibuix')
    ev(FACE, [5, 2, 10, 4, 0]); ev("bmCellFromSel();0")
    A = ev("S.model.bm.cells.map(c=>Math.round(BM.cellArea(c)))")
    chk(sorted(A) == [40, 80, 80], 'encaix: el nou espai retalla els dos existents %s' % A)
    ev("undo();0")
    chk(ev("S.model.bm.cells.length") == 2 and ev("S.model.bm.cells.every(c=>Math.round(BM.cellArea(c))===100)"), 'desfer recupera els dos espais de 100 m²')
    # dividir amb una línia
    ev("""(()=>{const r=K.addPolyline(S.model,S.model.root,[[-1,6,0],[21,6,0]],false);clearSel();r.edges.forEach(e=>S.sel.edges.add(e.id));bmCellsSplitSel();})()""")
    chk(ev("S.model.bm.cells.length") == 4, 'una línia divideix els dos espais (4)')
    chk(abs(ev("S.model.bm.cells.reduce((s,c)=>s+BM.cellArea(c),0)") - 200) < 1e-6, 'àrea total conservada')
    # unir els dos de baix
    ids = ev("S.model.bm.cells.filter(c=>BM.centroid(c.pts)[1]<6).map(c=>c.id)")
    ev("ids=>{S.bmSel=new Set(ids);bmCellsMerge();}", ids)
    chk(ev("S.model.bm.cells.length") == 3 and abs(ev("BM.cellArea(S.model.bm.cells.find(c=>c.id===%d))" % ids[0]) - 120) < 1e-6, 'unió: un espai de 20×6 = 120 m²')
    # doble alçada: espai a P1 damunt, la doble alçada el retalla
    ev("setLevel(S.model.levels[1].id);0"); ev(FACE, [0, 0, 20, 10, 3]); ev("bmCellFromSel();0")
    ev("ids=>{S.bmSel=new Set([ids[0]]);bmCellDouble();}", ids)
    chk(ev("S.model.bm.cells.find(c=>c.id===%d).lvTop===S.model.levels[2].id" % ids[0]), 'doble alçada fins a P2')
    chk(abs(ev("BM.cellArea(S.model.bm.cells.find(c=>c.lv===S.model.levels[1].id))") - 80) < 1e-6, 'l’espai de P1 queda retallat (200−120 = 80)')
    chk(ev("BM.slabRegion(S.model.bm,S.model.levels[1].id,S.model.levels).length")>0, 'zona de forjat a P1 calculada')
    # coberta inclinada sobre un espai de la darrera planta
    ev("setLevel(S.model.levels[2].id);0"); ev(FACE, [0, 20, 10, 6, 6]); ev("bmCellFromSel();0")
    cid = ev("S.model.bm.cells[S.model.bm.cells.length-1].id")
    v0 = ev("bmCellVolume(S.model.bm.cells.find(c=>c.id===%d))" % cid)
    chk(abs(v0 - 180) < 1e-6, 'volum sense coberta: 10×6×3 = 180')
    ev("""(()=>{const top=S.model.levels[3];const g=makeRoof([[0,20],[10,20],[10,26],[0,26]],top.id,0,0.2);g.par.under='par';g.par.sl[0]={on:true,v:50};g.par.sl[2]={on:true,v:50};refreshAll();})()""")
    v1 = ev("bmCellVolume(S.model.bm.cells.find(c=>c.id===%d))" % cid)
    np = ev("bmRoofPlanes(S.model.bm.cells.find(c=>c.id===%d)).length" % cid)
    chk(np >= 2 and abs(v1 - 225) < 0.5, 'sota coberta a dues aigües: %d plans, volum %.2f ≈ 180 + 45' % (np, v1))
    chk(ev("gBM.children.filter(o=>o.isMesh).length") >= 5, 'espais dibuixats')
    # panell i edició
    ev("LAY.act[2]='prj';renderTray();0"); W()
    chk(ev("document.querySelectorAll('.bmrow[data-c]').length") >= 1, 'llista d’espais al panell')
    ev("id=>bmCellEdit(id)", cid); W()
    ev("$('bcN').value='Golfa';$('bcF').value='Magatzem';$('bcOk').click();0"); W()
    chk(ev("S.model.bm.cells.find(c=>c.id===%d).name" % cid) == 'Golfa' and ev("S.model.bm.cells.find(c=>c.id===%d).fn" % cid) == 'Magatzem', 'edició de nom i funció')
    chk(ev("VERSION") == VER, 'versió ' + VER)
    chk(not errs, 'sense errors de pàgina ' + str(errs[:3]))
    b.close()
print(res); sys.exit(1 if res["fail"] else 0)
