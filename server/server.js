const express = require("express");
const multer = require("multer");
const path = require("path");
const fs = require("fs");
const crypto = require("crypto");

const db = require("./db");
const auth = require("./auth");
const plants = require("./plants");
const ai = require("./ai");
const settings = require("./settings");
const panels = require("./panels");
const productLines = require("./product-lines");
const { CATEGORIES } = require("./seed-data");

const PORT = process.env.PORT || 4000;
// Overridable for the same reason as database.js's DATA_DIR -- test
// isolation (server/tests/) -- unset in normal use.
const UPLOADS_DIR = process.env.PLANT_BUILDER_UPLOADS_DIR || path.join(__dirname, "uploads");
if (!fs.existsSync(UPLOADS_DIR)) fs.mkdirSync(UPLOADS_DIR, { recursive: true });

const ALLOWED_IMAGE_TYPES = new Set(["image/png", "image/jpeg", "image/webp", "image/svg+xml"]);
const EXT_BY_MIME = {
  "image/png": ".png",
  "image/jpeg": ".jpg",
  "image/webp": ".webp",
  "image/svg+xml": ".svg",
};

const upload = multer({
  storage: multer.diskStorage({
    destination: (req, file, cb) => cb(null, UPLOADS_DIR),
    filename: (req, file, cb) => {
      const ext = EXT_BY_MIME[file.mimetype] || path.extname(file.originalname) || "";
      cb(null, `${crypto.randomUUID()}${ext}`);
    },
  }),
  limits: { fileSize: 8 * 1024 * 1024 },
  fileFilter: (req, file, cb) => {
    if (!ALLOWED_IMAGE_TYPES.has(file.mimetype)) {
      cb(new Error("Unsupported image type. Use PNG, JPEG, WEBP, or SVG."));
      return;
    }
    cb(null, true);
  },
});

const app = express();
app.use(express.json());
app.use(express.static(path.join(__dirname, "..", "public")));
app.use("/uploads", express.static(UPLOADS_DIR));

function parseSpecs(raw) {
  if (raw == null) return {};
  if (typeof raw === "object") return raw;
  try {
    const parsed = JSON.parse(raw);
    return typeof parsed === "object" && parsed !== null ? parsed : {};
  } catch {
    return {};
  }
}

function removeUploadedFile(imagePath) {
  if (!imagePath) return;
  const filename = path.basename(imagePath);
  const fullPath = path.join(UPLOADS_DIR, filename);
  fs.unlink(fullPath, () => {});
}

// ---------- Categories ----------

app.get("/api/categories", (req, res) => {
  res.json(CATEGORIES);
});

// ---------- App settings (Phase 8a) ----------
//
// A generic key/value store an admin manages from the Settings hub
// (settings.html) -- see server/settings.js for why this is one table,
// not one per concern. /public is the subset every signed-in page is
// allowed to read (feature flags, branding); the full list is admin-only.

app.get("/api/settings/public", auth.requireAuth, (req, res) => {
  res.json(settings.getPublic());
});

app.get("/api/settings", auth.requireAuth, auth.requireRole("admin"), (req, res) => {
  res.json(settings.listAll());
});

app.put("/api/settings", auth.requireAuth, auth.requireRole("admin"), (req, res) => {
  const entries = req.body || {};
  if (typeof entries !== "object" || Array.isArray(entries)) {
    return res.status(400).json({ error: "body must be a {key: value} object" });
  }
  settings.setMany(entries, req.user.id);
  res.json(settings.listAll());
});

// ---------- Builder panels (Phase 8a) ----------
//
// The right-hand panel dock's registry -- see server/panels.js. Any
// signed-in user can read the enabled list (it's what the Builder
// itself renders); only an admin manages the registry.

app.get("/api/panels", auth.requireAuth, (req, res) => {
  res.json(panels.listEnabled());
});

app.get("/api/panels/all", auth.requireAuth, auth.requireRole("admin"), (req, res) => {
  res.json(panels.listAll());
});

app.post("/api/panels", auth.requireAuth, auth.requireRole("admin"), (req, res) => {
  const { title, icon, kind, body } = req.body || {};
  res.status(201).json(panels.create({ title, icon, kind, body }));
});

app.patch("/api/panels/:id", auth.requireAuth, auth.requireRole("admin"), (req, res) => {
  const { title, icon, body, enabled, sortOrder } = req.body || {};
  res.json(panels.update(req.params.id, { title, icon, body, enabled, sortOrder }));
});

