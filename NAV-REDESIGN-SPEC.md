# Navigation Redesign (Phase 8a)

Written for whoever picks this project up next. Covers a restructuring
requested directly by the project owner: a Home landing page, a role-aware
nav, a dedicated "My Plants" page, a Settings hub that centralizes admin
management, hiding the AI panel behind a feature flag, and an extensible
"Builder panels" dock. **This was built, not just specced** — see "What's
actually built" below; it's committed on this branch. A few interpretive
calls were made where the original request was ambiguous; each is called
out explicitly so you can correct it if the owner meant something else.

## What was asked for (verbatim intent, lightly organized)

1. A new primary interface with a **Home page**, showing sub-blocks for:
   (a) Plant Builder, (b) **Saved areas** (the user's own saved layouts),
   (c) a **manager/admin block** — user permissions, add/remove users,
   managing "backend imagery" of the Plant Builder's settings — "deep
   dive that particular item, and build out everything you think you
   need."
2. Inside the Plant Builder itself: **hide the AI feature for now**
   (revisit later).
3. On "the right-hand side of the navigation point inside the Plant
   Builder": **add more areas that can be custom-added later.**
4. In the backend settings: **each area/sub-area of the app should be
   updatable and manageable through that area** — i.e. a generically
   extensible admin settings system, not one-off special cases.

## Interpretive calls made (flag if wrong)

- **"Saved areas"** → a new `/my-plants.html` page listing the signed-in
  user's own saved plants as cards (open/duplicate/rename/delete). This
  is new; previously the only way to see your saved layouts was the
  Builder's own Save/Load dropdown, which still exists unchanged.
- **"Backend imagery of all of the Plant Builder settings"** → resolved
  with the owner directly to mean two things: (1) equipment photos,
  which already existed (Equipment Library, unchanged), and (2) **app
  branding** (logo text, app name, tagline, primary/accent color) as a
  *new*, admin-editable setting — previously hard-coded in every page's
  HTML/CSS. See "What's NOT built yet" below for the real scope of what
  branding currently covers.
- **"Right-hand side of the navigation point"** → ambiguous between the
  top nav bar and a sidebar. Built as a **new, separate collapsible dock**
  on the right edge of the Builder's workspace (`.panels-dock`, beside
  the existing context-sensitive Inspector panel), not inside the top
  nav bar. Its content comes from a new `nav_panels` registry, manageable
  from Settings → Builder Panels. If the owner actually meant the top
  nav bar, that's a different, smaller change.
- **"Each area can be managed through settings"** → built as one
  generic `app_settings` key/value table (not a table per concern), so
  a brand-new simple setting is "add a key" everywhere in the stack, not
  a schema migration. See `DATA-MODEL.md` for the exact shape.

## What's actually built

**New pages:**
- `public/home.html` + `public/js/` (inline) — the new landing page.
  Login (`login.js`) and invite-acceptance (`set-password.js`) now
  redirect here by default instead of straight to the Builder. Shows 3
  blocks (Plant Builder / My Plants / Admin & Settings), the third
  hidden for non-admins.
- `public/my-plants.html` + `public/js/my-plants.js` — lists, duplicates,
  renames, and deletes the signed-in user's own saved plants via the
  existing (unchanged) `/api/plants` endpoints. "Open" links to
  `index.html?plant=<id>`, which `app.js`'s constructor now reads on
  boot to auto-select and load that plant from the existing dropdown
  machinery (`public/js/app.js`, search for "Phase 8a").
