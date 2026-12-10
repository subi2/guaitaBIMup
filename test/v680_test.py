# SPDX-License-Identifier: AGPL-3.0-only
# v0.68.0 · quadre de superfícies
from playwright.sync_api import sync_playwright
import sys
VER = sys.argv[1] if len(sys.argv) > 1 else '0.68.0'
res = {"ok": 0, "fail": 0}
def chk(c, m):
    res["ok" if c else "fail"] += 1; print(("OK  " if c else "FAIL") + " " + m)
URL = "file:///home/claude/g3d/out/guaitaBIMup-espai_v%s.html" % VER
SETUP = """(()=>{const bm=S.model.bm;bm.site.pts=[[0,0],[12,0],[12,10],[0,10]];Object.assign(bm.urb,{amr:7,plantes:2,recF:0,recP:0,recL:0});Object.assign(bm.str,{span:6,h0:3,h:3});bmGenerateStructure();
 const L=S.model.levels[0].id;setLevel(L);bm.prog.rows=BM.parseCSV('Nom;Funció;Superfície\\nEstar;Estar;30\\nCuina;Cuina;28\\n');
 bm.cells.push(BM.newCell(bm,{name:'Estar',fn:'Estar',lv:L,pts:[[0,0],[6,0],[6,5],[0,5]],prog:1}),BM.newCell(bm,{name:'Cuina',fn:'Cuina',lv:L,pts:[[6,0],[12,0],[12,5],[6,5]],prog:2}));refreshAll();})()"""
with sync_playwright() as p:
    b = p.chromium.launch(executable_path="/usr/bin/google-chrome", args=["--no-sandbox", "--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader"])
    pg = b.new_page(viewport={"width": 1600, "height": 950}); errs = []; pg.on("pageerror", lambda e: errs.append(str(e))); ev = pg.evaluate; W = lambda t=250: pg.wait_for_timeout(t)
    pg.goto(URL + "?nou"); W(1000); ev(SETUP); W()
    T = ev("BM.areaTable(S.model.bm,S.model.levels)")
    chk(abs(T['rows'][0]['util'] - (30 - 5 * 0.05)) < 1e-6, 'útil de l’Estar: 30 − ½ envà = 29,75')
    chk(abs(T['levels'][0]['constr'] - 12.6 * 5.6) < 1e-3, 'construïda de PB: 12,6 × 5,6 = 70,56')
    ev("bmAreasDlg();0"); W()
    t = ev("$('dlgBox').innerText")
    chk('29,75' in t and '70,56' in t and 'Desv.' in t, 'diàleg: útil, construïda i desviació')
    csv = ev("bmCSV(bmAreaList('cell'))")
    chk(csv.startswith('﻿Nivell;Espai;Funció;Útil m²') and 'PB;Estar;Estar;29,75;30,00' in csv, 'CSV amb ; i coma decimal')
    ev("$('dlg').classList.remove('show');0")
    # node de Taller
    chk(ev("!!NT.lsurf && GSPT.planols.includes('lsurf')"), 'node «Quadre de superfícies» al Taller (PLÀNOLS)')
    L = ev("gListData({t:'lsurf',p:{kind:'lv',name:'Quadre de superfícies'}})")
    chk(L['head'][0] == 'Nivell' and L['rows'][-1][0] == 'Total', 'llistat per nivell amb total')
    chk(ev("gListData({t:'lviews',p:{name:'x',scope:''}}).head[0]") == 'Vista', 'els altres llistats segueixen funcionant')
    # amb murs generats la posició compta igual
    ev("S.model.bm.gen.walls=true;refreshAll();0")
    chk(ev("bmGenGroups().filter(g=>g.name==='Façana').every(g=>Math.abs(g.par.jo+0.15)<1e-9)"), 'façanes generades amb l’eix desplaçat cap a fora (jo = −0,15)')
    chk(ev("(()=>{const g=bmGenGroups().find(g=>g.name==='Façana'),b=K.bbox(g);return b.min[1]<-0.29||b.max[1]>5.29||b.min[0]<-0.29||b.max[0]>12.29})()"), 'la façana queda fora del límit de l’espai')
    ev("LAY.act[2]='prj';renderTray();0"); W()
    chk('superfícies' in ev("document.body.innerText").lower(), 'secció Superfícies al panell')
    chk(ev("VERSION") == VER, 'versió ' + VER)
    chk(not errs, 'sense errors de pàgina ' + str(errs[:3]))
    b.close()
print(res); sys.exit(1 if res["fail"] else 0)
