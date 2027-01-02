/* Hirakhand City · five proposals. The city and the detail viewer share the
   same plans and geometry. Only the level of architectural detail changes.
   Local plan coordinates are east, south; +Y is height in the 3D scene. */
import * as T from 'three';
import { GLTFLoader } from 'three/addons/GLTFLoader.js';
import { OrbitControls } from 'three/addons/OrbitControls.js';
const park=await import(window.KoshalCircuitURL || new URL('./hirakhand-circuit.js',import.meta.url).href);
const circuit=park.circuit;
const shell=await import(window.KoshalPavilionURL||new URL('./shell-pavilion-3d.js',import.meta.url).href);
const {pavilion}=shell;

const projects = [
  {id:'university', short:['University','ବିଶ୍ୱବିଦ୍ୟାଳୟ'], name:['Central University of Koshal','କୋଶଲ କେନ୍ଦ୍ରୀୟ ବିଶ୍ୱବିଦ୍ୟାଳୟ'],
   site:[1690,240,1.12], build:university, angle:12,
   text:['Four teaching courtyards face a stepped pool. A lakeside walk links the residences to the octagonal library.','ଚାରିଟା ପାଠ୍‌ପଢ଼ା ଅଗନା ମଝିନେ ପାଏନ୍ କୁଣ୍ଡ। ବନ୍ଧ୍ ଆଡ଼ିର୍ ବାଟ୍ ହଷ୍ଟେଲ୍ ନୁ ପାଠାଗାର୍ ତକ୍ ଯାଏସି।'],
   stops:[['Library','ପାଠାଗାର୍',0,-60,14],['Amphitheatre','ଖୁଲା ମଞ୍ଚ୍',-117,-6,4],['Lake bridge','ପୋଲ୍',118,2,3]]},
  {id:'sports', short:['Sports complex','ଖେଲ୍ ପଡ଼ିଆ'], name:['International Sports Complex','ଆନ୍ତର୍ଜାତୀୟ ଖେଲ୍ ପଡ଼ିଆ'],
   site:[-1560,-225,1.52], build:sports, angle:-13,
   text:['A shaded concourse connects the athletics stadium with the hockey pitch, tennis courts and swimming pools.','ଦଉଡ଼ ପଡ଼ିଆ ନୁ ହକି, ଟେନିସ୍ ଆର୍ ପହଁରା ଜାଗା ତକ୍ ଛାଇଁ ବାଟ୍ ଅଛେ।'],
   stops:[['Stadium','ଷ୍ଟାଡିଅମ୍',-67,-2,9],['Hockey','ହକି',74,-49,3],['Aquatics','ପହଁରା',102,55,3]]},
  {id:'research',short:['Research centre','ଗବେଷଣା କେନ୍ଦ୍ର'],name:['Hirakhand Research Centre','ହୀରାଖଣ୍ଡ ଗବେଷଣା କେନ୍ଦ୍ର'],
   site:[875,1490,1.16],build:research,angle:16,
   text:['Curved laboratories overlook the water. A copper atrium joins the terraces, with greenhouses and an observatory to the east.','ପାଏନ୍ କୂଲେ ଲାବୋରେଟୋରୀ। ପୁରୁବ୍ ଆଡ଼େ ଗ୍ରିନ୍‌ହାଉସ୍ ଆର୍ ତରା ଦେଖ୍‌ବାର୍ କେନ୍ଦ୍ର।'],
   stops:[['Laboratories','ଲାବୋରେଟୋରୀ',-16,-35,14],['Greenhouses','ଗ୍ରିନ୍‌ହାଉସ୍',119,0,5],['Observatory','ତରା ଦେଖ୍‌ବାର୍ କେନ୍ଦ୍ର',94,-73,14]]},
  {id:'garden',short:['Garden & zoo','ବଗିଚା ଆର୍ ଚିଡ଼ିଆଖାନା'],name:['Botanical Garden & Zoo','ବଗିଚା ଆର୍ ଚିଡ଼ିଆଖାନା'],
   site:[-933,1495,1.6],build:garden,angle:9,
   text:['A footbridge crosses the lake from the glasshouses and flower gardens to the aviary, elephant habitat and deer meadow.','ଫୁଲ୍ ବଗିଚା ନୁ ପୋଲ୍ ପାର୍ ହେଲେ ପକ୍ଷୀଘର୍, ହାତୀ ଆର୍ ହରିଣର୍ ଜାଗା।'],
   stops:[['Glasshouses','କାଚ୍ ଘର୍',-90,-52,9],['Elephants','ହାତୀ',86,-17,2],['Aviary','ପକ୍ଷୀଘର୍',98,-72,10]]},
  {id:'malls',short:['Twin malls','ଦୁଇଟା ମଲ୍'],name:['Hirakhand Twin Malls','ହୀରାଖଣ୍ଡର୍ ଦୁଇଟା ମଲ୍'],
   site:[-260,-1380,1],build:malls,angle:-15,
   text:['A glass bridge crosses a palm-lined plaza. One mall has a diamond-patterned skylight and the other has planted terraces around a curved atrium.','ଦୁଇ ମଲ୍ ମଝିନେ କାଚର୍ ପୋଲ୍। ଗୁଟେ ଛାତେ ହୀରା ନକ୍ସା ଆର୍ ଗୁଟେ ଛାତେ ବଗିଚା।'],
   stops:[['West mall','ପଶ୍ଚିମ ମଲ୍',-75,-6,21],['Skybridge','କାଚ୍ ପୋଲ୍',0,-6,14],['East mall','ପୁରୁବ୍ ମଲ୍',75,-4,21]]}
];

const tau=Math.PI*2, {sin,cos,PI}=Math;
const ivory='#fff1d4', wall='#dda275', clay='#b9603e', glass='#376674', water='#3a989b', white='#fffaf0', dark='#37484a', grass='#91b25d';
const sample=(n,f)=>Array.from({length:n},(_,i)=>f(i/n,i));
const oval=(x,z,a,b,n=48)=>sample(n,t=>[x+a*cos(t*tau),z+b*sin(t*tau)]);
function rounded(x,z,w,d,r,n=8){
  return sample(4,(_,j)=>sample(n+1,(_,i)=>{
    const a=(j+i/n)*PI/2;
    return [x+(j===0||j===3?1:-1)*(w/2-r)+cos(a)*r,z+(j<2?1:-1)*(d/2-r)+sin(a)*r];
  })).flat();
}
function scalePoly(path,x,z,k){return path.map(([a,b])=>[x+(a-x)*k,z+(b-z)*k])}

