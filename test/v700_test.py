# SPDX-License-Identifier: AGPL-3.0-only
# v0.70.0 · agafadors dels vèrtexs i arestes dels espais
from playwright.sync_api import sync_playwright
import sys
VER = sys.argv[1] if len(sys.argv) > 1 else '0.70.0'
res = {"ok": 0, "fail": 0}
def chk(c, m):
    res["ok" if c else "fail"] += 1; print(("OK  " if c else "FAIL") + " " + m)
URL = "file:///home/claude/g3d/out/guaitaBIMup-espai_v%s.html" % VER
SETUP = """(()=>{const bm=S.model.bm;bm.site.pts=[[0,0],[12,0],[12,10],[0,10]];Object.assign(bm.urb,{amr:7,plantes:2,recF:0,recP:0,recL:0});Object.assign(bm.str,{span:6,h0:3,h:3});bmGenerateStructure();
 const L=S.model.levels[0].id;setLevel(L);bm.cells.push(BM.newCell(bm,{name:'A',lv:L,pts:[[0,0],[6,0],[6,5],[0,5]]}),BM.newCell(bm,{name:'B',lv:L,pts:[[6,0],[12,0],[12,5],[6,5]]}),BM.newCell(bm,{name:'C',lv:L,pts:[[0,5],[12,5],[12,10],[0,10]]}));refreshAll();})()"""
A = "S.model.bm.cells.find(c=>c.name==='%s')"
with sync_playwright() as p:
    b = p.chromium.launch(executable_path="/usr/bin/google-chrome", args=["--no-sandbox", "--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader"])
    pg = b.new_page(viewport={"width": 1600, "height": 950}); errs = []; pg.on("pageerror", lambda e: errs.append(str(e))); ev = pg.evaluate; W = lambda t=250: pg.wait_for_timeout(t)
    pg.goto(URL + "?nou"); W(1000); ev(SETUP); W()
    ev("(()=>{clearSel();S.bmSel=new Set([%s.id]);refreshSel();})()" % (A % 'A')); W()
    chk(ev("document.querySelectorAll('#grips .grip').length") == 8, 'espai seleccionat: 4 vèrtexs + 4 arestes')
    # moure el vèrtex (6,5) a (7,5): B i C el segueixen
    ev("""(()=>{const c=%s,i=c.pts.findIndex(p=>p[0]===6&&p[1]===5);const D=bmGripDefs(c).find(d=>d.key==='cv'+i);pushUndo();D.set([7,5]);D.end();})()""" % (A % 'A'))
    ar = ev("S.model.bm.cells.map(c=>[c.name,Math.round(BM.cellArea(c)*100)/100])")
    chk(ar == [['A', 32.5], ['B', 27.5], ['C', 60.0]] or sorted(ar) == sorted([['A', 32.5], ['B', 27.5], ['C', 60.0]]), 'vèrtex compartit: A 32,5 · B 27,5 · C intacte %s' % ar)
    chk(ev("BM.evaluate(S.model.bm,S.model.levels,[]).filter(x=>x.code==='solap').length") == 0, 'sense solapaments després de moure el vèrtex')
    ev("undo();0")
    chk(ev("Math.round(BM.cellArea(%s))" % (A % 'A')) == 30, 'desfer')
    # moure l'aresta x=6 d'A a x=4 (paral·lela): B creix
    ev("""(()=>{const c=%s,i=c.pts.findIndex((p,k)=>{const q=c.pts[(k+1)%%c.pts.length];return p[0]===6&&q[0]===6});const D=bmGripDefs(c).find(d=>d.key==='ce'+i);pushUndo();D.set([4,2.5]);D.end();})()""" % (A % 'A'))
    chk(ev("Math.round(BM.cellArea(%s))" % (A % 'A')) == 20 and ev("Math.round(BM.cellArea(%s))" % (A % 'B')) == 40, 'aresta compartida desplaçada: A 20 · B 40')
    # moure una aresta exterior cap a fora de C sobre A: encaix (C no compartia aquests vèrtexs)
    ev("undo();0")
    ev("""(()=>{const c=%s,i=c.pts.findIndex((p,k)=>{const q=c.pts[(k+1)%%c.pts.length];return p[1]===10&&q[1]===10});const D=bmGripDefs(c).find(d=>d.key==='ce'+i);pushUndo();D.set([6,12]);D.end();})()""" % (A % 'C'))
    chk(ev("Math.round(BM.cellArea(%s))" % (A % 'C')) == 84, 'aresta exterior: C passa a 12×7 = 84')
    ev("undo();0")
    # encaix: arrossegar un vèrtex d'A dins de C → C es retalla
    ev("""(()=>{const c=%s,i=c.pts.findIndex(p=>p[0]===0&&p[1]===5);const D=bmGripDefs(c).find(d=>d.key==='cv'+i);pushUndo();D.set([0,7]);D.end();})()""" % (A % 'A'))
    sol = ev("BM.evaluate(S.model.bm,S.model.levels,[]).filter(x=>x.code==='solap').length"); tot = ev("S.model.bm.cells.reduce((s,c)=>s+BM.cellArea(c),0)")
    chk(sol == 0 and tot <= 120 + 1e-6, 'vèrtex compartit amb C (unió en T): l’encaix evita solapaments (total %.2f m²)' % tot)
    ev("undo();0")
    # esborrar vèrtex (Alt+clic): mínim 3
    ev("""(()=>{const c=%s;const D=bmGripDefs(c).find(d=>d.key==='cv0');D.del();})()""" % (A % 'A'))
    chk(ev("%s.pts.length" % (A % 'A')) == 3, 'esborrar un vèrtex')
    ev("undo();0")
    ev("""(()=>{const c=%s;const D=bmGripDefs(c).find(d=>d.key==='ce0');D.split();})()""" % (A % 'A'))
    chk(ev("%s.pts.length" % (A % 'A')) == 5, 'doble clic a l’aresta: vèrtex nou')
    # enganxament als eixos
    chk(ev("typeof gripSnap==='function'"), 'gripSnap ampliat')
    chk(ev("VERSION") == VER, 'versió ' + VER)
    chk(not errs, 'sense errors de pàgina ' + str(errs[:3]))
    b.close()
print(res); sys.exit(1 if res["fail"] else 0)
