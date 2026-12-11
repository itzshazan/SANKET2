// SANKET relay for Open-Meteo, run as a free Cloudflare Worker.
//
// Open-Meteo counts its free request limit per IP address, and Render's outgoing addresses are shared with
// other apps, so the limit runs out early there. For Workers, Open-Meteo counts per Cloudflare account
// ("Consider using Cloudflare Workers, as we apply limits per Cloudflare user" - open-meteo.com/en/terms),
// so SANKET gets its own allowance. Setup: DEPLOY.md, section "Open-Meteo relay".
//
// Only GET requests to the three Open-Meteo services SANKET uses are forwarded, and only with the secret
// RELAY_KEY (set in the Worker's settings), so nobody else can spend the allowance.

const UPSTREAM = {
  '/v1/forecast': 'https://api.open-meteo.com/v1/forecast',
  '/v1/elevation': 'https://api.open-meteo.com/v1/elevation',
  '/v1/archive': 'https://archive-api.open-meteo.com/v1/archive',
};

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    const upstream = UPSTREAM[url.pathname];
    if (request.method !== 'GET' || !upstream) {
      return new Response('Not found', { status: 404 });
    }
    if (!env.RELAY_KEY || request.headers.get('X-Relay-Key') !== env.RELAY_KEY) {
      return new Response('Forbidden', { status: 403 });
    }
    const res = await fetch(upstream + url.search, {
      headers: { 'User-Agent': 'SANKET-Landslide-EWS/2.0 (Cloudflare Worker relay)', Accept: 'application/json' },
    });
    // pass the answer through unchanged, including 429 and Retry-After, so SANKET's back-off still works
    return new Response(res.body, { status: res.status, headers: res.headers });
  },
};
