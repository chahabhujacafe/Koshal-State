/* Independent, schematic 3D models for the proposed Koshal campuses.
   The same landmark records drive the aerial buttons and the model. */
import * as T from 'three';
import { OrbitControls } from 'three/addons/OrbitControls.js';

export function mount(host, plan, select) {
  const renderer = new T.WebGLRenderer({ antialias:true, alpha:false, powerPreference:'low-power' });
  renderer.setPixelRatio(Math.min(devicePixelRatio,1.65));
  renderer.shadowMap.enabled=true;
  renderer.shadowMap.autoUpdate=false;
  renderer.shadowMap.needsUpdate=true;
  renderer.shadowMap.type=T.PCFSoftShadowMap;
  const canvas=renderer.domElement;
  canvas.setAttribute('aria-label',plan.name+' · 3D campus plan');
  const layer=document.createElement('div');
  layer.className='kuMarkers kuModels';
  host.append(canvas,layer);
  const scene=new T.Scene(), camera=new T.OrthographicCamera(-160,160,110,-110,1,1800);
  scene.background=new T.Color(0xe5eedf);
  const start=new T.Vector3(44,260,283);
  camera.position.copy(start);
  const controls=new OrbitControls(camera,canvas);
  controls.maxPolarAngle=Math.PI*.425;
  controls.minPolarAngle=.1;
  controls.enablePan=false;
  controls.minZoom=.7;
  controls.maxZoom=4.4;
  const sun=new T.DirectionalLight(0xfff3da,2.1);
  sun.position.set(-154,236,110);
  sun.castShadow=true;
  const sh=sun.shadow;
  sh.mapSize.set(1536,1536);
  Object.assign(sh.camera,{left:-186,right:186,top:186,bottom:-186,near:60,far:490});
  sh.bias=-.00035;sh.normalBias=.15;sh.camera.updateProjectionMatrix();
  scene.add(new T.HemisphereLight(0xfffcf4,0xc3d4db,1.78),sun);
  let seed=plan.idx+612;
  const rand=()=>((seed=Math.imul(1664525,seed)+1013904223>>>0)/4294967296);
  const kinds={box:new T.BoxGeometry(),round:new T.CylinderGeometry(.5,.5,1,26),
    crown:new T.IcosahedronGeometry(.5,1),spire:new T.ConeGeometry(.5,1,6),
    dome:new T.SphereGeometry(.5,30,14,0,Math.PI*2,0,Math.PI/2)};
  const batches={},dummy=new T.Object3D(),mat=new T.MeshStandardMaterial({roughness:.82});
  function part(kind,x,y,z,w,h,d,c,angle=0,tilt=0){
    dummy.position.set(x,y+h/2,z);dummy.scale.set(w,h,d);dummy.rotation.set(tilt,angle,0,'YXZ');dummy.updateMatrix();
    (batches[kind]||=[]).push([dummy.matrix.clone(),new T.Color(c)]);
  }
  const box=(...args)=>part('box',...args);
  const cyl=(x,y,z,w,h,c,d=w)=>part('round',x,y,z,w,h,d,c);
  const stone=0xe4d4ac,cream=0xfff6da,roof=0x9b4934,slate=0x47626c,glass=0x3c697a,water=0x338f9b;
  const pts=plan.points.map(([n,u,v,form])=>({n,x:(u-50)*2.4,z:(v-48)*1.7,form}));
  const spaces=[];
  const clear=(x,z,r=0)=>!spaces.some(([a,b,w,d])=>Math.abs(a-x)<w/2+r&&Math.abs(b-z)<d/2+r);
  function plot(x,z,w,d){
    spaces.push([x,z,w,d]);
    box(x,.09,z,w,.24,d,0xe4dfca);
  }
  function tree(x,z,s=1){
    const g=[0x3e773d,0x5c8b32,0x23624a,0x779a44,0x316338,0x658c53][Math.floor(rand()*6)];
    cyl(x,0,z,.65*s,4*s,0x866347);
    part('crown',x,2.8*s,z,6.5*s,7.2*s,6.3*s,g,rand()*3);
    part('crown',x+1.6*s,3.4*s,z+1.3*s,4.5*s,4*s,4.5*s,g);
  }
  function block(x,z,w,d,f,c=stone,r=roof,g=false){
    const h=f*3.6+1.2;
    box(x,.32,z,w,h,d,c);
    for(let k=0;k<f;k++){
      const y=k*3.6+1.35;
      box(x,y,z,w+.12,2.15,d+.12,g?0x306577:glass);
      box(x,y+2.25,z,w+.5,.28,d+.5,cream);
    }
    for(let j=-w/2;j<=w/2+.1;j+=w/Math.round(w/(g?3:4))){
      for(const n of [-1,1])box(x+j,.37,z+n*d/2,g?.32:1.22,h,.64,g?0xb3bfba:c);
    }
    for(let j=-d/2;j<=d/2+.1;j+=4){
      for(const n of [-1,1])box(x+n*w/2,.37,z+j,.52,h,1.3,c);
    }
    box(x,h+.26,z,w+.9,.62,d+.9,cream);
    if(r===roof||r===slate){
      const slope=.34;
      for(const n of [-1,1])box(x,h+.66+d*.084,z+n*d/4,w+1.8,.68,d*.56+1,r,0,n*slope);
    }else{
      box(x,h+.92,z,w-.4,.45,d-.4,r);
      for(let j=0;j<Math.floor(w/7);j++)box(x-w*.32+j*4,h+1.37,z-1,2.2,1.06,2.25,0xb1b9b8);
    }
    box(x,3.45,z+d/2+1.9,8,.46,4.8,cream);
    for(const n of [-1,1])cyl(x+n*3.3,.3,z+d/2+3.6,.5,3.2,cream);
    box(x,.36,z+d/2+2,9,.27,5,0xc8bbb1);
    return h+3;
  }
  box(0,-9,0,2000,8.8,2000,0x9eb778);
  box(0,-1,0,274,1.06,196,0x85aa5e);
  // The tree-lined peripheral road and pedestrian spines.
  for(const side of [-1,1]){
    box(0,.09,side*88,258,.18,11,0xd8d0b9);
    box(0,.29,side*88,253,.13,7.5,0x62696e);
    box(side*123,.09,0,11,.19,176,0xd8d0b9);
    box(side*123,.29,0,7.5,.13,177,0x62696e);
    for(let i=-114;i<=114;i+=8)box(i,.44,side*88,4,.08,.3,cream);
    for(let i=-78;i<=78;i+=8)box(side*123,.44,i,.3,.08,4,cream);
    for(let i=-113;i<116;i+=9)tree(i,side*95,.85);
    for(let i=-80;i<=80;i+=11)tree(side*130,i,.8);
    for(let i=-98;i<110;i+=34){
      box(i,.46,side*88+2,4.6,1.22,2.1,rand()>.5?0xe3dcbf:0x296274);
      box(i,.99,side*88+2,2.9,1.4,1.9,0x414e56);
    }
  }
  for(const [x,z,w,d] of [[0,0,5,166],[0,0,240,4]]){
    box(x,.07,z,w,.11,d,0xede6ce);spaces.push([x,z,w,d]);
  }
  for(const {x,z} of pts){
    const pathX=(x<0?-1:1)*118;
    box((x+pathX)/2,.068,z,Math.abs(pathX-x),.11,3,0xe4dec2);
    box(x,.067,z/2,3,.106,Math.abs(z),0xe4dec2);
    spaces.push([x,z/2,3,Math.abs(z)],[(x+pathX)/2,z,Math.abs(pathX-x),3]);
  }
  function site({x,z,form},i){
    const main=i===0;
    if(['lab','brick','glass','hall','lodge'].includes(form)){
      const w=main?43:29,d=main?18:13,f=form==='lodge'?2:main?4:3;
      plot(x,z,w+8,d+11);
      let h=block(x,z,w,d,f,form==='brick'?0xad5d43:form==='lodge'?0xc99762:form==='hall'?stone:0xe6e5da,
        form==='hall'?roof:form==='lodge'?slate:0xb5bdba,form==='glass');
      if(main)box(x,h-1,z,9,1.5,6,0xa8b3aa);
      return h;
    }
    if(form==='dome'){
      plot(x,z,main?64:34,27);
      if(main)block(x,z,57,17,3,stone,0xc5b592);
      cyl(x,.3,z,main?24:21,13,cream);
      cyl(x,8,z,main?24.5:21.5,3.5,glass);
      cyl(x,12.6,z,main?26:23,1.3,stone);
      part('dome',x,3,z,22,22,22,main?0xbb804d:0xb2bac1);
      if(main){
        for(let i=0;i<5;i++)cyl(x,14+i*1.8,z,23-i*3.5,1.1,0xe8c087);
        cyl(x,22,z,2,5,0xc88636);
        for(const n of [-1,1])for(let j=1;j<5;j++)cyl(x+n*j*2,.4,z+11,.96,12,cream);
      }
      return 25;
    }
    if(form==='hospital'){
      plot(x,z,102,30);block(x,z,55,17,6,0xf9f9ed,0xc5c7cb);
      for(const side of [-1,1])block(x+side*35,z+2,19,23,5,cream,0xc5c7cb);
      cyl(x,24,z,18,.68,cream);cyl(x,24.7,z,16,.24,0x649664);
      for(const k of [-1,1])box(x+k*2,25,z,1,.2,7,cream);
      box(x,25,z,4,.2,1,cream);return 27;
    }
    if(form==='gate'){
      plot(x,z,44,13);
      for(const n of [-1,1]){box(x+n*8,.4,z,4,10,5,stone);box(x+n*15,.4,z,10,6,4,stone)}
      box(x,10,z,22,2,6,stone);box(x,12,z,24,.9,8,roof);return 14;
    }
    if(form==='tower'){
      plot(x,z,13,12);
      if(plan.id==='iit'){box(x,.3,z,6,24,6,0xb86543);box(x,18,z,6.4,4,6.4,cream)}
      else for(const n of [-2.8,2.8])for(const m of [-2.8,2.8])box(x+n,0,z+m,1,24,1,slate);
      for(let h=5;h<=26;h+=5)box(x,h,z,7,.75,7,stone);
      box(x,24,z,9,3,9,glass);box(x,27,z,10,.7,10,roof);return 29;
    }
    if(form==='garden'||form==='arena'){
      const arena=form==='arena';
      cyl(x,.27,z,35,.38,cream);
      for(let j=0;j<5;j++)cyl(x,.69+.18*j,z,32-j*4,.19,arena?0xc59778:j%2?0xe9ddbd:0x75a049);
      cyl(x,1.6,z,11,.7,stone);cyl(x,2.3,z,9,.16,arena?0xbc7956:water);return 3;
    }
    if(form==='pond'){cyl(x,.18,z,35,.2,0xdacea1,26);cyl(x,.4,z,32,.16,water,23);return 1}
    if(form==='track'){
      plot(x,z,54,44);cyl(x,.38,z,51,.36,0xb5563c,39);cyl(x,.78,z,44,.17,0x559447,32);
      for(const n of [-1,1]){box(x+n*15,1,z,.45,.1,18,cream);box(x,1,z+n*9,30,.1,.45,cream)}
      box(x,1,z,.35,.1,18,cream);return 1;
    }
    if(form==='pit'){
      plot(x,z,44,30);
      for(let j=0;j<5;j++)cyl(x,.34+.14*j,z,44-6*j,.15,[0xd29c66,0xb37a4f,0xaa663b,0x995c38,0x814133][j],30-4*j);
      return 2;
    }
    if(form==='silos'){
      plot(x,z,30,18);
      for(let k=-1;k<=1;k++){cyl(x+8*k,.34,z,7,12,0xbfc7c8);part('spire',x+8*k,12,z,8,4,8,slate)}
      return 17;
    }
    if(form==='greenhouse'||form==='shed'){
      plot(x,z,41,28);
      for(let k=-1;k<=1;k++){
        const w=x+k*12;
        box(w,.34,z,11,5,19,form==='shed'?0xb47452:0x94b8ba);
        for(const n of [-1,1])box(w,6,z+n*5,11,.65,11,form==='shed'?slate:0xcde4e7,0,n*.23);
        for(let j=-4;j<=4;j+=2)box(w+j,.41,z+9.6,.35,5,.4,cream);
      }
      return 9;
    }
    if(form==='pier'||form==='pavilion'){
      plot(x,z,26,20);box(x,.35,z+5,24,.2,12,water);
      box(x,.8,z+2,5,.55,22,0xa07141);box(x,1,z+9,15,.6,4,0xa07141);
      if(form==='pavilion')part('spire',x,4,z,13,4,13,roof);
      return 4;
    }
    plot(x,z,42,31);
    for(let j=-1;j<=1;j++)for(let n=-1;n<=1;n++){
      const crop=form==='farm', panel=form==='solar';
      const col=crop?(rand()>.5?0x98ae46:0xc39d48):panel?0x304e74:form==='ponds'?water:[0x933332,0xe6b843,0x34568e][n+1];
      box(x+13*j,.36,z+9*n,12,panel?1.1:.35,8,col,0,panel?.18:0);
      if(crop)for(let a=-3;a<=3;a+=2)box(x+13*j,.8,z+9*n+a,12,.18,.48,0x80993e);
    }
    return 3;
  }
  pts.forEach((p,i)=>{
    p.elevation=site(p,i);spaces.push([p.x,p.z,33,31]);
    const marker=document.createElement('button');
    marker.type='button';marker.className='kuMarker';marker.textContent=i+1;marker.setAttribute('aria-label',p.n);marker.title=p.n;
    marker.onclick=()=>select(i);layer.append(marker);p.marker=marker;
  });
  if(plan.id==='central'){
    for(const x of [-84,84]){
      for(const z of [13,41]){plot(x,z,37,26);block(x,z,29,14,3)}
      for(let z=-54;z<73;z+=11)tree(x*.5,z,1.03);
    }
  }
  const forest=['wildlife','forest'].includes(plan.id);
  for(const x of [-91,-53,52,91])for(const z of [-52,47,9,-19]){
    if(clear(x,z,15)&&rand()<.63){
      plot(x,z,29,22);block(x,z,22,11,2,stone,forest?slate:plan.idx%2?0xbfc5bb:roof);
    }
  }
  for(let i=0;i<(forest?2200:1280);i++){
    const x=rand()*470-235,z=rand()*352-176;
    if(Math.abs(x)>135||Math.abs(z)>101)tree(x,z,.62+rand()*.92);
    else if(Math.abs(x)<115&&Math.abs(z)<80&&clear(x,z,4))tree(x,z,.5+rand()*.72);
  }
  for(const [type,group] of Object.entries(batches)){
    const m=new T.InstancedMesh(kinds[type],mat,group.length);
    group.forEach(([matrix,color],i)=>{m.setMatrixAt(i,matrix);m.setColorAt(i,color)});
    m.castShadow=true;m.receiveShadow=true;scene.add(m);
  }
  const tmp=new T.Vector3();let raf=0,choice=-1;
  function draw(){
    raf=0;renderer.render(scene,camera);
    for(const [i,p] of pts.entries()){
      tmp.set(p.x,p.elevation+2,p.z).project(camera);
      p.marker.style.left=(tmp.x*50+50)+'%';p.marker.style.top=(50-tmp.y*50)+'%';
      p.marker.setAttribute('aria-pressed',i===choice);
    }
  }
  const update=()=>{if(!raf)raf=requestAnimationFrame(draw)};
  function resize(){
    const w=host.clientWidth,h=host.clientHeight;
    if(!w||!h)return;
    const width=Math.max(316,188*w/h);
    camera.left=-width/2;camera.right=width/2;camera.top=width*h/w/2;camera.bottom=-camera.top;
    camera.updateProjectionMatrix();renderer.setSize(w,h,false);update();
  }
  function zoom(f){
    camera.zoom=T.MathUtils.clamp(camera.zoom*f,controls.minZoom,controls.maxZoom);
    camera.updateProjectionMatrix();controls.update();update();
  }
  function focus(i){
    const p=pts[i];choice=i;
    const offset=camera.position.clone().sub(controls.target);
    if(!p){controls.target.set(0,0,0);camera.position.copy(start)}
    else {controls.target.set(p.x,p.elevation*.5,p.z);camera.position.copy(controls.target).add(offset)}
    zoom((p?2.15:1)/camera.zoom);
  }
  const observer=new ResizeObserver(resize);
  controls.addEventListener('change',update);observer.observe(host);resize();controls.update();
  return {zoom,focus,destroy(){
    controls.dispose();observer.disconnect();cancelAnimationFrame(raf);
    Object.values(kinds).forEach(g=>g.dispose());mat.dispose();sh.dispose();
    scene.children.forEach(m=>{if(m.isInstancedMesh)m.dispose()});
    renderer.dispose();renderer.forceContextLoss?.();canvas.remove();layer.remove();
  }};
}
