// Settings hub (Phase 8a): tabs, each one a self-contained section
// talking to its own slice of the backend (app_settings for Branding/
// Feature Flags, nav_panels for Builder Panels). See
// NAV-REDESIGN-SPEC.md for why this is tabs on one page rather than
// separate admin pages -- adding a new section later is "add a tab and
// a form", not a new page with its own nav entry.
import { fetchAllSettings, saveSettings, fetchAllPanels, createPanel, updatePanel, deletePanel, fetchProductLines, createProductLine, deleteProductLine } from "./api.js";

class SettingsApp {
  constructor() {
    this.settings = {};
    this.panels = [];
    this.productLines = [];
    this.editingPanelId = null;
    this.els = {
      status: document.getElementById("settings-status"),
      tabs: document.getElementById("settings-tabs"),
      logoText: document.getElementById("field-logo-text"),
      appName: document.getElementById("field-app-name"),
      tagline: document.getElementById("field-tagline"),
      primaryColor: document.getElementById("field-primary-color"),
      accentColor: document.getElementById("field-accent-color"),
      aiEnabled: document.getElementById("field-ai-enabled"),
      brandingForm: document.getElementById("branding-form"),
      panelForm: document.getElementById("panel-form"),
      panelFormCancel: document.getElementById("panel-form-cancel"),
      panelId: document.getElementById("field-panel-id"),
      panelTitle: document.getElementById("field-panel-title"),
      panelBody: document.getElementById("field-panel-body"),
      panelList: document.getElementById("panel-list"),
      productLineForm: document.getElementById("product-line-form"),
      productLineName: document.getElementById("field-product-line-name"),
      productLineList: document.getElementById("product-line-list"),
    };
    this.bindTabs();
    this.bindBranding();
    this.bindFlags();
    this.bindPanelForm();
    this.bindProductLineForm();
    this.load();
  }

  bindTabs() {
    this.els.tabs.addEventListener("click", (e) => {
      const btn = e.target.closest(".settings-tab");
      if (!btn) return;
      for (const t of this.els.tabs.querySelectorAll(".settings-tab")) t.classList.toggle("active", t === btn);
      for (const panel of document.querySelectorAll(".settings-panel")) {
        panel.classList.toggle("hidden", panel.id !== `tab-${btn.dataset.tab}`);
      }
    });
  }

  async load() {
    try {
      const rows = await fetchAllSettings();
      this.settings = Object.fromEntries(rows.map((r) => [r.key, r.value]));
      this.panels = await fetchAllPanels();
      this.productLines = await fetchProductLines();
      this.renderBranding();
      this.renderFlags();
      this.renderPanels();
      this.renderProductLines();
    } catch (err) {
      this.setStatus(`Couldn't load settings: ${err.message}`, true);
    }
  }

  // ---------- Branding ----------

  renderBranding() {
    this.els.logoText.value = this.settings["branding.logoText"] || "";
    this.els.appName.value = this.settings["branding.appName"] || "";
    this.els.tagline.value = this.settings["branding.tagline"] || "";
    this.els.primaryColor.value = this.settings["branding.primaryColor"] || "#123b6e";
    this.els.accentColor.value = this.settings["branding.accentColor"] || "#2f6fd6";
  }

  bindBranding() {
    this.els.brandingForm.addEventListener("submit", async (e) => {
      e.preventDefault();
      try {
        await saveSettings({
          "branding.logoText": this.els.logoText.value.trim() || "OPS",
          "branding.appName": this.els.appName.value.trim() || "OPS Group",
          "branding.tagline": this.els.tagline.value.trim(),
          "branding.primaryColor": this.els.primaryColor.value,
          "branding.accentColor": this.els.accentColor.value,
        });
        this.setStatus("Branding saved. Other pages pick it up next time they load.", false, true);
      } catch (err) {
        this.setStatus(`Couldn't save branding: ${err.message}`, true);
      }
    });
  }

  // ---------- Feature flags ----------

  renderFlags() {
    // fetchAllSettings() already coerces "true"/"false" strings to real
    // booleans (server/settings.js's listAll()) -- compare against the
    // boolean, not the string, or this is always true regardless of the
    // actual stored value.
    this.els.aiEnabled.checked = this.settings["builder.aiPanelEnabled"] !== false;
  }

  bindFlags() {
    this.els.aiEnabled.addEventListener("change", async () => {
      try {
        await saveSettings({ "builder.aiPanelEnabled": this.els.aiEnabled.checked });
        this.setStatus("Saved.", false, true);
      } catch (err) {
        this.setStatus(`Couldn't save: ${err.message}`, true);
        this.els.aiEnabled.checked = !this.els.aiEnabled.checked;
      }
    });
  }

  // ---------- Builder panels ----------

  renderPanels() {
    if (this.panels.length === 0) {
      this.els.panelList.innerHTML = `<p class="text-muted" style="font-size:13px">No panels yet.</p>`;
      return;
    }
    this.els.panelList.innerHTML = this.panels
      .map(
        (p) => `
        <div class="panel-row${p.enabled ? "" : " disabled"}" data-id="${p.id}">
          <div class="panel-row-main">
            <div class="panel-row-title">${escapeHtml(p.title)}${p.enabled ? "" : " (disabled)"}</div>
            <div class="panel-row-body">${escapeHtml(p.body) || "(no content)"}</div>
          </div>
          <button type="button" class="link-btn" data-action="toggle">${p.enabled ? "Disable" : "Enable"}</button>
          <button type="button" class="link-btn" data-action="edit">Edit</button>
          <button type="button" class="link-btn danger-link" data-action="delete">Delete</button>
        </div>`
      )
      .join("");

    for (const row of this.els.panelList.querySelectorAll(".panel-row")) {
      const id = row.dataset.id;
      row.querySelector('[data-action="toggle"]').addEventListener("click", () => this.onTogglePanel(id));
      row.querySelector('[data-action="edit"]').addEventListener("click", () => this.onEditPanel(id));
      row.querySelector('[data-action="delete"]').addEventListener("click", () => this.onDeletePanel(id));
    }
  }

