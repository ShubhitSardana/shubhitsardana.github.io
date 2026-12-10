/* ==========================================================================
   Portfolio Controller + Hidden On-Demand INSPIRE-HEP Sync
   ========================================================================== */

import { enhanceDropdown, linkifyReferences, observeReveals, prefersReducedMotion, showToast, switchMainView, syncChromeFromProfile, syncDropdown } from "./chrome.js";
import { mountSimulation } from "./physics-canvas.js";
import { renderExtrasContent } from "./supplementary.js";

const CACHE_KEY = "inspire_live_cache_v4";
const LIVE_REFRESH_MS = 10 * 60 * 1000;
const TWELVE_HOURS_MS = 12 * 60 * 60 * 1000;

async function loadJSON(path, fallback) {
  try {
    const res = await fetch(path, { cache: "no-cache" });
    if (!res.ok) throw new Error(res.statusText);
    return await res.json();
  } catch (err) {
    console.warn(`Could not load ${path}:`, err);
    return fallback;
  }
}

async function copyText(text, message) {
  try {
    await navigator.clipboard.writeText(text);
    showToast(message);
  } catch {
    const area = document.createElement("textarea");
    area.value = text;
    area.style.position = "fixed";
    area.style.opacity = "0";
    document.body.append(area);
    area.select();
    document.execCommand("copy");
    area.remove();
    showToast(message);
  }
}

/* --------------------------------------------------------------------------
   Live Browser INSPIRE-HEP Sync (Hidden Author Drawer + 12h Cache Guard)
   -------------------------------------------------------------------------- */
function computeHIndex(counts) {
  const sorted = [...counts].sort((a, b) => b - a);
  let h = 0;
  for (let i = 0; i < sorted.length; i += 1) {
    if (sorted[i] >= i + 1) h = i + 1;
    else break;
  }
  return h;
}

function formatAuthorName(fullName = "") {
  if (!fullName.includes(",")) return fullName.trim();
  const [last, first] = fullName.split(",").map((s) => s.trim());
  return `${first} ${last}`.trim();
}

function formatJournal(pubInfo = []) {
  const primary = pubInfo.find((e) => e.journal_title && e.material !== "erratum") || pubInfo[0];
  if (!primary) return "Preprint";
  if (!primary.journal_title) return primary.pubinfo_freetext || "Preprint";
  const title = primary.journal_title.replace(/\.(?=[A-Za-z])/g, ". ");
  return [title, primary.journal_volume, primary.year ? `(${primary.year})` : "", primary.artid || primary.page_start]
    .filter(Boolean)
    .join(" ");
}

