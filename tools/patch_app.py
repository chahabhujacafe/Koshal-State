# Re-applies the Koshal extras to the original portal bundle.
# Usage: python3 tools/patch_app.py tools/source/app.original.js assets/js/app.js
import sys,json
src,dst=sys.argv[1],sys.argv[2]
a=open(src,encoding='utf-8').read()
def rep(old,new,count=1):
    global a
    n=a.count(old)
    assert n==count, (old[:80],n)
    a=a.replace(old,new)
# 1. new routes
rep('ra==="search"?s(bL,null):null','ra==="search"?s(bL,null):ra==="places"?s(KX,{kind:"places"}):ra==="landmarks"?s(KX,{kind:"landmarks"}):ra==="geomap"?s(KX,{kind:"geomap"}):ra==="connect"?s(KX,{kind:"connect"}):ra==="hirakhand"?s(KX,{kind:"hirakhand"}):ra==="race"?s(KX,{kind:"race"}):null')
# 2. extras React bridge components, defined before CL
bridge=('function KX({kind:a}){let e=(0,ta.useRef)(),t=window.KoshalExtras?window.KoshalExtras.meta(a):{title:a};'
 '(0,ta.useEffect)(()=>{let l=window.KoshalExtras&&window.KoshalExtras.mount(a,e.current,{districts:j,rivers:Z2,nodes:Fl,express:lr,bullet:vo,airports:nf});return()=>{l&&l()}},[]);'
 'return s(A,null,s(qe,{title:t.title,desc:t.desc,trail:t.trail}),s("div",{ref:e,className:"wrap section kxHost"}))}'
 'function KXC(){let a=(0,ta.useRef)();(0,ta.useEffect)(()=>{let e=window.KoshalExtras&&window.KoshalExtras.mount("capitalband",a.current,{});return()=>{e&&e()}},[]);return s("div",{ref:a,className:"kxCapBand"})}'
 'function KXH(){let a=(0,ta.useRef)();(0,ta.useEffect)(()=>{let e=window.KoshalExtras&&window.KoshalExtras.mount("home",a.current,{districts:j});return()=>{e&&e()}},[]);return s("section",{ref:a,className:"kxHomeHost"})}')
rep('function CL(){',bridge+'function CL(){')
# 3. home: add Visit band before the districts gallery heading
rep('s("div",{className:"wrap homeContent"},s(fi,null),','s("div",{className:"wrap homeContent"},s(fi,null),s(KXH,null),')
# 4. navigation: a Visit menu between Capital and Explore
rep('["Capital","/capital"],','["Capital","/capital",[["City master plan","/capital"],["Hirakhand City in 3D","/hirakhand"],["Hira Rush racing game","/race"]]],["Visit","/places",[["Places to visit","/places"],["3D terrain map","/geomap"],["Roads and rail plan","/connect"],["3D landmarks","/landmarks"],["Suggested trails","/places?trail=mahanadi"],["Explore by theme","/explore"]]],')
# 4b. capital page: 3D city and game cards above the master plan
rep('s("div",{className:"cityIntro"},s("div",null,s("div",{className:"label"},"City master plan")','s(KXC,null),s("div",{className:"cityIntro"},s("div",null,s("div",{className:"label"},"City master plan")')
# 5. footer
rep('["Districts","/districts"],["Explore Koshal","/explore"],','["Districts","/districts"],["Hirakhand City in 3D","/hirakhand"],["Hira Rush","/race"],["Places to visit","/places"],["3D terrain map","/geomap"],["Roads and rail plan","/connect"],["3D landmarks","/landmarks"],["Explore Koshal","/explore"],')
# 5b. transport map: open the network in 3D
rep('s("button",{className:"expandMap","aria-label":"Expand map",onClick:()=>t.current.showModal()},s($t,{size:19}))','s("button",{className:"expandMap","aria-label":"Expand map",onClick:()=>t.current.showModal()},s($t,{size:19})),s("a",{className:"kxNet3d",href:"/geomap?layer="+(a==="Bullet train"?"rail":a==="Expressways"?"routes":"all")},"View in 3D"),s("a",{className:"kxNetPlan",href:"/connect"},"Full roads and rail plan")')
# 5c. transport map: shaded relief under the districts (SRTM via Terrain Tiles on AWS, rendered by tools/relief.html)
rep('viewBox:"-67 -6 1050 1072",role:"group","aria-label":"Koshal district links and proposed routes"},','viewBox:"-67 -6 1050 1072",role:"group","aria-label":"Koshal district links and proposed routes"},s("image",{href:window.KoshalFiles["/relief.webp"]||"assets/img/relief.webp",x:-67,y:-6,width:1050,height:1072,preserveAspectRatio:"none",className:"kxRelief"}),')
# 5d. district page: open this district on the 3D terrain map
rep('s(Lt,{selected:a,mini:!0}),s(Oe,{href:"/districts"},"Explore all districts")),','s(Lt,{selected:a,mini:!0}),s(Oe,{href:"/districts"},"Explore all districts"),s(Oe,{href:"/geomap?district="+a.slug},"See "+a.name+" in 3D")),')
# 5e. transport map: draw expressways as roads (casing, carriageway, centre line) and the bullet train as railway
rep('function El({names:a,color:e}){let t=a.map(l=>Fl[l].x+","+Fl[l].y).join(" ");return s("g",{strokeLinejoin:"round",fill:"none"},s("polyline",{points:t,stroke:"#fffff7",strokeWidth:12}),s("polyline",{points:t,stroke:e,strokeWidth:7})',
 'function El({names:a,color:e}){let t=a.map(l=>Fl[l].x+","+Fl[l].y).join(" "),R=e==="#b9441d",T=e==="#214fba";return R?s("g",{strokeLinejoin:"round",strokeLinecap:"round",fill:"none",className:"kxRoad"},s("polyline",{points:t,stroke:"#fffdf6",strokeWidth:15}),s("polyline",{points:t,stroke:"#6b2f14",strokeWidth:11.5}),s("polyline",{points:t,stroke:"#f6a75a",strokeWidth:8.5}),s("polyline",{points:t,stroke:"#fff8ec",strokeWidth:1.4,strokeDasharray:"7 6"})):T?s("g",{strokeLinejoin:"round",fill:"none",className:"kxRail"},s("polyline",{points:t,stroke:"#fffdf6",strokeWidth:12}),s("polyline",{points:t,stroke:"#1c3f9e",strokeWidth:7}),s("polyline",{points:t,stroke:"#ffffff",strokeWidth:3.4,strokeDasharray:"10 10"})):s("g",{strokeLinejoin:"round",fill:"none"},s("polyline",{points:t,stroke:"#fffff7",strokeWidth:12}),s("polyline",{points:t,stroke:e,strokeWidth:7})')
