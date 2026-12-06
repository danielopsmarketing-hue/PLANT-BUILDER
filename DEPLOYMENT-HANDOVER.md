# Deployment handover: Phase 8b

Written for a **deployment agent** picking up this exact change set —
different job from `HANDOVER.md` (which orients a *development* agent
continuing feature work). This doc assumes you're deploying, not coding:
what to ship, how it changes the running system, what to check before
and after, and how to verify the live result still matches what was
actually asked for and built, even if some nuance doesn't survive
hand-off.

**Scope of this handover**: everything between commit `41a866f` (Phase
8a, the last point this project had a deployment-relevant handover) and
the current `HEAD`, `5497c7b`. That's two commits, both already pushed
to `claude/md-file-project-setup-sicdjx`:

```
41a866f Phase 8a: Home page, role-aware nav, My Plants, Settings hub, AI panel feature flag   <- prior baseline
86b907d Phase 8b: product-line access control, dual product images, plant templates, measurement tool
5497c7b Phase 8b items 5-6: radial conveyors and a draw.io-style snapping upgrade              <- HEAD, deploy this
```

Working tree is clean as of `5497c7b`; nothing uncommitted. Deploy the
branch at that commit.

## 1. What was actually asked for, and what got built

The project owner's request (verbatim intent, lightly organized) was six
items. All six are built, tested, and merged into the two commits above.
Full detail including every interpretive call made on ambiguous points
is in `PHASE-8B-SPEC.md` — this section is the short version so you
don't have to read it to deploy safely, but read it before changing
anything if a gap shows up later.

1. **Per-user product-line access control.** Admins can tag equipment
   into "product lines" and grant specific users access to specific
   lines. A user with no grants sees everything (opt-in, not a lockout);
   an untagged item stays visible to everyone; admins are never
   restricted. This scoping also applies to the AI draft planner, so it
   can't suggest equipment outside what the requesting user could
   already see.
2. **Plant templates ("standard layouts").** An admin can mark any saved
   plant as a template; every manager/admin sees it under a new
   "Standard layouts" section and can duplicate their own independent
   copy. Built as **pull**, not push — there is no live sync back from
   the original if it's edited or deleted later.
3. **Two images per catalog item.** One for the palette/left panel, a
   separate one for once it's placed on the canvas. Creating new
   products was re-confirmed still working unchanged.
4. **A measurement tool** on the canvas — a line variant with tick marks
   and a label the user types in (never a computed distance; this app
   deliberately has no real-world scale).
5. **Radial conveyors.** Right-click a Conveying-category item → "Add
   Radial" renders a dashed swept-arc (the real site/layout-drawing
   convention for a radial stacker, since no standard symbol exists) with
   draggable angle and radius handles.
6. **A snapping/alignment upgrade.** The existing grid + alignment-guide
   + Alt-bypass snapping was audited against draw.io and found already
   correct; two real gaps were then fixed: guide lines are now clipped to
   the span of the aligned shapes instead of drawing across the whole
   canvas, and a new equal-spacing guide appears when a dragged item
   would sit evenly between two others.

## 2. What to deploy

Deploy the repository/branch as-is — this isn't a selective-file push,
Railway builds the whole `server/` directory per the existing process
(see §4). For your own sanity-check, here's every file this change set
touched, so you can confirm your checkout actually has all of it
(`git diff --stat 41a866f..HEAD`, 27 files, +2164/−84):

**Backend (`server/`)**
- `product-lines.js` — **new file**: the product-line tables and the
  catalog-scoping logic (`visibleEquipmentIdsFor`).
- `database.js` — adds the `ensureColumn()` migration helper.
- `db.js` — equipment list/search/create/update now scope by user and
  carry `canvasImagePath`/`productLineIds`.
- `plants.js` — adds `isTemplate`, template list/set/duplicate.
- `ai.js` — the AI planner now respects the same per-user scoping.
- `server.js` — new routes (full list in §6), `GET /api/equipment` is
  now authenticated (see the breaking-change note in §6), equipment
  create/update now accept a second image file.
