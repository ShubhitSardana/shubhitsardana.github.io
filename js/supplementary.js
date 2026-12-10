/* ==========================================================================
   Supplementary Material — CV Path Sync & Code / Software Archive
   ========================================================================== */

import { linkifyReferences, observeReveals, syncChromeFromProfile } from "./chrome.js";

async function loadJSON(path, fallback) {
  try {
    const res = await fetch(path, { cache: "no-cache" });
    if (!res.ok) throw new Error(res.statusText);
    return await res.json();
  } catch {
    return fallback;
  }
}

function renderCodes(root, data, { immediateReveal = false } = {}) {
  const scope = root || document;
  const introEl = scope.querySelector('[data-field="codes-intro"]');
  const grid = scope.querySelector('div[data-grid="codes"]');
  if (!grid) return;

  if (introEl && data?.intro) introEl.textContent = data.intro;
  const items = Array.isArray(data?.items) ? data.items : [];

  if (!items.length) {
    const panel = document.createElement("article");
    panel.dataset.panel = "";
    panel.style.gridColumn = "1 / -1";
    const p = document.createElement("p");
    p.textContent = "Analysis repositories and reproducibility packages linked to published manuscripts will appear here as they are released.";
    panel.append(p);
    grid.replaceChildren(panel);
    return;
  }

  grid.replaceChildren(...items.map((item, idx) => {
    const card = document.createElement("article");
    card.dataset.codeCard = item.id || String(idx);
    if (immediateReveal) {
      card.dataset.reveal = "visible";
    } else {
      card.dataset.reveal = "";
      card.style.setProperty("--stagger", String(Math.min(idx, 5)));
    }

    const hdr = document.createElement("header");
    const kind = document.createElement("span");
    kind.textContent = item.kind || "Repository";
    const year = document.createElement("span");
    year.textContent = item.year ? String(item.year) : "";
    hdr.append(kind, year);

    const h3 = document.createElement("h3");
    h3.textContent = item.title || "Research Code";
    card.append(hdr, h3);

    if (item.paper) {
      const paper = document.createElement("p");
      paper.dataset.role = "code-paper";
      paper.textContent = `Paper: ${item.paper}`;
      card.append(paper);
    } else if (item.context || item.project) {
      const ctxEl = document.createElement("p");
      ctxEl.dataset.role = "code-paper";
      ctxEl.textContent = item.context || item.project;
      card.append(ctxEl);
    }

    if (item.description) {
      const desc = document.createElement("p");
      desc.textContent = item.description;
      card.append(desc);
    }

    if (Array.isArray(item.tags) && item.tags.length) {
      const ul = document.createElement("ul");
      ul.dataset.role = "code-tags";
      item.tags.forEach((tag) => {
        const li = document.createElement("li");
        li.textContent = tag;
        ul.append(li);
      });
      card.append(ul);
    }

    if (Array.isArray(item.links) && item.links.length) {
      const actions = document.createElement("div");
      actions.dataset.role = "actions";
      item.links.forEach((lnk, i) => {
        if (!lnk?.url) return;
        const a = document.createElement("a");
        a.href = lnk.url;
        a.target = "_blank";
        a.rel = "noopener noreferrer";
        a.dataset.variant = i === 0 ? "ink" : "vellum";
        a.textContent = `${lnk.label || "Repository"} ↗`;
        actions.append(a);
      });
      if (actions.childElementCount) card.append(actions);
    }

    return card;
  }));

  if (!immediateReveal) observeReveals(grid, { animateInView: true });
}

export function renderExtrasContent(root, profile, codes, { immediateReveal = false, prefetchCv = false } = {}) {
  const scope = root || document;
  if (profile) {
    const setAll = (sel, val) => {
      if (!val) return;
      scope.querySelectorAll(sel).forEach((el) => { el.textContent = val; });
    };
    setAll('[data-field="extras-badge"]', profile.extras?.badge || profile.extras?.navLabel);
    setAll('[data-field="extras-title"]', profile.extras?.title);
    setAll('[data-field="extras-keywords"]', profile.extras?.keywords);
    setAll('[data-field="extras-running"]', `${profile.shortAuthor || profile.name} · ${profile.extras?.navLabel || "Extras"}`);
    setAll('[data-field="extras-footer"]', profile.extras?.footerLabel || `Extras · ${profile.name}`);

    if (profile.cvPath) {
      scope.querySelectorAll('[data-field="cv-link"], [data-field="cv-download"]').forEach((el) => {
        el.href = profile.cvPath;
      });
      const frame = scope.querySelector('iframe[data-role="cv-frame"]');
      if (frame) {
        const targetSrc = `${profile.cvPath}#view=FitH`;
        if (frame.getAttribute("src") !== targetSrc) frame.src = targetSrc;
        if (profile.name) frame.title = `Curriculum Vitae of ${profile.name}`;
      }
      if (prefetchCv) {
        fetch(profile.cvPath, { cache: "force-cache" }).catch(() => {});
      }
    }
  }

  renderCodes(scope, codes, { immediateReveal });
}

async function initStandalone() {
  const [profile, codes] = await Promise.all([
    loadJSON("data/profile.json", null),
    loadJSON("data/codes.json", { items: [] }),
  ]);

  if (profile) syncChromeFromProfile(profile);
  renderExtrasContent(document, profile, codes, { immediateReveal: false, prefetchCv: false });
  linkifyReferences(document.querySelector("main"), profile);
  observeReveals(document);
}

if (document.body.dataset.page === "extras") {
  initStandalone();
}