// Batch the architectural solids into a single vertex-coloured mesh per site.
// Paving and field markings are drawn at plan scale, separately from the buildings.
function model(project,detail=true,inCity=false) {
  const group=new T.Group(), positions=[],colors=[],palette=new Map();
  let seed=453912;
  const random=()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296);
  const cn=document.createElement('canvas'), dpi=detail?(inCity?4:7):2;
  cn.width=300*dpi;cn.height=200*dpi;
  const ctx=cn.getContext('2d');ctx.scale(dpi,dpi);ctx.translate(150,100);ctx.lineJoin='round';
  function paint(path,col,width=0,closed=true){
    ctx.beginPath();path.forEach(([x,z],i)=>i?ctx.lineTo(x,z):ctx.moveTo(x,z));
    if(closed)ctx.closePath();
    if(width){ctx.strokeStyle=col;ctx.lineWidth=width;ctx.stroke()}else {ctx.fillStyle=col;ctx.fill()}
  }
  function rect(x,z,w,d,c){ctx.fillStyle=c;ctx.fillRect(x-w/2,z-d/2,w,d)}
  function path(pts,w=3,c='#f2dbb0'){paint(pts,c,w,false)}
  function tri(a,b,c,color) {
    let v=palette.get(color);
    if(!v){v=new T.Color(color).toArray();palette.set(color,v)}
    positions.push(...a,...b,...c);colors.push(...v,...v,...v);
  }
  function quad(a,b,c,d,col){tri(a,b,c,col);tri(a,c,d,col)}
  const xyz=([x,z],y)=>[x,y,z];
  function loft(p,q,y,h,col,closed=true) {
    for(let i=0;i<p.length-(closed?0:1);i++){
      const j=(i+1)%p.length;
      quad(xyz(p[i],y),xyz(p[j],y),xyz(q[j],h),xyz(q[i],h),typeof col==='function'?col(i):col);
    }
  }
  function cap(p,y,col){
    const indices=T.ShapeUtils.triangulateShape(p.map(([x,z])=>new T.Vector2(x,z)),[]);
    for(const [a,b,c] of indices)tri(xyz(p[a],y),xyz(p[b],y),xyz(p[c],y),col);
  }
  function solid(p,y,h,col,lid=col){
    loft(p,p,y,y+h,col);cap(p,y+h,lid);
    if(y>0.15 && detail)cap(p,y,col);
  }
  function box(x,z,w,d,y,h,col,top=col){
    const a=x-w/2,b=z-d/2;
    const q=[[a,b],[a+w,b],[a+w,b+d],[a,b+d]];
    loft(q,q,y,y+h,col);
    quad(...q.map(pt=>xyz(pt,y+h)),top);
    if(y>.2&&detail)quad(...q.map(pt=>xyz(pt,y)),col);
  }
  function beam(a,b,w,col){
    const u=new T.Vector3(...a),v=new T.Vector3(...b);
    const dir=v.clone().sub(u).normalize();
    const nx=new T.Vector3().crossVectors(dir,Math.abs(dir.y)>.99?new T.Vector3(1,0,0):new T.Vector3(0,1,0)).normalize();
    const ny=new T.Vector3().crossVectors(dir,nx);
    const sides=[nx,ny,nx.clone().negate(),ny.clone().negate()].map(n=>n.multiplyScalar(w*.71));
    const p=sides.map(n=>n.clone().add(u).toArray()),q=sides.map(n=>n.clone().add(v).toArray());
    for(let i=0;i<4;i++)quad(p[i],p[(i+1)%4],q[(i+1)%4],q[i],col);
  }
  function rail(p,y,w,col,closed=true){
    for(let i=0;i<p.length-(closed?0:1);i++)beam(xyz(p[i],y),xyz(p[(i+1)%p.length],y),w,col);
  }
  function dome(x,z,y,w,d,h,col,n=16,rings=5,half=true) {
    let ring=oval(x,z,w,d,n),last=y;
    for(let i=1;i<=rings;i++){
      const t=i*PI/(2*rings),k=Math.max(.002,cos(t)),next=oval(x,z,w*k,d*k,n);
      const dy=y+sin(t)*h;loft(ring,next,last,dy,col);
      if(!half)loft(ring,next,2*y-last,2*y-dy,col);
      ring=next;last=dy;
    }
  }
  function tree(x,z,r=2.2,leaf){
    const green=leaf||['#467445','#618841','#316849','#7f9d45','#438060','#739a53'][Math.floor(random()*6)];
    if(!detail&&random()>.48)return;
    paint(oval(x+.3,z+.3,r*1.2,r,9),'#23432542');
    if(detail)box(x,z,r*.21,r*.21,0,r*1.54,'#76503b');
    const h=(detail?1.95:1.14)*r;
    dome(x,z,h,r,r*.92,r*1.1,green,detail?7:5,detail?2:1,false);
    if(detail&&r>2)dome(x-.42*r,z+.26*r,h+.35*r,r*.78,r*.83,r*.9,green,6,2,false);
  }
  function avenue(x,z,x2,z2,n,r=2){for(let i=0;i<n;i++){const f=i/(n-1);tree(x+(x2-x)*f,z+(z2-z)*f,r*(.9+.19*random()))}}
  function frame(x,z,w,d,h,col=clay){
    box(x,z,w,d,0,h,col,'#e7dcc7');
    if(!detail)return;
    const floors=Math.max(1,Math.floor(h/3.3));
    for(let j=0;j<floors;j++){
      const y=(j+.3)*h/floors;
      box(x,z,w+.15,d+.15,y,h/floors*.52,glass);
      box(x,z,w+.7,d+.7,y+h/floors*.56,.25,ivory);
    }
    for(const sign of [-1,1]){
      for(let i=-w/2+1;i<w/2;i+=3.6)box(x+i,z+sign*d/2,.68,.6,0,h,col);
      for(let i=-d/2+1;i<d/2;i+=3.6)box(x+sign*w/2,z+i,.6,.68,0,h,col);
    }
    box(x,z,w+.8,d+.8,h,.42,ivory);box(x,z,w-1.3,d-1.3,h+.42,.1,'#d8c3a7');
  }
  function panels(x,z,w,d,y){
    box(x,z,w,d,y,.4,'#324f65');
    if(detail){
      for(let i=1;i<w;i+=2)box(x-w/2+i,z,.09,d,y+.4,.07,'#a2c3cf');
      for(let i=1;i<d;i+=2.4)box(x,z-d/2+i,w,.09,y+.4,.07,'#a2c3cf');
    }
  }
  rect(0,0,300,200,'#a9c67e');
  const loop=rounded(0,0,290,190,11);
  paint(loop,'#d1cabb',9);paint(loop,'#717d7a',6.2);
  ctx.setLineDash([2.5,2.5]);paint(loop,'#ece5cf',.27);ctx.setLineDash([]);
  for(const side of [-1,1]){
    avenue(-124,89*side,124,89*side,36,2.45);
    avenue(138*side,-80,138*side,80,27,2);
  }
  const [siteX,,scale]=project.site;
  if(project.id==='malls')rect(0,98,14.5/scale,6,'#54595a');
  else rect(-Math.sign(siteX)*148,0,7,14.5/scale,'#54595a');
  if(detail){
    for(let i=0;i<30;i++){
      const x=-126+random()*252,z=(i%2?1:-1)*(i%3?96.4:93.6);
      box(x,z,3.3,1.4,.12,.7,i%3?'#fbf7ec':dark);box(x,z,1.74,1.26,.82,.33,glass);
    }
  }
  project.build({box,tree,avenue,beam,tri,cap,solid,loft,rail,dome,frame,panels,rect,paint,path,ctx,detail,random});
  if(detail){
    for(let i=0;i<54000;i++){
      const s=random()*.45;rect(random()*300-150,random()*200-100,s,s,random()<.5?'#1b302513':'#ffffe719');
    }
  }
  const map=new T.CanvasTexture(cn);map.colorSpace=T.SRGBColorSpace;map.anisotropy=4;
  const floor=new T.Mesh(new T.PlaneGeometry(300,200),new T.MeshLambertMaterial({map}));
  floor.rotation.x=-PI/2;floor.receiveShadow=true;group.add(floor);
  // The city already has graded ground. A second top face just below the
  // artwork competed for depth at aerial distances. Only the viewer needs a base.
  if(!inCity){
    const base=new T.Mesh(new T.BoxGeometry(300,4,200),new T.MeshLambertMaterial({color:'#c7bfa9'}));
    base.position.y=-2.15;group.add(base);
  }
  const geo=new T.BufferGeometry();
  geo.setAttribute('position',new T.Float32BufferAttribute(positions,3));
  geo.setAttribute('color',new T.Float32BufferAttribute(colors,3));geo.computeVertexNormals();
  const material=new T.MeshLambertMaterial({vertexColors:true,side:T.DoubleSide});
  const mesh=new T.Mesh(geo,material);mesh.castShadow=true;mesh.receiveShadow=true;
  group.add(mesh);return group;
}


function university({box,frame,panels,beam,paint,rect,path,tree,avenue,solid,rail,loft,cap,detail,random}){
  const lake=oval(118,1,23,45);paint(lake,'#d7c39f',6);paint(lake,water);
  rect(0,0,17,186,'#ead1ac');rect(0,-56,204,9,ivory);rect(0,3,272,9,ivory);
  for(const side of [-1,1]){
    const x=side*61;
    rect(x,0,7,174,'#edd7b4');
    for(const z of [-41,43]){
      rect(x,z,65,68,'#d9c9aa');rect(x,z,43,38,'#85ab60');
      for(const d of [-1,1]){
        frame(x,z+24*d,58,10,12); frame(x+24*d,z,10,38,12,wall);
        panels(x,z+24*d,27,6,12.56);
        if(detail)for(let i=-19;i<=19;i+=3.8)box(x+i,z+d*18.5,.9,1.1,0,10,ivory);
      }
      paint(oval(x,z,14,14),'#e7d1a8',2);
      for(let i=0;i<11;i++)tree(x+random()*22-11,z+random()*22-11,2.6+random()*1.6);
    }
    for(const a of [24,98])avenue(side*a,-77,side*a,77,19,2);
    avenue(side*14,-30,side*14,56,12,1.9);
    for(const z of [-66,65])frame(116*side,z,23,19,11,clay);
    for(let j=0;j<11;j++)tree(side*(26+random()*76),80+random()*4,2.2);
  }
  // Octagonal library with a copper lattice skylight
  const oct=r=>oval(0,-60,r,r,8);
  for(let i=0;i<5;i++)solid(oct(30-i*1.3),i*.52,.53,'#ead4b3');
  solid(oct(22),2.6,19,glass);
  for(const [x,z] of oct(22))box(x,z,3.4,3.4,2.6,20,clay);
  if(detail){
    for(let i=0;i<8;i++){
      const a=oct(22)[i],b=oct(22)[(i+1)%8];
      for(let j=1;j<7;j++)box(a[0]+(b[0]-a[0])*j/7,a[1]+(b[1]-a[1])*j/7,.65,.65,3,18,ivory);
    }
  }
  solid(oct(24),21.6,1.7,ivory);solid(oct(15),23.3,2,clay,glass);
  loft(oct(14),oct(5),25.3,28,'#69979e');cap(oct(5),28,glass);
  for(let i=0;i<8;i++){
    const [x,z]=oct(14)[i];for(const j of [-1,1]){
      const [u,v]=oct(5)[(i+8+j)%8];
      beam([x,25.6,z],[u,28.2,v],.54,wall);
    }
  }
  for(let i=0;i<=3;i++)rail(oct(14-i*3),25.6+.9*i,.66,'#bf7842');
  // Reflecting pool, entrance gate and amphitheatre
  rect(0,0,18,53,ivory);rect(0,0,12,49,'#967657');rect(0,0,10,47,water);
  for(let j=0;j<6;j++)box(0,-31+j,16,1,.05,.35*(6-j),wall,ivory);
  for(const side of [-1,1])frame(side*18,78,17,10,9);
  box(0,78,26,9,8,4,clay,ivory);
  for(let i=0;i<9;i++){
    const r=21-i*1.64;
    const p=sample(27,t=>[ -99-r*sin(t*PI),-6-r*cos(t*PI)]);
    const q=sample(27,t=>[ -99-(r+1.6)*sin(t*PI),-6-(r+1.6)*cos(t*PI)]);
    solid(p.concat(q.reverse()),0,7.2-i*.77,'#b77551',ivory);
  }
  rect(-100,-6,6,21,wall);
  box(117,2,43,6,1.25,1,'#9b6244');
  for(const z of [-.8,4.8])box(117,z,43,.34,2.25,.8,ivory);
  for(let i=-118;i<134;i+=10)tree(i,-84,3);
}

