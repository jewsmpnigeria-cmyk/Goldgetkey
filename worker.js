// Cloudflare Workers entry point (replaces vercel.json + api/index.js)
import site from './lib/site.js';
import script from './api/script.js';
import cronStats from './api/cron-stats.js';

const SECURITY = {
  'Strict-Transport-Security': 'max-age=63072000; includeSubDomains; preload',
  'X-Content-Type-Options': 'nosniff',
  'X-Frame-Options': 'SAMEORIGIN',
  'Referrer-Policy': 'strict-origin-when-cross-origin',
  'Permissions-Policy': 'geolocation=(), camera=(), microphone=()'
};

// Lets the (req, res) style files run unchanged
async function runNode(fn, request) {
  const url = new URL(request.url);
  const headers = {};
  let body = '';
  const res = {
    statusCode: 200,
    setHeader: (k, v) => { headers[k] = v; },
    end: (b = '') => { body = b; }
  };
  await fn({ url: url.pathname + url.search, method: request.method, headers: { host: url.host } }, res);
  return { statusCode: res.statusCode, headers, body };
}

export default {
  async fetch(request, env, ctx) {
    const url = new URL(request.url);
    let out;
    try {
      if (url.pathname === '/api/script') {
        out = await runNode(script, request);
      } else {
        out = await site.handler({
          rawUrl: url.href,
          path: url.pathname,
          httpMethod: request.method,
          queryStringParameters: Object.fromEntries(url.searchParams),
          waitUntil: p => ctx.waitUntil(p)
        });
      }
    } catch (e) {
      console.error(e);
      out = { statusCode: 500, headers: { 'content-type': 'text/plain' }, body: 'Server error' };
    }
    const headers = new Headers({ ...SECURITY, ...out.headers });
    if (url.pathname.startsWith('/api/')) headers.set('Cache-Control', 'no-store');
    return new Response(out.body || '', { status: out.statusCode || 200, headers });
  },

  // Daily stats (replaces Vercel Cron)
  async scheduled(controller, env, ctx) {
    ctx.waitUntil(runNode(cronStats, new Request('https://cron/')).then(r => console.log(r.body)));
  }
};
