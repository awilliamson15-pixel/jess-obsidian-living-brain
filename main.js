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
    this.glCanvas=this.wrap.createEl("canvas",{cls:"jlb-gl-canvas"});
    this.initGL();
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
    if(this.glCanvas){this.glCanvas.width=this.canvas.width;this.glCanvas.height=this.canvas.height;this.glCanvas.style.width=r.width+"px";this.glCanvas.style.height=r.height+"px";this.drawGL();}
    this.canvas.style.width=r.width+"px";this.canvas.style.height=r.height+"px";
    this.ctx.setTransform(d,0,0,d,0,0);this.draw();
  }

  initGL(){
    const gl=this.glCanvas.getContext("webgl",{alpha:true,antialias:true,powerPreference:"low-power"})||this.glCanvas.getContext("experimental-webgl");
    if(!gl){this.gl=null;return;}
    this.gl=gl;
    const vs=`attribute vec3 aPosition;
      uniform float uRotation; uniform float uAspect;
      varying vec3 vNormal; varying vec3 vPos;
      void main(){
        vec3 p=aPosition;
        float fissure=exp(-pow(p.x*17.0,2.0))*0.105;
        float folds=sin(p.y*35.0+sin(p.z*13.0))*sin(p.z*29.0+p.y*8.0)*0.012;
        float ridges=sin(p.y*17.0+p.x*9.0)*sin(p.z*21.0-p.x*7.0)*0.009;
        p.x*=0.91; p.y*=0.82; p.z*=0.73;
        p.x*=1.0-fissure; p+=normalize(p)*(folds+ridges);
        float c=cos(uRotation),s=sin(uRotation);
        p=vec3(p.x*c-p.z*s,p.y,p.x*s+p.z*c);
        vPos=p; vNormal=normalize(vec3(p.x*1.0,p.y*1.18,p.z*1.35));
        gl_Position=vec4(p.x*uAspect*0.83,p.y*0.83,p.z*0.42,1.0);
      }`;
    const fs=`precision mediump float; varying vec3 vNormal; varying vec3 vPos;
      void main(){
        vec3 n=normalize(vNormal); vec3 light=normalize(vec3(-0.45,0.72,0.8));
        float diffuse=max(dot(n,light),0.0);
        float rim=pow(1.0-max(dot(n,vec3(0.0,0.0,1.0)),0.0),2.0);
        float grooves=0.5+0.5*sin(vPos.y*42.0+sin(vPos.z*20.0))*sin(vPos.z*36.0);
        vec3 base=mix(vec3(0.055,0.12,0.27),vec3(0.20,0.48,0.68),diffuse);
        base+=vec3(0.12,0.20,0.31)*grooves*0.20;
        base+=vec3(0.12,0.35,0.55)*rim*0.55;
        gl_FragColor=vec4(base,0.83);
      }`;
    const compile=(type,src)=>{const sh=gl.createShader(type);gl.shaderSource(sh,src);gl.compileShader(sh);if(!gl.getShaderParameter(sh,gl.COMPILE_STATUS))throw new Error(gl.getShaderInfoLog(sh));return sh;};
    try{
      const program=gl.createProgram();gl.attachShader(program,compile(gl.VERTEX_SHADER,vs));gl.attachShader(program,compile(gl.FRAGMENT_SHADER,fs));gl.linkProgram(program);
      if(!gl.getProgramParameter(program,gl.LINK_STATUS))throw new Error(gl.getProgramInfoLog(program));
      this.glProgram=program;gl.useProgram(program);
      const verts=[],indices=[],lat=54,lon=72;
      for(let y=0;y<=lat;y++){const v=y/lat,phi=v*Math.PI;for(let x=0;x<=lon;x++){const u=x/lon,theta=u*Math.PI*2;verts.push(Math.sin(phi)*Math.cos(theta),Math.cos(phi),Math.sin(phi)*Math.sin(theta));}}
      for(let y=0;y<lat;y++)for(let x=0;x<lon;x++){const a=y*(lon+1)+x,b=a+lon+1;indices.push(a,b,a+1,b,b+1,a+1);}
      const vb=gl.createBuffer();gl.bindBuffer(gl.ARRAY_BUFFER,vb);gl.bufferData(gl.ARRAY_BUFFER,new Float32Array(verts),gl.STATIC_DRAW);
      const ib=gl.createBuffer();gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER,ib);gl.bufferData(gl.ELEMENT_ARRAY_BUFFER,new Uint16Array(indices),gl.STATIC_DRAW);
      const loc=gl.getAttribLocation(program,"aPosition");gl.enableVertexAttribArray(loc);gl.vertexAttribPointer(loc,3,gl.FLOAT,false,0,0);
      this.glIndexCount=indices.length;this.glRotation=gl.getUniformLocation(program,"uRotation");this.glAspect=gl.getUniformLocation(program,"uAspect");
      gl.enable(gl.DEPTH_TEST);gl.enable(gl.BLEND);gl.blendFunc(gl.SRC_ALPHA,gl.ONE_MINUS_SRC_ALPHA);
    }catch(err){this.gl=null;console.error("Jess Living Brain WebGL setup failed",err);}
  }
  drawGL(){
    if(!this.gl||!this.glCanvas)return;
    const gl=this.gl,w=this.glCanvas.width,h=this.glCanvas.height;gl.viewport(0,0,w,h);gl.clearColor(0,0,0,0);gl.clear(gl.COLOR_BUFFER_BIT|gl.DEPTH_BUFFER_BIT);
    gl.useProgram(this.glProgram);gl.uniform1f(this.glRotation,this.rotation);gl.uniform1f(this.glAspect,h?Math.min(1.35,w/h):1);
    gl.drawElements(gl.TRIANGLES,this.glIndexCount,gl.UNSIGNED_SHORT,0);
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
    if(now-this.last>50&&!this.drag){this.last=now;this.rotation+=.0024;this.drawGL();this.draw();}
    this.raf=requestAnimationFrame(t=>this.animate(t));
  }
  point(e){const r=this.canvas.getBoundingClientRect();return{x:e.clientX-r.left,y:e.clientY-r.top};}
  pointerDown(e){this.canvas.setPointerCapture(e.pointerId);this.drag={x:e.clientX,y:e.clientY,lx:e.clientX,ly:e.clientY,moved:false};}
  pointerMove(e){
    if(!this.drag)return;const dx=e.clientX-this.drag.lx,dy=e.clientY-this.drag.ly;
    if(Math.abs(e.clientX-this.drag.x)+Math.abs(e.clientY-this.drag.y)>5)this.drag.moved=true;
    if(this.drag.moved){this.rotation+=dx*.008;this.pan.y+=dy*.22;this.drawGL();this.draw();}
    this.drag.lx=e.clientX;this.drag.ly=e.clientY;
  }
  pointerUp(e){
    if(!this.drag)return;const moved=this.drag.moved;this.drag=null;if(moved)return;
    const p=this.point(e),w=this.canvas.clientWidth,h=this.canvas.clientHeight;
    const cx=w/2+this.pan.x,cy=h/2+this.pan.y,rx=Math.max(65,Math.min(w*.38,h*.49,300))*this.scale,ry=rx*.77;
    let best=null,dist=Infinity;
    for(const n of this.nodes){const v=this.project(n,cx,cy,rx*.91,ry*.91),d=Math.hypot(v.x-p.x,v.y-p.y);if(d<dist){dist=d;best=n;}}
    if(best&&dist<25){this.selected=best;this.showDetail(best);this.drawGL();this.draw();}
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