function sports({tri,loft,beam,box,frame,paint,rect,path,ctx,avenue,detail,panels}){
  rect(0,0,271,169,'#e9dabc');
  const x=-67,z=-2;
  const bowl=(inset)=>rounded(x,z,136-inset*2,168-inset*2,62-inset,detail?17:10);
  paint(bowl(4),'#b6543f');
  for(let i=0;i<8;i++)paint(bowl(18+i*1.46),'#ffe9d7',.32);
  loft(bowl(1),bowl(-1),0,19,'#b4a493');
  for(let j=0;j<12;j++){
    const k=17-j*1.4;
    loft(bowl(k),bowl(k-1.4),1.5+j*1.4,2.9+j*1.4,j%4===2?ivory:'#9a463f');
  }
  const outer=bowl(-2),inner=bowl(13),front=bowl(17),back=bowl(1);
  for(let i=0;i<outer.length;i++){
    const j=(i+1)%outer.length;
    const p=(arr,k,h)=>[arr[k][0],h,arr[k][1]];
    const h=k=>k%2?24:20;
    const a=p(outer,i,h(i)),b=p(outer,j,h(j)),c=p(inner,j,20),d=p(inner,i,20);
    loft([outer[i],outer[j]],[inner[i],inner[j]],19,20,'#8f9699',false);
    tri(a,b,d,'#f8f3e4');tri(b,c,d,'#fffdf7');
    tri(a,b,p(outer,i,19),ivory);tri(p(outer,i,19),b,p(outer,j,19),ivory);
    if(detail){
      beam(a,d,.55,ivory);beam(p(outer,i,0),a,.92,ivory);
      beam(p(front,i,1.3),p(back,i,18),.52,'#ece1ca');
    }
  }
  // Boundaries and markings are painted onto the horizontal playing surfaces.
  function court(cx,cz,w,d,color,type){
    const line=type==='tennis'?.21:.46;
    rect(cx,cz,w+3,d+3,color);rect(cx,cz,w,d,color);
    if(type==='football')for(let i=0;i<12;i++)rect(cx-w/2+w*(i+.5)/12,cz,w/12,d,i%2?'#719c39':'#659235');
    const edge=(x,y,w,d)=>{ctx.lineWidth=line;ctx.strokeStyle=white;ctx.strokeRect(x-w/2,y-d/2,w,d)};
    edge(cx,cz,w,d);
    const mark=(a,b)=>path([a,b],line,white);
    if(type==='hockey'){
      mark([cx,cz-d/2],[cx,cz+d/2]);
      for(const side of [-1,1]){
        mark([cx+side*w/4,cz-d/2],[cx+side*w/4,cz+d/2]);
        path(sample(33,t=>[cx+side*(w/2-12*sin(t*PI)),cz+12*cos(t*PI)]),line,white);
        box(cx+side*(w/2+.8),cz,1.6,5,0,2,white);
      }
    }else{
      mark([cx-w/2,cz],[cx+w/2,cz]);
      if(type==='football'){
        paint(oval(cx,cz,7,7),white,line);
        for(const side of [-1,1]){
          edge(cx,cz+side*(d/2-6),30,12);edge(cx,cz+side*(d/2-2.5),13,5);
          box(cx,cz+side*(d/2+1),7,2,0,2.1,white);
        }
      }else{
        edge(cx,cz,w*.76,d*.55);edge(cx,cz,w*.76,d);
        mark([cx,cz-d*.275],[cx,cz+d*.275]);box(cx,cz,w+.7,.13,0,.87,white);
      }
    }
  }
  court(x,z,50,80,'#63963e','football');
  court(74,-49,87,50,'#1269ac','hockey');
  for(const sign of [-1,1]){
    for(let i=0;i<5;i++)box(74,-49+sign*(29+i),87,1,0,1+i*1.2,i%2?ivory:'#d66e39');
    box(74,-49+sign*33,88,6,7,.6,white);
    for(const end of [-1,1]){
      const a=74+end*48,b=-49+sign*27;
      box(a,b,.6,.6,0,14,dark);box(a,b,5.5,1.2,14,2,ivory);
    }
  }
  for(const cx of [34,57])for(const cz of [34,63])court(cx,cz,13,21,'#27788b','tennis');
  frame(98,22,54,20,10,glass);panels(98,22,49,16,10.6);
  rect(94,56,28,41,ivory);rect(94,56,25,39,'#41c8ed');
  for(let i=-4;i<=4;i++)rect(94+i*2.5,56,.35,39,'#0a7097');
  rect(120,63,17,17,ivory);rect(120,63,15,15,'#29b6dc');
  box(120,54,5,1,0,6,ivory);box(120,56,3,5,6,.46,white);
  avenue(11,-77,11,78,20,2.5);avenue(22,0,128,0,16,2.6);avenue(72,17,72,78,10);
}


function research({frame,box,beam,rail,solid,loft,dome,paint,path,panels,avenue,tree,detail}){
  paint(oval(0,83,100,58),'#f4e0b8',9);paint(oval(0,83,100,58),'#338a94');
  const sweep=(r)=>sample(detail?55:23,t=>[r*sin((t-.5)*1.57),68-r*cos((t-.5)*1.57)]);
  path(sweep(58),5);path(sweep(144),6,'#8c928b');
  for(let j=0;j<3;j++){
    const r=73+j*21,h=10+6*j;
    const plate=(k)=>sweep(r+9+k).concat(sweep(r-9-k).reverse());
    solid(plate(0),0,h,glass);
    for(let i=3.3;i<h;i+=3.4)solid(plate(.65),i,.46,ivory);
    solid(plate(1),h,1.3,white);solid(plate(-.35),h+1.32,.35,'#81a64c');
    for(const side of [-1,1]){
      if(detail)sweep(r+side*9).forEach(([x,z])=>box(x,z,.59,.59,0,h,ivory));
      const ridge=sweep(r+side*5);
      rail(ridge,h+1.85,.8,'#3e7684',false);
    }
    for(const side of [-1,1])for(let i=0;i<3;i++){
      const a=side*(.24+.18*i);
      const pt=t=>[r*sin(t),h+2,68-r*cos(t)];
      beam(pt(a-.062),pt(a+.062),2.2,'#315373');
    }
  }
  // Central glass link, with a copper barrel vault above the stepped roofs
  frame(0,-25,20,68,26,'#ae623b');
  const arch=(z)=>sample(22,t=>[11*cos(t*PI),26+6*sin(t*PI),z]);
  for(let i=0;i<21;i++){
    const a=arch(10),b=arch(-60);
    beam(a[i],b[i],1.86,i%3?'#c88450':'#da9961');
  }
  for(let z=-57;z<=8;z+=6)if(detail){
    const pts=arch(z);for(let i=0;i<21;i++)beam(pts[i],pts[i+1],.39,ivory);
  }
  for(let i=0;i<3;i++){
    const x=-116,z=-55+i*37;
    frame(x,z,30,29,12,'#bfc7bf');panels(x+5,z,11,21,12.6);
    for(let j=-1;j<=1;j++)box(x-7,z+j*7,8,5,12.6,2.9,'#abb4b4',white);
  }
  for(let i=-2;i<=2;i++){
    const z=i*17;
    box(117,z,34,12,0,4,'#739f9c');
    for(const d of [-1,1]){
      loft([[100,z+6*d],[134,z+6*d]],[[100,z],[134,z]],4,7,'#abd4d9',false);
      for(let x=100;x<=134;x+=3.4){
        beam([x,4,z+d*6],[x,7,z],.34,white);box(x,z+d*6,.28,.28,0,4,ivory);
      }
      box(117,z+d*6,34,.42,4,.37,white);
    }
  }
  for(let i=0;i<3;i++)panels(118,54+8*i,31,6,.45);
  paint(oval(94,-70,21,16),ivory);
  solid(oval(94,-70,13,13),0,8,white);solid(oval(94,-70,13.4,13.4),8,1.3,glass);
  dome(94,-70,9.3,13,13,13,'#e3eeeb',28,9);
  for(let i=0;i<12;i++)beam([94,9.4+13*cos(i*.13),-70+13*sin(i*.13)],[94,9.4+13*cos((i+1)*.13),-70+13*sin((i+1)*.13)],1.55,glass);
  for(let i=0;i<30;i++){
    const a=i*.109;tree(-103*cos(a),81-67*sin(a),2.5);
  }
  avenue(-80,-78,-38,-78,8);avenue(-130,43,-104,74,9,3.5);avenue(73,-49,133,-49,10,1.8);
}