- `public/settings.html` + `public/js/settings.js` — the admin hub.
  Tabs: **Overview** (tiles linking out to the existing, unchanged
  `admin.html`/`users.html`/`plants.html` — those pages didn't move,
  they're just not in the top nav anymore), **Branding**, **Feature
  Flags**, **Builder Panels**.

**New backend:**
- `server/settings.js` — generic `app_settings` key/value table.
  `getPublic()` returns only the keys any signed-in user may read
  (feature flags, branding); `listAll()`/`setMany()` are admin-only.
  Routes: `GET /api/settings/public` (auth), `GET /api/settings` and
  `PUT /api/settings` (admin). Full schema in `DATA-MODEL.md`.
- `server/panels.js` — the `nav_panels` registry behind the Builder's
  right-hand dock. A panel is just `{title, icon, kind, body, enabled,
  sortOrder}` — deliberately thin, since nobody has decided yet what a
  panel actually *does* (see below). Routes: `GET /api/panels` (any
  signed-in user, enabled only), `GET /api/panels/all`, `POST`,
  `PATCH /:id`, `DELETE /:id` (admin).

**Builder changes (`public/index.html`, `public/js/app.js`):**
- The AI Assistant button is hidden via `builder.aiPanelEnabled`
  (**default `false`** — per the explicit request, it's actually hidden
  the moment this ships, not just toggleable; flip it on from Settings →
  Feature Flags). The feature itself is untouched — same stub planner,
  same panel markup — only its entry point is conditionally hidden.
  Toggling it back makes it
  reappear immediately on next page load, nothing was removed.
- A new `.panels-dock` renders whatever `nav_panels` rows are enabled,
  each as a simple title + plain-text body card. Empty state explains
  where to add one.
- **Nav is now role-aware everywhere.** Every page's top nav is
  generated by one function, `renderNav()` in `public/js/auth-guard.js`,
  instead of five pages each hard-coding the same four links regardless
  of role (this was flagged as gap #1 in `FEATURE-REVIEW.md` §1 before
  this work started, and got fixed as part of touching every page's nav
  anyway). A staff user now only ever sees links they can actually use.

**Tests:** `server/tests/nav-redesign.spec.js` — 7 new tests covering
Home's role-gated blocks, the role-aware nav itself, My Plants' full
CRUD, Settings' admin-only gate, the AI flag actually hiding/restoring
the button, a Builder panel actually appearing/disappearing in the dock
after being added/disabled from Settings, and the new write routes'
403s for non-admins. **Caught one real bug before it shipped**: the
Feature Flags checkbox's render logic compared a boolean (what the API
actually returns) against the string `"false"`, which is never equal
regardless of type — the checkbox would have always rendered as
checked no matter the real setting. Fixed in `settings.js`'s
`renderFlags()`. Full suite: 40/40 passing.

## What's NOT built yet (explicitly out of scope here)

- **Branding only covers text and two colors**, and is only *read* by
  the Home page topbar and (trivially) nowhere else applied yet in this
  pass — it is stored and settable from Settings → Branding, but
  rolling the primary/accent color out to override the hard-coded CSS
  custom properties (`--brand-primary`, `--brand-accent` in
  `styles.css`) across every page, and replacing the hard-coded "OPS"
  brand-mark div with the stored `branding.logoText`, is follow-up work.
  There is no logo **image** upload — only text/color.
- **Builder panels have no real behavior.** A panel is a title and a
  block of plain text today (`kind: "placeholder"` always). The
  `kind` column exists so a future panel type (e.g. a live checklist, a
  linked document, a small embedded tool) can be added as a new `kind`
  with its own renderer in `app.js`'s dock code, without touching the
  registry's shape. Nobody has specified what a real panel should do
  yet — don't invent content for this without asking.
- **The right-hand dock vs. top-nav ambiguity** noted above wasn't
  resolved with the owner before building — confirm which one they
  actually meant before investing further in either.
- No change was made to **who can do what** (the admin/manager/staff
  role matrix itself is untouched) — this was purely navigation/IA plus
  two new generic extensibility points (settings, panels). The "editor
  role" question raised in `FEATURE-REVIEW.md` §1 is still open.

## Where this leaves the rest of the handover set

- `DATA-MODEL.md` has been updated with the two new tables and five new
  routes.
- `FEATURE-REVIEW.md`'s nav-not-role-aware finding (§1) is now resolved
  — left in place with a note rather than deleted, so the history of
  what was found and fixed stays legible.
- `HANDOVER.md` now points here first for anything nav/IA-related.
