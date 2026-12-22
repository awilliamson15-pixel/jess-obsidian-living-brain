const { Plugin, ItemView, Notice } = require("obsidian");
const VIEW_TYPE = "jess-living-brain-view";
class LivingBrainView extends ItemView {
  constructor(leaf, plugin) { super(leaf); this.plugin=plugin; this.nodes=[]; this.edges=[]; this.scale=1; this.offset={x:0,y:0}; this.drag=null; this.selected=null; }
  getViewType(){return VIEW_TYPE;} getDisplayText(){return "Jess Living Brain";} getIcon(){return "brain-circuit";}
  async onOpen(){
    const root=this.containerEl.children[1]; root.empty(); root.addClass("jlb-root");
    const top=root.createDiv({cls:"jlb-topbar"}); top.createDiv({cls:"jlb-brand",text:"JESS / LIVING BRAIN"});
    const controls=top.createDiv({cls:"jlb-controls"});
    this.search=controls.createEl("input",{attr:{type:"search",placeholder:"Find a note…"},cls:"jlb-search"});
    this.search.addEventListener("input",()=>this.draw());
    const refresh=controls.createEl("button",{text:"Refresh",cls:"jlb-button"}); refresh.addEventListener("click",()=>this.loadGraph());
    this.status=root.createDiv({cls:"jlb-status",text:"Reading vault…"});
    this.canvasWrap=root.createDiv({cls:"jlb-canvas-wrap"}); this.canvas=this.canvasWrap.createEl("canvas",{cls:"jlb-canvas"}); this.ctx=this.canvas.getContext("2d");
    this.detail=root.createDiv({cls:"jlb-detail",text:"Tap a node to inspect a note."});
    this.canvas.addEventListener("pointerdown",e=>this.pointerDown(e)); this.canvas.addEventListener("pointermove",e=>this.pointerMove(e)); this.canvas.addEventListener("pointerup",e=>this.pointerUp(e)); this.canvas.addEventListener("pointercancel",()=>this.drag=null);
    this.canvas.addEventListener("wheel",e=>{e.preventDefault();this.scale=Math.max(.45,Math.min(3,this.scale*(e.deltaY>0?.92:1.08)));this.draw();},{passive:false});
    this.resizeObserver=new ResizeObserver(()=>this.resize()); this.resizeObserver.observe(this.canvasWrap); await this.loadGraph();
  }
  hash(s){let h=2166136261;for(let i=0;i<s.length;i++)h=Math.imul(h^s.charCodeAt(i),16777619);return h>>>0;}
  async loadGraph(){
    const files=this.app.vault.getMarkdownFiles();
    const nodes=files.map(file=>{const c=this.app.metadataCache.getFileCache(file);const folder=file.parent?.path||"Root";const links=(c?.links||[]).map(l=>this.app.metadataCache.getFirstLinkpathDest(l.link,file.path)).filter(Boolean);return {path:file.path,name:file.basename,folder,links,degree:0,x:0,y:0};});
    const byPath=new Map(nodes.map(n=>[n.path,n]));const edges=[];
    for(const n of nodes)for(const target of n.links){const dest=byPath.get(target.path);if(dest&&dest!==n)edges.push([n,dest]);}
    for(const pair of edges){pair[0].degree++;pair[1].degree++;}
    const groups=[...new Set(nodes.map(n=>n.folder))].sort();const groupIndex=new Map(groups.map((g,i)=>[g,i]));
    for(const n of nodes){const gi=groupIndex.get(n.folder);const angle=gi/Math.max(1,groups.length)*Math.PI*2-Math.PI/2;const seed=this.hash(n.path);const spin=(seed%10000)/10000*Math.PI*2;const ring=130+((seed>>>4)%155);const spread=((seed>>>8)%120)-60;n.x=Math.cos(angle)*(ring+spread)+Math.cos(spin)*36;n.y=Math.sin(angle)*(ring+spread)*.72+Math.sin(spin)*28;}
    this.nodes=nodes;this.edges=edges;this.status.setText(nodes.length.toLocaleString()+" notes · "+edges.length.toLocaleString()+" internal links · "+groups.length+" clusters");this.resize();
  }
  resize(){if(!this.canvasWrap||!this.canvas)return;const r=this.canvasWrap.getBoundingClientRect();const d=Math.min(window.devicePixelRatio||1,2);this.canvas.width=Math.max(1,r.width*d);this.canvas.height=Math.max(1,r.height*d);this.canvas.style.width=r.width+"px";this.canvas.style.height=r.height+"px";this.ctx.setTransform(d,0,0,d,0,0);this.draw();}
  draw(){
    if(!this.ctx)return;const w=this.canvas.clientWidth,h=this.canvas.clientHeight,ctx=this.ctx;ctx.clearRect(0,0,w,h);
    const q=(this.search?.value||"").toLowerCase();const visible=n=>!q||n.name.toLowerCase().includes(q)||n.path.toLowerCase().includes(q);
    ctx.save();ctx.translate(w/2+this.offset.x,h/2+this.offset.y);ctx.scale(this.scale,this.scale);
    const halo=ctx.createRadialGradient(0,0,20,0,0,370);halo.addColorStop(0,"rgba(91,75,190,.16)");halo.addColorStop(.65,"rgba(24,113,150,.08)");halo.addColorStop(1,"rgba(0,0,0,0)");ctx.fillStyle=halo;ctx.beginPath();ctx.ellipse(0,0,360,250,0,0,Math.PI*2);ctx.fill();
    ctx.strokeStyle="rgba(110,174,225,.13)";ctx.lineWidth=1;for(let i=0;i<5;i++){ctx.beginPath();ctx.ellipse(0,0,110+i*48,75+i*32,0,0,Math.PI*2);ctx.stroke();}
    for(const pair of this.edges){const a=pair[0],b=pair[1];if(q&&(!visible(a)||!visible(b)))continue;ctx.beginPath();ctx.moveTo(a.x,a.y);ctx.lineTo(b.x,b.y);ctx.strokeStyle="rgba(101,177,215,"+(q ? .42 : .12)+")";ctx.lineWidth=.65;ctx.stroke();}
    for(const n of this.nodes){if(!visible(n))continue;const hue=this.hash(n.folder)%90+175;const r=Math.min(5.8,2.2+Math.sqrt(n.degree)*.55);ctx.beginPath();ctx.arc(n.x,n.y,r+5,0,Math.PI*2);ctx.fillStyle="hsla("+hue+",85%,62%,.10)";ctx.fill();ctx.beginPath();ctx.arc(n.x,n.y,r,0,Math.PI*2);ctx.fillStyle="hsla("+hue+",78%,"+(n.degree?66:48)+"%,.94)";ctx.fill();if(n===this.selected){ctx.beginPath();ctx.arc(n.x,n.y,r+9,0,Math.PI*2);ctx.strokeStyle="#fff";ctx.lineWidth=1.5;ctx.stroke();}}
    ctx.restore();
  }
  point(e){const r=this.canvas.getBoundingClientRect();return{x:(e.clientX-r.left-this.canvas.clientWidth/2-this.offset.x)/this.scale,y:(e.clientY-r.top-this.canvas.clientHeight/2-this.offset.y)/this.scale};}
  pointerDown(e){this.canvas.setPointerCapture(e.pointerId);this.drag={x:e.clientX,y:e.clientY,lx:e.clientX,ly:e.clientY,moved:false};}
  pointerMove(e){if(!this.drag)return;const dx=e.clientX-this.drag.lx,dy=e.clientY-this.drag.ly;if(Math.abs(e.clientX-this.drag.x)+Math.abs(e.clientY-this.drag.y)>5)this.drag.moved=true;if(this.drag.moved){this.offset.x+=dx;this.offset.y+=dy;this.draw();}this.drag.lx=e.clientX;this.drag.ly=e.clientY;}
  pointerUp(e){if(!this.drag)return;const moved=this.drag.moved;this.drag=null;if(moved)return;const p=this.point(e);let best=null,dist=Infinity;for(const n of this.nodes){const d=Math.hypot(n.x-p.x,n.y-p.y);if(d<dist){dist=d;best=n;}}if(best&&dist<22){this.selected=best;this.showDetail(best);this.draw();}else{this.selected=null;this.detail.setText("Tap a node to inspect a note.");this.draw();}}
  showDetail(n){this.detail.empty();this.detail.createDiv({cls:"jlb-detail-title",text:n.name});this.detail.createDiv({cls:"jlb-detail-path",text:n.path});this.detail.createDiv({cls:"jlb-detail-meta",text:n.folder+" · "+n.degree+" linked notes"});const actions=this.detail.createDiv({cls:"jlb-detail-actions"});const open=actions.createEl("button",{text:"Open note",cls:"jlb-button"});open.addEventListener("click",()=>{const f=this.app.vault.getAbstractFileByPath(n.path);if(f)this.app.workspace.getLeaf(false).openFile(f);});const copy=actions.createEl("button",{text:"Copy path",cls:"jlb-button jlb-button-muted"});copy.addEventListener("click",async()=>{await navigator.clipboard.writeText(n.path);new Notice("Note path copied");});}
  async onClose(){this.resizeObserver?.disconnect();}
}
module.exports=class JessLivingBrainPlugin extends Plugin{
  async onload(){this.registerView(VIEW_TYPE,leaf=>new LivingBrainView(leaf,this));this.addRibbonIcon("brain-circuit","Open Jess Living Brain",()=>this.activateView());this.addCommand({id:"open-living-brain",name:"Open Jess Living Brain",callback:()=>this.activateView()});this.addCommand({id:"refresh-living-brain",name:"Refresh Living Brain index",callback:async()=>{for(const leaf of this.app.workspace.getLeavesOfType(VIEW_TYPE))await leaf.view.loadGraph();new Notice("Living Brain refreshed");}});}
  async activateView(){let leaf=this.app.workspace.getLeavesOfType(VIEW_TYPE)[0];if(!leaf){leaf=this.app.workspace.getRightLeaf(false);await leaf.setViewState({type:VIEW_TYPE,active:true});}this.app.workspace.revealLeaf(leaf);}
  onunload(){this.app.workspace.detachLeavesOfType(VIEW_TYPE);}
};