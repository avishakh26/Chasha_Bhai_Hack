/* Interface parts: shrinking navbar, sliding tabs, chat box with example questions, photo lens, file card.
   The ideas come from ui.aceternity.com; the code is our own, without React or any library.
   No data or API logic. If this file fails to load the page still works, only plainer. */
(function () {
  'use strict';
  var still = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  var finePointer = window.matchMedia('(hover: hover) and (pointer: fine)').matches;
  var $ = function (id) { return document.getElementById(id); };
  function make(tag, cls) { var e = document.createElement(tag); e.className = cls; e.setAttribute('aria-hidden', 'true'); return e; }

  navbar(); tabs(); chatBox(); fileCard();
  if (finePointer) lens();

  // ---- navbar: full width at the top, a floating bar once the page is scrolled
  function navbar() {
    var nav = document.querySelector('nav'); if (!nav) return;
    var set = function () {
      // two limits, so it cannot flicker at the edge
      var y = window.scrollY;
      if (y > 100) nav.classList.add('compact'); else if (y < 60) nav.classList.remove('compact');
    };
    window.addEventListener('scroll', set, { passive: true });
    set();
  }

  // ---- division tabs: one pill slides to the chosen place
  function tabs() {
    var row = $('divisionsScroll'); if (!row || !('MutationObserver' in window)) return;
    var pill = make('span', 'tab-pill');
    row.insertBefore(pill, row.firstChild);
    row.classList.add('has-pill');
    var place = function () {
      var on = row.querySelector('.div-cap.active');
      pill.style.opacity = on ? 1 : 0;
      if (!on) return;
      pill.style.width = on.offsetWidth + 'px'; pill.style.height = on.offsetHeight + 'px';
      pill.style.transform = 'translate(' + on.offsetLeft + 'px,' + on.offsetTop + 'px)';
    };
    new MutationObserver(place).observe(row, { subtree: true, attributes: true, attributeFilter: ['class'] });
    window.addEventListener('resize', place);
    if (document.fonts && document.fonts.ready) document.fonts.ready.then(place);
    place();
  }

  // ---- chat box: example questions slide through while it is empty; a sent question dissolves
  function chatBox() {
    var input = $('chatInput'), form = $('chatForm'), box = input && input.parentElement;
    if (!box || still || !('IntersectionObserver' in window)) return; // the plain placeholder stays

    var asks = [input.placeholder].concat(Array.prototype.map.call(document.querySelectorAll('#chips .chip'), function (c) { return c.textContent; }));
    var line = make('span', 'ghost-line'), at = 0, left = asks.length * 2, timer = 0;
    line.textContent = asks[0];
    box.appendChild(line); box.classList.add('has-ghost');
    function next() {
      if (document.hidden || input.value) return;
      if (left-- <= 0) { clearInterval(timer); timer = 0; return; } // two rounds, then it rests
      line.classList.add('out');
      setTimeout(function () {
        at = (at + 1) % asks.length; line.textContent = asks[at];
        line.classList.remove('out'); line.classList.add('in'); void line.offsetWidth; line.classList.remove('in');
      }, 260);
    }
    new IntersectionObserver(function (es) {
      var seen = es[es.length - 1].isIntersecting;
      if (seen && !timer && left > 0) timer = setInterval(next, 3000);
      if (!seen) { clearInterval(timer); timer = 0; }
    }).observe(box);

    var cv = make('canvas', 'vanish-dust'), raf = 0;
    box.appendChild(cv);
    document.addEventListener('submit', function (e) {
      if (e.target !== form) return;
      var text = input.value;
      // the chat clears the box when it accepts the question; if it kept the text, nothing was sent
      setTimeout(function () { if (text.trim() && !input.value) dissolve(text); }, 0);
    }, true);

    function dissolve(text) {
      var W = input.clientWidth, H = input.clientHeight, dpr = Math.min(window.devicePixelRatio || 1, 2), cs = getComputedStyle(input);
      if (!W || !H) return;
      cv.width = W * dpr; cv.height = H * dpr;
      var ctx = cv.getContext('2d', { willReadFrequently: true }), pad = parseFloat(cs.paddingLeft) || 0;
      ctx.scale(dpr, dpr);
      ctx.font = cs.fontWeight + ' ' + cs.fontSize + ' ' + cs.fontFamily; ctx.fillStyle = cs.color; ctx.textBaseline = 'middle';
      ctx.fillText(text, Math.min(pad, W - pad - ctx.measureText(text).width), H / 2); // long text: show its end, as the box did
      var px = ctx.getImageData(0, 0, cv.width, cv.height).data, dots = [], far = 0;
      for (var y = 0; y < cv.height; y += 2) for (var x = 0; x < cv.width; x += 2) {
        if (px[(y * cv.width + x) * 4 + 3] > 90) { dots.push({ x: x / dpr, y: y / dpr, vx: Math.random() - 0.3, vy: Math.random() - 0.5 }); far = Math.max(far, x / dpr); }
      }
      cancelAnimationFrame(raf); // a dissolve still running is replaced
      box.classList.add('dissolving');
      var t0 = performance.now(), sweep = 420, life = 380;
      (function frame(now) {
        var t = now - t0;
        ctx.clearRect(0, 0, W, H); ctx.fillStyle = cs.color;
        dots.forEach(function (d) {
          var age = (t - (1 - d.x / (far || 1)) * sweep) / life; // right to left
          if (age >= 1) return;
          var a = Math.max(0, age), s = 1.1 * (1 - a);
          ctx.globalAlpha = 1 - a; ctx.fillRect(d.x + d.vx * a * 26, d.y + d.vy * a * 26, s, s);
        });
        if (t < sweep + life) raf = requestAnimationFrame(frame);
        else { ctx.clearRect(0, 0, W, H); box.classList.remove('dissolving'); }
      })(t0);
    }
  }

  // ---- the chosen photo: name, size and type
  function fileCard() {
    var img = $('previewImg'), card = $('fileCard'), input = $('fileInput'); if (!img || !card) return;
    img.addEventListener('load', function () {
      var f = input.files && input.files[0], name = document.createElement('span'), info = document.createElement('span');
      name.className = 'file-name'; name.textContent = f ? f.name : 'ক্যামেরায় তোলা ছবি';
      card.textContent = ''; card.appendChild(name);
      if (f) {
        info.className = 'pill gray';
        info.textContent = window.CB.bn(f.size < 1e5 ? Math.max(1, Math.round(f.size / 1024)) + ' KB' : (f.size / 1048576).toFixed(1) + ' MB') + (f.type ? ' · ' + f.type.replace('image/', '').toUpperCase() : '');
        card.appendChild(info);
      }
      card.hidden = false;
    });
  }

  // ---- lens: look closely at a spot on the leaf before scanning
  function lens() {
    var frame = $('scannerFrame'), img = $('previewImg'); if (!frame || !img) return;
    var glass = make('div', 'lens'), big = document.createElement('img'), ring = make('div', 'lens-ring');
    big.alt = ''; glass.appendChild(big);
    img.insertAdjacentElement('afterend', glass); glass.insertAdjacentElement('afterend', ring);
    img.addEventListener('load', function () { big.src = img.src; });
    frame.addEventListener('pointermove', function (e) {
      var r = frame.getBoundingClientRect();
      frame.style.setProperty('--lx', e.clientX - r.left + 'px'); frame.style.setProperty('--ly', e.clientY - r.top + 'px');
      frame.classList.add('looking');
    }, { passive: true });
    frame.addEventListener('pointerleave', function () { frame.classList.remove('looking'); });
  }
})();
