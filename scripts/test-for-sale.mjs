// Unit tests for functions/_lib/for-sale.js and the /api/listings handler (mocked network).
// Run: node scripts/test-for-sale.mjs
// All data below is synthetic test input; nothing here ships to a page.
import assert from 'node:assert/strict';
import { isRelevantTitle, tagEbayUrl, buildListings, trimShopProducts, parseCampidFromConfig } from '../functions/_lib/for-sale.js';
import { onRequestGet } from '../functions/api/listings.js';

const CAMP = '5339268762';
let n = 0; const t = (name, fn) => { fn(); n++; console.log('ok -', name); };
const ta = async (name, fn) => { await fn(); n++; console.log('ok -', name); };

t('filter keeps doginal / DDL patterns', () => {
  for (const s of ['Doginal Dogs Legends Atlas V065', 'DOGINAL holo Chico', 'DDL TCG Gigatron lot', 'ddl legends card', 'Doginaldogs sealed'])
    assert.equal(isRelevantTitle(s), true, s);
});
t('filter drops unrelated + junk', () => {
  for (const s of ['Squeaky dog toy plush', 'Pokemon Charizard holo', 'Dog chew toy set', 'Dog collar and leash', '', null,
                   'Doginal dog toy chew toy keyword spam', 'Large dog bed'])
    assert.equal(isRelevantTitle(s), false, String(s));
});
t('tag: uses itemAffiliateWebUrl when it carries our campid', () => {
  const u = tagEbayUrl({ itemAffiliateWebUrl: 'https://www.ebay.com/itm/1?mkevt=1&mkcid=1&campid=' + CAMP, itemWebUrl: 'https://www.ebay.com/itm/1' }, CAMP);
  assert.match(u, /campid=5339268762/); assert.match(u, /^https:\/\/www\.ebay\.com\/itm\/1/);
});
t('tag: falls back to itemWebUrl + EPN params (keeps existing query)', () => {
  const u = new URL(tagEbayUrl({ itemWebUrl: 'https://www.ebay.com/itm/2?hash=item1abc' }, CAMP));
  const p = Object.fromEntries(u.searchParams);
  assert.deepEqual({ ...p }, { hash: 'item1abc', mkcid: '1', mkrid: '711-53200-19255-0', siteid: '0', campid: CAMP, toolid: '10001', mkevt: '1' });
});
t('tag: wrong-campid affiliate URL is retagged; non-ebay hosts rejected', () => {
  const u = tagEbayUrl({ itemAffiliateWebUrl: 'https://www.ebay.com/itm/3?campid=999', itemWebUrl: 'https://www.ebay.com/itm/3' }, CAMP);
  assert.match(u, /campid=5339268762/);
  assert.equal(tagEbayUrl({ itemWebUrl: 'https://evil.example/itm/3' }, CAMP), '');
  assert.equal(tagEbayUrl({ itemWebUrl: 'https://notebay.com/itm/3' }, CAMP), '');
  assert.equal(tagEbayUrl({ itemWebUrl: 'http://www.ebay.com/itm/3' }, CAMP), '');
});
const mk = (id, title, seller, extra) => Object.assign({ itemId: id, title, seller: { username: seller }, price: { value: '10.00', currency: 'USD' },
  image: { imageUrl: 'https://i.ebayimg.com/x.jpg' }, itemWebUrl: 'https://www.ebay.com/itm/' + id, buyingOptions: ['FIXED_PRICE'] }, extra);
t('buildListings: dedupe by itemId, filter, exclude own from generic, price passthrough', () => {
  const a = [mk('1', 'Doginal Dogs card', 'x'), mk('2', 'Dog chew toy', 'y'), mk('3', 'DDL TCG lot', 'BooMetaX')];
  const b = [mk('1', 'Doginal Dogs card', 'x'), mk('4', 'Pokemon', 'z'), mk('5', 'Doginal holo', 'q', { buyingOptions: ['AUCTION'], currentBidPrice: { value: '7.50', currency: 'USD' }, bidCount: 2, itemEndDate: '2030-01-01T00:00:00.000Z' })];
  const gen = buildListings([a, b], { campid: CAMP });
  assert.deepEqual(gen.map(x => x.id), ['1', '5']);
  assert.equal(gen[1].price, '7.50'); assert.equal(gen[1].auction, true); assert.equal(gen[1].bids, 2);
  const own = buildListings([a, b], { campid: CAMP, pinnedOnly: true });
  assert.deepEqual(own.map(x => x.id), ['3']); assert.equal(own[0].pinned, true);
});
t('buildListings: items without price stay price:null (never invented)', () => {
  const r = buildListings([[mk('9', 'Doginal x', 's', { price: undefined })]], { campid: CAMP });
  assert.equal(r[0].price, null);
});
t('trimShopProducts: in-stock only, Builder Dogs vendor first, link built from handle', () => {
  const j = { products: [
    { id: 1, title: 'A', handle: 'a', vendor: 'Pack House by Peaches', images: [{ src: 'https://cdn.shopify.com/a.jpg' }], variants: [{ price: '10.00', available: true }] },
    { id: 2, title: 'B', handle: 'b', vendor: 'Builder Dogs', images: [{ src: 'https://cdn.shopify.com/b.jpg' }], variants: [{ price: '20.00', available: true }, { price: '25.00', available: true }] },
    { id: 3, title: 'C', handle: 'c', vendor: 'Builder Dogs', images: [{ src: 'https://cdn.shopify.com/c.jpg' }], variants: [{ price: '5.00', available: false }] }
  ] };
  const r = trimShopProducts(j, 'https://shop.builderdogs.com');
  assert.deepEqual(r.map(x => x.id), ['shop-2', 'shop-1']);
  assert.equal(r[0].url, 'https://shop.builderdogs.com/products/b'); assert.equal(r[0].from, true); assert.equal(r[0].price, '20.00');
});
import { readFileSync } from 'node:fs';
t('real bd-config.js parses to the live campaign ID', () => {
  assert.equal(parseCampidFromConfig(readFileSync(new URL('../bd-config.js', import.meta.url), 'utf8')), CAMP);
});

