# SPDX-License-Identifier: AGPL-3.0-only
# v0.72.0 · posició dels murs respecte al límit dels espais
from playwright.sync_api import sync_playwright
import sys
VER = sys.argv[1] if len(sys.argv) > 1 else '0.72.0'
res = {"ok": 0, "fail": 0}
def chk(c, m):
    res["ok" if c else "fail"] += 1; print(("OK  " if c else "FAIL") + " " + m)
URL = "file:///home/claude/g3d/out/guaitaBIMup-espai_v%s.html" % VER
SETUP = """(()=>{const bm=S.model.bm;bm.site.pts=[[0,0],[12,0],[12,10],[0,10]];Object.assign(bm.urb,{amr:7,plantes:2,recF:0,recP:0,recL:0});Object.assign(bm.str,{span:6,h0:3,h:3});bmGenerateStructure();
 const L=S.model.levels[0].id;setLevel(L);bm.cells.push(BM.newCell(bm,{name:'A',lv:L,pts:[[0,0],[6,0],[6,5],[0,5]]}),BM.newCell(bm,{name:'B',lv:L,pts:[[6,0],[12,0],[12,5],[6,5]]}));bm.gen.walls=true;refreshAll();})()"""
ENV = "bmGenGroups().find(g=>g.name==='Envà')"
FAC = "bmGenGroups().find(g=>g.name==='Façana'&&Math.abs(g.par.a[1])<1e-6&&Math.abs(g.par.b[1])<1e-6&&Math.min(g.par.a[0],g.par.b[0])<1e-6)"
with sync_playwright() as p:
    b = p.chromium.launch(executable_path="/usr/bin/google-chrome", args=["--no-sandbox", "--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader"])
    pg = b.new_page(viewport={"width": 1600, "height": 950}); errs = []; pg.on("pageerror", lambda e: errs.append(str(e))); ev = pg.evaluate; W = lambda t=250: pg.wait_for_timeout(t)
    pg.goto(URL + "?nou"); W(1000); ev(SETUP); W()
    # diàleg per cara: façana cap a dins
    ev("(()=>{clearSel();S.sel.groups.add(%s.id);bmFacePlaceDlg();})()" % FAC); W()
    chk(ev("document.querySelectorAll('input[name=bmPl]').length") == 4, 'diàleg: 3 posicions + desfasament')
    ev("document.querySelector('input[name=bmPl][value=in]').checked=true;$('bmPlOk').click();0"); W()
    chk(abs(ev("%s.par.jo" % FAC) - 0.15) < 1e-9, 'façana cap a dins: jo = +0,15')
    chk(ev("S.sel.groups.size") == 1 and ev("S.model.root.groups.get([...S.sel.groups][0]).par.bmk") == ev("%s.par.bmk" % FAC), 'la selecció segueix el mur regenerat')
    ut = ev("BM.areaTable(S.model.bm,S.model.levels).rows.find(r=>r.name==='A').util")
    chk(abs(ut - (30 - 0.05 * 5 - 6 * 0.3)) < 1e-6, 'la superfície útil d’A descompta la façana cap a dins (%.2f)' % ut)
    # envà dins de B
    ev("(()=>{clearSel();S.sel.groups.add(%s.id);bmFacePlaceDlg();document.querySelector('input[name=bmPl][value=r]').checked=true;$('bmPlOk').click();})()" % ENV); W()
    jo = ev("%s.par.jo" % ENV); s = ev("(()=>{const g=%s,k=g.par.bmk,sg=BM.topology(S.model.bm,S.model.levels).find(x=>x.key===k);return [sg.l,sg.r].map(id=>S.model.bm.cells.find(c=>c.id===id).name)})()" % ENV)
    chk(abs(abs(jo) - 0.05) < 1e-9, 'envà desplaçat mig gruix (%s, l=%s)' % (jo, s[0]))
    rows = ev("BM.areaTable(S.model.bm,S.model.levels).rows.map(r=>[r.name,Math.round(r.util*1000)/1000])")
    chk(['B', round(30 - 0.5 - 0.3*0, 3)] in rows or any(r[0] == 'B' and abs(r[1] - 29.5) < 1e-6 for r in rows), 'tot el gruix de l’envà entra a B %s' % rows)
    # desfasament numèric
    ev("(()=>{clearSel();S.sel.groups.add(%s.id);bmFacePlaceDlg();$('bmPlOff').value='0.02';$('bmPlOff').dispatchEvent(new Event('input'));$('bmPlOk').click();})()" % ENV); W()
    chk(abs(ev("%s.par.jo" % ENV) - 0.02) < 1e-9, 'desfasament lliure (2 cm)')
    # agafador
    ev("(()=>{clearSel();S.sel.groups.add(%s.id);refreshSel();})()" % ENV); W()
    chk(ev("document.querySelectorAll('#grips .grip').length") == 1, 'mur generat: un sol agafador de posició')
    ev("(()=>{const g=%s,D=bmWallGrip(g)[0],p=g.par,d=[p.b[0]-p.a[0],p.b[1]-p.a[1]],L=Math.hypot(...d),n=[-d[1]/L,d[0]/L],m=[(p.a[0]+p.b[0])/2,(p.a[1]+p.b[1])/2];pushUndo();D.set([m[0]+n[0]*0.048,m[1]+n[1]*0.048]);refreshAll();})()" % ENV)
    chk(abs(ev("%s.par.jo" % ENV) - 0.05) < 1e-9, 'l’agafador s’enganxa a cara al límit (0,048 → 0,05)')
    # edició des del panell de paràmetres
    ev("(()=>{const g=%s;pushUndo();g.par.t=0.15;g.par.just='l';refreshAll();})()" % ENV)
    chk(abs(ev("%s.par.t" % ENV) - 0.15) < 1e-9 and abs(ev("%s.par.jo" % ENV) - 0.075) < 1e-9, 'gruix i justificació editats al panell es conserven (excepció de cara)')
    ev("pushUndo();S.model.levels[1].elev=3.2;refreshAll();0")
    chk(abs(ev("%s.par.t" % ENV) - 0.15) < 1e-9, 'sobreviuen a una regeneració')
    # tipus per defecte
    ev("bmTypesDlg();document.querySelector('select[data-fp=ext]').value='c';$('bmTyOk').click();0"); W()
    chk(ev("bmGenGroups().filter(g=>g.name==='Façana'&&!(S.model.bm.fo[g.par.bmk]||{}).place&&(S.model.bm.fo[g.par.bmk]||{}).off==null).every(g=>Math.abs(g.par.jo)<1e-9)"), 'tipus de façana «centrat» per defecte')
    ev("undo();0")
    chk(ev("VERSION") == VER, 'versió ' + VER)
    chk(not errs, 'sense errors de pàgina ' + str(errs[:3]))
    b.close()
print(res); sys.exit(1 if res["fail"] else 0)
