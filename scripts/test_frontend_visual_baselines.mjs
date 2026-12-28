import { copyFileSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";
import { fileURLToPath, pathToFileURL } from "node:url";
import { CdpClient, closeChrome, delay } from "./lib/chromium-cdp.mjs";
import { spawnProcessTree, stopProcessTree } from "./lib/child-process-tree.mjs";
import { captureScreenshot, createPageSession, evaluate, getFreePort, startChrome } from "./lib/web-runtime-browser-session.mjs";
import { locateChromeForTesting } from "./lib/chromium-executable.mjs";

const repositoryRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const webRoot = path.join(repositoryRoot, "apps", "export-doc-web");
const webRequire = createRequire(path.join(webRoot, "package.json"));
const viteCli = path.join(path.dirname(webRequire.resolve("vite/package.json")), "bin", "vite.js");
const { default: pixelmatch } = await import(pathToFileURL(webRequire.resolve("pixelmatch")).href);
const { PNG } = webRequire("pngjs");
const outputRoot = path.join(repositoryRoot, "artifacts", "frontend-visual-baseline");
const approvedRoot = path.join(webRoot, "visual-baselines", "approved");
const diffRoot = path.join(outputRoot, "diffs");
const profileRoot = path.join(repositoryRoot, ".codex-runtime", "visual-baseline-chrome");
const browserExecutable = locateChromeForTesting(repositoryRoot, "headless-shell");
const axeSource = readFileSync(path.join(webRoot, "node_modules", "axe-core", "axe.min.js"), "utf8");
const updateApprovedBaselines = process.env.UPDATE_FRONTEND_VISUAL_BASELINES === "1";
// Windows native date fields and glyph rasterization differ across runners even with
// pinned Chromium/fonts. The measured runner difference was 0.331%; allow 0.5% while
// retaining overflow, geometry, text, interaction and accessibility assertions.
const maximumPixelDifferenceRatio = Number(process.env.FRONTEND_VISUAL_MAX_DIFF_RATIO ?? "0.005");
const pages = ["login", "login-expired", "dashboard", "query", "invoice", "invoiceParties", "hs", "singleWindow", "report", "state-loading", "state-empty", "state-error", "state-fatal", "state-offline", "state-offline-local", "state-service-unavailable", "state-permission", "state-route-redirect", "state-conflict", "state-feedback", "dialog"];
const allViewports = [
  { name: "desktop-1366", width: 1366, height: 768 },
  { name: "desktop-1920", width: 1920, height: 1080 },
  { name: "tablet-1024", width: 1024, height: 768 },
  { name: "mobile-390", width: 390, height: 844 },
];
const requestedViewports = (process.env.FRONTEND_VISUAL_VIEWPORT_FILTER ?? "").split(",").map(name => name.trim()).filter(Boolean);
const unknownViewports = requestedViewports.filter(name => !allViewports.some(viewport => viewport.name === name));
if (unknownViewports.length) throw new Error(`Unknown visual viewports: ${unknownViewports.join(", ")}`);
const viewports = requestedViewports.length ? allViewports.filter(viewport => requestedViewports.includes(viewport.name)) : allViewports;

mkdirSync(outputRoot, { recursive: true });
mkdirSync(approvedRoot, { recursive: true });
rmSync(diffRoot, { recursive: true, force: true });
mkdirSync(diffRoot, { recursive: true });
rmSync(profileRoot, { recursive: true, force: true });
mkdirSync(profileRoot, { recursive: true });

const port = await getFreePort();
// Launch Vite directly through the current Node runtime. On Windows, spawning
// `cmd /c npm run ...` allows the outer cmd process to exit while npm/Vite keep
// running, which makes process-tree cleanup lose the real server descendants.
const vite = spawnProcessTree(process.execPath, [
  viteCli,
  "--host", "127.0.0.1",
  "--port", String(port),
  "--strictPort",
], {
  cwd: webRoot,
  stdio: ["ignore", "pipe", "pipe"],
  windowsHide: true,
});
let viteOutput = "";
vite.stdout.on("data", (chunk) => { viteOutput += chunk.toString(); });
vite.stderr.on("data", (chunk) => { viteOutput += chunk.toString(); });

let chrome;
let cdp;
const results = [];
try {
  await waitForHttp(`http://127.0.0.1:${port}/visual-baseline.html`);
  chrome = await startChrome({ browserExecutable, userDataDir: profileRoot, timeoutMs: 30000 });
  cdp = await CdpClient.connect(chrome.browserWebSocketUrl);
  for (const viewport of viewports) {
    for (const pageName of pages) {
      // Isolate device metrics, focus and compositor state between visual scenes.
      const page = await createPageSession(cdp);
      await page.send("Emulation.setLocaleOverride", { locale: "zh-CN" });
      await page.send("Emulation.setTimezoneOverride", { timezoneId: "Asia/Shanghai" });
      await page.send("Emulation.setDeviceMetricsOverride", {
        width: viewport.width,
        height: viewport.height,
        deviceScaleFactor: 1,
        mobile: false,
      });
      await page.send("Emulation.setEmulatedMedia", {
        media: "screen",
        features: [{ name: "prefers-reduced-motion", value: "reduce" }],
      });
      const url = `http://127.0.0.1:${port}/visual-baseline.html?page=${pageName}`;
      await page.send("Page.navigate", { url });
      await waitForReady(page);
      const fonts = await evaluate(page, `(async () => {
        const faces = await Promise.all([400, 500, 700].map(weight =>
          document.fonts.load(weight + ' 14px "ExportDoc Visual Sans"', '中文 Aa0123')));
        return faces.every(matches => matches.length === 1 && matches[0].status === "loaded")
          && getComputedStyle(document.body).fontFamily.startsWith('"ExportDoc Visual Sans"');
      })()`, true);
      if (!fonts.value) throw new Error("The verified visual baseline fonts did not load.");
      await evaluate(page, "document.fonts?.ready ?? Promise.resolve()", false);
      await evaluate(page, `(() => {
        const style = document.createElement("style");
        style.dataset.visualRegressionStability = "true";
        style.textContent = "html{overflow-y:scroll!important;scrollbar-gutter:stable!important}*,*::before,*::after{animation:none!important;transition:none!important;caret-color:transparent!important;scroll-behavior:auto!important}";
        document.head.appendChild(style);
        document.activeElement?.blur?.();
      })()`, false);
      await delay(100);
      await evaluate(page, axeSource, false);
      const axeAudit = await evaluate(page, `(async () => {
        const result = await axe.run(document, { resultTypes: ["violations"] });
        return result.violations
          .filter((violation) => violation.impact === "critical" || violation.impact === "serious")
          .map((violation) => ({
            id: violation.id,
            impact: violation.impact,
            help: violation.help,
            nodes: violation.nodes.slice(0, 8).map((node) => ({ target: node.target, summary: node.failureSummary })),
          }));
      })()`, true);
      const audit = await evaluate(page, `(() => {
        const root = document.documentElement;
        const visible = (selector) => {
          const element = document.querySelector(selector);
          return !!element && getComputedStyle(element).display !== "none" && element.getBoundingClientRect().width > 0;
        };
        const unnamedButtons = [...document.querySelectorAll("button")].filter((button) =>
          !((button.textContent || "").trim() || button.getAttribute("aria-label") || button.getAttribute("title"))
        ).length;
        const unlabeledInputs = [...document.querySelectorAll("input, select, textarea")].filter((control) =>
          !(control.getAttribute("aria-label") || control.getAttribute("aria-labelledby") || control.closest("label"))
        ).length;
        const truncatedCriticalText = [...document.querySelectorAll("[data-visual-critical-text]")]
          .filter((element) => element.scrollWidth > element.clientWidth + 1)
          .map((element) => (element.textContent || "").trim());
        const partyControlOverflow = ${JSON.stringify(pageName)} === "invoiceParties"
          ? [...document.querySelectorAll(".invoice-party-group input, .invoice-party-group select, .invoice-party-group textarea")]
            .filter((control) => {
              if (control.getClientRects().length === 0) return false;
              const group = control.closest(".invoice-party-group");
              if (!group) return true;
              const controlRect = control.getBoundingClientRect();
              const groupRect = group.getBoundingClientRect();
              return controlRect.left < groupRect.left - 1 || controlRect.right > groupRect.right + 1;
            }).length
          : 0;
        const queryFilterContractDetails = (() => {
          const filterStack = document.querySelector(".query-filter-stack");
          const commonGrid = document.querySelector(".query-common-filter-grid");
          const advancedGrid = document.querySelector(".query-advanced-filter-grid");
          const advancedDetails = document.querySelector(".query-advanced-filters");
          const advancedSummary = document.querySelector(".query-advanced-filter-summary");
          if (!(filterStack instanceof HTMLElement)
            || !(commonGrid instanceof HTMLElement)
            || !(advancedGrid instanceof HTMLElement)
            || !(advancedDetails instanceof HTMLDetailsElement)
            || !(advancedSummary instanceof HTMLElement)) return null;
          const visibleElement = (element) => {
            if (!(element instanceof HTMLElement)) return false;
            const style = getComputedStyle(element);
            const rect = element.getBoundingClientRect();
            return style.display !== "none" && style.visibility !== "hidden" && rect.width > 0 && rect.height > 0;
          };
          const dateRange = commonGrid.querySelector(".query-date-range");
          const actions = document.querySelector(".query-toolbar-actions");
          const allFields = [...filterStack.querySelectorAll(".query-filter-field")];
          const labels = [...filterStack.querySelectorAll(".query-filter-field > span, .query-filter-field > .form-field-label, .query-filter-field > .form-field-label > span:first-child")].filter(visibleElement);
          const controls = [...filterStack.querySelectorAll("input, select")].filter(visibleElement);
          const commonGridStyle = getComputedStyle(commonGrid);
          const advancedGridStyle = getComputedStyle(advancedGrid);
          const dateRangeStyle = dateRange instanceof HTMLElement ? getComputedStyle(dateRange) : null;
          const commonGridColumnCount = commonGridStyle.gridTemplateColumns.split(/\\s+/u).filter(Boolean).length;
          const advancedGridColumnCount = advancedGridStyle.gridTemplateColumns.split(/\\s+/u).filter(Boolean).length;
          const dateRangeColumnCount = dateRangeStyle?.gridTemplateColumns.split(/\\s+/u).filter(Boolean).length ?? 0;
          const expectedCommonGridColumnCount = innerWidth <= 1180 ? 1 : 2;
          const expectedAdvancedGridColumnCount = innerWidth <= 680 ? 1 : innerWidth <= 1180 ? 2 : 4;
          const expectedDateRangeColumnCount = innerWidth <= 680 ? 1 : 2;
          const expectedFieldCount = 10;
          const expectedAdvancedOpen = innerWidth > 1180;
          const advancedSummaryVisible = visibleElement(advancedSummary);
          const advancedStateMatches = advancedDetails.open === expectedAdvancedOpen
            && advancedSummaryVisible === !expectedAdvancedOpen;
          const labelClipping = labels.filter((label) => label.scrollWidth > label.clientWidth + 1 || label.scrollHeight > label.clientHeight + 1)
            .map((label) => (label.textContent || "").trim());
          const controlOverflow = controls.filter((control) => {
            const field = control.closest(".query-filter-field");
            if (!(field instanceof HTMLElement)) return true;
            const controlRect = control.getBoundingClientRect();
            const fieldRect = field.getBoundingClientRect();
            return controlRect.left < fieldRect.left - 1 || controlRect.right > fieldRect.right + 1
              || controlRect.top < fieldRect.top - 1 || controlRect.bottom > fieldRect.bottom + 1;
          }).map((control) => ({ tag: control.tagName, className: control.className }));
          const fieldRects = allFields.map((field) => ({ className: field.className, rect: field.getBoundingClientRect() }));
          const fieldOverlapCount = fieldRects.flatMap((entry, index) => fieldRects.slice(index + 1).map((other) => ({ entry, other })))
            .filter(({ entry, other }) => Math.min(entry.rect.right, other.rect.right) - Math.max(entry.rect.left, other.rect.left) > 1
              && Math.min(entry.rect.bottom, other.rect.bottom) - Math.max(entry.rect.top, other.rect.top) > 1).length;
          const filterRect = filterStack.getBoundingClientRect();
          const actionsRect = actions instanceof HTMLElement ? actions.getBoundingClientRect() : null;
          const gridActionsOverlap = actionsRect
            ? Math.min(filterRect.right, actionsRect.right) - Math.max(filterRect.left, actionsRect.left) > 1
              && Math.min(filterRect.bottom, actionsRect.bottom) - Math.max(filterRect.top, actionsRect.top) > 1
            : true;
          const actionsPlacementMatches = actionsRect
            ? innerWidth <= 1180
              ? actionsRect.top >= filterRect.bottom - 1
              : actionsRect.left >= filterRect.right - 1
            : false;
          return {
            commonGridColumnCount,
            expectedCommonGridColumnCount,
            advancedGridColumnCount,
            expectedAdvancedGridColumnCount,
            dateRangeColumnCount,
            expectedDateRangeColumnCount,
            fieldCount: allFields.length,
            expectedFieldCount,
            advancedOpen: advancedDetails.open,
            advancedSummaryVisible,
            advancedStateMatches,
            labelClipping,
            controlOverflow,
            fieldOverlapCount,
            gridActionsOverlap,
            actionsPlacementMatches,
            passed: commonGridStyle.display === "grid"
              && advancedGridStyle.display === "grid"
              && dateRangeStyle?.display === "grid"
              && commonGridColumnCount === expectedCommonGridColumnCount
              && advancedGridColumnCount === expectedAdvancedGridColumnCount
              && dateRangeColumnCount === expectedDateRangeColumnCount
              && allFields.length === expectedFieldCount
              && advancedStateMatches
              && labelClipping.length === 0
              && controlOverflow.length === 0
              && fieldOverlapCount === 0
              && !gridActionsOverlap
              && actionsPlacementMatches,
          };
        })();
        const queryFilterContractPassed = queryFilterContractDetails?.passed ?? true;
        const reportLayout = ${JSON.stringify(pageName)} === "report"
          ? (() => {
              const selectors = [".template-selection-panel", ".template-user-panel", ".template-admin-panel", ".template-package-panel"];
              const panels = selectors.map((selector) => document.querySelector(selector));
              const rects = panels.map((panel) => panel?.getBoundingClientRect()).filter(Boolean);
              const currentTitle = document.querySelector(".report-template-current-title");
              const currentTitleRect = currentTitle?.getBoundingClientRect();
              const overlapCount = rects.flatMap((rect, index) => rects.slice(index + 1).map((other) => ({ rect, other })))
                .filter(({ rect, other }) => Math.min(rect.right, other.right) - Math.max(rect.left, other.left) > 1
                  && Math.min(rect.bottom, other.bottom) - Math.max(rect.top, other.top) > 1).length;
              const selectionFieldWidths = [...document.querySelectorAll(".template-selection-panel > label")]
                .map((field) => field.getBoundingClientRect().width);
              const managementControlsAbsent = panels.every((panel) => panel === null);
              const currentTitleFits = !currentTitleRect || currentTitleRect.right <= document.documentElement.clientWidth + 1;
              return {
                overlapCount,
                minimumSelectionFieldWidth: managementControlsAbsent ? 999 : selectionFieldWidths.length > 0 ? Math.min(...selectionFieldWidths) : 0,
                responsivePlacementMatches: managementControlsAbsent && currentTitleFits,
              };
            })()
          : { overlapCount: 0, minimumSelectionFieldWidth: 999, responsivePlacementMatches: true };
        const isShelllessPage = ["login", "login-expired", "state-fatal"].includes(${JSON.stringify(pageName)});
        const compactNavigationWidth = !isShelllessPage && ${viewport.width} >= 861 && ${viewport.width} <= 1180
          ? document.querySelector(".workspace-nav")?.getBoundingClientRect().width ?? 1000
          : null;
        const mobileNavigation = !isShelllessPage && ${viewport.width} <= 860
          ? (() => {
              const navigation = document.querySelector(".workspace-nav");
              const list = document.querySelector(".nav-list");
              const toggle = document.querySelector(".mobile-nav-toggle");
              const content = document.querySelector(".workspace-content");
              return {
                initiallyClosed: Boolean(navigation && list && toggle)
                  && getComputedStyle(list).display === "none"
                  && toggle.getAttribute("aria-expanded") === "false"
                  && navigation.getBoundingClientRect().height <= 96,
                firstContentTop: content?.getBoundingClientRect().top ?? 9999,
              };
            })()
          : { initiallyClosed: true, firstContentTop: 0 };
        const connectivityNoticeMatches = ${JSON.stringify(pageName)} === "state-offline"
          ? visible(".workspace-connectivity-notice")
          : ${JSON.stringify(pageName)} === "state-offline-local"
            ? !visible(".workspace-connectivity-notice")
            : true;
        const routeRedirectNoticeMatches = ${JSON.stringify(pageName)} === "state-route-redirect"
          ? visible(".workspace-global-notice .inline-notice") && visible(".workspace-global-notice button")
          : true;
        const serviceUnavailableNoticeMatches = ${JSON.stringify(pageName)} === "state-service-unavailable"
          ? visible(".workspace-service-notice") && visible(".workspace-service-notice button")
          : true;
        return {
          title: document.title,
          scrollWidth: root.scrollWidth,
          clientWidth: root.clientWidth,
          horizontalOverflow: root.scrollWidth > root.clientWidth + 1,
          unnamedButtons,
          unlabeledInputs,
          truncatedCriticalText,
          partyControlOverflow,
          queryFilterContractPassed,
          queryFilterContractDetails,
          reportPanelOverlapCount: reportLayout.overlapCount,
          reportMinimumSelectionFieldWidth: reportLayout.minimumSelectionFieldWidth,
          reportResponsivePlacementMatches: reportLayout.responsivePlacementMatches,
          compactNavigationWidth,
          mobileNavigationInitiallyClosed: mobileNavigation.initiallyClosed,
          mobileFirstContentTop: mobileNavigation.firstContentTop,
          connectivityNoticeMatches,
          routeRedirectNoticeMatches,
          serviceUnavailableNoticeMatches,
          invoiceDetailColumnCount: ${JSON.stringify(pageName)} === "invoice" ? document.querySelectorAll(".item-editor-table thead th").length : null,
          workspaceNavigation: isShelllessPage ? true : visible(".workspace-nav"),
          expectedStickyControl: ${JSON.stringify(pageName)} === "invoice" ? visible(".document-editor-sticky-actions")
            : ${JSON.stringify(pageName)} === "report" ? visible(".report-template-sticky-header") : true,
          expectedDialog: ${JSON.stringify(pageName)} === "dialog" ? visible('[role="dialog"][aria-modal="true"]') : true,
        };
      })()`, true);
      const value = audit.value;
      let mobileNavigationInteractionValue;
      if (pageName === "dialog" && viewport.width <= 860) {
        const protectedNavigation = await evaluate(page, `(() => {
          const toggle = document.querySelector(".mobile-nav-toggle");
          const list = document.querySelector(".nav-list");
          const dialog = document.querySelector('[role="dialog"][aria-modal="true"]');
          if (!(toggle instanceof HTMLButtonElement) || !(list instanceof HTMLElement) || !(dialog instanceof HTMLElement)) {
            return { ready: false };
          }
          const rect = toggle.getBoundingClientRect();
          return {
            ready: true,
            x: rect.left + rect.width / 2,
            y: rect.top + rect.height / 2,
            backgroundIsInert: Boolean(toggle.closest("[inert]")),
            initiallyClosed: toggle.getAttribute("aria-expanded") === "false"
              && getComputedStyle(list).display === "none"
              && !document.querySelector(".workspace-nav-backdrop"),
          };
        })()`, true);
        const protectedValue = protectedNavigation.value ?? { ready: false };
        if (protectedValue.ready && Number.isFinite(protectedValue.x) && Number.isFinite(protectedValue.y)) {
          await page.send("Input.dispatchMouseEvent", {
            type: "mousePressed",
            x: protectedValue.x,
            y: protectedValue.y,
            button: "left",
            clickCount: 1,
          });
          await page.send("Input.dispatchMouseEvent", {
            type: "mouseReleased",
            x: protectedValue.x,
            y: protectedValue.y,
            button: "left",
            clickCount: 1,
          });
          await delay(50);
        }
        const protectedNavigationAfterClick = await evaluate(page, `(() => {
          const toggle = document.querySelector(".mobile-nav-toggle");
          const list = document.querySelector(".nav-list");
          const dialog = document.querySelector('[role="dialog"][aria-modal="true"]');
          return {
            remainedClosed: toggle instanceof HTMLButtonElement
              && list instanceof HTMLElement
              && toggle.getAttribute("aria-expanded") === "false"
              && getComputedStyle(list).display === "none"
              && !document.querySelector(".workspace-nav-backdrop"),
            dialogStillOpen: dialog instanceof HTMLElement,
          };
        })()`, true);
        const protectedAfterValue = protectedNavigationAfterClick.value ?? {};
        mobileNavigationInteractionValue = {
          mobileNavigationInteractionPassed: protectedValue.ready
            && protectedValue.backgroundIsInert
            && protectedValue.initiallyClosed
            && protectedAfterValue.remainedClosed
            && protectedAfterValue.dialogStillOpen,
        };
      } else {
        const mobileNavigationInteraction = await evaluate(page, `(async () => {
          const isShelllessPage = ["login", "login-expired", "state-fatal"].includes(${JSON.stringify(pageName)});
          if (isShelllessPage || ${viewport.width} > 860) {
            return { mobileNavigationInteractionPassed: true };
          }
          const toggle = document.querySelector(".mobile-nav-toggle");
          const list = document.querySelector(".nav-list");
          const settle = () => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));
          if (!(toggle instanceof HTMLButtonElement) || !(list instanceof HTMLElement)) {
            return { mobileNavigationInteractionPassed: false };
          }
          toggle.click();
          await settle();
          const opened = toggle.getAttribute("aria-expanded") === "true"
            && getComputedStyle(list).display !== "none"
            && Boolean(document.querySelector(".workspace-nav-backdrop"));
          window.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
          await settle();
          const closed = toggle.getAttribute("aria-expanded") === "false"
            && getComputedStyle(list).display === "none"
            && !document.querySelector(".workspace-nav-backdrop")
            && document.activeElement === toggle;
          return { mobileNavigationInteractionPassed: opened && closed };
        })()`, true);
        mobileNavigationInteractionValue = mobileNavigationInteraction.value ?? { mobileNavigationInteractionPassed: false };
      }
      if (pageName === "dialog") {
        const keyboard = await evaluate(page, `(() => {
          const dialog = document.querySelector('[role="dialog"][aria-modal="true"]');
          const buttons = [...dialog.querySelectorAll('button:not(:disabled)')];
          const hidden = document.createElement('button');
          hidden.hidden = true;
          dialog.append(hidden);
          buttons.at(-1).focus();
          const tab = new KeyboardEvent('keydown', { key: 'Tab', bubbles: true, cancelable: true });
          document.activeElement.dispatchEvent(tab);
          const wrapped = tab.defaultPrevented && document.activeElement === buttons[0];
          hidden.remove();
          buttons.forEach(button => { button.disabled = true; });
          dialog.focus();
          const emptyTab = new KeyboardEvent('keydown', { key: 'Tab', bubbles: true, cancelable: true });
          dialog.dispatchEvent(emptyTab);
          const emptyTrapped = emptyTab.defaultPrevented && document.activeElement === dialog;
          buttons.forEach(button => { button.disabled = false; });
          document.activeElement.blur();
          return { wrapped, emptyTrapped };
        })()`, true);
        if (!keyboard.value?.wrapped || !keyboard.value?.emptyTrapped) {
          throw new Error(`Dialog keyboard regression at ${viewport.name}: ${JSON.stringify(keyboard.value)}`);
        }
      }
      const screenshotPath = path.join(outputRoot, `${pageName}-${viewport.name}.png`);
      await captureScreenshot(page, screenshotPath, { captureBeyondViewport: false });
      const approvedPath = path.join(approvedRoot, path.basename(screenshotPath));
      if (updateApprovedBaselines) copyFileSync(screenshotPath, approvedPath);
      let pixelComparison = compareScreenshot({ screenshotPath, approvedPath, diffRoot, maximumPixelDifferenceRatio });
      let pixelComparisonAttempts = 1;
      while (!updateApprovedBaselines && !pixelComparison.passed && pixelComparisonAttempts < 3) {
        // Chromium can occasionally capture one frame before font/border rasterization has
        // fully settled even after the DOM readiness contract is true. Retry only a failed
        // pixel comparison so real, repeatable regressions still fail without slowing every
        // visual scene or weakening the approved difference threshold.
        await evaluate(page, "document.fonts?.ready ?? Promise.resolve()", false);
        await delay(250);
        await captureScreenshot(page, screenshotPath, { captureBeyondViewport: false });
        pixelComparison = compareScreenshot({ screenshotPath, approvedPath, diffRoot, maximumPixelDifferenceRatio });
        pixelComparisonAttempts += 1;
      }
      const axeViolations = axeAudit.value ?? [];
      const passed = !value.horizontalOverflow && value.unnamedButtons === 0 && value.unlabeledInputs === 0
        && axeViolations.length === 0
        && value.truncatedCriticalText.length === 0
        && value.partyControlOverflow === 0
        && (pageName !== "query" || value.queryFilterContractPassed)
        && value.reportPanelOverlapCount === 0
        && value.reportMinimumSelectionFieldWidth >= 128
        && value.reportResponsivePlacementMatches
        && (value.compactNavigationWidth === null || value.compactNavigationWidth <= 80)
        && value.mobileNavigationInitiallyClosed
        && (viewport.width > 860 || value.mobileFirstContentTop <= viewport.height * 0.6)
        && mobileNavigationInteractionValue.mobileNavigationInteractionPassed
        && value.connectivityNoticeMatches
        && value.routeRedirectNoticeMatches
        && value.serviceUnavailableNoticeMatches
        && (value.invoiceDetailColumnCount === null || value.invoiceDetailColumnCount >= 20)
        && value.workspaceNavigation && value.expectedStickyControl && value.expectedDialog
        && pixelComparison.passed;
      results.push({ page: pageName, viewport, url, screenshotPath, approvedPath, pixelComparison, pixelComparisonAttempts, passed, axeViolations, ...value, ...mobileNavigationInteractionValue });
      await cdp.send("Target.closeTarget", { targetId: page.targetId });
    }
  }

  const summary = {
    generatedAt: new Date().toISOString(),
    browserExecutable,
    approvedBaselinesUpdated: updateApprovedBaselines,
    maximumPixelDifferenceRatio,
    passed: results.every((result) => result.passed),
    results,
  };
  writeFileSync(path.join(outputRoot, "summary.json"), `${JSON.stringify(summary, null, 2)}\n`, "utf8");
  if (!summary.passed) {
    const failed = results.filter((result) => !result.passed).map((result) => `${result.page}/${result.viewport.name}: ${JSON.stringify(result)}`);
    throw new Error(`Frontend visual baseline checks failed:\n${failed.join("\n")}`);
  }
  console.log(`frontend visual baselines passed (${results.length} scenes)`);
} finally {
  cdp?.close();
  if (chrome) await closeChrome(chrome.browserWebSocketUrl, chrome.process);
  await stopProcessTree(vite);
  await delay(250);
  rmSync(profileRoot, { recursive: true, force: true });
}

function compareScreenshot({ screenshotPath, approvedPath, diffRoot, maximumPixelDifferenceRatio }) {
  if (!existsSync(approvedPath)) {
    return { status: "missing-approved-baseline", passed: false, differentPixels: null, differenceRatio: null, diffPath: null };
  }
  const actual = PNG.sync.read(readFileSync(screenshotPath));
  const approved = PNG.sync.read(readFileSync(approvedPath));
  if (actual.width !== approved.width || actual.height !== approved.height) {
    return {
      status: "dimension-mismatch",
      passed: false,
      actualSize: `${actual.width}x${actual.height}`,
      approvedSize: `${approved.width}x${approved.height}`,
      differentPixels: actual.width * actual.height,
      differenceRatio: 1,
      diffPath: null,
    };
  }
  const diff = new PNG({ width: actual.width, height: actual.height });
  const differentPixels = pixelmatch(actual.data, approved.data, diff.data, actual.width, actual.height, {
    threshold: 0.1,
    includeAA: false,
  });
  const differenceRatio = differentPixels / (actual.width * actual.height);
  const passed = differenceRatio <= maximumPixelDifferenceRatio;
  const candidateDiffPath = path.join(diffRoot, path.basename(screenshotPath));
  const diffPath = passed ? null : candidateDiffPath;
  if (passed) rmSync(candidateDiffPath, { force: true });
  if (diffPath) writeFileSync(diffPath, PNG.sync.write(diff));
  return { status: passed ? "matched" : "pixel-difference", passed, differentPixels, differenceRatio, diffPath };
}

async function waitForHttp(url) {
  for (let attempt = 0; attempt < 120; attempt += 1) {
    if (vite.exitCode !== null) throw new Error(`Vite exited before startup.\n${viteOutput}`);
    const response = await fetch(url).catch(() => null);
    if (response?.ok) return;
    await delay(100);
  }
  throw new Error(`Timed out waiting for Vite.\n${viteOutput}`);
}

async function waitForReady(page) {
  for (let attempt = 0; attempt < 150; attempt += 1) {
    const result = await evaluate(page, "document.documentElement.dataset.visualBaselineReady === 'true'", true).catch(() => null);
    if (result?.value === true) {
      await delay(150);
      return;
    }
    await delay(100);
  }
  throw new Error("Visual baseline page did not become ready.");
}
