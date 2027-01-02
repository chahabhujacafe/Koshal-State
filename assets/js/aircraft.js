// The two regional jets use the same mesh with independent paint and transforms.
import * as THREE from 'three';
import {GLTFLoader} from 'three/addons/GLTFLoader.js';

export const fleet=[
  ['jumbo-wide-body-airliner','#0051ac',71],
  ['red-passenger-airliner','#d81629',44],
  ['regional-jet-airliner','#008361',34],
  ['commercial-passenger-airliner','#ed6312',49],
  ['regional-jet-airliner','#7027b5',34],
  ['air-ambulance-helicopter','#ffc820',19]
].map(([file,color,length],i)=>({file,color,length,name:'Air '+(i+1),key:'air'+(i+1)}));

export function aircraftLibrary(onLoad=()=>{},roster=fleet){
  const loader=new GLTFLoader(),assets=new Map(),materials=new Map(),resources=new Set();
  let closed=false;
  const keep=o=>{if(closed)o.dispose();else resources.add(o);return o};
  async function read(file){
    const url=window.KoshalGIS?.[file]||new URL('../models/gis/'+file+'.glb',import.meta.url).href;
    const {scene}=await loader.loadAsync(url);
    const source=scene.getObjectByProperty('isMesh',true);
    const g=keep(source.geometry),m=keep(source.material);
    for(const t of Object.values(m))if(t?.isTexture)keep(t);
    g.computeBoundingBox();
    const bb=g.boundingBox,center=bb.getCenter(new THREE.Vector3()),size=bb.getSize(new THREE.Vector3());
    let blades;
    if(file==='air-ambulance-helicopter'){
      // The supplied rotor is part of the single indexed mesh. Separate the
      // blade faces above the hub, leaving the rear stabilizer on the tail.
      const p=g.attributes.position,rotor=[],body=[],ix=g.index.array;
      const above=i=>p.getY(i)>.365&&p.getZ(i)>-.22;
      for(let j=0;j<ix.length;j+=3){
        const a=ix[j],b=ix[j+1],c=ix[j+2];
        (above(a)&&above(b)&&above(c)?rotor:body).push(a,b,c);
      }
      blades=keep(g.clone().setIndex(rotor));g.setIndex(body);
      blades.translate(0,0,-.214);
    }
    return {g,m,blades,center,size};
  }
  function mount(parent,i,length,fallback){
    const {file,color,name}=roster[i];
    if(!assets.has(file))assets.set(file,read(file));
    parent.name=name;
    parent.userData.length=length;
    assets.get(file).then(({g,m,blades,center,size})=>{
      if(closed||!parent.parent)return;
      let paint=materials.get(i);
      if(!paint){
        paint=keep(m.clone());paint.metalness=.12;paint.roughness=.65;
        const canvas=document.createElement('canvas');
        canvas.width=1024;canvas.height=256;
        const ctx=canvas.getContext('2d');
        ctx.font='italic 900 220px Arial';ctx.textAlign='center';
        ctx.fillText(name,512,205,980);
        const title=keep(new THREE.CanvasTexture(canvas));
        paint.onBeforeCompile=shader=>{
          shader.uniforms.titleMap={value:title};
          shader.uniforms.livery={value:new THREE.Color(color)};
          shader.uniforms.typeID={value:i};
          shader.vertexShader='varying vec3 localAir;\n'+shader.vertexShader.replace('#include <begin_vertex>',
            '#include <begin_vertex>\nlocalAir=position;');
          shader.fragmentShader='uniform sampler2D titleMap;uniform vec3 livery;uniform int typeID;varying vec3 localAir;\n'+shader.fragmentShader.replace('#include <map_fragment>',`
            #include <map_fragment>
            vec3 c=diffuseColor.rgb;
            float light=max(c.r,max(c.g,c.b));
            float x=abs(localAir.x),z=localAir.z;
            float y=localAir.y+((typeID==2||typeID==4)?.04:.115);
            float mask=smoothstep(.08,.36,light);
            vec3 enamel=livery*(.34+.82*light);
            float chroma=light-min(c.r,min(c.g,c.b));
            bool heli=typeID>=5;
            vec3 ivory=vec3(1.,.95,.82),ink=vec3(.025,.027,.046);
            vec3 accent=typeID==0?vec3(.02,.68,.97):vec3(1.,.57,.065);
            float edge=y+.029-.093*smoothstep(.14,.87,-z);
            if(heli){
              float rescue=smoothstep(.03,.18,c.r-max(c.b,c.g));
              diffuseColor.rgb=mix(c,enamel,rescue);
              if(typeID==6)diffuseColor.rgb=mix(c,livery*(.5+light),max(rescue,mask));
              edge=localAir.y+.183;
            }else{
              vec3 pearl=mix(c,vec3(.64,.69,.74)*(.48+.45*light),smoothstep(.04,.24,chroma));
              float sweep=-z+y*.78;
              float coat=smoothstep(.54,.56,sweep);
              if(typeID==0)coat=max(coat,1.-smoothstep(-.012,.0,edge));
              if(typeID==1)coat=1.-smoothstep(.68,.70,z+y*.44);
              if(typeID==2)coat=max(coat,1.-smoothstep(-.04,-.033,edge));
              if(typeID==3)coat=max(coat,smoothstep(.0,.009,edge)*step(z,.72));
              if(typeID==4)coat=max(coat,1.-smoothstep(-.01,0.,edge-.075*smoothstep(.0,.6,-z)));
              vec3 body=mix(pearl,enamel,coat);
              float sash=abs(-z-y*.65-.56);
              body=mix(body,accent,step(.095,y)*(1.-smoothstep(.016,.023,sash)));
              body=mix(body,ivory,step(.095,y)*(1.-smoothstep(.004,.009,abs(sash-.04))));
              body=mix(pearl,body,1.-smoothstep(.113,.151,x));
              if(x>.76)body=enamel;
              diffuseColor.rgb=mix(c,body,mask);
            }
            // Single Saptapari-inspired band with alternating checks and stepped diamonds.
            float h=heli?.019:.015;
            float d=abs(edge)/h;
            if(x<(heli?.23:.126)&&z> (heli?-.06:-.67)&&z<(heli?.74:.795)){
              vec2 cell=vec2(z,edge+h)/(2.*h);
              float check=mod(floor(cell.x),2.);
              float diamond=dot(abs((floor(fract(cell)*9.)+.5)/9.-.5),vec2(1.));
              vec3 thread=mix(ink,ivory,abs(check-(1.-step(.33,diamond))));
              if(d>.78)thread=accent;
              float fade=1.-smoothstep(.001,.012,fwidth(z));
              diffuseColor.rgb=mix(diffuseColor.rgb,mix(livery,thread,fade),mask*(1.-smoothstep(.94,1.13,d)));
            }
            float u=-sign(localAir.x)*(z-(heli?.052:.47))/(heli?.41:.49)+.5;
            float v=(heli?(localAir.y+.125)/.102:(y-.046)/.129)+.5;
            if(u>0.&&u<1.&&v>0.&&v<1.&&x<(heli?.24:.14)){
              vec3 letters=typeID==6?ivory:heli?ink:((typeID==1||typeID==3)?vec3(1.):livery*.76);
              diffuseColor.rgb=mix(diffuseColor.rgb,letters,texture2D(titleMap,vec2(u,v)).a);
            }
          `);
        };
        materials.set(i,paint);
      }
      const model=new THREE.Group(),body=new THREE.Mesh(g,paint);
      model.scale.setScalar(length/size.z);
      body.position.set(-center.x,-g.boundingBox.min.y,-center.z);
      body.castShadow=true;body.userData.shared=true;model.add(body);
      if(blades){
        const rotor=new THREE.Mesh(blades,i===6?keep(new THREE.MeshStandardMaterial({color:0x21252b,roughness:.58})):m);
        rotor.position.copy(body.position);rotor.position.z+=.214;
        rotor.userData.shared=true;model.add(rotor);parent.userData.rotor=rotor;
      }
      if(fallback)fallback.visible=false;parent.add(model);parent.userData.loaded=true;onLoad();
    }).catch(err=>console.warn('Aircraft unavailable',name,err));
  }
  return {mount,dispose(){closed=true;resources.forEach(o=>o.dispose());resources.clear();assets.clear();materials.clear()}};
}
