/* Koshal live trains relay (Cloudflare Worker).
 *
 * Keeps the RailRadar API key off the website: the map asks this Worker for a handful of
 * train numbers, the Worker asks RailRadar (https://railradar.in/docs) with the secret key,
 * caches each answer for a few minutes and returns a slim, public JSON list.
 *
 * Secrets and settings (Cloudflare dashboard > Workers > this Worker > Settings > Variables):
 *   RAILRADAR_KEY    secret, your RailRadar API key (never commit it)
 *   ALLOWED_ORIGINS  comma-separated origins allowed to call, default https://chahabhujacafe.github.io
 *   CACHE_SECONDS    how long one train's answer is reused, default 300
 *   MAX_TRAINS       most train numbers per request, default 15
 */
export default {
  async fetch(req, env, ctx) {
    const url = new URL(req.url);
    const allowed = (env.ALLOWED_ORIGINS || 'https://chahabhujacafe.github.io').split(',').map(s => s.trim());
    const origin = req.headers.get('Origin') || '';
    const cors = { 'Access-Control-Allow-Origin': allowed.includes(origin) ? origin : allowed[0], 'Vary': 'Origin' };
    if (req.method === 'OPTIONS') return new Response(null, { headers: { ...cors, 'Access-Control-Allow-Methods': 'GET', 'Access-Control-Max-Age': '86400' } });
    if (req.method !== 'GET' || url.pathname !== '/trains') return new Response('Not found', { status: 404, headers: cors });
    if (!env.RAILRADAR_KEY) return Response.json({ error: 'not_configured' }, { status: 503, headers: cors });
    const max = Number(env.MAX_TRAINS || 15), ttl = Number(env.CACHE_SECONDS || 300);
    const nums = [...new Set((url.searchParams.get('n') || '').split(','))].filter(n => /^\d{5}$/.test(n)).slice(0, max);
    const cache = caches.default, trains = [], errors = [];
    await Promise.all(nums.map(async n => {
      const key = new Request('https://koshal-live.cache/train/' + n);
      let hit = await cache.match(key);
      if (!hit) {
        let r;
        try { r = await fetch('https://api.railradar.in/v1/trains/' + n + '/live', { headers: { 'X-Api-Key': env.RAILRADAR_KEY, 'Accept': 'application/json' } }); }
        catch (e) { errors.push({ n, error: 'network' }); return; }
        if (!r.ok) { errors.push({ n, error: r.status }); return; }
        const j = await r.json(), d = j.data || {}, c = d.currentLocation || {}, t = d.train || {};
        const slim = {
          number: n, name: t.name || d.trainName || '', category: t.type || t.category || '',
          origin: t.source && (t.source.name || t.source.code) || '', destination: t.destination && (t.destination.name || t.destination.code) || '',
          isLive: !!d.isLive, status: d.status || '', trackingMode: d.trackingMode || '',
          station: c.stationCode || '', stationName: c.stationName || '', atStation: !!c.isHalt,
          progress: typeof c.segmentProgress === 'number' ? c.segmentProgress : null, bearing: c.bearingDegrees ?? null,
          kmFromOrigin: c.distanceFromOriginKm ?? null,
          previous: d.previousHalt && d.previousHalt.stationCode || '', next: d.nextHalt && d.nextHalt.stationCode || '', nextName: d.nextHalt && d.nextHalt.stationName || '',
          delay: d.delayMinutes ?? c.delayMinutes ?? null, speed: c.speedKmh ?? null,
          updated: d.lastUpdatedAt || (j.meta && j.meta.timestamp) || null,
          route: (d.route || []).map(s => [s.stationCode, s.scheduledArrival || null, s.scheduledDeparture || null, s.actualDeparture || null]).slice(0, 80)
        };
        hit = new Response(JSON.stringify(slim), { headers: { 'Content-Type': 'application/json', 'Cache-Control': 'max-age=' + ttl } });
        ctx.waitUntil(cache.put(key, hit.clone()));
      }
      trains.push(await hit.json());
    }));
    return Response.json({ source: 'RailRadar', fetchedAt: new Date().toISOString(), trains, errors }, { headers: { ...cors, 'Cache-Control': 'no-store' } });
  }
};
