/* Pure helpers for /api/listings (no network, no env), so they can be unit-tested.
 *
 * RELEVANCE FILTER (applies to the generic eBay search results only; Adam's own
 * seller listings and his Shopify merch are pinned and never filtered by title):
 *   KEEP  a title if it contains "doginal" (case-insensitive), OR matches a clear
 *         Doginal Dogs Legends pattern: "ddl tcg", "ddl legends", "ddl card(s)",
 *         "doginal dogs", "dogs legends tcg".
 *   DROP  anything that matches the junk list (dog toys, chew toys, pet beds,
 *         collars, leashes, dog food/treats, harnesses, etc.), even if it also
 *         contains "doginal". Keyword-stuffed pet listings are junk.
 *   DROP  listings with no title, no usable image-or-link, or a link that is not on ebay.com.
 */

export const DEFAULT_CAMPID = '5339268762';
export const EPN_PARAMS = { mkcid: '1', mkrid: '711-53200-19255-0', siteid: '0', toolid: '10001', mkevt: '1' };

const DDL_PATTERNS = [
  /\bddl\s*(tcg|legends|cards?)\b/i,
  /\bdoginal\s*dogs?\b/i,
  /\bdogs\s+legends\s+(tcg|card|cards)\b/i
];

const JUNK_PATTERNS = [
  /\b(dog|pet|puppy|chew|squeak(y|er)?|plush)\s+toys?\b/i,
  /\bchew\s+toys?\b/i,
  /\b(dog|pet|puppy)\s+(bed|beds|collar|collars|leash|leashes|harness|harnesses|food|treats?|bowl|bowls|crate|clothes|costume|sweater|raincoat)\b/i,
  /\bleash(es)?\b/i,
  /\bsqueaky\b/i
];

export function isRelevantTitle(title) {
  const t = String(title || '').trim();
  if (!t) return false;
  if (JUNK_PATTERNS.some(re => re.test(t))) return false;
  if (/doginal/i.test(t)) return true;
  return DDL_PATTERNS.some(re => re.test(t));
}

function isEbayHost(host) {
  return host === 'ebay.com' || host.endsWith('.ebay.com');
}

/** Returns an EPN-tagged https eBay URL, or '' if the item has no usable eBay URL. */
export function tagEbayUrl(item, campid) {
  campid = String(campid || DEFAULT_CAMPID);
  // Preferred: the URL eBay itself builds when X-EBAY-C-ENDUSERCTX carries our campaign.
  const aff = item && item.itemAffiliateWebUrl;
  if (aff) {
    try {
      const u = new URL(aff);
      if (u.protocol === 'https:' && isEbayHost(u.hostname) && u.searchParams.get('campid') === campid) return u.toString();
    } catch (e) { /* fall through */ }
  }
  // Fallback: tag the plain item URL ourselves.
  try {
    const u = new URL(item && item.itemWebUrl);
    if (u.protocol !== 'https:' || !isEbayHost(u.hostname)) return '';
    for (const k of Object.keys(EPN_PARAMS)) u.searchParams.set(k, EPN_PARAMS[k]);
    u.searchParams.set('campid', campid);
    return u.toString();
  } catch (e) {
    return '';
  }
}

/** Trim a Browse itemSummary down to what the page needs. Never invents values. */
export function trimItem(it, campid, pinned) {
  const url = tagEbayUrl(it, campid);
  if (!it || !it.itemId || !it.title || !url) return null;
  const opts = Array.isArray(it.buyingOptions) ? it.buyingOptions : [];
  const isAuction = opts.includes('AUCTION');
  const money = isAuction && it.currentBidPrice ? it.currentBidPrice : it.price;
  const img = (it.image && it.image.imageUrl) ||
    (Array.isArray(it.thumbnailImages) && it.thumbnailImages[0] && it.thumbnailImages[0].imageUrl) || '';
  return {
    id: String(it.itemId),
    title: String(it.title).slice(0, 200),
    price: money && money.value != null ? String(money.value) : null,
    currency: money && money.currency ? String(money.currency) : null,
    buyingOptions: opts,
    auction: isAuction,
    bids: isAuction && typeof it.bidCount === 'number' ? it.bidCount : null,
    endsAt: isAuction && it.itemEndDate ? String(it.itemEndDate) : null,
    condition: it.condition ? String(it.condition) : null,
    image: /^https:\/\//i.test(img) ? img : '',
    url,
    seller: it.seller && it.seller.username ? String(it.seller.username) : null,
    pinned: !!pinned
  };
}

/** Merge Browse itemSummaries into one deduped (by itemId), filtered list. */
export function buildListings(summaryLists, { campid, ownSellerLower = 'boometax', pinnedOnly = false, limit = 24 } = {}) {
  const seen = new Set();
  const out = [];
  for (const list of summaryLists) {
    for (const it of list || []) {
      if (!it || !it.itemId || seen.has(String(it.itemId))) continue;
      const isOwn = !!(it.seller && String(it.seller.username || '').toLowerCase() === ownSellerLower);
      if (pinnedOnly !== isOwn) continue;
      if (!pinnedOnly && !isRelevantTitle(it.title)) continue;
      const t = trimItem(it, campid, isOwn);
      if (!t) continue;
      seen.add(String(it.itemId));
      out.push(t);
      if (out.length >= limit) return out;
    }
  }
  return out;
}

/** Shopify products.json -> a few in-stock products, Builder Dogs vendor first. */
export function trimShopProducts(json, base, max = 8) {
  const products = (json && Array.isArray(json.products)) ? json.products : [];
  const rows = [];
  for (const p of products) {
    const variants = Array.isArray(p.variants) ? p.variants : [];
    const avail = variants.filter(v => v && v.available !== false && v.price != null);
    if (!p.handle || !p.title || !avail.length) continue;
    const prices = avail.map(v => Number(v.price)).filter(n => isFinite(n));
    if (!prices.length) continue;
    const img = (p.images && p.images[0] && p.images[0].src) || (variants[0] && variants[0].featured_image && variants[0].featured_image.src) || '';
    if (!/^https:\/\//i.test(img)) continue;
    rows.push({
      id: 'shop-' + p.id,
      title: String(p.title).slice(0, 200),
      price: Math.min.apply(null, prices).toFixed(2),
      currency: 'USD',
      from: prices.length > 1 && Math.min.apply(null, prices) !== Math.max.apply(null, prices),
      image: img,
      url: base.replace(/\/$/, '') + '/products/' + encodeURIComponent(p.handle),
      vendor: p.vendor || ''
    });
  }
  // Own-brand vendor first, then the rest in the shop's own order.
  rows.sort((a, b) => (b.vendor === 'Builder Dogs') - (a.vendor === 'Builder Dogs'));
  return rows.slice(0, max);
}

export function parseCampidFromConfig(src) {
  const m = /EPN_CAMPID\s*=\s*['"](\d{6,})['"]/.exec(String(src || ''));
  return m ? m[1] : '';
}