- `tests/canvas-measurement.spec.js`, `tests/canvas-radial.spec.js`,
  `tests/canvas-snap-guides.spec.js`, `tests/plant-templates.spec.js`,
  `tests/product-lines.spec.js` — **new test files**, all five items
  above have real Playwright coverage.

**Frontend (`public/`)**
- `js/app.js` — the biggest single diff (+393/−21 lines): measurement
  tool, radial rendering + drag handles, clipped/equal-spacing snap
  guides, dual-image rendering split (`thumbHtml` vs `canvasThumbHtml`).
- `css/styles.css` — new classes for all of the above
  (`.radial-arc`/`.radial-spoke`/`.radial-handle`, `.spacing-guide`/
  `.spacing-guide-tick`, `.measurement-tick`/`.measurement-label`).
- `index.html` — new Tools-panel "Measure" item.
- `admin.html` + `js/admin.js` — equipment form gets a second image
  upload field and a product-line checkbox list.
- `settings.html` + `js/settings.js` — new "Product Lines" tab.
- `users.html` + `js/users.js` — new per-user "Manage product lines"
  modal.
- `my-plants.html` + `js/my-plants.js` — new "Standard layouts" section,
  "Make template"/"Unmake template" toggle.
- `api.js` — client functions for every new route in §6.

**Docs** — `PHASE-8B-SPEC.md` (new), `DATA-MODEL.md`, `HANDOVER.md`,
`README.md` all updated to describe the above. This file is new too.

## 3. Database migration — fully automatic, nothing for you to run

There is no separate migration script and nothing to run by hand. On
boot, `server/database.js`'s `ensureColumn(table, column, ddl)` checks
`PRAGMA table_info` and only runs `ALTER TABLE ... ADD COLUMN` if the
column doesn't already exist yet; the new tables use ordinary
`CREATE TABLE IF NOT EXISTS`. Both run automatically the moment the
server process starts against the existing persistent SQLite file — the
same file already on your mounted volume from Phase 8a.

What this means in practice:
- **New columns**: `equipment.canvasImagePath` (nullable), 
  `plant_projects.isTemplate` (defaults to `0`/false).
- **New tables**: `product_lines`, `equipment_product_lines`,
  `user_product_line_access` (full column docs in `DATA-MODEL.md`).
- All of it is additive. Every existing row stays exactly as it was —
  an existing plant project just now also has `isTemplate: false`, an
  existing catalog item just now also has `canvasImagePath: null` and an
  empty `productLineIds` array. **Nothing is backfilled, nothing is
  deleted, nothing requires the app to be taken offline during the
  schema change** — it happens inside the same boot sequence that was
  already there.
- **Rollback is safe in either direction.** If you need to roll the code
  back to `41a866f` after deploying this, the old code simply never
  reads the new columns/tables — they sit there harmlessly. You do not
  need to run a reverse migration.

## 4. Deploy mechanics — unchanged from the existing process

Nothing about *how* this deploys changed in Phase 8b. Full walkthrough
is in README's "Deploying (Railway)" section; the short version:

- Root directory: `server` (where `package.json` lives).
- Build/start: Railway auto-detects `npm install` / `npm start`.
- **Persistent volume required**, mounted over `data/` and `uploads/`
  relative to `server.js` — this is a file-based SQLite DB plus
  uploaded images, not a managed database service. If this volume isn't
  there, a redeploy silently wipes the catalog.
- `PORT` is set automatically by Railway; the app already reads it.
- `BOOTSTRAP_ADMIN_EMAIL` / `BOOTSTRAP_ADMIN_PASSWORD` are optional —
  set them to choose the first admin's credentials, or leave unset and
  read the generated password from the deploy logs on first boot (only
  fires once, when the `users` table is empty).

**One sizing note specific to this phase**: catalog items can now carry
two images instead of one (`imagePath` + `canvasImagePath`). If the 77
real catalog items eventually get both images filled in, assume roughly
double the image storage this volume needs compared to before Phase 8b.
Not urgent, just don't be surprised by it.

No new npm dependencies were added in this phase (`git diff 41a866f..HEAD
-- server/package.json` is empty) — the existing `multer` upload
middleware is reused for the second image field.

