# Phase 8b: product access, templates, measurements, radials, and a snapping audit

Companion to `NAV-REDESIGN-SPEC.md` (Phase 8a) — same format: what was
asked, what was actually built, and what was deliberately left for
later. Two items (5 and 6) were explicitly asked to be *researched*
before building; both were researched first in an earlier pass on this
branch, then built as a follow-up once the research gave a concrete,
scoped design to build to rather than a guess.

## What was asked for (verbatim intent, lightly organized)

1. Grant users access to specific **product lines**; in the product
   library, tag and section off products, isolate them from different
   users — **including the AI**.
2. Revisit saving: an admin should be able to save **standard plant
   layouts and deploy them to all sales managers**.
3. **Two images per product**: one for the left-hand catalog panel, one
   for when it's actually dropped onto the canvas. Also: confirm
   creating new products still works.
4. Draw **measurements** on the canvas.
5. Show **radial conveyors** — a right-click "Add Radial" action —
   "search how radial is displayed in other systems" first.
6. **Audit the current drag-and-drop/snapping** against how draw.io and
   similar tools do it, and improve it.

All six items are built and tested on this branch.

## 1. Product lines & per-user catalog access — built

**Data model** (`server/product-lines.js`, full detail in
`DATA-MODEL.md`): `product_lines` (just a name), plus two many-to-many
join tables — `equipment_product_lines` (tags) and
`user_product_line_access` (grants). Not a column on either side,
because both relationships are genuinely many-to-many (one product can
serve several lines; one user can be granted several).

**Scoping rules** (`visibleEquipmentIdsFor()`), chosen to make this
*opt-in* rather than a lockout that breaks the existing single-admin
setup the moment it ships:
- Admins are never restricted — they manage the catalog, they need to
  see all of it.
- An equipment item with **no** tags is ungrouped and visible to
  everyone. The 77 seeded items stay exactly as visible as they were
  before this feature existed, until someone deliberately tags one.
- A user with **zero** grants of their own is unrestricted. The moment
  they have at least one grant, they're scoped to exactly their granted
  lines plus whatever's ungrouped.

This filter is applied to `GET /api/equipment` (the catalog panel),
`GET /api/equipment/search` and `/api/ai/plan` (so the AI planner can
never draft equipment outside what the requesting user could see
anyway — "including AI" from the request). **It is a discovery filter,
not a hard security wall**: `GET /api/equipment/:id` (fetching one item
by id directly) is deliberately left unfiltered, so a saved layout that
already references an item never breaks just because someone's grants
changed afterward. If a harder guarantee is ever wanted, that's a
separate, explicit decision to make — don't assume it's already there.

**UI**: product lines are managed from Settings → Product Lines
(create/delete). Equipment gets tagged from a checkbox list in the
Equipment Library's existing add/edit form. User grants are managed
from a "Manage" button per row on the Users page (a small modal —
leave everything unchecked for unrestricted, matching the rule above).

**Tested**: `server/tests/product-lines.spec.js` — tagging, granting,
the exact scoping behavior (unrestricted-by-default, admin-exempt,
ungrouped-stays-visible), the AI exclusion specifically, and that the
management routes are admin-only.

## 2. Two images per product, and confirming creation still works — built

`equipment` gained a `canvasImagePath` column alongside the existing
`imagePath` (migrated in with `ensureColumn()` — see `DATA-MODEL.md` for
why that pattern exists; there's no `ALTER TABLE ... IF NOT EXISTS` in
SQLite). `imagePath` keeps meaning "shown in the catalog panel";
`canvasImagePath` is new and means "shown once placed" — `app.js`'s
single `thumbHtml()` was split into `thumbHtml()` (palette/drag-ghost,
unchanged) and `canvasThumbHtml()` (node-on-canvas + Inspector, prefers
the new image, falls back to the palette image, then the icon — so an
item with only one image uploaded still renders exactly as before this
split existed). The Equipment Library's form now uploads both via one
multipart request (`image` and `canvasImage` fields).

