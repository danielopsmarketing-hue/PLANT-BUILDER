// Shared client-side auth check, used by every page that needs a logged-in
// user (Builder, Equipment Library, and the Phase 6 management pages).
// This is a UX convenience only -- redirecting an unauthenticated visitor
// to the login page -- not the security boundary. The real enforcement is
// server-side (requireAuth/requireRole on each API route); a page loading
// proves nothing on its own.

export async function requireLogin() {
  const res = await fetch("/api/auth/me", { credentials: "same-origin" });
  if (res.status === 401) {
    const here = encodeURIComponent(location.pathname + location.search);
    location.href = `/login.html?redirect=${here}`;
    return null;
  }
  return res.json();
}

export async function currentUser() {
  const res = await fetch("/api/auth/me", { credentials: "same-origin" });
  if (!res.ok) return null;
  return res.json();
}

export async function logout() {
  await fetch("/api/auth/logout", { method: "POST", credentials: "same-origin" });
  location.href = "/login.html";
}

// Renders the "Signed in as X (role) · Log out" indicator into the given
// container element, once the user is known.
export function renderUserBadge(container, user) {
  container.innerHTML = `
    <span class="user-badge-name">${escapeHtml(user.firstName)} ${escapeHtml(user.lastName)}</span>
    <span class="user-badge-role">${escapeHtml(user.role)}</span>
    <button type="button" id="btn-logout" class="link-btn">Log out</button>
  `;
  container.querySelector("#btn-logout").addEventListener("click", () => logout());
}

// Role-aware top nav (Phase 8a) -- replaces the old hard-coded nav that
// showed every link to every role regardless of whether they'd 403 on
// click (flagged in FEATURE-REVIEW.md). One definition, used by every
// page's boot script, so the set of links and who can see them lives in
// exactly one place.
const NAV_ITEMS = [
  { href: "home.html", label: "Home", roles: null },
  { href: "index.html", label: "Builder", roles: null },
  { href: "my-plants.html", label: "My Plants", roles: null },
  { href: "plants.html", label: "All Plants", roles: ["admin", "manager"] },
  { href: "settings.html", label: "Settings", roles: ["admin"] },
];

// Applies the subset of branding.* settings this pass actually wired up
// (text + two colors) to a page's brand mark and CSS custom properties.
// Not yet called from every page -- see NAV-REDESIGN-SPEC.md's "What's
// NOT built yet" for the rest of the rollout.
export function applyBranding(pub) {
  if (pub["branding.primaryColor"]) document.documentElement.style.setProperty("--brand-primary", pub["branding.primaryColor"]);
  if (pub["branding.accentColor"]) document.documentElement.style.setProperty("--brand-accent", pub["branding.accentColor"]);
  const mark = document.querySelector(".brand-mark");
  if (mark && pub["branding.logoText"]) mark.textContent = pub["branding.logoText"];
  const name = document.querySelector(".brand-name");
  if (name && pub["branding.appName"]) name.textContent = pub["branding.appName"];
  const tagline = document.querySelector(".brand-tagline");
  if (tagline && pub["branding.tagline"]) tagline.textContent = pub["branding.tagline"];
}

export function renderNav(container, user) {
  const here = location.pathname.split("/").pop() || "home.html";
  container.innerHTML = NAV_ITEMS
    .filter((item) => !item.roles || item.roles.includes(user.role))
    .map((item) => `<a href="${item.href}"${item.href === here ? ' class="active"' : ""}>${escapeHtml(item.label)}</a>`)
    .join("");
}

function escapeHtml(str) {
  const div = document.createElement("div");
  div.textContent = str ?? "";
  return div.innerHTML;
}