function garden({avenue,paint,rect,path,dome,tree,beam,box,frame,solid,loft,rail,random,detail}){
  rect(0,0,273,173,'#81a855');
  const lake=sample(80,t=>{
    const a=t*tau;return [38*cos(a)*(1+.17*sin(3*a))+4*sin(4*a),-6+72*sin(a)];
  });
  paint(lake,'#e4ce9e',9);paint(lake,'#287880');
  for(const z of [-32,37]){
    const x=z>0?6:-8;
    paint(oval(x,z,11,14),'#66894b');
    for(let i=0;i<12;i++)tree(x+random()*14-7,z+random()*17-9,3+random()*1.8);
  }
  // Meandering raised boardwalk over the central lake
  const bridge=sample(31,t=>[-53+110*t,6*cos(t*5)]);
  for(let i=0;i<30;i++){
    const [x,z]=bridge[i];box(x,z,4.2,6.5,1.7,1,'#b87848');
    if(i%4===0)box(x,z,1.2,5,0,2,wall);
  }
  for(const d of [-3,3])rail(bridge.map(([x,z])=>[x,z+d]),3.1,.44,ivory,false);
  // Formal flower ribbons and palms
  for(let i=0;i<6;i++){
    const ring=sample(106,t=>{
      const a=t*tau,r=18+4.6*i+3*sin(5*a);return [-89+r*cos(a),20+r*sin(a)];
    });
    const tone=['#e48138','#fae0ac','#c54f5c','#f0bf24','#cb5266','#ffce57'][i];
    paint(ring,tone,4);
    if(detail)ring.forEach(([x,z])=>dome(x,z,.18,1.54,1.28,.88,tone,6,2));
  }
  paint(oval(-89,20,13,13),'#ead7ac');paint(oval(-89,20,8,8),water);
  for(let i=0;i<10;i++)tree(-89+14*cos(i*.628),20+14*sin(i*.628),2.3);
  const glasshouse=(x,side)=>{
    const leaf=k=>sample(36,t=>[x+k*(13*cos(t*tau)-side*9*sin(t*tau)),-50+k*25*sin(t*tau)]);
    for(let i=0;i<6;i++){
      const a=i*PI/12,b=(i+1)*PI/12,p=leaf(cos(a)),q=leaf(cos(b));
      const h=1+16*sin(a),v=1+16*sin(b);
      loft(p,q,h,v,'#8ab9bf');rail(p,h,.52,white);
      p.forEach(([u,z],j)=>{if(j%3===0)beam([u,h,z],[q[j][0],v,q[j][1]],.54,white)});
    }
  };
  glasshouse(-105,-1);glasshouse(-74,1);
  paint(oval(90,-15,44,29),'#dacc9d');paint(oval(92,44,41,27),'#afc368');
  for(const [x,z,w,d] of [[90,-15,44,29],[92,44,41,27]]){
    const edge=oval(x,z,w,d);
    paint(edge,'#e3ce9b',8);paint(edge,'#466b59',4);rail(edge,.75,1.3,'#977f5f');
    for(let i=0;i<12;i++)tree(x+w*.78*cos(i),z+d*.77*sin(i),2.7);
  }
  paint(oval(109,-8,14,8),'#429a97');
  box(107,-33,15,7,0,4,wall,clay);
  function animal(x,z,k,colour,elephant){
    dome(x,z,1.6*k,2.5*k,1.3*k,1.4*k,colour,10,4,false);
    dome(x+2.1*k,z,1.9*k,k,k,k,colour,9,3,false);
    for(const s of [-1,1])for(const t of [-1,1])box(x+s*1.4*k,z+t*.68*k,.42*k,.4*k,0,k*1.52,colour);
    if(elephant)beam([x+2.5*k,2*k,z],[x+3.5*k,.2,z],k*.46,colour);
  }
  animal(73,-18,1.53,'#756961',true);animal(87,-8,1.45,'#76695c',true);
  for(let i=0;i<6;i++)animal(73+i*6,40+random()*10,.66,'#a7612e',false);
  for(let i=0;i<7;i++){
    const r=1-i*.14;rail(oval(92,-67,32*r,19*r,18),17*(1-r*r),.27,dark);
  }
  for(let i=0;i<16;i++){
    const a=tau*i/16;
    for(let j=0;j<6;j++){
      const v=r=>[92+32*cos(a)*r,17*(1-r*r),-67+19*sin(a)*r];
      beam(v(1-j/6),v(1-(j+1)/6),.36,ivory);
    }
  }
  for(let i=0;i<22;i++)tree(73+random()*38,-75+random()*16,2);
  for(let i=0;i<85;i++)tree(-132+random()*264,-85+random()*9,3);
  path([[-60,58],[-32,74],[20,74],[53,59]],6);
  for(const side of [-1,1])frame(18*side,78,20,9,7);
  box(0,78,27,11,7,1,ivory);avenue(-122,77,-50,77,11,3);avenue(50,77,121,77,11,3);
}

function malls({paint,rect,frame,beam,rail,box,dome,loft,solid,tree,avenue,detail}){
  rect(0,0,272,171,'#e2cfaf');
  for(let i=-2;i<=2;i++){
    const z=i*33;
    paint(oval(0,z,10,12,4),'#bc845c',1.4);
    if(i)rect(0,z,6,14,water);
  }
  for(const side of [-1,1]){
    avenue(side*16,-75,side*16,75,15,2.35);
    const x=side*76;
    const drive=oval(x,69,27,12);paint(drive,'#737675',7);paint(drive,'#fbebd7',.26);
    for(const k of [-1,0,1])tree(x+k*11,69,2.2);
  }
  // Terracotta west mall with a bronze, diamond-lattice glass gallery
  for(let i=0;i<3;i++){
    const y=7*i,w=105-13*i,d=129-10*i;
    box(-76,-10,w,d,y,7,glass);
    box(-76,-10,w+.4,d+.4,y+5,2.1,clay,ivory);
    if(detail)for(const s of [-1,1]){
      for(let k=0;k<=w;k+=4)box(-76-w/2+k,-10+s*d/2,1.1,1.1,y,6.7,clay);
      for(let k=0;k<=d;k+=4)box(-76+s*w/2,-10-d/2+k,1.1,1.1,y,6.7,clay);
    }
    if(i)for(const s of [-1,1])box(-76+s*(w/2+3.2),-10,4.8,d,y+.2,.54,'#6d984f');
  }
  for(const s of [-1,1]){
    loft([[-76+s*15,-62],[-76+s*15,42]],[[-76,-62],[-76,42]],21.2,27,'#62879a',false);
    for(let j=0;j<5;j++)for(const d of [0,1]){
      const z=-62+(j+.5)*20.8;
      beam([-76,27.3,z+(d?10.4:-10.4)],[-76+s*15,21.45,z],1.12,ivory);
    }
    for(let j=-2;j<=2;j++)box(-76+27*s,-10+20*j,14,15,21.2,.76,'#749b48');
  }
  const curve=k=>sample(detail?84:36,t=>{
    const a=t*tau;return [76+49*k*cos(a)*(1+.22*sin(a)),-10+65*k*sin(a)];
  });
  for(let j=0;j<4;j++){
    const k=1-j*.087,y=j*5.6;
    solid(curve(k),y,5.5,glass);
    solid(curve(k+.022),y+3.9,1.8,ivory,'#87ad55');
    rail(curve(k+.008),y+6,.54,white);
  }
  for(let i=0;i<7;i++){
    const p=curve(.466*cos(i*PI/14)),q=curve(.466*cos((i+1)*PI/14));
    const a=22.7+10*sin(i*PI/14),b=22.7+10*sin((i+1)*PI/14);
    loft(p,q,a,b,'#6c9eaa');rail(p,a,.44,ivory);
    p.forEach(([x,z],j)=>{if(j%4===0)beam([x,a,z],[q[j][0],b,q[j][1]],.45,ivory)});
  }
  for(const s of [-1,1]){
    box(76*s,55,32,14,9,1.1,ivory,'#c19359');
    for(const d of [-1,1])box(76*s+13*d,60,.86,.86,0,9,ivory);
  }
  box(0,-6,75,9,11,5.5,glass,'#8eb7c2');
  box(0,-6,74,10,10.5,.65,ivory);
  for(let i=-32;i<=32;i+=8){
    box(i,-6,.52,9.7,11,5.8,ivory);
    for(const s of [-1,1])beam([i,16.75,-6],[i+4,16.75,-6+s*4.5],.56,ivory);
  }
}


// Keep each new footprint clear of the roads, rail lines and river. Elevations
// blend back into the terrain over the last 40 metres outside the parcel.
function grade(ground){
  park.cutSite(ground);
  const {n,step,half,g}=ground;
  for(const {site:[x,z,k]} of projects){
    const y=ground.h(x,z);
    for(let i=0;i<n;i++)for(let j=0;j<n;j++){
      const d=Math.max(Math.abs(step*j-half-x)-150*k,Math.abs(step*i-half-z)-100*k);
      if(d<78)g[i*n+j]=y+(g[i*n+j]-y)*Math.max(0,(d-38)/40);
    }
  }
}
// West and east entrances meet the outer ring. The garden and lab campuses
// share an east-west access street across the Balangir road.
function links(ring,highway){
  return projects.map(({id,site:[x,z,k]})=>{
    if(id==='malls')return [[x,z+100*k],[x,-Math.sqrt(ring*ring-x*x)]];
    const sign=Math.sign(x);
    const target=z>1000 ? highway : Math.sqrt(ring*ring-z*z);
    return [[x-sign*150*k,z],[sign*target,z]];
  }).concat([park.entrance]);
}
// The models' faces are not all wound the same way, so their normals point in and out at random. In the city the
// sun's shadow box follows the camera and its texel size changes as the tour moves, so with normals like these the
// buildings fell in and out of their own shadow and flashed dark and light. They still cast shadows on the ground.
function calm(group){group.traverse(o=>{if(o.isMesh&&o.material?.vertexColors)o.receiveShadow=false;});}
function place(city){
  park.install(city);
  shell.installPavilion(city);
  city.approach=[];
  for(const project of projects){
    const [x,z,k]=project.site,y=city.ground.h(x,z),site=model(project,false,true);
    site.scale.setScalar(k);site.position.set(x,y+.34,z);calm(site);
    city.scene.add(site);city.reserve(x,z,k*181);
    // Load fine geometry on approach, keeping the rest of the city lightweight.
    let close,near=false;
    city.approach.push(()=>{
      near=city.camera.position.distanceToSquared(site.position)<(k*(near?790:660))**2;
      if(near&&!close){
        close=model(project,true,true);
        close.scale.copy(site.scale);close.position.copy(site.position);
        city.scene.add(close);calm(close);
        light(close,city.night||0);
      }
      site.visible=!near;
      if(close)close.visible=near;
    });
    city.labels.push({id:project.id,name:project.name[0],or:project.name[1],project,k,
      p:[x,y+71,z],cam:[x+k*58,y+222*k,z+218*k],text:project.text[0]});
    function light(group,n){
      group.traverse(obj=>{
        if(!obj.material?.emissive)return;
        obj.material.emissive.setHex(obj.material.vertexColors?0xffc585:0x4e7f92);
        obj.material.emissiveIntensity=(obj.material.vertexColors ? .095 : .032)*n;
      });
    }
    city.nightHooks.push(n=>{light(site,n);if(close)light(close,n)});
  }
}
const airport={id:'airport',short:['Airport','ବିମାନବନ୍ଦର୍'],name:['Hirakhand International Airport','ହୀରାଖଣ୍ଡ ଆନ୍ତର୍ଜାତୀୟ ବିମାନବନ୍ଦର୍'],angle:27,
  text:['Four terminals form a Saptapari motif around the train station. Switch to night to see the bronze roof lattice and taxiway lights.',
    'ଚାର୍‌ଟା ଟର୍ମିନାଲ୍ ମଝିନେ ରେଲ୍ ଷ୍ଟେସନ୍। ରାତି ଦୃଶ୍ୟନେ ଛାତ୍ ଆର୍ ରନ୍‌ୱେର୍ ଆଲୁଅ ଦେଖୁନ୍।'],
  stops:[['Terminal roof','ଟର୍ମିନାଲ୍ ଛାତ୍',-24.5,46.5,2],['Rail plaza','ରେଲ୍ ଛକ୍',0,27,2],['Runways','ରନ୍‌ୱେ',0,-65,.1]]};