# 6. search
rep('...Kc(a,me),...Uc(a,me),...ef(a,me)]','...Kc(a,me),...Uc(a,me),...ef(a,me),...(window.KoshalExtras?window.KoshalExtras.search(a):[])]')
# 7. original story page loads its own file instead of a 145 KB inline string
old_dc=a[a.find('function Dc(){'):a.find('var Ge=ge(Pa(),1);')]
assert 'KoshalOriginal' in old_dc
a=a.replace(old_dc,'function Dc(){document.title="Kosal 10D \\xB7 Chaha Bhuja Cafe";return no.default.createElement("iframe",{title:"Original Kosal 10D",src:"story-original.html",style:{width:"100%",height:"100dvh",display:"block",border:"0"}})}')
# 8. images: decode off the main thread
rep('l&&(e={...e,src:l})}','l&&(e={decoding:"async",...e,src:l})}')
# 9. Campus viewer and links. Reuse the Education and Research data in the portal.
campus=('function KUC({zone:a,area:e}){let t=(0,ta.useRef)();'
 '(0,ta.useEffect)(()=>window.KoshalCampuses.mount(t.current,{districts:j,rivers:Z2,nodes:Fl,universities:If,labs:Lo},a,e,window.KoshalExtras.getLang()),[a,e]);'
 'return s("div",{className:"kuRoot ku-"+a,ref:t})}')
rep('function CL(){',campus+'function CL(){')
rep('ra==="education"?s(Af,null)', 'ra==="campuses"?s(KUC,{zone:"campuses"}):ra==="education"?s(Af,null)')
rep('["Schools & universities","/education"],','["Schools & universities","/education"],["University maps","/campuses"],["Campus photos","/campuses?view=existing"],')
rep('["3D landmarks","/landmarks"],["Suggested trails"', '["3D landmarks","/landmarks"],["University maps","/campuses"],["Campus photos","/campuses?view=existing"],["Suggested trails"')
rep('s(KXH,null),s(lf,null)', 's(KXH,null),s(KUC,{zone:"teaser"}),s(lf,null)')
rep('s(KXC,null),s("div",{className:"cityIntro"}','s(KXC,null),s(KUC,{zone:"district",area:"capital"}),s("div",{className:"cityIntro"}')
rep('s(cL,{items:fL(a)}),s(Xc,{district:a})','s(cL,{items:fL(a)}),s(KUC,{zone:"district",area:a.slug}),s(Xc,{district:a})')
rep('className:"wrap section districts"},s("div",{className:"between toolbar"}', 'className:"wrap section districts"},s("a",{className:"kuDistrictLink",href:"/campuses?view=map"},s(Ht,{size:18}),"University maps by district"),s("div",{className:"between toolbar"}')
rep('s("a",{className:"more",href:"/research"},"Explore all 16 research centres "', 's(KUC,{zone:"edu",area:a}),s("a",{className:"more",href:"/research"},"Explore all 16 research centres "')
rep('key:o+u,href:u==="Hirakhand City"?"/capital":"/districts/"+j.find(n=>n.towns.some(d=>d[0]===u)).slug','key:o+u,href:l?"/districts/"+j.find(n=>n.towns.some(d=>d[0]===u)).slug:window.KoshalCampuses.href(o,u)')
rep('href:"/education?town="+encodeURIComponent(e),type:"Education"', 'href:a==="Koshal Model School"?"/education?town="+encodeURIComponent(e):window.KoshalCampuses.href(a,e),type:"Education"')
open(dst,'w',encoding='utf-8').write(a)
print('patched ok',len(a))
