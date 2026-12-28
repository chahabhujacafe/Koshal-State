#!/usr/bin/env node
/*
  Search-engine pages for the Koshal site.

  The portal draws its pages with JavaScript and moves between them with hash
  links (#/capital), so a search engine sees one nearly empty page. This script
  opens the portal in a simulated browser (jsdom), visits every page, and writes:

    <page>/index.html   a real address for every page (for example capital/),
                        with its own title, description, canonical link, social
                        preview tags, structured data and the page's text
    index.html          the home page text and tags, between marker comments
    sitemap.xml, robots.txt, 404.html

  Visitors still get the live portal: each page loads the same app, which takes
  over and shows the same page. Old hash links (#/capital) keep working.

  The site's address lives in tools/site-config.json. To move the site, change
  origin and basePath there and run this again.

  Setup once:  cd tools && npm install
  Run:         node tools/prerender.cjs
*/
'use strict';
const fs = require('fs');
const path = require('path');
const http = require('http');
let JSDOM, VirtualConsole;
try { ({ JSDOM, VirtualConsole } = require(path.join(__dirname, 'node_modules', 'jsdom'))); }
catch (e) { ({ JSDOM, VirtualConsole } = require('jsdom')); }

const ROOT = path.dirname(__dirname);
const cfg = JSON.parse(fs.readFileSync(path.join(__dirname, 'site-config.json'), 'utf8'));
const BASE = cfg.basePath.endsWith('/') ? cfg.basePath : cfg.basePath + '/';
const SITE = cfg.origin.replace(/\/$/, '') + BASE;           // https://host/base/
const MANIFEST = path.join(__dirname, 'prerendered-routes.json');
const SKIP = new Set(cfg.skipRoutes || []);
const TODAY = new Date().toISOString().slice(0, 10);

const esc = s => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const routeUrl = r => r === '/' ? SITE : SITE + r.slice(1) + '/';
const routePath = r => r === '/' ? BASE : BASE + r.slice(1) + '/';
const clip = (s, n) => { s = s.replace(/\s+/g, ' ').trim(); if (s.length <= n) return s; const c = s.slice(0, n - 1); return c.slice(0, c.lastIndexOf(' ')).replace(/[,;:.\s]+$/, '') + '…'; };

/* The portal's own index.html with anything this script added taken out. */
function template() {
  let h = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
  h = h.replace(/\n?<!-- seo:start -->[\s\S]*?<!-- seo:end -->/g, '');
  h = h.replace(/<!-- prerender:start -->[\s\S]*?<!-- prerender:end -->/g, '');
  return h;
}

/* Serve the repository, with the clean template as the home page. */
function serve(tpl) {
  const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.webp': 'image/webp', '.jpg': 'image/jpeg', '.png': 'image/png', '.woff2': 'font/woff2', '.json': 'application/json' };
  return new Promise(res => {
    const srv = http.createServer((q, s) => {
      let p = decodeURIComponent(q.url.split('?')[0]);
      if (p === '/' || p === '/index.html') { s.writeHead(200, { 'content-type': 'text/html' }); return s.end(tpl); }
      const f = path.join(ROOT, path.normalize(p).replace(/^([/\\])+/, ''));
      if (!f.startsWith(ROOT) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) { s.writeHead(404); return s.end(); }
      s.writeHead(200, { 'content-type': types[path.extname(f)] || 'application/octet-stream' });
      fs.createReadStream(f).pipe(s);
    }).listen(0, '127.0.0.1', () => res(srv));
  });
}

const sleep = ms => new Promise(r => setTimeout(r, ms));