## 5. Environment variables — complete list (nothing new added this phase)

| Variable | Required | What it does |
|---|---|---|
| `PORT` | no (Railway sets it) | server listen port, defaults to 4000 |
| `BOOTSTRAP_ADMIN_EMAIL` | no | first admin's email on an empty DB |
| `BOOTSTRAP_ADMIN_PASSWORD` | no | first admin's password; unset generates a random one, printed once to logs |
| `PLANT_BUILDER_DATA_DIR` | no | override the SQLite data directory (defaults to `server/data`) |
| `PLANT_BUILDER_UPLOADS_DIR` | no | override the uploaded-images directory (defaults to `server/uploads`) |
| `NODE_ENV` | no | `production` makes the session cookie `Secure` |

## 6. The one breaking change to watch for

**`GET /api/equipment` now requires authentication. It was public
before Phase 8b.** This is deliberate — it's the enforcement point for
per-user product-line scoping (§1 item 1) — but if anything outside this
app's own frontend was calling that endpoint unauthenticated (a health
check, an external integration, a cached public link), it will now get a
`401` instead of the catalog. `GET /api/equipment/:id` (fetching one item
by id) is **still public** — only the list/browse endpoint changed.

Every other change in this phase is additive: new tables, new nullable
columns, new routes. Nothing else that existed before Phase 8b behaves
differently.

New routes added this phase (all under the existing auth/role
middleware, full detail in `DATA-MODEL.md` §3):

| Route | Auth |
|---|---|
| `GET/POST /api/product-lines` | admin |
| `DELETE /api/product-lines/:id` | admin |
| `GET/PUT /api/users/:id/product-lines` | admin |
| `GET /api/plants/templates` | admin, manager |
| `PATCH /api/plants/:id/template` | admin |
| `POST /api/plants/:id/duplicate-template` | admin, manager |

## 7. Pre-deploy checklist

Run this from `server/` before pushing to the deploy environment:

```bash
npm install
PLAYWRIGHT_CHROMIUM_PATH=/opt/pw-browsers/chromium npm test   # expect 61/61 passing (omit the env var outside this sandbox)
git status --short   # expect nothing
git log -1 --format="%H"   # expect 5497c7ba485c0cef8d105aefc445cdd6f8a43f49
```

If the test count or the commit hash don't match, you're not looking at
the build this handover describes — stop and reconcile before deploying.

## 8. Post-deploy smoke test — do this against the live URL

This is the part that matters most for "monitor as close as possible to
this version": a concrete, ordered checklist with the **exact expected
result** written out, so you can tell a real regression from "that's
just not how I expected it to look." These are the same interactions
verified against this exact commit in a running instance before this
handover was written.

1. **Log in** as the bootstrap admin. Land on the Home page.
2. **Open Builder.** The Equipment panel on the left shows the real
   catalog grouped by category (Feeding, Crushing, Screening, Conveying,
   Washing, Shredding, Mixing), each item with its brand name under it
   (e.g. "Terex Finlay", "Telestack"). The Tools panel above it has
   seven items: Rectangle, Ellipse, Note, Line, **Measure**, Stockpile,
   Junction.
3. **Drag a crushing item onto the canvas** (mousedown on the catalog
   row, drag, release over the canvas). A node appears with that item's
   icon and name. Click it — the Inspector on the right shows Make,
   Model, Category, Weight, and "Check Stock"/"View Brochure" buttons.
4. **Drag a second item** near the first one. While dragging, a thin
   pink dashed line appears when an edge or center lines up with the
   first item — that's the alignment guide. It should only span roughly
   the two items' own extent, not stretch across the whole canvas.
5. **Connect them**: hover the first node to reveal small arrow dots on
   its edges, drag from one to the second node. An arrowed connector
   appears; selecting it shows a style panel (color swatches, thickness,
   dash style, arrow toggles, "Reverse direction").