function parseBibtexMap(raw) {
  const map = new Map();
  if (!raw) return map;
  raw.trim().split(/\n(?=@\w+\{)/g).forEach((entry) => {
    const m = entry.trim().match(/^@\w+\{([^,\s]+),/);
    if (m?.[1]) map.set(m[1], entry.trim());
  });
  return map;
}

function detectRole(authors = [], collaborations = []) {
  const idx = authors.findIndex((name) => /sardana/i.test(name));
  if (idx === 0) return "1st Author";
  if (idx === 1) return "2nd Author";
  if (idx === 2) return "3rd Author";

  const collab = collaborations[0]?.value || "";
  if (/inpta/i.test(collab)) return "InPTA Collaboration";
  if (/epta/i.test(collab)) return "EPTA Collaboration";
  if (/ipta/i.test(collab)) return "IPTA Collaboration";
  if (collab) return `${collab} Collaboration`;
  return "";
}

async function fetchLiveInspire(query = "authors.recid:2825517") {
  const params = new URLSearchParams({ sort: "mostrecent", size: "250", q: query });
  const url = `https://inspirehep.net/api/literature?${params.toString()}`;
  const [jsonRes, bibRes] = await Promise.all([
    fetch(url, { headers: { Accept: "application/json" } }),
    fetch(url, { headers: { Accept: "application/x-bibtex" } }),
  ]);
  if (!jsonRes.ok) throw new Error(`INSPIRE-HEP HTTP ${jsonRes.status}`);

  const json = await jsonRes.json();
  const bibMap = parseBibtexMap(bibRes.ok ? await bibRes.text() : "");
  const hits = json?.hits?.hits || [];
  if (!hits.length) throw new Error("INSPIRE-HEP returned 0 records");

  const papers = hits.map((hit) => {
    const m = hit.metadata || {};
    const title = m.titles?.[0]?.title?.trim() || "Untitled";
    const authors = (m.authors || []).map((a) => formatAuthorName(a.full_name)).filter(Boolean);
    const date = m.earliest_date || m.preprint_date || hit.created?.slice(0, 10) || "";
    const pubInfo = m.publication_info || [];
    const pubYear = pubInfo.find((e) => e.year && e.material !== "erratum")?.year;
    const year = Number.parseInt(String(pubYear || date.slice(0, 4)), 10) || null;
    const arxiv = m.arxiv_eprints?.[0]?.value || "";
    const dois = m.dois || [];
    const doi = dois.find((d) => d.material === "publication")?.value || dois[0]?.value || "";
    const abstract = m.abstracts?.[0]?.value?.replace(/\s+/g, " ").trim() || "";
    const citations = Number(m.citation_count) || 0;
    const texkey = m.texkeys?.[0] || "";
    const role = detectRole(authors, m.collaborations || []);
    const bibtex = (texkey && bibMap.get(texkey)) || `@article{Sardana:${year || "ref"}${hit.id},\n  author = "${authors.slice(0, 6).join(" and ")}",\n  title = "{${title}}",\n  year = "${year || ""}"\n}`;

    return {
      id: String(hit.id), title, authors, year, date, journal: formatJournal(pubInfo),
      role, arxiv, doi, inspireUrl: `https://inspirehep.net/literature/${hit.id}`, citations, abstract, bibtex,
    };
  });

  const counts = papers.map((p) => p.citations);
  return {
    meta: {
      source: "INSPIRE-HEP", authorId: "2825517", authorQuery: query,
      lastUpdated: new Date().toISOString(), paperCount: papers.length,
      totalCitations: counts.reduce((a, b) => a + b, 0), hIndex: computeHIndex(counts),
    },
    papers,
  };
}

function getFreshCachedPublications(staticData) {
  try {
    const raw = localStorage.getItem(CACHE_KEY);
    if (!raw) return { data: staticData, needsLiveRefresh: true };
    const parsed = JSON.parse(raw);
    const cacheTime = new Date(parsed?.meta?.lastUpdated || 0).getTime();
    const staticTime = new Date(staticData?.meta?.lastUpdated || 0).getTime();
    const valid = Date.now() - cacheTime < TWELVE_HOURS_MS && cacheTime >= staticTime && parsed?.papers?.length;
    if (valid) {
      return { data: parsed, needsLiveRefresh: Date.now() - cacheTime > LIVE_REFRESH_MS };
    }
  } catch { /* ignore storage errors */ }
  return { data: staticData, needsLiveRefresh: true };
}

/* --------------------------------------------------------------------------
   Shared Modal Scroll Indicator & Rich Text / Author Helpers
   -------------------------------------------------------------------------- */
function bindModalScrollIndicator(modal) {
  const scrollEl = modal?.querySelector('[data-role="modal-scroll"]');
  const indicator = modal?.querySelector('button[data-role="scroll-indicator"]');
  if (!scrollEl || !indicator) return { reset: () => {}, refresh: () => {} };

  const refresh = () => {
    const remaining = scrollEl.scrollHeight - scrollEl.scrollTop - scrollEl.clientHeight;
    indicator.dataset.visible = String(remaining > 16);
  };

  scrollEl.addEventListener("scroll", refresh, { passive: true });
  window.addEventListener("resize", refresh);
  if ("ResizeObserver" in window) {
    new ResizeObserver(refresh).observe(scrollEl);
  }
  indicator.addEventListener("click", () => {
    const step = Math.min(260, Math.max(140, scrollEl.clientHeight * 0.65));
    scrollEl.scrollBy({ top: step, behavior: prefersReducedMotion() ? "auto" : "smooth" });
  });

  return {
    refresh,
    reset() {
      scrollEl.scrollTop = 0;
      requestAnimationFrame(() => requestAnimationFrame(refresh));
    },
  };
}

function applyScrollCap(listEl, visibleCount = 3.35) {
  if (!listEl) return;

  const updateHeight = () => {
    const items = [...listEl.children].filter((el) => el.offsetHeight > 0);
    const fullCount = Math.floor(visibleCount);
    if (items.length <= fullCount) {
      delete listEl.dataset.scrollable;
      listEl.style.maxHeight = "";
      return;
    }

    const styles = getComputedStyle(listEl);
    const gap = Number.parseFloat(styles.rowGap || styles.gap || "0") || 0;
    const fraction = visibleCount - fullCount;
    let total = 0;
    for (let i = 0; i < fullCount; i += 1) {
      total += items[i].offsetHeight + gap;
    }
    if (items[fullCount]) {
      total += items[fullCount].offsetHeight * fraction;
    }
    listEl.dataset.scrollable = "true";
    listEl.style.maxHeight = `${Math.ceil(total)}px`;
    listEl.querySelectorAll("[data-reveal]").forEach((el) => { el.dataset.reveal = "visible"; });
  };

  requestAnimationFrame(() => requestAnimationFrame(updateHeight));
  if (!listEl.dataset.scrollCapBound) {
    listEl.dataset.scrollCapBound = "true";
    window.addEventListener("resize", updateHeight, { passive: true });
    window.addEventListener("page:zoom", () => requestAnimationFrame(updateHeight));
  }
}

function renderAuthorList(container, authors = [], { truncateAfter = Infinity, showCount = Infinity } = {}) {
  if (!container) return;
  if (!authors.length) {
    container.textContent = "Shubhit Sardana";
    return;
  }
  const truncated = authors.length > truncateAfter;
  const visible = truncated ? authors.slice(0, showCount) : authors;
  const frag = document.createDocumentFragment();

  visible.forEach((name, idx) => {
    if (idx > 0) frag.append(document.createTextNode(", "));
    if (/sardana/i.test(name)) {
      const strong = document.createElement("strong");
      strong.textContent = name;
      frag.append(strong);
    } else {
      frag.append(document.createTextNode(name));
    }
  });

  if (truncated) {
    frag.append(document.createTextNode(` et al. (+${authors.length - visible.length})`));
  }
  container.replaceChildren(frag);
}

const MATHML_TAGS = new Set([
  "math", "mrow", "mi", "mn", "mo", "msup", "msub", "msubsup",
  "mfrac", "msqrt", "mtext", "mspace", "mover", "munder", "munderover", "mfenced", "mstyle", "mroot",
]);

function cloneSafeMathML(node) {
  if (node.nodeType === Node.TEXT_NODE) return document.createTextNode(node.textContent || "");
  if (node.nodeType !== Node.ELEMENT_NODE) return document.createDocumentFragment();
  const tag = node.tagName.toLowerCase();
  if (!MATHML_TAGS.has(tag)) return document.createTextNode(node.textContent || "");
  const clean = document.createElementNS("http://www.w3.org/1998/Math/MathML", tag);
  node.childNodes.forEach((child) => clean.append(cloneSafeMathML(child)));
  return clean;
}

function renderRichAbstract(container, rawText = "") {
  if (!container) return;
  const text = rawText.trim();
  const paragraphs = text
    ? text.split(/\n{2,}/)
    : ["Abstract is not available in the INSPIRE-HEP metadata record for this entry."];

  const parser = new DOMParser();
  container.replaceChildren(...paragraphs.map((para) => {
    const p = document.createElement("p");
    const parts = para.split(/(<math\b[\s\S]*?<\/math>)/gi);
    parts.forEach((part) => {
      if (!part) return;
      if (/^<math\b/i.test(part)) {
        const doc = parser.parseFromString(part, "text/html");
        const mathNode = doc.body.querySelector("math");
        if (mathNode) {
          p.append(cloneSafeMathML(mathNode));
          return;
        }
      }
      p.append(document.createTextNode(part));
    });
    return p;
  }));

  applyKatex(container);
}

function applyKatex(root) {
  if (!root) return;
  if (typeof window.renderMathInElement === "function") {
    try {
      window.renderMathInElement(root, {
        delimiters: [
          { left: "$$", right: "$$", display: true },
          { left: "$", right: "$", display: false },
        ],
        throwOnError: false,
      });
    } catch { /* fallback to raw text if KaTeX fails */ }
    return;
  }
  if (!applyKatex.pending) applyKatex.pending = new Set();
  applyKatex.pending.add(root);
  if (!applyKatex.bound) {
    applyKatex.bound = true;
    window.addEventListener("load", () => {
      applyKatex.pending.forEach((el) => applyKatex(el));
      applyKatex.pending.clear();
    }, { once: true });
  }
}

/* --------------------------------------------------------------------------
   Section Renderers
   -------------------------------------------------------------------------- */
const PROFILE_ICONS = {
  "google scholar": '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M22 10L12 5 2 10l10 5 10-5z"/><path d="M6 12v5c3 2.2 9 2.2 12 0v-5"/><path d="M22 10v6"/></svg>',
  orcid: '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="9"/><path d="M9 10v6"/><circle cx="9" cy="7.5" r="0.7" fill="currentColor" stroke="none"/><path d="M12.5 10h1.8a2.7 2.7 0 0 1 0 5.4h-1.8V10z"/></svg>',
  "inspire-hep": '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round"><ellipse cx="12" cy="12" rx="9" ry="3.8" transform="rotate(35 12 12)"/><ellipse cx="12" cy="12" rx="9" ry="3.8" transform="rotate(-35 12 12)"/><circle cx="12" cy="12" r="1.4" fill="currentColor" stroke="none"/></svg>',
  "nasa ads": '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M4 15l11-7 3 4.5-11 7z"/><path d="M15 8l3-2 2 3-3 2"/><path d="M9 17l-2.5 4M12 15.5l2.5 5.5"/></svg>',
  github: '<svg viewBox="0 0 24 24" width="18" height="18" fill="currentColor"><path d="M12 2C6.48 2 2 6.58 2 12.26c0 4.54 2.87 8.39 6.84 9.75.5.1.68-.22.68-.49 0-.24-.01-1.04-.01-1.89-2.78.62-3.37-1.21-3.37-1.21-.45-1.18-1.11-1.49-1.11-1.49-.91-.64.07-.63.07-.63 1 .07 1.53 1.06 1.53 1.06.89 1.57 2.34 1.12 2.91.85.09-.66.35-1.12.63-1.38-2.22-.26-4.56-1.14-4.56-5.08 0-1.12.39-2.04 1.03-2.76-.1-.26-.45-1.31.1-2.73 0 0 .84-.28 2.75 1.05A9.3 9.3 0 0 1 12 6.84c.85 0 1.71.12 2.51.35 1.91-1.33 2.75-1.05 2.75-1.05.55 1.42.2 2.47.1 2.73.64.72 1.03 1.64 1.03 2.76 0 3.95-2.34 4.82-4.57 5.07.36.32.68.94.68 1.9 0 1.37-.01 2.48-.01 2.82 0 .27.18.59.69.49A10.27 10.27 0 0 0 22 12.26C22 6.58 17.52 2 12 2z"/></svg>',
  default: '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="9"/><path d="M3.6 9h16.8M3.6 15h16.8M12 3a14.5 14.5 0 0 1 0 18M12 3a14.5 14.5 0 0 0 0 18"/></svg>',
};

function renderProfile(profile) {
  if (!profile) return;
  syncChromeFromProfile(profile);
  const setText = (sel, val) => {
    if (!val) return;
    document.querySelectorAll(sel).forEach((el) => { el.textContent = val; });
  };

  setText('[data-field="classification"]', profile.classification);
  setText('[data-field="edition-date"]', profile.editionDate);
  setText('[data-field="paper-title"]', profile.paperTitle);
  setText('[data-field="name"]', profile.name);
  setText('[data-field="keywords"]', `Keywords: ${profile.keywords}`);
  setText('[data-field="about"]', profile.about);
  setText('[data-field="research-lead"]', profile.researchLead);
  setText('[data-field="research-interests-intro"]', profile.researchInterestsIntro);
  setText('[data-field="research-interests-note"]', profile.researchInterestsNote);
  setText('[data-field="publications-intro"]', profile.publicationsIntro);
  setText('[data-field="collaborators-intro"]', profile.collaborators?.intro);
  setText('[data-field="contact-note"]', profile.contactNote);
  setText('[data-field="email-display"]', profile.email);
  setText('[data-field="page-brand"]', profile.pageBrandLabel || `${profile.name} · Portfolio`);
  setText('[data-field="running-title"]', [profile.shortAuthor || profile.name, profile.paperTitle].filter(Boolean).join(" · "));
  setText('[data-field="footer-running"]', profile.footerRunningLabel || profile.editionDate);

  if (profile.sections) {
    const pfx = profile.sectionPrefixes || {};
    const fmt = (key) => [pfx[key], profile.sections[key]].filter(Boolean).join(" ");
    setText('#about-heading', fmt("about"));
    setText('#research-heading', fmt("research"));
    setText('#research-interests-heading', fmt("researchInterests"));
    setText('#skills-heading', fmt("skills"));
    setText('#experience-heading', fmt("experience"));
    setText('#education-heading', fmt("education"));
    setText('#research-exp-heading', fmt("researchExperience"));
    setText('#talks-heading', fmt("talks"));
    setText('#contact-heading', fmt("contact"));
    setText('#collaborators-heading', fmt("collaborators"));
    setText('#publications-heading', fmt("publications"));
    setText('[data-field="running-sub-research"]', profile.sections.researchInterests);
    setText('[data-field="running-sec-3"]', `${profile.sections.skills} & ${profile.sections.experience}`);
    setText('[data-field="running-sec-4"]', `${profile.sections.talks}, ${profile.sections.contact} & ${profile.sections.collaborators}`);
    setText('[data-field="running-sec-5"]', profile.sections.publications);
  }

  if (profile.sectionKickers) {
    setText('[data-field="kicker-research"]', profile.sectionKickers.research);
    setText('[data-field="kicker-experience"]', profile.sectionKickers.experience);
    setText('[data-field="kicker-contact"]', profile.sectionKickers.contact);
    setText('[data-field="kicker-collaborators"]', profile.sectionKickers.collaborators);
    setText('[data-field="kicker-publications"]', profile.sectionKickers.publications);
  }

  if (profile.inspireId) {
    const inspireLink = document.querySelector('[data-field="inspire-link"]');
    if (inspireLink) {
      inspireLink.href = `https://inspirehep.net/authors/${profile.inspireId}`;
      inspireLink.textContent = `INSPIRE-HEP · ${profile.inspireId}`;
    }
    setText('[data-field="drawer-status"]', `Author ID: ${profile.inspireId} · Ready to fetch latest INSPIRE-HEP records.`);
  }

  if (profile.figure1) {
    setText('[data-field="fig1-badge"]', profile.figure1.badge);
    setText('[data-field="fig1-range"]', profile.figure1.rangeLabel);
    setText('[data-field="fig1-title"]', profile.figure1.title);
    setText('[data-field="fig1-bounds"]', profile.figure1.axisBounds);
    setText('[data-field="spectrum-readout"] span:first-child', profile.figure1.readoutPrompt);

    const fig1CapEl = document.getElementById("fig1-caption");
    if (fig1CapEl && profile.figure1.caption) {
      const strong = document.createElement("strong");
      strong.textContent = "FIG. 1.";
      const toggleBtn = document.createElement("button");
      toggleBtn.type = "button";
      toggleBtn.dataset.action = "toggle-caption";
      toggleBtn.setAttribute("aria-controls", "fig1-caption");
      const isCollapsed = fig1CapEl.dataset.collapsed !== "false";
      fig1CapEl.dataset.collapsed = String(isCollapsed);
      toggleBtn.setAttribute("aria-expanded", String(!isCollapsed));
      toggleBtn.textContent = isCollapsed ? "Read more" : "Show less";
      fig1CapEl.replaceChildren(strong, document.createTextNode(` ${profile.figure1.caption}`), toggleBtn);
      applyKatex(fig1CapEl);
    }
  }

  document.querySelectorAll('[data-field="cv-link"]').forEach((cvLink) => {
    if (profile.cvPath) cvLink.href = profile.cvPath;
  });

  document.querySelector('button[data-action="copy-email"]')?.addEventListener("click", () => {
    if (profile.email) copyText(profile.email, `Copied ${profile.email}`);
  });

  const affList = document.querySelector('ul[data-role="affiliations"]');
  if (affList && Array.isArray(profile.affiliations)) {
    affList.replaceChildren(...profile.affiliations.map((line) => {
      const li = document.createElement("li");
      const match = String(line).match(/^(\d+)\s+(.*)$/);
      if (match) {
        const sup = document.createElement("sup");
        sup.textContent = match[1];
        li.append(sup, " ", match[2]);
      } else {
        li.textContent = line;
      }
      return li;
    }));
  }

  const researchLeadEl = document.querySelector('[data-field="research-lead"]');
  if (researchLeadEl) applyKatex(researchLeadEl);

  const skillsGrid = document.querySelector('[data-grid="skills"]');
  if (skillsGrid && Array.isArray(profile.skills)) {
    skillsGrid.replaceChildren(...profile.skills.map((grp, idx) => {
      const art = document.createElement("article");
      art.dataset.reveal = "";
      art.style.setProperty("--stagger", String(Math.min(idx, 5)));
      const h3 = document.createElement("h3"); h3.textContent = grp.title;
      const ul = document.createElement("ul");
      grp.items.forEach((txt) => { const li = document.createElement("li"); li.textContent = txt; ul.append(li); });
      art.append(h3, ul);
      return art;
    }));
    observeReveals(skillsGrid, { animateInView: true });
  }

  const collabGrid = document.querySelector('ul[data-role="collab-grid"]');
  if (collabGrid && Array.isArray(profile.collaborators?.items)) {
    collabGrid.replaceChildren(...profile.collaborators.items.map((c, idx) => {
      const li = document.createElement("li");
      li.dataset.reveal = "";
      li.style.setProperty("--stagger", String(Math.min(idx, 5)));
      const name = document.createElement("strong");
      const href = typeof c.url === "string" ? c.url.trim() : "";
      if (href) {
        const a = document.createElement("a");
        a.href = href;
        a.target = "_blank";
        a.rel = "noopener noreferrer";
        a.textContent = `${c.name} ↗`;
        name.append(a);
      } else {
        name.textContent = c.name;
      }
      const role = document.createElement("span"); role.textContent = c.role;
      const aff = document.createElement("p"); aff.textContent = c.affiliation;
      li.append(name, role, aff);
      return li;
    }));
    observeReveals(collabGrid, { animateInView: true });
  }

  const contactMetaEl = document.querySelector('dl[data-role="contact-meta"]');
  if (contactMetaEl) {
    const items = Array.isArray(profile.contactMeta) ? profile.contactMeta.filter((m) => m?.label && m?.value) : [];
    contactMetaEl.hidden = !items.length;
    contactMetaEl.replaceChildren(...items.map((m) => {
      const wrap = document.createElement("div");
      const dt = document.createElement("dt"); dt.textContent = m.label;
      const dd = document.createElement("dd"); dd.textContent = m.value;
      wrap.append(dt, dd);
      return wrap;
    }));
  }

  const socialsGrid = document.querySelector('ul[data-role="socials-grid"]');
  if (socialsGrid && Array.isArray(profile.socials)) {
    socialsGrid.replaceChildren(...profile.socials.map((s) => {
      const li = document.createElement("li");
      const a = document.createElement("a");
      a.href = s.url;
      a.target = "_blank";
      a.rel = "noopener noreferrer";

      const iconWrap = document.createElement("span");
      iconWrap.dataset.role = "profile-icon";
      iconWrap.setAttribute("aria-hidden", "true");
      iconWrap.innerHTML = PROFILE_ICONS[(s.label || "").toLowerCase()] || PROFILE_ICONS.default;

      const lbl = document.createElement("span");
      lbl.dataset.role = "profile-label";
      lbl.textContent = s.label;

      const arr = document.createElement("span");
      arr.dataset.role = "profile-arrow";
      arr.setAttribute("aria-hidden", "true");
      arr.textContent = "↗";

      a.append(iconWrap, lbl, arr);
      li.append(a);
      return li;
    }));
  }
}

function renderTimelineAndTalks(timeline) {
  const eduList = document.querySelector('ol[data-list="education"]');
  if (eduList && Array.isArray(timeline?.education)) {
    eduList.replaceChildren(...timeline.education.map((item, i) => {
      const li = document.createElement("li");
      const art = document.createElement("article");
      art.dataset.reveal = ""; art.style.setProperty("--stagger", String(i));
      const time = document.createElement("time"); time.textContent = item.period;
      const right = document.createElement("div");
      const h3 = document.createElement("h3"); h3.textContent = item.title;
      const org = document.createElement("p"); org.dataset.role = "org";
      org.textContent = [item.organization, item.location].filter(Boolean).join(" · ");
      const ul = document.createElement("ul"); ul.dataset.role = "edu-details";
      (item.details || []).forEach((d) => { const dli = document.createElement("li"); dli.textContent = d; ul.append(dli); });
      right.append(h3, org, ul); art.append(time, right); li.append(art);
      return li;
    }));
    observeReveals(eduList);
    applyScrollCap(eduList, 3.35);
  }

  const expList = document.querySelector('ol[data-list="experience"]');
  if (expList && Array.isArray(timeline?.experience)) {
    expList.replaceChildren(...timeline.experience.map((item, i) => {
      const li = document.createElement("li");
      const art = document.createElement("article");
      art.dataset.reveal = ""; art.style.setProperty("--stagger", String(Math.min(i, 5)));
      const time = document.createElement("time"); time.textContent = item.period;
      const right = document.createElement("div");
      const h3 = document.createElement("h3"); h3.textContent = item.title;
      const org = document.createElement("p"); org.dataset.role = "org";
      org.textContent = [item.organization, item.location].filter(Boolean).join(" · ");
      const p = document.createElement("p"); p.textContent = item.description;
      right.append(h3, org, p); art.append(time, right); li.append(art);
      return li;
    }));
    applyKatex(expList);
    observeReveals(expList);
    applyScrollCap(expList, 4.25);
  }

  const talksList = document.querySelector('ol[data-list="talks"]');
  if (talksList && Array.isArray(timeline?.talks)) {
    talksList.replaceChildren(...timeline.talks.map((t, i) => {
      const li = document.createElement("li");
      const art = document.createElement("article");
      art.dataset.reveal = ""; art.style.setProperty("--stagger", String(Math.min(i, 5)));
      const time = document.createElement("time"); time.textContent = t.date;
      const right = document.createElement("div");
      const h3 = document.createElement("h3"); h3.textContent = t.title;
      const venue = document.createElement("p"); venue.dataset.role = "org"; venue.textContent = t.venue;
      right.append(h3, venue); art.append(time, right); li.append(art);
      return li;
    }));
    observeReveals(talksList);
    applyScrollCap(talksList, 4.2);
  }
}

/* --------------------------------------------------------------------------
   Research Grid & Jump-Free Modal
   -------------------------------------------------------------------------- */
function initResearchSection(research, getPapers, profile) {
  const grid = document.querySelector('div[data-grid="research"]');
  const modal = document.getElementById("research-modal");
  if (!grid || !Array.isArray(research)) return;

  const itemMap = new Map(research.map((item) => [item.id, item]));
  const closeBtn = modal?.querySelector('button[data-action="close-modal"]');
  const scrollCtrl = bindModalScrollIndicator(modal);
  let stopModalSim = () => {};
  let lastTrigger = null;

  function closeModal() {
    if (!modal || modal.dataset.open !== "true") return;
    modal.dataset.open = "false";
    delete document.documentElement.dataset.modalOpen;
    stopModalSim(); stopModalSim = () => {};
    lastTrigger?.focus({ preventScroll: true });
  }

  function openModal(id, triggerEl = null) {
    const item = itemMap.get(id);
    if (!item || !modal) return;
    lastTrigger = triggerEl;

    modal.querySelector('[data-role="modal-section"]').textContent = `${item.sectionRef} · ${item.regime}`;
    modal.querySelector("#modal-title").textContent = item.title;
    modal.querySelector('[data-role="modal-caption"]').textContent = item.caption || "";
    modal.querySelector('[data-field="modal-equation"]').textContent = item.equation || "";

    const tagsEl = modal.querySelector('[data-role="modal-tags"]');
    tagsEl.replaceChildren(...(item.tags || []).map((t) => { const li = document.createElement("li"); li.textContent = t; return li; }));

    const bodyEl = modal.querySelector('[data-role="modal-body"]');
    bodyEl.replaceChildren(...(item.details || []).map((txt) => { const p = document.createElement("p"); p.textContent = txt; return p; }));

    const papersWrap = modal.querySelector('[data-role="modal-papers"]');
    const papersUl = papersWrap.querySelector("ul");
    const allPapers = getPapers();
    const matchesRef = (p, ref) => {
      const needle = String(ref || "").trim().toLowerCase();
      if (!needle) return false;
      return (
        String(p.id || "").toLowerCase() === needle ||
        String(p.arxiv || "").toLowerCase() === needle ||
        String(p.title || "").toLowerCase().includes(needle)
      );
    };
    const related = (item.relatedPapers || [])
      .map((entry) => {
        if (entry && typeof entry === "object") {
          return {
            title: entry.title || "",
            year: entry.year,
            url: entry.url || entry.inspireUrl || (entry.arxiv ? `https://arxiv.org/abs/${entry.arxiv}` : ""),
          };
        }
        const matched = allPapers.find((p) => matchesRef(p, entry));
        if (!matched) return null;
        return {
          title: matched.title || "",
          year: matched.year,
          url: matched.inspireUrl || (matched.arxiv ? `https://arxiv.org/abs/${matched.arxiv}` : ""),
        };
      })
      .filter((p) => p && p.title);

    if (related.length) {
      papersWrap.hidden = false;
      papersUl.replaceChildren(...related.map((p) => {
        const li = document.createElement("li");
        const a = document.createElement("a");
        const href = p.url || "#publications";
        a.href = href;
        if (href !== "#publications") {
          a.target = "_blank";
          a.rel = "noopener noreferrer";
        }
        a.textContent = p.year ? `${p.title} (${p.year})` : p.title;
        li.append(a); return li;
      }));
    } else {
      papersWrap.hidden = true;
      papersUl.replaceChildren();
    }

    const modalScroll = modal.querySelector('[data-role="modal-scroll"]');
    applyKatex(modalScroll);
    linkifyReferences(modalScroll, profile);
    scrollCtrl.reset();

    document.documentElement.dataset.modalOpen = "true";
    modal.dataset.open = "true";

    stopModalSim();
    const modalCanvas = modal.querySelector("#modal-canvas");
    if (modalCanvas) requestAnimationFrame(() => { stopModalSim = mountSimulation(modalCanvas, item.sim); });
    setTimeout(scrollCtrl.refresh, 360);
    closeBtn?.focus({ preventScroll: true });
  }

  closeBtn?.addEventListener("click", closeModal);
  modal?.addEventListener("click", (e) => { if (e.target === modal) closeModal(); });
  document.addEventListener("keydown", (e) => { if (e.key === "Escape" && modal?.dataset.open === "true") closeModal(); });

  grid.replaceChildren(...research.map((item, idx) => {
    const card = document.createElement("article");
    card.id = `fig-${idx + 2}`;
    card.dataset.researchCard = item.id;
    card.dataset.reveal = "";
    card.style.setProperty("--stagger", String(idx));
    card.tabIndex = 0;
    card.setAttribute("role", "button");
    card.setAttribute("aria-label", `Inspect ${item.title}`);

    const hdr = document.createElement("header");
    const sec = document.createElement("span"); sec.textContent = item.sectionRef;
    const reg = document.createElement("span"); reg.textContent = item.regime;
    hdr.append(sec, reg);

    const h3 = document.createElement("h3"); h3.textContent = item.title;

    const fig = document.createElement("figure");
    const canvas = document.createElement("canvas"); canvas.dataset.sim = item.sim;
    const cap = document.createElement("figcaption"); cap.textContent = item.caption;
    fig.append(canvas, cap);

    const eq = document.createElement("p"); eq.dataset.role = "equation"; eq.textContent = item.equation;
    const sum = document.createElement("p"); sum.textContent = item.summary;

    card.append(hdr, h3, fig, eq, sum);
    card.addEventListener("click", (e) => {
      if (e.target.closest("a")) return;
      openModal(item.id, card);
    });
    card.addEventListener("keydown", (e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); openModal(item.id, card); } });
    requestAnimationFrame(() => mountSimulation(canvas, item.sim));
    return card;
  }));

  applyKatex(grid);
  observeReveals(grid);
}

