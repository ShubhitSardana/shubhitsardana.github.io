/* ==========================================================================
   Shared Manuscript Chrome — Full Section Nav & Progress Hairline
   ========================================================================== */

const PAPER_SECTIONS = [
  { id: "abstract", label: "Abstract" },
  { id: "introduction", label: "I. Introduction" },
  { id: "methods", label: "II. Methodology" },
  { id: "experience", label: "III. Results" },
  { id: "acknowledgements", label: "IV. Acknowledgements" },
  { id: "bibliography", label: "V. References" },
];

export const prefersReducedMotion = () =>
  window.matchMedia("(prefers-reduced-motion: reduce)").matches;

let revealObserver = null;
let toastTimer = null;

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

function applyTheme(theme, persist = false) {
  const isDark = theme === "dark";
  if (isDark) document.documentElement.dataset.theme = "dark";
  else delete document.documentElement.dataset.theme;

  document.querySelector('meta[name="theme-color"]')?.setAttribute("content", isDark ? "#121316" : "#faf9f7");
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

function mountChrome() {
  const page = document.body.dataset.page || "paper";
  const isPaper = page === "paper";
  const header = document.getElementById("site-header");
  const footer = document.getElementById("site-footer");
  const initialTheme = getPreferredTheme();

  if (header) {
    const linksHtml = PAPER_SECTIONS.map(
      (s) => `<li><a href="${isPaper ? `#${s.id}` : `index.html#${s.id}`}">${s.label}</a></li>`
    ).join("");
    const supplHtml = `<li><a href="supplementary.html" data-role="suppl-link"${
      page === "supplementary" ? ' aria-current="page"' : ""
    }>Supplementary</a></li>`;

    header.innerHTML = `
      <nav aria-label="Manuscript sections">
        <a href="${isPaper ? "#top" : "index.html"}"><span>§</span> S. SARDANA</a>
        <ul>${linksHtml}${supplHtml}</ul>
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
      applyTheme(next, true);
    });
    window.matchMedia("(prefers-color-scheme: dark)").addEventListener?.("change", (e) => {
      if (!getStoredOverride()) applyTheme(e.matches ? "dark" : "light", false);
    });

    btn?.addEventListener("click", () => {
      const open = nav.dataset.open !== "true";
      nav.dataset.open = String(open);
      btn.setAttribute("aria-expanded", String(open));
    });

    links.forEach((a) => {
      a.addEventListener("click", () => {
        nav.dataset.open = "false";
        btn?.setAttribute("aria-expanded", "false");
      });
    });

    if (isPaper) {
      const updateProgress = () => {
        const max = document.documentElement.scrollHeight - window.innerHeight;
        const pct = max > 0 ? Math.min(100, Math.max(0, (window.scrollY / max) * 100)) : 0;
        nav.style.setProperty("--read-progress", `${pct.toFixed(1)}%`);
      };
      window.addEventListener("scroll", updateProgress, { passive: true });
      updateProgress();

      const spy = new IntersectionObserver(
        (entries) => {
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
      PAPER_SECTIONS.map((s) => document.getElementById(s.id)).filter(Boolean).forEach((el) => spy.observe(el));
    }
  }

  if (footer) {
    footer.innerHTML = `
      <div>
        <p><span data-secret-sync>&copy;</span> ${new Date().getFullYear()} Shubhit Sardana <button type="button" data-action="author-sync-dot" aria-label="Author sync">·</button></p>
        <ul>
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

  // Smooth fade transition between index.html and supplementary.html
  document.addEventListener("click", (event) => {
    const link = event.target.closest("a[href]");
    if (!link || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    if (link.target === "_blank" || link.hasAttribute("download")) return;
    const href = link.getAttribute("href") || "";
    if (!href.includes(".html") || href.startsWith("http")) return;
    event.preventDefault();
    document.body.dataset.leaving = "true";
    setTimeout(() => { window.location.href = href; }, 150);
  });
}

export function observeReveals(root = document) {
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
  targets.forEach((el, i) => {
    if (!el.style.getPropertyValue("--stagger")) el.style.setProperty("--stagger", String(Math.min(i, 5)));
    if (el.getBoundingClientRect().top <= foldLimit) {
      el.dataset.reveal = "visible";
      return;
    }
    revealObserver.observe(el);
  });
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
  I: "#introduction",
  II: "#methods",
  III: "#experience",
  IV: "#acknowledgements",
  V: "#bibliography",
};

const XREF_SKIP_SELECTOR = "a, button, code, pre, script, style, textarea, input, select, svg, .katex, header, h1, h2, h3, [data-role='paper-modal-bibtex'], [data-role='authors'], [data-role='pub-meta'], ol[data-role='pub-list'], figcaption strong";

function escapeRegExp(str) {
  return str.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

export function linkifyReferences(root, profile = null) {
  if (!root || !profile) return;
  const pagePrefix = (document.body.dataset.page || "paper") === "paper" ? "" : "index.html";
  const collabs = (profile?.acknowledgements?.collaborators || []).filter((c) => c?.name && c?.url);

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

window.addEventListener("pageshow", () => { delete document.body.dataset.leaving; });

mountChrome();
observeReveals(document);