async function crawl(port) {
  const vc = new VirtualConsole();
  const dom = await JSDOM.fromURL('http://127.0.0.1:' + port + '/#/', {
    runScripts: 'dangerously', resources: 'usable', pretendToBeVisual: true, virtualConsole: vc,
    beforeParse(w) {
      const mq = () => ({ matches: false, addListener() {}, removeListener() {}, addEventListener() {}, removeEventListener() {} });
      w.matchMedia = mq;
      w.IntersectionObserver = class { observe() {} unobserve() {} disconnect() {} };
      w.ResizeObserver = class { observe() {} unobserve() {} disconnect() {} };
      w.scrollTo = () => {};
      w.HTMLCanvasElement.prototype.getContext = () => null;   // no WebGL: 3D pages show their text only
      try { w.localStorage.clear(); } catch (e) {}
    }
  });
  const w = dom.window, doc = w.document;
  for (let i = 0; i < 60 && !doc.querySelector('#root main, #root h1'); i++) await sleep(250);
  await sleep(1000);
  const seen = new Set(['/']), queue = ['/'], pages = [];
  while (queue.length) {
    const r = queue.shift();
    w.location.hash = r; await sleep(r === '/' ? 300 : 900);
    const root = doc.querySelector('#root');
    if (!root || !doc.querySelector('#root h1')) { console.warn('skipped (no heading):', r); continue; }
    for (const a of root.querySelectorAll('a[href^="#/"]')) {
      const h = a.getAttribute('href').slice(1).split('#')[0];
      if (h.includes('?') || seen.has(h) || SKIP.has(h)) continue;
      seen.add(h); queue.push(h);
    }
    const h1 = doc.querySelector('main h1') || doc.querySelector('#root h1');
    const lead = doc.querySelector('.pageTitle p');
    let desc = lead ? lead.textContent : '';
    if (desc.length < 60) {
      const p = [...doc.querySelectorAll('main p')].map(x => x.textContent.trim()).find(t => t.length > 80);
      if (p) desc = desc ? desc + ' ' + p : p;
    }
    pages.push({ route: r, title: doc.title, h1: h1.textContent.trim(), desc: clip(desc, 158), node: root.cloneNode(true) });
    process.stdout.write('.');
  }
  process.stdout.write('\n');
  return { pages, routes: new Set(pages.map(p => p.route)), w, origin: 'http://127.0.0.1:' + port };
}

