// My Plants (Phase 8a) -- a dedicated page for a user's own saved
// layouts, listing exactly what /api/plants already returns (owner-
// scoped, same as the Builder's own Save/Load dropdown). This doesn't
// replace that dropdown -- it's a better place to browse, rename,
// duplicate, or delete a layout than a cramped <select>.
import { fetchMyPlants, duplicatePlant, renamePlant, deletePlant, fetchPlantTemplates, setPlantTemplate, duplicatePlantTemplate } from "./api.js";

const role = window.__currentUserRole;
const canSeeTemplates = role === "admin" || role === "manager";

class MyPlantsApp {
  constructor() {
    this.plants = [];
    this.templates = [];
    this.els = {
      cards: document.getElementById("plant-cards"),
      status: document.getElementById("my-plants-status"),
      templatesSection: document.getElementById("templates-section"),
      templateCards: document.getElementById("template-cards"),
    };
    this.load();
  }

  async load() {
    try {
      this.plants = await fetchMyPlants();
      this.render();
      if (canSeeTemplates) {
        this.els.templatesSection.hidden = false;
        this.templates = await fetchPlantTemplates();
        this.renderTemplates();
      }
    } catch (err) {
      this.setStatus(`Couldn't load your plants: ${err.message}`, true);
    }
  }

  renderTemplates() {
    if (this.templates.length === 0) {
      this.els.templateCards.innerHTML = `<div class="plant-cards-empty">No standard layouts yet. ${role === "admin" ? 'Save one, then click "Make template" below.' : "Check back later."}</div>`;
      return;
    }
    this.els.templateCards.innerHTML = this.templates
      .map(
        (t) => `
        <div class="plant-card" data-id="${t.id}">
          <div class="plant-card-name">${escapeHtml(t.name)}</div>
          <div class="plant-card-meta">Updated ${new Date(t.updatedAt).toLocaleDateString()}</div>
          <div class="plant-card-actions">
            <button type="button" class="link-btn" data-action="use-template">Use this template</button>
          </div>
        </div>`
      )
      .join("");
    for (const btn of this.els.templateCards.querySelectorAll('[data-action="use-template"]')) {
      btn.addEventListener("click", () => this.onUseTemplate(btn.closest(".plant-card").dataset.id));
    }
  }

  async onUseTemplate(id) {
    try {
      await duplicatePlantTemplate(id);
      await this.load();
      this.setStatus("Added to My Plants.", false, true);
    } catch (err) {
      this.setStatus(`Couldn't use this template: ${err.message}`, true);
    }
  }

  async onToggleTemplate(id) {
    const plant = this.plants.find((p) => p.id === id);
    if (!plant) return;
    const makeTemplate = !plant.isTemplate;
    if (makeTemplate && !confirm(`Make "${plant.name}" a standard layout? Every manager will be able to duplicate it into their own plants.`)) return;
    try {
      await setPlantTemplate(id, makeTemplate);
      await this.load();
      this.setStatus(makeTemplate ? "Now a standard layout." : "No longer a standard layout.", false, true);
    } catch (err) {
      this.setStatus(`Couldn't update: ${err.message}`, true);
    }
  }

  render() {
    if (this.plants.length === 0) {
      this.els.cards.innerHTML = `<div class="plant-cards-empty">No saved plants yet. Build one in the Builder, then Save it.</div>`;
      return;
    }
    this.els.cards.innerHTML = this.plants
      .map(
        (p) => `
        <div class="plant-card" data-id="${p.id}">
          <div class="plant-card-name">${escapeHtml(p.name)}</div>
          <div class="plant-card-meta">Updated ${new Date(p.updatedAt).toLocaleDateString()} &middot; v${p.version}${p.isTemplate ? ' &middot; <b style="color:var(--brand-accent)">Standard layout</b>' : ""}</div>
          <div class="plant-card-actions">
            <a class="link-btn" href="index.html?plant=${encodeURIComponent(p.id)}">Open</a>
            <button type="button" class="link-btn" data-action="duplicate">Duplicate</button>
            <button type="button" class="link-btn" data-action="rename">Rename</button>
            ${role === "admin" ? `<button type="button" class="link-btn" data-action="toggle-template">${p.isTemplate ? "Unmake template" : "Make template"}</button>` : ""}
            <button type="button" class="link-btn danger-link" data-action="delete">Delete</button>
          </div>
        </div>`
      )
      .join("");

    for (const btn of this.els.cards.querySelectorAll('[data-action="duplicate"]')) {
      btn.addEventListener("click", () => this.onDuplicate(btn.closest(".plant-card").dataset.id));
    }
    for (const btn of this.els.cards.querySelectorAll('[data-action="toggle-template"]')) {
      btn.addEventListener("click", () => this.onToggleTemplate(btn.closest(".plant-card").dataset.id));
    }
    for (const btn of this.els.cards.querySelectorAll('[data-action="rename"]')) {
      btn.addEventListener("click", () => this.onRename(btn.closest(".plant-card").dataset.id));
    }
    for (const btn of this.els.cards.querySelectorAll('[data-action="delete"]')) {
      btn.addEventListener("click", () => this.onDelete(btn.closest(".plant-card").dataset.id));
    }
  }

  async onDuplicate(id) {
    try {
      await duplicatePlant(id);
      await this.load();
      this.setStatus("Duplicated.", false, true);
    } catch (err) {
      this.setStatus(`Couldn't duplicate: ${err.message}`, true);
    }
  }

  async onRename(id) {
    const existing = this.plants.find((p) => p.id === id);
    const name = prompt("New name for this plant:", existing?.name || "");
    if (!name || !name.trim()) return;
    try {
      await renamePlant(id, name.trim());
      await this.load();
      this.setStatus("Renamed.", false, true);
    } catch (err) {
      this.setStatus(`Couldn't rename: ${err.message}`, true);
    }
  }

  async onDelete(id) {
    const existing = this.plants.find((p) => p.id === id);
    if (!confirm(`Delete "${existing?.name || "this plant"}"? This cannot be undone.`)) return;
    try {
      await deletePlant(id);
      await this.load();
      this.setStatus("Deleted.", false, true);
    } catch (err) {
      this.setStatus(`Couldn't delete: ${err.message}`, true);
    }
  }

  setStatus(message, isError, autoHide) {
    this.els.status.textContent = message;
    this.els.status.classList.remove("hidden");
    this.els.status.classList.toggle("admin-status-error", !!isError);
    if (autoHide) setTimeout(() => this.els.status.classList.add("hidden"), 2000);
  }
}

function escapeHtml(str) {
  const div = document.createElement("div");
  div.textContent = str ?? "";
  return div.innerHTML;
}

function boot() {
  window.myPlantsApp = new MyPlantsApp();
}

if (document.readyState === "loading") {
  document.addEventListener("DOMContentLoaded", boot);
} else {
  boot();
}
