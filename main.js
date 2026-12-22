const { Plugin, ItemView, Notice, TFile } = require("obsidian");
const VIEW = "jess-living-brain-view";

class LivingBrainView extends ItemView {
  constructor(leaf) {
    super(leaf);
    this.nodes=[]; this.edges=[]; this.rotation=0; this.scale=1; this.pan={x:0,y:0};
    this.drag=null; this.selected=null; this.raf=0; this.last=0; this.paused=false;
  }
  getViewType(){return VIEW;}
  getDisplayText(){return "Jess Living Brain";}
  getIcon(){return "brain-circuit";}

  async onOpen(){
    const root=this.containerEl.children[1]; root.empty(); root.addClass("jlb-root");
    const header=root.createDiv({cls:"jlb-topbar"});
    header.createDiv({cls:"jlb-brand",text:"JESS  /  LIVING BRAIN"});
    const controls=header.createDiv({cls:"jlb-controls"});
    this.search=controls.createEl("input",{cls:"jlb-search",attr:{type:"search",placeholder:"Search 3,000+ memories…","aria-label":"Search vault notes"}});
    this.search.addEventListener("input",()=>this.draw());
    const refresh=controls.createEl("button",{cls:"jlb-button",text:"Refresh"});
    refresh.addEventListener("click",()=>void this.refresh());
    this.status=root.createDiv({cls:"jlb-status",text:"Connecting to the vault…"});
    this.wrap=root.createDiv({cls:"jlb-canvas-wrap"});
    this.canvas=this.wrap.createEl("canvas",{cls:"jlb-canvas"});
    this.ctx=this.canvas.getContext("2d");
    this.detail=root.createDiv({cls:"jlb-detail",text:"Drag to rotate · Pinch or scroll to zoom · Tap a memory to open it"});
    this.canvas.addEventListener("pointerdown",e=>this.pointerDown(e));
    this.canvas.addEventListener("pointermove",e=>this.pointerMove(e));
    this.canvas.addEventListener("pointerup",e=>this.pointerUp(e));
    this.canvas.addEventListener("pointercancel",()=>{this.drag=null;});
    this.canvas.addEventListener("wheel",e=>{e.preventDefault();this.scale=Math.max(.55,Math.min(2.7,this.scale*(e.deltaY>0?.92:1.08)));this.draw();},{passive:false});
    this.resizeObserver=new ResizeObserver(()=>this.resize()); this.resizeObserver.observe(this.wrap);
    this.visibilityHandler=()=>{this.paused=document.hidden;if(!this.paused)this.animate(performance.now());};
    document.addEventListener("visibilitychange",this.visibilityHandler);
    await this.refresh(); this.animate(performance.now());
  }

  hash(s){let h=2166136261;for(let i=0;i<s.length;i++)h=Math.imul(h^s.charCodeAt(i),16777619);return h>>>0;}
  async refresh(){
    const files=this.app.vault.getMarkdownFiles();
    const nodes=files.map(file=>{
      const seed=this.hash(file.path);
      // Deterministic Fibonacci-sphere distribution, shaped into two hemispheres.
      const count=Math.max(1,files.length), y=1-2*((seed%count)+.5)/count;
      const radius=Math.sqrt(Math.max(0,1-y*y));
      const angle=(seed%100000)*2.399963229728653;
      let x=Math.cos(angle)*radius, z=Math.sin(angle)*radius;
      // Slightly flatten the underside and narrow the central fissure.
      x*=.91; z*=.78;
      return {path:file.path,name:file.basename,folder:file.parent?.path||"Root",x,y:y*.82,z,degree:0};
    });
    const byPath=new Map(nodes.map(n=>[n.path,n])),edges=[];
    for(const file of files){
      const from=byPath.get(file.path),cache=this.app.metadataCache.getFileCache(file);
      for(const link of cache?.links||[]){
        const dest=this.app.metadataCache.getFirstLinkpathDest(link.link,file.path);
        const to=dest?byPath.get(dest.path):null;
        if(from&&to&&to!==from){edges.push([from,to]);from.degree++;to.degree++;}
      }
    }
    this.nodes=nodes;this.edges=edges;
    const folders=new Set(nodes.map(n=>n.folder)).size;
    this.status.setText(nodes.length.toLocaleString()+" notes  ·  "+edges.length.toLocaleString()+" links  ·  "+folders.toLocaleString()+" clusters");
    this.draw();
  }

  resize(){
    if(!this.canvas||!this.wrap)return;
    const r=this.wrap.getBoundingClientRect(),d=Math.min(window.devicePixelRatio||1,2);
    this.canvas.width=Math.max(1,Math.floor(r.width*d));this.canvas.height=Math.max(1,Math.floor(r.height*d));
    this.canvas.style.width=r.width+"px";this.canvas.style.height=r.height+"px";
    this.ctx.setTransform(d,0,0,d,0,0);this.draw();
  }

