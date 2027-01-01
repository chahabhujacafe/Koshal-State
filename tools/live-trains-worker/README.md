# Live trains on the 3D map

The Rail Radar on Koshal in relief (`#/geomap`, then **Koshal Rail Radar**) has three modes:

- **Timetable**: positions worked out from the published timetable snapshot. Not live.
- **Live**: real running positions from a live railway data provider, through this relay.
- **Both**: both, drawn differently. Live trains have a green ring and a LIVE tag; timetable trains keep the usual dot.

Live mode stays empty, with the note "Live data isn't connected", until the relay below is set up. The map never shows simulated or timetable positions as live.

## Why a relay

Live data comes from RailRadar (https://railradar.in/docs). It needs a private API key. The website is static (GitHub Pages), so a key in the page or the repository would be public. This small Cloudflare Worker keeps the key secret, caches answers and only returns public running information.

## Setup (about 15 minutes)

1. Create a RailRadar account and an API key at https://railradar.in/docs. The free plan allows 500 requests a month; the Developer plan is ₹999 + 18% GST a month for 30,000 requests (prices as shown on their docs page, January 2027). Read their terms: data may be shown in your own website, not resold or redistributed in bulk.
2. Create a free Cloudflare account, open Workers & Pages, create a Worker and paste `worker.js` into it (or run `npx wrangler deploy worker.js` from this folder).
3. In the Worker's Settings > Variables, add a **secret** `RAILRADAR_KEY` with your key. Optionally set `CACHE_SECONDS` (default 300) and `MAX_TRAINS` (default 15).
4. Copy the Worker address, for example `https://koshal-live.yourname.workers.dev`.
5. In `assets/js/geomap3d.js`, set `LIVE_TRAINS_ENDPOINT` near the top to that address, then rebuild (`node tools/prerender.cjs`, `python3 tools/build_single_file.py`) and push.

## How many requests it uses

The map only asks while someone has the Rail Radar open in Live or Both mode. It asks for up to 15 trains that the timetable places in the Koshal region at that moment, every 2 minutes. The Worker reuses each train's answer for `CACHE_SECONDS`, shared by all visitors. With the defaults that is at most 15 RailRadar requests every 5 minutes, about 4,300 a day if the radar is open all day. Raise `CACHE_SECONDS` or lower `MAX_TRAINS` to stay inside your plan.
