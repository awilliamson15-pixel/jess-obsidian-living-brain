const { Plugin, PluginSettingTab, Setting, ItemView, Notice, TFile, Platform } = require("obsidian");
const VIEW = "jess-living-brain-view";
const LOOK = 1;                       // raise this when the look below changes, so it is applied once more
const HOME = "Home.md";

// Six colours for the whole vault. The map, the folders, the front page and the graph all use the same ones.
const GROUPS = {
  trading:  { dark: "#dba94a", light: "#9a6b10" },
  research: { dark: "#5aa2ff", light: "#1f68c8" },
  jess:     { dark: "#35bda9", light: "#0d7f70" },
  rules:    { dark: "#ec6a70", light: "#b8323b" },
  plans:    { dark: "#a48df0", light: "#6a4fc4" },
  machine:  { dark: "#8c9ab0", light: "#56647a" },
};
// Longest path wins. Anything new falls back to its top folder in the plans colour.
const AREAS = [
  ["Live/Strategies", "Strategies", "trading"], ["Live/Trades", "Trades", "trading"], ["Trading", "Trading", "trading"],
  ["Live/Findings", "Findings", "research"], ["Live/Concepts", "Concepts", "research"], ["Live/Clippings", "Clippings", "research"],
  ["Live/Ideas", "Research", "research"], ["Research", "Research", "research"],
  ["Live/Days", "Jess's days", "jess"], ["Live", "Jess right now", "jess"], ["Jess", "Jess", "jess"], ["Boss", "Jarvis", "jess"],
  ["Risk", "Risk", "rules"], ["Rules", "Rules", "rules"], ["Lessons", "Rules", "rules"],
  ["Plans", "Plans", "plans"], ["Decisions", "Decisions", "plans"], ["Team", "Team", "plans"], ["Log", "Work log", "plans"],
  ["Library", "Code and docs", "machine"], ["Servers", "Servers", "machine"], ["Dashboard", "Website", "machine"],
];
const SKIP = ["Templates/", "Bases/"];
const MAXDOT = 9;                      // a note never grows past this on screen, so its name has room
const GOLDEN = Math.PI * (3 - Math.sqrt(5));

function areaOf(path) {
  let best = null;
  for (const a of AREAS) if (path.startsWith(a[0] + "/") && (!best || a[0].length > best[0].length)) best = a;
  if (best) return { label: best[1], group: best[2] };
  return path.includes("/") ? { label: path.split("/")[0], group: "plans" } : { label: "Front pages", group: "jess" };
}

// Put circles down biggest first, each at the first free spot on a spiral. `squash` below 1 makes the pack tall, for phones.
function pack(circles, gap, squash) {
  const done = [];
  for (const c of [...circles].sort((a, b) => b.r - a.r || (a.label < b.label ? -1 : 1))) {
    for (let i = 0; ; i++) {
      const d = 3.2 * Math.sqrt(i), t = i * GOLDEN, x = d * Math.cos(t) * squash, y = d * Math.sin(t) / squash;
      if (done.every(o => Math.hypot(o.x - x, o.y - y) >= o.r + c.r + gap)) { c.x = x; c.y = y; done.push(c); break; }
    }
  }
}

class BrainMap extends ItemView {
  constructor(leaf, plugin) {
    super(leaf);
    this.plugin = plugin; this.navigation = true;
    this.notes = []; this.discs = []; this.cam = { x: 0, y: 0, k: 1 }; this.fingers = new Map(); this.sel = null; this.hits = null;
  }
  getViewType() { return VIEW; }
  getDisplayText() { return "Brain map"; }
  getIcon() { return "orbit"; }

