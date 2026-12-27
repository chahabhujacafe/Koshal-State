# Koshal — proposed state portal

An independent, bilingual (English and Sambalpuri) portal for the proposed state of Koshal in western Odisha: history, culture, the eleven districts, the Hirakhand City plan, public service guides, a tourist atlas and 3D landmarks.

It is a static site. Open `index.html` through any web server, or publish the repository with GitHub Pages (Settings → Pages → Deploy from branch → `main`, folder `/`). The portal moves between pages with hash links such as `#/places`. Every page also has a real address for search engines (for example `places/` or `districts/sambalpur/`), so no server rules are needed.

## What's new

- **Film: central institutes in Odisha** (`videos/central-institutes/`): a 71-second vertical film with voice and music, and a sourced list of the 36 central teaching, research and training institutes in Odisha. By this count 21 are in Bhubaneswar and Khordha district, 12 in the rest of the state and 3 in the ten western districts. The page explains what was counted and left out, gives the source for each figure in the film, and sets out the other side of the argument. The Education plan page links to it.
- **Hirakhand City: Koshal Wildlife Haven, township shapes, a new ferry station.** South of the botanical garden and zoo, a rescue and conservation park about ten times its size (about 1.2 km²): elephant care with pools, four big-cat habitats with moats, a savanna with deer, blackbuck, gaur, giraffes and rhinos, a wetland lake with islands, flamingos and crocodiles, a wildlife hospital, three aviaries, viewing towers and electric safari buses. Leafy trees use cut-out leaf cards with soft shadows; the lake reflects the scene on High and Ultra; ground mist drifts on Medium and up; lanterns and fireflies glow at night. Each of the six townships now has its own plan (plus, ring, H, three rows, sunflower spiral, chevron terraces). The ferry ghat sits under one sweeping white canopy whose panels show seven stepped diamonds round an Ikat diamond, with a palm-lined approach. The university, sports complex, gardens, research centre and malls no longer flash dark and light during the tour.
- **Apartment townships**: six residential townships just outside the outer ring (Sal Vihar, Ikat Nagar, Tel Gardens, Hirakud Heights, Mahanadi Residency, Kosala Park), each with about 55 apartment towers in rings round a central park, paved courts, a loop road with tree lines, a school with a playing field, a shopping arcade and a link road to the ring. Sites are picked clear of the projects, the lake, the airport, highways and rail lines. The tour row now has one Overview tile, with the other stops listed by name under the 3D view.
- **Lake sailing and West Canal** (`#/hirakhand?stop=boats`) shows the five rings bending around an open sailing basin. Ring 2 curves toward 1, and rings 3 and 4 curve toward 5. The city tour opens the middle of the radial crossing to boats. Hira Rush restores the through road for its race routes. The sailboats and launches are original procedural models.

- **Hirakhand Lake** (`#/hirakhand?stop=lake`) begins at the inner ring, leaving the Assembly gardens intact. The 45° sector flows beneath the outer ring into an irregular white-sand bay. The combined footprint is about 1.13 km².
- **Beachfront district** (`#/hirakhand?stop=beach`) connects the west expressway to apartments, shops, a public gym, two outdoor courts and the palm-lined promenade. The lake footbridge and cable car cross the outer bay.
- **University farms** (`#/hirakhand?stop=farms`) shows the eastern farm belt. Fields follow the terrain, with irrigation strips, hedgerows, nursery tunnels, service lanes and packing sheds on the city side of the airport. The layouts are illustrative.

- **Elephant Court** (`#/hirakhand?shot=2`) visits four Assembly terrace pools with original bronze elephant models, gold detailing and instanced, cutout foliage. The laterite texture and leaves are generated locally. High quality adds nearby planar reflections of the Assembly and shallow volumetric mist over the water. The pool lights use the existing night bloom. Low quality and racing skip the extra reflection and mist passes.

