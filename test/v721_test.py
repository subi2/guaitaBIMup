# SPDX-License-Identifier: AGPL-3.0-only
# v0.72.1 · correccions de la segona revisió
from playwright.sync_api import sync_playwright
import sys, re
VER = sys.argv[1] if len(sys.argv) > 1 else '0.72.1'
res = {"ok": 0, "fail": 0}
def chk(c, m):
    res["ok" if c else "fail"] += 1; print(("OK  " if c else "FAIL") + " " + m)
URL = "file:///home/claude/g3d/out/guaitaBIMup-espai_v%s.html" % VER
SETUP = """(()=>{const bm=S.model.bm;bm.site.pts=[[0,0],[12,0],[12,10],[0,10]];Object.assign(bm.urb,{amr:7,plantes:2,recF:0,recP:0,recL:0});Object.assign(bm.str,{span:6,h0:3,h:3});bmGenerateStructure();
 const L=S.model.levels[0].id;setLevel(L);bm.cells.push(BM.newCell(bm,{name:'A',lv:L,pts:[[0,0],[6,0],[6,5],[0,5]]}),BM.newCell(bm,{name:'B',lv:L,pts:[[6,0],[12,0],[12,5],[6,5]]}),BM.newCell(bm,{name:'C',lv:L,pts:[[0,5],[12,5],[12,10],[0,10]]}));bm.gen.walls=true;bm.gen.slabs=true;refreshAll();})()"""
