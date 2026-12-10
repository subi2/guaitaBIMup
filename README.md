<!-- SPDX-License-Identifier: AGPL-3.0-only · Copyright (c) 2026 subi2 i col·laboradors de guaitaBIMup -->

# guaitaBIMup Espai

> Evolució de **guaitaBIMup** des de la v0.67: el nom visible canvia; el repositori, el format `.gbup.json` i les dades desades al navegador són els mateixos. / Evolution of **guaitaBIMup** since v0.67: only the visible name changes.

> **⚠️ Versió Alpha.** En desenvolupament: pot tenir errors i canviar sense avís. Fes còpies de seguretat dels models. / **⚠️ Alpha version.** Under development: may contain bugs and change without notice. Back up your models.

[Català](#català) · [English](#english)

---

## Català

Modelador 3D tipus SketchUp amb eines BIM. Un sol fitxer HTML, sense núvol ni CDN.

### Instal·la-la com a aplicació (PWA)

Obre `pagescat/index.html` des d'una adreça HTTPS (per exemple GitHub Pages) amb Chrome o Edge i tria «Instal·la». Obert directament des de `file://` funciona com una pàgina normal, però no com a PWA.

### Funcions

**Projecte (B-model), la base del model:** l'edifici és una subdivisió de l'espai en espais funcionals i constructius. Tres entrades combinables sobre el mateix model: estructurador (parcel·la des d'una cara o del GML del Cadastre, paràmetres urbanístics, nivells i eixos), envolvent per nivell (reculades, AMR, àtic, afegeix/resta) i espais (encaix, divisió, unió, dobles alçades, adaptació a coberta). Programa de necessitats en CSV amb graf de relacions i esbós automàtic; murs, forjats i pilars derivats (amb la posició del mur respecte al límit triable per cara i fins a cobertes inclinades); espais seleccionables i editables amb agafadors al 3D; quadre de superfícies; avaluació contínua; `IfcSpace` i `IfcRelSpaceBoundary` a l'IFC.

Navegació configurable, dibuix amb snaps (final, punt mig, creuaments), eixos de pilars, murs, forjats, pilars, obertures amb forat real, escales rectes, en L i en U, components amb eixos, seccions BIM i estils de visualització. Exportació IFC i DXF.

### Fitxers

| Fitxer | Per a què |
|---|---|
| `pagescat/index.html` | L'aplicació (català) |
| `pagescat/HLP_guaitaBIMup-ajuda.html` | Ajuda d'ús (català) |
| `pagescat/manifest.webmanifest`, `sw.js`, `icon-*.png` | Fitxers PWA; estan a la mateixa carpeta que l'aplicació |
| `LICENSE` | AGPL-3.0-only |
| `src/`, `build.js`, `dist/` | Codi font i generació de l'HTML |
| `src/bm-core.js` | Nucli del B-model (sense DOM; `node test/bm_core_test.js`) |
| `docs/superpowers/` | Disseny i pla de la refundació sobre el B-model |

### Ús

Obre `pagescat/index.html` al navegador. Per generar-lo des del codi: `node build.js` (sortida a `out/`).

### Limitacions conegudes

- La interfície és només en català.
- Els snaps de centre, quadrant i tangent d'arcs depenen de les metadades dels arcs (pendent).

### Contribuir i llicència

Copyright (c) 2026 subi2 i col·laboradors de guaitaBIMup. Llicència AGPL-3.0-only, text complet a `LICENSE`. Els components de tercers i les seves llicències són a `dist/third-party-skp.txt` i `dist/third-party-clipper2.txt` (Clipper2, Boost Software License 1.0, © Angus Johnson 2010-2023). El model d'espais segueix la proposta del B-model de Kristian Agger (Escola d'Arquitectura d'Aarhus, CIB W78 1998 i 2002); el codi és original.

---

## English

Single-file 3D modeller with BIM tools, in the style of SketchUp. No cloud and no CDN. Since v0.61 the model is built on a space model (B-model): structure grid, envelope and spaces, a needs programme (CSV), derived walls/slabs/columns, continuous checks and `IfcSpace` export.

### Install as an app (PWA)

Open `pagescat/index.html` from an HTTPS address (for example GitHub Pages) in Chrome or Edge and choose «Install». Opened directly from `file://` it works as a normal page, but not as a PWA.

### Files

| File | Purpose |
|---|---|
| `pagescat/index.html` | The application (Catalan) |
| `pagescat/HLP_guaitaBIMup-ajuda.html` | User guide (Catalan) |
| `pagescat/manifest.webmanifest`, `sw.js`, `icon-*.png` | PWA files, kept next to the application |
| `LICENSE` | AGPL-3.0-only |

### Licence

Copyright (c) 2026 subi2 and contributors to guaitaBIMup. Licensed under AGPL-3.0-only; full text in `LICENSE`.

> English version of the interface and guide: pending (`pageseng/`).
