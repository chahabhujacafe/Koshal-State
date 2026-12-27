/* Proposed campus plans. The institution names, programmes, district shapes and
 * town anchors come from the portal. Each plan has its own set of landmarks.
 * Coordinates are percentages of the aerial illustration, not ground surveys. */
(function () {
  'use strict';
  const base = new URL('.', document.currentScript.src || location.href);
  const plans = [
    ['central', 'Hirakhand City', 'Central University', [
      ['Central library',50,17,'dome','A reading room under the dome, with archives for the history and languages of Koshal.'],
      ['Humanities wing',15,31,'hall','Seminar rooms for literature, history and translation.'],
      ['Public policy school',85,31,'hall','Studios for local government, planning and public finance.'],
      ['University green',50,47,'garden','The central lawn links the two teaching wings to the library.'],
      ['Main gate',50,76,'gate','A visitor entrance on the ceremonial avenue.']
    ]],
    ['iiser', 'Hirakhand City', 'IISER', [
      ['Science centre',52,62,'glass','Shared lecture theatres and undergraduate laboratories.'],
      ['Materials labs',31,25,'lab','Facilities for chemistry, microscopy and materials science.'],
      ['Planetarium',81,15,'dome','A digital sky theatre for astronomy classes and school visits.'],
      ['Solar field',15,50,'solar','A working field for energy measurement and photovoltaic research.'],
      ['Life sciences',85,42,'lab','Research suites for cell biology and environmental science.']
    ]],
    ['iit', 'Balangir', 'IIT', [
      ['Engineering hall',49,60,'brick','Studios for engineering design, manufacturing and mobility.'],
      ['Workshop sheds',12,32,'shed','Machine tools, fabrication bays and spaces to test prototypes.'],
      ['Clock tower',49,32,'tower','A meeting point on the central walking route.'],
      ['Athletics ground',80,32,'track','An outdoor running track surrounding a team sports field.'],
      ['Research block',49,13,'brick','Graduate laboratories facing the central lawn.']
    ]],
    ['aiims', 'Sonepur', 'AIIMS', [
      ['Teaching hospital',51,19,'hospital','Inpatient departments and supervised clinical teaching.'],
      ['Outpatient wing',46,35,'glass','A curved public entrance for consultations and diagnostics.'],
      ['Nursing college',14,56,'lab','Skills laboratories, classrooms and a simulation ward.'],
      ['Emergency entrance',87,38,'gate','A separate arrival point for ambulances.'],
      ['Healing garden',78,66,'pond','A shaded garden for patients, families and staff.']
    ]],
    ['suk-bhawanipatna','Bhawanipatna','State University',[
      ['Agriculture hall',51,21,'hall','Teaching spaces for dryland crops, food science and nutrition.'],
      ['Greenhouses',24,60,'greenhouse','Controlled trials for heat and water stress in crops.'],
      ['Field plots',76,52,'farm','Side-by-side trials of millets, pulses and oilseeds.'],
      ['Farm workshop',88,61,'shed','Practical training in farm machinery and maintenance.'],
      ['South gate',50,79,'gate','The arrival point for field visits and farmer workshops.']
    ]],
    ['suk-sonepur','Sonepur','State University',[
      ['Language centre',46,19,'hall','Sambalpuri literature, translation and oral history collections.'],
      ['Design studios',20,46,'hall','Workspaces for pattern drawing and design with local artisans.'],
      ['Amphitheatre',48,51,'arena','An open-air setting for performances and public readings.'],
      ['Handloom school',73,51,'hall','Training in yarn preparation, tying and weaving.'],
      ['Student commons',33,68,'hall','A courtyard meeting point near the main entrance.']
    ]],
    ['suk-sambalpur','Sambalpur','State University',[
      ['Water research hall',28,19,'glass','Laboratories for hydrology, reservoir studies and water quality.'],
      ['Education wing',59,27,'lab','Classrooms and demonstration spaces for teacher training.'],
      ['Fountain court',41,40,'garden','An accessible garden at the heart of the teaching precinct.'],
      ['Lakeside library',34,61,'glass','A resource collection for schools and river basin studies.'],
      ['Field pavilion',82,56,'pavilion','The footbridge leads to a waterside observation point.']
    ]],
    ['suk-rourkela','Rourkela','State University',[
      ['Computing centre',43,18,'glass','Shared computing suites for engineering and applied computing.'],
      ['Embedded systems lab',14,27,'lab','Test benches for sensors, electronics and control systems.'],
      ['Robotics court',49,43,'garden','An outdoor demonstration area for student robotics projects.'],
      ['Industry studio',73,66,'glass','A space for design reviews and collaborative engineering.'],
      ['Project workshops',23,57,'lab','Fabrication and prototyping rooms linked to teaching blocks.']
    ]],
    ['mining','Jharsuguda','Koshal Institute of Mining',[
      ['Mine safety institute',48,51,'brick','Classrooms and practical rescue training for mine engineers.'],
      ['Training headframe',52,22,'tower','A training structure for lifting systems and shaft safety.'],
      ['Engineering workshops',20,29,'shed','Equipment maintenance, ventilation and rescue exercises.'],
      ['Training pit',82,15,'pit','A stepped demonstration site for slope stability and restoration.'],
      ['Health laboratory',86,47,'lab','Dust exposure and occupational health monitoring.']
    ]],
    ['fisheries','Boudh','Mahanadi Fisheries',[
      ['Fisheries college',35,27,'lab','Teaching in inland fisheries, aquatic health and conservation.'],
      ['Research jetty',79,13,'pier','Access for river monitoring and water sampling.'],
      ['Hatchery',26,63,'shed','Rearing tanks and training for local fish cooperatives.'],
      ['Aquaculture ponds',71,68,'ponds','Pond trials for stocking, water quality and sustainable feeds.'],
      ['Ecology lab',82,38,'lab','Microscope benches and freshwater specimen collections.']
    ]],
    ['textile','Sonepur','Koshal Textile',[
      ['Textile gallery',59,15,'hall','Exhibitions of Bandha work and the history of handloom design.'],
      ['Weaving halls',18,32,'shed','Daylit studios with looms for workshops and teaching.'],
      ['Ikat courtyard',56,39,'garden','A woven diamond pattern translated into paving and planting.'],
      ['Dyeing yard',43,74,'cloth','Outdoor drying frames for practical dye and pattern classes.'],
      ['Fibre laboratory',83,65,'brick','Testing facilities for fibres, yarn and fabric durability.']
    ]],
    ['forest','Deogarh','Koshal Forest',[
      ['Forestry school',37,38,'lodge','A timber teaching hall for forestry and watershed studies.'],
      ['Lookout tower',75,14,'tower','Observation of tree canopy, wildlife and fire conditions.'],
      ['Teaching nursery',83,66,'greenhouse','Propagation of native seedlings for restoration trials.'],
      ['Forest pond',54,77,'pond','Monitoring water retention and wetland biodiversity.'],
      ['Field residences',20,20,'lodge','Accommodation for students and visiting field researchers.']
    ]],
    ['rice','Bargarh','Rice & Soil',[
      ['Rice research hall',52,21,'brick','Researchers and farmers compare rice varieties and crop performance.'],
      ['Soil laboratory',16,49,'lab','Testing soil structure, fertility and moisture.'],
      ['Trial paddies',42,73,'farm','Irrigated plots for water-saving rice trials.'],
      ['Solar pump',84,70,'solar','A demonstration of low-energy irrigation.'],
      ['Training court',65,37,'garden','A meeting space for extension classes and seasonal field days.']
    ]],
    ['dryland','Nuapada','Dryland Farming',[
      ['Dryland institute',48,30,'brick','Field research on rain-fed agriculture and drought resilience.'],
      ['Seed bank',15,49,'silos','Storage for local seed varieties and germination trials.'],
      ['Water reservoir',87,55,'pond','A catchment for measuring runoff and seasonal water budgets.'],
      ['Millet trials',46,75,'farm','Test plots for comparing millet and pulse rotations.'],
      ['Energy lab',72,18,'solar','A solar-powered research building for farm energy trials.']
    ]],
    ['wildlife','Athmallik','River & Wildlife',[
      ['Field station',25,50,'lodge','Field teams record riverbank erosion and wildlife crossings.'],
      ['Canopy tower',66,13,'tower','An elevated viewing point for wildlife counts.'],
      ['Research cabins',73,31,'lodge','Workspaces for seasonal habitat and bird surveys.'],
      ['River landing',76,82,'pier','Access for small research boats and water sampling.'],
      ['Boardwalk',65,59,'pavilion','A raised walk across the slope to the riverbank.']
    ]]
  ];
  function build(ctx) {
    return plans.map(([id,town,prefix,points],idx)=>{
      const uni=ctx.universities.find(([n,t])=>t===town && n.startsWith(prefix));
      const centre=ctx.labs.find(([t,n])=>t===town&&n.startsWith(prefix));
      const d=ctx.districts.find(d=>d.towns.some(t=>t[0]===town));
      return {id,town,points,idx,name:uni?uni[0]:centre[1],brief:uni?uni[2]:centre[3],
        district:d?d.slug:'capital',region:d?d.name:'Capital region',research:!uni,
        node:ctx.nodes[town],href:'#/campuses?site='+id};
    });
  }
  const langs=['English','ସମ୍ବଲପୁରୀ'];
  const heading=['Koshal universities','କୋଶଲର୍ ବିଶ୍ୱବିଦ୍ୟାଳୟ'];
  const networkTitle=['Campuses across Koshal','କୋଶଲ୍ ଭରି କ୍ୟାମ୍ପସ୍'];
  const names=['Central University','IISER Koshal','IIT Balangir','AIIMS Sonepur','SUK Bhawanipatna','SUK Sonepur','SUK Sambalpur','SUK Rourkela','Mining & Mine Safety','Fisheries University','Textile University','Forest University','Rice & Soil Centre','Dryland Farming Institute','River & Wildlife Centre'];
  const assets=n=>window.KoshalFiles['/campus-'+n+'.webp']||'assets/img/campus-'+n+'.webp';
  const path={
    plus:'M5 12h14M12 5v14',minus:'M5 12h14',reset:'M3 11a9 9 0 1 1 3 7M3 4v7h7',
    expand:'M9 4H4v5M15 4h5v5M9 20H4v-5M15 20h5v-5',close:'M5 5l14 14M19 5 5 19',
    pin:'M12 22s8-8 8-13a8 8 0 1 0-16 0c0 5 8 13 8 13ZM15 9a3 3 0 1 1-6 0 3 3 0 0 1 6 0Z',
    map:'M3 6l6-3 6 3 6-3v15l-6 3-6-3-6 3ZM9 3v15M15 6v15',
    eye:'M2 12Q12 -3 22 12Q12 27 2 12ZM15 12a3 3 0 1 1-6 0 3 3 0 0 1 6 0Z',
    cube:'M12 2 2 7v10l10 5 10-5V7ZM2 7l10 5 10-5M12 12v10',
    prev:'M15 5l-7 7 7 7',next:'M9 5l7 7-7 7',down:'M5 9l7 7 7-7',
    camera:'M3 6h4l2-3h6l2 3h4v14H3ZM16 13a4 4 0 1 1-8 0 4 4 0 1 1 8 0',
    school:'M2 8l10-5 10 5-10 5ZM6 10v7q6 5 12 0v-7M22 8v8'
  };
  function el(tag,cls,text){
    const n=document.createElement(tag); if(cls)n.className=cls;
    if(text!=null)n.textContent=text;
    return n;
  }
  function svg(tag,attrs){
    const n=document.createElementNS('http://www.w3.org/2000/svg',tag);
    for(const [k,v] of Object.entries(attrs))n.setAttribute(k,v);return n;
  }
  function icon(id){
    const i=svg('svg',{viewBox:'0 0 24 24',fill:'none',stroke:'currentColor','stroke-width':1.9,'stroke-linecap':'round','stroke-linejoin':'round',width:18,height:18,'aria-hidden':true});
    i.append(svg('path',{d:path[id]}));return i;
  }
  function button(cls,id,label,fn,word){
    const b=el('button',cls);b.type='button';b.title=label;b.setAttribute('aria-label',label);
    if(id)b.append(icon(id));if(word)b.append(document.createTextNode(word));b.addEventListener('click',fn);return b;
  }
  function link(cls,href,label,id){
    const n=el('a',cls);n.href=href;if(id)n.append(icon(id));if(label)n.append(document.createTextNode(label));return n;
  }
  function image(idx,cls){
    const n=el('span','kuPhoto '+cls);
    n.style.backgroundImage='url("'+assets(Math.floor(idx/4))+'")';
    n.style.backgroundPosition=(idx%2?'99.6%':'0.4%')+' '+(idx%4>=2?'99.6%':'0.4%');
    return n;
  }
  function preview(root,ctx,sites,L,area){
    const list=sites.filter(p=>p.district===area);
    const band=el('section','kuBand');
    const top=el('div','kuBetween');
    const headingBox=el('div');
    headingBox.append(el('div','label',L?'ପ୍ରସ୍ତାବିତ କ୍ୟାମ୍ପସ୍':'Proposed campus maps'),
      el('h2','',area==='capital'?'Hirakhand City':list[0].town));
    top.append(headingBox,link('kuOutline','#/campuses?view=map',networkTitle[L],'map'));
    const cards=el('div','kuCards');
    list.forEach(p=>{
      const a=link('kuCard',p.href), text=el('div','kuCardText');
      const cta=el('span','kuCTA',L?'କ୍ୟାମ୍ପସ୍ ଦେଖୁନ୍':'Explore campus');cta.prepend(icon('cube'));
      text.append(el('small','',p.research?(L?'ଗବେଷଣା କେନ୍ଦ୍ର':'Research centre'):p.region),el('h3','',p.name),el('p','',p.brief),cta);
      a.append(image(p.idx,'kuThumbnail'),text);cards.append(a);
    });
    band.append(top,cards);root.append(band);gallery(root,L,area);
  }
  function teaser(root,L){
    const hero=link('kuTeaser','#/campuses');
    const text=el('div');text.append(el('div','label',L?'କ୍ୟାମ୍ପସ୍ ନକ୍ସା':'Interactive campus maps'),el('h2','',heading[L]),
      el('p','',L?'୧୨ଟା କ୍ୟାମ୍ପସ୍ ଆର୍ ୩ଟା ଗବେଷଣା କେନ୍ଦ୍ର':'Explore 12 campuses and 3 research centres across all eleven districts.'));
    const t=el('span','kuOutline',L?'କ୍ୟାମ୍ପସ୍ ଦେଖୁନ୍':'Explore in 3D');t.prepend(icon('cube'));
    text.append(t);hero.append(image(15,'kuScenic'),text);root.append(hero);
  }

  // Label offsets avoid overlap around the capital and the Sonepur river corridor.
  const offsets={'Hirakhand City':[-39,-20], Sonepur:[0,76], Boudh:[66,-49], Athmallik:[59,55], Nuapada:[8,91], Balangir:[-46,72], Bargarh:[-45,-12], Rourkela:[-26,-66], Sambalpur:[49,39], Jharsuguda:[-44,-30], Deogarh:[43,-28], Bhawanipatna:[48,19]};
  function network(root,ctx,proposals,L,chosen,existing=false) {
    const sites=existing?colleges.map(c=>({...c,node:c.town==='Basantpur'?{x:466.4,y:354.2}:ctx.nodes[c.town]})):proposals;
    const host=el('div','kuMapHost');root.append(host);
    function showPhotos(on){
      const previous=host.querySelector('.kuSelect')?.value;
      const fragment=document.createDocumentFragment();
      network(fragment,ctx,proposals,L,previous,on);
      const next=fragment.firstChild;
      host.replaceWith(next);
      next.querySelector('.kuSwitch [aria-pressed=true]').focus({preventScroll:true});
    }
    const switcher=el('div','kuLang kuSwitch');
    for(const [i,txt] of (L?['ପ୍ରସ୍ତାବିତ ଜାଗା','ଆଏଜ୍‌ର୍ କ୍ୟାମ୍ପସ୍']:['Proposed sites','Existing campuses']).entries()){
      const change=button('',null,txt,()=>{if(Boolean(i)!==existing)showPhotos(Boolean(i))},txt);
      change.setAttribute('aria-pressed',Boolean(i)===existing);switcher.append(change);
    }
    const box=el('section','kuNetwork'+(existing?' kuPresent':'')), map=el('div','kuState'), aside=el('div','kuChoices');
    const drawing=svg('svg',{viewBox:'-90 -16 1110 1080',role:'group','aria-label':'Campus locations by town'});
    const groups=[...new Set(sites.map(p=>p.town))].sort();
    const pins=new Map(),shapes=new Map();
    const defs=svg('defs',{}),mask=svg('clipPath',{id:'kuStateMask'});
    const fill=svg('g',{class:'kuAreas'});
    ctx.districts.forEach(d=>{
      const shape=svg('path',{d:d.path,'data-area':d.slug});
      mask.append(svg('path',{d:d.path})); fill.append(shape);shapes.set(d.slug,shape);
      const place=sites.find(x=>x.district===d.slug);
      shape.addEventListener('click',()=>{if(place)select(place.town);else location.hash='/districts/'+d.slug});
    });
    defs.append(mask);
    drawing.append(defs,svg('image',{href:window.KoshalFiles['/relief.webp'],x:-67,y:-6,width:1050,height:1072,preserveAspectRatio:'none','clip-path':'url(#kuStateMask)'}),fill);
    for (const points of ctx.rivers) drawing.append(svg('polyline',{points,fill:'none',stroke:'#357f9e','stroke-width':4,'pointer-events':'none','clip-path':'url(#kuStateMask)'}));
    groups.forEach(town=>{
      const entries=sites.filter(x=>x.town===town);
      const p=entries[0],{x,y}=p.node,[dx,dy]=offsets[town]||{Burla:[-48,-15],Basantpur:[48,21],Sundargarh:[-45,40]}[town];
      // Leader lines keep the markers apart while the dots stay on the towns.
      const [mx,my]=town==='Burla'?[-47,-30]:town==='Basantpur'?[42,34]:[0,0];
      if(mx||my){
        drawing.append(svg('path',{d:'M'+x+','+y+'l'+mx+','+my,stroke:'#0c423e','stroke-width':3}),
          svg('circle',{cx:x,cy:y,r:7,fill:'#0c423e',stroke:'white','stroke-width':2}));
      }
      const g=svg('g',{class:'kuTown'+(p.research?' kuResearch':''),transform:'translate('+(x+mx)+' '+(y+my)+')',tabindex:0,role:'button','aria-label':town+' · '+entries.map(p=>p.name).join(', ')});
      const text=svg('text',{x:dx,y:dy,'text-anchor':Math.abs(dx)<30?'middle':dx<0?'end':'start','dominant-baseline':'middle'});
      text.textContent=town;
      g.append(svg('path',{d:'M0,0L'+(dx*.77)+','+(dy*.77),stroke:'#44635a','stroke-width':2.5}),
        svg('circle',{r:39,fill:'transparent'}),svg('circle',{class:'kuPin',r:21}),text);
      if(entries.length>1){
        const counter=svg('text',{x:0,y:2,class:'kuCounter','text-anchor':'middle','dominant-baseline':'middle'});
        counter.textContent=entries.length;g.append(counter);
      }else g.append(svg('circle',{r:6,fill:'white'}));
      g.addEventListener('click',()=>select(town));
      g.addEventListener('keydown',e=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();select(town)}});
      pins.set(town,g);drawing.append(g);
    });
    const legend=el('div','kuKey');
    legend.append(el('span','',L?'ଶିକ୍ଷା କ୍ୟାମ୍ପସ୍':'University or institute'),el('span','',L?'ଗବେଷଣା କେନ୍ଦ୍ର':'Research centre'));
    if(existing)legend.replaceChildren(el('span','',L?'ଆଏଜ୍‌ର୍ କ୍ୟାମ୍ପସ୍':'Existing campus locations'));
    map.append(drawing,legend);
    const drop=el('select','kuSelect');
    drop.setAttribute('aria-label',L?'ଜାଗା ବାଛୁନ୍':'Choose a campus town');
    groups.forEach(town=>drop.add(new Option(town,town)));
    const info=el('div','kuList');info.setAttribute('aria-live','polite');
    const label=el('div','label',L?'୧୧ ଜିଲ୍ଲା · ୧୫ଟା ଜାଗା':'11 districts · 15 sites');
    if(existing)label.textContent=L?'୪ ଜିଲ୍ଲା · ୯ଟା ଅନୁଷ୍ଠାନ':'4 districts · 9 institutions';
    aside.append(switcher,label,el('h2','',networkTitle[L]),el('p','',existing?
      (L?'ଫଟୁ ଦେଖ୍‌ବାର୍ ଲାଗି ସହର୍ ବାଛୁନ୍।':'Choose a town to see campus photos. Pins show the general area. Open a photo for directions and sources.'):L?'ନକ୍ସାନେ ସହର୍ ବାଛୁନ୍। ଚିହ୍ନ ସହର୍‌କେ ଦେଖାସି, ଜମିର୍ ଠିକ୍ ଜାଗାକେ ନାଇଁ।':'Choose a town to see its proposed campuses. Pins mark towns. Campus sites have not been surveyed.'),drop,info);
    function select(town){
      const current=sites.filter(p=>p.town===town);if(!current.length)return;
      const p=current[0];
      drop.value=town;
      pins.forEach((n,key)=>n.setAttribute('aria-pressed',key===town));
      shapes.forEach((n,key)=>n.classList.toggle('kuSelected',key===p.district));
      info.replaceChildren();
      current.forEach(site=>{
        const a=link('kuRow',site.href);
        const text=el('div');
        if(existing){
          text.append(el('strong','',site.name),el('span','',site.detail));
          const thumbnail=el('span','kuMini kuCollegeFrame');thumbnail.append(campusPhoto(site,''));
          a.append(thumbnail,text,icon('camera'));info.append(a);return;
        }
        text.append(el('strong','',site.name),el('span','',site.research?(L?'ଗବେଷଣା କେନ୍ଦ୍ର':'Research centre'):(L?'କ୍ୟାମ୍ପସ୍ ଦେଖୁନ୍':'Explore campus')));
        a.append(image(site.idx,'kuMini'),text,icon('cube'));info.append(a);
      });
      info.append(link('kuLocal',existing?'#/districts/'+p.district:'#'+p.node.href,p.district==='capital'?'Hirakhand City · Capital plan':p.region+' district','pin'));
    }
    drop.onchange=()=>select(drop.value);
    select(groups.includes(chosen)?chosen:existing?'Burla':'Hirakhand City');
    const quick=el('div','kuQuick');
    quick.append(link('kuLocal','#/geomap?layer=campuses',L?'୩ଡି ନକ୍ସା':'3D terrain','cube'),
      link('kuLocal','#/campuses?view=existing',directoryTitle[L],'camera'));
    aside.append(quick);box.append(map,aside);host.append(box);
  }
  function aerial(stage,p,select){
    const picture=image(p.idx,'kuScene');
    picture.setAttribute('role','img');picture.setAttribute('aria-label',p.name+' · illustrated aerial concept');
    const viewport=el('div','kuViewport');
    const layer=el('div','kuMarkers');const markers=p.points.map(([title,x,y],i)=>{
      const b=button('kuMarker',null,title,()=>select(i),i+1);
      b.setAttribute('aria-pressed','false');layer.append(b);return b;
    });
    viewport.append(picture,layer);stage.append(viewport);
    let zoom=1,dx=0,dy=0,active=-1;
    function paint(){
      const w=viewport.clientWidth,h=viewport.clientHeight;
      const limit=(x,span)=>Math.max(-span,Math.min(span,x));
      dx=limit(dx,w*(zoom-1)/2);dy=limit(dy,h*(zoom-1)/2);
      picture.style.transform='translate('+dx+'px,'+dy+'px) scale('+zoom+')';
      markers.forEach((m,i)=>{
        const a=p.points[i];
        m.style.left=(w/2+dx+(a[1]/100-.5)*w*zoom)+'px';
        m.style.top=(h/2+dy+(a[2]/100-.5)*h*zoom)+'px';
        m.setAttribute('aria-pressed',active===i);
      });
    }
    function focus(i){
      active=i;zoom=i===-1?1:1.64;
      dx=i===-1?0:(.5-p.points[i][1]/100)*viewport.clientWidth*zoom;
      dy=i===-1?0:(.5-p.points[i][2]/100)*viewport.clientHeight*zoom;
      paint();
    }
    function magnify(f,x=0,y=0){
      const z=Math.min(3.5,Math.max(1,zoom*f));
      dx=x-(x-dx)*z/zoom;dy=y-(y-dy)*z/zoom;zoom=z;paint();
    }
    const touches=new Map();
    function distance(){const [a,b]=[...touches.values()];return Math.hypot(a.x-b.x,a.y-b.y)}
    viewport.onpointerdown=e=>{
      if(e.target.closest('button')||e.button!==0)return;
      viewport.setPointerCapture(e.pointerId);touches.set(e.pointerId,{x:e.clientX,y:e.clientY});
      viewport.classList.add('kuDragging');
    };
    viewport.onpointermove=e=>{
      const prev=touches.get(e.pointerId);if(!prev)return;
      const dist=touches.size===2?distance():0;
      touches.set(e.pointerId,{x:e.clientX,y:e.clientY});
      if(dist){magnify(distance()/dist)}
      else {dx+=e.clientX-prev.x;dy+=e.clientY-prev.y;paint()}
    };
    viewport.onpointercancel=viewport.onlostpointercapture=viewport.onpointerup=e=>{
      touches.delete(e.pointerId);if(!touches.size)viewport.classList.remove('kuDragging');
    };
    viewport.ondblclick=e=>{if(!e.target.closest('button'))magnify(1.5,e.offsetX-viewport.clientWidth/2,e.offsetY-viewport.clientHeight/2)};
    viewport.addEventListener('wheel',e=>{
      if(!e.ctrlKey&&!e.metaKey)return;
      e.preventDefault();const b=viewport.getBoundingClientRect();
      magnify(Math.exp(-e.deltaY*.008),e.clientX-b.left-b.width/2,e.clientY-b.top-b.height/2);
    },{passive:false});
    const observer=new ResizeObserver(paint);observer.observe(viewport);paint();
    return {focus,zoom:magnify,destroy(){observer.disconnect();viewport.remove()}};
  }
  function viewer(root,p,sites,L){
    const wrap=el('section','kuViewer'),bar=el('div','kuBetween kuBar');
    const picker=el('label','kuPick'),drop=el('select','kuSelect');
    drop.setAttribute('aria-label',L?'କ୍ୟାମ୍ପସ୍ ବାଛୁନ୍':'Select a campus');
    for(const research of [false,true]){
      const group=el('optgroup');group.label=research?'Research centres':'Universities & institutes';
      for(const site of sites.filter(item=>item.research===research))group.append(new Option(site.name+' · '+site.town,site.id,false,p.id===site.id));
      drop.append(group);
    }
    drop.onchange=()=>{location.hash=sites.find(q=>q.id===drop.value).href};
    picker.append(icon('school'),drop,icon('down'));
    const pager=el('div','kuPager');
    for(const step of [-1,1]){
      const q=sites[(sites.indexOf(p)+step+sites.length)%sites.length];
      const a=link('kuTool',q.href,'',step<0?'prev':'next');
      a.title=q.name+' · '+q.town;a.setAttribute('aria-label',(step<0?'Previous':'Next')+' campus · '+q.town);
      pager.append(a);
    }
    bar.append(picker,pager);
    const content=el('div','kuContent'),frame=el('div','kuFrame'),stage=el('div','kuStage');
    frame.append(stage);
    const panel=el('div','kuPanel'),title=el('h2','',p.name);
    const district=link('kuLocal','#'+p.node.href,p.town+(p.district==='capital'?' · Capital region':p.town!==p.region?' · '+p.region+' district':' district'),'pin');
    const stops=el('div','kuStops'),description=el('p','kuDescription',p.brief);
    description.setAttribute('aria-live','polite');
    panel.append(district,title,description,stops);
    const modes=el('div','kuModes'),tools=el('div','kuTools');
    const air=button('',null,'Aerial view',()=>mode(false),L?'ଉପରୁ':'Aerial');
    const model=button('','cube','3D model',()=>mode(true),'3D');
    modes.append(air,model);
    let engine,serial=0,active=-1,visible=true,alive=true;
    const buttons=p.points.map(([name],i)=>{
      const b=button('kuStop',null,name,()=>choose(i));
      b.append(el('span','',i+1),el('strong','',name));stops.append(b);return b;
    });
    function choose(i,force=false){
      active=(i===active&&!force)?-1:i;
      buttons.forEach((b,k)=>b.setAttribute('aria-pressed',active===k));
      description.textContent=active<0?p.brief:p.points[active][4];
      if(engine)engine.focus(active);
    }
    choose(-1);
    const toggler=button('kuTool','eye','Show or hide markers',()=>{
      visible=!visible;stage.classList.toggle('kuHidden',!visible);toggler.setAttribute('aria-pressed',visible);
    });
    toggler.setAttribute('aria-pressed','true');
    const fullscreen=button('kuTool','expand','Expand campus map',()=>{
      if(document.fullscreenElement)document.exitFullscreen();
      else if(wrap.classList.contains('kuExpanded'))enlarge(false);
      else if(wrap.requestFullscreen)wrap.requestFullscreen().catch(()=>enlarge(true));
      else enlarge(true);
    });
    function enlarge(on){
      wrap.classList.toggle('kuExpanded',on);
      document.documentElement.classList.toggle('kuNoScroll',on);
      fullscreen.replaceChildren(icon(on?'close':'expand'));
      fullscreen.setAttribute('aria-label',on?'Close expanded map':'Expand campus map');
    }
    const sync=()=>enlarge(document.fullscreenElement===wrap);
    const esc=e=>{if(e.key==='Escape'&&!document.fullscreenElement&&wrap.classList.contains('kuExpanded'))enlarge(false)};
    document.addEventListener('fullscreenchange',sync);
    document.addEventListener('keydown',esc);
    tools.append(button('kuTool','plus','Zoom in',()=>engine?.zoom(1.25)),button('kuTool','minus','Zoom out',()=>engine?.zoom(.8)),
      button('kuTool','reset','Reset campus view',()=>choose(-1)),toggler,fullscreen);
    const note=el('div','kuHint');frame.append(modes,tools,note);
    async function mode(three){
      const n=++serial;
      if(engine)engine.destroy();engine=null;stage.replaceChildren();
      model.setAttribute('aria-pressed',three);air.setAttribute('aria-pressed',!three);
      note.textContent=three?(L?'ଘୁରାଇ ଦେଖୁନ୍':'Drag to orbit · Pinch to zoom'):(L?'ନମ୍ବର୍ ବାଛୁନ୍':'Select a marker · Pinch to zoom');
      if(three){
        stage.append(el('div','kuLoading','Loading 3D model…'));
        try {
          const module=await import(window.KoshalCampusURL||new URL('campus3d.js',base).href);
          if(!alive||serial!==n)return;
          stage.replaceChildren();
          engine=module.mount(stage,p,choose);
        }catch(error){
          if(!alive||serial!==n)return;
          mode(false);note.textContent='3D unavailable · Aerial view';return;
        }
      } else engine=aerial(stage,p,choose);
      if(active!==-1)engine.focus(active);
    }
    content.append(frame,panel);wrap.append(bar,content);
    const caption=el('div','kuCaption');
    caption.append(el('small','',L?'ଇଟା ପ୍ରସ୍ତାବିତ ନକ୍ସା। ଫଟୁ ଆର୍ କୋଠାର୍ ଜାଗା କଳ୍ପନା ହେଇଛେ।':'Concept map · AI aerial illustration and schematic 3D model. Buildings and paths are illustrative.'),
      link('kuLocal',p.research?'#/research?town='+encodeURIComponent(p.town):'#/education?town='+encodeURIComponent(p.town),p.research?'Research plan':'Education plan','school'));
    wrap.append(caption);root.append(wrap);mode(false);
    return ()=>{
      alive=false;engine?.destroy();document.removeEventListener('fullscreenchange',sync);document.removeEventListener('keydown',esc);enlarge(false);
    };
  }
  const photoCredits={
    "w0-3": [
        "Rocky 734",
        "https://commons.wikimedia.org/wiki/File:%E0%AC%B8%E0%AC%AE%E0%AD%8D%E0%AC%AC%E0%AC%B2%E0%AC%AA%E0%AD%81%E0%AC%B0_%E0%AC%AC%E0%AC%BF%E0%AC%B6%E0%AD%8D%E0%AC%B5%E0%AC%AC%E0%AC%BF%E0%AC%A6%E0%AD%8D%E0%AD%9F%E0%AC%BE%E0%AC%B3%E0%AD%9F.jpg",
        "4.0"
    ],
    "mmc": [
        "Maa Manikeshwari University",
        "https://kalahandiuniversity.ac.in/university-campuses/",
        ""
    ],
    "w3-9": [
        "ArnabSaha",
        "https://commons.wikimedia.org/wiki/File:IIM_Sambalpur_New_Campus_2.jpg",
        "4.0"
    ],
    "w4-5": [
        "Utkarshsingh.1992",
        "https://commons.wikimedia.org/wiki/File:The_Institute%27s_Main_Building.jpg",
        "3.0"
    ],
    "w5-5": [
        "Theblackpearl1289",
        "https://commons.wikimedia.org/wiki/File:Veer_Surendra_Sai_Medical_College_OPD_block.jpg",
        "3.0"
    ],
    "bb2": [
        "Bhima Bhoi Medical College & Hospital",
        "https://bbmchbalangir.odisha.gov.in/",
        ""
    ],
    "srn": [
        "Kalinga TV",
        "https://kalingatv.com/odisha/govt-medical-college-in-kalahandi-gets-nmc-approval/",
        ""
    ],
    "esg": [
        "Edufever",
        "https://www.edufever.com/government-medical-college-sundargarh/",
        ""
    ],
    "eht2": [
        "Edufever",
        "https://www.edufever.com/hi-tech-medical-college-and-hospital-rourkela/",
        ""
    ]
};
  // Existing institutions are a separate catalogue from the proposals above.
  // Town anchors on the regional map are approximate. Check the institution's
  // own directions for individual buildings and hospital entrances.
  const colleges=[
    ['sambalpur-university','Sambalpur University','Sambalpur','Burla','Jyoti Vihar','The entrance to Sambalpur University at Jyoti Vihar, Burla.','https://www.suniv.ac.in/','w0-3'],
    ['kalahandi-university','Maa Manikeshwari University','Kalahandi','Bhawanipatna','Formerly Kalahandi University','The main campus at Manikya Vihar in Bhawanipatna. The university also has a campus at Karlapada.','https://kalahandiuniversity.ac.in/university-campuses/','mmc'],
    ['iim-sambalpur','IIM Sambalpur','Sambalpur','Basantpur','Indian Institute of Management Sambalpur','The management institute’s permanent campus at Basantpur near Goshala, photographed in 2023.','https://iimsambalpur.ac.in/','w3-9'],
    ['nit-rourkela','NIT Rourkela','Sundargarh','Rourkela','National Institute of Technology Rourkela','The main building at NIT Rourkela, home to engineering, science and technology programmes.','https://www.nitrkl.ac.in/','w4-5'],
    ['vimsar','VIMSAR','Sambalpur','Burla','Veer Surendra Sai Institute of Medical Sciences and Research','An archival view of the outpatient block at the teaching hospital in Burla, taken in 2010.','https://vimsar.ac.in/','w5-5',true],
    ['bbmch','Bhima Bhoi Medical College & Hospital','Balangir','Balangir','BBMCH','A view of the Balangir campus. Students study medicine here and train in the associated teaching hospital.','https://bbmchbalangir.odisha.gov.in/','bb2',true],
    ['srmmch','Saheed Rendo Majhi Medical College & Hospital','Kalahandi','Bhawanipatna','SRMMCH','An aerial view of the medical college complex in Bhawanipatna, published in 2023.','https://srmmch.odisha.gov.in/','srn',true],
    ['gmch','Government Medical College & Hospital','Sundargarh','Sundargarh','GMCH Sundargarh','The government medical college in Sundargarh town serves the district alongside the medical college in Rourkela.','https://gmchsng.odisha.gov.in/','esg',true],
    ['hi-tech','Hi-Tech Medical College & Hospital','Sundargarh','Rourkela','HMCH Rourkela','The hospital façade at Hi-Tech Medical College on the RGH campus near Hanuman Vatika.','https://www.hi-techmedicalrkl.org/','eht2',true]
  ].map(([id,name,region,town,detail,caption,url,key,medical=false])=>{
    const [credit,source,license]=photoCredits[key];
    return {id,name,town,region,district:region.toLowerCase(),detail,caption,url,credit,source,license,medical,
      src:window.KoshalFiles['/college-'+id+'.webp'],href:'#/campuses?view=existing&college='+id};
  });
  const directoryTitle=['Campus photographs','କ୍ୟାମ୍ପସ୍‌ର୍ ଫଟୁ'];
  function external(cls,href,title,icon){
    const a=link(cls,href,title,icon);a.target='_blank';a.rel='noopener noreferrer';return a;
  }
  function campusPhoto(c,cls){
    const img=el('img',cls);img.src=c.src;img.alt=c.caption;img.dataset.site=c.id;img.loading='lazy';img.decoding='async';return img;
  }
  function photoCredit(c,L){
    const credit=el('small','kuCredit',L?'ଫଟୁ · ':'Photo · ');
    credit.append(external('',c.source,c.credit));
    if(c.license)credit.append(' · ',external('','https://creativecommons.org/licenses/by-sa/'+c.license+'/','CC BY-SA '+c.license));
    return credit;
  }
  function gallery(root,L,area,selected){
    const list=colleges.filter(c=>!area||c.district===area);
    if(!list.length)return;
    const section=el('section','kuGallery'),bar=el('div','kuBetween'),intro=el('div');
    intro.append(el('div','label',L?'ଚାଲୁଥିବା ଅନୁଷ୍ଠାନ':'Existing institutions'),
      el('h2','',area?(L?'କ୍ୟାମ୍ପସ୍‌ର୍ ଫଟୁ':list[0].region+' campuses'):directoryTitle[L]));
    const grid=el('div','kuGalleryGrid');
    const dialog=el('dialog','kuDetail');
    dialog.setAttribute('aria-labelledby','kuCollegeName');
    dialog.addEventListener('click',e=>{if(e.target===dialog)dialog.close()});
    function detail(c){
      const figure=el('div','kuDetailPhoto kuCollegeFrame'),about=el('div','kuDetailText'),wrapper=el('div','kuDetailContent');
      const close=button('kuTool','close',L?'ବନ୍ଦ କରୁନ୍':'Close photograph',()=>dialog.close());
      const img=campusPhoto(c,'');img.loading='eager';figure.append(img,close);
      const title=el('h2','',c.name);title.id='kuCollegeName';
      const district=link('kuLocal','#/districts/'+c.district,c.town+' · '+c.region+' '+(L?'ଜିଲ୍ଲା':'district'),'pin');
      district.onclick=()=>dialog.close();
      const actions=el('div','kuPhotoActions');
      actions.append(external('kuOutline',c.url,L?'ଅନୁଷ୍ଠାନର୍ ୱେବସାଇଟ୍':'Institution website','school'),
        external('kuOutline','https://www.google.com/maps/search/?api=1&query='+encodeURIComponent(c.name+' '+c.town+' '+c.region+' India'),L?'ନକ୍ସାନେ ଦେଖୁନ୍':'Find on map','map'));
      about.append(district,title,el('strong','',c.detail),el('p','',c.caption),actions,photoCredit(c,L));
      wrapper.append(figure,about);dialog.replaceChildren(wrapper);dialog.showModal();
    }
    const cards=list.map(c=>{
      const article=el('article','kuCollege'),open=button('kuOpen',null,c.name,()=>detail(c));
      const frame=el('span','kuCollegeFrame'),text=el('span','kuCollegeText');
      frame.append(campusPhoto(c,''),icon('expand'));
      const type=c.medical?(L?'ଡାକ୍ତରୀ କଲେଜ୍':'Medical college'):(L?'ଉଚ୍ଚ ଶିକ୍ଷା':'Higher education');
      text.append(el('span','kuKind',c.town+' · '+type),el('strong','',c.name),el('span','kuAlias',c.detail));
      open.append(frame,text);
      const bottom=el('div','kuCollegeBottom');
      bottom.append(photoCredit(c,L),link('kuLocal','#/districts/'+c.district,c.region,'pin'));
      article.append(open,bottom);grid.append(article);return article;
    });
    bar.append(intro);
    if(area)bar.append(link('kuOutline','#/campuses?view=existing',L?'ସବୁ ଫଟୁ':'All campus photos','camera'));
    else{
      const filters=el('div','kuFilters');
      const type=el('select','kuSelect'),district=el('select','kuSelect');
      type.setAttribute('aria-label',L?'ଅନୁଷ୍ଠାନର୍ ପ୍ରକାର୍':'Filter by institution type');
      district.setAttribute('aria-label',L?'ଜିଲ୍ଲା ବାଛୁନ୍':'Filter by district');
      type.add(new Option(L?'ସବୁ ଅନୁଷ୍ଠାନ':'All institutions','all'));
      type.add(new Option(L?'ବିଶ୍ୱବିଦ୍ୟାଳୟ ଆର୍ ଇନ୍‌ଷ୍ଟିଚ୍ୟୁଟ୍':'Universities & institutes','university'));
      type.add(new Option(L?'ଡାକ୍ତରୀ କଲେଜ୍':'Medical colleges','mbbs'));
      district.add(new Option(L?'ସବୁ ଜିଲ୍ଲା':'All districts','all'));
      [...new Set(list.map(c=>c.region))].sort().forEach(name=>district.add(new Option(name,name)));
      const empty=el('p','kuEmpty',L?'ଇ ବାଛ୍‌ନାନେ କିଛି ନାଇଁ।':'No matching photos. Select a different district or institution type.');
      empty.hidden=true;empty.setAttribute('role','status');grid.append(empty);
      type.onchange=district.onchange=()=>{
        cards.forEach((card,i)=>{
          const c=list[i];
          card.hidden=(type.value!=='all'&&c.medical!==(type.value==='mbbs'))||(district.value!=='all'&&c.region!==district.value);
        });
        empty.hidden=cards.some(card=>!card.hidden);
      };
      filters.append(type,district);bar.append(filters);
    }
    section.append(bar,grid,dialog);root.append(section);
    const target=list.find(c=>c.id===selected);
    if(target)detail(target);
  }

  // The six towns in the photo directory use town centres. Basantpur has no
  // node in the original settlement list, so project it onto the same grid.
  function townGroups(){
    const pins=new Map();
    function add(town,name,href,real){
      if(!pins.has(town))pins.set(town,[]);
      pins.get(town).push({name,href,real});
    }
    plans.forEach(([id,town],i)=>add(town,names[i],'#/campuses?site='+id,false));
    colleges.forEach(c=>add(c.town,c.name,c.href,true));
    return pins;
  }


  function mount(root,ctx,zone,area,L){
    const sites=build(ctx);
    const params=new URLSearchParams(location.hash.split('?')[1]||'');
    const p=sites.find(item=>item.id===params.get('site'))||sites[0];
    let stop;
    root.replaceChildren();
    if(zone==='campuses'){
      const map=params.get('view')==='map';
      const head=el('div','kuBetween kuHeader'),sw=el('div','kuLang');
      const title=el('h1','',heading[L]);
      const crumb=link('kuLocal','#/education',L?'ଶିକ୍ଷା ଯୋଜନା':'Education plan','school');
      const group=el('div');group.append(crumb,title);
      langs.forEach((label,i)=>{
        const b=button('',null,label,()=>{
          try{localStorage.setItem('koshal-copy.historyLanguage',i?'spv':'en')}catch{}
          params.set('lang',i?'spv':'en');location.hash='/campuses?'+params;
        },label);
        b.lang=i?'spv-Orya':'en';b.setAttribute('aria-pressed',L===i);sw.append(b);
      });
      head.append(group,sw);root.append(head);document.title=heading[L]+' | Koshal';
      const photos=params.get('view')==='existing';
      const tabs=el('nav','kuTabs');tabs.setAttribute('aria-label','University directory');
      for(const [href,label,id,active] of [
        ['#/campuses?site='+p.id,L?'ପ୍ରସ୍ତାବିତ ନକ୍ସା':'Proposed campuses','cube',!map&&!photos],
        ['#/campuses?view=map&site='+p.id,L?'ଜିଲ୍ଲା ନକ୍ସା':'District map','map',map],
        ['#/campuses?view=existing',L?'ଆଏଜ୍‌ର୍ କ୍ୟାମ୍ପସ୍':'Existing campuses','camera',photos]
      ]){
        const tab=link('kuLocal',href,label,id);if(active)tab.setAttribute('aria-current','page');tabs.append(tab);
      }
      root.append(tabs);
      if(photos)gallery(root,L,null,params.get('college'));
      else if(map)network(root,ctx,sites,L,p.town,params.get('layer')==='existing');
      else {stop=viewer(root,p,sites,L);gallery(root,L,p.district)}
    }else if(zone==='edu'){
      network(root,ctx,sites,L,sites.find(s=>s.town===area)?.town);
      gallery(root,L);
      // A separate page, so it is left out of the single-file copy.
      if(location.protocol!=='file:')root.append(link('kuDistrictLink','videos/central-institutes/',L?'ଫିଲ୍ମ ଆର୍ ତାଲିକା: ଓଡ଼ିଶାର୍ ୩୬ଟା କେନ୍ଦ୍ରୀୟ ସଂସ୍ଥା':'Film and list: Odisha’s 36 central institutes','camera'));
    }
    else if(zone==='teaser')teaser(root,L);
    else preview(root,ctx,sites,L,area);
    return ()=>{if(stop)stop();root.replaceChildren()};
  }
  window.KoshalCampuses={
    mount,townGroups,
    href:(name,town)=>{const item=plans.find(([id,place,prefix])=>town===place&&name.startsWith(prefix));return item?'/campuses?site='+item[0]:'/education'},
    search(q){
      const found=plans.map(([id,town,prefix],i)=>({title:names[i]+' · Campus map',href:'/campuses?site='+id,info:town,type:'Campus',terms:[names[i],town,prefix,'campus map'].join(' ').toLowerCase()})).filter(row=>q.split(/\s+/).every(word=>row.terms.includes(word)));
      const matches=colleges.filter(c=>{
        const terms=[c.name,c.town,c.region,c.detail,c.medical?'medical college hospital mbbs':'university institute','photos campus'].join(' ').toLowerCase();
        return q.split(/\s+/).every(word=>terms.includes(word));
      });
      found.unshift(...matches.map(c=>({title:c.name,info:c.town+' · '+c.detail,href:c.href.slice(1),type:'Campus photo'})));
      if('universities colleges university campus map campuses 3d'.includes(q))found.unshift({title:'Koshal universities',info:'Explore the proposed campuses by district',href:'/campuses',type:'Campus'});
      return found.slice(0,5);
    }
  };
})();
