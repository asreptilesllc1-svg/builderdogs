/* GET /api/listings  - "For sale now" data for market.html.
 *
 * Cloudflare Pages Function. Server-side only: EBAY_CLIENT_ID / EBAY_CLIENT_SECRET
 * (encrypted env vars) and the OAuth token never reach the browser.
 *
 *  - eBay Browse API item_summary/search with an application token
 *    (client-credentials grant, scope https://api.ebay.com/oauth/api_scope, read-only).
 *  - Token cached ~2h (isolate memory + Cache API). Whole response cached at the edge
 *    for 20 min when eBay answered, 5 min when it didn't, so eBay calls stay tiny.
 *  - EPN campaign ID is read from /bd-config.js (BD_CONFIG.EPN_CAMPID), the same
 *    single source of truth the Buy on eBay links use.
 *  - Pinned: Adam's eBay seller "boometax" listings + shop.builderdogs.com merch.
 *  - Without keys it still returns the shop merch with ebay.status = "not_configured".
 *
 * Filtering/tagging logic lives in ../_lib/for-sale.js (unit tested in tests/).
 */
import { DEFAULT_CAMPID, buildListings, trimShopProducts, parseCampidFromConfig } from '../_lib/for-sale.js';

const OWN_SELLER = 'boometax';
const SHOP_BASE = 'https://shop.builderdogs.com';
const EBAY_API = 'https://api.ebay.com';
const SCOPE = 'https://api.ebay.com/oauth/api_scope';
const GENERIC_QUERIES = ['doginal dogs legends', 'doginal dogs', 'DDL TCG doginal'];
// Adam's own listings may not say "doginal" in the title, so the seller query is broader (OR syntax).
const OWN_QUERY = '(doginal,ddl,legends,dog,dogs)';
const OK_TTL = 20 * 60;   // seconds
const ERR_TTL = 5 * 60;
const FETCH_TIMEOUT_MS = 8000;

let tokenMem = null;      // { token, exp }
let campMem = null;       // { id, exp }

function json(body, ttl) {
  return new Response(JSON.stringify(body), {
    status: 200,
    headers: {
      'content-type': 'application/json; charset=utf-8',
      'cache-control': 'public, max-age=300, s-maxage=' + ttl,
      'x-content-type-options': 'nosniff'
    }
  });
}

async function timedFetch(url, init) {
  const ctl = new AbortController();
  const t = setTimeout(() => ctl.abort(), FETCH_TIMEOUT_MS);
  try { return await fetch(url, Object.assign({}, init, { signal: ctl.signal })); }
  finally { clearTimeout(t); }
}

async function getCampid(request, env) {
  if (campMem && campMem.exp > Date.now()) return campMem.id;
  let id = '';
  try {
    const u = new URL('/bd-config.js', request.url);
    const res = env && env.ASSETS ? await env.ASSETS.fetch(u) : await fetch(u);
    if (res.ok) id = parseCampidFromConfig(await res.text());
  } catch (e) { /* use default */ }
  id = id || DEFAULT_CAMPID;
  campMem = { id, exp: Date.now() + 10 * 60 * 1000 };
  return id;
}

async function getToken(env, cache) {
  if (tokenMem && tokenMem.exp > Date.now()) return tokenMem.token;
  const key = new Request('https://builderdogs.com/__cache/ebay-app-token');
  try {
    const hit = cache && await cache.match(key);
    if (hit) {
      const d = await hit.json();
      if (d.token && d.exp > Date.now()) { tokenMem = d; return d.token; }
    }
  } catch (e) { /* ignore */ }

  const basic = btoa(env.EBAY_CLIENT_ID + ':' + env.EBAY_CLIENT_SECRET);
  const res = await timedFetch(EBAY_API + '/identity/v1/oauth2/token', {
    method: 'POST',
    headers: { 'content-type': 'application/x-www-form-urlencoded', authorization: 'Basic ' + basic },
    body: 'grant_type=client_credentials&scope=' + encodeURIComponent(SCOPE)
  });
  if (!res.ok) { const e = new Error('token_http_' + res.status); e.code = 'auth_error'; throw e; }
  const d = await res.json();
  if (!d.access_token) { const e = new Error('token_missing'); e.code = 'auth_error'; throw e; }
  const ttl = Math.max(60, (Number(d.expires_in) || 7200) - 300);   // refresh 5 min early
  tokenMem = { token: d.access_token, exp: Date.now() + ttl * 1000 };
  try {
    if (cache) await cache.put(key, new Response(JSON.stringify(tokenMem), {
      headers: { 'content-type': 'application/json', 'cache-control': 'max-age=' + ttl }
    }));
  } catch (e) { /* ignore */ }
  return tokenMem.token;
}

