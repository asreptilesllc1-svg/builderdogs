/* Builder Dogs holiday touch: Merry Christmas banner + light snowfall.
   Shows through Jan 1, 2027 23:59:59 CST (2027-01-02T05:59:59Z), then hides itself.
   Add ?xmas=1 to any page URL to preview it after that date.
   Closing the banner is remembered in localStorage (the snowfall stops too). */
(function () {
  'use strict';
  var END = Date.UTC(2027, 0, 2, 5, 59, 59); // Jan 1, 2027 23:59:59 CST
  var KEY = 'bd-xmas-2026-dismissed';
  var force = /[?&]xmas=1(?:&|$)/.test(location.search);
  if (!force && Date.now() > END) return;
  try { if (!force && localStorage.getItem(KEY) === '1') return; } catch (e) {}

  function start() {
    if (document.getElementById('bd-xmas')) return;
    var reduce = false;
    try { reduce = window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches; } catch (e) {}

    var css = document.createElement('style');
    css.id = 'bd-xmas-style';
    css.textContent =
      '#bd-xmas{position:relative;z-index:70;display:flex;align-items:center;justify-content:center;gap:12px;' +
      'padding:8px 48px 8px 14px;background:linear-gradient(90deg,#14100c 0%,#1d1510 45%,#241512 100%);' +
      'border-bottom:1px solid rgba(245,200,66,.45);box-shadow:inset 0 -2px 0 rgba(160,32,40,.55);' +
      'color:#f0ece0;font-family:inherit;line-height:1.25}' +
      '#bd-xmas .bd-xmas-card{flex:none;width:34px;height:46px;border-radius:4px;object-fit:cover;' +
      'border:1px solid rgba(245,200,66,.7);box-shadow:0 0 10px rgba(245,200,66,.25);background:#111}' +
      '#bd-xmas .bd-xmas-text{display:flex;flex-direction:column;gap:1px;min-width:0}' +
      '#bd-xmas .bd-xmas-title{font-weight:700;font-size:16px;letter-spacing:.3px;color:#f5c842}' +
      '#bd-xmas .bd-xmas-title .bd-xmas-star{color:#d64545;margin:0 6px}' +
      '#bd-xmas .bd-xmas-sub{font-size:12.5px;color:#cfc7b8}' +
      '#bd-xmas .bd-xmas-close{position:absolute;right:8px;top:50%;transform:translateY(-50%);width:34px;height:34px;' +
      'border:0;border-radius:50%;background:transparent;color:#f0ece0;font-size:24px;line-height:1;cursor:pointer}' +
      '#bd-xmas .bd-xmas-close:hover,#bd-xmas .bd-xmas-close:focus-visible{background:rgba(245,200,66,.15);color:#f5c842;outline:none}' +
      '#bd-xmas-snow{position:fixed;inset:0;width:100%;height:100%;pointer-events:none;z-index:65}' +
      '@media (max-width:520px){#bd-xmas{gap:10px;padding:7px 42px 7px 10px;justify-content:flex-start}' +
      '#bd-xmas .bd-xmas-card{width:30px;height:41px}#bd-xmas .bd-xmas-title{font-size:15px}#bd-xmas .bd-xmas-sub{font-size:12px}}' +
      '@media print{#bd-xmas,#bd-xmas-snow{display:none!important}}';
    document.head.appendChild(css);

    var bar = document.createElement('div');
    bar.id = 'bd-xmas';
    bar.setAttribute('role', 'region');
    bar.setAttribute('aria-label', 'Holiday greeting');
    bar.innerHTML =
      '<img class="bd-xmas-card" src="/img/cards/360/V116.webp" data-orig="https://ddltcg.com/card_renders/V116.png" ' +
      'alt="Santa Gary promo card" width="34" height="46" decoding="async" ' +
      'onerror="if(window.ddlImgErr&&ddlImgErr(this))return;if(this.src.indexOf(\'ddltcg.com\')<0){this.src=this.getAttribute(\'data-orig\');}else{this.style.visibility=\'hidden\';}">' +
      '<div class="bd-xmas-text">' +
      '<div class="bd-xmas-title"><span aria-hidden="true">🎄</span> Merry Christmas from Builder Dogs! <span class="bd-xmas-star" aria-hidden="true">✦</span></div>' +
      '<div class="bd-xmas-sub">Happy holidays from the pack, featuring Santa Gary</div>' +
      '</div>' +
      '<button type="button" class="bd-xmas-close" aria-label="Close holiday banner">&times;</button>';
    document.body.insertBefore(bar, document.body.firstChild);

    var canvas = null, raf = 0, onResize = null;
    function stopSnow() {
      if (raf) cancelAnimationFrame(raf);
      raf = 0;
      if (onResize) window.removeEventListener('resize', onResize);
      if (canvas && canvas.parentNode) canvas.parentNode.removeChild(canvas);
      canvas = null;
    }
    bar.querySelector('.bd-xmas-close').addEventListener('click', function () {
      try { localStorage.setItem(KEY, '1'); } catch (e) {}
      stopSnow();
      if (bar.parentNode) bar.parentNode.removeChild(bar);
    });

    if (reduce) return;
    canvas = document.createElement('canvas');
    canvas.id = 'bd-xmas-snow';
    canvas.setAttribute('aria-hidden', 'true');
    document.body.appendChild(canvas);
    var ctx = canvas.getContext('2d');
    if (!ctx) { stopSnow(); return; }
    var W = 0, H = 0, flakes = [];
    function resize() {
      var dpr = Math.min(window.devicePixelRatio || 1, 2);
      W = window.innerWidth; H = window.innerHeight;
      canvas.width = Math.round(W * dpr); canvas.height = Math.round(H * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    }
    onResize = resize;
    window.addEventListener('resize', onResize);
    resize();
    var count = W < 600 ? 24 : 32;
    for (var i = 0; i < count; i++) {
      flakes.push({
        x: Math.random() * W, y: Math.random() * H,
        r: 1 + Math.random() * 2.2,
        vy: 0.25 + Math.random() * 0.55,
        drift: Math.random() * Math.PI * 2,
        sway: 0.2 + Math.random() * 0.4,
        a: 0.35 + Math.random() * 0.45
      });
    }
    var last = 0;
    function frame(t) {
      raf = requestAnimationFrame(frame);
      if (document.hidden) return;
      var dt = last ? Math.min(3, (t - last) / 16.67) : 1;
      last = t;
      ctx.clearRect(0, 0, W, H);
      for (var j = 0; j < flakes.length; j++) {
        var f = flakes[j];
        f.y += f.vy * dt;
        f.drift += 0.01 * dt;
        f.x += Math.sin(f.drift) * f.sway * dt;
        if (f.y > H + 4) { f.y = -4; f.x = Math.random() * W; }
        if (f.x > W + 4) f.x = -4; else if (f.x < -4) f.x = W + 4;
        ctx.beginPath();
        ctx.fillStyle = 'rgba(255,255,255,' + f.a.toFixed(2) + ')';
        ctx.arc(f.x, f.y, f.r, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    raf = requestAnimationFrame(frame);
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start);
  else start();
})();