  async onOpen() {
    const root = this.contentEl; root.empty(); root.addClass("jlb-root");
    const bar = root.createDiv({ cls: "jlb-bar" });
    this.search = bar.createEl("input", { cls: "jlb-search", attr: { type: "search", placeholder: "Find a note", "aria-label": "Find a note" } });
    this.whole = bar.createEl("button", { cls: "jlb-btn", text: "Whole map" });
    const home = bar.createEl("button", { cls: "jlb-btn", text: "Home" });
    this.wrap = root.createDiv({ cls: "jlb-wrap" });
    this.canvas = this.wrap.createEl("canvas", { cls: "jlb-canvas", attr: { "aria-label": "Map of every note, grouped by area" } });
    this.ctx = this.canvas.getContext("2d");
    this.results = this.wrap.createDiv({ cls: "jlb-results jlb-off" });
    this.card = this.wrap.createDiv({ cls: "jlb-card jlb-off" });
    this.registerDomEvent(this.search, "input", () => this.find());
    this.registerDomEvent(this.whole, "click", () => { this.pick(null); this.search.value = ""; this.find(); this.fly(this.fitAll()); });
    this.registerDomEvent(home, "click", () => void this.plugin.openHome());
    this.registerDomEvent(this.canvas, "pointerdown", e => this.down(e));
    this.registerDomEvent(this.canvas, "pointermove", e => this.move(e));
    this.registerDomEvent(this.canvas, "pointerup", e => this.up(e));
    this.registerDomEvent(this.canvas, "pointercancel", e => { this.fingers.delete(e.pointerId); this.moved = true; });
    this.canvas.addEventListener("wheel", e => { e.preventDefault(); const p = this.at(e); this.zoom(p, Math.exp(-e.deltaY * .0016)); }, { passive: false });
    this.registerEvent(this.app.workspace.on("css-change", () => { this.colours(); this.draw(); }));
    this.registerEvent(this.app.metadataCache.on("resolved", () => { window.clearTimeout(this.later); this.later = window.setTimeout(() => this.gather(), 1500); }));
    this.colours(); this.gather(true);
    this.ro = new ResizeObserver(() => this.resize()); this.ro.observe(this.wrap);
  }
  async onClose() { this.ro?.disconnect(); window.clearTimeout(this.later); cancelAnimationFrame(this.raf); }

  colours() {
    const s = getComputedStyle(document.body), v = n => s.getPropertyValue(n).trim();
    this.dark = document.body.classList.contains("theme-dark");
    this.ink = v("--text-normal"); this.mute = v("--text-muted"); this.bg = v("--background-primary");
    this.font = v("--font-interface") || "sans-serif";
    this.col = Object.fromEntries(Object.entries(GROUPS).map(([k, c]) => [k, this.dark ? c.dark : c.light]));
  }

  gather(first) {
    const files = this.app.vault.getMarkdownFiles().filter(f => !SKIP.some(s => f.path.startsWith(s)));
    const stamp = files.length + ":" + Math.max(0, ...files.map(f => f.stat.mtime));
    if (stamp === this.stamp) return; this.stamp = stamp;
    const byPath = new Map(), areas = new Map(), res = this.app.metadataCache.resolvedLinks;
    for (const f of files) {
      const a = areaOf(f.path), n = { path: f.path, name: f.basename, area: a.label, group: a.group, deg: 0, to: new Set() };
      if (a.label === "Strategies") n.family = n.name.replace(/^Strateg(y|ies) /, "").replace(/-[0-9a-f]{8,}.*$/, "");
      byPath.set(f.path, n);
      if (!areas.has(a.label)) areas.set(a.label, { label: a.label, group: a.group, notes: [] });
      areas.get(a.label).notes.push(n);
    }
    for (const [from, targets] of Object.entries(res)) {
      const a = byPath.get(from); if (!a) continue;
      for (const t in targets) { const b = byPath.get(t); if (b && b !== a) { a.to.add(b); b.to.add(a); } }
    }
    this.notes = [...byPath.values()]; for (const n of this.notes) n.deg = n.to.size;
    this.areas = [...areas.values()]; this.byPath = byPath;
    if (this.sel) this.sel = byPath.get(this.sel.path) || null;
    this.layout(); if (first) this.fit = true; else this.draw();
  }

