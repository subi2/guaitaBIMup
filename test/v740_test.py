# SPDX-License-Identifier: AGPL-3.0-only
# v0.74.0 · voladís per aresta i coberta sobre els espais
from playwright.sync_api import sync_playwright
import sys
VER = sys.argv[1] if len(sys.argv) > 1 else '0.74.0'
res = {"ok": 0, "fail": 0}
def chk(c, m):
    res["ok" if c else "fail"] += 1; print(("OK  " if c else "FAIL") + " " + m)
URL = "file:///home/claude/g3d/out/guaitaBIMup-espai_v%s.html" % VER
SETUP = """(()=>{const bm=S.model.bm;bm.site.pts=[[0,0],[10,0],[10,6],[0,6]];Object.assign(bm.urb,{amr:7,plantes:1,recF:0,recP:0,recL:0});Object.assign(bm.str,{span:5,h0:3,h:3});bmGenerateStructure();
 const L=S.model.levels[0].id;setLevel(L);bm.cells.push(BM.newCell(bm,{name:'Estar',lv:L,pts:[[0,0],[5,0],[5,6],[0,6]]}),BM.newCell(bm,{name:'Cuina',lv:L,pts:[[5,0],[10,0],[10,6],[5,6]]}));bm.gen.walls=true;refreshAll();})()"""
ROOF = "[...S.model.root.groups.values()].find(g=>g.par&&g.par.type==='roof')"
with sync_playwright() as p:
    b = p.chromium.launch(executable_path="/usr/bin/google-chrome", args=["--no-sandbox", "--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader"])
    pg = b.new_page(viewport={"width": 1600, "height": 950}); errs = []; pg.on("pageerror", lambda e: errs.append(str(e))); ev = pg.evaluate; W = lambda t=250: pg.wait_for_timeout(t)
    pg.goto(URL + "?nou"); W(1000); ev(SETUP); W()
    # roofFix gira els voladissos si inverteix la planta
    r = ev("(()=>{const p={pts:[[0,0],[0,6],[10,6],[10,0]],ovs:[1,2,3,4],sl:null};roofFix(p);return [p.pts,p.ovs]})()")
    chk(r[1] == [3, 2, 1, 4], 'roofFix conserva el voladís de cada aresta en girar el sentit %s' % r[1])
    ev("S.bmSel=new Set(S.model.bm.cells.map(c=>c.id));bmRoofFromCells();0"); W()
    ev("$('brF').value='2';$('brS').value='50';$('brO').value='0.4';$('brOk').click();0"); W(400)
    ovs = ev("%s.par.ovs" % ROOF)
    chk(ovs is not None and all(abs(v - 0.7) < 1e-6 for v in ovs), 'coberta sobre els espais: voladís 0,4 + 0,3 de façana a cada aresta %s' % ovs)
    chk(ev("%s.par.sl.filter(s=>s.on).length" % ROOF) == 2 and ev("%s.par.under" % ROOF) == 'par', 'a dues aigües, cara inferior paral·lela')
    chk(ev("%s.par.pts.length" % ROOF) == 4, 'una sola planta (els dos espais units)')
    chk(ev("bmGenGroups().filter(g=>g.par.type==='wall').every(g=>g.par.hm==='roof')"), 'els murs generats arriben a la coberta')
    zt = ev("Math.max(...bmGenGroups().filter(g=>g.par.type==='wall'&&Math.abs(g.par.a[0]-g.par.b[0])<1e-6).map(g=>K.bbox(g).max[2]))")
    chk(abs(zt - (3 + 0.5 * (6 + 1.4) / 2)) < 0.05, 'el mur de testa puja fins al carener: 3 + 50 %% × 3,7 = 4,85 (%.2f)' % zt)
    # panell: voladís per aresta
    ev("(()=>{clearSel();S.sel.groups.add(%s.id);refreshSel();LAY.act[1]='info';renderTray();})()" % ROOF); W(300)
    chk(ev("document.querySelectorAll('input[data-rfov]').length") == 4 and ev("!!document.getElementById('rfOvDlg')"), 'panell de la coberta: voladís per aresta i botó per façana o espai')
    # diàleg: façana de l'aresta 1 (una sola aresta amb aquesta orientació)
    ev("bmRoofOvDlg(%s);$('boV').value='1';$('boW').value='e0';$('boF').checked=false;$('boOk').click();0" % ROOF); W()
    ovs2 = ev("%s.par.ovs" % ROOF)
    chk(sum(1 for v in ovs2 if abs(v - 1) < 1e-6) == 1 and sum(1 for v in ovs2 if abs(v - 0.7) < 1e-6) == 3, 'voladís per façana: només l’aresta d’aquesta orientació %s' % ovs2)
    # per espai: arestes sobre «Cuina» (les que coincideixen amb el seu límit)
    ev("(()=>{const cid=S.model.bm.cells.find(c=>c.name==='Cuina').id;bmRoofOvDlg(%s);$('boV').value='0.2';$('boW').value='c'+cid;$('boOk').click();})()" % ROOF); W()
    ovs3 = ev("%s.par.ovs" % ROOF)
    chk(sum(1 for v in ovs3 if abs(v - 0.5) < 1e-6) == 3 and sum(1 for v in ovs3 if abs(v - 0.7) < 1e-6) == 1, 'voladís per espai: les 3 arestes que toquen la Cuina (0,2 + 0,3); la de l’Estar sola no canvia %s' % ovs3)
    ev("bmRoofOvDlg(%s);$('boClr').click();0" % ROOF); W()
    chk(ev("%s.par.ovs" % ROOF) is None, 'torna al voladís general')
    ev("undo();0")
    chk(ev("%s.par.ovs" % ROOF) is not None, 'desfer')
    chk(ev("VERSION") == VER, 'versió ' + VER)
    chk(not errs, 'sense errors de pàgina ' + str(errs[:3]))
    b.close()
print(res); sys.exit(1 if res["fail"] else 0)
