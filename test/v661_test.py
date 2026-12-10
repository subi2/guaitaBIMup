# SPDX-License-Identifier: AGPL-3.0-only
# v0.66.1 · correccions de la revisió independent
from playwright.sync_api import sync_playwright
import sys
VER = sys.argv[1] if len(sys.argv) > 1 else '0.66.1'
res = {"ok": 0, "fail": 0}
def chk(c, m):
    res["ok" if c else "fail"] += 1; print(("OK  " if c else "FAIL") + " " + m)
FN = "guaitaBIMup-espai_v" if tuple(map(int, VER.split("."))) >= (0, 67, 0) else "guaitaBIMup_v"
URL = "file:///home/claude/g3d/out/%s%s.html" % (FN, VER)
with sync_playwright() as p:
    b = p.chromium.launch(executable_path="/usr/bin/google-chrome", args=["--no-sandbox", "--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader"])
    pg = b.new_page(viewport={"width": 1600, "height": 950}); errs = []; pg.on("pageerror", lambda e: errs.append(str(e))); ev = pg.evaluate; W = lambda t=250: pg.wait_for_timeout(t)
    pg.goto(URL + "?nou"); W(1000)
    # nivells propis respectats
    ev("""(()=>{S.model.levels.push({id:S.model.nid++,name:'Soterrani',elev:-3});const bm=S.model.bm;bm.site.pts=[[0,0],[12,0],[12,10],[0,10]];Object.assign(bm.urb,{amr:7,plantes:2,recF:0,recP:0,recL:0});Object.assign(bm.str,{span:6,h0:3,h:3});bmGenerateStructure();})()""")
    lv = ev("S.model.levels.map(l=>[l.name,l.elev])")
    chk(['Soterrani', -3] in lv and ['PB', 0] in lv and len(lv) == 4, 'el Soterrani propi es conserva %s' % lv)
    ev("""(()=>{const bm=S.model.bm,L=S.model.levels.find(l=>l.name==='PB').id;[[0,0],[6,0]].forEach(([x,y],i)=>bm.cells.push(BM.newCell(bm,{name:'E'+i,lv:L,pts:[[x,y],[x+6,y],[x+6,y+5],[x,y+5]]})));bm.gen.walls=true;refreshAll();})()""")
    n0 = ev("bmGenGroups().length")
    # esborrar un mur generat → es regenera
    ev("(()=>{const g=bmGenGroups()[0];pushUndo();S.model.root.groups.delete(g.id);refreshAll();})()")
    chk(ev("bmGenGroups().length") == n0, 'un mur generat esborrat es torna a generar (%d)' % n0)
    # desfer no recrea (ids estables)
    ids = ev("bmGenGroups().map(g=>g.id).sort()")
    ev("pushUndo();S.model.bm.cells[0].name='X';refreshAll();undo();0")
    chk(ev("bmGenGroups().map(g=>g.id).sort()") == ids, 'desfer no regenera els elements (mateixos ids)')
    # pes de sessió
    chk(ev("sessWeight(S.model)") > 0, 'un model només amb espais compta com a feina per a la recuperació')
    ev("(()=>{const m=newModel();m.bm.cells.push(BM.newCell(m.bm,{lv:m.levels[0].id,pts:[[0,0],[1,0],[1,1],[0,1]]}));window._w=sessWeight(m);})()")
    chk(ev("_w") == 1, 'model sense geometria però amb un espai: pes 1')
    # cel·la amb nivell esborrat
    ev("(()=>{const bm=S.model.bm;bm.cells.push(BM.newCell(bm,{name:'Orfe',lv:99999,pts:[[0,0],[1,0],[1,1],[0,1]]}));refreshAll();})()")
    chk(not ev("S.model.bm.cells.some(c=>c.name==='Orfe')"), 'els espais d’un nivell inexistent es netegen')
    # fitxer amb valors maliciosos
    ev("""(()=>{const o=K.toJSON(S.model);o.bm.urb.plantes='<img src=x onerror="window._x=1">';S.model=K.fromJSON(JSON.parse(JSON.stringify(o)));LAY.act[2]='prj';refreshAll();})()"""); W()
    chk(not ev("window._x") and not ev("!!document.querySelector('#tray2 img, #tray img')"), 'els valors del fitxer no s’injecten com a HTML')
    chk(ev("VERSION") == VER, 'versió ' + VER)
    chk(not errs, 'sense errors de pàgina ' + str(errs[:3]))
    b.close()
print(res); sys.exit(1 if res["fail"] else 0)
