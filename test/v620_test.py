# SPDX-License-Identifier: AGPL-3.0-only
# v0.62.0 · envolvent
from playwright.sync_api import sync_playwright
import sys, json
VER = sys.argv[1] if len(sys.argv) > 1 else '0.62.0'
res = {"ok": 0, "fail": 0}
def chk(c, m):
    res["ok" if c else "fail"] += 1; print(("OK  " if c else "FAIL") + " " + m)
FN = "guaitaBIMup-espai_v" if tuple(map(int, VER.split("."))) >= (0, 67, 0) else "guaitaBIMup_v"
URL = "file:///home/claude/g3d/out/%s%s.html" % (FN, VER)
SITE = """(()=>{const bm=S.model.bm;bm.site.pts=[[0,0],[20,0],[20,30],[0,30]];bm.site.front=0;Object.assign(bm.urb,{amr:13.5,plantes:4,recF:3,recP:3,recL:2,atic:2,edif:2,ocup:0.7});Object.assign(bm.str,{span:6,h0:4,h:3});bmGenerateStructure();})()"""
with sync_playwright() as p:
    b = p.chromium.launch(executable_path="/usr/bin/google-chrome", args=["--no-sandbox", "--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader"])
    pg = b.new_page(viewport={"width": 1600, "height": 950}); errs = []; pg.on("pageerror", lambda e: errs.append(str(e))); ev = pg.evaluate; W = lambda t=250: pg.wait_for_timeout(t)
    pg.goto(URL + "?nou"); W(1000); ev(SITE); W()
    A = ev("BM.floorLevels(S.model.levels).map(l=>Math.round(BM.mpArea(BM.envOf(S.model.bm,l.id))))")
    chk(A == [384, 384, 384, 240], 'envolvent automàtica: 3×384 + àtic 240 (%s)' % A)
    chk(ev("gBM.children.filter(o=>o.isMesh).length") == 4, '4 prismes translúcids')
    # canviar la reculada recalcula
    ev("pushUndo();S.model.bm.urb.recL=3;refreshAll();0")
    chk(round(ev("BM.mpArea(BM.envOf(S.model.bm,S.model.levels[0].id))")) == 14 * 24, 'canvi de reculada → envolvent recalculada (336)')
    ev("undo();0")
    chk(round(ev("BM.mpArea(BM.envOf(S.model.bm,S.model.levels[0].id))")) == 384, 'desfer recupera 384')
    # restar una cara a P1
    ev("""(()=>{const l=S.model.levels[1];setLevel(l.id);const r=K.addPolyline(S.model,S.model.root,[[2,3,4],[10,3,4],[10,9,4],[2,9,4]],true);clearSel();S.sel.faces.add(r.faces[0].id);bmEnvOp('sub');})()""")
    chk(round(ev("BM.mpArea(BM.envOf(S.model.bm,S.model.levels[1].id))")) == 384 - 8 * 6, 'resta la cara (8×6 dins l’edificable) → 336')
    chk(ev("!!S.model.bm.envMan[S.model.levels[1].id]"), 'el nivell queda marcat com a manual')
    # recalcular per urbanisme no trepitja el manual
    ev("pushUndo();S.model.bm.urb.recL=2.5;refreshAll();0")
    chk(round(ev("BM.mpArea(BM.envOf(S.model.bm,S.model.levels[1].id))")) == 336, 'el manual es conserva quan canvia l’urbanisme')
    ev("bmEnvOp('reset');0")
    chk(not ev("S.model.bm.envMan[S.model.levels[1].id]"), 'torna a automàtica')
    ev("setLevel(S.model.levels[0].id);bmEnvCopyUp();0")
    chk(ev("Object.keys(S.model.bm.envMan).length") == 3, 'copia amunt: 3 nivells superiors')
    # importació de volumetria
    js = json.dumps({"levels": [{"name": "PB", "pts": [[0, 0], [10, 0], [10, 10], [0, 10]]}, {"elev": 7.2, "pts": [[0, 0], [5, 0], [5, 5], [0, 5]]}]})
    ev("""t=>{const o=JSON.parse(t);const bm=S.model.bm;bm.envMan={};const F=BM.floorLevels(S.model.levels);for(const x of o.levels){let l=x.name?F.find(f=>f.name===x.name):F.slice().sort((a,b)=>Math.abs(a.elev-x.elev)-Math.abs(b.elev-x.elev))[0];bm.envMan[l.id]=[x.pts];}refreshAll();}""", js)
    chk(round(ev("BM.mpArea(BM.envOf(S.model.bm,S.model.levels[2].id))")) == 25, 'volumetria per cota: P2 = 25 m²')
    # avaluació urbanística al panell
    ev("S.model.bm.envMan={};S.model.bm.urb.edif=1;refreshAll();LAY.act[2]='prj';renderTray();0"); W()
    t = ev("document.body.innerText")
    chk('Sostre de l’envolvent' in t and '✕' in t, 'el panell avisa del sostre excedit')
    chk('Envolvent' in ev("[...document.querySelectorAll('#menubar .mi .lb')].map(x=>x.textContent).join('|')"), 'submenú Envolvent')
    chk(ev("VERSION") == VER, 'versió ' + VER)
    chk(not errs, 'sense errors de pàgina ' + str(errs[:3]))
    b.close()
print(res); sys.exit(1 if res["fail"] else 0)