async function browse(token, campid, q, extraFilter) {
  const p = new URLSearchParams({ q, limit: '40', sort: 'newlyListed' });
  const filters = ['buyingOptions:{FIXED_PRICE|AUCTION|BEST_OFFER}'];
  if (extraFilter) filters.push(extraFilter);
  p.set('filter', filters.join(','));
  const res = await timedFetch(EBAY_API + '/buy/browse/v1/item_summary/search?' + p.toString(), {
    headers: {
      authorization: 'Bearer ' + token,
      'x-ebay-c-marketplace-id': 'EBAY_US',
      'x-ebay-c-enduserctx': 'affiliateCampaignId=' + campid,
      accept: 'application/json'
    }
  });
  if (res.status === 401 || res.status === 403) { tokenMem = null; const e = new Error('browse_http_' + res.status); e.code = 'auth_error'; throw e; }
  if (!res.ok) { const e = new Error('browse_http_' + res.status); e.code = res.status === 429 ? 'rate_limited' : 'error'; throw e; }
  const d = await res.json();
  return Array.isArray(d.itemSummaries) ? d.itemSummaries : [];
}

// Returns { items, status }; never throws.
async function getShop() {
  try {
    const res = await timedFetch(SHOP_BASE + '/products.json?limit=60', {
      headers: { accept: 'application/json', 'user-agent': 'BuilderDogs-Market/1.0 (+https://builderdogs.com)' }
    });
    if (!res.ok) return { items: [], status: 'http_' + res.status };
    const items = trimShopProducts(await res.json(), SHOP_BASE, 8);
    return { items, status: items.length ? 'ok' : 'empty' };
  } catch (e) { return { items: [], status: 'error' }; }
}

async function build(request, env, cache) {
  const campid = await getCampid(request, env);
  const shopP = getShop();
  const out = {
    ok: true,
    generatedAt: new Date().toISOString(),
    campid,
    ebay: { status: 'not_configured' },
    own: { seller: OWN_SELLER, ebay: [], shop: [] },
    listings: []
  };
  let ttl = ERR_TTL;

  if (env.EBAY_CLIENT_ID && env.EBAY_CLIENT_SECRET) {
    try {
      const token = await getToken(env, cache);
      const jobs = [
        browse(token, campid, OWN_QUERY, 'sellers:{' + OWN_SELLER + '}'),
        ...GENERIC_QUERIES.map(q => browse(token, campid, q))
      ];
      const settled = await Promise.allSettled(jobs);
      const good = settled.filter(s => s.status === 'fulfilled').map(s => s.value);
      if (!good.length) {
        const r = settled[0].reason;
        out.ebay = { status: (r && r.code) || 'error' };
      } else {
        const lists = settled.map(s => s.status === 'fulfilled' ? s.value : []);
        out.own.ebay = buildListings([lists[0]], { campid, ownSellerLower: OWN_SELLER, pinnedOnly: true, limit: 12 });
        out.listings = buildListings(lists, { campid, ownSellerLower: OWN_SELLER, pinnedOnly: false, limit: 24 });
        out.ebay = { status: 'ok', partial: good.length < settled.length };
        if (!out.ebay.partial) ttl = OK_TTL;
      }
    } catch (e) {
      out.ebay = { status: e.code || 'error' };
    }
  }
  const shop = await shopP;
  out.own.shop = shop.items;
  out.shopStatus = shop.status;
  if (!shop.items.length) ttl = Math.min(ttl, 60);   // don't pin an empty shop for long
  return { out, ttl };
}

export async function onRequestGet(context) {
  const { request, env } = context;
  let cache = null;
  try { cache = caches.default; } catch (e) { /* not available */ }

  // Query strings are ignored on purpose: one cache entry, no way to bust it from outside.
  const cacheKey = new Request(new URL('/api/listings', request.url).toString(), { method: 'GET' });
  try {
    const hit = cache && await cache.match(cacheKey);
    if (hit) return hit;
  } catch (e) { /* ignore */ }

  let built;
  try {
    built = await build(request, env || {}, cache);
  } catch (e) {
    return json({ ok: false, error: 'unavailable', ebay: { status: 'error' }, own: { seller: OWN_SELLER, ebay: [], shop: [] }, listings: [] }, 60);
  }
  const res = json(built.out, built.ttl);
  try {
    if (cache) {
      const p = cache.put(cacheKey, res.clone());
      if (typeof context.waitUntil === 'function') context.waitUntil(p); else await p;
    }
  } catch (e) { /* ignore */ }
  return res;
}
