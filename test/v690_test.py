# SPDX-License-Identifier: AGPL-3.0-only
# v0.69.0 · IfcRelSpaceBoundary (validat amb IfcOpenShell)
from playwright.sync_api import sync_playwright
import sys, ifcopenshell, ifcopenshell.validate, tempfile, os
VER = sys.argv[1] if len(sys.argv) > 1 else '0.69.0'
res = {"ok": 0, "fail": 0}
def chk(c, m):
    res["ok" if c else "fail"] += 1; print(("OK  " if c else "FAIL") + " " + m)
URL = "file:///home/claude/g3d/out/guaitaBIMup-espai_v%s.html" % VER
SETUP = """(()=>{const bm=S.model.bm;bm.site.pts=[[0,0],[12,0],[12,10],[0,10]];Object.assign(bm.urb,{amr:7,plantes:2,recF:0,recP:0,recL:0});Object.assign(bm.str,{span:6,h0:3,h:3});bmGenerateStructure();
 const L=S.model.levels[0].id;bm.cells.push(BM.newCell(bm,{name:'A',lv:L,pts:[[0,0],[6,0],[6,5],[0,5]]}),BM.newCell(bm,{name:'B',lv:L,pts:[[6,0],[12,0],[12,5],[6,5]]}));bm.gen.walls=true;bm.gen.slabs=true;refreshAll();})()"""
with sync_playwright() as p:
    b = p.chromium.launch(executable_path="/usr/bin/google-chrome", args=["--no-sandbox", "--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader"])
    pg = b.new_page(viewport={"width": 1600, "height": 950}); errs = []; pg.on("pageerror", lambda e: errs.append(str(e))); ev = pg.evaluate; W = lambda t=250: pg.wait_for_timeout(t)
    pg.goto(URL + "?nou"); W(1000); ev(SETUP); W()
    for ver in ['IFC4', 'IFC2X3']:
        r = ev("v=>{const sc=collectScene().filter(e=>e.kind==='bim');const o=buildIFC(sc,{version:v});return {t:o.text,n:o.notes}}", ver)
        txt = r['t']
        chk(txt.count('IFCRELSPACEBOUNDARY(') == 12, '%s: 12 límits (8 de murs + 4 de forjats) (%d)' % (ver, txt.count('IFCRELSPACEBOUNDARY(')))
        chk(txt.count('.EXTERNAL.') == 6 and txt.count('.INTERNAL.') == 6, '%s: 6 exteriors i 6 interiors' % ver)
        chk(any('IfcRelSpaceBoundary' in n for n in r['n']), '%s: nota a l’exportació' % ver)
        f = tempfile.NamedTemporaryFile(suffix='.ifc', delete=False); f.write(txt.encode()); f.close()
        m = ifcopenshell.open(f.name)
        sb = m.by_type('IfcRelSpaceBoundary')
        chk(len(sb) == 12 and all(x.RelatingSpace.is_a('IfcSpace') for x in sb), '%s: IfcOpenShell llegeix els límits amb el seu IfcSpace' % ver)
        chk(all(x.RelatedBuildingElement.is_a() in ('IfcWall', 'IfcWallStandardCase', 'IfcSlab') for x in sb), '%s: lligats a murs i forjats' % ver)
        log = ifcopenshell.validate.json_logger(); ifcopenshell.validate.validate(m, log)
        bad = [e for e in log.statements if 'SpaceBoundary' in str(e) or 'CurveBoundedPlane' in str(e) or 'ConnectionSurface' in str(e)]
        chk(not bad, '%s: validació d’esquema sense errors als límits %s' % (ver, str(bad[:2])))
        # geometria: àrea de les cares verticals de l'espai A = 6×3×2 + 5×3×... comprova l'alçada 3
        os.unlink(f.name)
    chk(ev("VERSION") == VER, 'versió ' + VER)
    chk(not errs, 'sense errors de pàgina ' + str(errs[:3]))
    b.close()
print(res); sys.exit(1 if res["fail"] else 0)