  layout() {
    const w = this.wrap.clientWidth || 390, h = (this.wrap.clientHeight || 700) - (Platform.isPhone ? 92 : 0);
    const squash = Math.max(.72, Math.min(1.35, Math.sqrt(w / h)));
    this.laidFor = squash;
    const seed = (disc, notes, cx, cy) => {               // most linked note in the middle, the rest spiral out like a sunflower
      const step = disc.r * .9 / Math.sqrt(notes.length + .5), size = Math.min(5, step * .62);
      [...notes].sort((a, b) => b.deg - a.deg || (a.name < b.name ? -1 : 1)).forEach((n, i) => {
        const d = step * Math.sqrt(i + (notes.length > 1 ? .25 : 0)), t = i * GOLDEN;
        n.x = cx + d * Math.cos(t); n.y = cy + d * Math.sin(t); n.r = size;
      });
    };
    for (const a of this.areas) {
      a.kids = null; a.r = 26 + 2.5 * Math.sqrt(a.notes.length);
      if (a.label !== "Strategies") continue;
      const fam = new Map();
      for (const n of a.notes) { if (!fam.has(n.family)) fam.set(n.family, { label: n.family, group: a.group, notes: [] }); fam.get(n.family).notes.push(n); }
      a.kids = [...fam.values()]; for (const k of a.kids) k.r = 5 + 2 * Math.sqrt(k.notes.length);
      pack(a.kids, 3, 1);
      a.r = Math.max(...a.kids.map(k => Math.hypot(k.x, k.y) + k.r)) + 7;
    }
    pack(this.areas, 15, squash);
    for (const a of this.areas) {
      if (!a.kids) { seed(a, a.notes, a.x, a.y); continue; }
      for (const k of a.kids) { k.x += a.x; k.y += a.y; seed(k, k.notes, k.x, k.y); }
    }
    this.discs = this.areas.flatMap(a => [a, ...(a.kids || [])]);
    const pairs = new Map();
    for (const n of this.notes) for (const t of n.to) if (n.area < t.area) { const k = n.area + "|" + t.area; pairs.set(k, (pairs.get(k) || 0) + 1); }
    const at = new Map(this.areas.map(a => [a.label, a]));
    this.roads = [...pairs].sort((a, b) => b[1] - a[1]).slice(0, 26).map(([k, n]) => { const [a, b] = k.split("|"); return { a: at.get(a), b: at.get(b), n }; });
  }

  resize() {
    const w = this.wrap.clientWidth, h = this.wrap.clientHeight, d = Math.min(window.devicePixelRatio || 1, 2.5); if (!w || !h) return;
    this.canvas.width = Math.round(w * d); this.canvas.height = Math.round(h * d); this.dpr = d;
    const squash = Math.max(.72, Math.min(1.35, Math.sqrt(w / (h - (Platform.isPhone ? 92 : 0)))));
    if (Math.abs(squash - this.laidFor) > .08) { this.layout(); this.fit = true; }
    if (this.fit) { this.fit = false; this.cam = this.fitAll(); }
    this.draw();
  }
  box(x0, y0, x1, y1, pad) {
    const w = this.wrap.clientWidth, under = Platform.isPhone ? 92 : 0, h = this.wrap.clientHeight - under;   // Obsidian's bar floats over the bottom on a phone
    const k = Math.min((w - pad * 2) / (x1 - x0), (h - pad * 2) / (y1 - y0));
    return { x: (x0 + x1) / 2, y: (y0 + y1) / 2 + under / 2 / k, k };
  }
  fitAll() {
    const e = this.areas; if (!e?.length) return { x: 0, y: 0, k: 1 };
    return this.box(Math.min(...e.map(a => a.x - a.r)), Math.min(...e.map(a => a.y - a.r)) - 6, Math.max(...e.map(a => a.x + a.r)), Math.max(...e.map(a => a.y + a.r)) + 14, 10);
  }
  fitDisc(d) { return this.box(d.x - d.r, d.y - d.r, d.x + d.r, d.y + d.r, 34); }