const all=[...projects,airport,circuit,pavilion];
const src=p=>window.KoshalFiles[p?'/hk-'+p.id+'.webp':'/hirakhand-3d.webp'];
function view(host,p,cityModule){
  const scene=new T.Scene();
  const camera=new T.OrthographicCamera(-160,160,112,-112,1,1800);
  const renderer=new T.WebGLRenderer({antialias:true,alpha:true,powerPreference:'low-power'});
  renderer.setPixelRatio(Math.min(1.75,devicePixelRatio));
  renderer.shadowMap.enabled=true;renderer.shadowMap.type=T.PCFSoftShadowMap;
  renderer.shadowMap.autoUpdate=false;renderer.shadowMap.needsUpdate=true;
  const canvas=renderer.domElement;
  canvas.setAttribute('aria-label',p.name[0]+' · 3D');host.append(canvas);
  const sceneModel=p===airport?cityModule.airportStudy(()=>{renderer.shadowMap.needsUpdate=true;draw()}):model(p);
  scene.add(sceneModel);
  const sky=new T.HemisphereLight(0xfffbef,0xc2c6c3,1.95);
  const sun=new T.DirectionalLight(0xfff1da,2.06);
  sun.position.set(-150,300,105);sun.castShadow=true;
  sun.shadow.mapSize.set(innerWidth<600?1024:2048,innerWidth<600?1024:2048);
  Object.assign(sun.shadow.camera,{left:-194,right:194,top:194,bottom:-194,near:10,far:700});
  sun.shadow.camera.updateProjectionMatrix();sun.shadow.bias=-.00028;sun.shadow.normalBias=.16;
  const ground=new T.Mesh(new T.PlaneGeometry(1000,900),new T.ShadowMaterial({opacity:.25}));
  ground.rotation.x=-PI/2;ground.position.y=-4.1;ground.receiveShadow=true;
  scene.add(sky,sun,ground);
  const orbit=new OrbitControls(camera,canvas);orbit.minZoom=.62;orbit.maxZoom=9;
  orbit.minPolarAngle=.0001;orbit.maxPolarAngle=PI*.465;orbit.screenSpacePanning=false;
  let frame=0,disposed=false;
  function draw(){
    if(!frame&&!disposed)frame=requestAnimationFrame(()=>{frame=0;if(!disposed)renderer.render(scene,camera)});
  }
  function resize(){
    const w=host.clientWidth,h=host.clientHeight;if(!w||!h)return;
    const width=Math.max(361,236*w/h);
    Object.assign(camera,{left:-width/2,right:width/2,top:width*h/w/2,bottom:-width*h/w/2});
    camera.updateProjectionMatrix();renderer.setSize(w,h,false);draw();
  }
  function zoom(amount){
    camera.zoom=Math.max(orbit.minZoom,Math.min(orbit.maxZoom,amount*camera.zoom));camera.updateProjectionMatrix();draw();
  }
  function focus(stop,top=false){
    const terminals=p===airport&&!top&&!stop;
    const [x,z,y]=stop?stop.slice(2):terminals?[0,21,1]:[0,0,5];
    const angle=top?0:p.angle*PI/180;
    const d=top ? .1 : stop||terminals ? 349 : 288;
    orbit.target.set(x,y,z); camera.position.set(x+sin(angle)*d,y+(top?460:stop?208:terminals?264:363),z+cos(angle)*d);
    camera.zoom=terminals ? 2.62 : top ? 1.04 : stop ? 2.4 : 1;
    if(stop&&p===airport)camera.zoom=z<0?1.11:6.3;
    camera.updateProjectionMatrix();orbit.update();draw();
  }
  function night(enabled){
    host.classList.toggle('hpDark',enabled);
    sky.intensity=enabled ? .72 : 1.95;sky.color.setHex(enabled?0xa0c5ff:0xfffbef);
    sun.intensity=enabled ? .47 : 2.06;sun.color.setHex(enabled?0x96b6ff:0xfff1da);
    sceneModel.userData.night?.(enabled?1:0);draw();
  }
  function dispose(){
    disposed=true;sceneModel.userData.disposeAircraft?.();observer.disconnect();orbit.dispose();cancelAnimationFrame(frame);
    scene.traverse(o=>{
      o.geometry?.dispose();if(o.isInstancedMesh)o.dispose();
      for(const mat of [o.material].flat())if(mat){mat.map?.dispose();mat.emissiveMap?.dispose();mat.dispose()}
    });
    sun.shadow.dispose();renderer.dispose();renderer.forceContextLoss?.();canvas.remove();
  }
  const observer=new ResizeObserver(resize);
  orbit.addEventListener('change',draw);resize();observer.observe(host);focus();
  return {focus,zoom,night,dispose,resize};
}
const svgPaths={
  play:'M7 4v16l13-8Z',pause:'M8 5v14M16 5v14',prev:'M15 5l-7 7 7 7',next:'M9 5l7 7-7 7',
  tune:'M4 7h8m4 0h4M4 17h3m4 0h9M16 7a2 2 0 1 1-4 0 2 2 0 1 1 4 0ZM11 17a2 2 0 1 1-4 0 2 2 0 1 1 4 0Z',
  compass:'M22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0ZM16 8l-2 6-6 2 2-6Z',
  sun:'M12 2v2m0 16v2M2 12h2m16 0h2M5 5l1.5 1.5m11 11L19 19M5 19l1.5-1.5m11-11L19 5M17 12a5 5 0 1 1-10 0 5 5 0 1 1 10 0Z',
  plus:'M12 4v16M4 12h16',minus:'M4 12h16',home:'M3 11a9 9 0 1 1 3 8M3 4v7h7',
  expand:'M4 9V4h5m6 0h5v5m0 6v5h-5M9 20H4v-5',
  cube:'M12 2 2 7v10l10 5 10-5V7ZM2 7l10 5 10-5M12 12v10',
  up:'M4 4h16v16H4ZM9 9h6v6H9Z',
  image:'M3 3h18v18H3ZM3 16l6-6 5 5 3-3 4 4M15 7h1',
  moon:'M20 15A9 9 0 0 1 9 4a9 9 0 1 0 11 11Z',
  pin:'M12 22s8-8 8-13a8 8 0 1 0-16 0c0 5 8 13 8 13ZM15 9a3 3 0 1 1-6 0 3 3 0 1 1 6 0Z'
};
function node(tag,cls,...children){
  const item=document.createElement(tag);item.className=cls;item.append(...children);return item;
}
function btn(cls,title,icon,click,compact=false){
  const b=node('button',cls);b.type='button';b.title=title;b.setAttribute('aria-label',title);
  if(icon){
    const ns='http://www.w3.org/2000/svg',svg=document.createElementNS(ns,'svg');
    for(const [k,v] of Object.entries({viewBox:'0 0 24 24',width:17,height:17,stroke:'currentColor',fill:'none','stroke-width':1.9,'stroke-linecap':'round','stroke-linejoin':'round','aria-hidden':'true'}))svg.setAttribute(k,v);
    const path=document.createElementNS(ns,'path');path.setAttribute('d',svgPaths[icon]);svg.append(path);b.append(svg);
  }
  if(!compact)b.append(title);b.onclick=click;return b;
}
function pressed(btn,on){btn.setAttribute('aria-pressed',String(on))}