app.delete("/api/panels/:id", auth.requireAuth, auth.requireRole("admin"), (req, res) => {
  panels.remove(req.params.id);
  res.status(204).end();
});

// ---------- Auth ----------
//
// The real per-user account system (Phase 2b). admin.html and the
// equipment write routes below now run on this (requireAuth +
// requireRole("admin")) instead of the old shared-password HTTP Basic
// Auth gate, which is gone as of Phase 6a -- one enforcement mechanism
// for the whole app, not two running in parallel indefinitely.

app.post("/api/auth/login", (req, res) => {
  const { email, password } = req.body || {};
  if (!email || !password) return res.status(400).json({ error: "email and password are required" });
  const user = auth.verifyLogin(email, password);
  if (!user) return res.status(401).json({ error: "Invalid email or password" });
  const token = auth.createSession(user.id);
  auth.setSessionCookie(res, token);
  res.json(auth.toSafeUser(auth.findUserById(user.id)));
});

app.post("/api/auth/logout", (req, res) => {
  const cookies = auth.parseCookies(req);
  auth.deleteSession(cookies[auth.SESSION_COOKIE]);
  auth.clearSessionCookie(res);
  res.status(204).end();
});

app.get("/api/auth/me", auth.requireAuth, (req, res) => {
  res.json(auth.toSafeUser(req.user));
});

app.post("/api/auth/change-password", auth.requireAuth, (req, res) => {
  const { currentPassword, newPassword } = req.body || {};
  auth.changePassword(req.user.id, currentPassword, newPassword);
  res.status(204).end();
});

// Public: an invitee isn't logged in yet, so these can't sit behind requireAuth.
app.get("/api/auth/invitation/:token", (req, res) => {
  const user = auth.getInvitation(req.params.token);
  if (!user) return res.status(404).json({ error: "This invitation link is invalid or has expired" });
  res.json({ firstName: user.firstName, lastName: user.lastName, email: user.email });
});

app.post("/api/auth/invitation/:token/accept", (req, res) => {
  const { password } = req.body || {};
  const user = auth.acceptInvitation(req.params.token, password);
  const token = auth.createSession(user.id);
  auth.setSessionCookie(res, token);
  res.json(auth.toSafeUser(user));
});

// ---------- Users (admin-only) ----------

app.get("/api/users", auth.requireAuth, auth.requireRole("admin"), (req, res) => {
  res.json(auth.listUsers());
});

app.post("/api/users", auth.requireAuth, auth.requireRole("admin"), (req, res) => {
  const { firstName, lastName, email, role } = req.body || {};
  const { user, rawInvitationToken } = auth.inviteUser({ firstName, lastName, email, role });
  res.status(201).json({
    user: auth.toSafeUser(user),
    // The actual page the invitee visits (set-password.js calls the
    // /api/auth/invitation/:token API itself) -- an admin copies this
    // and sends it manually, per this phase's explicit "no transactional
    // email yet" scope.
    invitationLink: `${req.protocol}://${req.get("host")}/set-password.html?token=${rawInvitationToken}`,
  });
});

app.patch("/api/users/:id", auth.requireAuth, auth.requireRole("admin"), (req, res) => {
  const { role, status } = req.body || {};
  const user = auth.updateUser(req.params.id, { role, status });
  res.json(auth.toSafeUser(user));
});

// ---------- Plant projects (Phase 2d/2e) ----------
//
// Owner-only for now -- the Admin/Manager "see everyone's plants" view
// is a separate, explicitly later capability (Phase 6b's /api/plants/all),
// not folded in here.

app.get("/api/plants", auth.requireAuth, (req, res) => {
  res.json(plants.listForUser(req.user.id));
});

app.post("/api/plants", auth.requireAuth, (req, res) => {
  const { name, data } = req.body || {};
  res.status(201).json(plants.create(req.user.id, { name, data }));
});

// Phase 8b: "standard" layouts for managers to duplicate into their own
// My Plants -- placed before /api/plants/:id so the literal "templates"
// path isn't swallowed by the :id param route (see server/plants.js's
// "Plant templates" section for the push-vs-pull design note).
app.get("/api/plants/templates", auth.requireAuth, auth.requireRole("admin", "manager"), (req, res) => {
  res.json(plants.listTemplates());
});