- **Assembly district, first set**: the Koshal Lion Gate on the north avenue (two carved sandstone towers with gold finials, a lintel reading କୋଶଲ · KOSHAL and eight bronze lions), lion pairs at the east, west and south gates, a musical fountain whose jets dance and light up at night, lotus flowers in the water channels, the Koshal Unity Plaza with eleven district pillars round the Saptapari emblem, a seven-horse bronze fountain, reflection pools on the south avenue, and the Veer Surendra Sai memorial (equestrian statue, carved pedestal and eternal flame). New procedural materials: sandstone with grain and normal maps, carved relief panels, bronze and gold. Five new tour stops.
- **Trees and plants for Hirakhand City**: about 80,000 more trees, shrubs, flower beds and grass tufts, placed by density brushes like a foliage painter: an urban forest belt round the outer ring, forests and groves on the higher ground, trees dotted over the farmland, tree rows and palmyra palms on the field bunds, mango orchards by the villages, bamboo on the river and canal banks, flowering gulmohar, amaltas and kanchan in the city's green strips, and flower beds along the boulevards. Everything is GPU-instanced in chunks, sways in the wind, and small plants are hidden when far away. A new graphics button cycles Low, Medium, High and Ultra; Low suits phones.
- **Hira Rush, harder circuits**: four new circuits on the city's road grid, each a walk of ring arcs and boulevards with tight right-angle corners: Assembly Twister (4.50 km, three square detours off the inner ring), Ikat Zigzag (7.58 km, eight switchbacks), Corridor Chicanes (4.33 km, night race over the corridor bridges) and the Saptapari Grand Prix (8.62 km, across all the rings). The cable-stayed bridges now anchor every stay on the deck, and long bridges get more than one pylon.
- **City tour** (`#/hirakhand`) starts with an overview and six featured stops. The airport, university, sports complex, research centre, botanical garden and zoo, and twin malls are part of the same scene. Select a thumbnail to jump to a stop, pause the camera, or use Explore to move freely. Aerial view opens over the tour. Use `#/hirakhand?stop=airport` to start at the airport, or replace `airport` with another project key below. The access streets and project locations are illustrative.
- **Hirakhand City projects** (`#/hirakhand`) adds five proposed sites to the city tour and a close-up of the international airport. Open `#/hirakhand?project=airport` for the Saptapari terminals in daylight or at night. The other project keys are `university`, `sports`, `research`, `garden` and `malls`. Each has an interactive model and an AI aerial illustration. The airport aerial is rendered from the model. Locations and architecture are illustrative.

