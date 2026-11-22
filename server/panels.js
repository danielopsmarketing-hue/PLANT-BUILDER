// Custom Builder panels (Phase 8a): the registry behind the Builder's
// right-hand panel dock. Intentionally thin -- a panel here is a title,
// an icon key, and a block of plain text/notes, nothing more -- because
// nobody has decided yet what these panels actually DO. The point of
// this module is that the next concrete idea for a right-side panel
// becomes "add a row" (and, if it needs real behavior, a small bit of
// client code keyed off its `kind`), not "redesign the Builder's layout
// again." See NAV-REDESIGN-SPEC.md for the reasoning.

const crypto = require("crypto");
const { db } = require("./database");

db.exec(`
  CREATE TABLE IF NOT EXISTS nav_panels (
    id TEXT PRIMARY KEY,
    title TEXT NOT NULL,
    icon TEXT NOT NULL DEFAULT 'generic',
    kind TEXT NOT NULL DEFAULT 'placeholder',
    body TEXT NOT NULL DEFAULT '',
    enabled INTEGER NOT NULL DEFAULT 1,
    sortOrder INTEGER NOT NULL DEFAULT 0,
    createdAt TEXT NOT NULL,
    updatedAt TEXT NOT NULL
  )
`);

class HttpError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

function rowToPanel(row) {
  if (!row) return null;
  return { ...row, enabled: !!row.enabled };
}

// Every enabled panel, in display order -- what the Builder itself
// renders in its right-hand dock. Any signed-in user can read this (it's
// just UI configuration, same trust level as the nav itself); only an
// admin can write to it.
function listEnabled() {
  return db.prepare("SELECT * FROM nav_panels WHERE enabled = 1 ORDER BY sortOrder, createdAt").all().map(rowToPanel);
}

// Every panel, enabled or not -- what the Settings hub's management UI
// shows so a disabled-but-not-deleted panel can be found and re-enabled.
function listAll() {
  return db.prepare("SELECT * FROM nav_panels ORDER BY sortOrder, createdAt").all().map(rowToPanel);
}

function create({ title, icon, kind, body }) {
  if (!title || !title.trim()) throw new HttpError(400, "title is required");
  const now = new Date().toISOString();
  const id = crypto.randomUUID();
  const { maxOrder } = db.prepare("SELECT COALESCE(MAX(sortOrder), -1) AS maxOrder FROM nav_panels").get();
  db.prepare(`
    INSERT INTO nav_panels (id, title, icon, kind, body, enabled, sortOrder, createdAt, updatedAt)
    VALUES (?, ?, ?, ?, ?, 1, ?, ?, ?)
  `).run(id, title.trim(), icon || "generic", kind || "placeholder", body || "", maxOrder + 1, now, now);
  return rowToPanel(db.prepare("SELECT * FROM nav_panels WHERE id = ?").get(id));
}

function update(id, { title, icon, body, enabled, sortOrder }) {
  const existing = db.prepare("SELECT * FROM nav_panels WHERE id = ?").get(id);
  if (!existing) throw new HttpError(404, "Panel not found");
  const now = new Date().toISOString();
  const next = {
    title: title !== undefined ? title : existing.title,
    icon: icon !== undefined ? icon : existing.icon,
    body: body !== undefined ? body : existing.body,
    enabled: enabled !== undefined ? (enabled ? 1 : 0) : existing.enabled,
    sortOrder: sortOrder !== undefined ? sortOrder : existing.sortOrder,
  };
  db.prepare(`
    UPDATE nav_panels SET title = ?, icon = ?, body = ?, enabled = ?, sortOrder = ?, updatedAt = ?
    WHERE id = ?
  `).run(next.title, next.icon, next.body, next.enabled, next.sortOrder, now, id);
  return rowToPanel(db.prepare("SELECT * FROM nav_panels WHERE id = ?").get(id));
}

function remove(id) {
  const result = db.prepare("DELETE FROM nav_panels WHERE id = ?").run(id);
  if (result.changes === 0) throw new HttpError(404, "Panel not found");
}

module.exports = { listEnabled, listAll, create, update, remove, HttpError };