SOUTH = "bmGenGroups().find(g=>g.name==='Façana'&&Math.abs(g.par.a[1])<1e-6&&Math.abs(g.par.b[1])<1e-6&&Math.max(g.par.a[0],g.par.b[0])<6.01)"
with sync_playwright() as p:
    b = p.chromium.launch(executable_path="/usr/bin/google-chrome", args=["--no-sandbox", "--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader"])
    pg = b.new_page(viewport={"width": 1600, "height": 950}); errs = []; pg.on("pageerror", lambda e: errs.append(str(e))); ev = pg.evaluate; W = lambda t=250: pg.wait_for_timeout(t)
    pg.goto(URL + "?nou"); W(1000); ev(SETUP); W()
    # obertura i posició a la façana sud d'A, i després moure l'aresta sud d'A
    ev("(()=>{const g=%s;g.par.openings=[{s:1,w:1,h:1.2,sill:0.9}];S.model.bm.fo[g.par.bmk]={place:'in'};refreshAll();})()" % SOUTH)
    ev("""(()=>{const c=S.model.bm.cells.find(x=>x.name==='A'),i=c.pts.findIndex((p,k)=>{const q=c.pts[(k+1)%c.pts.length];return p[1]===0&&q[1]===0});const D=bmGripDefs(c).find(d=>d.key==='ce'+i);pushUndo();GRIP.drag={d:D,key:D.key};const n0=bmGenGroups().length;D.set([3,-1]);refreshAll();window._same=bmGenGroups().length===n0;D.set([3,-0.5]);refreshAll();GRIP.drag=null;D.end();})()""")
    chk(ev("_same"), 'durant l’arrossegament no es regenera la construcció')
    g = ev("(()=>{const g=bmGenGroups().find(g=>g.name==='Façana'&&Math.abs(g.par.a[1]+0.5)<1e-6&&Math.abs(g.par.b[1]+0.5)<1e-6);return g?{o:g.par.openings.length,pl:(S.model.bm.fo[g.par.bmk]||{}).place}:null})()")
    chk(g and g['o'] == 1 and g['pl'] == 'in', 'la façana desplaçada conserva l’obertura i la posició «cap a dins» %s' % g)
    chk(ev("Object.keys(S.model.bm.fo).every(k=>BM.topology(S.model.bm,S.model.levels).some(s=>s.key===k))"), 'no queden excepcions de cares inexistents')
    # Supr amb una cota seleccionada no esborra espais
    ev("(()=>{S.bmSel=new Set([S.model.bm.cells[0].id]);S.model.dims.push({id:S.model.nid++,a:[0,0,0],b:[1,0,0],off:[0,-1,0]});S.selAnn.dims.add(S.model.dims[S.model.dims.length-1].id);doDelete();})()")
    chk(ev("S.model.bm.cells.length") == 3, 'Supr amb una cota seleccionada no esborra l’espai')
    ev("S.bmSel=new Set([S.model.bm.cells[0].id]);clearSel();0")
    chk(ev("S.bmSel.size") == 0, 'Esc / deselecciona també buida els espais')
    ev("S.bmSel=new Set([S.model.bm.cells[0].id]);S.show.bmCells=false;doDelete();S.show.bmCells=true;0")
    chk(ev("S.model.bm.cells.length") == 3, 'amb els espais amagats, Supr no els esborra')
    # agafador del mur: enganxar desa posició, Ctrl lliure
    gid = ev("bmGenGroups().find(g=>g.name==='Envà').id")
    ev("""(id=>{const g=S.model.root.groups.get(id),D=bmWallGrip(g)[0],p=g.par,d=[p.b[0]-p.a[0],p.b[1]-p.a[1]],L=Math.hypot(...d),n=[-d[1]/L,d[0]/L],m=[(p.a[0]+p.b[0])/2,(p.a[1]+p.b[1])/2];pushUndo();GRIP.drag={d:D,key:'wo',ctrl:false};D.set([m[0]+n[0]*0.048,m[1]+n[1]*0.048]);window._fo=JSON.stringify(S.model.bm.fo[p.bmk]);GRIP.drag={d:D,key:'wo',ctrl:true};D.set([m[0]+n[0]*0.03,m[1]+n[1]*0.03]);window._fo2=JSON.stringify(S.model.bm.fo[p.bmk]);GRIP.drag=null;refreshAll();})""" if False else "0")
    ev("""(id)=>{const g=S.model.root.groups.get(id),D=bmWallGrip(g)[0],p=g.par,d=[p.b[0]-p.a[0],p.b[1]-p.a[1]],L=Math.hypot(...d),n=[-d[1]/L,d[0]/L],m=[(p.a[0]+p.b[0])/2,(p.a[1]+p.b[1])/2];pushUndo();GRIP.drag={d:D,key:'wo',ctrl:false};D.set([m[0]+n[0]*0.048,m[1]+n[1]*0.048]);window._fo=JSON.stringify(S.model.bm.fo[p.bmk]);GRIP.drag={d:D,key:'wo',ctrl:true};D.set([m[0]+n[0]*0.03,m[1]+n[1]*0.03]);window._fo2=JSON.stringify(S.model.bm.fo[p.bmk]);GRIP.drag=null;refreshAll();}""", gid)
    chk('"place":"l"' in ev("_fo"), 'enganxat a la cara: es desa com a posició («l») %s' % ev("_fo"))
    chk('"off":0.03' in ev("_fo2"), 'amb Ctrl: desfasament lliure (3 cm)')
    # diàleg amb diversos envans: només centrat
    ev("(()=>{clearSel();bmGenGroups().filter(g=>g.name==='Envà').forEach(g=>S.sel.groups.add(g.id));bmFacePlaceDlg();})()"); W()
    chk(ev("document.querySelectorAll('input[name=bmPl]').length") == 1 and ev("document.querySelector('input[name=bmPl]').value") == 'c', 'diversos envans: només «centrat»')
    ev("$('dlg').classList.remove('show');0")
    # GUID estable dels límits amb forjats
    def guids():
        t = ev("(()=>{const sc=collectScene().filter(e=>e.kind==='bim');return buildIFC(sc,{version:'IFC4'}).text})()")
        return sorted(re.findall(r"IFCRELSPACEBOUNDARY\('([^']+)'", t))
    g1 = guids(); ev("pushUndo();S.model.levels[1].elev=3.3;refreshAll();S.model.levels[1].elev=3;refreshAll();0"); g2 = guids()
    chk(g1 == g2 and len(g1) > 0, 'els GlobalId dels límits són estables després de regenerar (%d)' % len(g1))
    # CSV sense fórmules
    ev("S.model.bm.cells[0].name='=HYPERLINK(1)';refreshAll();0")
    chk("'=HYPERLINK" in ev("bmCSV(bmAreaList('cell'))"), 'CSV: un nom que comença per «=» no s’interpreta com a fórmula')
    chk(ev("VERSION") == VER, 'versió ' + VER)
    chk(not errs, 'sense errors de pàgina ' + str(errs[:3]))
    b.close()
print(res); sys.exit(1 if res["fail"] else 0)
