import { ItemView, Notice, Plugin, TFile, WorkspaceLeaf } from "obsidian";

const VIEW_TYPE = "jess-living-brain-view";

type BrainNode = {
  path: string;
  name: string;
  folder: string;
  x: number;
  y: number;
  degree: number;
};

type DragState = { x: number; y: number; lastX: number; lastY: number; moved: boolean };

class LivingBrainView extends ItemView {
  private nodes: BrainNode[] = [];
  private edges: Array<[BrainNode, BrainNode]> = [];
  private scale = 1;
  private offset = { x: 0, y: 0 };
  private drag: DragState | null = null;
  private selected: BrainNode | null = null;
  private canvas!: HTMLCanvasElement;
  private ctx!: CanvasRenderingContext2D;
  private canvasWrap!: HTMLDivElement;
  private detail!: HTMLDivElement;
  private status!: HTMLDivElement;
  private search!: HTMLInputElement;
  private resizeObserver: ResizeObserver | null = null;

  constructor(leaf: WorkspaceLeaf) { super(leaf); }
  getViewType(): string { return VIEW_TYPE; }
  getDisplayText(): string { return "Jess Living Brain"; }
  getIcon(): string { return "brain-circuit"; }

  async onOpen(): Promise<void> {
    const root = this.containerEl.children[1] as HTMLElement;
    root.empty();
    root.addClass("jlb-root");

    const top = root.createDiv({ cls: "jlb-topbar" });
    top.createDiv({ cls: "jlb-brand", text: "JESS / LIVING BRAIN" });
    const controls = top.createDiv({ cls: "jlb-controls" });
    this.search = controls.createEl("input", {
      cls: "jlb-search",
      attr: { type: "search", placeholder: "Find a note…", "aria-label": "Find a note" }
    });
    this.search.addEventListener("input", () => this.draw());
    const refresh = controls.createEl("button", { text: "Refresh", cls: "jlb-button" });
    refresh.addEventListener("click", () => void this.loadGraph());

    this.status = root.createDiv({ cls: "jlb-status", text: "Reading vault…" });
    this.canvasWrap = root.createDiv({ cls: "jlb-canvas-wrap" });
    this.canvas = this.canvasWrap.createEl("canvas", { cls: "jlb-canvas" });
    const context = this.canvas.getContext("2d");
    if (!context) {
      this.status.setText("This device could not create a canvas rendering context.");
      return;
    }
    this.ctx = context;
    this.detail = root.createDiv({ cls: "jlb-detail", text: "Tap a node to inspect a note." });

    this.canvas.addEventListener("pointerdown", event => this.pointerDown(event));
    this.canvas.addEventListener("pointermove", event => this.pointerMove(event));
    this.canvas.addEventListener("pointerup", event => this.pointerUp(event));
    this.canvas.addEventListener("pointercancel", () => { this.drag = null; });
    this.canvas.addEventListener("wheel", event => {
      event.preventDefault();
      this.scale = Math.max(0.45, Math.min(3, this.scale * (event.deltaY > 0 ? 0.92 : 1.08)));
      this.draw();
    }, { passive: false });

    this.resizeObserver = new ResizeObserver(() => this.resize());
    this.resizeObserver.observe(this.canvasWrap);
    await this.refresh();
  }

  private hash(value: string): number {
    let hash = 2166136261;
    for (let i = 0; i < value.length; i++) hash = Math.imul(hash ^ value.charCodeAt(i), 16777619);
    return hash >>> 0;
  }

