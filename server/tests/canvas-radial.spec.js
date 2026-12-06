// Radial conveyors (Phase 8b item 5): right-click "Add Radial" on a
// conveyor node turns it into a conveyor-icon + dashed-swept-arc variant
// (node.radial = {angleStart, angleEnd, radius}). No standard P&ID symbol
// exists for this -- see PHASE-8B-SPEC.md item 5 for the research behind
// the arc-over-generic-glyph choice. Purely a visual/positional overlay:
// the node itself still drags, resizes, deletes, and duplicates normally.
const { test, expect } = require("@playwright/test");
const { loginAsAdmin } = require("./support/auth.js");

test.beforeEach(async ({ page }) => {
  await loginAsAdmin(page);
  await page.goto("/index.html");
  await page.waitForSelector(".catalog-item", { timeout: 10000 });
});

test("the context menu offers Add Radial only on a conveying-category node", async ({ page }) => {
  const result = await page.evaluate(() => {
    const app = window.plantBuilder;
    const conveyor = app.equipment.find((e) => e.category === "conveying");
    const other = app.equipment.find((e) => e.category !== "conveying");
    const conveyorNodeId = app.addNode(conveyor.id, 100, 100);
    const otherNodeId = app.addNode(other.id, 400, 100);

    const menuHtml = (nodeId) => {
      app.showContextMenu(50, 50, "node", nodeId);
      const html = app.els.contextMenu.innerHTML;
      app.hideContextMenu();
      return html;
    };
    return {
      conveyorMenu: menuHtml(conveyorNodeId),
      otherMenu: menuHtml(otherNodeId),
    };
  });
  expect(result.conveyorMenu).toContain("Add Radial");
  expect(result.otherMenu).not.toContain("Add Radial");
  expect(result.otherMenu).not.toContain("Remove Radial");
});

test("toggleRadial adds default angle/radius fields, and toggling again removes them", async ({ page }) => {
  const result = await page.evaluate(() => {
    const app = window.plantBuilder;
    const conveyor = app.equipment.find((e) => e.category === "conveying");
    const nodeId = app.addNode(conveyor.id, 100, 100);
    const node = app.nodes.get(nodeId);

    app.toggleRadial(node);
    const afterAdd = { ...app.nodes.get(nodeId).radial };

    app.toggleRadial(node);
    const afterRemove = app.nodes.get(nodeId).radial;

    return { afterAdd, afterRemove };
  });
  expect(result.afterAdd.angleStart).toBe(-40);
  expect(result.afterAdd.angleEnd).toBe(40);
  expect(result.afterAdd.radius).toBeGreaterThan(0);
  expect(result.afterRemove).toBeNull();
});

test("a radial node renders one arc and two spokes, with handles only while selected", async ({ page }) => {
  await page.evaluate(() => {
    const app = window.plantBuilder;
    const conveyor = app.equipment.find((e) => e.category === "conveying");
    const nodeId = app.addNode(conveyor.id, 100, 100);
    app.toggleRadial(app.nodes.get(nodeId));
    app.setSelection([]); // deselect so handles should be absent
    window.__radialNodeId = nodeId;
  });

  await expect.poll(() => page.evaluate(() => document.querySelectorAll(".radial-arc").length)).toBe(1);
  await expect.poll(() => page.evaluate(() => document.querySelectorAll(".radial-spoke").length)).toBe(2);
  expect(await page.evaluate(() => document.querySelectorAll(".radial-handle").length)).toBe(0);

  await page.evaluate(() => {
    const app = window.plantBuilder;
    app.selectOne("node", window.__radialNodeId);
  });
  await expect.poll(() => page.evaluate(() => document.querySelectorAll(".radial-handle").length)).toBe(3);
});

test("dragging the angle handle updates the angle as a single undo step", async ({ page }) => {
  const historyBefore = await page.evaluate(() => {
    const app = window.plantBuilder;
    const conveyor = app.equipment.find((e) => e.category === "conveying");
    const nodeId = app.addNode(conveyor.id, 100, 100);
    app.toggleRadial(app.nodes.get(nodeId));
    window.__radialNodeId = nodeId;
    return app.historyIndex;
  });

  // Drag the "end" angle handle to due south (90deg) of the pivot, using
  // the same clientX/clientY <-> world conversion app.js itself uses, so
  // this exercises the real event-driven drag path rather than calling
  // internal math directly.
  await page.evaluate(() => {
    const app = window.plantBuilder;
    const node = app.nodes.get(window.__radialNodeId);
    const pivot = { x: node.x + node.width / 2, y: node.y + node.height / 2 };
    const rect = app.els.viewport.getBoundingClientRect();
    const toClient = (worldX, worldY) => ({
      clientX: rect.left + worldX * app.view.scale + app.view.panX,
      clientY: rect.top + worldY * app.view.scale + app.view.panY,
    });
    const start = toClient(pivot.x, pivot.y);
    app.onRadialAngleHandleMouseDown({ stopPropagation() {}, preventDefault() {}, ...start }, node, "end");

    const target = toClient(pivot.x, pivot.y + node.radial.radius); // due south = 90deg
    window.dispatchEvent(new MouseEvent("mousemove", { clientX: target.clientX, clientY: target.clientY }));
    window.dispatchEvent(new MouseEvent("mouseup"));
  });

  const node = await page.evaluate(() => window.plantBuilder.nodes.get(window.__radialNodeId));
  expect(node.radial.angleEnd).toBeCloseTo(90, 0);

  const historyAfter = await page.evaluate(() => window.plantBuilder.historyIndex);
  expect(historyAfter).toBe(historyBefore + 1);
});

test("a radial node's radial field survives save and load intact", async ({ page }) => {
  await page.evaluate(() => {
    const app = window.plantBuilder;
    const conveyor = app.equipment.find((e) => e.category === "conveying");
    const nodeId = app.addNode(conveyor.id, 100, 100);
    app.toggleRadial(app.nodes.get(nodeId));
    app.nodes.get(nodeId).radial.angleEnd = 60;
  });

  const layoutId = await page.evaluate(async () => {
    const app = window.plantBuilder;
    const { saveLayout } = await import("/js/storage.js");
    return saveLayout("Radial persistence test", {
      id: null,
      nodes: Array.from(app.nodes.values()),
      connectors: [],
      shapes: [],
      lines: [],
      junctions: [],
    });
  });

  await page.reload();
  await page.waitForSelector(".catalog-item", { timeout: 10000 });
  await expect.poll(() => page.evaluate(() => window.plantBuilder.els.loadSelect.options.length)).toBeGreaterThan(1);
  await page.selectOption("#load-select", layoutId);
  await page.click("#btn-load");

  await expect.poll(() => page.evaluate(() => window.plantBuilder.nodes.size)).toBe(1);
  const restored = await page.evaluate(() => Array.from(window.plantBuilder.nodes.values())[0]);
  expect(restored.radial.angleStart).toBe(-40);
  expect(restored.radial.angleEnd).toBe(60);
});
