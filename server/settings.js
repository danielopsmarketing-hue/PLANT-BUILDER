// App-wide settings (Phase 8a): a generic key/value store so new settings
// -- a feature flag, a branding value, anything an admin needs to tune --
// can be added without a schema migration. Deliberately NOT one row per
// concern (no "branding" table, no "flags" table): the whole point of a
// handover-friendly settings system is that the next thing someone wants
// to make admin-configurable is "add a key", not "add a table and a
// migration and a new API route."
//
// Two read surfaces: listAll() (admin-only, every key) and getPublic()
// (any authenticated user -- just the subset the Builder's own pages
// need to render themselves, e.g. whether to show the AI panel, or what
// logo/color to use). Never put anything secret in here; it is, by
// design, readable by every signed-in user via /api/settings/public.

const { db } = require("./database");

db.exec(`
  CREATE TABLE IF NOT EXISTS app_settings (
    key TEXT PRIMARY KEY,
    value TEXT NOT NULL,
    updatedAt TEXT NOT NULL,
    updatedBy TEXT
  )
`);

// Keys exposed to every signed-in user (not just admins) because the
// Builder and other ordinary pages need them to render themselves --
// e.g. hiding the AI panel, or applying a brand color. Anything else in
// app_settings stays admin-only. Defaults here are what a fresh install
// (nothing in the table yet) behaves as. The AI panel defaults OFF --
// explicitly requested ("hide the AI feature for now, revisit later"),
// not a neutral default -- so it's actually hidden the moment this
// ships, not just toggleable; flip it on from Settings when it's ready.
// Branding defaults match the stock colors, so adding this system
// doesn't change an existing deployment's look until an admin touches it.
const PUBLIC_KEYS = {
  "builder.aiPanelEnabled": "false",
  "branding.logoText": "OPS",
  "branding.appName": "OPS Group",
  "branding.tagline": "Plant Builder",
  "branding.primaryColor": "#123b6e",
  "branding.accentColor": "#2f6fd6",
};

function coerce(value) {
  if (value === "true") return true;
  if (value === "false") return false;
  return value;
}

function listAll() {
  const rows = db.prepare("SELECT * FROM app_settings ORDER BY key").all();
  const byKey = new Map(rows.map((r) => [r.key, r]));
  // Every known public key always appears, even before an admin has ever
  // touched it -- the settings UI shouldn't have to know which keys
  // happen to exist in the table yet vs. are still at their default.
  const merged = new Map(Object.entries(PUBLIC_KEYS).map(([key, value]) => [key, { key, value, updatedAt: null, updatedBy: null }]));
  for (const row of rows) merged.set(row.key, row);
  return Array.from(merged.values()).map((r) => ({ ...r, value: coerce(r.value) }));
}

function getPublic() {
  const rows = db.prepare("SELECT key, value FROM app_settings WHERE key IN (" + Object.keys(PUBLIC_KEYS).map(() => "?").join(",") + ")").all(...Object.keys(PUBLIC_KEYS));
  const result = { ...PUBLIC_KEYS };
  for (const row of rows) result[row.key] = row.value;
  for (const key of Object.keys(result)) result[key] = coerce(result[key]);
  return result;
}

// Batch set -- the settings UI saves a whole section (e.g. all three
// branding fields) in one call rather than one request per field.
function setMany(entries, userId) {
  const now = new Date().toISOString();
  const upsert = db.prepare(`
    INSERT INTO app_settings (key, value, updatedAt, updatedBy) VALUES (?, ?, ?, ?)
    ON CONFLICT(key) DO UPDATE SET value = excluded.value, updatedAt = excluded.updatedAt, updatedBy = excluded.updatedBy
  `);
  db.exec("BEGIN");
  try {
    for (const [key, value] of Object.entries(entries)) {
      if (typeof key !== "string" || !key.trim()) continue;
      upsert.run(key.trim(), String(value), now, userId);
    }
    db.exec("COMMIT");
  } catch (err) {
    db.exec("ROLLBACK");
    throw err;
  }
}

module.exports = { listAll, getPublic, setMany, PUBLIC_KEYS };