app.get("/api/plants/:id", auth.requireAuth, (req, res) => {
  const plant = plants.getForUser(req.params.id, req.user.id);
  if (!plant) return res.status(404).json({ error: "Not found" });
  res.json(plant);
});

app.put("/api/plants/:id", auth.requireAuth, (req, res) => {
  const { name, data } = req.body || {};
  res.json(plants.update(req.params.id, req.user.id, { name, data }));
});

app.patch("/api/plants/:id", auth.requireAuth, (req, res) => {
  const { name } = req.body || {};
  res.json(plants.rename(req.params.id, req.user.id, name));
});

app.post("/api/plants/:id/duplicate", auth.requireAuth, (req, res) => {
  res.status(201).json(plants.duplicate(req.params.id, req.user.id));
});

app.patch("/api/plants/:id/template", auth.requireAuth, auth.requireRole("admin"), (req, res) => {
  res.json(plants.setTemplate(req.params.id, req.user.id, !!req.body?.isTemplate));
});

app.post("/api/plants/:id/duplicate-template", auth.requireAuth, auth.requireRole("admin", "manager"), (req, res) => {
  res.status(201).json(plants.duplicateTemplate(req.params.id, req.user.id));
});

app.delete("/api/plants/:id", auth.requireAuth, (req, res) => {
  plants.remove(req.params.id, req.user.id);
  res.status(204).end();
});

app.get("/api/plants-all", auth.requireAuth, auth.requireRole("admin", "manager"), (req, res) => {
  res.json(plants.listAll());
});

// ---------- Equipment ----------

// Phase 8b: requires auth now (it didn't before) because the result is
// scoped to the caller's product-line access -- see db.list() and
// server/product-lines.js. Every page that calls this already logs the
// user in first, so this doesn't change real-world behavior, only
// closes an unauthenticated read that nothing used anyway.
app.get("/api/equipment", auth.requireAuth, (req, res) => {
  res.json(db.list(req.user));
});

// Placed before /api/equipment/:id so the literal "search" path isn't
// swallowed by the :id param route. The one lookup tool the AI plant-input
// pipeline (Phase 5) is allowed to use -- it can only place equipment this
// returns, never invent something not in the catalog, and (Phase 8b) only
// equipment the requesting user is allowed to discover in the first place.
app.get("/api/equipment/search", auth.requireAuth, (req, res) => {
  const { q, category, limit } = req.query;
  const parsedLimit = Number.parseInt(limit, 10);
  res.json(db.search(q, {
    category: category || undefined,
    limit: Number.isFinite(parsedLimit) && parsedLimit > 0 ? Math.min(parsedLimit, 25) : undefined,
    user: req.user,
  }));
});

app.get("/api/equipment/:id", (req, res) => {
  const item = db.get(req.params.id);
  if (!item) return res.status(404).json({ error: "Not found" });
  res.json(item);
});

// ---------- AI plant input (Phase 5c/5d) ----------
//
// Stub planner (see ai.js) -- keyword/phrase matching against the real
// catalog via search_equipment, not a real language model. Kept behind
// auth like the rest of the Builder's write surface even though it's
// read-only against the catalog, since it's part of the same session-
// gated feature.
app.post("/api/ai/plan", auth.requireAuth, (req, res) => {
  const prompt = typeof req.body?.prompt === "string" ? req.body.prompt : "";
  if (!prompt.trim()) return res.status(400).json({ error: "prompt is required" });
  res.json(ai.planFromPrompt(prompt, req.user));
});

// Phase 8b: two images per item now -- "image" is the small icon shown
// in the left-hand catalog panel (unchanged field name, for backward
// compatibility), "canvasImage" is the (usually larger/more detailed)
// picture shown once the item is actually placed on the canvas.
const uploadEquipmentImages = upload.fields([{ name: "image", maxCount: 1 }, { name: "canvasImage", maxCount: 1 }]);

