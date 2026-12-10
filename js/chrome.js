/* ==========================================================================
   Shared Portfolio Chrome — Full Section Nav & Progress Hairline
   ========================================================================== */

const NAV_SECTIONS = [
  { id: "about", label: "About" },
  { id: "research", label: "I. Research" },
  { id: "experience", label: "II. Experience" },
  { id: "contact", label: "III. Contact" },
  { id: "collaborators", label: "IV. Collaborators" },
  { id: "publications", label: "V. Publications" },
];

export const prefersReducedMotion = () =>
  window.matchMedia("(prefers-reduced-motion: reduce)").matches;

let revealObserver = null;
let toastTimer = null;
let activeThemeTransition = null;
let themeSwitchTimer = null;
let zoomPulseTimer = null;
let activeViewAnims = [];
let viewSwitchFinalize = null;
let scrollRestoreRaf = 0;

const THEME_KEY = "site_theme";

const THEME_ICONS = {
  moon: '<svg viewBox="0 0 16 16" width="13" height="13" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M13.5 9.8A5.7 5.7 0 0 1 6.2 2.5a5.8 5.8 0 1 0 7.3 7.3z"/></svg>',
  sun: '<svg viewBox="0 0 16 16" width="13" height="13" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="8" cy="8" r="3"/><path d="M8 1.5v1.4M8 13.1v1.4M1.5 8h1.4M13.1 8h1.4M3.4 3.4l1 1M11.6 11.6l1 1M12.6 3.4l-1 1M4.4 11.6l-1 1"/></svg>',
};

const getSystemTheme = () =>
  window.matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light";

function getStoredOverride() {
  try {
    const val = localStorage.getItem(THEME_KEY);
    return val === "dark" || val === "light" ? val : null;
  } catch {
    return null;
  }
}

function getPreferredTheme() {
  return getStoredOverride() || getSystemTheme();
}

function applyTheme(theme, persist = false, deferMeta = false) {
  const isDark = theme === "dark";
  if (isDark) document.documentElement.dataset.theme = "dark";
  else delete document.documentElement.dataset.theme;

  if (!deferMeta) {
    document.querySelector('meta[name="theme-color"]')?.setAttribute("content", isDark ? "#121316" : "#faf9f7");
  }
  if (persist) {
    try {
      const next = isDark ? "dark" : "light";
      if (next === getSystemTheme()) localStorage.removeItem(THEME_KEY);
      else localStorage.setItem(THEME_KEY, next);
    } catch { /* ignore storage */ }
  }

  const themeBtn = document.querySelector('button[data-action="toggle-theme"]');
  if (themeBtn) {
    themeBtn.setAttribute("aria-pressed", String(isDark));
    themeBtn.setAttribute("aria-label", isDark ? "Switch to light theme" : "Switch to dark theme");
    themeBtn.innerHTML = isDark ? `${THEME_ICONS.sun}<span>Light</span>` : `${THEME_ICONS.moon}<span>Dark</span>`;
  }
  window.dispatchEvent(new CustomEvent("theme:change", { detail: { theme: isDark ? "dark" : "light" } }));
}

function switchTheme(nextTheme) {
  if (prefersReducedMotion()) {
    applyTheme(nextTheme, true, false);
    return;
  }

  if (typeof document.startViewTransition !== "function") {
    clearTimeout(themeSwitchTimer);
    document.documentElement.dataset.themeSwitching = "true";
    applyTheme(nextTheme, true, false);
    themeSwitchTimer = setTimeout(() => {
      delete document.documentElement.dataset.themeSwitching;
    }, 840);
    return;
  }

  try {
    activeThemeTransition?.skipTransition?.();
  } catch { /* ignore stale transition */ }

  const endRadius = Math.ceil(Math.hypot(window.innerWidth, window.innerHeight));
  document.documentElement.style.setProperty("--vt-radius", `${endRadius}px`);
  document.documentElement.dataset.themeTransitioning = "true";
  window.dispatchEvent(new CustomEvent("theme:transition-start"));

  const vt = document.startViewTransition(() => {
    applyTheme(nextTheme, true, true);
  });
  activeThemeTransition = vt;

  vt.finished.finally(() => {
    if (activeThemeTransition === vt) {
      activeThemeTransition = null;
      delete document.documentElement.dataset.themeTransitioning;
      const isDark = document.documentElement.dataset.theme === "dark";
      document.querySelector('meta[name="theme-color"]')?.setAttribute("content", isDark ? "#121316" : "#faf9f7");
      window.dispatchEvent(new CustomEvent("theme:transition-end"));
    }
  });
}