  fly(to) {
    cancelAnimationFrame(this.raf);
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) { this.cam = to; this.draw(); return; }
    const from = { ...this.cam }, t0 = performance.now();
    const step = now => {
      const t = Math.min(1, (now - t0) / 380), e = 1 - Math.pow(1 - t, 3);
      const k = from.k * Math.pow(to.k / from.k, e);
      this.cam = { x: from.x + (to.x - from.x) * e, y: from.y + (to.y - from.y) * e, k }; this.draw();
      if (t < 1) this.raf = requestAnimationFrame(step);
    };
    this.raf = requestAnimationFrame(step);
  }
  zoom(p, by) {
    const min = this.fitAll().k * .7, k = Math.max(min, Math.min(26, this.cam.k * by)), w = this.toWorld(p);
    this.cam.k = k; const v = this.toWorld(p); this.cam.x += w.x - v.x; this.cam.y += w.y - v.y; this.draw();
  }
  toWorld(p) { return { x: (p.x - this.wrap.clientWidth / 2) / this.cam.k + this.cam.x, y: (p.y - this.wrap.clientHeight / 2) / this.cam.k + this.cam.y }; }
  toScreen(p) { return { x: (p.x - this.cam.x) * this.cam.k + this.wrap.clientWidth / 2, y: (p.y - this.cam.y) * this.cam.k + this.wrap.clientHeight / 2 }; }
  at(e) { const r = this.canvas.getBoundingClientRect(); return { x: e.clientX - r.left, y: e.clientY - r.top }; }

  down(e) {
    try { this.canvas.setPointerCapture(e.pointerId); } catch { /* a finger that already lifted */ }
    cancelAnimationFrame(this.raf); if (!this.fingers.size) this.moved = false;
    this.fingers.set(e.pointerId, this.at(e));
  }
  move(e) {
    const old = this.fingers.get(e.pointerId); if (!old) return; const now = this.at(e);
    if (this.fingers.size === 1) {
      if (!this.moved && Math.hypot(now.x - old.x, now.y - old.y) < 6) return;
      this.moved = true; this.cam.x -= (now.x - old.x) / this.cam.k; this.cam.y -= (now.y - old.y) / this.cam.k;
      this.fingers.set(e.pointerId, now); this.draw(); return;
    }
    this.moved = true;
    const other = [...this.fingers].find(([id]) => id !== e.pointerId)[1];
    const was = Math.hypot(old.x - other.x, old.y - other.y), is = Math.hypot(now.x - other.x, now.y - other.y);
    const mid = { x: (now.x + other.x) / 2, y: (now.y + other.y) / 2 };
    this.cam.x -= (now.x - old.x) / 2 / this.cam.k; this.cam.y -= (now.y - old.y) / 2 / this.cam.k;
    this.fingers.set(e.pointerId, now); if (was > 0) this.zoom(mid, is / was);
  }
  up(e) {
    if (!this.fingers.delete(e.pointerId) || this.moved || this.fingers.size) return;
    const p = this.at(e), w = this.toWorld(p); let best = null, d = 22 / this.cam.k;
    const inside = this.discs.filter(c => Math.hypot(c.x - w.x, c.y - w.y) <= c.r).pop();
    const big = inside && inside.r * this.cam.k * 2 > Math.min(this.wrap.clientWidth, this.wrap.clientHeight) * .55;
    if (big && !(inside.kids)) for (const n of inside.notes) { const q = Math.hypot(n.x - w.x, n.y - w.y); if (q < d) { d = q; best = n; } }
    if (best) this.pick(best);
    else if (inside && !big) { this.pick(null); this.fly(this.fitDisc(inside)); }
    else if (this.sel) this.pick(null);
    else if (!inside) this.fly(this.fitAll());
  }

  find() {
    const q = this.search.value.trim().toLowerCase(); this.results.empty();
    if (!q) { this.hits = null; this.results.addClass("jlb-off"); this.draw(); return; }
    const words = q.split(/\s+/), found = this.notes.filter(n => { const s = n.path.toLowerCase(); return words.every(w => s.includes(w)); });
    this.hits = new Set(found);
    const rank = n => (n.name.toLowerCase().startsWith(q) ? 0 : n.name.toLowerCase().includes(q) ? 1 : 2);
    found.sort((a, b) => rank(a) - rank(b) || b.deg - a.deg);
    this.results.removeClass("jlb-off");
    if (!found.length) this.results.createDiv({ cls: "jlb-none", text: "No note has that in its name. Try one word of it." });
    for (const n of found.slice(0, 7)) {
      const b = this.results.createEl("button", { cls: "jlb-hit jlb-" + n.group }); b.createSpan({ text: n.name }); b.createSpan({ cls: "jlb-where", text: n.area });
      b.addEventListener("click", () => { this.search.blur(); this.search.value = ""; this.find(); this.show(n); });
    }
    if (found.length > 7) this.results.createDiv({ cls: "jlb-none", text: (found.length - 7).toLocaleString() + " more are lit on the map." });
    this.draw();
  }
  show(n) {
    const disc = this.discs.filter(d => d.notes.includes(n)).pop(), c = this.fitDisc(disc);
    this.pick(n); this.fly({ x: n.x, y: n.y, k: Math.max(c.k, 7 / n.r) });
  }
  pick(n) {
    this.sel = n; this.card.empty(); this.card.toggleClass("jlb-off", !n); this.draw(); if (!n) return;
    this.card.className = "jlb-card jlb-" + n.group;
    this.card.createDiv({ cls: "jlb-title", text: n.name });
    const file = this.app.vault.getAbstractFileByPath(n.path);
    const about = file instanceof TFile && this.app.metadataCache.getFileCache(file)?.frontmatter?.description;
    if (about) this.card.createDiv({ cls: "jlb-about", text: String(about) });
    this.card.createDiv({ cls: "jlb-meta", text: n.area + ", linked to " + n.deg + (n.deg === 1 ? " note" : " notes") });
    const row = this.card.createDiv({ cls: "jlb-row" });
    const open = row.createEl("button", { cls: "jlb-btn jlb-go", text: "Open note" }), shut = row.createEl("button", { cls: "jlb-btn", text: "Close" });
    open.addEventListener("click", () => { if (file instanceof TFile) void this.app.workspace.getLeaf(false).openFile(file); });
    shut.addEventListener("click", () => this.pick(null));
  }

  draw() {
    const c = this.ctx, w = this.wrap?.clientWidth, h = this.wrap?.clientHeight; if (!c || !w || !this.areas) return;
    const k = this.cam.k; c.setTransform(this.dpr, 0, 0, this.dpr, 0, 0); c.clearRect(0, 0, w, h);
    const seen = d => { const p = this.toScreen(d), r = d.r * k; return p.x + r > 0 && p.x - r < w && p.y + r > 0 && p.y - r < h; };
    const quiet = this.hits || this.sel;
    if (!quiet) for (const r of this.roads) {              // how much two areas refer to each other
      const a = this.toScreen(r.a), b = this.toScreen(r.b), mx = (a.x + b.x) / 2, my = (a.y + b.y) / 2;
      c.beginPath(); c.moveTo(a.x, a.y); c.quadraticCurveTo(mx + (b.y - a.y) * .16, my - (b.x - a.x) * .16, b.x, b.y);
      c.strokeStyle = this.ink; c.globalAlpha = .1; c.lineWidth = Math.min(7, .6 + Math.sqrt(r.n) * .28); c.stroke();
    }
    for (const d of this.discs) {
      if (!seen(d)) continue; const p = this.toScreen(d), kid = !this.areas.includes(d);
      c.beginPath(); c.arc(p.x, p.y, d.r * k, 0, 7);
      if (!kid) { c.globalAlpha = 1; c.fillStyle = this.bg; c.fill(); }
      c.fillStyle = this.col[d.group]; c.globalAlpha = kid ? .1 : .09; c.fill();
      c.globalAlpha = kid ? .25 : .55; c.strokeStyle = this.col[d.group]; c.lineWidth = 1; c.stroke();
    }
    for (const d of this.discs) {
      if (d.kids || !seen(d)) continue; const small = d.notes[0].r * k < 1.1;
      for (const lit of [false, true]) {
        c.beginPath(); let any = false;
        for (const n of d.notes) {
          const on = this.hits ? this.hits.has(n) : this.sel ? n === this.sel || this.sel.to.has(n) : true; if (on !== lit) continue;
          const p = this.toScreen(n), r = Math.max(.7, Math.min(MAXDOT, n.r * k)); if (p.x < -r || p.x > w + r || p.y < -r || p.y > h + r) continue;
          any = true; if (small) c.rect(p.x - r, p.y - r, r * 2, r * 2); else { c.moveTo(p.x + r, p.y); c.arc(p.x, p.y, r, 0, 7); }
        }
        if (any) { c.fillStyle = this.col[d.group]; c.globalAlpha = lit ? .92 : .16; c.fill(); }
      }
    }
    if (this.sel) {
      const a = this.toScreen(this.sel); c.strokeStyle = this.ink; c.lineWidth = 1; c.globalAlpha = this.sel.to.size > 150 ? .12 : .4; c.beginPath();
      for (const t of this.sel.to) { const b = this.toScreen(t); c.moveTo(a.x, a.y); c.quadraticCurveTo((a.x + b.x) / 2 + (b.y - a.y) * .12, (a.y + b.y) / 2 - (b.x - a.x) * .12, b.x, b.y); }
      c.stroke(); c.globalAlpha = 1; c.lineWidth = 2; c.beginPath(); c.arc(a.x, a.y, Math.max(5, Math.min(MAXDOT, this.sel.r * k) + 4), 0, 7); c.stroke();
    }
    this.words(c, w, h, k, seen);
  }

  words(c, w, h, k, seen) {
    const taken = [], put = (text, x, y, size, weight, colour, force, slide) => {
      c.font = weight + " " + size + "px " + this.font; const tw = c.measureText(text).width; if (slide) x = Math.max(tw / 2 + 5, Math.min(w - tw / 2 - 5, x)); const b = [x - tw / 2 - 3, y - size * .62, x + tw / 2 + 3, y + size * .62];
      if (!force && (b[0] < 2 || b[2] > w - 2 || taken.some(t => b[0] < t[2] && b[2] > t[0] && b[1] < t[3] && b[3] > t[1]))) return false;
      taken.push(b); c.textAlign = "center"; c.textBaseline = "middle"; c.lineJoin = "round";
      c.globalAlpha = .9; c.strokeStyle = this.bg; c.lineWidth = 4; c.strokeText(text, x, y); c.globalAlpha = 1; c.fillStyle = colour; c.fillText(text, x, y); return true;
    };
    if (this.sel) { const p = this.toScreen(this.sel); put(this.sel.name, p.x, p.y - Math.min(MAXDOT, this.sel.r * k) - 15, 13, 600, this.ink, true); }
    const min = Math.min(w, h);
    for (const a of [...this.areas].sort((x, y) => y.r - x.r)) {           // the name of an area sits on its rim
      if (!seen(a)) continue; const p = this.toScreen(a), r = a.r * k;
      const size = Math.max(11, Math.min(17, r * .3)); if (r * 2 > min * 1.5) continue;
      const y = p.y + r, slide = p.x > 0 && p.x < w; if (put(a.label, p.x, y, size, 650, this.ink, false, slide)) { if (r > 46) put(a.notes.length.toLocaleString(), p.x, y + size * 1.15, size * .8, 450, this.mute); }
      else put(a.label, p.x, p.y - r, size, 650, this.ink, false, slide);
    }
    for (const a of this.areas) for (const d of a.kids || []) {
      const r = d.r * k; if (r < 17 || !seen(d) || r * 2 > min * 1.5) continue; const p = this.toScreen(d); if (p.x > 0 && p.x < w) put(d.label, p.x, p.y + r - 2, Math.max(10, Math.min(15, r * .22)), 600, this.ink);
    }
    let left = 90;                                        // note names appear as you get close, most linked first
    for (const d of this.discs) {
      if (d.kids || !seen(d) || d.notes[0].r * k < 5.5) continue;
      for (const n of [...d.notes].sort((a, b) => b.deg - a.deg)) {
        if (!left) return; const p = this.toScreen(n); if (p.x < 0 || p.x > w || p.y < 0 || p.y > h || n === this.sel) continue;
        const name = n.name.replace(/^Strategy .*-(?=[0-9a-f]{8,})/, ""); if (put(name.length > 30 ? name.slice(0, 28).trim() + "…" : name, p.x, p.y + Math.min(MAXDOT, n.r * k) + 9, 11, 450, this.ink)) left--;
      }
    }
  }
}