6. **Right-click a Conveying-category item** (e.g. a Reclaimer or
   Stacker) on the canvas. The context menu shows Duplicate / Delete /
   Bring to Front / Send to Back / **Add Radial**. Click it — a dashed
   arc appears pivoting from the item's center, with two small circular
   handles at the arc's ends and one at its midpoint (you may need to
   zoom out with the "−" button to see the whole arc; the default
   radius is large relative to the node).
   Right-click a **non**-Conveying item — "Add Radial" should **not**
   appear in its menu.
7. **Drag the Measure tool** onto the canvas. A line with small
   perpendicular tick marks at both ends and a "0 ft" label appears.
   Right-click it → "Edit Measurement" → change the label → it updates.
8. **Settings → Product Lines**: create a line, e.g. "Test Line". Go to
   the Equipment Library, edit any item, check that line in its product-
   line checkboxes, save. Go to Users, click "Manage" on a non-admin
   user, check only that line, save. Log in as that user (or impersonate
   via a second session) — the equipment panel should now show only that
   tagged item plus every untagged item, not the full catalog.
9. **My Plants**: save any layout, then (as admin) click "Make template"
   on its card. A manager-role user should now see it under a "Standard
   layouts" section at the top of their own My Plants page, with a "Use
   this template" button that duplicates it into their own list.
10. **Export PNG** from the toolbar — confirm it actually downloads a
    PNG (this is real-browser behavior; it does not need special
    handling, unlike in a sandboxed preview).

If every one of those ten matches, the deployed system matches this
version. If any step's result looks different, that's the regression to
chase — and the exact Playwright spec covering that step (named in
brackets below) is the fastest way to confirm it's real:

1–2: `admin-pages.spec.js`, `nav-redesign.spec.js`
3: `product-lines.spec.js` (dual-image case)
4: `canvas-snap-guides.spec.js`
5: `canvas-core.spec.js`
6: `canvas-radial.spec.js`
7: `canvas-measurement.spec.js`
8: `product-lines.spec.js`
9: `plant-templates.spec.js`
10: not covered by the suite (real browser download behavior; the
    sandboxed check this phase used couldn't exercise it either — see
    `PHASE-8B-SPEC.md` if this ever needs closer attention)

## 9. What to monitor after deploy

- **Application logs**: a line like `HttpError: <message>` with a
  `status` field is this app's own expected error path (bad input, 403,
  404) — not a crash. A stack trace with no `HttpError` wrapper, or an
  `ExperimentalWarning: SQLite is an experimental feature` line, is
  normal Node/SQLite noise on every boot, not a problem.
- **401s on `GET /api/equipment`**: expected from any caller that isn't
  logged in — see §6. A spike here right after deploy is the signature
  of something external depending on the old public behavior.
- **Disk usage on the mounted volume**: watch it trend after admins
  start uploading canvas-specific images (§4's sizing note) — this is
  gradual, not a deploy-time spike.
- **404s on `GET /api/equipment/:id`**: this route is deliberately
  **not** scoped by product-line access (see `PHASE-8B-SPEC.md` item 1)
  — a 404 here means the id genuinely doesn't exist, not a permissions
  issue. Don't "fix" this by adding scoping to it; that was a considered
  design choice, not an oversight (it keeps old saved layouts from
  breaking when someone's grants change later).

## 10. If something doesn't match and you need to dig in

Read, in this order:
1. `PHASE-8B-SPEC.md` — every interpretive call made on an ambiguous
   point in the original request, plus the research behind items 5 and 6.
2. `DATA-MODEL.md` — every table, every JSON shape, every route, written
   assuming zero prior context.
3. The specific test file named in §8's mapping — it's runnable
   (`npm test` from `server/`) and is the ground truth for exact expected
   behavior, more precise than this document's prose.
4. `HANDOVER.md` — broader project context if the issue turns out to be
   unrelated to this phase specifically.

## 11. Rollback plan

If this phase needs to come out entirely:

```bash
git revert 5497c7b 86b907d --no-edit   # newest first
git push
```

Per §3, no database rollback is needed — the additive columns/tables
left behind by the reverted code are inert. If you'd rather redeploy a
known-good commit directly instead of reverting, `41a866f` is the exact
pre-Phase-8b state.