const DROPDOWN_CHEVRON = '<svg viewBox="0 0 12 12" width="11" height="11" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M2.5 4.25L6 7.75L9.5 4.25"/></svg>';
const CONTROL_ICONS = {
  top: '<svg viewBox="0 0 16 16" width="15" height="15" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3.5 3h9"/><path d="M8 13.5V6"/><path d="M4.75 9.25L8 6l3.25 3.25"/></svg>',
  zoomIn: '<svg viewBox="0 0 16 16" width="15" height="15" fill="none" stroke="currentColor" stroke-width="1.55" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="7" cy="7" r="4.5"/><path d="M10.4 10.4L13.75 13.75"/><path d="M7 5v4"/><path d="M5 7h4"/></svg>',
  zoomOut: '<svg viewBox="0 0 16 16" width="15" height="15" fill="none" stroke="currentColor" stroke-width="1.55" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="7" cy="7" r="4.5"/><path d="M10.4 10.4L13.75 13.75"/><path d="M5 7h4"/></svg>',
  bottom: '<svg viewBox="0 0 16 16" width="15" height="15" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3.5 13h9"/><path d="M8 2.5V10"/><path d="M4.75 6.75L8 10l3.25-3.25"/></svg>',
};

const dropdownControllers = new WeakMap();
let dropdownGlobalsBound = false;

function closeAllDropdowns(exceptWrap = null) {
  document.querySelectorAll('div[data-role="dropdown"][data-open="true"]').forEach((wrap) => {
    if (wrap === exceptWrap) return;
    wrap.dataset.open = "false";
    wrap.querySelector('button[data-role="dropdown-trigger"]')?.setAttribute("aria-expanded", "false");
  });
}

function bindDropdownGlobals() {
  if (dropdownGlobalsBound) return;
  dropdownGlobalsBound = true;
  document.addEventListener("click", (event) => {
    if (!event.target.closest('div[data-role="dropdown"]')) closeAllDropdowns();
  });
  document.addEventListener("keydown", (event) => {
    if (event.key !== "Escape") return;
    const openWrap = document.querySelector('div[data-role="dropdown"][data-open="true"]');
    if (!openWrap) return;
    closeAllDropdowns();
    openWrap.querySelector('button[data-role="dropdown-trigger"]')?.focus({ preventScroll: true });
  });
}