/* --------------------------------------------------------------------------
   Publications, Citation Summary & Paper Abstract Modal
   -------------------------------------------------------------------------- */
function createPublicationsController(initialData) {
  let activeData = initialData;
  let filteredPapers = [];
  let activePaperIndex = -1;
  let lastTrigger = null;
  let switchTimer = null;
  let hasRenderedOnce = false;

  const form = document.querySelector('form[data-role="pub-controls"]');
  const list = document.querySelector('ol[data-role="pub-list"]');
  const queryInput = form?.querySelector('input[name="query"]');
  const yearSelect = form?.querySelector('select[name="year"]');
  const sortSelect = form?.querySelector('select[name="sort"]');

  const modal = document.getElementById("paper-modal");
  const scrollCtrl = bindModalScrollIndicator(modal);
  const modalContent = modal?.querySelector('[data-role="paper-modal-content"]');
  const modalKicker = modal?.querySelector('[data-role="paper-modal-kicker"]');
  const modalTitle = modal?.querySelector("#paper-modal-title");
  const modalMeta = modal?.querySelector('[data-field="paper-modal-meta"]');
  const modalAuthors = modal?.querySelector('[data-role="paper-modal-authors"]');
  const modalAbstract = modal?.querySelector('[data-role="paper-modal-abstract"]');
  const modalActions = modal?.querySelector('[data-field="paper-modal-actions"]');
  const modalBibtexWrap = modal?.querySelector('[data-role="paper-modal-bibtex"]');
  const modalBibtexCode = modal?.querySelector('[data-field="paper-modal-bibtex-code"]');
  const modalCopyBibBtn = modal?.querySelector('button[data-action="copy-modal-bibtex"]');
  const modalCounter = modal?.querySelector('[data-field="paper-modal-counter"]');
  const prevBtn = modal?.querySelector('button[data-action="prev-paper"]');
  const nextBtn = modal?.querySelector('button[data-action="next-paper"]');
  const closeBtn = modal?.querySelector('button[data-action="close-paper-modal"]');

  function buildMetaBadges(paper, includeExtraIds = false) {
    const frag = document.createDocumentFragment();
    if (paper.year) {
      const tm = document.createElement("time");
      tm.textContent = includeExtraIds && paper.date ? paper.date : String(paper.year);
      frag.append(tm);
    }
    if (paper.journal) {
      const j = document.createElement("span");
      j.textContent = paper.journal;
      frag.append(j);
    }
    if (paper.role) {
      const r = document.createElement("span");
      r.textContent = paper.role;
      frag.append(r);
    }
    const cites = document.createElement("span");
    cites.dataset.badge = "citations";
    const c = Number(paper.citations) || 0;
    cites.textContent = `${c} ${c === 1 ? "citation" : "citations"}`;
    frag.append(cites);
    if (includeExtraIds && paper.arxiv) {
      const ax = document.createElement("span");
      ax.textContent = `arXiv:${paper.arxiv}`;
      frag.append(ax);
    }
    if (includeExtraIds && paper.doi) {
      const d = document.createElement("span");
      d.textContent = `DOI: ${paper.doi}`;
      frag.append(d);
    }
    return frag;
  }

  function makeExternalLink(href, label, variant = "vellum") {
    const a = document.createElement("a");
    a.href = href;
    a.target = "_blank";
    a.rel = "noopener noreferrer";
    a.textContent = label;
    if (variant) a.dataset.variant = variant;
    return a;
  }

  function populatePaperModal(index) {
    const paper = filteredPapers[index];
    if (!paper || !modal) return;
    activePaperIndex = index;

    if (modalKicker) {
      modalKicker.textContent = [`Ref. [${index + 1}]`, paper.journal || "Preprint", paper.year].filter(Boolean).join(" · ");
    }
    if (modalTitle) modalTitle.textContent = paper.title || "Untitled Publication";
    modalMeta?.replaceChildren(buildMetaBadges(paper, true));
    renderAuthorList(modalAuthors, paper.authors);
    renderRichAbstract(modalAbstract, paper.abstract || "");

    if (modalActions) {
      const links = [];
      if (paper.arxiv) {
        links.push(makeExternalLink(`https://arxiv.org/abs/${paper.arxiv}`, `arXiv:${paper.arxiv} ↗`, "ink"));
        links.push(makeExternalLink(`https://arxiv.org/pdf/${paper.arxiv}`, "arXiv PDF ↗", "vellum"));
      }
      if (paper.doi) links.push(makeExternalLink(`https://doi.org/${paper.doi}`, "Publisher / DOI ↗", "vellum"));
      if (paper.inspireUrl) links.push(makeExternalLink(paper.inspireUrl, "INSPIRE-HEP ↗", "vellum"));
      modalActions.replaceChildren(...links);
      modalActions.hidden = !links.length;
    }

    if (modalBibtexWrap && modalBibtexCode) {
      if (paper.bibtex) {
        modalBibtexWrap.hidden = false;
        modalBibtexCode.textContent = paper.bibtex;
      } else {
        modalBibtexWrap.hidden = true;
        modalBibtexCode.textContent = "";
      }
    }

    if (modalCounter) modalCounter.textContent = `Entry ${index + 1} of ${filteredPapers.length}`;
    if (prevBtn) prevBtn.disabled = index <= 0;
    if (nextBtn) nextBtn.disabled = index >= filteredPapers.length - 1;
    applyKatex(modal.querySelector('[data-role="modal-scroll"]'));
    scrollCtrl.reset();
    setTimeout(scrollCtrl.refresh, 360);
  }

  function openPaperModal(index, triggerEl = null) {
    if (!modal || index < 0 || index >= filteredPapers.length) return;
    clearTimeout(switchTimer);
    if (modalContent) delete modalContent.dataset.switching;
    lastTrigger = triggerEl;
    populatePaperModal(index);
    document.documentElement.dataset.modalOpen = "true";
    modal.dataset.open = "true";
    closeBtn?.focus({ preventScroll: true });
  }

  function closePaperModal() {
    if (!modal || modal.dataset.open !== "true") return;
    clearTimeout(switchTimer);
    if (modalContent) delete modalContent.dataset.switching;
    modal.dataset.open = "false";
    delete document.documentElement.dataset.modalOpen;
    lastTrigger?.focus({ preventScroll: true });
  }

  function switchPaper(nextIndex) {
    if (nextIndex < 0 || nextIndex >= filteredPapers.length) return;
    if (prefersReducedMotion() || !modalContent) {
      populatePaperModal(nextIndex);
      return;
    }
    clearTimeout(switchTimer);
    modalContent.dataset.switching = "true";
    switchTimer = setTimeout(() => {
      populatePaperModal(nextIndex);
      requestAnimationFrame(() => { delete modalContent.dataset.switching; });
    }, 300);
  }

  closeBtn?.addEventListener("click", closePaperModal);
  modal?.addEventListener("click", (e) => { if (e.target === modal) closePaperModal(); });
  document.addEventListener("keydown", (e) => {
    if (modal?.dataset.open !== "true") return;
    if (e.key === "Escape") closePaperModal();
  });
  prevBtn?.addEventListener("click", () => switchPaper(activePaperIndex - 1));
  nextBtn?.addEventListener("click", () => switchPaper(activePaperIndex + 1));
  modalCopyBibBtn?.addEventListener("click", () => {
    const paper = filteredPapers[activePaperIndex];
    if (paper?.bibtex) copyText(paper.bibtex, "BibTeX copied");
  });

  function buildRef(paper, index) {
    const li = document.createElement("li");
    const art = document.createElement("article");
    art.dataset.paperCard = paper.id || String(index);
    art.dataset.reveal = "";
    art.style.setProperty("--stagger", String(Math.min(index, 5)));
    art.tabIndex = 0;
    art.setAttribute("role", "button");
    art.setAttribute("aria-label", `Read abstract and details for ${paper.title}`);

    const num = document.createElement("span"); num.dataset.role = "ref-num"; num.textContent = `[${index + 1}]`;
    const body = document.createElement("div"); body.dataset.role = "ref-body";

    const meta = document.createElement("div"); meta.dataset.role = "pub-meta";
    meta.append(buildMetaBadges(paper));

    const h3 = document.createElement("h3"); h3.textContent = paper.title;
    const auth = document.createElement("p"); auth.dataset.role = "authors";
    renderAuthorList(auth, paper.authors, { truncateAfter: 20, showCount: 20 });
    body.append(meta, h3, auth);

    const links = document.createElement("div"); links.dataset.role = "pub-links";
    if (paper.arxiv) links.append(makeExternalLink(`https://arxiv.org/abs/${paper.arxiv}`, `arXiv:${paper.arxiv}`, ""));
    if (paper.doi) links.append(makeExternalLink(`https://doi.org/${paper.doi}`, "DOI", ""));
    if (paper.inspireUrl) links.append(makeExternalLink(paper.inspireUrl, "INSPIRE-HEP", ""));
    if (paper.bibtex) {
      const btn = document.createElement("button"); btn.type = "button"; btn.textContent = "Copy BibTeX";
      btn.addEventListener("click", () => copyText(paper.bibtex, "BibTeX copied")); links.append(btn);
    }
    if (links.childElementCount) body.append(links);

    const hint = document.createElement("p");
    hint.dataset.role = "card-hint";
    hint.innerHTML = "<span>Click paper for full abstract &amp; BibTeX</span><span>Read Abstract →</span>";
    body.append(hint);

    art.addEventListener("click", (e) => {
      if (e.target.closest("a, button")) return;
      if (window.getSelection()?.toString()) return;
      openPaperModal(index, art);
    });
    art.addEventListener("keydown", (e) => {
      if (e.target !== art) return;
      if (e.key === "Enter" || e.key === " ") {
        e.preventDefault();
        openPaperModal(index, art);
      }
    });

    art.append(num, body); li.append(art);
    return li;
  }

  function hydrateYears() {
    if (!yearSelect) return;
    const prev = yearSelect.value || "all";
    const years = [...new Set((activeData.papers || []).map((p) => p.year).filter(Boolean))].sort((a, b) => b - a);
    yearSelect.innerHTML = '<option value="all">All Years</option>';
    years.forEach((y) => { const opt = document.createElement("option"); opt.value = String(y); opt.textContent = String(y); yearSelect.append(opt); });
    if ([...yearSelect.options].some((o) => o.value === prev)) yearSelect.value = prev;
    syncDropdown(yearSelect);
  }

  function render(preservePaperId = null) {
    const papers = activeData?.papers || [];
    const meta = activeData?.meta || {};
    const setMetric = (k, v) => { const el = document.querySelector(`[data-metric="${k}"]`); if (el) el.textContent = String(v); };
    setMetric("papers", meta.paperCount ?? papers.length);
    setMetric("citations", meta.totalCitations ?? 0);
    setMetric("h-index", meta.hIndex ?? 0);

    if (!list) return;

    const q = (queryInput?.value || "").trim().toLowerCase();
    const yr = yearSelect?.value || "all";
    const sort = sortSelect?.value || "date-desc";

    filteredPapers = papers.filter((p) => {
      if (yr !== "all" && String(p.year) !== yr) return false;
      if (!q) return true;
      return [p.title, p.journal, p.arxiv, p.doi, p.abstract, ...(p.authors || [])].filter(Boolean).join(" ").toLowerCase().includes(q);
    });

    filteredPapers.sort((a, b) => {
      if (sort === "citations-desc") return (Number(b.citations) || 0) - (Number(a.citations) || 0);
      const da = String(a.date || a.year || "0"), db = String(b.date || b.year || "0");
      return sort === "date-asc" ? da.localeCompare(db) : db.localeCompare(da);
    });

    if (modal?.dataset.open === "true") {
      const nextIdx = preservePaperId ? filteredPapers.findIndex((p) => p.id === preservePaperId) : -1;
      if (nextIdx >= 0) populatePaperModal(nextIdx);
      else closePaperModal();
    }

    if (!filteredPapers.length) {
      list.innerHTML = '<li><article><span data-role="ref-num">[–]</span><p>No publications match your current filter.</p></article></li>';
      return;
    }

    list.replaceChildren(...filteredPapers.map((p, i) => buildRef(p, i)));
    observeReveals(list, { animateInView: hasRenderedOnce });
    hasRenderedOnce = true;
    applyScrollCap(list, 4.35);
  }

  form?.addEventListener("submit", (e) => e.preventDefault());
  queryInput?.addEventListener("input", () => render());
  yearSelect?.addEventListener("change", () => render());
  sortSelect?.addEventListener("change", () => render());

  if (yearSelect) enhanceDropdown(yearSelect);
  if (sortSelect) enhanceDropdown(sortSelect, { align: "right" });
  hydrateYears();
  render();

  return {
    getPapers: () => activeData?.papers || [],
    update(newData) {
      const openPaperId = modal?.dataset.open === "true" ? filteredPapers[activePaperIndex]?.id : null;
      activeData = newData;
      hydrateYears();
      render(openPaperId);
    },
  };
}

