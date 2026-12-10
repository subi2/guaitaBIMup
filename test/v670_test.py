# SPDX-License-Identifier: AGPL-3.0-only
# v0.67.0 · nom visible «guaitaBIMup Espai», selecció d'espais al 3D i etiquetes
from playwright.sync_api import sync_playwright
import sys
VER = sys.argv[1] if len(sys.argv) > 1 else '0.67.0'
res = {"ok": 0, "fail": 0}
def chk(c, m):
    res["ok" if c else "fail"] += 1; print(("OK  " if c else "FAIL") + " " + m)
FN = "guaitaBIMup-espai_v"
URL = "file:///home/claude/g3d/out/%s%s.html" % (FN, VER)
SETUP = """(()=>{const bm=S.model.bm;bm.site.pts=[[0,0],[12,0],[12,10],[0,10]];Object.assign(bm.urb,{amr:7,plantes:2,recF:0,recP:0,recL:0});Object.assign(bm.str,{span:6,h0:3,h:3});bmGenerateStructure();
 const L=S.model.levels[0].id;setLevel(L);bm.cells.push(BM.newCell(bm,{name:'Estar',fn:'Estar',lv:L,pts:[[0,0],[6,0],[6,10],[0,10]]}),BM.newCell(bm,{name:'Cuina',fn:'Cuina',lv:L,pts:[[6,0],[12,0],[12,10],[6,10]]}));refreshAll();fitView();})()"""
EV = "(o)=>Object.assign({detail:1,shiftKey:false,ctrlKey:false,metaKey:false,altKey:false,button:0},o||{})"
with sync_playwright() as p:
    b = p.chromium.launch(executable_path="/usr/bin/google-chrome", args=["--no-sandbox", "--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader"])
    pg = b.new_page(viewport={"width": 1600, "height": 950}); errs = []; pg.on("pageerror", lambda e: errs.append(str(e))); ev = pg.evaluate; W = lambda t=250: pg.wait_for_timeout(t)
    pg.goto(URL + "?nou"); W(1000)
    chk(ev("APPNAME") == 'guaitaBIMup Espai' and 'guaitaBIMup Espai' in ev("document.title"), 'nom visible al títol')
    chk('BIMup·ESPAI' in ev("document.querySelector('.brand').textContent"), 'capçalera GUAITA BIMup·ESPAI')
    ev("aboutDlg();0"); W()
    chk('guaitaBIMup Espai ' + VER in ev("$('dlgBox').textContent") and 'Clipper2' in ev("$('dlgBox').textContent"), 'Quant a: nom, versió i llicències')
    ev("$('dlg').classList.remove('show');0")
    chk(ev("S.model.format||K.toJSON(S.model).format") == 'guaitabimup', 'el format intern no canvia (guaitabimup)')
    ev(SETUP); W(500)
    # clic sobre l'espai
    pt = ev("(()=>{const s=toScreen([3,5,1.5]);return [s.x,s.y]})()")
    cid = ev("([x,y])=>bmPickCell(x,y)", pt)
    chk(cid == ev("S.model.bm.cells.find(c=>c.name==='Estar').id"), 'el raig sobre l’espai Estar el troba')
    ev("([x,y,e])=>{TOOLS.select.down(e,x,y);TOOLS.select.up(e,x,y);}", [pt[0], pt[1], {"detail": 1, "shiftKey": False, "ctrlKey": False, "metaKey": False, "altKey": False, "button": 0}])
    chk(ev("[...S.bmSel]") == [cid], 'clic amb l’eina de selecció → espai seleccionat')
    pt2 = ev("(()=>{const s=toScreen([9,5,1.5]);return [s.x,s.y]})()")
    ev("([x,y,e])=>{TOOLS.select.down(e,x,y);TOOLS.select.up(e,x,y);}", [pt2[0], pt2[1], {"detail": 1, "shiftKey": True, "ctrlKey": False, "metaKey": False, "altKey": False, "button": 0}])
    chk(len(ev("[...S.bmSel]")) == 2, 'Maj+clic afegeix el segon espai')
    chk(ev("document.querySelectorAll('.bmlab.sel').length") == 2, 'etiquetes ressaltades en seleccionar')
    ev("([x,y,e])=>TOOLS.select.dbl(e,x,y)", [pt[0], pt[1], {"detail": 2}]); W()
    chk(ev("!!$('bcN') && $('bcN').value==='Estar'"), 'doble clic obre l’edició de l’espai')
    ev("$('dlg').classList.remove('show');0")
    # etiquetes
    lab = ev("[...document.querySelectorAll('.bmlab')].map(x=>x.textContent)")
    chk(len(lab) == 2 and any('Estar' in x and '60' in x for x in lab), 'etiquetes amb nom i superfície %s' % lab)
    ev("rebuildAnnot();0")
    chk(ev("document.querySelectorAll('.bmlab').length") == 2, 'les etiquetes sobreviuen a rebuildAnnot')
    ev("setLevel(S.model.levels[1].id);0")
    chk(ev("document.querySelectorAll('.bmlab').length") == 0, 'només s’etiqueten els espais del nivell de treball')
    ev("setLevel(S.model.levels[0].id);S.show.bmLabels=false;refreshAll();0")
    chk(ev("document.querySelectorAll('.bmlab').length") == 0, 'es poden amagar')
    ev("S.show.bmLabels=true;refreshAll();0")
    # Supr esborra
    ev("([x,y,e])=>{clearSel();TOOLS.select.down(e,x,y);TOOLS.select.up(e,x,y);doDelete();}", [pt[0], pt[1], {"detail": 1, "shiftKey": False, "ctrlKey": False, "metaKey": False, "altKey": False, "button": 0}])
    chk(ev("S.model.bm.cells.length") == 1, 'Supr esborra l’espai seleccionat')
    ev("undo();0")
    chk(ev("S.model.bm.cells.length") == 2, 'desfer')
    # un clic al buit buida la selecció d'espais
    ev("S.bmSel=new Set([S.model.bm.cells[0].id]);([x,y,e])=>0;0")
    ev("([x,y,e])=>{TOOLS.select.down(e,x,y);TOOLS.select.up(e,x,y);}", [5, 5, {"detail": 1, "shiftKey": False, "ctrlKey": False, "metaKey": False, "altKey": False, "button": 0}])
    chk(ev("S.bmSel.size") == 0, 'clic al buit deselecciona')
    chk(ev("VERSION") == VER, 'versió ' + VER)
    chk(not errs, 'sense errors de pàgina ' + str(errs[:3]))
    b.close()
print(res); sys.exit(1 if res["fail"] else 0)