export function switchMainView(targetView, { scrollHash = "", updateHash = true, instant = false } = {}) {
  const stage = document.querySelector('div[data-role="view-stage"]');
  const portfolioEl = stage?.querySelector('[data-view="portfolio"]');
  const extrasEl = stage?.querySelector('[data-view="extras"]');
  if (!stage || !portfolioEl || !extrasEl) return false;

  const isTargetExtras = targetView === "extras";
  const nextView = isTargetExtras ? "extras" : "portfolio";
  const currentView = stage.dataset.activeView || "portfolio";

  const scrollInstantTo = (topY) => {
    cancelAnimationFrame(scrollRestoreRaf);
    const html = document.documentElement;
    html.style.scrollBehavior = "auto";
    window.scrollTo({ top: topY, left: window.scrollX, behavior: "instant" });
    html.scrollTop = topY;
    scrollRestoreRaf = requestAnimationFrame(() => {
      scrollRestoreRaf = requestAnimationFrame(() => {
        html.style.scrollBehavior = "";
        scrollRestoreRaf = 0;
      });
    });
  };

  const syncNavActive = (viewName, hashTarget = "") => {
    const header = document.getElementById("site-header");
    if (!header) return;
    const extrasLink = header.querySelector('nav > ul a[data-role="extras-link"]');
    const secLinks = [...header.querySelectorAll('nav > ul a:not([data-role="extras-link"])')];
    if (viewName === "extras") {
      secLinks.forEach((a) => a.removeAttribute("aria-current"));
      extrasLink?.setAttribute("aria-current", "page");
    } else {
      extrasLink?.removeAttribute("aria-current");
      if (hashTarget && hashTarget !== "#top") {
        secLinks.forEach((a) => {
          if (a.getAttribute("href") === hashTarget) a.setAttribute("aria-current", "true");
          else a.removeAttribute("aria-current");
        });
      }
    }
  };

  const writeHash = (viewName, hashTarget) => {
    if (!updateHash) return;
    const nextHash = viewName === "extras" ? (hashTarget || "#extras") : (hashTarget && hashTarget !== "#top" ? hashTarget : "");
    const nextUrl = `${window.location.pathname}${window.location.search}${nextHash}`;
    if (`${window.location.pathname}${window.location.search}${window.location.hash}` !== nextUrl) {
      history.pushState(null, "", nextUrl);
    }
  };

  if (currentView === nextView && !activeViewAnims.length) {
    syncNavActive(nextView, scrollHash);
    writeHash(nextView, scrollHash);
    if (scrollHash === "#top" || (!scrollHash && nextView === "extras")) {
      window.scrollTo({ top: 0, behavior: prefersReducedMotion() || instant ? "auto" : "smooth" });
    } else if (scrollHash) {
      const targetEl = document.querySelector(scrollHash);
      targetEl?.scrollIntoView({ behavior: prefersReducedMotion() || instant ? "auto" : "smooth" });
    }
    return true;
  }

  if (activeViewAnims.length) {
    activeViewAnims.forEach((a) => { try { a.cancel(); } catch { /* ignore */ } });
    activeViewAnims = [];
    viewSwitchFinalize?.(true);
    viewSwitchFinalize = null;
  }

  const fromEl = currentView === "extras" ? extrasEl : portfolioEl;
  const toEl = isTargetExtras ? extrasEl : portfolioEl;
  const actualFromView = stage.dataset.activeView || currentView;
  if (actualFromView === nextView) {
    return switchMainView(nextView, { scrollHash, updateHash, instant });
  }

  stage.dataset.activeView = nextView;
  syncNavActive(nextView, scrollHash);
  writeHash(nextView, scrollHash);

  const resolveTargetScroll = (containerEl) => {
    if (!scrollHash || scrollHash === "#top") return 0;
    const targetEl = containerEl.querySelector(scrollHash) || document.getElementById(scrollHash.slice(1));
    if (!targetEl || !containerEl.contains(targetEl)) return 0;
    const zoom = Number.parseFloat(getComputedStyle(stage).zoom || "1") || 1;
    const stageRect = stage.getBoundingClientRect();
    const docTopOfStage = stageRect.top + window.scrollY;
    const targetRect = targetEl.getBoundingClientRect();
    const margin = Number.parseFloat(getComputedStyle(targetEl).scrollMarginTop || "76") || 76;
    const targetInStageVisual = targetRect.top - stageRect.top;
    const rawY = Math.max(0, Math.round(docTopOfStage + targetInStageVisual - margin));
    const footerEl = document.getElementById("site-footer");
    const footerH = (footerEl?.offsetHeight || 80) * zoom;
    const maxY = Math.max(0, Math.round(docTopOfStage + containerEl.offsetHeight * zoom + footerH - window.innerHeight));
    return Math.min(rawY, maxY);
  };

  if (instant || prefersReducedMotion()) {
    fromEl.hidden = true;
    fromEl.dataset.state = "inactive";
    toEl.hidden = false;
    toEl.dataset.state = "active";
    const finalY = resolveTargetScroll(toEl);
    scrollInstantTo(finalY);
    window.dispatchEvent(new CustomEvent("view:change", { detail: { view: nextView } }));
    return true;
  }

  const zoom = Number.parseFloat(getComputedStyle(stage).zoom || "1") || 1;
  const startScrollY = window.scrollY;
  const stageStartRect = stage.getBoundingClientRect();
  const docTopOfStage = stageStartRect.top + startScrollY;
  const stageWidth = stage.offsetWidth;
  const outHeight = fromEl.offsetHeight;

  toEl.style.position = "absolute";
  toEl.style.top = "0px";
  toEl.style.left = "0";
  toEl.style.right = "0";
  toEl.style.visibility = "hidden";
  toEl.hidden = false;
  toEl.dataset.state = "entering";

  const inHeight = toEl.offsetHeight;
  let finalScrollY = 0;
  if (scrollHash && scrollHash !== "#top") {
    const targetEl = toEl.querySelector(scrollHash) || document.getElementById(scrollHash.slice(1));
    if (targetEl && toEl.contains(targetEl)) {
      const stageRect = stage.getBoundingClientRect();
      const targetRect = targetEl.getBoundingClientRect();
      const margin = Number.parseFloat(getComputedStyle(targetEl).scrollMarginTop || "76") || 76;
      const targetInStageVisual = targetRect.top - stageRect.top;
      const rawY = Math.max(0, Math.round(docTopOfStage + targetInStageVisual - margin));
      const footerEl = document.getElementById("site-footer");
      const footerH = (footerEl?.offsetHeight || 80) * zoom;
      const maxY = Math.max(0, Math.round(docTopOfStage + inHeight * zoom + footerH - window.innerHeight));
      finalScrollY = Math.min(rawY, maxY);
    }
  }

  const toTopStagePx = (startScrollY - finalScrollY) / zoom;

  fromEl.style.position = "absolute";
  fromEl.style.top = "0px";
  fromEl.style.left = "0";
  fromEl.style.right = "0";
  fromEl.dataset.state = "leaving";

  toEl.style.top = `${toTopStagePx}px`;
  toEl.querySelectorAll('[data-reveal]:not([data-reveal="visible"])').forEach((el) => {
    if (el.getBoundingClientRect().top <= window.innerHeight + 120) el.dataset.reveal = "visible";
  });
  void toEl.offsetHeight;
  toEl.style.visibility = "visible";

  const tempHeight = Math.max(outHeight, Math.max(0, toTopStagePx) + inHeight);
  stage.style.minWidth = `${stageWidth}px`;
  stage.style.minHeight = `${Math.ceil(tempHeight)}px`;
  stage.dataset.switching = "true";
  document.documentElement.dataset.viewSwitching = "true";

  // Slide right-to-left when entering Extras, left-to-right when returning to Portfolio
  const toStartX = isTargetExtras ? "102%" : "-102%";
  const fromEndX = isTargetExtras ? "-102%" : "102%";
  const timing = { duration: 860, easing: "cubic-bezier(0.34, 1.32, 0.64, 1)", fill: "forwards" };

  let settled = false;
  const finalize = (cancelled = false) => {
    if (settled) return;
    settled = true;
    activeViewAnims = [];
    viewSwitchFinalize = null;

    if (!cancelled) {
      cancelAnimationFrame(scrollRestoreRaf);
      document.documentElement.style.scrollBehavior = "auto";
    }

    fromEl.hidden = true;
    fromEl.dataset.state = "inactive";
    toEl.hidden = false;
    toEl.dataset.state = "active";

    [fromEl, toEl].forEach((el) => {
      el.style.position = "";
      el.style.top = "";
      el.style.left = "";
      el.style.right = "";
      el.style.visibility = "";
    });
    stage.style.minWidth = "";
    stage.style.minHeight = "";
    delete stage.dataset.switching;
    delete document.documentElement.dataset.viewSwitching;

    if (!cancelled) {
      scrollInstantTo(finalScrollY);
    }
    window.dispatchEvent(new CustomEvent("view:change", { detail: { view: nextView } }));
  };
  viewSwitchFinalize = finalize;

  const animOut = fromEl.animate(
    [
      { transform: "translateX(0%)", opacity: 1 },
      { transform: `translateX(${fromEndX})`, opacity: 0.35 },
    ],
    timing
  );
  const animIn = toEl.animate(
    [
      { transform: `translateX(${toStartX})`, opacity: 0.45 },
      { transform: "translateX(0%)", opacity: 1 },
    ],
    timing
  );
  activeViewAnims = [animOut, animIn];

  Promise.all([animOut.finished, animIn.finished])
    .then(() => {
      animOut.cancel();
      animIn.cancel();
      finalize(false);
    })
    .catch(() => {
      finalize(true);
    });

  return true;
}

