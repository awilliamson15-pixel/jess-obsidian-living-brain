const { Plugin, ItemView, Notice } = require("obsidian");
const VIEW_TYPE = "jess-living-brain-view";
class LivingBrainView extends ItemView {
  constructor(leaf, plugin) { super(leaf); this.plugin=plugin; this.nodes=[]; this.edges=[]; this.scale=1; this.offset={x:0,y:0}; this.drag=null; this.selected=null; this.rotation=0; this.raf=0; this.lastFrame=0; }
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
    this.resizeObserver=new ResizeObserver(()=>this.resize()); this.resizeObserver.observe(this.canvasWrap); await this.loadGraph(); this.animate(performance.now());
  }
  hash(s){let h=2166136261;for(let i=0;i<s.length;i++)h=Math.imul(h^s.charCodeAt(i),16777619);return h>>>0;}
  async loadGraph(){
    const files=this.app.vault.getMarkdownFiles();
    const nodes=files.map(file=>{const c=this.app.metadataCache.getFileCache(file);const folder=file.parent?.path||"Root";const links=(c?.links||[]).map(l=>this.app.metadataCache.getFirstLinkpathDest(l.link,file.path)).filter(Boolean);return {path:file.path,name:file.basename,folder,links,degree:0,x:0,y:0};});
    const byPath=new Map(nodes.map(n=>[n.path,n]));const edges=[];
    for(const n of nodes)for(const target of n.links){const dest=byPath.get(target.path);if(dest&&dest!==n)edges.push([n,dest]);}
    for(const pair of edges){pair[0].degree++;pair[1].degree++;}
    const groups=[...new Set(nodes.map(n=>n.folder))].sort();const groupIndex=new Map(groups.map((g,i)=>[g,i]));
    for(const n of nodes){const gi=groupIndex.get(n.folder);const angle=gi/Math.max(1,groups.length)*Math.PI*2-Math.PI/2;const seed=this.hash(n.path);const spin=(seed%10000)/10000*Math.PI*2;const ring=130+((seed>>>4)%155);const spread=((seed>>>8)%120)-60;n.x=(Math.cos(angle)*(ring+spread)+Math.cos(spin)*36)/340;n.y=(Math.sin(angle)*(ring+spread)*.72+Math.sin(spin)*28)/280;}
    this.nodes=nodes;this.edges=edges;this.status.setText(nodes.length.toLocaleString()+" notes · "+edges.length.toLocaleString()+" internal links · "+groups.length+" clusters");this.resize();
  }
  resize(){if(!this.canvasWrap||!this.canvas)return;const r=this.canvasWrap.getBoundingClientRect();const d=Math.min(window.devicePixelRatio||1,2);this.canvas.width=Math.max(1,r.width*d);this.canvas.height=Math.max(1,r.height*d);this.canvas.style.width=r.width+"px";this.canvas.style.height=r.height+"px";this.ctx.setTransform(d,0,0,d,0,0);this.draw();}
  animate(now){if(!this.canvas?.isConnected)return;if(now-this.lastFrame>45&&!this.drag){this.lastFrame=now;this.rotation+=.0028;this.draw();}this.raf=requestAnimationFrame(t=>this.animate(t));}
  draw(){
    if(!this.ctx)return;const w=this.canvas.clientWidth,h=this.canvas.clientHeight,ctx=this.ctx;
    ctx.clearRect(0,0,w,h);
    const q=(this.search?.value||"").toLowerCase(),visible=n=>!q||n.name.toLowerCase().includes(q)||n.path.toLowerCase().includes(q);
    const cx=w/2+this.offset.x,cy=h/2+this.offset.y,rx=Math.min(w*.37,h*.56,310)*this.scale,ry=rx*.76,rot=this.rotation;
    ctx.save();
    const aura=ctx.createRadialGradient(cx,cy,10,cx,cy,rx*1.65);aura.addColorStop(0,"rgba(49,116,180,.2)");aura.addColorStop(.58,"rgba(75,58,160,.1)");aura.addColorStop(1,"rgba(0,0,0,0)");ctx.fillStyle=aura;ctx.fillRect(0,0,w,h);
    // Two hemispheres, cortical folds and a central fissure create a brain-like silhouette.
    ctx.save();ctx.translate(cx,cy);
    const brain=ctx.createRadialGradient(-rx*.28,-ry*.38,8,0,0,rx*1.12);brain.addColorStop(0,"rgba(105,190,225,.38)");brain.addColorStop(.48,"rgba(57,103,174,.28)");brain.addColorStop(1,"rgba(30,35,92,.14)");
    ctx.fillStyle=brain;ctx.strokeStyle="rgba(130,205,245,.55)";ctx.lineWidth=1.5;ctx.beginPath();
    ctx.moveTo(0,-ry*.91);ctx.bezierCurveTo(-rx*.1,-ry*1.12,-rx*.92,-ry*1.03,-rx*.98,-ry*.34);
    ctx.bezierCurveTo(-rx*1.08,ry*.32,-rx*.63,ry*.91,-rx*.13,ry*.83);ctx.bezierCurveTo(-rx*.04,ry*.8,-rx*.04,ry*.95,0,ry*.94);
    ctx.bezierCurveTo(rx*.04,ry*.95,rx*.04,ry*.8,rx*.13,ry*.83);ctx.bezierCurveTo(rx*.63,ry*.91,rx*1.08,ry*.32,rx*.98,-ry*.34);
    ctx.bezierCurveTo(rx*.92,-ry*1.03,rx*.1,-ry*1.12,0,-ry*.91);ctx.closePath();ctx.fill();ctx.stroke();
    for(const side of [-1,1])for(let i=0;i<8;i++){const yy=-ry*.68+i*ry*.18;ctx.beginPath();ctx.moveTo(side*rx*.1,yy);ctx.bezierCurveTo(side*rx*.28,yy-ry*.18,side*rx*(.52+(i%3)*.07),yy-ry*.12,side*rx*(.78-(i%2)*.05),yy+ry*.04);ctx.strokeStyle="rgba(143,205,244,.2)";ctx.lineWidth=1.2;ctx.stroke();}
    ctx.beginPath();ctx.moveTo(0,-ry*.82);ctx.bezierCurveTo(-rx*.04,-ry*.3,rx*.04,ry*.32,0,ry*.82);ctx.strokeStyle="rgba(5,13,38,.7)";ctx.lineWidth=3;ctx.stroke();ctx.restore();
    const project=n=>{const x=n.x*Math.cos(rot)-n.y*Math.sin(rot),z=n.x*Math.sin(rot)+n.y*Math.cos(rot),p=.72+(z+1)*.19;return{x:cx+x*rx*.88*p,y:cy+n.y*ry*.86*p,z,p};};
    const projected=new Map();for(const n of this.nodes)projected.set(n,project(n));
    for(let i=0;i<Math.min(this.edges.length,6500);i++){const [a,b]=this.edges[i];if(q&&(!visible(a)||!visible(b)))continue;const p=projected.get(a),t=projected.get(b);if(p.z<-.55&&t.z<-.55)continue;ctx.beginPath();ctx.moveTo(p.x,p.y);ctx.quadraticCurveTo((p.x+t.x)/2,(p.y+t.y)/2-8,t.x,t.y);ctx.strokeStyle=q?"rgba(124,222,255,.55)":"rgba(91,190,235,.09)";ctx.lineWidth=.65;ctx.stroke();}
    for(const n of this.nodes){if(!visible(n))continue;const p=projected.get(n),radius=Math.max(1.3,Math.min(4.8,1.5+Math.sqrt(n.degree)*.34))*p.p,hue=this.hash(n.folder)%65+178;ctx.beginPath();ctx.arc(p.x,p.y,radius*3.2,0,Math.PI*2);ctx.fillStyle="hsla("+hue+",90%,65%,"+(n===this.selected ? .32 : .07)+")";ctx.fill();ctx.beginPath();ctx.arc(p.x,p.y,radius,0,Math.PI*2);ctx.fillStyle="hsla("+hue+",90%,"+(p.z>0?72:48)+"%,.8)";ctx.fill();if(n===this.selected){ctx.beginPath();ctx.arc(p.x,p.y,radius+7,0,Math.PI*2);ctx.strokeStyle="#fff";ctx.lineWidth=1.5;ctx.stroke();}}
    for(let i=0;i<30;i++){const a=this.rotation*1.8+i*2.399;ctx.beginPath();ctx.arc(cx+Math.cos(a)*rx*.9,cy+Math.sin(a*1.37)*ry*.9,1.2,0,Math.PI*2);ctx.fillStyle="rgba(120,220,255,.6)";ctx.fill();}
    ctx.restore();
  }
  point(e){const r=this.canvas.getBoundingClientRect();return{x:(e.clientX-r.left-this.canvas.clientWidth/2-this.offset.x)/this.scale,y:(e.clientY-r.top-this.canvas.clientHeight/2-this.offset.y)/this.scale};}
  pointerDown(e){this.canvas.setPointerCapture(e.pointerId);this.drag={x:e.clientX,y:e.clientY,lx:e.clientX,ly:e.clientY,moved:false};}
  pointerMove(e){if(!this.drag)return;const dx=e.clientX-this.drag.lx,dy=e.clientY-this.drag.ly;if(Math.abs(e.clientX-this.drag.x)+Math.abs(e.clientY-this.drag.y)>5)this.drag.moved=true;if(this.drag.moved){this.rotation+=dx*.008;this.offset.y+=dy*.25;this.draw();}this.drag.lx=e.clientX;this.drag.ly=e.clientY;}
  pointerUp(e){if(!this.drag)return;const moved=this.drag.moved;this.drag=null;if(moved)return;const p=this.point(e);let best=null,dist=Infinity;for(const n of this.nodes){const d=Math.hypot(n.x-p.x,n.y-p.y);if(d<dist){dist=d;best=n;}}if(best&&dist<22){this.selected=best;this.showDetail(best);this.draw();}else{this.selected=null;this.detail.setText("Tap a node to inspect a note.");this.draw();}}
  showDetail(n){this.detail.empty();this.detail.createDiv({cls:"jlb-detail-title",text:n.name});this.detail.createDiv({cls:"jlb-detail-path",text:n.path});this.detail.createDiv({cls:"jlb-detail-meta",text:n.folder+" · "+n.degree+" linked notes"});const actions=this.detail.createDiv({cls:"jlb-detail-actions"});const open=actions.createEl("button",{text:"Open note",cls:"jlb-button"});open.addEventListener("click",()=>{const f=this.app.vault.getAbstractFileByPath(n.path);if(f)this.app.workspace.getLeaf(false).openFile(f);});const copy=actions.createEl("button",{text:"Copy path",cls:"jlb-button jlb-button-muted"});copy.addEventListener("click",async()=>{await navigator.clipboard.writeText(n.path);new Notice("Note path copied");});}
  async onClose(){if(this.raf)cancelAnimationFrame(this.raf);this.resizeObserver?.disconnect();}
}
module.exports=class JessLivingBrainPlugin extends Plugin{
  async onload(){this.registerView(VIEW_TYPE,leaf=>new LivingBrainView(leaf,this));this.addRibbonIcon("brain-circuit","Open Jess Living Brain",()=>this.activateView());this.addCommand({id:"open-living-brain",name:"Open Jess Living Brain",callback:()=>this.activateView()});this.addCommand({id:"refresh-living-brain",name:"Refresh Living Brain index",callback:async()=>{for(const leaf of this.app.workspace.getLeavesOfType(VIEW_TYPE))await leaf.view.loadGraph();new Notice("Living Brain refreshed");}});}
  async activateView(){let leaf=this.app.workspace.getLeavesOfType(VIEW_TYPE)[0];if(!leaf){leaf=this.app.workspace.getRightLeaf(false);await leaf.setViewState({type:VIEW_TYPE,active:true});}this.app.workspace.revealLeaf(leaf);}
  onunload(){this.app.workspace.detachLeavesOfType(VIEW_TYPE);}
};