  bindPanelForm() {
    this.els.panelForm.addEventListener("submit", async (e) => {
      e.preventDefault();
      const title = this.els.panelTitle.value.trim();
      const body = this.els.panelBody.value.trim();
      if (!title) return;
      try {
        if (this.editingPanelId) {
          await updatePanel(this.editingPanelId, { title, body });
        } else {
          await createPanel({ title, body, icon: "generic", kind: "placeholder" });
        }
        this.resetPanelForm();
        this.panels = await fetchAllPanels();
        this.renderPanels();
        this.setStatus("Saved.", false, true);
      } catch (err) {
        this.setStatus(`Couldn't save panel: ${err.message}`, true);
      }
    });
    this.els.panelFormCancel.addEventListener("click", () => this.resetPanelForm());
  }

  onEditPanel(id) {
    const panel = this.panels.find((p) => p.id === id);
    if (!panel) return;
    this.editingPanelId = id;
    this.els.panelId.value = id;
    this.els.panelTitle.value = panel.title;
    this.els.panelBody.value = panel.body;
    this.els.panelForm.querySelector('button[type="submit"]').textContent = "Save changes";
    this.els.panelFormCancel.hidden = false;
    this.els.panelTitle.focus();
  }

  resetPanelForm() {
    this.editingPanelId = null;
    this.els.panelForm.reset();
    this.els.panelForm.querySelector('button[type="submit"]').textContent = "Add panel";
    this.els.panelFormCancel.hidden = true;
  }

  async onTogglePanel(id) {
    const panel = this.panels.find((p) => p.id === id);
    if (!panel) return;
    try {
      await updatePanel(id, { enabled: !panel.enabled });
      this.panels = await fetchAllPanels();
      this.renderPanels();
    } catch (err) {
      this.setStatus(`Couldn't update panel: ${err.message}`, true);
    }
  }

  async onDeletePanel(id) {
    const panel = this.panels.find((p) => p.id === id);
    if (!confirm(`Delete the "${panel?.title || "panel"}" panel? This cannot be undone.`)) return;
    try {
      await deletePanel(id);
      if (this.editingPanelId === id) this.resetPanelForm();
      this.panels = await fetchAllPanels();
      this.renderPanels();
    } catch (err) {
      this.setStatus(`Couldn't delete panel: ${err.message}`, true);
    }
  }

  // ---------- Product lines ----------

  renderProductLines() {
    if (this.productLines.length === 0) {
      this.els.productLineList.innerHTML = `<p class="text-muted" style="font-size:13px">No product lines yet.</p>`;
      return;
    }
    this.els.productLineList.innerHTML = this.productLines
      .map(
        (line) => `
        <div class="panel-row" data-id="${line.id}">
          <div class="panel-row-main"><div class="panel-row-title">${escapeHtml(line.name)}</div></div>
          <button type="button" class="link-btn danger-link" data-action="delete-line">Delete</button>
        </div>`
      )
      .join("");
    for (const row of this.els.productLineList.querySelectorAll(".panel-row")) {
      row.querySelector('[data-action="delete-line"]').addEventListener("click", () => this.onDeleteProductLine(row.dataset.id));
    }
  }

  bindProductLineForm() {
    this.els.productLineForm.addEventListener("submit", async (e) => {
      e.preventDefault();
      const name = this.els.productLineName.value.trim();
      if (!name) return;
      try {
        await createProductLine(name);
        this.els.productLineForm.reset();
        this.productLines = await fetchProductLines();
        this.renderProductLines();
        this.setStatus("Saved.", false, true);
      } catch (err) {
        this.setStatus(`Couldn't add product line: ${err.message}`, true);
      }
    });
  }

  async onDeleteProductLine(id) {
    const line = this.productLines.find((l) => l.id === id);
    if (!confirm(`Delete "${line?.name || "this product line"}"? Equipment tagged with it becomes ungrouped (visible to everyone), and any user granted access to it loses that grant.`)) return;
    try {
      await deleteProductLine(id);
      this.productLines = await fetchProductLines();
      this.renderProductLines();
    } catch (err) {
      this.setStatus(`Couldn't delete product line: ${err.message}`, true);
    }
  }

  setStatus(message, isError, autoHide) {
    this.els.status.textContent = message;
    this.els.status.classList.remove("hidden");
    this.els.status.classList.toggle("admin-status-error", !!isError);
    if (autoHide) setTimeout(() => this.els.status.classList.add("hidden"), 2200);
  }
}

function escapeHtml(str) {
  const div = document.createElement("div");
  div.textContent = str ?? "";
  return div.innerHTML;
}

function boot() {
  window.settingsApp = new SettingsApp();
}

if (document.readyState === "loading") {
  document.addEventListener("DOMContentLoaded", boot);
} else {
  boot();
}
