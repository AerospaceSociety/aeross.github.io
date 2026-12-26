(() => {
  const THEME_KEY = "aeross-theme";
  const SKY_KEY = "aeross-winter-sky";
  // Live Google Sheets connection:
  // 1. If DATA_API_URL is set (your deployed google-apps-script/Code.gs Web App URL), it fetches { team, alumni, achievements, learn }.
  // 2. Otherwise, it fetches the active page's tab directly from SHEET_ID via Google Sheets' public JSON feed.
  // 3. Always falls back cleanly to window.aerossData (js/data.js) if offline or opened via file://.
  const DATA_API_URL = "https://script.google.com/macros/s/AKfycbxxTQVji5cH2ni_FUROD1yMcu7Y95ebJlql43OazJuQW6RyXMNJqFh2UepdBDaifRBh/exec";
  const SHEET_ID = "1hfjHmQ4u2HCCCrgNghDziwo1vYY92K-80DSQFHHOjnY";
  const SOCIAL_KEYS = ["linkedin", "instagram", "github", "email", "discord", "spotify", "pinterest", "bereal"];

  const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  const sysDark = window.matchMedia("(prefers-color-scheme: dark)");

  const topbar = document.getElementById("topbar");
  const navBurger = document.getElementById("navBurger");
  const navWrap = document.getElementById("navWrap");
  const navLinks = Array.from(document.querySelectorAll("#navLinks a"));
  const themeToggle = document.getElementById("themeToggle");
  const themeLabel = document.getElementById("themeLabel");
  const snowToggle = document.getElementById("snowToggle");
  const snowLabel = document.getElementById("snowLabel");
  const skyHost = document.querySelector("[data-sky-host]");
  const canvas = document.getElementById("sky");
  const astroSvg = document.querySelector(".astro-scene");

  // Dark / Light mode (persisted, respects OS preference on first visit)
  const getTheme = () => {
    try {
      const s = localStorage.getItem(THEME_KEY);
      if (s === "dark" || s === "light") return s;
    } catch { }
    return sysDark.matches ? "dark" : "light";
  };
  const applyTheme = (theme) => {
    const isDark = theme === "dark";
    document.documentElement.setAttribute("data-theme", theme);
    if (themeToggle) themeToggle.setAttribute("aria-pressed", String(isDark));
    if (themeLabel) themeLabel.textContent = isDark ? "Light" : "Dark";
  };
  applyTheme(getTheme());
  if (themeToggle) {
    themeToggle.addEventListener("click", () => {
      const next = document.documentElement.getAttribute("data-theme") === "dark" ? "light" : "dark";
      try { localStorage.setItem(THEME_KEY, next); } catch { }
      applyTheme(next);
    });
  }
  sysDark.addEventListener("change", (e) => {
    let saved = null;
    try { saved = localStorage.getItem(THEME_KEY); } catch { }
    if (!saved) applyTheme(e.matches ? "dark" : "light");
  });

  // Home scroll-aware nav glass & section highlight for About / Faculty / Contact
  const isSubpage = document.body.classList.contains("subpage");
  if (topbar && !isSubpage) {
    const hashLinks = navLinks.filter((a) => (a.getAttribute("href") || "").startsWith("#"));
    const syncNav = () => {
      topbar.classList.toggle("scrolled", window.scrollY > 40);
      if (window.scrollY < 200) hashLinks.forEach((a) => a.classList.remove("active"));
    };
    syncNav();
    window.addEventListener("scroll", syncNav, { passive: true });

    const secObs = new IntersectionObserver((entries) => {
      entries.forEach((entry) => {
        if (entry.isIntersecting && window.scrollY >= 200) {
          hashLinks.forEach((a) => a.classList.toggle("active", a.getAttribute("href") === "#" + entry.target.id));
        }
      });
    }, { rootMargin: "-35% 0px -55% 0px" });
    hashLinks.forEach((a) => {
      const elNode = document.getElementById(a.getAttribute("href").slice(1));
      if (elNode) secObs.observe(elNode);
    });
  }

  // Mobile menu (backdrop, Escape close, outside click, resize close)
  if (navBurger && navWrap) {
    const backdrop = document.createElement("div");
    backdrop.className = "nav-backdrop";
    backdrop.setAttribute("aria-hidden", "true");
    document.body.append(backdrop);
    const setMenu = (open) => {
      navWrap.classList.toggle("open", open);
      backdrop.classList.toggle("open", open);
      navBurger.setAttribute("aria-expanded", String(open));
    };
    navBurger.addEventListener("click", (e) => {
      e.stopPropagation();
      setMenu(!navWrap.classList.contains("open"));
    });
    backdrop.addEventListener("click", () => setMenu(false));
    navLinks.forEach((a) => a.addEventListener("click", () => setMenu(false)));
    document.addEventListener("keydown", (e) => {
      if (e.key === "Escape" && navWrap.classList.contains("open")) {
        setMenu(false);
        navBurger.focus();
      }
    });
    window.addEventListener("resize", () => {
      if (window.innerWidth > 960 && navWrap.classList.contains("open")) setMenu(false);
    });
  }

  // ---------------- Data Renderers (window.aerossData + future Sheets API) ----------------
  const membersRoot = document.getElementById("membersRoot");
  const alumniRoot = document.getElementById("alumniRoot");
  const readsList = document.getElementById("readsList");
  const achSearch = document.getElementById("achSearch");
  const achYear = document.getElementById("achYear");
  const achTable = document.getElementById("achTable");
  const bannerSub = document.querySelector(".banner-sub");

  const el = (tag, cls, text) => {
    const node = document.createElement(tag);
    if (cls) node.className = cls;
    if (text !== undefined) node.textContent = text;
    return node;
  };
  const svgEl = (tag, attrs) => {
    const node = document.createElementNS("http://www.w3.org/2000/svg", tag);
    for (const [k, v] of Object.entries(attrs)) node.setAttribute(k, v);
    return node;
  };
  const safeUrl = (raw, allowMailto = false) => {
    const s = String(raw || "").trim();
    if (!s) return "";
    if (/^https?:\/\//i.test(s)) return s;
    if (allowMailto && /^mailto:/i.test(s)) return s;
    if (/^[a-z][a-z0-9+.-]*:/i.test(s)) return "";
    return allowMailto ? "" : s;
  };
  const niceRole = (role) => {
    const r = String(role || "").trim();
    if (!r) return "";
    if (r.toLowerCase() === "ad-hoc") return "Ad-hoc";
    return r
      .replace(/-/g, " ")
      .split(/\s+/)
      .map((w) => (w === w.toUpperCase() ? w.charAt(0) + w.slice(1).toLowerCase() : w))
      .join(" ");
  };
  const initialsOf = (name) => {
    const parts = String(name || "").trim().split(/\s+/).filter(Boolean);
    if (!parts.length) return "?";
    return parts.length === 1 ? parts[0].slice(0, 2).toUpperCase() : (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
  };
  const makeMonogram = (name) => {
    const wrap = el("div", "portrait monogram");
    wrap.setAttribute("role", "img");
    wrap.setAttribute("aria-label", `${name} (portrait unavailable)`);
    const svg = svgEl("svg", { viewBox: "0 0 180 240", "aria-hidden": "true" });
    svg.append(
      svgEl("ellipse", { cx: "90", cy: "126", rx: "74", ry: "28", fill: "none", stroke: "#b79a62", "stroke-opacity": ".35", "stroke-width": ".9", transform: "rotate(-18 90 126)" }),
      svgEl("circle", { cx: "152", cy: "96", r: "2.2", fill: "#e8d5a6" }),
      svgEl("path", { d: "M90 36 l1.8 6.2 6.2 1.8 -6.2 1.8 -1.8 6.2 -1.8 -6.2 -6.2 -1.8 6.2 -1.8z", fill: "#e8d5a6", opacity: ".75" }),
      svgEl("path", { d: "M12 240 L12 90 A78 78 0 0 1 168 90 L168 240", fill: "none", stroke: "#b79a62", "stroke-opacity": ".28", "stroke-width": "1" })
    );
    const span = el("span", "initials", initialsOf(name));
    span.setAttribute("aria-hidden", "true");
    wrap.append(svg, span);
    return wrap;
  };

  const SOCIAL_ICONS = {
    linkedin: { label: "LinkedIn", path: "M16 8a6 6 0 0 1 6 6v7h-4v-7a2 2 0 0 0-4 0v7h-4v-7a6 6 0 0 1 6-6zM2 9h4v12H2zM4 4a2 2 0 1 1 0 4 2 2 0 0 1 0-4z" },
    instagram: { label: "Instagram", path: "M7 2h10a5 5 0 0 1 5 5v10a5 5 0 0 1-5 5H7a5 5 0 0 1-5-5V7a5 5 0 0 1 5-5zm5 5.5A4.5 4.5 0 1 0 16.5 12 4.5 4.5 0 0 0 12 7.5zm0 2A2.5 2.5 0 1 1 9.5 12 2.5 2.5 0 0 1 12 9.5zm5.2-3.6a1.1 1.1 0 1 0 1.1 1.1 1.1 1.1 0 0 0-1.1-1.1z" },
    github: { label: "GitHub", path: "M12 2a10 10 0 0 0-3.16 19.49c.5.09.68-.22.68-.48v-1.7c-2.78.6-3.37-1.34-3.37-1.34-.45-1.16-1.11-1.47-1.11-1.47-.91-.62.07-.6.07-.6 1 .07 1.53 1.03 1.53 1.03.89 1.52 2.34 1.08 2.91.83.09-.65.35-1.08.63-1.33-2.22-.25-4.55-1.11-4.55-4.94 0-1.09.39-1.98 1.03-2.68-.1-.25-.45-1.27.1-2.65 0 0 .84-.27 2.75 1.02a9.6 9.6 0 0 1 5 0c1.91-1.29 2.75-1.02 2.75-1.02.55 1.38.2 2.4.1 2.65.64.7 1.03 1.59 1.03 2.68 0 3.84-2.34 4.68-4.57 4.93.36.31.68.92.68 1.85v2.74c0 .27.18.58.69.48A10 10 0 0 0 12 2z" },
    email: { label: "Email", path: "M4 5h16a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V7a2 2 0 0 1 2-2zm0 2v.4l8 5.2 8-5.2V7H4zm16 10V9.7l-7.46 4.85a1 1 0 0 1-1.08 0L4 9.7V17h16z" },
    discord: { label: "Discord", path: "M19.3 5.3A16 16 0 0 0 15.3 4l-.5 1a14 14 0 0 0-5.6 0l-.5-1a16 16 0 0 0-4 1.3C2.2 9 1.5 12.6 1.8 16.2a16 16 0 0 0 4.9 2.5l1-1.6a10 10 0 0 1-1.6-.8l.4-.3a11.5 11.5 0 0 0 11 0l.4.3a10 10 0 0 1-1.6.8l1 1.6a16 16 0 0 0 4.9-2.5c.4-4.2-.7-7.8-2.9-10.9zM8.7 14c-1 0-1.7-.9-1.7-2s.8-2 1.7-2 1.7.9 1.7 2-.8 2-1.7 2zm6.6 0c-1 0-1.7-.9-1.7-2s.8-2 1.7-2 1.7.9 1.7 2-.8 2-1.7 2z" },
    spotify: { label: "Spotify", path: "M12 2a10 10 0 1 0 0 20 10 10 0 0 0 0-20zm4.6 14.4a.75.75 0 0 1-1.03.25c-2.82-1.72-6.37-2.11-10.55-1.16a.75.75 0 1 1-.33-1.46c4.57-1.05 8.5-.6 11.66 1.34a.75.75 0 0 1 .25 1.03zm1.22-2.72a.94.94 0 0 1-1.29.31c-3.23-1.99-8.15-2.56-11.97-1.4a.94.94 0 1 1-.55-1.8c4.36-1.32 9.79-.68 13.5 1.6a.94.94 0 0 1 .31 1.29zm.11-2.83C14.06 8.56 7.68 8.35 4 9.47a1.12 1.12 0 1 1-.65-2.15c4.23-1.28 11.27-1.03 15.72 1.61a1.12 1.12 0 0 1-1.14 1.92z" },
    pinterest: { label: "Pinterest", path: "M12 2a10 10 0 0 0-3.64 19.31c-.05-.79-.09-2 .02-2.86l1.16-4.92s-.3-.59-.3-1.47c0-1.38.8-2.41 1.8-2.41.85 0 1.26.64 1.26 1.4 0 .85-.54 2.13-.83 3.31-.24.99.5 1.8 1.48 1.8 1.77 0 3.13-1.87 3.13-4.56 0-2.38-1.71-4.05-4.16-4.05-2.83 0-4.49 2.12-4.49 4.32 0 .86.33 1.77.74 2.27.08.1.09.19.07.29l-.28 1.12c-.04.18-.15.22-.34.13-1.25-.58-2.03-2.41-2.03-3.88 0-3.16 2.3-6.06 6.62-6.06 3.47 0 6.17 2.48 6.17 5.79 0 3.45-2.18 6.23-5.2 6.23-1.02 0-1.97-.53-2.3-1.15l-.63 2.38c-.23.87-.84 1.96-1.25 2.63A10 10 0 1 0 12 2z" },
    bereal: { label: "BeReal", path: "M5 6h14a3 3 0 0 1 3 3v6a3 3 0 0 1-3 3H5a3 3 0 0 1-3-3V9a3 3 0 0 1 3-3zm4 3a3 3 0 1 0 0 6 3 3 0 0 0 0-6zm6.5 1.5a1.5 1.5 0 1 0 0 3 1.5 1.5 0 0 0 0-3z" },
  };

  const buildSocials = (socials, memberName) => {
    if (!socials || typeof socials !== "object") return null;
    const links = [];
    for (const [key, rawUrl] of Object.entries(socials)) {
      const url = safeUrl(rawUrl, true);
      if (!url) continue;
      const meta = SOCIAL_ICONS[key.toLowerCase()];
      const a = el("a");
      a.href = url;
      if (!url.startsWith("mailto:")) {
        a.target = "_blank";
        a.rel = "noopener noreferrer";
      }
      const label = meta ? meta.label : key;
      a.setAttribute("aria-label", `${memberName} on ${label}`);
      a.title = label;
      if (meta) {
        const svg = svgEl("svg", { viewBox: "0 0 24 24", fill: "currentColor", "aria-hidden": "true" });
        svg.append(svgEl("path", { d: meta.path }));
        a.append(svg);
      } else {
        a.textContent = label.slice(0, 2);
      }
      links.push(a);
    }
    if (!links.length) return null;
    const row = el("div", "member-socials");
    row.append(...links);
    return row;
  };

  const renderMembers = (team) => {
    if (!membersRoot) return;
    const groups = Array.isArray(team) ? team : [];
    const frag = document.createDocumentFragment();
    let total = 0;
    const classLabels = [];
    for (const grp of groups) {
      const list = (Array.isArray(grp.members) ? grp.members : []).filter((m) => !m.hidden);
      if (!list.length) continue;
      const yearLabel = String(grp.year || "").trim();
      classLabels.push(yearLabel.replace(/^Class\s+/i, ""));
      total += list.length;

      const cohort = el("div", "cohort");
      cohort.append(el("h3", "", yearLabel || "Members"));
      const buildCard = (m) => {
        const name = String(m.name || "").trim();
        const role = niceRole(m.role);
        const rawImg = String(m.image || "").trim();
        const isBlank = !rawImg || /blank\.jpg$/i.test(rawImg);
        const src = isBlank ? "" : safeUrl(rawImg, false);
        const fig = el("figure");
        if (src) {
          const p = el("div", "portrait");
          const img = el("img");
          img.src = src;
          img.alt = name;
          img.loading = "lazy";
          if (/pranav/i.test(src)) img.style.objectPosition = "50% 82%";
          p.append(img);
          fig.append(p);
        } else {
          fig.append(makeMonogram(name));
        }
        const cap = el("figcaption");
        cap.append(el("b", "", name), el("span", "", role));
        const socialRow = buildSocials(m.socials, name);
        if (socialRow) cap.append(socialRow);
        fig.append(cap);
        return fig;
      };
      const appendGrid = (items, cls = "grid", target = cohort) => {
        if (!items.length) return;
        const grid = el("div", cls);
        for (const m of items) grid.append(buildCard(m));
        target.append(grid);
      };
      if (/^Class\s+(XII|12)$/i.test(yearLabel) && list.length > 3) {
        const splitWrap = el("div", "cohort-split");
        appendGrid(list.slice(0, 3), "grid grid-3", splitWrap);
        appendGrid(list.slice(3, 6), "grid grid-3", splitWrap);
        appendGrid(list.slice(6), "grid", splitWrap);
        cohort.append(splitWrap);
      } else {
        appendGrid(list, "grid");
      }
      frag.append(cohort);
    }
    if (!total) {
      membersRoot.replaceChildren(el("p", "data-state", "No member records found."));
      return;
    }
    membersRoot.replaceChildren(frag);
    if (bannerSub) {
      const range = classLabels.length > 1 ? ` across classes ${classLabels[classLabels.length - 1]}\u2013${classLabels[0]}` : "";
      bannerSub.textContent = `2026\u201327 session \u00b7 ${total} ${total === 1 ? "member" : "members"}${range}.`;
    }
  };

  const renderAlumni = (alumni) => {
    if (!alumniRoot) return;
    const batches = Array.isArray(alumni) ? alumni.filter((b) => Array.isArray(b.members) && b.members.length) : [];
    if (!batches.length) {
      alumniRoot.replaceChildren(el("p", "data-state", "No alumni records found."));
      return;
    }
    const sorted = [...batches].sort((a, b) => String(b.year || "").localeCompare(String(a.year || ""), undefined, { numeric: true }));
    let total = 0;
    const frag = document.createDocumentFragment();
    sorted.forEach((b, idx) => {
      const det = el("details");
      if (idx === 0) det.open = true;
      const sum = el("summary");
      const left = el("span", "sum-left", String(b.year || "").replace("-", "\u2013"));
      if (idx === 0) left.append(el("em", "batch-note", "Latest batch"));
      const countText = b.members.length === 1 ? "1 alumnus" : `${b.members.length} alumni`;
      sum.append(left, el("span", "sum-meta", countText));
      const names = el("div", "names");
      for (const m of b.members) {
        total++;
        const fig = el("figure");
        const cap = el("figcaption");
        cap.append(el("b", "", String(m.name || "").trim()), el("span", "", niceRole(m.role)));
        fig.append(cap);
        names.append(fig);
      }
      det.append(sum, names);
      frag.append(det);
    });
    alumniRoot.replaceChildren(frag);
    if (bannerSub) {
      bannerSub.textContent = `${sorted.length} ${sorted.length === 1 ? "batch" : "batches"} since 2009 \u00b7 ${total} alumni records.`;
    }
  };

  const renderReads = (learn) => {
    if (!readsList) return;
    const items = Array.isArray(learn) ? learn : [];
    if (!items.length) {
      readsList.replaceChildren(el("li", "data-state", "No articles found."));
      return;
    }
    const frag = document.createDocumentFragment();
    for (const r of items) {
      const li = el("li");
      const a = el("a");
      const url = safeUrl(r.link, false);
      if (url) {
        a.href = url;
        a.target = "_blank";
        a.rel = "noopener noreferrer";
      }
      const meta = [String(r.author || "").trim(), String(r.date || "").trim()].filter(Boolean).join(" \u2022 ");
      a.append(el("b", "", String(r.title || "").trim()), el("span", "", meta));
      li.append(a);
      frag.append(li);
    }
    readsList.replaceChildren(frag);
    if (bannerSub) {
      bannerSub.textContent = `${items.length} introductory notes and courses written by our alumni.`;
    }
  };

  const renderAchievements = (achievements) => {
    if (!achSearch || !achYear || !achTable) return;
    const tbody = achTable.querySelector("tbody");
    const achCount = document.getElementById("achCount");
    const achEmpty = document.getElementById("achEmpty");
    const achStatus = document.getElementById("achStatus");
    const rows = Array.isArray(achievements) ? achievements : [];
    if (achStatus) achStatus.remove();
    if (!rows.length) {
      achEmpty.textContent = "No achievement records found.";
      achEmpty.style.display = "block";
      achCount.textContent = "0 awards";
      return;
    }
    const years = Array.from(new Set(rows.map((r) => String(r.year || "").trim()).filter((y) => /^\d{4}$/.test(y)))).sort((a, b) => Number(b) - Number(a));
    const prevYear = achYear.value;
    const allOpt = el("option", "", "All years");
    allOpt.value = "";
    const optFrag = document.createDocumentFragment();
    optFrag.append(allOpt);
    for (const y of years) {
      const opt = el("option", "", y);
      opt.value = y;
      optFrag.append(opt);
    }
    achYear.replaceChildren(optFrag);
    achYear.value = years.includes(prevYear) ? prevYear : "";

    const rowFrag = document.createDocumentFragment();
    const achRows = rows.map((r) => {
      const yr = String(r.year || "").trim();
      const tr = el("tr");
      tr.dataset.year = yr;
      const projTd = el("td", "", String(r.project || "").trim());
      projTd.setAttribute("data-label", "Project");
      tr.append(
        el("td", "", String(r.competition || "").trim()),
        el("td", "", String(r.award || "").trim()),
        el("td", "yr", yr),
        projTd
      );
      rowFrag.append(tr);
      return tr;
    });
    tbody.replaceChildren(rowFrag);

    const filterAch = () => {
      const q = achSearch.value.trim().toLowerCase();
      const y = achYear.value;
      let visible = 0;
      for (const tr of achRows) {
        const matchY = !y || tr.dataset.year === y;
        const matchQ = !q || tr.textContent.toLowerCase().includes(q);
        const show = matchY && matchQ;
        tr.style.display = show ? "" : "none";
        if (show) visible++;
      }
      achCount.textContent = visible === 1 ? "1 award" : `${visible} awards`;
      achEmpty.style.display = visible === 0 ? "block" : "none";
    };
    achSearch.oninput = filterAch;
    achYear.onchange = filterAch;
    filterAch();
    if (bannerSub) {
      const earliest = years.length ? ` since ${years[years.length - 1]}` : "";
      bannerSub.textContent = `${rows.length} national and international competition honours${earliest}.`;
    }
  };

  if (membersRoot || alumniRoot || readsList || achTable) {
    const parseGvizRows = (text) => {
      const m = text.match(/setResponse\(([\s\S]*)\);?\s*$/);
      if (!m) throw new Error("Unexpected Sheets response");
      const json = JSON.parse(m[1]);
      if (json.status !== "ok" || !json.table) throw new Error("Sheets query failed");
      const cols = json.table.cols.map((c) => String(c.label || "").trim());
      return (json.table.rows || [])
        .map((row) => {
          const obj = {};
          cols.forEach((h, i) => {
            if (!h) return;
            const cell = row.c && row.c[i];
            obj[h] = cell && cell.v !== null && cell.v !== undefined ? String(cell.f !== undefined && cell.f !== null ? cell.f : cell.v).trim() : "";
          });
          return obj;
        })
        .filter((obj) => Object.values(obj).some(Boolean));
    };

    const fetchSheetTab = async (tab) => {
      const url = `https://docs.google.com/spreadsheets/d/${SHEET_ID}/gviz/tq?tqx=out:json&headers=1&sheet=${encodeURIComponent(tab)}`;
      const res = await fetch(url, { cache: "no-store" });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      return parseGvizRows(await res.text());
    };

    const groupRows = (rows, mapItem) => {
      const map = new Map();
      for (const r of rows) {
        const yr = String(r.year || "").trim();
        if (!yr) continue;
        if (!map.has(yr)) map.set(yr, []);
        map.get(yr).push(mapItem(r));
      }
      return Array.from(map.entries()).map(([year, members]) => ({ year, members }));
    };

    const hydrate = (data) => {
      if (!data) return;
      if (membersRoot && data.team) renderMembers(data.team);
      if (alumniRoot && data.alumni) renderAlumni(data.alumni);
      if (readsList && data.learn) renderReads(data.learn);
      if (achTable && data.achievements) renderAchievements(data.achievements);
    };

    // Instant initial render from local js/data.js fallback, then refresh live from Google Sheets / API
    hydrate(window.aerossData);

    if (location.protocol !== "file:") {
      if (DATA_API_URL) {
        fetch(DATA_API_URL, { cache: "no-store" })
          .then((r) => { if (!r.ok) throw new Error(`HTTP ${r.status}`); return r.json(); })
          .then((remote) => hydrate(remote))
          .catch(() => { });
      } else if (SHEET_ID) {
        if (membersRoot) {
          fetchSheetTab("Members")
            .then((rows) => {
              const team = groupRows(rows, (r) => {
                const socials = {};
                for (const k of SOCIAL_KEYS) if (r[k]) socials[k] = r[k];
                const member = { name: r.name, role: r.role, image: r.image, socials };
                if (String(r.hidden).toUpperCase() === "TRUE") member.hidden = true;
                return member;
              });
              if (team.length) renderMembers(team);
            })
            .catch(() => { });
        }
        if (alumniRoot) {
          fetchSheetTab("Alumni")
            .then((rows) => {
              const alumni = groupRows(rows, (r) => ({ name: r.name, role: r.role }));
              if (alumni.length) renderAlumni(alumni);
            })
            .catch(() => { });
        }
        if (achTable) {
          fetchSheetTab("Achievements")
            .then((rows) => { if (rows.length) renderAchievements(rows); })
            .catch(() => { });
        }
        if (readsList) {
          fetchSheetTab("Learn")
            .then((rows) => { if (rows.length) renderReads(rows); })
            .catch(() => { });
        }
      }
    }
  }

  // Winter sky preference (persisted across pages)
  let savedSky = null;
  try { savedSky = localStorage.getItem(SKY_KEY); } catch { }
  let winterOn = savedSky === null ? !reduceMotion : savedSky === "on";

  if (!skyHost || !canvas) return;
  const ctx = canvas.getContext("2d");
  const isCompact = skyHost.classList.contains("page-banner");
  let w = 0, h = 0, dpr = 1, rafId = 0, hostVisible = true;
  let stars = [], flakes = [], meteors = [];
  const rand = (min, max) => Math.random() * (max - min) + min;

  const seedScene = () => {
    const isSmall = w < 600;
    const density = isCompact ? 6200 : (isSmall ? 9600 : 7800);
    const starCount = Math.min(isCompact ? 72 : (isSmall ? 95 : 180), Math.max(36, Math.round((w * h) / density)));
    const tints = ["#ffffff", "#f6ebd0", "#dce8ff", "#fff4dc"];
    stars = Array.from({ length: starCount }, () => ({
      x: Math.random() * w,
      y: Math.random() * h * (isCompact ? 0.96 : 0.86),
      r: Math.random() < 0.14 ? rand(1.1, 1.8) : rand(0.45, 1.1),
      base: rand(0.26, 0.82),
      phase: Math.random() * Math.PI * 2,
      speed: rand(0.6, 1.8),
      color: tints[Math.floor(Math.random() * tints.length)]
    }));

    const flakeCount = isCompact
      ? Math.min(24, Math.max(10, Math.round(w / 46)))
      : Math.min(isSmall ? 30 : 72, Math.max(18, Math.round(w / 22)));
    flakes = Array.from({ length: flakeCount }, () => ({
      x: Math.random() * w,
      y: Math.random() * h,
      r: rand(0.9, isCompact ? 2.1 : 2.7),
      vy: rand(12, isCompact ? 24 : 34),
      vx: rand(-9, 13),
      sway: rand(0.4, 1.2),
      phase: Math.random() * Math.PI * 2,
      alpha: rand(0.18, isCompact ? 0.5 : 0.62),
      crystal: Math.random() < 0.22
    }));
  };

  const spawnMeteor = (sx, sy) => {
    meteors.push({
      x: sx ?? rand(w * 0.12, w * 0.65),
      y: sy ?? rand(h * 0.08, h * 0.4),
      vx: rand(260, 420),
      vy: rand(65, isCompact ? 110 : 145),
      life: 0,
      maxLife: rand(0.8, 1.3),
      len: rand(65, 125)
    });
  };

  const drawCrystal = (x, y, r, alpha) => {
    ctx.save();
    ctx.translate(x, y);
    ctx.strokeStyle = `rgba(244, 248, 255, ${alpha})`;
    ctx.lineWidth = 0.7;
    for (let i = 0; i < 3; i++) {
      ctx.beginPath();
      ctx.moveTo(-r * 1.6, 0);
      ctx.lineTo(r * 1.6, 0);
      ctx.stroke();
      ctx.rotate(Math.PI / 3);
    }
    ctx.restore();
  };

  let lastTime = performance.now();
  let nextMeteorAt = performance.now() + 4500;

  const drawFrame = (now, dt) => {
    ctx.clearRect(0, 0, w, h);
    const t = now * 0.001;

    for (const s of stars) {
      const tw = winterOn ? 0.68 + 0.32 * Math.sin(t * s.speed + s.phase) : 1;
      ctx.globalAlpha = s.base * tw;
      ctx.fillStyle = s.color;
      ctx.beginPath();
      ctx.arc(s.x, s.y, s.r, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
    if (!winterOn) return;

    for (const f of flakes) {
      if (dt > 0) {
        f.y += f.vy * dt;
        f.x += (f.vx + Math.sin(t * f.sway + f.phase) * 8) * dt;
        if (f.y > h + 8) { f.y = -8; f.x = Math.random() * w; }
        if (f.x > w + 8) f.x = -8;
        if (f.x < -8) f.x = w + 8;
      }
      if (f.crystal) drawCrystal(f.x, f.y, f.r, f.alpha * 0.9);
      else {
        ctx.fillStyle = `rgba(242, 246, 255, ${f.alpha})`;
        ctx.beginPath();
        ctx.arc(f.x, f.y, f.r, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    if (now > nextMeteorAt && dt > 0) {
      spawnMeteor();
      nextMeteorAt = now + rand(isCompact ? 9000 : 6500, isCompact ? 15000 : 12500);
    }

    meteors = meteors.filter((m) => m.life < m.maxLife);
    for (const m of meteors) {
      if (dt > 0) { m.life += dt; m.x += m.vx * dt; m.y += m.vy * dt; }
      const p = m.life / m.maxLife;
      const fade = Math.sin(p * Math.PI);
      const mag = Math.hypot(m.vx, m.vy);
      const tx = m.x - (m.vx / mag) * m.len;
      const ty = m.y - (m.vy / mag) * m.len;
      const grad = ctx.createLinearGradient(tx, ty, m.x, m.y);
      grad.addColorStop(0, "rgba(232, 213, 166, 0)");
      grad.addColorStop(1, `rgba(255, 244, 212, ${0.9 * fade})`);
      ctx.strokeStyle = grad;
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.moveTo(tx, ty);
      ctx.lineTo(m.x, m.y);
      ctx.stroke();

      ctx.fillStyle = `rgba(255, 249, 232, ${fade})`;
      ctx.beginPath();
      ctx.arc(m.x, m.y, 1.8, 0, Math.PI * 2);
      ctx.fill();
    }
  };

  const loop = (now) => {
    const dt = Math.min(0.05, Math.max(0, (now - lastTime) / 1000));
    lastTime = now;
    if (hostVisible && winterOn) {
      drawFrame(now, dt);
      rafId = requestAnimationFrame(loop);
    } else rafId = 0;
  };

  const resize = () => {
    dpr = Math.min(window.devicePixelRatio || 1, 2);
    w = skyHost.clientWidth;
    h = skyHost.clientHeight;
    canvas.width = Math.round(w * dpr);
    canvas.height = Math.round(h * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    seedScene();
    drawFrame(performance.now(), 0);
  };

  const applyWinterState = () => {
    document.body.classList.toggle("winter-off", !winterOn);
    if (snowToggle) snowToggle.setAttribute("aria-pressed", String(winterOn));
    if (snowLabel) snowLabel.textContent = winterOn ? "Winter sky" : "Sky paused";
    if (astroSvg && typeof astroSvg.pauseAnimations === "function") {
      if (winterOn) astroSvg.unpauseAnimations();
      else astroSvg.pauseAnimations();
    }
    if (winterOn) {
      if (!rafId && hostVisible) { lastTime = performance.now(); rafId = requestAnimationFrame(loop); }
    } else {
      if (rafId) cancelAnimationFrame(rafId);
      rafId = 0;
      meteors = [];
      drawFrame(performance.now(), 0);
    }
  };

  if (snowToggle) {
    snowToggle.addEventListener("click", () => {
      winterOn = !winterOn;
      try { localStorage.setItem(SKY_KEY, winterOn ? "on" : "off"); } catch { }
      applyWinterState();
    });
  }

  skyHost.addEventListener("click", (e) => {
    if (!winterOn || e.target.closest("a, button")) return;
    const rect = skyHost.getBoundingClientRect();
    spawnMeteor(e.clientX - rect.left, e.clientY - rect.top);
  });

  const hostObserver = new IntersectionObserver((entries) => {
    hostVisible = entries[0].isIntersecting;
    if (hostVisible && winterOn && !rafId) {
      lastTime = performance.now();
      rafId = requestAnimationFrame(loop);
    }
  }, { threshold: 0.02 });
  hostObserver.observe(skyHost);

  window.addEventListener("resize", resize);
  resize();
  applyWinterState();
})();
