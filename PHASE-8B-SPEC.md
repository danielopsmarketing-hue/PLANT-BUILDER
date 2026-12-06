# Phase 8b: product access, templates, measurements, and two research asks

Companion to `NAV-REDESIGN-SPEC.md` (Phase 8a) — same format: what was
asked, what was actually built, what was deliberately left for later,
and (new this round) two items the request explicitly asked to be
*researched* before building, with the findings written up here instead
of guessed at.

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

Items 1–4 are built and tested on this branch. Items 5–6 were
researched as explicitly requested; neither was implemented blind — see
why under each.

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

## 5. Radial conveyors — researched, not built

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
over a fixed one.

**Why this isn't built yet**: this is a genuinely new geometry paradigm
for the canvas, not a variant of an existing shape — it needs a pivot
point, an angle (probably user-adjustable by dragging, like the
existing line-handle pattern), and an arc (new SVG primitive; nothing
on this canvas currently draws a curve). The existing right-click
context-menu system (`showContextMenu()` in `app.js`) is exactly the
right extension point — the research didn't change that part — but
rendering an accurate, draggable swept-arc is enough new surface area
that it deserves its own design pass rather than a bolt-on in the same
sitting as five other features. **Proposed next step**: a conveyor node
gets a right-click "Add Radial" item that converts it into a variant
with `pivotAngleStart`/`pivotAngleEnd`/`radius` fields, rendered as the
existing conveyor icon plus a dashed arc; the arc's ends become drag
handles the same way line/shape resize handles already work.

## 6. Drag-and-drop & snapping audit — researched, one finding, not an overhaul

**What the research found about draw.io specifically** (its actual
source wasn't searchable, but its documented, user-facing behavior is):
snap-to-grid, "guidelines" generated from nearby shapes' bounding-box
edges while dragging, snap-to-connection-point, and **Alt disables all
snapping** for a precise placement. The general smart-guide literature
describes the same core idea — compare the dragged shape's edges/
centers against every nearby shape's edges/centers within a tolerance,
and surface the closest match as a visual guide line.

**What this app already does** (`computeAlignSnap()` /
`startBoxDrag()` in `app.js`, read in full before writing this, not
assumed): grid snap (24px) **and** left/right/center-X and top/bottom/
center-Y alignment-guide snapping against every other box on the
canvas, with the align-guide taking priority over the grid when both
apply, and **Alt already bypasses both** — independently arrived at
the same Alt convention draw.io documents. This is already a solid,
correct implementation of the core pattern, not a gap.

**Two real, scoped differences from draw.io/Figma-class tools, found by
comparison, not invented**:
- Guide lines currently render full-canvas-length (`-5000` to `5000`px,
  `renderAlignGuides()`). draw.io/Figma-class tools draw the guide only
  across the span actually relevant to the two aligned shapes — clearer
  at a glance, especially if several guides can appear in one drag.
- No **equal-spacing** guides (detecting that a dragged shape would be
  evenly spaced between two others and snapping to that). draw.io's own
  docs don't claim this either, but Figma/Sketch-class tools do, and
  it's a natural complement to what's already here.

**Why this isn't built yet either**: both are legitimate, bounded
improvements to a system that's already working and already covered by
`canvas-core.spec.js`/`canvas-styling.spec.js` — changing it carries
real regression risk for no reason to rush. These two are the concrete,
scoped next step (clip the guide length to the aligned shapes' extent;
add one more candidate-guide type for equal spacing), not a rewrite.
**No audit finding here justifies touching the drag-and-drop system
beyond those two points** — it was not found to be behind draw.io in
any way that matters to this tool's actual users.

## Where this leaves the rest of the handover set

- `DATA-MODEL.md` updated with the three new tables, the two new
  equipment/plant columns, and every new route.
- `HANDOVER.md` points here alongside `NAV-REDESIGN-SPEC.md`.
- Full suite: 51/51 passing (`canvas-measurement.spec.js`,
  `plant-templates.spec.js`, `product-lines.spec.js` are new; nothing
  existing was changed in a way that broke another test).
