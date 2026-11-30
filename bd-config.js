/* ══════════════════════════════════════════════════════════════
   Builder Dogs shared site config.

   EPN campaign ID: swap BD_CONFIG.EPN_CAMPID in this file only.
   All "Buy on eBay" links are built by bdEbaySearchUrl / bdEbayLinkHtml.

   Search query is "<card name> Doginal Dogs Legends". Many card names
   are common English words (Web, Bone, Hunter, Mary, Boost, Mini), so
   the set name is appended to keep results on this TCG rather than
   unrelated eBay listings. The set name is unique enough that unique
   names (Shiboshi, Gigatron) still return relevant results.
   ══════════════════════════════════════════════════════════════ */
window.BD_CONFIG = window.BD_CONFIG || {};
window.BD_CONFIG.EPN_CAMPID = 'EPN_CAMPAIGN_ID_PLACEHOLDER';

(function (w) {
  const SEARCH_SUFFIX = ' Doginal Dogs Legends';

  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, c => ({
      '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
    }[c]));
  }

  function searchQuery(cardName) {
    return String(cardName || '').trim() + SEARCH_SUFFIX;
  }

  function ebaySearchUrl(cardName) {
    const campid = (w.BD_CONFIG && w.BD_CONFIG.EPN_CAMPID) || 'EPN_CAMPAIGN_ID_PLACEHOLDER';
    const params = new URLSearchParams({
      _nkw: searchQuery(cardName),
      mkcid: '1',
      mkrid: '711-53200-19255-0',
      siteid: '0',
      campid: String(campid),
      toolid: '10001',
      mkevt: '1'
    });
    return 'https://www.ebay.com/sch/i.html?' + params.toString();
  }

  function ebayLinkHtml(cardName, opts) {
    opts = opts || {};
    const cls = opts.className || 'ebay-buy';
    const label = opts.label || 'Buy on eBay';
    if (!String(cardName || '').trim()) return '';
    const url = ebaySearchUrl(cardName);
    return '<a class="' + esc(cls) + '" href="' + esc(url) +
      '" target="_blank" rel="sponsored nofollow noopener"' +
      ' onclick="event.stopPropagation();">' + esc(label) + '</a>';
  }

  if (!document.getElementById('bd-ebay-css')) {
    const css = document.createElement('style');
    css.id = 'bd-ebay-css';
    css.textContent = [
      '.ebay-buy{display:inline-flex;align-items:center;justify-content:center;gap:6px;',
      'box-sizing:border-box;width:100%;min-height:40px;padding:0 12px;margin-top:8px;',
      'border-radius:8px;border:1px solid var(--orange,#f97316);background:transparent;',
      'color:var(--orange,#f97316);font-family:"Barlow Condensed","Arial Narrow",sans-serif;',
      'font-weight:700;font-size:13px;letter-spacing:0.8px;text-transform:uppercase;',
      'text-decoration:none;line-height:1;cursor:pointer;white-space:nowrap;',
      '-webkit-tap-highlight-color:transparent}',
      '.ebay-buy:hover,.ebay-buy:focus-visible{background:rgba(249,115,22,0.12);',
      'color:var(--gold,#f5c842);border-color:var(--gold,#f5c842)}',
      '.ebay-buy--compact{width:auto;min-height:36px;margin-top:0;padding:0 10px;font-size:12px;flex:none}',
      '.ebay-buy--tile{min-height:36px;margin-top:8px;padding:0 8px;font-size:12px}',
      '.px-ebay{padding:10px 14px 14px}',
      '.px-ebay .ebay-buy{margin-top:0}'
    ].join('');
    (document.head || document.documentElement).appendChild(css);
  }

  w.bdEbaySearchUrl = ebaySearchUrl;
  w.bdEbayLinkHtml = ebayLinkHtml;
})(window);