  async refresh(): Promise<void> {
    const files = this.app.vault.getMarkdownFiles();
    const nodes: BrainNode[] = files.map(file => {
      const cache = this.app.metadataCache.getFileCache(file);
      return {
        path: file.path,
        name: file.basename,
        folder: file.parent?.path || "Root",
        x: 0,
        y: 0,
        degree: 0
      };
    });

    const byPath = new Map(nodes.map(node => [node.path, node]));
    const edges: Array<[BrainNode, BrainNode]> = [];
    for (const file of files) {
      const source = byPath.get(file.path);
      if (!source) continue;
      const cache = this.app.metadataCache.getFileCache(file);
      for (const link of cache?.links ?? []) {
        const targetFile = this.app.metadataCache.getFirstLinkpathDest(link.link, file.path);
        const target = targetFile ? byPath.get(targetFile.path) : undefined;
        if (target && target !== source) edges.push([source, target]);
      }
    }
    for (const [a, b] of edges) { a.degree++; b.degree++; }

    const groups = [...new Set(nodes.map(node => node.folder))].sort();
    const groupIndex = new Map(groups.map((group, index) => [group, index]));
    for (const node of nodes) {
      const index = groupIndex.get(node.folder) ?? 0;
      const angle = index / Math.max(1, groups.length) * Math.PI * 2 - Math.PI / 2;
      const seed = this.hash(node.path);
      const spin = (seed % 10000) / 10000 * Math.PI * 2;
      const ring = 130 + ((seed >>> 4) % 155);
      const spread = ((seed >>> 8) % 120) - 60;
      node.x = Math.cos(angle) * (ring + spread) + Math.cos(spin) * 36;
      node.y = Math.sin(angle) * (ring + spread) * 0.72 + Math.sin(spin) * 28;
    }

    this.nodes = nodes;
    this.edges = edges;
    this.status.setText(
      `${nodes.length.toLocaleString()} notes · ${edges.length.toLocaleString()} internal links · ${groups.length} clusters`
    );
    this.resize();
  }

  private resize(): void {
    if (!this.canvasWrap || !this.canvas) return;
    const rect = this.canvasWrap.getBoundingClientRect();
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    this.canvas.width = Math.max(1, Math.floor(rect.width * dpr));
    this.canvas.height = Math.max(1, Math.floor(rect.height * dpr));
    this.canvas.style.width = `${rect.width}px`;
    this.canvas.style.height = `${rect.height}px`;
    this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    this.draw();
  }

  private draw(): void {
    if (!this.ctx || !this.canvas) return;
    const width = this.canvas.clientWidth;
    const height = this.canvas.clientHeight;
    const ctx = this.ctx;
    ctx.clearRect(0, 0, width, height);
    const query = (this.search?.value || "").toLowerCase();
    const visible = (node: BrainNode) =>
      !query || node.name.toLowerCase().includes(query) || node.path.toLowerCase().includes(query);

    ctx.save();
    ctx.translate(width / 2 + this.offset.x, height / 2 + this.offset.y);
    ctx.scale(this.scale, this.scale);

    const halo = ctx.createRadialGradient(0, 0, 20, 0, 0, 370);
    halo.addColorStop(0, "rgba(91,75,190,.18)");
    halo.addColorStop(0.65, "rgba(24,113,150,.09)");
    halo.addColorStop(1, "rgba(0,0,0,0)");
    ctx.fillStyle = halo;
    ctx.beginPath();
    ctx.ellipse(0, 0, 360, 250, 0, 0, Math.PI * 2);
    ctx.fill();

    // Lobes and folds provide an early brain silhouette; later releases replace
    // this with a real 3D surface while retaining the same vault graph model.
    ctx.strokeStyle = "rgba(110,174,225,.15)";
    ctx.lineWidth = 1;
    for (let i = 0; i < 5; i++) {
      ctx.beginPath();
      ctx.ellipse(0, 0, 110 + i * 48, 75 + i * 32, 0, 0, Math.PI * 2);
      ctx.stroke();
    }

    for (const [a, b] of this.edges) {
      if (query && (!visible(a) || !visible(b))) continue;
      ctx.beginPath();
      ctx.moveTo(a.x, a.y);
      ctx.lineTo(b.x, b.y);
      ctx.strokeStyle = query ? "rgba(101,177,215,.42)" : "rgba(101,177,215,.12)";
      ctx.lineWidth = 0.65;
      ctx.stroke();
    }

    for (const node of this.nodes) {
      if (!visible(node)) continue;
      const hue = this.hash(node.folder) % 90 + 175;
      const radius = Math.min(5.8, 2.2 + Math.sqrt(node.degree) * 0.55);
      ctx.beginPath();
      ctx.arc(node.x, node.y, radius + 5, 0, Math.PI * 2);
      ctx.fillStyle = `hsla(${hue},85%,62%,.10)`;
      ctx.fill();
      ctx.beginPath();
      ctx.arc(node.x, node.y, radius, 0, Math.PI * 2);
      ctx.fillStyle = `hsla(${hue},78%,${node.degree ? 66 : 48}%,.94)`;
      ctx.fill();
      if (node === this.selected) {
        ctx.beginPath();
        ctx.arc(node.x, node.y, radius + 9, 0, Math.PI * 2);
        ctx.strokeStyle = "#fff";
        ctx.lineWidth = 1.5;
        ctx.stroke();
      }
    }
    ctx.restore();
  }