  project(n,cx,cy,rx,ry){
    const cos=Math.cos(this.rotation),sin=Math.sin(this.rotation);
    const x=n.x*cos-n.z*sin,z=n.x*sin+n.z*cos;
    const perspective=1.02+z*.20;
    return{x:cx+x*rx*perspective,y:cy+n.y*ry*perspective,z,perspective};
  }

  draw(){
    if(!this.ctx||!this.canvas)return;
    const w=this.canvas.clientWidth,h=this.canvas.clientHeight,ctx=this.ctx;
    ctx.clearRect(0,0,w,h);
    const q=(this.search?.value||"").toLowerCase();
    const visible=n=>!q||n.name.toLowerCase().includes(q)||n.path.toLowerCase().includes(q);
    const cx=w/2+this.pan.x,cy=h/2+this.pan.y;
    const rx=Math.max(65,Math.min(w*.38,h*.49,300))*this.scale,ry=rx*.77;
    const projected=new Map(this.nodes.map(n=>[n,this.project(n,cx,cy,rx*.91,ry*.91)]));

    const aura=ctx.createRadialGradient(cx,cy,rx*.12,cx,cy,rx*1.65);
    aura.addColorStop(0,"rgba(45,132,195,.18)");aura.addColorStop(.58,"rgba(87,55,175,.10)");aura.addColorStop(1,"rgba(0,0,0,0)");
    ctx.fillStyle=aura;ctx.fillRect(0,0,w,h);

    // Anatomical-inspired twin hemispheres with layered folds.
    ctx.save();ctx.translate(cx,cy);
    const shell=ctx.createRadialGradient(-rx*.27,-ry*.43,4,0,0,rx*1.12);
    shell.addColorStop(0,"rgba(129,211,244,.32)");shell.addColorStop(.42,"rgba(65,119,193,.26)");shell.addColorStop(1,"rgba(30,37,96,.12)");
    ctx.fillStyle=shell;ctx.strokeStyle="rgba(132,207,244,.52)";ctx.lineWidth=1.4;
    ctx.beginPath();ctx.moveTo(0,-ry*.91);
    ctx.bezierCurveTo(-rx*.13,-ry*1.12,-rx*.89,-ry*1.04,-rx*.99,-ry*.36);
    ctx.bezierCurveTo(-rx*1.08,ry*.26,-rx*.69,ry*.86,-rx*.18,ry*.84);
    ctx.bezierCurveTo(-rx*.07,ry*.83,-rx*.06,ry*.96,0,ry*.94);
    ctx.bezierCurveTo(rx*.06,ry*.96,rx*.07,ry*.83,rx*.18,ry*.84);
    ctx.bezierCurveTo(rx*.69,ry*.86,rx*1.08,ry*.26,rx*.99,-ry*.36);
    ctx.bezierCurveTo(rx*.89,-ry*1.04,rx*.13,-ry*1.12,0,-ry*.91);ctx.closePath();ctx.fill();ctx.stroke();
    for(const side of [-1,1]){
      for(let i=0;i<9;i++){
        const yy=-ry*.69+i*ry*.165,bulge=(i%3)*.035;
        ctx.beginPath();ctx.moveTo(side*rx*.10,yy);
        ctx.bezierCurveTo(side*rx*.26,yy-ry*.19,side*rx*(.48+bulge),yy-ry*.12,side*rx*(.78-bulge),yy+ry*.035);
        ctx.strokeStyle="rgba(158,220,250,"+(.12+(i%3)*.025)+")";ctx.lineWidth=1.35;ctx.stroke();
      }
    }
    ctx.beginPath();ctx.moveTo(0,-ry*.83);ctx.bezierCurveTo(-rx*.035,-ry*.3,rx*.035,ry*.3,0,ry*.84);
    ctx.strokeStyle="rgba(5,13,38,.66)";ctx.lineWidth=3;ctx.stroke();ctx.restore();

    // Real Obsidian wikilinks, depth-sorted and culled for mobile.
    const limit=Math.min(this.edges.length,5500);
    for(let i=0;i<limit;i++){
      const [a,b]=this.edges[i];if(q&&(!visible(a)||!visible(b)))continue;
      const p=projected.get(a),t=projected.get(b);if(p.z<-.62&&t.z<-.62)continue;
      ctx.beginPath();ctx.moveTo(p.x,p.y);ctx.quadraticCurveTo((p.x+t.x)/2,(p.y+t.y)/2-5,t.x,t.y);
      ctx.strokeStyle=q?"rgba(130,225,255,.48)":"rgba(100,195,238,"+(.045+Math.max(p.z,t.z)*.035)+")";
      ctx.lineWidth=.65;ctx.stroke();
    }
    const visibleNodes=this.nodes.filter(visible).sort((a,b)=>projected.get(a).z-projected.get(b).z);
    for(const n of visibleNodes){
      const p=projected.get(n),r=Math.max(1.25,Math.min(4.2,1.45+Math.sqrt(n.degree)*.3))*p.perspective;
      const hue=this.hash(n.folder)%66+177;
      ctx.beginPath();ctx.arc(p.x,p.y,r*3.4,0,Math.PI*2);
      ctx.fillStyle="hsla("+hue+",90%,67%,"+(n===this.selected ? .3 : .075)+")";ctx.fill();
      ctx.beginPath();ctx.arc(p.x,p.y,r,0,Math.PI*2);
      ctx.fillStyle="hsla("+hue+",88%,"+(p.z>0?72:48)+"%,"+(.45+(p.z+1)*.25)+")";ctx.fill();
      if(n===this.selected){ctx.beginPath();ctx.arc(p.x,p.y,r+7,0,Math.PI*2);ctx.strokeStyle="#fff";ctx.lineWidth=1.4;ctx.stroke();}
    }
    for(let i=0;i<24;i++){
      const a=this.rotation*1.4+i*2.399;
      ctx.beginPath();ctx.arc(cx+Math.cos(a)*rx*.98,cy+Math.sin(a*1.31)*ry*.98,1+(i%3)*.35,0,Math.PI*2);
      ctx.fillStyle="rgba(126,222,255,.55)";ctx.fill();
    }
  }

