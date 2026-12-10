# SPDX-License-Identifier: AGPL-3.0-only
# v0.73.0 · murs de l'espai: posició del gruix abans i després de generar
from playwright.sync_api import sync_playwright
import sys
VER = sys.argv[1] if len(sys.argv) > 1 else '0.73.0'
res = {"ok": 0, "fail": 0}
def chk(c, m):
    res["ok" if c else "fail"] += 1; print(("OK  " if c else "FAIL") + " " + m)
URL = "file:///home/claude/g3d/out/guaitaBIMup-espai_v%s.html" % VER
SETUP = """(()=>{const bm=S.model.bm;bm.site.pts=[[0,0],[12,0],[12,10],[0,10]];Object.assign(bm.urb,{amr:7,plantes:2,recF:0,recP:0,recL:0});Object.assign(bm.str,{span:6,h0:3,h:3});bmGenerateStructure();
 const L=S.model.levels[0].id;setLevel(L);bm.cells.push(BM.newCell(bm,{name:'A',lv:L,pts:[[0,0],[6,0],[6,5],[0,5]]}),BM.newCell(bm,{name:'B',lv:L,pts:[[6,0],[12,0],[12,5],[6,5]]}));refreshAll();})()"""
UT = "BM.areaTable(S.model.bm,S.model.levels).rows.find(r=>r.name==='%s').util"
with sync_playwright() as p:
    b = p.chromium.launch(executable_path="/usr/bin/google-chrome", args=["--no-sandbox", "--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader"])
    pg = b.new_page(viewport={"width": 1600, "height": 950}); errs = []; pg.on("pageerror", lambda e: errs.append(str(e))); ev = pg.evaluate; W = lambda t=250: pg.wait_for_timeout(t)
    pg.goto(URL + "?nou"); W(1000); ev(SETUP); W()
    chk(ev("bmGenGroups().length") == 0, 'sense murs generats')
    np = ev("gBM.children.filter(o=>o.material===matBmPrev).length")
    chk(np == 7 + 0, 'vista prèvia: 6 façanes (una línia, la cara interior és al límit) + 1 envà centrat (dues línies, %d)' % np) if False else chk(np == 8, 'vista prèvia del gruix: 6 façanes × 1 línia + envà × 2 = 8 (%d)' % np)
    ev("bmCellWallsDlg(S.model.bm.cells.find(c=>c.name==='A').id);0"); W()
    chk(ev("document.querySelectorAll('#dlgBox select[data-k]').length") == 4, 'diàleg: les 4 cares d’A (3 façanes + 1 amb B)')
    ev("document.querySelectorAll('#dlgBox tr[data-i]')[0].dispatchEvent(new Event('mouseenter'));0")
    chk(ev("!!BM_HL"), 'passar per una fila ressalta la cara')
    ev("document.querySelector('#dlgBox button[data-all=in]').click();$('bmCwOk').click();0"); W()
    u = ev(UT % 'A'); ub = ev(UT % 'B')
    chk(abs(u - (30 - 0.3 * (6 + 5 + 6) - 0.1 * 5 + 0.0)) < 0.5 and ub == 30, 'tot cap a dins d’A: A perd façanes i envà sencer (%.2f), B intacte (%.2f)' % (u, ub))
    chk(ev("BM.topology(S.model.bm,S.model.levels).filter(s=>s.l===S.model.bm.cells[0].id||s.r===S.model.bm.cells[0].id).every(s=>(S.model.bm.fo[s.key]||{}).place)"), 'desat a les excepcions de cara')
    # generar: els murs respecten la tria
    ev("S.model.bm.gen.walls=true;refreshAll();0")
    chk(ev("bmGenGroups().filter(g=>g.name==='Façana'&&BM.centroid([g.par.a,g.par.b,g.par.a])[0]<6.01&&BM.centroid([g.par.a,g.par.b,g.par.a])[0]>=0).length") >= 1, 'murs generats')
    chk(ev("gBM.children.filter(o=>o.material===matBmPrev).length") == 0, 'amb murs generats no hi ha vista prèvia')
    ev("(()=>{const bm=S.model.bm,g=bmGenGroups().find(g=>g.name==='Envà');return g.par.jo})()")
    jo = ev("(()=>{const bm=S.model.bm,A=bm.cells.find(c=>c.name==='A'),g=bmGenGroups().find(g=>g.name==='Envà'),s=BM.topology(bm,S.model.levels).find(s=>s.key===g.par.bmk);return s.l===A.id?g.par.jo:-g.par.jo})()")
    chk(abs(jo - 0.05) < 1e-9, 'l’envà generat va cap a A (mig gruix)')
    # després de generar: tornar a per defecte
    ev("bmCellWallsDlg(S.model.bm.cells.find(c=>c.name==='A').id);document.querySelector('#dlgBox button[data-all=\"\"]').click();$('bmCwOk').click();0"); W()
    chk(abs(ev(UT % 'A') - 29.75) < 1e-6, 'tot per defecte: A torna a 29,75')
    # doble alçada: s'aplica a tots els nivells
    ev("(()=>{const bm=S.model.bm,A=bm.cells.find(c=>c.name==='A');BM.cellDouble(bm,A.id,S.model.levels[2].id,S.model.levels);refreshAll();bmCellWallsDlg(A.id);document.querySelector('#dlgBox button[data-all=out]').click();$('bmCwOk').click();})()"); W()
    n2 = ev("(()=>{const bm=S.model.bm,A=bm.cells.find(c=>c.name==='A');return BM.topology(bm,S.model.levels).filter(s=>(s.l===A.id||s.r===A.id)&&s.lv===S.model.levels[1].id&&(bm.fo[s.key]||{}).place).length})()")
    chk(n2 >= 3, 'doble alçada: la posició s’aplica també a les cares de P1 (%d)' % n2)
    ev("undo();0")
    chk(ev("VERSION") == VER, 'versió ' + VER)
    chk(not errs, 'sense errors de pàgina ' + str(errs[:3]))
    b.close()
print(res); sys.exit(1 if res["fail"] else 0)
