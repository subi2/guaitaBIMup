# SPDX-License-Identifier: AGPL-3.0-only
# v0.61.0 · nucli B-model + estructurador
from playwright.sync_api import sync_playwright
import sys
VER = sys.argv[1] if len(sys.argv) > 1 else '0.61.0'
res = {"ok": 0, "fail": 0}
def chk(c, m):
    res["ok" if c else "fail"] += 1; print(("OK  " if c else "FAIL") + " " + m)
FN = "guaitaBIMup-espai_v" if tuple(map(int, VER.split("."))) >= (0, 67, 0) else "guaitaBIMup_v"
URL = "file:///home/claude/g3d/out/%s%s.html" % (FN, VER)
with sync_playwright() as p:
    b = p.chromium.launch(executable_path="/usr/bin/google-chrome", args=["--no-sandbox", "--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader"])
    pg = b.new_page(viewport={"width": 1600, "height": 950}); errs = []; pg.on("pageerror", lambda e: errs.append(str(e))); ev = pg.evaluate; W = lambda t=250: pg.wait_for_timeout(t)
    pg.goto(URL + "?nou"); W(1000)
    chk(ev("typeof BM==='object' && typeof Clipper2==='object'"), 'nucli BM i Clipper2 carregats')
    chk(ev("!!S.model.bm && S.model.bm.v===1"), 'el model nou porta el B-model')
    chk(ev("[...document.querySelectorAll('#menubar .menu>button')].map(b=>b.textContent).includes('Projecte')"), 'menú Projecte')
    chk(ev("[...document.querySelectorAll('.tab2')].some(t=>t.dataset.tab==='prj')"), 'pestanya Projecte a la safata')
    # parcel·la des d'una cara seleccionada
    ev("""(()=>{const r=K.addPolyline(S.model,S.model.root,[[0,0,0],[20,0,0],[20,30,0],[0,30,0]],true);clearSel();S.sel.faces.add(r.faces[0].id);bmSiteFromSel();})()""")
    chk(abs(ev("Math.abs(BM.area(S.model.bm.site.pts))") - 600) < 1e-6, 'parcel·la des de la cara: 600 m²')
    chk(ev("(()=>{const r=S.model.bm.site.pts,i=S.model.bm.site.front;return (r[i][1]+r[(i+1)%r.length][1])/2})()") == 0, 'front per defecte: l’aresta de baix')
    ev("Object.assign(S.model.bm.urb,{amr:13.5,plantes:4,recF:3,recP:3,recL:2});Object.assign(S.model.bm.str,{span:6,h0:4,h:3});bmGenerateStructure();0"); W()
    lv = ev("S.model.levels.map(l=>[l.name,l.elev,!!l.bm])")
    chk(lv == [['PB', 0, True], ['P1', 4, True], ['P2', 7, True], ['P3', 10, True], ['Coberta', 13, True]], 'nivells generats (reutilitza el Nivell 0): %s' % lv)
    chk(ev("S.model.grids.filter(g=>g.bm).length") == 5 + 4, 'eixos generats sobre l’àrea edificable 16×24 (3+1 i 4+1)')
    chk(ev("gBM.children.length") >= 2, 'es dibuixen parcel·la i àrea edificable')
    # regenerar amb menys plantes no deixa nivells sobrers
    ev("S.model.bm.urb.plantes=2;bmGenerateStructure();0")
    chk(ev("S.model.levels.length") == 3 and ev("S.model.grids.filter(g=>g.bm).length") == 9, 'regenerar: 2 plantes + coberta, eixos substituïts')
    ev("undo();0")
    chk(ev("S.model.levels.length") == 5, 'desfer torna als 5 nivells')
    # desa i obre
    js = ev("JSON.stringify(K.toJSON(S.model))")
    chk('"v":2' in js and '"bm":' in js, 'el fitxer desat és v2 i porta el bm')
    ev("(s)=>{S.model=K.fromJSON(JSON.parse(s));refreshAll();}", js)
    chk(abs(ev("Math.abs(BM.area(S.model.bm.site.pts))") - 600) < 1e-6 and ev("S.model.bm.urb.amr") == 13.5, 'reobrir conserva parcel·la i paràmetres')
    # diàleg
    ev("bmStructDlg();0"); W()
    chk(ev("$('dlgBox').querySelectorAll('input[data-g]').length") == 11, 'diàleg de l’estructurador amb 11 camps')
    ev("$('dlgBox').querySelector('input[data-k=recL]').value='4';$('bmApply').click();0"); W()
    chk(ev("S.model.bm.urb.recL") == 4, 'el diàleg aplica els valors')
    ev("$('dlg').classList.remove('show');0")
    # GML
    gml = '<gml:posList srsDimension="2">431000 4580000 431030 4580000 431030 4580020 431000 4580020 431000 4580000</gml:posList>'
    g = ev("t=>{const g=BM.parseGML(t);return [Math.abs(BM.area(g.ring)),g.origin]}", gml)
    chk(abs(g[0] - 600) < 1e-6 and g[1] == [431000, 4580000], 'GML: àrea i origen')
    ev("renderTray();0"); W()
    chk('Estructurador' in ev("document.body.innerText"), 'el panell Projecte mostra l’estructurador')
    chk(ev("VERSION") == VER, 'versió ' + VER)
    chk(not errs, 'sense errors de pàgina ' + str(errs[:3]))
    b.close()
print(res); sys.exit(1 if res["fail"] else 0)