function parseProductLineIds(raw) {
  if (raw === undefined) return undefined;
  if (Array.isArray(raw)) return raw;
  try {
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

app.post("/api/equipment", auth.requireAuth, auth.requireRole("admin"), uploadEquipmentImages, (req, res) => {
  const { name, model, category, icon, brochureUrl, stockUrl } = req.body;
  const imageFile = req.files?.image?.[0];
  const canvasImageFile = req.files?.canvasImage?.[0];
  if (!name || !category) {
    if (imageFile) removeUploadedFile(imageFile.filename);
    if (canvasImageFile) removeUploadedFile(canvasImageFile.filename);
    return res.status(400).json({ error: "name and category are required" });
  }
  const item = db.create({
    name,
    model,
    category,
    icon,
    specs: parseSpecs(req.body.specs),
    brochureUrl: brochureUrl || null,
    stockUrl: stockUrl || null,
    imagePath: imageFile ? `/uploads/${imageFile.filename}` : null,
    canvasImagePath: canvasImageFile ? `/uploads/${canvasImageFile.filename}` : null,
    productLineIds: parseProductLineIds(req.body.productLineIds) || [],
  });
  res.status(201).json(item);
});

app.put("/api/equipment/:id", auth.requireAuth, auth.requireRole("admin"), uploadEquipmentImages, (req, res) => {
  const existing = db.get(req.params.id);
  const imageFile = req.files?.image?.[0];
  const canvasImageFile = req.files?.canvasImage?.[0];
  if (!existing) {
    if (imageFile) removeUploadedFile(imageFile.filename);
    if (canvasImageFile) removeUploadedFile(canvasImageFile.filename);
    return res.status(404).json({ error: "Not found" });
  }

  const { name, model, category, icon, brochureUrl, stockUrl, removeImage, removeCanvasImage } = req.body;
  const data = {
    name,
    model,
    category,
    icon,
    specs: req.body.specs !== undefined ? parseSpecs(req.body.specs) : undefined,
    brochureUrl: brochureUrl !== undefined ? (brochureUrl || null) : undefined,
    stockUrl: stockUrl !== undefined ? (stockUrl || null) : undefined,
    productLineIds: parseProductLineIds(req.body.productLineIds),
  };

  if (imageFile) {
    if (existing.imagePath) removeUploadedFile(existing.imagePath);
    data.imagePath = `/uploads/${imageFile.filename}`;
  } else if (removeImage === "true") {
    if (existing.imagePath) removeUploadedFile(existing.imagePath);
    data.imagePath = null;
  }

  if (canvasImageFile) {
    if (existing.canvasImagePath) removeUploadedFile(existing.canvasImagePath);
    data.canvasImagePath = `/uploads/${canvasImageFile.filename}`;
  } else if (removeCanvasImage === "true") {
    if (existing.canvasImagePath) removeUploadedFile(existing.canvasImagePath);
    data.canvasImagePath = null;
  }

  const updated = db.update(req.params.id, data);
  res.json(updated);
});

app.delete("/api/equipment/:id", auth.requireAuth, auth.requireRole("admin"), (req, res) => {
  const existing = db.get(req.params.id);
  if (!existing) return res.status(404).json({ error: "Not found" });
  if (existing.imagePath) removeUploadedFile(existing.imagePath);
  if (existing.canvasImagePath) removeUploadedFile(existing.canvasImagePath);
  db.remove(req.params.id);
  res.status(204).end();
});

// ---------- Product lines & per-user catalog access (Phase 8b) ----------

app.get("/api/product-lines", auth.requireAuth, auth.requireRole("admin"), (req, res) => {
  res.json(productLines.listLines());
});

app.post("/api/product-lines", auth.requireAuth, auth.requireRole("admin"), (req, res) => {
  res.status(201).json(productLines.createLine(req.body?.name));
});

app.delete("/api/product-lines/:id", auth.requireAuth, auth.requireRole("admin"), (req, res) => {
  productLines.deleteLine(req.params.id);
  res.status(204).end();
});

app.get("/api/users/:id/product-lines", auth.requireAuth, auth.requireRole("admin"), (req, res) => {
  res.json(productLines.getLinesForUser(req.params.id));
});

app.put("/api/users/:id/product-lines", auth.requireAuth, auth.requireRole("admin"), (req, res) => {
  const ids = Array.isArray(req.body?.productLineIds) ? req.body.productLineIds : [];
  productLines.setLinesForUser(req.params.id, ids);
  res.json(productLines.getLinesForUser(req.params.id));
});

// eslint-disable-next-line no-unused-vars
app.use((err, req, res, next) => {
  console.error(err);
  res.status(err.status || 400).json({ error: err.message || "Unexpected error" });
});

app.listen(PORT, () => {
  console.log(`Plant Builder server listening on http://localhost:${PORT}`);
});