function showDetail(panel,p,mod,L,goCity){
  let engine,nightMode=false,dead=false;
  const t=(a,b)=>L?b:a;
  const viewport=node('div','hpView');
  const image=node('img','hpAerial');image.src=src(p);image.alt=p.name[L];image.hidden=true;
  const block=node('div','hpBlock',viewport,image);
  const title=node('h2','',p.name[L]);
  const type=node('small','label',t('Proposed design','ପ୍ରସ୍ତାବିତ ନକ୍ସା'));
  const head=node('div','hpHead',node('div','hpName',type,title));
  const modelBtn=btn('',t('3D model','୩ଡି ମଡେଲ୍'),'cube',()=>setMode('model'));
  const aerialBtn=btn('',t('Aerial view','ଉପରୁ ଦୃଶ୍ୟ'),'image',()=>setMode('image'));
  head.append(node('div','hpModes',modelBtn,aerialBtn));
  const zoomIn=btn('',t('Zoom in','ବଡ଼ କରୁନ୍'),'plus',()=>engine?.zoom(1.25),true);
  const zoomOut=btn('',t('Zoom out','ଛୋଟ୍ କରୁନ୍'),'minus',()=>engine?.zoom(.8),true);
  const reset=btn('',t('Reset view','ଆଘର୍ ଦୃଶ୍ୟ'),'home',()=>inspect(),true);
  const top=btn('',t('Top view','ଉପରୁ'),'up',()=>inspect(null,true));
  const night=btn('',t('Night','ରାତି'),'moon',()=>{
    nightMode=!nightMode;pressed(night,nightMode);engine?.night(nightMode);
  });
  const full=btn('hpFull',t('Full screen','ପୂରା ପରଦା'),'expand',async()=>{
    if(document.fullscreenElement){await document.exitFullscreen();return}
    if(panel.classList.contains('hpLarge')){panel.classList.remove('hpLarge');return}
    try{await panel.requestFullscreen()}catch{panel.classList.add('hpLarge')}
  },true);
  const keys=node('div','hpKeys',top,zoomIn,zoomOut,reset);
  if(p===airport){pressed(night,false);keys.prepend(night)}
  const tools=node('div','hpTools',keys,full);block.append(tools);
  const points=node('div','hpPoints');
  const places=p.stops.map(stop=>btn('hpSpot',stop[L],null,()=>inspect(stop)));
  points.append(...places);
  const message=node('span','hpInstruction');
  function inspect(stop=null,above=false){
    engine?.focus(stop,above);pressed(top,above);
    places.forEach((b,i)=>pressed(b,stop===p.stops[i]));
  }
  function setMode(next){
    const show=next==='model';
    viewport.hidden=!show;keys.hidden=points.hidden=!show;image.hidden=show;
    pressed(modelBtn,show);pressed(aerialBtn,!show);
    message.textContent=show?t('Drag to rotate · Scroll or pinch to zoom','ଘୁରାଇ ଦେଖୁନ୍ · ବଡ଼ କରି ଦେଖୁନ୍'):
      p===airport?t('Aerial rendering of the 3D model','ମଡେଲ୍‌ର ଉପରୁ ଦୃଶ୍ୟ'):t('AI aerial illustration','ଏଆଇରେ ତିଆରି ଦୃଶ୍ୟ');
    if(show)engine?.resize();
  }
  function key(e){if(e.key==='Escape')panel.classList.remove('hpLarge')}
  document.addEventListener('keydown',key);
  const toCity=btn('hpLocate',t('Show in city','ସହର୍‌ନେ ଦେଖୁନ୍'),'pin',async()=>{
    if(document.fullscreenElement)await document.exitFullscreen();
    goCity(p);
  });
  panel.append(head,block,node('div','hpFoot',points,toCity),
    node('div','hpSummary',node('p','',p.text[L]),message));
  setMode('model');inspect();
  const start=requestAnimationFrame(()=>{
    if(dead)return;
    try{engine=view(viewport,p,mod)}catch(error){
      console.warn('Hirakhand project graphics unavailable',error);
      modelBtn.disabled=true;setMode('image');
      message.textContent=t('3D unavailable on this device · Concept illustration','୩ଡି ନାଇଁ ଚାଲ୍‌ଲା · ନକ୍ସା');
    }
  });
  return ()=>{
    dead=true;cancelAnimationFrame(start);document.removeEventListener('keydown',key);
    panel.classList.remove('hpLarge');engine?.dispose();panel.replaceChildren();
  };
}

// One interactive specimen at a time. Models used in the city are packaged
// with it. The remainder of Mint's CC0 collection is requested on demand.
function openNature(stage,t,jumpTo,initial) {
  const dialog=node('dialog','hkNature'),close=btn('hnClose',t('Back to tour','ସହର୍ ବୁଲାକେ ଫିରୁନ୍'),'prev',()=>dialog.close());
  const head=node('div','hnHead',node('strong','',t('Hirakhand nature guide','ହୀରାଖଣ୍ଡର୍ ପଶୁ ଆର୍ ଗଛ')),close);
  dialog.setAttribute('aria-label',head.firstChild.textContent);
  const list=node('div','hnList'),search=node('input','hnSearch'),tabs=node('div','hnTabs');
  search.type='search';search.placeholder=t('Search by name','ନାଁ ଖୁଜୁନ୍');search.setAttribute('aria-label',search.placeholder);
  const status=node('span','hnStatus'),area=node('div','hnCanvas',status);
  status.setAttribute('role','status');
  const name=node('h3','hnName'),note=node('span','hnNote');
  const visit=btn('hnGo',t('See in sanctuary','ଆଶ୍ରୟନେ ଦେଖୁନ୍'),'next',()=>{dialog.close();jumpTo(active[0])});
  const specimen=node('section','hnSpecimen',area,node('div','hnCaption',node('div','',name,note),visit));
  const drawer=node('div','hnDrawer',tabs,search,list);
  dialog.append(head,node('div','hnBody',drawer,specimen));
  stage.append(dialog);dialog.showModal();
  let renderer,controls,watch,group,latest=0,active,category=initial,options,data;
  const scene=new T.Scene(),cam=new T.PerspectiveCamera(38,1,.02,70);
  const loader=new GLTFLoader(),sun=new T.DirectionalLight(0xfff7e5,2.2);
  sun.position.set(3,5,4);
  scene.add(sun,new T.HemisphereLight(0xffffff,0xd7c7a5,2.35));
  const draw=()=>{if(renderer&&dialog.open)renderer.render(scene,cam)};
  function dispose(model){
    if(!model)return;
    scene.remove(model);
    model.traverse(n=>{
      n.geometry?.dispose();
      if(n.material)for(const m of [].concat(n.material)){
        for(const tex of Object.values(m))if(tex?.isTexture)tex.dispose();
        m.dispose();
      }
    });
  }
  dialog.onclose=()=>{
    ++latest;watch?.disconnect();controls?.dispose();dispose(group);renderer?.dispose();renderer?.forceContextLoss();
    dialog.remove();
  };
  function reset(){
    if(!group)return;
    const distance=3.65/Math.min(1,cam.aspect);
    cam.position.set(.71*distance,.22*distance,.69*distance);
    controls.target.set(0,0,0);controls.update();draw();
  }
  function prepare(){
    if(renderer)return;
    renderer=new T.WebGLRenderer({antialias:true,alpha:true});
    renderer.setPixelRatio(Math.min(1.65,devicePixelRatio));
    area.prepend(renderer.domElement);
    controls=new OrbitControls(cam,renderer.domElement);
    controls.enablePan=false;controls.minDistance=1;controls.maxDistance=12;
    controls.addEventListener('change',draw);
    const resize=()=>{
      const w=area.clientWidth,h=area.clientHeight;if(!w||!h)return;
      renderer.setSize(w,h,false);cam.aspect=w/h;cam.updateProjectionMatrix();reset();
    };
    watch=new ResizeObserver(resize);watch.observe(area);resize();
  }
  async function show(item){
    const request=++latest;active=item;
    const [slug,label,hash]=item;
    for(const b of list.children)if(b.tagName==='BUTTON')pressed(b,b.dataset.key===slug);
    const folder=category==='animals'?'wildlife':'plants';
    visit.hidden=!!hash||folder!=='wildlife';
    name.textContent=label;
    note.textContent=t('Drag to rotate · Pinch or scroll to zoom','ଘୁମାବାର୍ ଲାଗି ଟାନୁନ୍');
    status.textContent=t('Loading 3D model…','୩ଡି ମଡେଲ୍ ଆସୁଛେ…');status.hidden=false;
    dispose(group);group=null;draw();
    const src=hash?'https://cdn.mint.gg/owned-artifacts/'+hash:
      window.KoshalModels?.[slug]||new URL('../models/'+folder+'/'+slug+'.glb',import.meta.url).href;
    try{
      prepare();
      const {scene:model}=await loader.loadAsync(src);
      if(request!==latest||!dialog.open){dispose(model);return}
      const box=new T.Box3().setFromObject(model),size=box.getSize(new T.Vector3());
      model.position.sub(box.getCenter(new T.Vector3()));
      group=new T.Group();group.add(model);group.scale.setScalar(2/Math.max(size.x,size.y,size.z));
      scene.add(group);status.hidden=true;reset();
    }catch(e){
      if(request!==latest)return;
      const link=node('a','',t('View on Mint','Mint ନେ ଦେଖୁନ୍'));
      link.href='https://mint.gg/free-3d-models/'+slug;link.target='_blank';link.rel='noopener';
      status.replaceChildren(t('Model unavailable. ','ମଡେଲ୍ ନାଇଁ ମିଲି। '),link);
    }
  }
  function filter(){
    const value=search.value.toLowerCase().trim();
    list.replaceChildren();
    for(const item of data[category]){
      const [key,label,hash]=item;
      if(!label.toLowerCase().includes(value))continue;
      const b=btn('hnItem',label,null,()=>show(item));
      b.dataset.key=key;
      if(!hash)b.append(node('small','',t('In city','ସହର୍‌ନେ')));
      pressed(b,item===active);list.append(b);
    }
    if(!list.firstChild)list.append(node('p','',t('No matching models','କିଛି ନାଇଁ ମିଲିଲା')));
    list.scrollTop=0;
  }
  function choose(key){
    category=key;search.value='';
    for(const [k,b] of Object.entries(options))pressed(b,k===key);
    filter();show(data[key][0]);
  }
  search.oninput=filter;
  search.onkeydown=e=>{if(e.key==='Enter')list.querySelector('button')?.click()};
  (async()=>{
    data=window.KoshalNature||await (await fetch(new URL('../data/hirakhand-nature.json',import.meta.url))).json();
    if(!dialog.open)return;
    options={animals:btn('hnTab',t('Animals','ପଶୁ')+' · '+data.animals.length,null,()=>choose('animals')),
      plants:btn('hnTab',t('Plants','ଗଛ')+' · '+data.plants.length,null,()=>choose('plants'))};
    tabs.append(...Object.values(options));choose(category);
  })().catch(()=>{status.textContent=t('The nature guide is unavailable.','ଗାଇଡ୍ ନାଇଁ ମିଲି।')});
  return dialog;
}