  private point(event: PointerEvent): { x: number; y: number } {
    const rect = this.canvas.getBoundingClientRect();
    return {
      x: (event.clientX - rect.left - this.canvas.clientWidth / 2 - this.offset.x) / this.scale,
      y: (event.clientY - rect.top - this.canvas.clientHeight / 2 - this.offset.y) / this.scale
    };
  }

  private pointerDown(event: PointerEvent): void {
    this.canvas.setPointerCapture(event.pointerId);
    this.drag = { x: event.clientX, y: event.clientY, lastX: event.clientX, lastY: event.clientY, moved: false };
  }

  private pointerMove(event: PointerEvent): void {
    if (!this.drag) return;
    const dx = event.clientX - this.drag.lastX;
    const dy = event.clientY - this.drag.lastY;
    if (Math.abs(event.clientX - this.drag.x) + Math.abs(event.clientY - this.drag.y) > 5) this.drag.moved = true;
    if (this.drag.moved) { this.offset.x += dx; this.offset.y += dy; this.draw(); }
    this.drag.lastX = event.clientX;
    this.drag.lastY = event.clientY;
  }

  private pointerUp(event: PointerEvent): void {
    if (!this.drag) return;
    const moved = this.drag.moved;
    this.drag = null;
    if (moved) return;
    const point = this.point(event);
    let best: BrainNode | null = null;
    let distance = Infinity;
    for (const node of this.nodes) {
      const candidate = Math.hypot(node.x - point.x, node.y - point.y);
      if (candidate < distance) { distance = candidate; best = node; }
    }
    if (best && distance < 22) {
      this.selected = best;
      this.showDetail(best);
      this.draw();
    } else {
      this.selected = null;
      this.detail.setText("Tap a node to inspect a note.");
      this.draw();
    }
  }

  private showDetail(node: BrainNode): void {
    this.detail.empty();
    this.detail.createDiv({ cls: "jlb-detail-title", text: node.name });
    this.detail.createDiv({ cls: "jlb-detail-path", text: node.path });
    this.detail.createDiv({ cls: "jlb-detail-meta", text: `${node.folder} · ${node.degree} linked notes` });
    const actions = this.detail.createDiv({ cls: "jlb-detail-actions" });
    const open = actions.createEl("button", { text: "Open note", cls: "jlb-button" });
    open.addEventListener("click", () => {
      const file = this.app.vault.getAbstractFileByPath(node.path);
      if (file instanceof TFile) void this.app.workspace.getLeaf(false).openFile(file);
    });
    const copy = actions.createEl("button", { text: "Copy path", cls: "jlb-button jlb-button-muted" });
    copy.addEventListener("click", async () => {
      await navigator.clipboard.writeText(node.path);
      new Notice("Note path copied");
    });
  }

  async onClose(): Promise<void> { this.resizeObserver?.disconnect(); }
}

export default class JessLivingBrainPlugin extends Plugin {
  async onload(): Promise<void> {
    this.registerView(VIEW_TYPE, leaf => new LivingBrainView(leaf));
    this.addRibbonIcon("brain-circuit", "Open Jess Living Brain", () => void this.activateView());
    this.addCommand({
      id: "open-living-brain",
      name: "Open Jess Living Brain",
      callback: () => void this.activateView()
    });
    this.addCommand({
      id: "refresh-living-brain",
      name: "Refresh Living Brain index",
      callback: async () => {
        for (const leaf of this.app.workspace.getLeavesOfType(VIEW_TYPE)) {
          await (leaf.view as LivingBrainView).refresh();
        }
        new Notice("Living Brain refreshed");
      }
    });
  }

  async activateView(): Promise<void> {
    let leaf = this.app.workspace.getLeavesOfType(VIEW_TYPE)[0];
    if (!leaf) {
      leaf = this.app.workspace.getRightLeaf(false) ?? this.app.workspace.getLeaf(true);
      await leaf.setViewState({ type: VIEW_TYPE, active: true });
    }
    this.app.workspace.revealLeaf(leaf);
  }

  onunload(): void { this.app.workspace.detachLeavesOfType(VIEW_TYPE); }
}
