// Product lines & per-user catalog access (Phase 8b). A product line is
// just a named tag ("Crushing — West Region", "Premium Brands") that an
// admin can attach to one or more equipment items, then grant specific
// users access to. Two join tables, not a column on equipment or users,
// because both sides are genuinely many-to-many: one product can belong
// to several lines, one user can be granted several lines.
//
// Scope, deliberately: this is a DISCOVERY filter (what shows up in the
// catalog panel and what the AI planner is allowed to match), not a hard
// security boundary -- GET /api/equipment/:id (a single item by id) is
// intentionally left unfiltered, so an existing saved layout that
// references an item never breaks just because someone's grants
// changed later. If a harder guarantee is ever needed, that's a
// separate, explicit decision -- see NAV-REDESIGN-SPEC.md's successor
// doc for this phase.

const crypto = require("crypto");
const { db } = require("./database");

db.exec(`
  CREATE TABLE IF NOT EXISTS product_lines (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL UNIQUE,
    createdAt TEXT NOT NULL,
    updatedAt TEXT NOT NULL
  )
`);

db.exec(`
  CREATE TABLE IF NOT EXISTS equipment_product_lines (
    equipmentId TEXT NOT NULL REFERENCES equipment(id) ON DELETE CASCADE,
    productLineId TEXT NOT NULL REFERENCES product_lines(id) ON DELETE CASCADE,
    PRIMARY KEY (equipmentId, productLineId)
  )
`);

db.exec(`
  CREATE TABLE IF NOT EXISTS user_product_line_access (
    userId TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    productLineId TEXT NOT NULL REFERENCES product_lines(id) ON DELETE CASCADE,
    PRIMARY KEY (userId, productLineId)
  )
`);

class HttpError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

function listLines() {
  return db.prepare("SELECT * FROM product_lines ORDER BY name").all();
}

function createLine(name) {
  if (!name || !name.trim()) throw new HttpError(400, "name is required");
  const now = new Date().toISOString();
  const id = crypto.randomUUID();
  try {
    db.prepare("INSERT INTO product_lines (id, name, createdAt, updatedAt) VALUES (?, ?, ?, ?)").run(id, name.trim(), now, now);
  } catch (err) {
    if (String(err.message).includes("UNIQUE")) throw new HttpError(409, "A product line with this name already exists");
    throw err;
  }
  return db.prepare("SELECT * FROM product_lines WHERE id = ?").get(id);
}

function deleteLine(id) {
  const result = db.prepare("DELETE FROM product_lines WHERE id = ?").run(id);
  if (result.changes === 0) throw new HttpError(404, "Product line not found");
}

// ---------- Equipment <-> product line tags ----------

function getLinesForEquipment(equipmentId) {
  return db
    .prepare("SELECT productLineId FROM equipment_product_lines WHERE equipmentId = ?")
    .all(equipmentId)
    .map((r) => r.productLineId);
}

// Replaces the full tag set for one equipment item -- called from
// create/update in db.js with whatever list the admin form submitted
// (an empty list means "ungrouped," visible to everyone).
function setLinesForEquipment(equipmentId, productLineIds) {
  db.exec("BEGIN");
  try {
    db.prepare("DELETE FROM equipment_product_lines WHERE equipmentId = ?").run(equipmentId);
    const insert = db.prepare("INSERT INTO equipment_product_lines (equipmentId, productLineId) VALUES (?, ?)");
    for (const lineId of productLineIds || []) insert.run(equipmentId, lineId);
    db.exec("COMMIT");
  } catch (err) {
    db.exec("ROLLBACK");
    throw err;
  }
}

// ---------- User <-> product line grants ----------

function getLinesForUser(userId) {
  return db
    .prepare("SELECT productLineId FROM user_product_line_access WHERE userId = ?")
    .all(userId)
    .map((r) => r.productLineId);
}

function setLinesForUser(userId, productLineIds) {
  db.exec("BEGIN");
  try {
    db.prepare("DELETE FROM user_product_line_access WHERE userId = ?").run(userId);
    const insert = db.prepare("INSERT INTO user_product_line_access (userId, productLineId) VALUES (?, ?)");
    for (const lineId of productLineIds || []) insert.run(userId, lineId);
    db.exec("COMMIT");
  } catch (err) {
    db.exec("ROLLBACK");
    throw err;
  }
}

// The actual filter, used by db.list()/db.search() -- given a user,
// returns the set of equipment ids they're allowed to discover, or null
// to mean "no restriction, show everything."
//
// Rules: admins always see everything (they manage the catalog). An
// equipment item with no product-line tags at all is ungrouped and
// visible to everyone (so untagged/existing items are never hidden by
// adding this feature). A user with zero grants of their own is
// unrestricted (so this feature is opt-in per user, not a lockout by
// default); the moment a user has at least one grant, they're scoped to
// exactly their granted lines plus whatever is ungrouped.
function visibleEquipmentIdsFor(user) {
  if (!user || user.role === "admin") return null;

  const grants = getLinesForUser(user.id);
  if (grants.length === 0) return null;

  const grantSet = new Set(grants);
  const tagged = db.prepare("SELECT DISTINCT equipmentId, productLineId FROM equipment_product_lines").all();
  const taggedEquipmentIds = new Set(tagged.map((r) => r.equipmentId));
  const allEquipmentIds = db.prepare("SELECT id FROM equipment").all().map((r) => r.id);

  const visible = new Set();
  for (const id of allEquipmentIds) {
    if (!taggedEquipmentIds.has(id)) {
      visible.add(id); // ungrouped -- visible to everyone
      continue;
    }
  }
  for (const row of tagged) {
    if (grantSet.has(row.productLineId)) visible.add(row.equipmentId);
  }
  return visible;
}

module.exports = {
  listLines,
  createLine,
  deleteLine,
  getLinesForEquipment,
  setLinesForEquipment,
  getLinesForUser,
  setLinesForUser,
  visibleEquipmentIdsFor,
  HttpError,
};
