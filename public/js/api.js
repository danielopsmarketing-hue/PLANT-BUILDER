// Thin fetch wrappers around the backend REST API. Shared by the main
// app (read-only catalog) and the admin page (full CRUD + uploads).

const BASE = "/api";

async function handle(res) {
  if (res.status === 204) return null;
  const body = await res.json().catch(() => null);
  if (!res.ok) {
    throw new Error((body && body.error) || `Request failed (${res.status})`);
  }
  return body;
}

export function fetchCategories() {
  return fetch(`${BASE}/categories`).then(handle);
}

export function fetchEquipment() {
  return fetch(`${BASE}/equipment`, { credentials: "same-origin" }).then(handle);
}

export function createEquipment(formData) {
  return fetch(`${BASE}/equipment`, { method: "POST", body: formData }).then(handle);
}

export function updateEquipment(id, formData) {
  return fetch(`${BASE}/equipment/${id}`, { method: "PUT", body: formData }).then(handle);
}

export function deleteEquipment(id) {
  return fetch(`${BASE}/equipment/${id}`, { method: "DELETE" }).then(handle);
}

// ---------- Product lines & per-user access (Phase 8b) ----------

export function fetchProductLines() {
  return fetch(`${BASE}/product-lines`, { credentials: "same-origin" }).then(handle);
}

export function createProductLine(name) {
  return fetch(`${BASE}/product-lines`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    credentials: "same-origin",
    body: JSON.stringify({ name }),
  }).then(handle);
}

export function deleteProductLine(id) {
  return fetch(`${BASE}/product-lines/${id}`, { method: "DELETE", credentials: "same-origin" }).then(handle);
}

export function fetchUserProductLines(userId) {
  return fetch(`${BASE}/users/${userId}/product-lines`, { credentials: "same-origin" }).then(handle);
}

export function saveUserProductLines(userId, productLineIds) {
  return fetch(`${BASE}/users/${userId}/product-lines`, {
    method: "PUT",
    headers: { "Content-Type": "application/json" },
    credentials: "same-origin",
    body: JSON.stringify({ productLineIds }),
  }).then(handle);
}

// ---------- Plant templates (Phase 8b) ----------

export function fetchPlantTemplates() {
  return fetch(`${BASE}/plants/templates`, { credentials: "same-origin" }).then(handle);
}

export function setPlantTemplate(id, isTemplate) {
  return fetch(`${BASE}/plants/${id}/template`, {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    credentials: "same-origin",
    body: JSON.stringify({ isTemplate }),
  }).then(handle);
}

export function duplicatePlantTemplate(id) {
  return fetch(`${BASE}/plants/${id}/duplicate-template`, { method: "POST", credentials: "same-origin" }).then(handle);
}

// ---------- Users (admin-only, Phase 6a) ----------

export function fetchUsers() {
  return fetch(`${BASE}/users`, { credentials: "same-origin" }).then(handle);
}

export function inviteUser(data) {
  return fetch(`${BASE}/users`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    credentials: "same-origin",
    body: JSON.stringify(data),
  }).then(handle);
}

export function updateUser(id, data) {
  return fetch(`${BASE}/users/${id}`, {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    credentials: "same-origin",
    body: JSON.stringify(data),
  }).then(handle);
}

// ---------- All Plants (admin/manager-only, Phase 6b) ----------

export function fetchAllPlants() {
  return fetch(`${BASE}/plants-all`, { credentials: "same-origin" }).then(handle);
}

// ---------- My Plants (Phase 8a) ----------

export function fetchMyPlants() {
  return fetch(`${BASE}/plants`, { credentials: "same-origin" }).then(handle);
}

export function duplicatePlant(id) {
  return fetch(`${BASE}/plants/${id}/duplicate`, { method: "POST", credentials: "same-origin" }).then(handle);
}

export function renamePlant(id, name) {
  return fetch(`${BASE}/plants/${id}`, {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    credentials: "same-origin",
    body: JSON.stringify({ name }),
  }).then(handle);
}

export function deletePlant(id) {
  return fetch(`${BASE}/plants/${id}`, { method: "DELETE", credentials: "same-origin" }).then(handle);
}

// ---------- App settings (Phase 8a) ----------

export function fetchPublicSettings() {
  return fetch(`${BASE}/settings/public`, { credentials: "same-origin" }).then(handle);
}

export function fetchAllSettings() {
  return fetch(`${BASE}/settings`, { credentials: "same-origin" }).then(handle);
}

export function saveSettings(entries) {
  return fetch(`${BASE}/settings`, {
    method: "PUT",
    headers: { "Content-Type": "application/json" },
    credentials: "same-origin",
    body: JSON.stringify(entries),
  }).then(handle);
}

// ---------- Builder panels (Phase 8a) ----------

export function fetchPanels() {
  return fetch(`${BASE}/panels`, { credentials: "same-origin" }).then(handle);
}

export function fetchAllPanels() {
  return fetch(`${BASE}/panels/all`, { credentials: "same-origin" }).then(handle);
}

export function createPanel(data) {
  return fetch(`${BASE}/panels`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    credentials: "same-origin",
    body: JSON.stringify(data),
  }).then(handle);
}

export function updatePanel(id, data) {
  return fetch(`${BASE}/panels/${id}`, {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    credentials: "same-origin",
    body: JSON.stringify(data),
  }).then(handle);
}

export function deletePanel(id) {
  return fetch(`${BASE}/panels/${id}`, { method: "DELETE", credentials: "same-origin" }).then(handle);
}