// The filmstrip, aerial pane and camera all live inside the same full-screen stage.
function tourDock({stage,shots,L,jump,playback,open}){
  const t=(en,spv)=>L?spv:en;
  const icon=(name,title,click)=>btn('htIcon',title,name,click,true);
  const settings=stage.querySelector('.hkBar'),top=stage.querySelector('.hkTop');
  const fly=stage.querySelector('.hkPrimary'),full=settings.lastElementChild;
  const lights=settings.querySelectorAll('.hkLooks button');
  const race=top.querySelector('.hkRace');
  stage.parentElement.querySelector('.hkInfoHead').append(race.cloneNode(true));
  stage.classList.add('htTour');
  const prev=icon('prev',t('Previous stop','ଆଘର୍ ଜାଗା'),()=>jump(index-1));
  const next=icon('next',t('Next stop','ଆଗର୍ ଜାଗା'),()=>jump(index+1));
  const play=icon('pause',t('Pause tour','ବୁଲା ଥାମୁନ୍'),()=>playback());
  play.classList.add('htPlay');
  const counter=node('span','htCount'),fill=node('span','htFill');
  const progress=node('div','htTrack',fill);
  const transport=node('div','htTransport',prev,play,next,counter,progress);
  const explore=btn('htPill',t('Explore','ନିଜେ ବୁଲୁନ୍'),'compass',()=>fly.click());
  const night=icon('moon',t('Night','ରାତି'),()=>lights[dark?0:2].click());
  const fullscreen=icon('expand',full.textContent,()=>full.click());
  const more=icon('tune',t('Scene settings','ସେଟିଂ'),()=>settingsOpen(settings.hidden));
  const photo=btn('htPill htPhoto',t('Aerial view','ଉପରୁ ଦୃଶ୍ୟ'),'image',()=>picture(true));
  const visit=btn('htPill htVisit',t('Open circuit','ରେସ୍ ଦେଖୁନ୍'),null,async()=>{
    const s=shots[index];
    if(s.setSite){s.setSite((s.site+1)%s.count);visitSite(index);return}
    if(document.fullscreenElement===stage)await document.exitFullscreen();
    open(s.id);
  });
  let guide=null;
  const openGuide=()=>{
    const plants=['villages','townships','garden','gardens','farms','woodland','rainforest'].includes(shots[index].id||shots[index].key);
    guide=openNature(stage,t,key=>{
      const i=shots.findIndex(s=>s.id==='safari');
      if(i<0)return;
      const s=shots[i];s.setSite(s.keys.indexOf(key));visitSite(i);
    },plants?'plants':'animals');
  };
  const nature=btn('htPill htNature',t('Nature','ପ୍ରକୃତି'),null,openGuide);
  const actions=node('div','htActions',nature,photo,night,more,fullscreen);
  function visitSite(i){
    const s=shots[i];
    jump(i);
    history.replaceState(history.state,'','#/hirakhand?stop='+s.id+'&site='+(s.site+1));
    stage.scrollIntoView({block:'center',behavior:'instant'});
  }
  function updateTools(i){
    const s=shots[i];
    photo.hidden=free||!all.some(p=>p.id===s.id);
    nature.hidden=free||!photo.hidden;
    visit.hidden=free||(!s.setSite&&s.id!=='circuit'&&s.id!=='pavilion');
    const text=s.next||(s.id==='pavilion'?t('Open pavilion','ମଣ୍ଡପ୍ ଦେଖୁନ୍'):t('Open circuit','ରେସ୍ ଦେଖୁନ୍'));
    visit.title=visit.textContent=text;visit.setAttribute('aria-label',text);
  }
  const row=node('div','htRow',transport,visit,explore);
  const rail=node('div','htRail'),dock=node('div','htDock',row,rail);
  const tag=node('small','htTag',t('Hirakhand  /  City tour','ହୀରାଖଣ୍ଡ  /  ସହର୍ ବୁଲା'));
  const hint=node('span','htHint',stage.querySelector('.hkHint').textContent);
  row.insertBefore(hint,explore);
  const overlay=node('div','htPicture');
  const image=node('img','htStill'),credit=node('small','htCredit');
  const back=btn('htPill',t('Back to tour','ସହର୍ ବୁଲାକେ ଫିରୁନ୍'),'prev',()=>picture(false));
  const detail=btn('htPill',t('View 3D model','୩ଡି ମଡେଲ୍'),'cube',async()=>{
    const id=shots[index].id;
    picture(false);
    if(document.fullscreenElement===stage)await document.exitFullscreen();
    open(id);
  });
  overlay.append(image,node('div','htPictureControls',back,credit,detail));
  overlay.hidden=true;
  overlay.setAttribute('role','dialog');
  overlay.setAttribute('aria-label',photo.title);
  rail.setAttribute('role','group');
  rail.setAttribute('aria-label',t('Featured tour stops','ସହର୍‌ର୍ ଜାଗା'));
  const stops=[];
  let index=0,free=false,dark=false;
  // One Overview tile; every other stop that isn't a featured project is listed by name under the 3D view.
  const extra=[];
  for(const [i,s] of shots.entries()){
    if(!s.id&&s.key!=="waterfront"&&s.key!=="woodland"&&s.key!=="marina")continue;
    const project=all.find(p=>p.id===s.id);
    const isCinema=s.id==='cinema';
    if(!project&&!isCinema&&i!==0){extra.push([i,s]);continue;}
    const label=isCinema?t('Cinema','ସିନେମା'):project?project.short[L]:t('Overview','ସହର୍');
    const tile=btn('htTile',label,null,()=>isCinema?visitSite(i):jump(i),true);
    const img=node('img','');img.src=isCinema?window.KoshalFiles['/hk-cinema.webp']:src(project);img.alt='';
    tile.dataset.stop=s.id;
    tile.append(img,node('span','',label));
    rail.append(tile);stops.push({i,tile});
  }
  const moreStops=[];
  if(extra.length){
    const list=node('div','htMoreList');
    for(const [i,s] of extra.sort((a,b)=>Number(!!b[1].setSite)-Number(!!a[1].setSite))){
      const b=btn('htMoreStop',s.name,'pin',()=>{if(s.setSite)visitSite(i);else{jump(i);stage.scrollIntoView({behavior:'smooth',block:'nearest'});}});
      b.dataset.stop=s.id||s.key;
      list.append(b);moreStops.push({i,tile:b});
    }
    const section=node('section','htMore',node('h2','',t('More stops on the tour','ଆହୁରି ଜାଗା')),list);
    section.setAttribute('aria-label',t('More stops on the tour','ଆହୁରି ଜାଗା'));
    stage.insertAdjacentElement('afterend',section);
  }
  // Retain the original scene controls and race link in the options panel.
  fly.hidden=full.hidden=true;
  settings.append(race);
  top.replaceChildren(tag,actions);
  stage.append(dock,overlay);
  settingsOpen(false);
  function settingsOpen(on){
    settings.hidden=!on;more.setAttribute('aria-expanded',String(on));
  }
  function picture(on){
    settingsOpen(false);
    overlay.hidden=!on;
    for(const n of [dock,top,stage.querySelector('.hkLabels')])n.inert=on;
    if(on){
      const project=all.find(p=>p.id===shots[index].id);
      image.src=src(project);image.alt=project.name[L];
      credit.textContent=project===airport||project===circuit||project===pavilion?t('3D rendering','୩ଡି ନକ୍ସା'):t('AI aerial illustration','ଏଆଇରେ ତିଆରି ଦୃଶ୍ୟ');
      back.focus({preventScroll:true});
    }else photo.focus({preventScroll:true});
  }
  function change(button,name,title){
    button.firstChild.firstChild.setAttribute('d',svgPaths[name]);
    button.setAttribute('aria-label',title);button.title=title;
  }
  function mode(touring,paused){
    free=!touring;
    const resume=free||paused;
    change(play,resume?'play':'pause',resume?t('Resume tour','ଫେର୍ ବୁଲୁନ୍'):t('Pause tour','ବୁଲା ଥାମୁନ୍'));
    const label=free?t('Resume tour','ଫେର୍ ବୁଲୁନ୍'):t('Explore','ନିଜେ ବୁଲୁନ୍');
    change(explore,free?'play':'compass',label);
    explore.lastChild.textContent=label;
    tag.textContent=free?t('Hirakhand  /  Free exploration','ହୀରାଖଣ୍ଡ  /  ନିଜେ ବୁଲୁନ୍'):
      t('Hirakhand  /  City tour','ହୀରାଖଣ୍ଡ  /  ସହର୍ ବୁଲା');
    updateTools(index);
    for(const {i,tile} of stops.concat(moreStops))pressed(tile,!free&&i===index);
  }
  function shot(i){
    index=i;
    counter.textContent=String(i+1).padStart(2,'0')+' / '+shots.length;
    updateTools(i);
    for(const item of moreStops)pressed(item.tile,item.i===i);
    for(const item of stops){
      const on=item.i===i;
      pressed(item.tile,on);
      if(on){
        const left=item.tile.offsetLeft-(rail.clientWidth-item.tile.offsetWidth)/2;
        rail.scrollLeft=Math.max(0,left);
      }
    }
  }
  stage.addEventListener('focusout',e=>{
    if(!settings.hidden&&e.relatedTarget&&!stage.contains(e.relatedTarget))settingsOpen(false);
  });
  stage.addEventListener('pointerdown',e=>{
    if(!settings.contains(e.target)&&!more.contains(e.target))settingsOpen(false);
  });
  stage.addEventListener('keydown',e=>{
    if(e.key==='Escape'){
      if(!overlay.hidden)picture(false);
      else if(!settings.hidden){settingsOpen(false);more.focus()}
    }
    if(overlay.hidden&&e.target.closest('.htDock')&&(e.key==='ArrowLeft'||e.key==='ArrowRight')){
      e.preventDefault();jump(index+(e.key==='ArrowLeft'?-1:1));
    }
  });
  return {mode,shot,dispose(){guide?.close()},get covered(){return !overlay.hidden||!!guide?.open},
    frame(fraction,evening){
      fill.style.transform='scaleX('+fraction+')';
      if(dark!==evening){
        dark=evening;
        change(night,dark?'sun':'moon',dark?t('Day','ଦିନ୍'):t('Night','ରାତି'));
      }
    }
  };
}

