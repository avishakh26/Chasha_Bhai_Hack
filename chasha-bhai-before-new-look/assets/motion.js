/* Motion layer: decoration only, no data or API logic. If this file fails to load, nothing on the page
   is hidden. Visitors who ask for reduced motion get a still page (one drawn frame in the hero).
   Nothing loops for ever: the field and the headline settle, which also saves battery on farmers' phones. */
(function () {
  'use strict';
  var root = document.documentElement;
  var still = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  var finePointer = window.matchMedia('(hover: hover) and (pointer: fine)').matches;
  var canSee = 'IntersectionObserver' in window;
  var each = function (sel, fn) { Array.prototype.forEach.call(document.querySelectorAll(sel), fn); };

  fieldLines();
  if (still || !canSee) return;
  root.classList.add('mo');
  headline();
  titles();
  cropStrip();
  steps();
  freshReadings();
  navPill();
  sparks();
  if (finePointer) { cardGlow(); tilt(); }

  // ---- hero background: furrows of a field in perspective, stirred by wind and by the pointer
  function fieldLines() {
    var cv = document.querySelector('.field-lines'), ctx = cv && cv.getContext('2d');
    if (!ctx) return;
    var hero = cv.parentElement, W = 0, H = 0, color = '', t = 40, energy = 0, until = 0, last = 0, raf = 0, seen = false;
    var ptr = { x: -9999, y: 0, pull: 0 };
    var saveData = navigator.connection && navigator.connection.saveData;
    var frozen = still || !canSee || saveData || (navigator.deviceMemory && navigator.deviceMemory <= 1);

    function size() {
      var dpr = Math.min(window.devicePixelRatio || 1, 1.5);
      W = cv.clientWidth; H = cv.clientHeight;
      cv.width = Math.round(W * dpr); cv.height = Math.round(H * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    }
    function ink() { color = getComputedStyle(root).getPropertyValue('--accent').trim(); }
    function draw() {
      ctx.clearRect(0, 0, W, H);
      ctx.strokeStyle = color; ctx.lineWidth = 1.1;
      var n = W < 700 ? 16 : 26, step = W < 700 ? 14 : 18, top = H * (W > 960 ? 0.4 : 0.05);
      for (var i = 0; i < n; i++) {
        var d = i / (n - 1), base = top + (H - top) * Math.pow(d, 1.55), amp = 6 + 26 * d;
        ctx.globalAlpha = 0.1 + 0.3 * d;
        ctx.beginPath();
        for (var x = -step; x <= W + step; x += step) {
          var u = x / 1000;
          var y = base + amp * (Math.sin(u * 3.1 + t * 0.22 + d * 2.4) + 0.5 * Math.sin(u * 7.3 - t * 0.31 + d * 5));
          if (ptr.pull > 0.01) {
            var dx = (x - ptr.x) / 150, dy = (base - ptr.y) / 90;
            y += (base < ptr.y ? -1 : 1) * 20 * ptr.pull * Math.exp(-dx * dx - dy * dy);
          }
          if (x < 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
        }
        ctx.stroke();
      }
      ctx.globalAlpha = 1;
    }
    function frame(now) {
      raf = 0;
      if (now - last >= 32) { // ~30 fps is enough for wind
        var dt = Math.min((now - last) / 1000, 0.1), blowing = now < until;
        last = now;
        energy += ((blowing ? 1 : 0) - energy) * Math.min(1, dt * 1.6);
        ptr.pull += ((blowing && ptr.x > -999 ? 1 : 0) - ptr.pull) * Math.min(1, dt * 4);
        t += dt * energy * 2.2;
        draw();
        if (!blowing && energy < 0.01 && ptr.pull < 0.01) return; // settled
      }
      if (seen && !document.hidden) raf = requestAnimationFrame(frame);
    }
    function wind(ms) {
      if (frozen) return;
      until = Math.max(until, performance.now() + ms);
      if (!raf && seen && !document.hidden) { last = performance.now() - 33; raf = requestAnimationFrame(frame); }
    }

    size(); ink(); draw();
    document.addEventListener('themechange', function () { ink(); draw(); });
    if ('ResizeObserver' in window) new ResizeObserver(function () {
      if (cv.clientWidth !== W || cv.clientHeight !== H) { size(); draw(); }
    }).observe(cv);
    if (frozen) return;
    new IntersectionObserver(function (es) { seen = es[es.length - 1].isIntersecting; if (seen) wind(9000); }).observe(cv);
    document.addEventListener('visibilitychange', function () { if (!document.hidden) wind(3000); });
    if (finePointer) {
      hero.addEventListener('pointermove', function (e) {
        var r = cv.getBoundingClientRect(); ptr.x = e.clientX - r.left; ptr.y = e.clientY - r.top; wind(2500);
      }, { passive: true });
      hero.addEventListener('pointerleave', function () { ptr.x = -9999; });
    }
  }

  // ---- headline: photo -> weather -> satellite, two rounds, then it rests on the first
  function headline() {
    var words = document.querySelectorAll('.rot > span'), i = 0, left = words.length * 2;
    if (words.length < 2) return;
    var timer = setInterval(function () {
      if (document.hidden) return;
      var cur = words[i]; i = (i + 1) % words.length;
      Array.prototype.forEach.call(words, function (w) { w.classList.remove('out'); });
      cur.classList.remove('on'); cur.classList.add('out');
      words[i].classList.add('on');
      if (--left === 0) clearInterval(timer);
    }, 2400);
  }

  // ---- section titles: split by word, never by letter (that would break Bangla conjuncts)
  function titles() {
    var io = new IntersectionObserver(function (es) {
      es.forEach(function (e) { if (e.isIntersecting) { e.target.classList.add('in'); io.unobserve(e.target); } });
    }, { rootMargin: '0px 0px -8% 0px' });
    each('.section-head h2, .upload-head h2', function (h) {
      if (h.children.length) return;
      var parts = h.textContent.trim().split(/\s+/);
      h.textContent = '';
      parts.forEach(function (p, i) {
        var s = document.createElement('span');
        s.className = 'w'; s.style.setProperty('--i', i); s.textContent = p;
        if (i) h.appendChild(document.createTextNode(' '));
        h.appendChild(s);
      });
      h.classList.add('mo-head');
      io.observe(h);
    });
  }

  // run fn at most once per frame while the page scrolls or resizes
  function onScroll(fn) {
    var queued = false;
    var run = function () { queued = false; fn(); };
    var ask = function () { if (!queued) { queued = true; requestAnimationFrame(run); } };
    window.addEventListener('scroll', ask, { passive: true });
    window.addEventListener('resize', ask);
    ask();
  }

  function cropStrip() {
    var track = document.querySelector('.crops-track'), list = track && track.querySelector('ul');
    if (!list) return;
    for (var i = 0; i < 3; i++) {
      var c = list.cloneNode(true); c.setAttribute('aria-hidden', 'true'); track.appendChild(c);
    }
    onScroll(function () {
      var w = list.offsetWidth; if (!w) return;
      track.style.transform = 'translate3d(' + -((window.scrollY * 0.45) % w) + 'px,0,0)';
    });
  }

  function steps() {
    var box = document.querySelector('.steps'); if (!box) return;
    var items = box.querySelectorAll('li');
    onScroll(function () {
      var r = box.getBoundingClientRect(), vh = window.innerHeight;
      var p = Math.max(0, Math.min(1, (vh * 0.85 - r.top) / (vh * 0.3 + r.height * 0.5)));
      box.style.setProperty('--p', p.toFixed(3));
      for (var i = 0; i < items.length; i++) items[i].classList.toggle('on', p > 0 && p >= i / (items.length - 1) - 0.02);
    });
  }

  // ---- a new temperature, confidence or greenness value comes into focus; the number itself is never faked
  function freshReadings() {
    if (!('MutationObserver' in window)) return;
    ['wTemp', 'fConf', 'satNdvi'].forEach(function (id) {
      var el = document.getElementById(id); if (!el) return;
      new MutationObserver(function () {
        if (el.classList.contains('shimmer-text')) return;
        el.classList.remove('fresh'); void el.offsetWidth; el.classList.add('fresh');
      }).observe(el, { childList: true, characterData: true, subtree: true });
    });
  }

  function navPill() {
    var ul = document.querySelector('.nav-links'); if (!ul) return;
    var pill = document.createElement('li');
    pill.className = 'nav-pill'; pill.setAttribute('aria-hidden', 'true');
    ul.insertBefore(pill, ul.firstChild);
    var place = function () {
      var a = ul.querySelector('a[aria-current="true"]');
      pill.style.opacity = a ? 1 : 0;
      if (a) { pill.style.width = a.offsetWidth + 'px'; pill.style.transform = 'translateX(' + a.parentElement.offsetLeft + 'px)'; }
    };
    new MutationObserver(place).observe(ul, { subtree: true, attributes: true, attributeFilter: ['aria-current'] });
    window.addEventListener('resize', place);
    if (document.fonts && document.fonts.ready) document.fonts.ready.then(place);
    place();
  }

  function sparks() {
    if (!Element.prototype.animate) return;
    document.addEventListener('click', function (e) {
      var b = e.target.closest && e.target.closest('.btn-v2:not(.ghost):not(.amber), .btn-scan, .btn-camera');
      if (!b || b.disabled) return;
      var r = b.getBoundingClientRect(), byPointer = e.clientX || e.clientY;
      var x = byPointer ? e.clientX : r.left + r.width / 2, y = byPointer ? e.clientY : r.top + r.height / 2;
      for (var i = 0; i < 8; i++) {
        var s = document.createElement('i'), turn = 'rotate(' + i * 45 + 'deg) translateY(';
        s.className = 'spark-ray'; s.setAttribute('aria-hidden', 'true');
        s.style.left = x + 'px'; s.style.top = y + 'px';
        document.body.appendChild(s);
        s.animate([{ transform: turn + '-14px) scaleY(1)', opacity: 1 }, { transform: turn + '-42px) scaleY(0)', opacity: 0.4 }],
          { duration: 480, easing: 'cubic-bezier(.2,.8,.2,1)' }).onfinish = s.remove.bind(s);
      }
    });
  }

  function cardGlow() {
    document.addEventListener('pointermove', function (e) {
      var c = e.target.closest && e.target.closest('.card, .glass, .upload-card, .weather-card, .disaster-card');
      if (!c) return;
      var r = c.getBoundingClientRect();
      c.style.setProperty('--mx', e.clientX - r.left + 'px'); c.style.setProperty('--my', e.clientY - r.top + 'px');
    }, { passive: true });
  }

  function tilt() {
    var art = document.querySelector('.hero-art'), img = art && art.querySelector('img'); if (!img) return;
    art.addEventListener('pointermove', function (e) {
      var r = art.getBoundingClientRect();
      img.style.setProperty('--ry', ((e.clientX - r.left) / r.width - 0.5) * 14 + 'deg');
      img.style.setProperty('--rx', (0.5 - (e.clientY - r.top) / r.height) * 10 + 'deg');
    }, { passive: true });
    art.addEventListener('pointerleave', function () { img.style.setProperty('--rx', '0deg'); img.style.setProperty('--ry', '0deg'); });
  }
})();
