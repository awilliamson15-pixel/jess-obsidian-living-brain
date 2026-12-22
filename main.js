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
    this.detail=root.createDiv({cls:"jlb-detail jlb-detail-hidden"});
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
      let state=this.hash(file.path)||1;
      const rand=()=>{state=(Math.imul(state,1664525)+1013904223)>>>0;return state/4294967296;};
      let x=0,y=0;
      for(let attempt=0;attempt<120;attempt++){
        const tx=-.88+rand()*1.72,ty=-.62+rand()*.94;
        const upper=.72-.16*Math.pow((tx-.02)/.95,2);
        const lower=.30-.11*Math.pow((tx+.10)/.90,2);
        if(ty<upper&&ty>lower&&!(tx>.35&&ty>.18)){x=tx;y=ty;break;}
      }
      return {path:file.path,name:file.basename,folder:file.parent?.path||"Root",x,y,z:0,degree:0};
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
    return;
    const gl=this.gl,w=this.glCanvas.width,h=this.glCanvas.height;gl.viewport(0,0,w,h);gl.clearColor(0,0,0,0);gl.clear(gl.COLOR_BUFFER_BIT|gl.DEPTH_BUFFER_BIT);
    gl.useProgram(this.glProgram);gl.uniform1f(this.glRotation,this.rotation);gl.uniform1f(this.glAspect,h?Math.min(1.35,w/h):1);
    gl.drawElements(gl.TRIANGLES,this.glIndexCount,gl.UNSIGNED_SHORT,0);
  }

  project(n,cx,cy,rx,ry){
    const cos=Math.cos(this.rotation*.18),sin=Math.sin(this.rotation*.18);
    const x=n.x*cos-n.y*sin,y=n.x*sin+n.y*cos;
    return{x:cx+x*rx,y:cy+y*ry,z:0,perspective:1};
  }

  drawBrain(ctx,cx,cy,rx,ry){
    // Lateral anatomical profile: cerebrum, cerebellum and brainstem.
    ctx.save();ctx.translate(cx,cy);ctx.scale(rx,ry);
    const cerebrum=new Path2D();
    cerebrum.moveTo(-.91,-.02);
    cerebrum.bezierCurveTo(-1.02,-.24,-.91,-.48,-.68,-.54);
    cerebrum.bezierCurveTo(-.52,-.75,-.18,-.79,.12,-.72);
    cerebrum.bezierCurveTo(.42,-.73,.72,-.58,.82,-.35);
    cerebrum.bezierCurveTo(.98,-.19,.98,.06,.82,.20);
    cerebrum.bezierCurveTo(.68,.36,.38,.39,.10,.34);
    cerebrum.bezierCurveTo(-.18,.43,-.54,.34,-.76,.23);
    cerebrum.bezierCurveTo(-.88,.18,-.96,.08,-.91,-.02);cerebrum.closePath();
    const cerebellum=new Path2D();
    cerebellum.moveTo(.38,.27);cerebellum.bezierCurveTo(.48,.12,.76,.12,.88,.29);
    cerebellum.bezierCurveTo(1.02,.42,.91,.65,.72,.68);
    cerebellum.bezierCurveTo(.53,.72,.35,.57,.38,.27);cerebellum.closePath();
    const stem=new Path2D();stem.moveTo(.25,.27);stem.bezierCurveTo(.28,.42,.35,.57,.32,.76);stem.bezierCurveTo(.30,.86,.40,.90,.47,.83);stem.bezierCurveTo(.51,.69,.46,.50,.53,.34);stem.closePath();
    const fill=ctx.createRadialGradient(-.25,-.40,.06,.04,-.03,1.22);
    fill.addColorStop(0,"#b8efff");fill.addColorStop(.20,"#62c8e9");fill.addColorStop(.48,"#177a9e");fill.addColorStop(.78,"#124568");fill.addColorStop(1,"#071b38");
    ctx.shadowColor="rgba(20,210,226,.55)";ctx.shadowBlur=.055;
    ctx.fillStyle=fill;ctx.fill(cerebrum);ctx.fill(cerebellum);ctx.fill(stem);ctx.shadowBlur=0;
    // Deep cortical fissures and raised gyri, following the lateral lobes.
    ctx.save();ctx.clip(cerebrum);
    let seed=93017;const rand=()=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed/4294967296;};
    for(let i=0;i<95;i++){
      const x=-.82+rand()*1.62,y=-.49+rand()*.77;
      const dx=(rand()-.5)*.27,dy=(rand()-.5)*.22;
      ctx.beginPath();ctx.moveTo(x,y);
      ctx.bezierCurveTo(x+dx*.35,y+dy-.12,x+dx,y+dy+.10,x+dx*.75,y+dy);
      ctx.strokeStyle="rgba(1,28,52,"+(.26+rand()*.32)+")";ctx.lineWidth=.004+rand()*.007;ctx.lineCap="round";ctx.stroke();
      ctx.beginPath();ctx.moveTo(x-.008,y-.008);
      ctx.bezierCurveTo(x+dx*.25,y+dy-.13,x+dx*.95,y+dy+.08,x+dx*.75-.01,y+dy-.01);
      ctx.strokeStyle="rgba(184,250,255,"+(.12+rand()*.27)+")";ctx.lineWidth=.003+rand()*.005;ctx.stroke();
    }
    // Central sulcus and Sylvian fissure establish recognisable brain anatomy.
    ctx.beginPath();ctx.moveTo(.02,-.61);ctx.bezierCurveTo(-.08,-.38,.06,-.18,-.02,.03);ctx.bezierCurveTo(-.08,.17,-.04,.26,-.12,.31);
    ctx.strokeStyle="rgba(0,24,48,.76)";ctx.lineWidth=.018;ctx.stroke();
    ctx.beginPath();ctx.moveTo(-.66,.10);ctx.bezierCurveTo(-.36,-.02,-.12,.02,.12,.10);ctx.bezierCurveTo(.32,.15,.48,.11,.62,.03);
    ctx.strokeStyle="rgba(0,24,48,.70)";ctx.lineWidth=.015;ctx.stroke();
    ctx.restore();
    // Cerebellar folia: fine curved parallel folds.
    ctx.save();ctx.clip(cerebellum);
    for(let i=0;i<22;i++){const y=.25+i*.018;ctx.beginPath();ctx.moveTo(.39,y);ctx.bezierCurveTo(.55,y-.12,.79,y-.10,.93,y+.02);ctx.strokeStyle=i%2?"rgba(0,28,55,.55)":"rgba(153,245,255,.36)";ctx.lineWidth=.006;ctx.stroke();}
    ctx.restore();
    // Neural tract-like highlights down the brainstem.
    ctx.save();ctx.clip(stem);for(let i=0;i<9;i++){ctx.beginPath();ctx.moveTo(.29+i*.018,.32);ctx.bezierCurveTo(.38+i*.012,.48,.34+i*.015,.68,.39+i*.012,.84);ctx.strokeStyle="rgba(104,235,255,.38)";ctx.lineWidth=.005;ctx.stroke();}ctx.restore();
    for(const p of [cerebrum,cerebellum,stem]){ctx.strokeStyle="rgba(126,238,255,.75)";ctx.lineWidth=.007;ctx.stroke(p);}
    // Soft turquoise rim light.
    ctx.shadowColor="rgba(38,226,238,.5)";ctx.shadowBlur=.04;ctx.strokeStyle="rgba(65,214,231,.25)";ctx.lineWidth=.018;ctx.stroke(cerebrum);ctx.shadowBlur=0;
    ctx.restore();
  }

  draw(){
    if(!this.ctx||!this.canvas)return;const w=this.canvas.clientWidth,h=this.canvas.clientHeight,ctx=this.ctx;ctx.clearRect(0,0,w,h);
    const q=(this.search?.value||"").toLowerCase(),visible=n=>!q||n.name.toLowerCase().includes(q)||n.path.toLowerCase().includes(q);
    const cx=w/2+this.pan.x,cy=h/2+this.pan.y,rx=Math.max(65,Math.min(w*.39,h*.40,330))*this.scale,ry=rx*.78;
    const insideCortex=(x,y)=>{
      const ay=Math.abs(y);
      let halfWidth;
      if(y<-.72)halfWidth=.12+(y+.90)*.52;
      else if(y<-.38)halfWidth=.28+(y+.72)*1.48;
      else if(y<.12)halfWidth=.79+(y+.38)*.28;
      else if(y<.52)halfWidth=.93-(y-.12)*.20;
      else halfWidth=.85-(y-.52)*1.75;
      halfWidth=Math.max(.08,halfWidth);
      const temporal=(ay>.34&&ay<.66)? .035:0;
      return Math.abs(x)<halfWidth-temporal && !(Math.abs(x)<.035&&y<-.58);
    };
    const projected=new Map(this.nodes.map(n=>[n,this.project(n,cx,cy,rx*.91,ry*.91)]));
    const aura=ctx.createRadialGradient(cx,cy,rx*.12,cx,cy,rx*1.55);aura.addColorStop(0,"rgba(55,145,220,.17)");aura.addColorStop(.62,"rgba(75,64,170,.08)");aura.addColorStop(1,"rgba(0,0,0,0)");ctx.fillStyle=aura;ctx.fillRect(0,0,w,h);
    ctx.save();ctx.translate(cx,cy);ctx.rotate(this.rotation*.13);ctx.translate(-cx,-cy);this.drawBrain(ctx,cx,cy,rx,ry);ctx.restore();
    const limit=Math.min(this.edges.length,5500);for(let i=0;i<limit;i++){const [a,b]=this.edges[i];if(q&&(!visible(a)||!visible(b)))continue;const p=projected.get(a),t=projected.get(b);if(p.z<-.62&&t.z<-.62)continue;ctx.beginPath();ctx.moveTo(p.x,p.y);ctx.quadraticCurveTo((p.x+t.x)/2,(p.y+t.y)/2-4,t.x,t.y);ctx.strokeStyle=q?"rgba(160,235,255,.52)":"rgba(128,213,255,"+(.035+Math.max(p.z,t.z)*.035)+")";ctx.lineWidth=.55;ctx.stroke();}
    const visibleNodes=this.nodes.filter(visible).sort((a,b)=>projected.get(a).z-projected.get(b).z);for(const n of visibleNodes){const p=projected.get(n),nx=(p.x-cx)/rx,ny=(p.y-cy)/ry;if(!insideCortex(nx,ny))continue;const r=Math.max(1,Math.min(3.4,1.15+Math.sqrt(n.degree)*.24))*p.perspective,hue=this.hash(n.folder)%48+184;ctx.beginPath();ctx.arc(p.x,p.y,r*2.8,0,Math.PI*2);ctx.fillStyle="hsla("+hue+",90%,72%,"+(n===this.selected ? .27 : .07)+")";ctx.fill();ctx.beginPath();ctx.arc(p.x,p.y,r,0,Math.PI*2);ctx.fillStyle="hsla("+hue+",88%,"+(p.z>0?77:52)+"%,"+(.42+(p.z+1)*.22)+")";ctx.fill();if(n===this.selected){ctx.beginPath();ctx.arc(p.x,p.y,r+6,0,Math.PI*2);ctx.strokeStyle="#fff";ctx.lineWidth=1.4;ctx.stroke();}}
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
    // Open in the main workspace tab, not the right sidebar. On mobile,
    // a right leaf can leave the view cramped between Obsidian side panes.
    let leaf=this.app.workspace.getLeavesOfType(VIEW)[0];
    if(leaf){
      const state=leaf.getViewState();
      this.app.workspace.detachLeavesOfType(VIEW);
      leaf=this.app.workspace.getLeaf("tab");
      await leaf.setViewState(state);
    } else {
      leaf=this.app.workspace.getLeaf("tab");
      await leaf.setViewState({type:VIEW,active:true});
    }
    this.app.workspace.setActiveLeaf(leaf,{focus:true});
    this.app.workspace.revealLeaf(leaf);
  }
  onunload(){this.app.workspace.detachLeavesOfType(VIEW);}
};