Creating a new product was already fully working (Phase 2a) and still
is — nothing about this touched that path except adding the two new
optional fields to the same form.

**Tested**: `product-lines.spec.js`'s last case (shares the file since
it's one more thing the equipment create/update route does).

## 3. Plant templates / "deploy to all sales managers" — built

**The one real design decision here**: push vs. pull. Built as a
**pull**: a template is a normal `plant_projects` row with a new
`isTemplate` flag (not a separate table — everything else about it,
autosave included, already works unchanged), visible to every
manager/admin via `GET /api/plants/templates`, and each one duplicates
their *own independent copy* into their My Plants with
`POST /api/plants/:id/duplicate-template` when they want it. There is
no live link back — the admin editing or deleting the template later
never reaches into someone's already-duplicated copy. If "deploy" was
meant as a push (force it into everyone's list, or keep copies synced),
that's a different, bigger feature — say so and this gets revisited.

`PATCH /api/plants/:id/template` is admin-only and, on purpose, *not*
ownership-checked — an admin can template-ify any active plant, not
only their own, since a template is an org-wide concept. Access to the
list/duplicate routes is admin **and manager** (matching "sales
managers" from the request; staff get a 403).

**UI**: My Plants gained a "Standard layouts" section up top (visible
to managers/admins only) with a "Use this template" action per card,
and, on an admin's own plant cards, a "Make template" / "Unmake
template" toggle.

**Tested**: `server/tests/plant-templates.spec.js` — marking/unmarking,
a manager duplicating into their own independent copy, a staff 403, and
that `setTemplate`/`duplicateTemplate` are properly gated.

## 4. Measurement tool — built

A new Tools-panel item ("Measure") that drops a line of a new `kind:
"measurement"` (the existing freeform-line shape gained a `kind` field,
default `"line"`, and a `label` field, default `null`). Rendered with
perpendicular tick marks at both ends (the "I-beam" look architectural
dimension lines use) and the label centered above the line. **The
label is text the user types in, never a computed distance** — this
canvas has no real-world scale (see README's "Constraints: no
engineering/throughput calculations"), so a measurement tool here can
only ever be an annotation, not a ruler. Right-click a measurement line
→ "Add/Edit Measurement Label" to set it, reusing the same modal
already used for connector labels.

**Tested**: `server/tests/canvas-measurement.spec.js` — the default
label and tick-mark rendering, label editing as its own undo step, and
that `kind`/`label` round-trip through save/load intact.

## 5. Radial conveyors — researched, then built

**What was asked**: a right-click "Add Radial" action, after checking
how radial display is handled elsewhere.

**What the research found**: there is no published, standard P&ID or
flowsheet symbol specifically for a radial stacking conveyor. Symbol
libraries (Edraw, Lucid) list only a generic conveyor glyph; a radial
stacker in real engineering drawings is conventionally shown as that
generic conveyor shape plus a label, or — in site/layout drawings
specifically, as opposed to P&ID — as the conveyor at a given angle
with a **dashed arc showing its swept range**, since a radial stacker's
whole point is that it pivots on a fixed point and produces a
fan-shaped stockpile footprint as a result. That second convention is
the one that actually carries useful information in a *sales* layout
(which is this tool's whole purpose) — a flat generic-conveyor symbol
wouldn't communicate anything about why a radial stacker was chosen
over a fixed one. That's the convention built here.

**What was built**: right-click a `category: "conveying"` node →
**Add Radial** (`toggleRadial()` in `app.js`) sets a `radial` field —
`{angleStart, angleEnd, radius}`, degrees from the node's own center,
0° = due east, increasing clockwise. Rendered (`renderRadials()`) as
two faint dashed spokes from the pivot plus a dashed arc between them —
the swept-range convention above — alongside the node's normal icon,
which keeps rendering and dragging exactly as before. While the node is
selected, three handles appear: one at each end of the arc (drag to
change `angleStart`/`angleEnd`, snapped to 5° unless Alt is held, the
same Alt-bypass convention the rest of the canvas already uses) and one
on the arc's bisector (drag to change `radius`). "Remove Radial" clears
the field and the node goes back to a plain conveyor. The pivot is
simplified to the node's center rather than a chosen discharge edge —
flagged here as the one simplification made, in case a later pass wants
the pivot pinned to a specific side instead.

**Tested**: `canvas-radial.spec.js` — the menu item only appears on a
conveying-category node, `toggleRadial()`'s default fields and removal,
the arc/spoke/handle render counts (handles only while selected),
dragging the angle handle through a real mousedown → mousemove → mouseup
sequence (not just calling the math directly), and that `radial`
round-trips through save/load intact.

## 6. Drag-and-drop & snapping audit — researched, then the two findings built

**What the research found about draw.io specifically** (its actual
source wasn't searchable, but its documented, user-facing behavior is):
snap-to-grid, "guidelines" generated from nearby shapes' bounding-box
edges while dragging, snap-to-connection-point, and **Alt disables all
snapping** for a precise placement. The general smart-guide literature
describes the same core idea — compare the dragged shape's edges/
centers against every nearby shape's edges/centers within a tolerance,
and surface the closest match as a visual guide line.

**What this app already did** (`computeAlignSnap()` /
`startBoxDrag()` in `app.js`, read in full before writing this, not
assumed): grid snap (24px) **and** left/right/center-X and top/bottom/
center-Y alignment-guide snapping against every other box on the
canvas, with the align-guide taking priority over the grid when both
apply, and **Alt already bypassed both** — independently arrived at
the same Alt convention draw.io documents. That core was already a
solid, correct implementation of the pattern, so it was left alone.

**Two real, scoped differences from draw.io/Figma-class tools, found by
comparison, not invented, and both now built**:
- Guide lines used to render full-canvas-length (`-5000` to `5000`px).
  `computeAlignSnap()` now tracks which other box produced the winning
  match and clips the guide to the span the two boxes actually occupy
  (plus a small 14px overshoot for legibility) — draw.io/Figma-class
  tools draw guides this way, clearer at a glance when several can
  appear in one drag.
- No **equal-spacing** guide (detecting that the dragged box would sit
  evenly spaced between two others). draw.io's own docs don't claim
  this either, but Figma/Sketch-class tools do. `computeEqualSpacingX`/
  `computeEqualSpacingY` now check for it — only on an axis where a
  plain alignment match didn't already win, so alignment keeps the
  priority it already had — requiring real overlap on the other axis
  (so it only fires when the three boxes actually read as one row or
  column) and enough room for two genuine gaps. A match renders as a
  dashed bracket across each of the two gaps, in a distinct color from
  the alignment guide so "these two gaps match" doesn't read as "these
  edges align".

**Why this was safe to build in the same pass**: both are additive —
the existing grid/alignment/Alt-bypass path is unchanged, equal-spacing
only ever activates where alignment found nothing, and the existing
`canvas-core.spec.js`/`canvas-styling.spec.js` suites still pass
unmodified, so nothing that worked before this pass stopped working.

**Tested**: `canvas-snap-guides.spec.js` — a plain alignment match still
works (regression check), a guide's rendered extent reflects the real
boxes rather than ±5000px, an equal-spacing match is detected and
rendered with two equal-length gaps, equal-spacing correctly declines to
fire when the neighbors aren't roughly in the same row, and alignment
wins outright over equal-spacing when a position would satisfy both.

## Where this leaves the rest of the handover set

- `DATA-MODEL.md` updated with the three new tables, the two new
  equipment/plant columns, the node `radial` field, and every new route.
- `HANDOVER.md` points here alongside `NAV-REDESIGN-SPEC.md`.
- Full suite: 61/61 passing (`canvas-measurement.spec.js`,
  `plant-templates.spec.js`, `product-lines.spec.js`,
  `canvas-radial.spec.js`, and `canvas-snap-guides.spec.js` are new;
  nothing existing was changed in a way that broke another test).