export function syncDropdown(selectEl) {
  dropdownControllers.get(selectEl)?.sync();
}

export function enhanceDropdown(selectEl, { variant = "", align = "left" } = {}) {
  if (!selectEl) return null;
  if (dropdownControllers.has(selectEl)) {
    syncDropdown(selectEl);
    return dropdownControllers.get(selectEl);
  }
  bindDropdownGlobals();

  const wrap = document.createElement("div");
  wrap.dataset.role = "dropdown";
  wrap.dataset.open = "false";
  if (variant) wrap.dataset.variant = variant;
  if (align) wrap.dataset.align = align;

  const trigger = document.createElement("button");
  trigger.type = "button";
  trigger.dataset.role = "dropdown-trigger";
  trigger.setAttribute("aria-haspopup", "listbox");
  trigger.setAttribute("aria-expanded", "false");
  const ariaLabel = selectEl.getAttribute("aria-label");
  if (ariaLabel) trigger.setAttribute("aria-label", ariaLabel);

  const labelEl = document.createElement("span");
  labelEl.dataset.role = "dropdown-label";
  const chevron = document.createElement("span");
  chevron.dataset.role = "dropdown-chevron";
  chevron.setAttribute("aria-hidden", "true");
  chevron.innerHTML = DROPDOWN_CHEVRON;
  trigger.append(labelEl, chevron);

  const menu = document.createElement("ul");
  menu.setAttribute("role", "listbox");
  menu.dataset.role = "dropdown-menu";
  if (ariaLabel) menu.setAttribute("aria-label", ariaLabel);

  selectEl.parentNode?.insertBefore(wrap, selectEl);
  wrap.append(selectEl, trigger, menu);
  selectEl.dataset.enhanced = "true";
  selectEl.tabIndex = -1;
  selectEl.setAttribute("aria-hidden", "true");

  let focusedIdx = -1;

  const setOpen = (next) => {
    const isOpen = Boolean(next);
    if (isOpen) {
      closeAllDropdowns(wrap);
      const nav = document.querySelector("#site-header > nav");
      if (nav?.dataset.open === "true") {
        nav.dataset.open = "false";
        nav.querySelector('button[data-action="toggle-menu"]')?.setAttribute("aria-expanded", "false");
      }
    }
    wrap.dataset.open = String(isOpen);
    trigger.setAttribute("aria-expanded", String(isOpen));
    if (isOpen) {
      const opts = [...menu.querySelectorAll('li[role="option"]')];
      focusedIdx = opts.findIndex((li) => li.getAttribute("aria-selected") === "true");
      if (focusedIdx < 0 && opts.length) focusedIdx = 0;
      opts.forEach((li, i) => {
        if (i === focusedIdx) li.dataset.focused = "true";
        else delete li.dataset.focused;
      });
      opts[focusedIdx]?.scrollIntoView({ block: "nearest" });
    }
  };

  const chooseOption = (value) => {
    const changed = selectEl.value !== value;
    selectEl.value = value;
    sync();
    setOpen(false);
    trigger.focus({ preventScroll: true });
    if (changed) selectEl.dispatchEvent(new Event("change", { bubbles: true }));
  };

  const sync = () => {
    const options = [...selectEl.options];
    const selectedOpt = options.find((o) => o.value === selectEl.value) || options[0];
    labelEl.textContent = selectedOpt ? selectedOpt.textContent : "";

    menu.replaceChildren(...options.map((opt, idx) => {
      const li = document.createElement("li");
      li.setAttribute("role", "option");
      li.dataset.value = opt.value;
      li.style.setProperty("--opt-idx", String(Math.min(idx, 8)));
      li.setAttribute("aria-selected", String(opt.value === selectEl.value));
      li.textContent = opt.textContent;
      li.addEventListener("click", (e) => {
        e.stopPropagation();
        chooseOption(opt.value);
      });
      return li;
    }));
  };

  trigger.addEventListener("click", (e) => {
    e.stopPropagation();
    setOpen(wrap.dataset.open !== "true");
  });

  trigger.addEventListener("keydown", (e) => {
    const opts = [...menu.querySelectorAll('li[role="option"]')];
    if (!opts.length) return;
    if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      e.preventDefault();
      if (wrap.dataset.open !== "true") {
        setOpen(true);
        return;
      }
      const delta = e.key === "ArrowDown" ? 1 : -1;
      focusedIdx = (focusedIdx + delta + opts.length) % opts.length;
      opts.forEach((li, i) => {
        if (i === focusedIdx) li.dataset.focused = "true";
        else delete li.dataset.focused;
      });
      opts[focusedIdx]?.scrollIntoView({ block: "nearest" });
    } else if ((e.key === "Enter" || e.key === " ") && wrap.dataset.open === "true") {
      e.preventDefault();
      const target = opts[focusedIdx];
      if (target) chooseOption(target.dataset.value || "");
    }
  });

  selectEl.addEventListener("change", sync);

  const ctrl = { sync, close: () => setOpen(false) };
  dropdownControllers.set(selectEl, ctrl);
  sync();
  return ctrl;
}

