# SPDX-License-Identifier: AGPL-3.0-only
# v0.65.0 · construcció derivada i IfcSpace
from playwright.sync_api import sync_playwright
import sys
VER = sys.argv[1] if len(sys.argv) > 1 else '0.65.0'
res = {"ok": 0, "fail": 0}
def chk(c, m):
    res["ok" if c else "fail"] += 1; print(("OK  " if c else "FAIL") + " " + m)
FN = "guaitaBIMup-espai_v" if tuple(map(int, VER.split("."))) >= (0, 67, 0) else "guaitaBIMup_v"
URL = "file:///home/claude/g3d/out/%s%s.html" % (FN, VER)
SETUP = """(()=>{const bm=S.model.bm;bm.site.pts=[[0,0],[12,0],[12,10],[0,10]];bm.site.front=0;Object.assign(bm.urb,{amr:7,plantes:2,recF:0,recP:0,recL:0});Object.assign(bm.str,{span:6,h0:3,h:3});bmGenerateStructure();
 const L=S.model.levels[0].id;[[0,0],[6,0],[0,5],[6,5]].forEach(([x,y],i)=>bm.cells.push(BM.newCell(bm,{name:'E'+i,fn:'F'+i,lv:L,pts:[[x,y],[x+6,y],[x+6,y+5],[x,y+5]]})));refreshAll();})()"""
GEN = "S.model.bm.gen.walls=%s;S.model.bm.gen.slabs=%s;S.model.bm.gen.cols=%s;refreshAll();0"
with sync_playwright() as p:
    b = p.chromium.launch(executable_path="/usr/bin/google-chrome", args=["--no-sandbox", "--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader"])
    pg = b.new_page(viewport={"width": 1600, "height": 950}); errs = []; pg.on("pageerror", lambda e: errs.append(str(e))); ev = pg.evaluate; W = lambda t=250: pg.wait_for_timeout(t)
    pg.goto(URL + "?nou"); W(1000); ev(SETUP); W()
    chk(ev("bmGenGroups().length") == 0, 'sense construcció mentre no s’activa')
    ev(GEN % ('true', 'true', 'false'))
    W = lambda t=250: pg.wait_for_timeout(t)
    walls = ev("bmGenGroups().filter(g=>g.par.type==='wall').map(g=>[g.name,g.par.jo!=null?Math.round(g.par.jo*100):g.par.just,Math.round(g.par.t*100)])")
    chk(len(walls) == 12, '12 murs: 8 de façana + 4 envans (%d)' % len(walls))
    chk(len([w for w in walls if w[0] == 'Façana' and w[1] == -15 and w[2] == 30]) == 8, 'façanes de 30 cm cap a fora')
    chk(len([w for w in walls if w[0] == 'Envà' and w[1] == 0 and w[2] == 10]) == 4, 'envans de 10 cm centrats')
    slabs = ev("bmGenGroups().filter(g=>g.par.type==='slab').map(g=>[g.par.kind,g.par.lv===S.model.levels[0].id])")
    chk(sorted(slabs) == sorted([['base', True], ['floor', False]]), 'llosa a PB i forjat a P1 %s' % slabs)
    chk(ev("bmGenGroups().every(g=>g.faces.size>0)"), 'els elements generats tenen geometria')
    # canviar l'alçada d'un nivell: es regeneren sense duplicar
    ev("pushUndo();S.model.levels[1].elev=3.5;refreshAll();0")
    chk(ev("bmGenGroups().length") == 14, 'canvi d’alçada de P1: segueixen sent 14 elements')
    chk(ev("(()=>{const g=bmGenGroups().find(g=>g.par.type==='wall');return Math.abs(K.bbox(g).max[2]-3.5)<1e-6})()"), 'els murs arriben a la nova cota de P1 (3,5)')
    ev("undo();0")
    chk(ev("bmGenGroups().length") == 14, 'desfer no duplica')
    # excepcions de cara
    wid = ev("bmGenGroups().find(g=>g.name==='Envà').id")
    ev("id=>{clearSel();S.sel.groups.add(id);bmFaceOff();}", wid)
    chk(ev("bmGenGroups().filter(g=>g.par.type==='wall').length") == 11, 'cara oberta: un envà menys')
    gid = ev("bmGenGroups().find(g=>g.name==='Façana').id"); key = ev("id=>S.model.root.groups.get(id).par.bmk", gid)
    ev("([id])=>{clearSel();S.sel.groups.add(id);bmFaceThick();$('bmFt').value='0.45';$('bmFtOk').click();}", [gid])
    chk(abs(ev("k=>bmGenGroups().find(g=>g.par.bmk===k).par.t", key) - 0.45) < 1e-9, 'gruix propi d’una cara (45 cm) que sobreviu a la regeneració')
    # obertures conservades per clau
    ev("k=>{const g=bmGenGroups().find(g=>g.par.bmk===k);g.par.openings=[{s:1,w:1,h:2,sill:0}];}", key)
    ev("pushUndo();S.model.levels[1].elev=3.2;refreshAll();0")
    chk(ev("k=>bmGenGroups().find(g=>g.par.bmk===k).par.openings.length", key) == 1, 'les obertures del mur es conserven en regenerar')
    # pilars
    ev(GEN % ('true', 'true', 'true'))
    nc = ev("bmGenGroups().filter(g=>g.par.type==='column').length")
    chk(nc == 18, 'pilars a les 3×3 interseccions d’eixos dins l’envolvent, a PB i P1 (%d)' % nc)
    # IFC amb espais
    ifc = ev("(()=>{const sc=collectScene().filter(e=>e.kind==='bim');return buildIFC(sc,{version:'IFC4'}).text})()")
    chk(ifc.count('IFCSPACE(') == 4, '4 IfcSpace a l’IFC')
    chk('Pset_guaitaBIMup_Espai' in ifc and 'Pset_SpaceCommon' in ifc, 'Psets d’espai')
    chk(ifc.count('IFCWALL(') >= 11 and ifc.count('IFCCOLUMN(') == 18, 'murs i pilars a l’IFC')
    # desactivar treu els elements
    ev(GEN % ('false', 'false', 'false'))
    chk(ev("bmGenGroups().length") == 0, 'desactivar la generació treu els elements')
    ev("LAY.act[2]='prj';renderTray();0"); W()
    chk('construcció' in ev("document.body.innerText").lower(), 'secció Construcció al panell')
    chk(ev("VERSION") == VER, 'versió ' + VER)
    chk(not errs, 'sense errors de pàgina ' + str(errs[:3]))
    b.close()
print(res); sys.exit(1 if res["fail"] else 0)