class LookSettings extends PluginSettingTab {
  constructor(app, plugin) { super(app, plugin); this.plugin = plugin; }
  display() {
    const el = this.containerEl; el.empty();
    new Setting(el).setName("Open Home when Obsidian starts").setDesc("Shows your front page instead of the last note you had open.")
      .addToggle(t => t.setValue(this.plugin.data.home).onChange(async v => { this.plugin.data.home = v; await this.plugin.saveData(this.plugin.data); }));
    new Setting(el).setName("Reset the look").setDesc("Puts back the graph colours and filters, and hides the property box on top of notes.")
      .addButton(b => b.setButtonText("Reset the look").onClick(async () => { await this.plugin.applyLook(); new Notice("Look reset"); }));
  }
}

module.exports = class JessLivingBrainPlugin extends Plugin {
  async onload() {
    this.data = Object.assign({ look: 0, home: true }, await this.loadData());
    this.registerView(VIEW, leaf => new BrainMap(leaf, this));
    this.addRibbonIcon("home", "Home", () => void this.openHome());
    this.addRibbonIcon("orbit", "Brain map", () => void this.activate());
    this.addCommand({ id: "open-jess-living-brain", name: "Open the brain map", callback: () => void this.activate() });
    this.addCommand({ id: "open-home", name: "Open Home", callback: () => void this.openHome() });
    this.addSettingTab(new LookSettings(this.app, this));
    this.paint(); this.registerEvent(this.app.workspace.on("css-change", () => this.paint()));
    const starting = !this.app.workspace.layoutReady;
    this.app.workspace.onLayoutReady(async () => {
      const fresh = this.data.look < LOOK;
      if (fresh) { try { await this.applyLook(); this.data.look = LOOK; await this.saveData(this.data); } catch (e) { console.error("Jess Living Brain: could not set the look", e); } }
      if (fresh || (starting && this.data.home)) await this.openHome(true);
    });
  }
  // One set of colours: the CSS reads these variables.
  paint() {
    const dark = document.body.classList.contains("theme-dark");
    for (const [k, c] of Object.entries(GROUPS)) document.body.style.setProperty("--jess-" + k, dark ? c.dark : c.light);
  }
  async applyLook() {
    const v = this.app.vault;
    if (v.setConfig) { v.setConfig("propertiesInDocument", "hidden"); v.setConfig("showInlineTitle", false); }   // names and properties sat above every note twice
    const rgb = h => parseInt(h.slice(1), 16);
    const look = {
      search: '-path:"Live/Strategies/Strategy " -path:Library -path:"Live/Clippings" -path:Templates -path:"Log/Changes" -file:"Where things are" -file:"Big notes by section" -file:Brief',
      showTags: false, showAttachments: false, hideUnresolved: true, showOrphans: false,
      colorGroups: AREAS.slice().sort((a, b) => b[0].length - a[0].length).map(a => ({ query: 'path:"' + a[0] + '/"', color: { a: 1, rgb: rgb(GROUPS[a[2]].dark) } })),
      showArrow: false, textFadeMultiplier: -.6, nodeSizeMultiplier: 1.25, lineSizeMultiplier: .45, centerStrength: .42, repelStrength: 13, linkStrength: .8, linkDistance: 90, scale: .09, close: true,
    };
    const graph = this.app.internalPlugins?.getPluginById?.("graph")?.instance;
    const path = v.configDir + "/graph.json"; let old = {};
    try { old = JSON.parse(await v.adapter.read(path)); } catch { /* no graph settings yet */ }
    const all = Object.assign({}, old, graph?.options, look);
    await v.adapter.write(path, JSON.stringify(all, null, 2));
    if (graph?.options) Object.assign(graph.options, all);
  }
  async openHome(quiet) {
    let f = null;                                          // on a first sync the note may still be on its way
    for (let i = 0; i < (quiet ? 10 : 1) && !(f instanceof TFile); i++) { if (i) await sleep(1000); f = this.app.vault.getAbstractFileByPath(HOME); }
    if (!(f instanceof TFile)) { if (!quiet) new Notice("The Home note has not synced yet. Run a sync, then try again."); return; }
    await this.app.workspace.getLeaf(false).openFile(f, { state: { mode: "preview" } });
  }
  async activate() {
    const old = this.app.workspace.getLeavesOfType(VIEW)[0], leaf = old || this.app.workspace.getLeaf(Platform.isMobile ? false : "tab");
    if (!old) await leaf.setViewState({ type: VIEW, active: true });
    this.app.workspace.setActiveLeaf(leaf, { focus: true }); this.app.workspace.revealLeaf(leaf);
  }
  onunload() { for (const k of Object.keys(GROUPS)) document.body.style.removeProperty("--jess-" + k); }
};