const ZOOM_KEY = "site_page_zoom";
const MIN_ZOOM = 0.6;
const MAX_ZOOM = 1.5;
const ZOOM_STEP = 0.1;

function getStoredZoom() {
  try {
    const raw = Number.parseFloat(sessionStorage.getItem(ZOOM_KEY) || "1");
    if (Number.isFinite(raw)) return Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, Math.round(raw * 10) / 10));
  } catch { /* ignore */ }
  return 1;
}

function mountPageControls() {
  let rail = document.getElementById("page-controls");
  if (!rail) {
    rail = document.createElement("aside");
    rail.id = "page-controls";
    rail.setAttribute("aria-label", "Page navigation and zoom controls");
    rail.innerHTML = `
      <button type="button" data-action="scroll-top" title="Scroll to top" aria-label="Scroll to top">${CONTROL_ICONS.top}</button>
      <button type="button" data-action="zoom-in" title="Zoom in" aria-label="Zoom in">${CONTROL_ICONS.zoomIn}</button>
      <output data-role="zoom-value" title="Current zoom" aria-live="polite">100%</output>
      <button type="button" data-action="zoom-out" title="Zoom out" aria-label="Zoom out">${CONTROL_ICONS.zoomOut}</button>
      <button type="button" data-action="scroll-bottom" title="Scroll to bottom" aria-label="Scroll to bottom">${CONTROL_ICONS.bottom}</button>
    `;
    document.body.append(rail);
  }

  const topBtn = rail.querySelector('button[data-action="scroll-top"]');
  const zoomInBtn = rail.querySelector('button[data-action="zoom-in"]');
  const zoomOutBtn = rail.querySelector('button[data-action="zoom-out"]');
  const zoomValueEl = rail.querySelector('output[data-role="zoom-value"]');
  const bottomBtn = rail.querySelector('button[data-action="scroll-bottom"]');

  let currentZoom = getStoredZoom();

  const applyZoom = (nextZoom, announce = false) => {
    currentZoom = Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, Math.round(nextZoom * 10) / 10));
    document.documentElement.style.setProperty("--page-zoom", String(currentZoom));
    const pct = `${Math.round(currentZoom * 100)}%`;
    if (zoomValueEl) {
      zoomValueEl.textContent = pct;
      if (announce && !prefersReducedMotion()) {
        zoomValueEl.dataset.updating = "true";
        clearTimeout(zoomPulseTimer);
        zoomPulseTimer = setTimeout(() => { delete zoomValueEl.dataset.updating; }, 440);
      }
    }
    if (zoomInBtn) zoomInBtn.disabled = currentZoom >= MAX_ZOOM;
    if (zoomOutBtn) zoomOutBtn.disabled = currentZoom <= MIN_ZOOM;
    try { sessionStorage.setItem(ZOOM_KEY, String(currentZoom)); } catch { /* ignore */ }
    window.dispatchEvent(new CustomEvent("page:zoom", { detail: { zoom: currentZoom } }));
    if (announce) showToast(`Zoom · ${pct}`, 1200);
  };

  applyZoom(currentZoom, false);

  topBtn?.addEventListener("click", () => {
    window.scrollTo({ top: 0, behavior: prefersReducedMotion() ? "auto" : "smooth" });
  });
  bottomBtn?.addEventListener("click", () => {
    window.scrollTo({ top: document.documentElement.scrollHeight, behavior: prefersReducedMotion() ? "auto" : "smooth" });
  });
  zoomInBtn?.addEventListener("click", () => applyZoom(currentZoom + ZOOM_STEP, true));
  zoomOutBtn?.addEventListener("click", () => applyZoom(currentZoom - ZOOM_STEP, true));
}

