# Splits a single-file Koshal.html export into this folder layout (fonts, images, CSS, scripts).
# Usage: python3 tools/split_single_file.py Koshal.html OUTPUT_DIR
import json,sys,os,base64,re,hashlib
src,out=sys.argv[1],sys.argv[2]
s=open(src,encoding='utf-8').read()
os.makedirs(out+'/assets/css',exist_ok=True);os.makedirs(out+'/assets/fonts',exist_ok=True)
os.makedirs(out+'/assets/img',exist_ok=True);os.makedirs(out+'/assets/js',exist_ok=True)
# --- CSS
css=s[s.find('<style>')+7:s.find('</style>')]
n=[0]
ext={'font/woff2':'woff2','font/ttf':'ttf','image/svg+xml':'svg','image/webp':'webp','image/png':'png'}
def rep(m):
    mime,data=m.group(1),m.group(2)
    b=base64.b64decode(data);h=hashlib.md5(b).hexdigest()[:8]
    e=ext.get(mime,'bin')
    if mime.startswith('font/'):
        name=f'font-{h}.{e}';open(f'{out}/assets/fonts/{name}','wb').write(b);return f'url(../fonts/{name})'
    name=f'css-{h}.{e}';open(f'{out}/assets/img/{name}','wb').write(b);return f'url(../img/{name})'
css=re.sub(r'url\(\s*["\']?data:([a-z/+0-9.-]+);base64,([A-Za-z0-9+/=]+)["\']?\s*\)',rep,css)
open(out+'/assets/css/site.css','w').write(css)
# --- head
head=s[:s.find('<style>')]
open(out+'/_head.html','w').write(head)
# --- files
i=s.find('window.KoshalFiles=')+19
obj,end=json.JSONDecoder().raw_decode(s,i)
mapping={}
for k,v in obj.items():
    m=re.match(r'data:[^;]+;base64,(.*)$',v,re.S)
    p=out+'/assets/img/'+k.lstrip('/')
    open(p,'wb').write(base64.b64decode(m.group(1)))
    mapping[k]='assets/img/'+k.lstrip('/')
json.dump(mapping,open(out+'/_files.json','w'),indent=0)
i2=s.find('window.KoshalOriginal=',end)+22
orig,end2=json.JSONDecoder().raw_decode(s,i2)
open(out+'/story-original.html','w').write(orig)
# --- licenses
lm=re.search(r'<script type="application/json" id="licenses">(.*?)</script>',s,re.S)
lic=json.loads(lm.group(1))
open(out+'/LICENSES-THIRD-PARTY.txt','w').write(lic if isinstance(lic,str) else json.dumps(lic,indent=1))
# --- app
a=s.find('<script>(()=>{var y1')+8
open(out+'/_app.orig.js','w').write(s[a:s.find('</script>',a)])
tail=s[s.find('</script>',a)+9:]
print('tail after app:',repr(tail[:300]))
print('head len',len(head))