// ---- handler tests with mocked fetch / caches ----
const realFetch = globalThis.fetch;
const calls = [];
const store = new Map();
globalThis.caches = { default: { match: async k => store.get(k.url)?.clone(), put: async (k, r) => { store.set(k.url, r); } } };
const ASSETS = { fetch: async () => new Response(readFileSync(new URL('../bd-config.js', import.meta.url), 'utf8')) };
const shopJson = { products: [{ id: 7, title: 'Test Mug', handle: 'test-mug', vendor: 'Builder Dogs', images: [{ src: 'https://cdn.shopify.com/m.jpg' }], variants: [{ price: '12.00', available: true }] }] };
function mockFetch(handler) { globalThis.fetch = async (u, init) => { u = String(u); calls.push({ u, init }); return handler(u, init); }; }
const ctx = env => ({ request: new Request('https://preview.builderdogs.pages.dev/api/listings?x=1'), env: { ASSETS, ...env }, waitUntil() {} });

await ta('no keys: clean JSON fallback with shop merch, no eBay calls', async () => {
  mockFetch(u => u.includes('shop.builderdogs.com') ? Response.json(shopJson) : new Response('no', { status: 500 }));
  calls.length = 0; store.clear();
  const res = await onRequestGet(ctx({}));
  assert.equal(res.status, 200); assert.match(res.headers.get('content-type'), /json/);
  const b = await res.json();
  assert.equal(b.ok, true); assert.equal(b.ebay.status, 'not_configured'); assert.equal(b.own.shop.length, 1); assert.deepEqual(b.listings, []);
  assert.ok(!calls.some(c => c.u.includes('api.ebay.com')));
  assert.ok(!JSON.stringify(b).includes('EBAY_CLIENT'));
});
await ta('keys set: token cached, headers right, tagged URLs, response cached', async () => {
  let tokenCalls = 0;
  mockFetch((u, init) => {
    if (u.includes('shop.builderdogs.com')) return Response.json(shopJson);
    if (u.includes('/identity/v1/oauth2/token')) { tokenCalls++; return Response.json({ access_token: 'TOK', expires_in: 7200 }); }
    if (u.includes('item_summary/search')) {
      const own = decodeURIComponent(u).includes('sellers:{boometax}');
      return Response.json({ itemSummaries: own ? [mk('10', 'DDL Legends bundle', 'boometax')] : [mk('11', 'Doginal Dogs Atlas', 'zed'), mk('12', 'Dog toy', 'zed')] });
    }
    return new Response('?', { status: 404 });
  });
  calls.length = 0; store.clear();
  const res = await onRequestGet(ctx({ EBAY_CLIENT_ID: 'id', EBAY_CLIENT_SECRET: 'sec' }));
  const b = await res.json();
  assert.equal(b.ebay.status, 'ok'); assert.deepEqual(b.own.ebay.map(x => x.id), ['10']); assert.deepEqual(b.listings.map(x => x.id), ['11']);
  assert.match(b.listings[0].url, /campid=5339268762/);
  const tok = calls.find(c => c.u.includes('oauth2/token'));
  assert.equal(tok.init.headers.authorization, 'Basic ' + btoa('id:sec')); assert.match(tok.init.body, /scope=https%3A%2F%2Fapi\.ebay\.com%2Foauth%2Fapi_scope/);
  const br = calls.find(c => c.u.includes('item_summary/search'));
  assert.equal(br.init.headers['x-ebay-c-marketplace-id'], 'EBAY_US'); assert.equal(br.init.headers['x-ebay-c-enduserctx'], 'affiliateCampaignId=5339268762');
  assert.match(res.headers.get('cache-control'), /s-maxage=1200/);
  assert.ok(!JSON.stringify(b).includes('TOK') && !JSON.stringify(b).includes('sec'));
  const before = calls.length;
  await onRequestGet(ctx({ EBAY_CLIENT_ID: 'id', EBAY_CLIENT_SECRET: 'sec' }));
  assert.equal(calls.length, before, 'second request served from edge cache');
  assert.equal(tokenCalls, 1);
});
await ta('bad keys: eBay 401 on token -> clean JSON, status auth_error, shop merch still present, short cache', async () => {
  mockFetch(u => u.includes('shop.builderdogs.com') ? Response.json(shopJson) : new Response('{}', { status: 401 }));
  store.clear();
  // new isolate state isn't resettable; token memo may exist, so force via a Browse 401 too (handled the same way)
  const res = await onRequestGet(ctx({ EBAY_CLIENT_ID: 'bad', EBAY_CLIENT_SECRET: 'bad' }));
  const b = await res.json();
  assert.equal(res.status, 200); assert.equal(b.ebay.status, 'auth_error'); assert.equal(b.own.shop.length, 1);
  assert.match(res.headers.get('cache-control'), /s-maxage=300/);
});
await ta('shop down + no keys: still valid JSON', async () => {
  mockFetch(() => { throw new Error('network'); });
  store.clear();
  const b = await (await onRequestGet(ctx({}))).json();
  assert.equal(b.ok, true); assert.deepEqual(b.own.shop, []);
});
globalThis.fetch = realFetch;
console.log('\n' + n + ' tests passed');