function showPavilion(panel,p,mod,L,goCity){
  const t=(en,spv)=>L?spv:en;
  const back=btn('hpLocate',t('Back to city tour','ସହର୍ ବୁଲାକେ ଫିରୁନ୍'),'prev',async()=>{
    if(document.fullscreenElement===panel)await document.exitFullscreen();
    goCity(p);
  });
  const full=btn('hpCircuitFull',t('Full screen','ପୂରା ପରଦା'),'expand',async()=>{
    if(document.fullscreenElement){await document.exitFullscreen();return}
    if(panel.classList.contains('hpLarge')){panel.classList.remove('hpLarge');return}
    try{await panel.requestFullscreen()}catch{panel.classList.add('hpLarge')}
  },true);
  const header=node('div','hpHead',
    node('div','hpName',node('small','label',t('Assembly gardens','ବିଧାନସଭା ବଗିଚା')),node('h2','',p.name[L])),
    node('div','hpModes',back,full));
  const canvas=node('div','hsStage'),bar=node('div','hsBar'),places=node('div','hsViews');
  const loading=node('div','hsStatus',t('Opening pavilion…','ମଣ୍ଡପ୍ ଖୁଲୁଛେ…'));
  canvas.append(loading);
  panel.classList.add('hpRacing','hsPavilion');
  panel.append(header,canvas,places,bar);
  let view;
  const escape=e=>{if(e.key==='Escape')panel.classList.remove('hpLarge')};
  document.addEventListener('keydown',escape);
  const start=requestAnimationFrame(()=>{
    try{
      let saved;
      try{saved=localStorage.getItem('koshal-hk-quality')}catch{}
      const low=saved==='low'||matchMedia('(pointer:coarse)').matches||canvas.clientWidth<740;
      view=shell.mountShellPavilion(canvas,{quality:low?'low':'medium'});
      const choices=[];
      const setCamera=key=>choices.forEach(b=>pressed(b,b.dataset.view===key));
      const labels=['ଉପରୁ ଦୃଶ୍ୟ','କାଚର୍ ଦୁଆର୍','ପଛର୍ ବନ୍ଧ','ଟ୍ରାମ୍ ରାସ୍ତା','ମଣ୍ଡପ୍ ଚଉକ୍'];
      Object.entries(view.presets).forEach(([key,item],i)=>{
        const b=btn('hpSpot',t(item.label,labels[i]),null,()=>{view.flyTo(key);setCamera(key)});
        b.dataset.view=key;
        choices.push(b);places.append(b);
      });
      setCamera('aerial');
      canvas.addEventListener('pointerdown',()=>setCamera(null));
      function menu(label,keys,names,value,apply){
        const select=node('select','');
        select.setAttribute('aria-label',label);
        keys.forEach((key,i)=>select.append(new Option(names[i],key,false,key===value)));
        select.onchange=()=>apply(select.value);
        bar.append(node('label','',node('span','',label),select));
      }
      menu(t('Light','ଆଲୁଅ'),view.lightingPresets,L?['ସକାଲ୍','ସଞ୍ଜ୍','ରାତି']:['Morning','Sunset','Night'],view.state.lighting,view.setLighting);
      menu(t('Quality','ଗ୍ରାଫିକ୍ସ'),['low','medium','high'],L?['କମ୍','ମଝିଆ','ଅଧିକ']:['Low','Medium','High'],view.state.quality,view.setQuality);
      const pause=btn('hsPause',t('Pause','ଥାମୁନ୍'),'pause',()=>{
        view.setPaused(!view.state.paused);
        const title=view.state.paused?t('Resume','ଚଲାଉନ୍'):t('Pause','ଥାମୁନ୍');
        pause.title=title;pause.setAttribute('aria-label',title);pause.lastChild.textContent=title;
        pause.querySelector('path').setAttribute('d',svgPaths[view.state.paused?'play':'pause']);
      });
      bar.append(pause);
      if(matchMedia('(prefers-reduced-motion: reduce)').matches)pause.click();
    }catch(error){
      console.warn('Pavilion viewer unavailable',error);
      const img=node('img','hpAerial');img.src=src(p);img.alt=p.name[L];
      canvas.replaceChildren(img);
      places.replaceChildren(node('p','hpFoot',t('3D unavailable. Showing the pavilion at sunset.','ସଞ୍ଜର୍ ମଣ୍ଡପ୍ ଛବି।')));
    }
  });
  return ()=>{
    cancelAnimationFrame(start);view?.dispose();document.removeEventListener('keydown',escape);
    panel.classList.remove('hsPavilion','hpRacing','hpLarge');panel.replaceChildren();
  };
}


function showCircuit(panel,p,mod,L,goCity){
  const header=node('div','hpHead',
    node('div','hpName',node('small','label',L?'ପ୍ରସ୍ତାବିତ ଖେଲ୍ ଜାଗା':'Proposed motorsport park'),
      node('h2','',p.name[L])));
  const wrap=node('div','hpCircuit');
  const back=btn('hpLocate',L?'ସହର୍ ବୁଲାକେ ଫିରୁନ୍':'Back to city tour','prev',async()=>{
    if(document.fullscreenElement===panel)await document.exitFullscreen();
    goCity(p);
  });
  const full=btn('hpCircuitFull',L?'ପୂରା ପରଦା':'Full screen','expand',async()=>{
    if(document.fullscreenElement){await document.exitFullscreen();return}
    if(panel.classList.contains('hpLarge')){panel.classList.remove('hpLarge');return}
    try{await panel.requestFullscreen()}catch{panel.classList.add('hpLarge')}
  },true);
  header.append(node('div','hpModes',back,full));
  panel.append(header,wrap);
  panel.classList.add('hpRacing');
  let cleanup;
  const escape=e=>{if(e.key==='Escape')panel.classList.remove('hpLarge')};
  document.addEventListener('keydown',escape);
  const start=requestAnimationFrame(()=>{
    try{cleanup=park.mountCircuit(wrap)}
    catch(error){
      console.warn('Circuit viewer unavailable',error);
      const fallback=node('img','hpAerial');
      fallback.src=src(circuit);fallback.alt=p.name[L];
      wrap.replaceWith(node('div','hpBlock',fallback));
      panel.append(node('p','hpFoot',L?'୩ଡି ନାଇଁ ଚାଲ୍‌ଲା · ନକ୍ସା':'3D is unavailable on this device. Showing the circuit from above.'));
    }
  });
  return ()=>{
    cancelAnimationFrame(start);cleanup?.();document.removeEventListener('keydown',escape);
    panel.classList.remove('hpRacing','hpLarge');panel.replaceChildren();
  };
}

export function mount(root,mod,L){
  const cityHost=node('div','hpCity'),panel=node('section','hpDetail');
  const tabs=node('div','hpStrip'),options=[null,...all];
  tabs.setAttribute('role','group');tabs.setAttribute('aria-label',L?'ସହର୍‌ର୍ ଜାଗା':'Explore Hirakhand City');
  const params=new URLSearchParams(location.hash.split('?')[1]);
  let city,clear,selected,alive=true,pending=null,fly;
  const buttons=options.map((p,i)=>{
    const title=p?p.short[L]:(L?'ସହର୍':'City tour');
    const button=btn('hpTile',title,null,()=>select(p),true);
    const img=node('img','');img.src=src(p);img.alt='';
    button.append(img,node('span','',title));
    if(p)button.dataset.site=p.id;
    tabs.append(button);return button;
  });
  let inTour=true;
  function fallback(){inTour=false;tabs.hidden=false}
  function ready(fn,data,playStop){
    inTour=true;if(!selected)tabs.hidden=true;
    fly=(id)=>{
      if(id==='circuit'||id==='pavilion'){playStop(id);return}
      const target=data.labels.find(l=>l.id===id);
      if(target)fn(target,true);
    };
    if(pending){fly(pending);pending=null}
  }
  function open(id){
    select(all.find(p=>p.id===id));(id==='circuit'||id==='pavilion'?panel:tabs).scrollIntoView({block:'start',behavior:'instant'});
  }
  function select(p,update=true,locate=false){
    if(!alive)return;
    if(p===selected&&!locate)return;
    clear?.();clear=null;
    selected=p;buttons.forEach((button,i)=>pressed(button,options[i]===p));
    if(update){
      if(locate&&selected===null&&(pending==='circuit'||pending==='pavilion')){
        params.set('stop',pending);params.delete('site');
      }
      if(p)params.set('project',p.id);else params.delete('project');
      const qs=params.toString();
      history.replaceState(history.state,'','#/hirakhand'+(qs?'?'+qs:''));
    }
    panel.hidden=!p;cityHost.hidden=!!p;tabs.hidden=!p&&inTour;
    if(p){
      const show=p===pavilion?showPavilion:p===circuit?showCircuit:showDetail;
      clear=show(panel,p,mod,L,site=>{
        pending=site.id;select(null,true,true);
        if(fly&&pending){fly(pending);pending=null}
      });
    }else if(!city){
      city=mod.mountCity(cityHost,{lang:L,projects:{place,grade,ready,open,tourDock,fallback,links}});
    }
  }
  root.replaceChildren(tabs,cityHost,panel);
  select(all.find(p=>p.id===params.get('project'))||null,false);
  if(selected===circuit||selected===pavilion)panel.scrollIntoView({block:'start',behavior:'instant'});
  return {destroy(){alive=false;clear?.();city?.destroy();root.replaceChildren()}};
}