- **Koshal universities** (`#/campuses`) presents the twelve proposed campuses and three research centres. Each site has an original AI aerial illustration and a schematic three.js model with five selectable landmarks. The layouts illustrate ideas for the proposed institutions. The regional markers locate towns, not surveyed building plots.
- **Campus photographs** (`#/campuses?view=existing`) lists four existing higher education institutions and five MBBS colleges. The gallery links to each image source. See `LICENSES-THIRD-PARTY.txt` for credits and [OJEE medical counselling](https://ojee.nic.in/couselling-for-mbbs_bds_courses/) for the admissions lists used to identify medical colleges.
- Browse district locations at `#/campuses?view=map` or `#/geomap?layer=campuses`. The statewide terrain layer groups Burla, Basantpur and Sambalpur in one marker. The 2D map shows them separately. District pages link to the relevant plans and existing campuses.
- Edit `assets/js/campuses.js` for the directory and landmark coordinates, `assets/js/campus3d.js` for models, and `assets/css/campuses.css` for their presentation. Register local images in `assets/js/files.js` before rebuilding the single-file edition.

- **Hirakhand City, round two**: the best infrastructure ideas from cities around the world in one place. The airport is drawn in the Saptapari motif of the Koshal emblem, a gold-framed diamond with four stepped-cross terminals in red and green around a central loop road, with the train station, parking and control tower in the middle and two parallel runways beyond. Central station has a field of folded white diamond roofs over the concourse, each with a Saptapari skylight that glows at night. New: a driverless elevated metro on the third ring road with four glass stations, cable-stayed bridges over the blue-green corridor, a lake footbridge and cable car, the 120 m Hirakhand Eye observation wheel, a ferry ghat with catamarans for Sambalpur and Sonepur along a proposed canal to the Mahanadi, a smart expressway (gantries, lane studs, solar noise barriers, an EV charging plaza), green roofs, and solar and wind farms. Fixes: buildings and roads sit on the terrain, the airport ground is levelled, gateways and the race's checkpoint arches stand across the road, and the frame rate adapts on slow devices.
- **River ferry on the 3D map** (`#/geomap`, layer "River ferry"): the proposed ferry from Hirakhand City along a canal to the Mahanadi, then upstream to Sambalpur and downstream to Sonepur, with jetties and moving boats. Hirakhand City is not on the Mahanadi, so the canal is part of the proposal.
- **Hirakhand City in 3D** (`#/hirakhand`): a moving 3D concept of the proposed capital, laid out from the master plan on the Capital page: the Assembly on a stepped laterite podium with a rekha spire, the civic square with twelve pidha-roofed pavilions and a public garden (with a Yogini gallery after Ranipur-Jharial), the inner ring with trams, the outer ring, the local rings and twelve boulevards, garden neighbourhoods (about 1,000 buildings), Central station under a long vaulted roof with murals, the bullet train and airport train on viaducts, Hira Tower with its glass diamond crown, the university and health quarter, a cricket stadium, gateways on the highways, the blue-green corridor with ghats, a lake and boats, and the northeast airport with planes taking off and landing. About 14,600 trees, 2,400 street lights and 3,100 vehicles move through it. The ground is the real terrain of the site (21.055° N, 83.459° E) from SRTM, baked into `assets/data/hirakhand-dem.js` by `tools/bake_hirakhand_dem.py`. It has a cinematic tour with captions, free exploring, a day and night cycle with a time slider, labels and a "Fly there" card for each place, and a Fast graphics mode for phones.
- **Hira Rush** (`#/race`): an original arcade street race through the city. Three circuits on the real roads (Assembly Ring 3.64 km, Ikat Boulevards 2.89 km, Riverfront Sprint 3.08 km), six original cars and teams, five computer rivals with three difficulty levels, drifting that fills a boost meter, glowing boost pads, laps and best-lap records, a minimap, three cameras, day, sunset and night races with street lights and headlights, an original music loop and synthesised sounds. Keyboard, touch buttons and game controllers work.
- **Roads and rail plan** (`#/connect`): a connectivity plan for Koshal on a 2D planning map over the shaded relief. It shows today's network (national highways 26, 49, 53, 55, 57, 143 and 353, the Biju Expressway, the railway lines, and the airfields at Jharsuguda, Rourkela and Utkela), what is being built (Sambalpur outer ring road, Bargarh Road–Nuapada Road, Talcher–Bimlagarh and Junagarh–Nabarangpur lines, the last gap of Khurda Road–Balangir, four announced airstrips), and a proposed network: the six-lane expressway grid, new four-lane corridors (Hirakud Lake bridge, Tel valley, southern lateral, eastern spine, Kalahandi–Vizag link, Ib valley and iron belt roads), ring roads, rural and tourism links, six new rail lines, the Hirakhand City airport, seven logistics parks and nine helipads. Filter by status, type and phase; tap any road, line or symbol for details; read the ten gaps the plan answers, the three phases (2027–2042) with rough lengths, and the full project list. Edit `assets/js/network-data.js` to change the plan.
- **The plan in 3D**: the terrain map now also draws today's highways (two- and four-lane), the Biju Expressway, railways with ballast, sleepers, overhead-line masts and moving goods trains, works in progress as earthworks, proposed corridors and rail lines in fresh materials, bridges wherever a road or line crosses the Mahanadi or Tel, and 3D airports, logistics parks and helipads. Each is a layer you can switch, and tapping a road or line opens its card (`#/geomap?layer=plan`).
- **Koshal in relief** (`#/geomap`): an interactive 3D terrain map of the eleven districts. Real elevation loads live from [Terrain Tiles on AWS](https://registry.opendata.aws/terrain-tiles/) (SRTM and other public sources, about 600 m detail); if they can't load, the map uses the built-in [NOAA ETOPO1](https://www.ncei.noaa.gov/products/etopo-global-relief-model) grid (public domain, about 9 km). District borders, the Mahanadi and Tel, towns, the proposed expressways are drawn as six-lane roads with lane markings, a planted median, shoulders, embankments, bridges over rivers, cloverleaf interchanges and moving cars and trucks; the bullet train runs on a concrete viaduct with twin tracks and a moving train. You can switch layers, change height exaggeration, read elevation under the cursor, fly to any district, take a tour and go full screen. Each district page links to its own 3D view (`#/geomap?district=kalahandi`).
- **Transport map redesign**: the "Koshal, connected" map now sits on a shaded-relief basemap made from SRTM terrain (`assets/img/relief.webp`, rendered by `tools/relief.html`), with a "View in 3D" button that opens the same routes on the terrain map.

- **Places to visit** (`#/places`): 38 temples, waterfalls, sanctuaries and towns on the district map, with filters by theme and district, search, a details card for each place, links to OpenStreetMap and official district pages, and four suggested trails with straight-line distances.
- **Koshal in 3D** (`#/landmarks`): six original, procedural three.js models you can turn, zoom, relight (day, dusk, night) and save as images: Huma leaning temple, Samaleswari temple, the Chausathi Yogini circle and the Indralath brick temple at Ranipur-Jharial, the star-plan temples of Boudh, and Hirakud Dam.
- **Visit** menu, a "Visit Koshal" band on the home page, footer links, and site search results for every place.
- **Speed**: the 6.8 MB single file is now split into cached files. Fonts, images and scripts load separately, images are recompressed and decoded asynchronously, the 3D engine loads only on the 3D page, and the original Kosal 10D page loads only when opened. A first visit now downloads about 1 MB of code, styles and fonts before images (much less once the server compresses it), instead of 6.8 MB.
- English and Sambalpuri labels on the new pages follow the same language switch as the photo history.

## Search engines

Search engines can't read pages that JavaScript draws, and they treat every `#/` link as the same page. `tools/prerender.cjs` fixes that: it opens the portal in a simulated browser, visits every page and writes a real page for each one (`capital/index.html`, `districts/sambalpur/index.html` and so on, 63 in all), with the page's text, its own title and description, a canonical link, social preview tags and structured data (schema.org WebSite, WebPage and BreadcrumbList). It also writes `sitemap.xml`, `robots.txt`, `404.html` (which sends unknown addresses to the matching portal page) and the home page text into `index.html`, between `<!-- seo:start -->` and `<!-- prerender:start -->` marker comments.

Visitors who open one of these pages get the live portal, which takes over and shows the same page. Old hash links such as `#/capital` keep working.

- The site's address is set in one place, `tools/site-config.json` (`origin` and `basePath`). To move the site to a custom domain or another GitHub account, change those two values and run the script again. `googleSiteVerification` takes the code from Google Search Console's HTML tag method; `descriptions` overrides the summary of any page.
- Run it after changing any page: `cd tools && npm install` (once), then `node tools/prerender.cjs` from the repository folder. It takes about a minute.
- `robots.txt` only counts at the root of a domain, so it starts to matter once the site has its own domain. Until then, submit `sitemap.xml` in Google Search Console.

## Folder layout

```
index.html                 entry page
story-original.html        original Kosal 10D edition (opened from the Explore menu)
assets/css/site.css        portal styles
assets/css/extras.css      styles for the atlas, 3D page and home band
assets/js/app.js           portal application (React build)
assets/js/files.js         image paths used by the portal
assets/js/places-data.js   tourist places: edit this to add or correct places
assets/js/network-data.js  roads and rail plan data: today's network, works in progress, proposals
assets/js/network.js       the roads and rail plan page
assets/js/extras.js        atlas, 3D page and home band
assets/js/landmarks3d.js   the 3D models (three.js)
assets/js/geomap3d.js      the 3D terrain map (three.js)
assets/js/hirakhand3d.js   Hirakhand City in 3D and the Hira Rush game (three.js)
assets/js/hirakhand-projects.js   Project geometry, locations and close-up views
assets/data/hirakhand-dem.js  terrain of the capital site (SRTM via Terrain Tiles on AWS)
assets/data/terrain-etopo.js  built-in ETOPO1 elevation grid and river lines
assets/vendor/three/       three.js r170 (MIT licence); addons/postfx.js merges its post-processing passes
assets/img, assets/fonts   images and fonts
assets/video/              the central institutes film, its poster and English captions
assets/data/central-institutes.csv  the list behind the film, with a source for each entry
videos/central-institutes/ the film page, a hand-written page outside the portal
dist/Koshal.html           the whole site in one file, for sharing offline
tools/                     scripts to rebuild app.js, dist/Koshal.html and the search-engine pages
tools/site-config.json     the site's public address and search settings
sitemap.xml, robots.txt    for search engines (written by tools/prerender.cjs)
<page>/index.html          one page per portal page, for search engines (written by tools/prerender.cjs)
```

## Editing places

Each entry in `assets/js/places-data.js` has a name, an Odia-script name, district, theme, latitude and longitude, a short description, the best season, a tip and, where available, an official source. Entries marked `approx: true` have an approximate position. The map position is computed from latitude and longitude, so a corrected coordinate moves the pin.

## Correcting the central institutes list

Change the entry in `assets/data/central-institutes.csv` and the same row in `videos/central-institutes/index.html`. If a total changes, correct the counts at the top of the page as well, and note there that the film still shows the older number. Pages like this one are listed under `staticPages` in `tools/site-config.json`, so that `tools/prerender.cjs` keeps them in `sitemap.xml`.

## Rebuilding

- After editing `tools/patch_app.py`: `python3 tools/patch_app.py tools/source/app.original.js assets/js/app.js`
- To refresh the single-file copy: `python3 tools/build_single_file.py`
- To re-bake the capital site's terrain: download Terrarium tiles z13 x 5993–5997, y 3604–3607 into a folder, then `python3 tools/bake_hirakhand_dem.py FOLDER assets/data/hirakhand-dem.js`
- To redraw the relief basemap: serve the folder, open `tools/relief.html`, and save the canvas as `assets/img/relief.webp`.

## Notes

The 3D models are interpretive reconstructions made from published descriptions (plan, proportions, materials), not surveys. Map positions are approximate. Heights on the 3D map are exaggerated for legibility. ETOPO1 crop via the contourlines project (MIT), credited in `assets/data/terrain-etopo.js`. Photographs are credited on the site; other scenes are AI illustrations. Third-party licences are in `LICENSES-THIRD-PARTY.txt` and `assets/vendor/three/LICENSE`.

Hirakhand City in 3D is an interpretive concept built from the portal's own master plan; buildings, landmarks and traffic are illustrations, not designs. The airport sits further out than the plan diagram, with runways across the approach so flight paths miss the city. Hira Rush and its cars, teams, circuits, music and sounds were made for this site.