function mountChrome() {
  const page = document.body.dataset.page || "portfolio";
  const isMain = page === "portfolio" || page === "paper";
  const header = document.getElementById("site-header");
  const footer = document.getElementById("site-footer");
  const initialTheme = getPreferredTheme();

  if (header) {
    const linksHtml = NAV_SECTIONS.map(
      (s, i) => `<li style="--nav-idx:${i}"><a href="${isMain ? `#${s.id}` : `index.html#${s.id}`}">${s.label}</a></li>`
    ).join("");
    const extrasHtml = `<li style="--nav-idx:${NAV_SECTIONS.length}"><a href="${isMain ? "#extras" : "supplementary.html"}" data-role="extras-link"${
      page === "extras" || page === "supplementary" ? ' aria-current="page"' : ""
    }>Extras</a></li>`;

    header.innerHTML = `
      <nav aria-label="Portfolio sections">
        <div data-role="nav-progress" aria-hidden="true"></div>
        <a href="${isMain ? "#top" : "index.html"}" data-field="nav-brand"><span>§</span> S. SARDANA</a>
        <ul>${linksHtml}${extrasHtml}</ul>
        <div data-role="nav-controls">
          <button type="button" data-action="toggle-theme" aria-pressed="false" aria-label="Switch to dark theme"></button>
          <button type="button" data-action="toggle-menu" aria-expanded="false" aria-label="Toggle menu">Sections</button>
        </div>
      </nav>
    `;

    const nav = header.querySelector("nav");
    const btn = header.querySelector('button[data-action="toggle-menu"]');
    const themeBtn = header.querySelector('button[data-action="toggle-theme"]');
    const links = [...header.querySelectorAll("nav > ul a")];

    applyTheme(initialTheme, false);
    themeBtn?.addEventListener("click", () => {
      const next = document.documentElement.dataset.theme === "dark" ? "light" : "dark";
      switchTheme(next);
    });
    window.matchMedia("(prefers-color-scheme: dark)").addEventListener?.("change", (e) => {
      if (!getStoredOverride()) applyTheme(e.matches ? "dark" : "light", false);
    });

    const closeNavMenu = () => {
      if (nav.dataset.open !== "true") return;
      nav.dataset.open = "false";
      btn?.setAttribute("aria-expanded", "false");
    };

    btn?.addEventListener("click", (e) => {
      e.stopPropagation();
      closeAllDropdowns();
      const open = nav.dataset.open !== "true";
      nav.dataset.open = String(open);
      btn.setAttribute("aria-expanded", String(open));
    });

    document.addEventListener("click", (e) => {
      if (!nav.contains(e.target)) closeNavMenu();
    });
    document.addEventListener("keydown", (e) => {
      if (e.key === "Escape") closeNavMenu();
    });

    links.forEach((a) => {
      a.addEventListener("click", closeNavMenu);
    });

    if (isMain) {
      const updateProgress = () => {
        const max = document.documentElement.scrollHeight - window.innerHeight;
        const pct = max > 0 ? Math.min(100, Math.max(0, (window.scrollY / max) * 100)) : 0;
        nav.style.setProperty("--read-progress", `${pct.toFixed(1)}%`);
      };
      window.addEventListener("scroll", updateProgress, { passive: true });
      window.addEventListener("page:zoom", () => requestAnimationFrame(updateProgress));
      window.addEventListener("view:change", () => requestAnimationFrame(updateProgress));
      updateProgress();

      const spy = new IntersectionObserver(
        (entries) => {
          const stage = document.querySelector('div[data-role="view-stage"]');
          if (stage && (stage.dataset.activeView || "portfolio") !== "portfolio") return;
          for (const entry of entries) {
            if (!entry.isIntersecting) continue;
            const target = `#${entry.target.id}`;
            links.forEach((link) => {
              if (link.getAttribute("href") === target) link.setAttribute("aria-current", "true");
              else if (link.getAttribute("href")?.startsWith("#")) link.removeAttribute("aria-current");
            });
          }
        },
        { rootMargin: "-22% 0px -62% 0px", threshold: 0 }
      );
      NAV_SECTIONS.map((s) => document.getElementById(s.id)).filter(Boolean).forEach((el) => spy.observe(el));

      document.addEventListener("click", (event) => {
        const backBtn = event.target.closest('button[data-action="back-to-portfolio"]');
        if (backBtn) {
          event.preventDefault();
          closeAllDropdowns();
          closeNavMenu();
          switchMainView("portfolio", { scrollHash: "#top", updateHash: true });
          return;
        }
        const hashLink = event.target.closest('a[href^="#"]');
        if (!hashLink) return;
        const href = hashLink.getAttribute("href") || "";
        if (!href || href === "#") return;
        const isExtrasTarget = href === "#extras" || href === "#codes";
        const targetView = isExtrasTarget ? "extras" : "portfolio";
        const currentView = document.querySelector('div[data-role="view-stage"]')?.dataset.activeView || "portfolio";
        if (isExtrasTarget || currentView === "extras") {
          event.preventDefault();
          closeAllDropdowns();
          closeNavMenu();
          switchMainView(targetView, { scrollHash: href === "#extras" ? "" : href, updateHash: true });
        }
      });

      window.addEventListener("hashchange", () => {
        const h = window.location.hash || "";
        const targetView = h === "#extras" || h === "#codes" ? "extras" : "portfolio";
        const stage = document.querySelector('div[data-role="view-stage"]');
        if (!stage) return;
        if ((stage.dataset.activeView || "portfolio") !== targetView) {
          switchMainView(targetView, { scrollHash: h === "#extras" ? "" : h, updateHash: false });
        }
      });
    }
  }

  mountPageControls();

  if (footer) {
    footer.innerHTML = `
      <div>
        <p><span data-secret-sync>&copy;</span> ${new Date().getFullYear()} <span data-field="footer-name">Shubhit Sardana</span> <button type="button" data-action="author-sync-dot" aria-label="Author sync">·</button></p>
        <ul data-field="footer-links">
          <li><a href="https://orcid.org/0009-0007-2913-7704" target="_blank" rel="noopener noreferrer">ORCID</a></li>
          <li><a href="https://inspirehep.net/authors/2825517" target="_blank" rel="noopener noreferrer">INSPIRE-HEP</a></li>
          <li><a href="https://scholar.google.com/citations?user=ini6S2MAAAAJ" target="_blank" rel="noopener noreferrer">Google Scholar</a></li>
          <li><a href="https://github.com/shubhitsardana" target="_blank" rel="noopener noreferrer">GitHub</a></li>
        </ul>
      </div>
    `;

    // Invisible trigger #1: triple-click © within 1.5s
    let clicks = 0;
    let reset = null;
    footer.querySelector("[data-secret-sync]")?.addEventListener("click", () => {
      clicks += 1;
      clearTimeout(reset);
      reset = setTimeout(() => { clicks = 0; }, 1500);
      if (clicks >= 3) {
        clicks = 0;
        window.dispatchEvent(new CustomEvent("author:open-sync"));
      }
    });

    // Discreet author-only dot button in footer: single-click opens drawer & syncs live
    footer.querySelector('button[data-action="author-sync-dot"]')?.addEventListener("click", () => {
      window.dispatchEvent(new CustomEvent("author:open-sync", { detail: { autoSync: true } }));
    });
  }

  // Invisible trigger #2: Ctrl+Shift+U (or Cmd+Shift+U)
  document.addEventListener("keydown", (event) => {
    if ((event.ctrlKey || event.metaKey) && event.shiftKey && event.key.toLowerCase() === "u") {
      event.preventDefault();
      window.dispatchEvent(new CustomEvent("author:open-sync"));
    }
  });
}