/* --------------------------------------------------------------------------
   Hidden Author-Only INSPIRE-HEP Control Drawer
   -------------------------------------------------------------------------- */
function initAuthorDrawer(pubsController, initialQuery) {
  const drawer = document.getElementById("author-drawer");
  if (!drawer) return;

  const closeBtn = drawer.querySelector('button[data-action="close-drawer"]');
  const syncBtn = drawer.querySelector('button[data-action="sync-inspire-now"]');
  const dlBtn = drawer.querySelector('button[data-action="download-pubs-json"]');
  const statusEl = drawer.querySelector('[data-field="drawer-status"]');
  const logEl = drawer.querySelector('[data-field="drawer-log"]');
  let latestFetched = null;

  const runSync = async () => {
    if (!syncBtn || syncBtn.disabled) return;
    syncBtn.disabled = true;
    statusEl.textContent = "Querying INSPIRE-HEP API...";
    try {
      const fresh = await fetchLiveInspire(initialQuery || "authors.recid:2825517");
      latestFetched = fresh;
      localStorage.setItem(CACHE_KEY, JSON.stringify(fresh));
      pubsController.update(fresh);
      dlBtn.disabled = false;
      statusEl.textContent = `Synced ${fresh.meta.paperCount} papers · ${fresh.meta.totalCitations} citations · h-index ${fresh.meta.hIndex}`;
      logEl.textContent = `Updated at ${new Date(fresh.meta.lastUpdated).toLocaleTimeString()} from live INSPIRE-HEP API.`;
      showToast("INSPIRE-HEP citations refreshed");
    } catch (err) {
      statusEl.textContent = "Live sync failed — check your connection and try again.";
      logEl.textContent = String(err.message || err);
    } finally {
      syncBtn.disabled = false;
    }
  };

  const open = (event) => {
    document.documentElement.dataset.modalOpen = "true";
    drawer.dataset.open = "true";
    closeBtn?.focus({ preventScroll: true });
    if (event?.detail?.autoSync) runSync();
  };

  const close = () => {
    drawer.dataset.open = "false";
    delete document.documentElement.dataset.modalOpen;
  };

  window.addEventListener("author:open-sync", open);
  closeBtn?.addEventListener("click", close);
  drawer.addEventListener("click", (e) => { if (e.target === drawer) close(); });
  document.addEventListener("keydown", (e) => { if (e.key === "Escape" && drawer.dataset.open === "true") close(); });
  syncBtn?.addEventListener("click", runSync);

  dlBtn?.addEventListener("click", () => {
    if (!latestFetched) return;
    const blob = new Blob([`${JSON.stringify(latestFetched, null, 2)}\n`], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url; a.download = "publications.json"; a.click();
    URL.revokeObjectURL(url);
    showToast("Downloaded publications.json");
  });
}

/* --------------------------------------------------------------------------
   Bootstrap Portfolio
   -------------------------------------------------------------------------- */
async function bootstrap() {
  const [profile, research, timeline, staticPubs, codes] = await Promise.all([
    loadJSON("data/profile.json", null),
    loadJSON("data/research.json", []),
    loadJSON("data/timeline.json", { education: [], experience: [], talks: [] }),
    loadJSON("data/publications.json", { meta: {}, papers: [] }),
    loadJSON("data/codes.json", { items: [] }),
  ]);

  const { data: activePubs, needsLiveRefresh } = getFreshCachedPublications(staticPubs);

  renderProfile(profile);
  renderTimelineAndTalks(timeline);

  const pubsController = createPublicationsController(activePubs);
  initResearchSection(research, pubsController.getPapers, profile);
  initAuthorDrawer(pubsController, staticPubs?.meta?.authorQuery);
  linkifyReferences(document.querySelector("main"), profile);

  const extrasView = document.querySelector('section[data-view="extras"]');
  if (extrasView) {
    renderExtrasContent(extrasView, profile, codes, { immediateReveal: true, prefetchCv: true });
    linkifyReferences(extrasView, profile);
  }

  // Mount calibrated Figure 1 with live hover crosshair readout
  const specCanvas = document.querySelector('canvas[data-sim="spectrum"]');
  const readoutEl = document.querySelector('[data-field="spectrum-readout"] span:first-child');
  const defaultReadoutPrompt = profile?.figure1?.readoutPrompt || "Hover plot for calibrated (f, h_c, Ω_GW) readout";
  if (specCanvas) {
    mountSimulation(specCanvas, "spectrum", {
      onReadout: (txt) => { if (readoutEl) readoutEl.textContent = txt; },
      onResetReadout: () => { if (readoutEl) readoutEl.textContent = defaultReadoutPrompt; },
    });
  }

  const fig1Toggle = document.querySelector('button[data-action="toggle-caption"]');
  const fig1Caption = document.getElementById("fig1-caption");
  let captionAnimToken = 0;
  let captionEndTimer = null;
  let activeTransitionListener = null;

  const getCollapsedCaptionHeight = (el) => {
    const cs = getComputedStyle(el);
    const fontSize = Number.parseFloat(cs.fontSize) || 14.5;
    const lineHeight = Number.parseFloat(cs.lineHeight) || fontSize * 1.54;
    return Math.round(lineHeight * 3 * 100) / 100;
  };

  fig1Toggle?.addEventListener("click", () => {
    if (!fig1Caption) return;
    const isCollapsed = fig1Caption.dataset.collapsed === "true";
    const nextCollapsed = !isCollapsed;

    if (activeTransitionListener) {
      fig1Caption.removeEventListener("transitionend", activeTransitionListener);
      activeTransitionListener = null;
    }
    clearTimeout(captionEndTimer);
    captionAnimToken += 1;
    const token = captionAnimToken;

    if (prefersReducedMotion()) {
      fig1Caption.style.maxHeight = "";
      delete fig1Caption.dataset.animating;
      fig1Caption.dataset.collapsed = String(nextCollapsed);
      fig1Toggle.setAttribute("aria-expanded", String(!nextCollapsed));
      fig1Toggle.textContent = nextCollapsed ? "Read more" : "Show less";
      return;
    }

    const startPx = fig1Caption.clientHeight;
    const collapsedPx = getCollapsedCaptionHeight(fig1Caption);

    fig1Caption.style.maxHeight = `${startPx}px`;
    fig1Caption.dataset.animating = "true";
    void fig1Caption.offsetHeight;

    fig1Caption.dataset.collapsed = String(nextCollapsed);
    fig1Toggle.setAttribute("aria-expanded", String(!nextCollapsed));
    fig1Toggle.textContent = nextCollapsed ? "Read more" : "Show less";

    const targetPx = nextCollapsed ? collapsedPx : fig1Caption.scrollHeight;

    requestAnimationFrame(() => {
      if (token !== captionAnimToken) return;
      fig1Caption.style.maxHeight = `${targetPx}px`;
    });

    const finish = () => {
      if (token !== captionAnimToken) return;
      if (activeTransitionListener) {
        fig1Caption.removeEventListener("transitionend", activeTransitionListener);
        activeTransitionListener = null;
      }
      clearTimeout(captionEndTimer);
      fig1Caption.style.maxHeight = "";
      delete fig1Caption.dataset.animating;
    };

    activeTransitionListener = (e) => {
      if (e.target !== fig1Caption || e.propertyName !== "max-height") return;
      finish();
    };
    fig1Caption.addEventListener("transitionend", activeTransitionListener);
    captionEndTimer = setTimeout(finish, 880);
  });

  observeReveals(document);

  if (window.location.hash === "#extras" || window.location.hash === "#codes") {
    switchMainView("extras", { scrollHash: window.location.hash === "#codes" ? "#codes" : "", updateHash: false, instant: true });
  } else if (window.location.hash === "#publications" || window.location.hash === "#citations" || window.location.hash === "#bibliography") {
    document.getElementById("publications")?.scrollIntoView({ behavior: "auto" });
  }

  // Always keep citation counts, author lists, and full abstracts fresh from INSPIRE-HEP API
  if (needsLiveRefresh) {
    fetchLiveInspire(staticPubs?.meta?.authorQuery || "authors.recid:2825517")
      .then((fresh) => {
        localStorage.setItem(CACHE_KEY, JSON.stringify(fresh));
        pubsController.update(fresh);
      })
      .catch((err) => {
        console.warn("Background INSPIRE-HEP live fetch skipped:", err);
      });
  }
}

bootstrap();