  animate(now){
    if(this.paused||!this.canvas?.isConnected)return;
    if(now-this.last>50&&!this.drag){this.last=now;this.rotation+=.0024;this.draw();}
    this.raf=requestAnimationFrame(t=>this.animate(t));
  }
  point(e){const r=this.canvas.getBoundingClientRect();return{x:e.clientX-r.left,y:e.clientY-r.top};}
  pointerDown(e){this.canvas.setPointerCapture(e.pointerId);this.drag={x:e.clientX,y:e.clientY,lx:e.clientX,ly:e.clientY,moved:false};}
  pointerMove(e){
    if(!this.drag)return;const dx=e.clientX-this.drag.lx,dy=e.clientY-this.drag.ly;
    if(Math.abs(e.clientX-this.drag.x)+Math.abs(e.clientY-this.drag.y)>5)this.drag.moved=true;
    if(this.drag.moved){this.rotation+=dx*.008;this.pan.y+=dy*.22;this.draw();}
    this.drag.lx=e.clientX;this.drag.ly=e.clientY;
  }
  pointerUp(e){
    if(!this.drag)return;const moved=this.drag.moved;this.drag=null;if(moved)return;
    const p=this.point(e),w=this.canvas.clientWidth,h=this.canvas.clientHeight;
    const cx=w/2+this.pan.x,cy=h/2+this.pan.y,rx=Math.max(65,Math.min(w*.38,h*.49,300))*this.scale,ry=rx*.77;
    let best=null,dist=Infinity;
    for(const n of this.nodes){const v=this.project(n,cx,cy,rx*.91,ry*.91),d=Math.hypot(v.x-p.x,v.y-p.y);if(d<dist){dist=d;best=n;}}
    if(best&&dist<25){this.selected=best;this.showDetail(best);this.draw();}
  }
  showDetail(n){
    this.detail.empty();this.detail.createDiv({cls:"jlb-detail-title",text:n.name});
    this.detail.createDiv({cls:"jlb-detail-path",text:n.path});
    this.detail.createDiv({cls:"jlb-detail-meta",text:n.folder+" · "+n.degree+" connected notes"});
    const actions=this.detail.createDiv({cls:"jlb-detail-actions"});
    const open=actions.createEl("button",{cls:"jlb-button",text:"Open note"});
    open.addEventListener("click",()=>{const file=this.app.vault.getAbstractFileByPath(n.path);if(file instanceof TFile)void this.app.workspace.getLeaf(false).openFile(file);});
  }
  async onClose(){
    if(this.raf)cancelAnimationFrame(this.raf);this.resizeObserver?.disconnect();
    if(this.visibilityHandler)document.removeEventListener("visibilitychange",this.visibilityHandler);
  }
}
module.exports=class JessLivingBrainPlugin extends Plugin{
  async onload(){
    this.registerView(VIEW,leaf=>new LivingBrainView(leaf));
    this.addRibbonIcon("brain-circuit","Open Jess Living Brain",()=>void this.activate());
    this.addCommand({id:"open-jess-living-brain",name:"Open Jess Living Brain",callback:()=>void this.activate()});
    this.addCommand({id:"refresh-jess-living-brain",name:"Refresh Jess Living Brain",callback:async()=>{for(const leaf of this.app.workspace.getLeavesOfType(VIEW))await leaf.view.refresh();new Notice("Jess Living Brain refreshed");}});
  }
  async activate(){
    let leaf=this.app.workspace.getLeavesOfType(VIEW)[0];
    if(!leaf){leaf=this.app.workspace.getRightLeaf(false)||this.app.workspace.getLeaf(true);await leaf.setViewState({type:VIEW,active:true});}
    this.app.workspace.revealLeaf(leaf);
  }
  onunload(){this.app.workspace.detachLeavesOfType(VIEW);}
};