export function observeReveals(root = document, { animateInView = false } = {}) {
  const targets = root.querySelectorAll('[data-reveal]:not([data-reveal="visible"])');
  if (!targets.length) return;
  if (prefersReducedMotion() || !("IntersectionObserver" in window)) {
    targets.forEach((el) => { el.dataset.reveal = "visible"; });
    return;
  }
  if (!revealObserver) {
    revealObserver = new IntersectionObserver(
      (entries, obs) => {
        for (const e of entries) {
          if (!e.isIntersecting) continue;
          e.target.dataset.reveal = "visible";
          obs.unobserve(e.target);
        }
      },
      { threshold: 0, rootMargin: "60px 0px" }
    );
  }
  const foldLimit = window.innerHeight + 60;
  const immediate = [];
  targets.forEach((el, i) => {
    if (!el.style.getPropertyValue("--stagger")) el.style.setProperty("--stagger", String(Math.min(i, 5)));
    if (el.getBoundingClientRect().top <= foldLimit) {
      immediate.push(el);
      return;
    }
    revealObserver.observe(el);
  });
  if (immediate.length) {
    if (animateInView) {
      requestAnimationFrame(() => requestAnimationFrame(() => {
        immediate.forEach((el) => { el.dataset.reveal = "visible"; });
      }));
    } else {
      immediate.forEach((el) => { el.dataset.reveal = "visible"; });
    }
  }
}

export function showToast(message, duration = 2400) {
  const toast = document.getElementById("toast");
  if (!toast) return;
  toast.textContent = message;
  toast.dataset.visible = "true";
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { toast.dataset.visible = "false"; }, duration);
}

const SECTION_HASH_MAP = {
  I: "#research",
  II: "#experience",
  III: "#contact",
  IV: "#collaborators",
  V: "#publications",
};

const XREF_SKIP_SELECTOR = "a, button, code, pre, script, style, textarea, input, select, svg, .katex, header, h1, h2, h3, [data-role='paper-modal-bibtex'], [data-role='authors'], [data-role='pub-meta'], ol[data-role='pub-list'], figcaption strong";

