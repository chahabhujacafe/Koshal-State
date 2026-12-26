# Koshal — proposed state portal

An independent, bilingual (English and Sambalpuri) portal for the proposed state of Koshal in western Odisha: history, culture, the eleven districts, the Hirakhand City plan, public service guides, a tourist atlas and 3D landmarks.

It is a static site. Open `index.html` through any web server, or publish the repository with GitHub Pages (Settings → Pages → Deploy from branch → `main`, folder `/`). Pages use hash links such as `#/places`, so no server rules are needed.

## What's new

- **Places to visit** (`#/places`): 38 temples, waterfalls, sanctuaries and towns on the district map, with filters by theme and district, search, a details card for each place, links to OpenStreetMap and official district pages, and four suggested trails with straight-line distances.
- **Koshal in 3D** (`#/landmarks`): six original, procedural three.js models you can turn, zoom, relight (day, dusk, night) and save as images: Huma leaning temple, Samaleswari temple, the Chausathi Yogini circle and the Indralath brick temple at Ranipur-Jharial, the star-plan temples of Boudh, and Hirakud Dam.
- **Visit** menu, a "Visit Koshal" band on the home page, footer links, and site search results for every place.
- **Speed**: the 6.8 MB single file is now split into cached files. Fonts, images and scripts load separately, images are recompressed and decoded asynchronously, the 3D engine loads only on the 3D page, and the original Kosal 10D page loads only when opened. A first visit now downloads about 1 MB of code, styles and fonts before images (much less once the server compresses it), instead of 6.8 MB.
- English and Sambalpuri labels on the new pages follow the same language switch as the photo history.

## Folder layout

```
index.html                 entry page
story-original.html        original Kosal 10D edition (opened from the Explore menu)
assets/css/site.css        portal styles
assets/css/extras.css      styles for the atlas, 3D page and home band
assets/js/app.js           portal application (React build)
assets/js/files.js         image paths used by the portal
assets/js/places-data.js   tourist places: edit this to add or correct places
assets/js/extras.js        atlas, 3D page and home band
assets/js/landmarks3d.js   the 3D models (three.js)
assets/vendor/three/       three.js r170 (MIT licence)
assets/img, assets/fonts   images and fonts
dist/Koshal.html           the whole site in one file, for sharing offline
tools/                     scripts to rebuild app.js and dist/Koshal.html
```

## Editing places

Each entry in `assets/js/places-data.js` has a name, an Odia-script name, district, theme, latitude and longitude, a short description, the best season, a tip and, where available, an official source. Entries marked `approx: true` have an approximate position. The map position is computed from latitude and longitude, so a corrected coordinate moves the pin.

## Rebuilding

- After editing `tools/patch_app.py`: `python3 tools/patch_app.py tools/source/app.original.js assets/js/app.js`
- To refresh the single-file copy: `python3 tools/build_single_file.py`

## Notes

The 3D models are interpretive reconstructions made from published descriptions (plan, proportions, materials), not surveys. Map positions are approximate. Photographs are credited on the site; other scenes are AI illustrations. Third-party licences are in `LICENSES-THIRD-PARTY.txt` and `assets/vendor/three/LICENSE`.