/* Turn the rendered page into plain HTML for search engines. */
function cleanHtml(node, routes, origin) {
  node.querySelectorAll('script,canvas,iframe,noscript,dialog,template').forEach(e => e.remove());
  // 3D viewers can't start in the simulated browser; drop their status messages.
  for (const e of [...node.querySelectorAll('*')]) {
    if (!e.isConnected && !node.contains(e)) continue;
    const t = e.textContent;
    if (e.children.length === 0 && /could not start 3D|Loading 3D|ଲୋଡ୍ ହେଉଛେ|3D ଚାଲୁ ହେଲା ନାଇଁ/.test(t)) e.remove();
  }
  for (const a of node.querySelectorAll('a[href^="#/"]')) {
    const h = a.getAttribute('href').slice(1), r = h.split('#')[0];
    if (a.hasAttribute('data-section')) continue;
    if (routes.has(r)) a.setAttribute('href', routePath(r));
    else a.setAttribute('href', BASE + '#' + h);
  }
  for (const img of node.querySelectorAll('img')) { img.setAttribute('loading', 'lazy'); img.setAttribute('decoding', 'async'); }
  // Some scripts build absolute URLs from their own address; make them relative to the site again.
  let html = node.innerHTML.split(origin + '/').join('');
  html = html.replace(/assets\/(js|data|css)\/\.\.\//g, 'assets/');
  return html;
}

function crumbs(page, byRoute) {
  const list = [{ name: cfg.siteName, url: SITE }];
  const parts = page.route.split('/').filter(Boolean);
  for (let i = 1; i <= parts.length; i++) {
    const r = '/' + parts.slice(0, i).join('/'), p = byRoute.get(r);
    if (p) list.push({ name: p.h1, url: routeUrl(r) });
  }
  return list;
}

function jsonLd(page, byRoute, desc) {
  const site = { '@type': 'WebSite', '@id': SITE + '#website', name: cfg.siteName, alternateName: cfg.alternateNames, url: SITE, inLanguage: cfg.language,
    description: cfg.homeDescription };
  if (page.route === '/') return [{ '@context': 'https://schema.org', ...site }];
  const c = crumbs(page, byRoute);
  return [{
    '@context': 'https://schema.org', '@type': 'WebPage', name: page.h1, headline: page.h1, description: desc, url: routeUrl(page.route),
    inLanguage: cfg.language, isPartOf: { '@id': SITE + '#website' },
    breadcrumb: { '@type': 'BreadcrumbList', itemListElement: c.map((x, i) => ({ '@type': 'ListItem', position: i + 1, name: x.name, item: x.url })) }
  }, { '@context': 'https://schema.org', ...site }];
}

function headTags(page, title, desc, byRoute) {
  const img = cfg.image.startsWith('http') ? cfg.image : SITE + cfg.image;
  return [
    '<!-- seo:start -->',
    '<link rel="canonical" href="' + esc(routeUrl(page.route)) + '">',
    '<meta name="robots" content="index,follow,max-image-preview:large">',
    cfg.googleSiteVerification ? '<meta name="google-site-verification" content="' + esc(cfg.googleSiteVerification) + '">' : '',
    '<meta property="og:url" content="' + esc(routeUrl(page.route)) + '">',
    '<meta property="og:site_name" content="' + esc(cfg.siteName) + '">',
    '<meta property="og:locale" content="' + esc(cfg.language.replace('-', '_')) + '">',
    '<meta name="twitter:card" content="summary_large_image">',
    '<meta name="twitter:title" content="' + esc(title) + '">',
    '<meta name="twitter:description" content="' + esc(desc) + '">',
    '<meta name="twitter:image" content="' + esc(img) + '">',
    '<script type="application/ld+json">' + JSON.stringify(jsonLd(page, byRoute, desc)).replace(/</g, '\\u003c') + '</script>',
    '<!-- seo:end -->'
  ].filter(Boolean).join('\n');
}

function setMeta(h, title, desc) {
  const img = cfg.image.startsWith('http') ? cfg.image : SITE + cfg.image;
  h = h.replace(/<title>[\s\S]*?<\/title>/, '<title>' + esc(title) + '</title>');
  h = h.replace(/<meta name="description" content="[^"]*">/, '<meta name="description" content="' + esc(desc) + '">');
  h = h.replace(/<meta property="og:title" content="[^"]*">/, '<meta property="og:title" content="' + esc(title) + '">');
  h = h.replace(/<meta property="og:description" content="[^"]*">/, '<meta property="og:description" content="' + esc(desc) + '">');
  h = h.replace(/<meta property="og:image" content="[^"]*">/, '<meta property="og:image" content="' + esc(img) + '">');
  return h;
}

/* Runs before the app on a page such as capital/: open the matching portal
   page, and send in-site links back to the portal's hash links. */
function bootScript(route) {
  const B = JSON.stringify(BASE), R = JSON.stringify(route);
  return '<script>(function(){var B=' + B + ',R=' + R + ';' +
    'if(!location.hash||location.hash==="#")history.replaceState(history.state,"",location.pathname+"#"+R+location.search);' +
    'document.addEventListener("click",function(e){if(location.pathname===B)return;' +
    'var a=e.target&&e.target.closest&&e.target.closest("a[href]");' +
    'if(!a||a.hasAttribute("data-section")||a.target==="_blank"||e.button||e.metaKey||e.ctrlKey||e.shiftKey||e.altKey)return;' +
    'var h=a.getAttribute("href");if(h.charAt(0)!=="#")return;' +
    'e.preventDefault();history.replaceState(history.state,"",B+location.hash);location.hash=h.slice(1);},true);})();</script>';
}

function writePage(tpl, page, html, byRoute) {
  const home = page.route === '/';
  const title = home ? cfg.homeTitle : page.title;
  let desc = home ? cfg.homeDescription : ((cfg.descriptions || {})[page.route] || page.desc || cfg.homeDescription);
  if (!home && cfg.districtDescription && /^\/districts\/[^/]+$/.test(page.route) && !(cfg.descriptions || {})[page.route])
    desc = clip(cfg.districtDescription.replace('{name}', page.h1).replace('{desc}', page.desc), 158);
  let h = setMeta(tpl, title, desc);
  const head = headTags(page, title, desc, byRoute);
  // SEO tags go after the stylesheets: tools/build_single_file.py keeps only the head before the first preload link.
  h = h.replace(/(<script type="importmap">)/, head + '\n$1');
  h = h.replace('<div id="root"></div>', '<div id="root"><!-- prerender:start -->' + html + '<!-- prerender:end --></div>');
  if (!home) {
    h = h.replace('<html lang="en">', '<html lang="en" data-route="' + esc(page.route) + '">');
    h = h.replace('<meta charset="utf-8">', '<meta charset="utf-8">\n<base href="' + esc(BASE) + '">\n' + bootScript(page.route));
  }
  const out = home ? path.join(ROOT, 'index.html') : path.join(ROOT, page.route.slice(1), 'index.html');
  fs.mkdirSync(path.dirname(out), { recursive: true });
  fs.writeFileSync(out, h);
}

function notFound(tpl) {
  // Unknown addresses: send the visitor to the matching portal page (old hash links keep working).
  let h = setMeta(tpl, 'Page not found | ' + cfg.siteName, cfg.homeDescription);
  h = h.replace('<meta charset="utf-8">', '<meta charset="utf-8">\n<base href="' + esc(BASE) + '">\n<meta name="robots" content="noindex">\n' +
    '<script>(function(){var B=' + JSON.stringify(BASE) + ',p=location.pathname;if(p.indexOf(B)===0){var r=p.slice(B.length).replace(/\\/+$/,"").replace(/\\/index\\.html$/,"");location.replace(B+"#/"+r+location.search+location.hash.replace(/^#\\/?.*$/,""));}})();</script>');
  fs.writeFileSync(path.join(ROOT, '404.html'), h);
}

(async () => {
  const tpl = template();
  const srv = await serve(tpl);
  const { pages, routes, w, origin } = await crawl(srv.address().port);
  srv.close();
  if (pages.length < 10) throw new Error('only ' + pages.length + ' pages rendered; nothing written');
  // remove pages from an earlier run that no longer exist
  if (fs.existsSync(MANIFEST)) {
    for (const r of JSON.parse(fs.readFileSync(MANIFEST, 'utf8')).routes || []) {
      if (r === '/' || routes.has(r)) continue;
      const f = path.join(ROOT, r.slice(1), 'index.html');
      if (fs.existsSync(f)) { fs.unlinkSync(f); try { fs.rmdirSync(path.dirname(f)); } catch (e) {} }
    }
  }
  const byRoute = new Map(pages.map(p => [p.route, p]));
  for (const p of pages) writePage(tpl, p, cleanHtml(p.node, routes, origin), byRoute);
  notFound(tpl);
  // staticPages in site-config.json: hand-written pages outside the portal, listed for search engines only
  const urls = pages.map(p => routeUrl(p.route)).concat((cfg.staticPages || []).map(p => SITE + p))
    .map(u => '  <url><loc>' + esc(u) + '</loc><lastmod>' + TODAY + '</lastmod></url>').join('\n');
  fs.writeFileSync(path.join(ROOT, 'sitemap.xml'), '<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n' + urls + '\n</urlset>\n');
  fs.writeFileSync(path.join(ROOT, 'robots.txt'), 'User-agent: *\nAllow: /\n\nSitemap: ' + SITE + 'sitemap.xml\n');
  fs.writeFileSync(MANIFEST, JSON.stringify({ site: SITE, generated: TODAY, routes: pages.map(p => p.route) }, null, 1) + '\n');
  console.log(pages.length + ' pages written for ' + SITE);
  w.close();
  process.exit(0);
})().catch(e => { console.error(e); process.exit(1); });