function escapeRegExp(str) {
  return str.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

export function linkifyReferences(root, profile = null) {
  if (!root || !profile) return;
  const curPage = document.body.dataset.page || "portfolio";
  const pagePrefix = curPage === "portfolio" || curPage === "paper" ? "" : "index.html";
  const collabs = (profile?.collaborators?.items || []).filter((c) => c?.name && c?.url);

  const collabPatterns = collabs.map((c) => {
    const core = c.name.replace(/^(?:Dr|Prof)\.?\s+/i, "").trim();
    const pattern = `(?:(?:Dr|Prof)\\.?\\s+)?${escapeRegExp(core)}`;
    return { regex: new RegExp(`\\b${pattern}\\b`), url: c.url };
  });

  const parts = [
    "\\barXiv:(?:\\d{4}\\.\\d{4,5}|[a-z-]+(?:\\.[a-z-]+)?\\/\\d{7})\\b",
    "\\b(?:Figure|Fig\\.)\\s+[1-5]\\b",
    "\\bSection\\s+(?:V|IV|III|II|I)\\b",
    ...collabPatterns.map((c) => `\\b${c.regex.source}\\b`),
  ];
  const masterRe = new RegExp(`(${parts.join("|")})`, "g");

  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT, {
    acceptNode(node) {
      if (!node.nodeValue || !masterRe.test(node.nodeValue)) {
        masterRe.lastIndex = 0;
        return NodeFilter.FILTER_REJECT;
      }
      masterRe.lastIndex = 0;
      const parent = node.parentElement;
      if (!parent || parent.closest(XREF_SKIP_SELECTOR)) return NodeFilter.FILTER_REJECT;
      return NodeFilter.FILTER_ACCEPT;
    },
  });

  const textNodes = [];
  let cur;
  while ((cur = walker.nextNode())) textNodes.push(cur);

  textNodes.forEach((node) => {
    const text = node.nodeValue;
    masterRe.lastIndex = 0;
    const frag = document.createDocumentFragment();
    let last = 0;
    let match;

    while ((match = masterRe.exec(text))) {
      const token = match[0];
      if (match.index > last) frag.append(document.createTextNode(text.slice(last, match.index)));

      const a = document.createElement("a");
      let handled = false;

      if (token.startsWith("arXiv:")) {
        const id = token.slice(6);
        a.href = `https://arxiv.org/abs/${id}`;
        a.target = "_blank";
        a.rel = "noopener noreferrer";
        a.dataset.xref = "external";
        handled = true;
      } else if (/^(Figure|Fig\.)\s+[1-5]$/.test(token)) {
        const num = token.match(/[1-5]$/)[0];
        a.href = `${pagePrefix}#fig-${num}`;
        a.dataset.xref = "internal";
        handled = true;
      } else if (/^Section\s+(V|IV|III|II|I)$/.test(token)) {
        const sec = token.replace(/^Section\s+/, "");
        a.href = `${pagePrefix}${SECTION_HASH_MAP[sec]}`;
        a.dataset.xref = "internal";
        handled = true;
      } else {
        const hit = collabPatterns.find((c) => new RegExp(`^${c.regex.source}$`).test(token));
        if (hit) {
          a.href = hit.url;
          a.target = "_blank";
          a.rel = "noopener noreferrer";
          a.dataset.xref = "person";
          handled = true;
        }
      }

      if (handled) {
        a.textContent = token;
        frag.append(a);
      } else {
        frag.append(document.createTextNode(token));
      }
      last = match.index + token.length;
    }

    if (last < text.length) frag.append(document.createTextNode(text.slice(last)));
    node.replaceWith(frag);
  });
}

export function syncChromeFromProfile(profile) {
  if (!profile) return;
  const brand = document.querySelector('#site-header a[data-field="nav-brand"]');
  if (brand && (profile.shortAuthor || profile.name)) {
    const label = String(profile.shortAuthor || profile.name).toUpperCase();
    brand.innerHTML = `<span>§</span> ${label}`;
  }
  if (profile.sections) {
    const pfx = profile.sectionPrefixes || {};
    document.querySelectorAll('#site-header nav > ul a').forEach((link) => {
      const href = link.getAttribute("href") || "";
      const hashIdx = href.indexOf("#");
      if (hashIdx === -1) return;
      const id = href.slice(hashIdx + 1);
      if (profile.sections[id]) {
        link.textContent = [pfx[id], profile.sections[id]].filter(Boolean).join(" ");
      }
    });
  }
  const extrasLink = document.querySelector('#site-header nav > ul a[data-role="extras-link"]');
  if (extrasLink && profile.extras?.navLabel) {
    extrasLink.textContent = profile.extras.navLabel;
  }
  const footerName = document.querySelector('#site-footer [data-field="footer-name"]');
  if (footerName && profile.name) footerName.textContent = profile.name;

  const footerLinks = document.querySelector('#site-footer [data-field="footer-links"]');
  if (footerLinks && Array.isArray(profile.socials) && profile.socials.length) {
    const preferred = new Set(["orcid", "inspire-hep", "google scholar", "github"]);
    const chosen = profile.socials.filter((s) => preferred.has((s.label || "").toLowerCase()));
    const list = chosen.length ? chosen : profile.socials.slice(0, 4);
    footerLinks.replaceChildren(...list.map((s) => {
      const li = document.createElement("li");
      const a = document.createElement("a");
      a.href = s.url;
      a.target = "_blank";
      a.rel = "noopener noreferrer";
      a.textContent = s.label;
      li.append(a);
      return li;
    }));
  }
}

window.addEventListener("pageshow", () => {
  delete document.body.dataset.leaving;
});

mountChrome();
observeReveals(document);