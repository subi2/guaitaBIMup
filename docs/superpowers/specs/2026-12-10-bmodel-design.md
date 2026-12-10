# guaitaBIMup · refundació sobre el B-model — disseny

Data: 2026-12-10 · Versions: v0.61.0 → v0.66.0 · Llicència: AGPL-3.0-only

## Intenció

guaitaBIMup deixa de ser un modelador d'objectes amb eines BIM afegides i passa a tenir com a **base** un model d'edifici per subdivisió de l'espai (B-model, K. Agger, Escola d'Arquitectura d'Aarhus, CIB W78 1998/2002). El projecte es pot abordar des de tres entrades combinables que editen **el mateix model**:

1. **Estructurador** — parcel·la, paràmetres urbanístics, nivells (plans horitzontals) i eixos (plans verticals): la retícula que regula.
2. **Envolvent** — volum edificable per nivell (àrea edificable per reculades, AMR, àtics), amb operacions d'afegir i restar.
3. **Espais** — cel·les funcionals (habitacions del programa) que omplen l'envolvent: encaix, divisió, unió, dobles alçades, adaptació a coberta.

La **construcció** (murs, forjats, pilars) es **deriva** de les cares entre cel·les i dels eixos. L'**avaluació** contínua (programa vs model, urbanisme, coherència) fa visibles els conflictes, que mai es resolen en silenci.

## Objectius

- Model únic `model.bm` desat al `.gbup.json` (format `v: 2`).
- Geometria del B-model en 2D per nivell amb **Clipper2** (coordenades enteres, robust): sense booleanes 3D fràgils.
- Elements derivats = grups paramètrics existents (`par.type` wall/slab/column) marcats `par.bm`: tota la cadena actual (IFC, línies, seccions, plànols, Taller) els aprofita sense canvis.
- Exportació de cel·les com a `IfcSpace`.

## No objectius (d'aquesta tanda)

- Compatibilitat amb models antics (decisió de Jordi: refundació sense versions híbrides). Els fitxers `v: 1` s'obren igualment perquè `bm` és opcional, però no hi ha migració.
- Booleanes 3D amb OCCT/wasm.
- Descàrrega en línia del Cadastre (l'app no fa crides de xarxa): s'importa el GML INSPIRE de parcel·la descarregat per l'usuari.
- Lectura automàtica de les NN.UU.: els paràmetres s'introdueixen o s'importen en JSON (p. ex. sortida de guaitaAnalisiSolarCadastral o Query).
- Enllaç amb partides BC3 (pas següent, quan el nucli sigui estable).

## Anti-objectius

- Que el B-model quedi com un panell afegit al costat de les eines velles.
- Que un canvi en una entrada trenqui en silenci una altra (p. ex. un espai fora de l'envolvent sense avís).
- Dependències de xarxa o CDN.

## Restriccions

- Un sol HTML autocontingut, JS vanilla, `node build.js`, `node --check`, tests (jsdom per al nucli, Playwright per a la UI, com fins ara).
- Tema Caixetí, menús en cascada amb totes les funcions accessibles.
- Clipper2 (port JS `clipper2-js` 1.2.4, © Angus Johnson 2010-2023, port IRobot1) — **Boost Software License 1.0**, compatible amb AGPL-3.0; el text de llicència va a `dist/third-party-clipper2.txt` i a la capçalera.

## Enfocaments considerats

- **A · Refundar guaitaBIMup sobre el B-model (triat per Jordi).** Conserva visor, Taller, exportadors i estils; el model central passa a ser el complex de cel·les.
- B · App nova amb peces copiades: duplicació de manteniment.
- C · Nucli compartit com a llibreria: s'adopta parcialment — el nucli és `src/bm-core.js`, pur, sense DOM, provable amb Node, i reutilitzable pel futur modelador IFCx.

## Model de dades (`model.bm`)

```
bm = {
  v: 1,
  site:  { pts: [[x,y]…] | null, src: 'cad'|'gml'|'manual', ref: '', front: 0 },   // front = índex de l'aresta de façana
  urb:   { amr, plantes, ocup, edif, recF, recP, recL, atic },                       // m, núm., fracció, m²st/m²s, m
  str:   { span, h0, h, rot },                                                       // llum màxima, alçada PB, alçada tipus, orientació (rad)
  env:   { [levelId]: [[x,y]…][] },                                                  // envolvent per nivell (multipolígon)
  cells: [{ id, name, fn, lv, lvTop, pts, prog, h }],                                 // lvTop = nivell superior (dobles alçades); null = nivell immediat
  prog:  { rows: [{ id, name, fn, area, vol, lv, qty, adj, near, far }] },
  ft:    { ext: { t, just }, int: { t }, slab: { t }, base: { t } },                  // tipus de cara per defecte
  fo:    { [faceKey]: { t?, off? } },                                                // excepcions per cara
  gen:   { walls, slabs, cols }
}
```

Els nivells i eixos són els de sempre (`model.levels`, `model.grids`); l'estructurador els genera i els marca `bm: true`.

## Mecanismes

- **Àrea edificable**: parcel·la − franges de reculada (cada aresta s'eixampla com a camí obert amb Clipper `InflatePaths`, front/fons/laterals amb distàncies pròpies). Funciona amb parcel·les no convexes.
- **Envolvent per nivell**: per defecte l'àrea edificable fins a l'AMR; l'àtic, reculat; operacions afegeix/resta d'una cara seleccionada.
- **Cel·les**: polígons 2D en un nivell de base i un de cap; l'encaix resta la cel·la nova de les existents; la divisió per línia parteix el polígon; la unió fa la reunió; la doble alçada allarga `lvTop` i resta la cel·la dels nivells que travessa.
- **Topologia derivada (no es desa)**: segments compartits entre cel·les del mateix nivell (cara interior), segments contra l'exterior (façana), solapaments verticals (forjat). Clau estable `faceKey`.
- **Construcció derivada**: murs centrats a les cares interiors; murs de façana amb la cara interior sobre el límit de la cel·la (creixen cap a fora); forjat a cada nivell = reunió de cel·les que hi neixen menys els forats de doble alçada; llosa a la base; pilars opcionals a les interseccions d'eixos dins l'envolvent. Les portes i finestres allotjades es conserven per clau de cara.
- **Programa**: CSV (`;` o `,`), capçaleres flexibles CA/ES/EN; graf de relacions (adjacent, a prop, lluny); diagrama de bombolles; esbós automàtic per treemap ajustat als eixos.
- **Avaluació**: superfície i volum per cel·la, desviació respecte al programa, sostre i ocupació vs paràmetres, AMR, espais fora de l'envolvent, solapaments, eixos no respectats; llista de conflictes amb selecció directa.

## Decisions preses per Claude (revisables)

- Murs interiors centrats; de façana creixent cap a fora; superfície útil aproximada = àrea de la cel·la − ½ gruix interior × perímetre compartit.
- Les eines d'espai reutilitzen el dibuix existent (rectangle, polígon, línia amb snaps): «Converteix la cara en espai», «Divideix amb la línia».
- Versions: 0.61.0 … 0.66.0 (segona xifra per funcionalitat nova, segons la convenció).

## Què queda al constructor

Noms i ubicació exacta d'ítems de menú, colors per funció, valors per defecte numèrics, i detalls de la UI dins dels patrons existents.
