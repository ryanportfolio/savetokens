/* savetokens.tips shared script: page chrome and the three working plates.
   Every live mark is drawn in the plate's own pixel space (the SVG viewBox),
   so alignment with the engraving does not depend on the page layout.
   Script surface for checks: window.__plates = { running(), draws() }. */
(function () {
  'use strict';
  var doc = document;
  var root = doc.documentElement;
  var SVGNS = 'http://www.w3.org/2000/svg';
  var reduce = window.matchMedia('(prefers-reduced-motion: reduce)');

  function $(sel, el) { return (el || doc).querySelector(sel); }
  function $$(sel, el) { return Array.prototype.slice.call((el || doc).querySelectorAll(sel)); }
  function svgEl(name, attrs, parent) {
    var el = doc.createElementNS(SVGNS, name);
    for (var k in attrs) el.setAttribute(k, attrs[k]);
    if (parent) parent.appendChild(el);
    return el;
  }
  function clamp(v, a, b) { return v < a ? a : v > b ? b : v; }
  function setText(el, s) { if (el && el.textContent !== s) el.textContent = s; }
  // Small deterministic generator so every visitor (and the reduced-motion
  // still) sees the same session.
  function lcg(seed) {
    var s = seed >>> 0;
    return function () { s = (Math.imul(s, 1664525) + 1013904223) >>> 0; return s / 4294967296; };
  }

  /* ---------- Page chrome ---------- */
  (function theme() {
    var btn = doc.getElementById('themebtn');
    if (!btn) return;
    function current() {
      var attr = root.getAttribute('data-theme');
      if (attr) return attr;
      return window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
    }
    btn.addEventListener('click', function () {
      var next = current() === 'dark' ? 'light' : 'dark';
      root.setAttribute('data-theme', next);
      try { localStorage.setItem('theme', next); } catch (e) {}
    });
  })();

  (function menu() {
    var btn = doc.getElementById('menubtn');
    var toc = doc.getElementById('site-toc');
    if (!btn || !toc) return;
    function setOpen(open) {
      toc.classList.toggle('open', open);
      btn.setAttribute('aria-expanded', open ? 'true' : 'false');
      btn.textContent = open ? 'Close' : 'Menu';
    }
    btn.addEventListener('click', function (e) {
      e.stopPropagation();
      setOpen(!toc.classList.contains('open'));
    });
    toc.addEventListener('click', function (e) { if (e.target.tagName === 'A') setOpen(false); });
    doc.addEventListener('click', function (e) {
      if (toc.classList.contains('open') && !toc.contains(e.target)) setOpen(false);
    });
    doc.addEventListener('keydown', function (e) { if (e.key === 'Escape') setOpen(false); });
  })();

  (function scrollspy() {
    var links = $$('nav.toc a[href^="#"]');
    if (!links.length) return;
    var sections = links.map(function (a) { return doc.getElementById(a.getAttribute('href').slice(1)); });
    function update() {
      var active = -1;
      for (var i = 0; i < sections.length; i++) {
        if (sections[i] && sections[i].getBoundingClientRect().top <= 96) active = i;
      }
      links.forEach(function (a, i) { a.classList.toggle('active', i === active); });
    }
    window.addEventListener('scroll', update, { passive: true });
    update();
  })();

  (function copyButtons() {
    $$('.copybtn[data-copy-target]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        var pre = doc.getElementById(btn.getAttribute('data-copy-target'));
        if (!pre) return;
        var text = pre.textContent;
        function done(ok) {
          var prior = btn.getAttribute('data-label') || btn.textContent;
          btn.setAttribute('data-label', prior);
          btn.textContent = ok ? 'Copied' : 'Copy failed';
          setTimeout(function () { btn.textContent = prior; }, 1600);
        }
        if (navigator.clipboard && navigator.clipboard.writeText) {
          navigator.clipboard.writeText(text).then(function () { done(true); }, function () { done(false); });
        } else {
          var range = doc.createRange();
          range.selectNodeContents(pre);
          var sel = window.getSelection();
          sel.removeAllRanges();
          sel.addRange(range);
          done(doc.execCommand('copy'));
          sel.removeAllRanges();
        }
      });
    });
  })();

  /* ---------- Frame scheduler ----------
     One requestAnimationFrame loop for every plate on the page. It runs only
     while a plate is on screen, the tab is visible, motion is allowed and the
     pause control is off. It never draws above 60 frames a second: on a faster
     display it draws every second or third display frame. */
  var plates = [];
  var paused = false;
  var rafId = 0;
  var drawCount = 0;
  var lastTs = 0;
  var skip = 1;
  var tick = 0;
  var probe = [];
  var slow = 0;
  var half = false;

  function wanted() {
    if (paused || reduce.matches || doc.hidden) return false;
    for (var i = 0; i < plates.length; i++) if (plates[i].visible && plates[i].frame) return true;
    return false;
  }
  function loop(ts) {
    rafId = requestAnimationFrame(loop);
    if (probe.length < 24) {
      // Measure the display's frame interval, then pick the frame divisor.
      if (probe.last) probe.push(ts - probe.last);
      probe.last = ts;
      if (probe.length === 24) {
        var sorted = probe.slice().sort(function (a, b) { return a - b; });
        var hz = 1000 / sorted[12];
        skip = Math.max(1, Math.ceil(hz / 60 - 0.08));
      }
    }
    tick++;
    if (tick % (half ? skip * 2 : skip)) return;
    var dt = lastTs ? (ts - lastTs) / 1000 : 1 / 60;
    lastTs = ts;
    // Frames that run long for a while: halve the draw rate. Go back up only
    // after a long clean run, so it does not flip back and forth.
    var budget = (half ? 2 : 1) * skip * (1000 / 60) * 1.6 / 1000;
    slow = dt > budget ? slow + 4 : Math.max(-900, slow - 1);
    if (!half && slow > 160) { half = true; slow = 0; }
    else if (half && slow <= -900) { half = false; slow = 0; }
    dt = Math.min(dt, 0.1);
    var drew = false;
    for (var i = 0; i < plates.length; i++) {
      var p = plates[i];
      if (p.visible && p.frame) { p.frame(dt, ts); drew = true; }
    }
    if (drew) drawCount++;
  }
  function sync() {
    if (wanted()) {
      if (!rafId) { lastTs = 0; rafId = requestAnimationFrame(loop); }
    } else if (rafId) {
      cancelAnimationFrame(rafId);
      rafId = 0;
    }
  }
  window.__plates = {
    running: function () { return rafId !== 0; },
    draws: function () { return drawCount; }
  };

  function userPoint(svg, e) {
    var m = svg.getScreenCTM();
    if (!m) return null;
    var pt = svg.createSVGPoint();
    pt.x = e.clientX;
    pt.y = e.clientY;
    return pt.matrixTransform(m.inverse());
  }
  function flash(btn) {
    btn.classList.add('is-firing');
    clearTimeout(btn._t);
    btn._t = setTimeout(function () { btn.classList.remove('is-firing'); }, 650);
  }

  /* ---------- Plate A: the scope ----------
     Four digital traces of one agent session, swept left to right. States and
     events only: no trace carries a number, and timing is not to scale. */
  function plateA(fig) {
    var svg = $('svg', fig);
    var live = $('[data-live]', svg);
    if (!live) return null;
    var X0 = 840, X1 = 1192, N = X1 - X0;     // sweep columns, one per plate pixel
    var TOP = 286, BOT = 500;                 // cursor and event-mark extent
    var CH = [                                // y of level 0 and level 1 per channel
      { lo: 327, hi: 304 },
      { lo: 392, hi: 346 },
      { lo: 432, hi: 411 },
      { lo: 494, hi: 452 }
    ];
    var SWEEP = 11;                           // seconds for one sweep
    var GAP = 13;                             // blank columns ahead of the pen
    var cur = new Float32Array(4 * N);
    var old = new Float32Array(4 * N);
    var hasOld = false;
    var filled = 0;
    var headF = 0;
    var mode = 'sweep';                       // sweep | hold | retrace
    var modeT = 0;
    var evCur = [], evOld = [];
    var cursorX = null;
    var lastEvent = '';

    var gPaths = svgEl('g', {}, live);
    var marks = svgEl('path', { 'class': 'ink-fill', d: CH.map(function (c) { return 'M829.5 ' + (c.lo - 3.5) + 'l6 3.5l-6 3.5z'; }).join('') }, gPaths);
    var pOld = svgEl('path', { 'class': 'ink' }, gPaths);
    var pNew = svgEl('path', { 'class': 'ink' }, gPaths);
    var pWetB = svgEl('path', { 'class': 'ink', 'stroke-width': '2' }, gPaths);
    var pWetA = svgEl('path', { 'class': 'ink', 'stroke-width': '2.6' }, gPaths);
    var pEv = svgEl('path', { 'class': 'hair', 'stroke-dasharray': '2 3' }, gPaths);
    var pEvFlag = svgEl('path', { 'class': 'ink-fill' }, gPaths);
    var pRetrace = svgEl('path', { 'class': 'hair', 'stroke-dasharray': '1 5' }, gPaths);
    var nibs = CH.map(function () { return svgEl('circle', { 'class': 'ink-fill', r: '2.3' }, gPaths); });
    var gCur = svgEl('g', { hidden: '' }, live);
    var cLine = svgEl('line', { 'class': 'hair', y1: TOP, y2: BOT }, gCur);
    var cDots = CH.map(function () { return svgEl('circle', { 'class': 'hair', r: '3.2' }, gCur); });
    void marks;

    var panel = doc.querySelector('[data-readout="a"]');
    var outs = panel ? $$('[data-ch]', panel) : [];
    var outMode = panel ? $('[data-readout-mode]', panel.parentNode) : null;
    var outEvent = panel ? $('[data-readout-event]', panel.parentNode) : null;

    function Y(k, v) { return Math.round((CH[k].lo + (CH[k].hi - CH[k].lo) * v) * 2) / 2; }

    // The session: turns, a context that grows each turn, a cache that expires
    // when a gap runs long, and a cost that follows both.
    var sim;
    function newSim() {
      var rnd = lcg(11);
      var s = { t: 0, L: 0.1, warm: true, turn: false, until: 0.5, cost: 0, idle: 0, n: 0, pulse: -1 };
      s.step = function (dt) {
        s.t += dt;
        if (s.turn) {
          if (s.t >= s.until) {
            s.turn = false;
            s.L = Math.min(1, s.L + 0.07 + rnd() * 0.035);
            s.idle = 0;
            s.n++;
            s.until = s.t + (s.n % 6 === 0 ? 2.5 : 0.4 + rnd() * 0.45);
            if (s.L >= 0.95) return 'compact';
          }
        } else {
          s.idle += dt;
          if (s.warm && s.idle > 1.45) s.warm = false;
          if (s.t >= s.until) {
            s.turn = true;
            s.cost = clamp(0.13 + s.L * (s.warm ? 0.3 : 0.87), 0, 1);
            s.warm = true;
            s.until = s.t + 0.42 + rnd() * 0.3;
          }
        }
        return null;
      };
      s.fire = function (kind) {
        if (kind === 'clear') s.L = 0.04;
        else if (kind === 'compact') { s.L = Math.max(0.14, s.L * 0.26); s.pulse = s.t + 0.34; }
        else if (kind === 'new') { s.L = 0.04; s.warm = false; s.turn = false; s.idle = 9; s.until = s.t + 0.7; }
      };
      s.sample = function (out, o, n) {
        out[o] = s.turn ? 1 : 0;
        out[o + n] = s.L;
        out[o + 2 * n] = s.warm ? 1 : 0;
        out[o + 3 * n] = s.turn ? s.cost : s.t < s.pulse ? 0.5 : 0;
      };
      return s;
    }
    function writeColumn(c) {
      var auto = sim.step(SWEEP / N);
      if (auto) { sim.fire(auto); evCur.push({ c: c, kind: auto }); lastEvent = 'auto /compact'; }
      sim.sample(cur, c, N);
    }
    function fire(kind) {
      if (mode !== 'sweep' || filled >= N) { pending = kind; return; }
      sim.fire(kind);
      evCur.push({ c: filled, kind: kind });
      lastEvent = kind === 'new' ? 'new session' : '/' + kind;
    }
    var pending = null;

    function seg(arr, a, b) {
      if (b - a < 1) return '';
      var d = '';
      for (var k = 0; k < 4; k++) {
        var o = k * N;
        var prev = Y(k, arr[o + a]);
        d += 'M' + (X0 + a) + ' ' + prev;
        for (var c = a + 1; c < b; c++) {
          var y = Y(k, arr[o + c]);
          if (y !== prev) { d += 'H' + (X0 + c) + 'V' + y; prev = y; }
        }
        d += 'H' + (X0 + b);
      }
      return d;
    }
    function evPath(list, a, b) {
      var d = '', f = '';
      for (var i = 0; i < list.length; i++) {
        var c = list[i].c;
        if (c < a || c >= b) continue;
        var x = X0 + c + 0.5;
        d += 'M' + x + ' ' + (TOP + 7) + 'V' + BOT;
        f += 'M' + (x - 3.5) + ' ' + TOP + 'h7l-3.5 6z';
      }
      return [d, f];
    }
    function words(arr, c) {
      var L = arr[N + c], cost = arr[3 * N + c];
      return [
        arr[c] > 0.5 ? 'sending' : 'waiting',
        L < 0.06 ? 'almost nothing' : L < 0.36 ? 'short' : L < 0.68 ? 'growing' : 'long',
        arr[2 * N + c] > 0.5 ? 'warm' : 'expired',
        arr[c] > 0.5 || cost > 0 ? (cost < 0.3 ? 'low' : cost < 0.62 ? 'medium' : 'high') : 'idle'
      ];
    }
    function readAt(c) {
      if (c < filled) return words(cur, c);
      if (hasOld && c >= filled + GAP) return words(old, c);
      return null;
    }
    function render(still) {
      var a = Math.min(filled, N);
      var wetA = still ? a : Math.max(0, a - 7);
      var wetB = still ? a : Math.max(0, a - 30);
      pNew.setAttribute('d', seg(cur, 0, wetB + (wetB < a ? 1 : 0)));
      pWetB.setAttribute('d', seg(cur, wetB, wetA + (wetA < a ? 1 : 0)));
      pWetA.setAttribute('d', seg(cur, wetA, a));
      var oa = Math.min(N, a + GAP);
      pOld.setAttribute('d', hasOld && mode !== 'retrace' ? seg(old, oa, N) : hasOld ? seg(old, oa, N) : '');
      var e1 = evPath(evCur, 0, a), e2 = hasOld ? evPath(evOld, oa, N) : ['', ''];
      pEv.setAttribute('d', e1[0] + e2[0]);
      pEvFlag.setAttribute('d', e1[1] + e2[1]);
      var showNib = !still && a > 0;
      for (var k = 0; k < 4; k++) {
        if (showNib) {
          nibs[k].removeAttribute('hidden');
          nibs[k].setAttribute('cx', X0 + headF);
          nibs[k].setAttribute('cy', Y(k, cur[k * N + Math.max(0, a - 1)]));
        } else nibs[k].setAttribute('hidden', '');
      }
      readout();
    }
    function readout() {
      var c = cursorX === null ? Math.max(0, Math.min(N, filled) - 1) : clamp(Math.round(cursorX - X0), 0, N - 1);
      var w = cursorX === null ? (filled > 0 ? words(cur, c) : null) : readAt(c);
      for (var i = 0; i < outs.length; i++) setText(outs[i], w ? w[i] : 'blank');
      setText(outMode, cursorX === null ? 'At the pen' : 'At the cursor');
      if (outEvent) setText(outEvent, lastEvent ? 'Last event: ' + lastEvent : 'No event fired yet');
      if (cursorX !== null) {
        for (var k = 0; k < 4; k++) {
          var arr = c < filled ? cur : hasOld && c >= filled + GAP ? old : null;
          if (arr) { cDots[k].removeAttribute('hidden'); cDots[k].setAttribute('cx', cursorX); cDots[k].setAttribute('cy', Y(k, arr[k * N + c])); }
          else cDots[k].setAttribute('hidden', '');
        }
      }
    }
    function frame(dt) {
      if (mode === 'sweep') {
        headF = Math.min(N, headF + dt * N / SWEEP);
        var target = Math.floor(headF);
        while (filled < target) writeColumn(filled++);
        if (filled >= N) { mode = 'hold'; modeT = 0; }
      } else if (mode === 'hold') {
        modeT += dt;
        if (modeT > 0.9) { mode = 'retrace'; modeT = 0; }
      } else {
        // Retrace: the pens fly back along a faint dotted line, then start again.
        modeT += dt;
        var k = clamp(modeT / 0.45, 0, 1);
        var e = k * k * (3 - 2 * k);
        var x = X1 - e * N;
        var d = '';
        for (var i = 0; i < 4; i++) {
          var y0 = Y(i, cur[i * N + N - 1]);
          d += 'M' + X1 + ' ' + y0 + 'L' + x + ' ' + (y0 + (CH[i].lo - y0) * e);
          nibs[i].removeAttribute('hidden');
          nibs[i].setAttribute('cx', x);
          nibs[i].setAttribute('cy', y0 + (CH[i].lo - y0) * e);
        }
        pRetrace.setAttribute('d', d);
        if (k >= 1) {
          pRetrace.setAttribute('d', '');
          old.set(cur);
          evOld = evCur; evCur = [];
          hasOld = true;
          filled = 0; headF = 0;
          mode = 'sweep';
          if (pending) { var p = pending; pending = null; fire(p); }
        }
        return;
      }
      render(false);
    }
    // The finished state: one whole sweep, drawn at once. Used when motion is
    // reduced, and as the picture behind a paused or not-yet-started plate.
    function still(eventKind) {
      sim = newSim();
      evCur = []; evOld = []; hasOld = false; lastEvent = '';
      filled = 0; headF = N; mode = 'sweep';
      for (var c = 0; c < N; c++) {
        if (eventKind && c === Math.round(N * 0.62)) { sim.fire(eventKind); evCur.push({ c: c, kind: eventKind }); lastEvent = eventKind === 'new' ? 'new session' : '/' + eventKind; }
        writeColumn(c);
      }
      filled = N;
      render(true);
    }

    sim = newSim();
    if (reduce.matches) still(null);
    else {
      // Start part of the way into a sweep so the screen is never empty at load.
      for (var c0 = 0; c0 < Math.round(N * 0.34); c0++) writeColumn(c0);
      filled = Math.round(N * 0.34);
      headF = filled;
      render(false);
    }

    function inScope(p) { return p && p.x > 792 && p.x < 1478 && p.y > 196 && p.y < 612; }
    fig.addEventListener('pointermove', function (e) {
      var p = userPoint(svg, e);
      if (!inScope(p)) { hideCursor(); return; }
      cursorX = clamp(p.x, X0, X1 - 1);
      gCur.removeAttribute('hidden');
      cLine.setAttribute('x1', cursorX);
      cLine.setAttribute('x2', cursorX);
      readout();
    });
    function hideCursor() {
      if (cursorX === null) return;
      cursorX = null;
      gCur.setAttribute('hidden', '');
      readout();
    }
    fig.addEventListener('pointerleave', hideCursor);
    fig.addEventListener('pointercancel', hideCursor);

    return {
      el: fig,
      frame: frame,
      event: function (kind) {
        if (reduce.matches) { still(kind); return; }
        fire(kind);
        if (!rafId) render(false);
      },
      onReduce: function () { if (reduce.matches) still(null); }
    };
  }

  /* ---------- Plate B: the chart recorder ----------
     Six ink dots, one per row of the tests table, read from the table's own
     cells when the page runs. One minor grid row of the chart paper is 4
     percent; the heavy line is zero. */
  function plateB(fig) {
    var svg = $('svg', fig);
    var live = $('[data-live]', svg);
    var table = $('#numbers table');
    if (!live || !table) return null;
    var ths = $$('thead th', table);
    var col = -1;
    ths.forEach(function (th, i) { if (/cost with rtk/i.test(th.textContent)) col = i; });
    var rows = $$('tbody tr', table);
    if (col < 0 || !rows.length) return null;

    var ZERO = 543.0;
    var PX_PER_PCT = 37.05 / 12;              // a major row (37.05 px) is 12 percent
    var TOPY = 412, FRONT = 648;
    function colX(i, y) { return 878.88 - 0.001 * (y - 407) + i * (57.6467 + 0.0266 * (y - 407)); }
    function colAt(x) { return (x - 878.88) / 61.27; }
    var first = -4, step = rows.length > 1 ? Math.min(2, 10 / (rows.length - 1)) : 0;

    svgEl('line', { 'data-zero': '', 'class': 'hair', x1: 475.6, y1: ZERO, x2: 1386.4, y2: ZERO }, live);
    var index = svgEl('line', { 'class': 'hair', hidden: '' }, live);
    var gDots = svgEl('g', {}, live);
    var dots = rows.map(function (tr, r) {
      var cell = tr.children[col];
      var text = cell ? cell.textContent.trim() : '';
      var v = Number(text.replace(/−/g, '-').replace(/[%+\s]/g, ''));
      var ci = first + r * step;
      var y = clamp(ZERO - v * PX_PER_PCT, TOPY + 6, FRONT - 6);
      var x = colX(ci, y);
      return { tr: tr, v: v, text: text, ci: ci, x: x, y: y, el: null, ring: null, age: -1 };
    }).filter(function (d) { return isFinite(d.v); });

    var out = doc.querySelector('[data-readout="b"]');
    var outIdle = out ? out.innerHTML : '';
    function cellText(tr, i) { return tr.children[i] ? tr.children[i].textContent.replace(/\s+/g, ' ').trim() : ''; }

    function place(d, r) {
      if (d.el) return;
      d.ring = svgEl('circle', { 'class': 'ring', cx: d.x, cy: d.y, r: 11, hidden: '' }, gDots);
      d.el = svgEl('circle', { 'data-dot': '', 'data-value': String(d.v), 'data-row': String(r), 'class': 'ink-fill', cx: d.x, cy: d.y, r: 4.5 }, gDots);
    }
    var linked = -1;
    function link(r) {
      if (r === linked) return;
      if (linked >= 0 && dots[linked]) {
        dots[linked].tr.classList.remove('is-linked');
        if (dots[linked].ring) dots[linked].ring.setAttribute('hidden', '');
      }
      linked = r;
      if (r >= 0 && dots[r] && dots[r].el) {
        var d = dots[r];
        d.tr.classList.add('is-linked');
        d.ring.removeAttribute('hidden');
        if (out) {
          out.textContent = '';
          ['Dot ' + (r + 1) + ' of ' + dots.length, cellText(d.tr, 0), cellText(d.tr, 2), 'Cost with RTK ' + d.text].forEach(function (s) {
            var sp = doc.createElement('span');
            sp.textContent = s;
            out.appendChild(sp);
          });
        }
      } else if (out && out.innerHTML !== outIdle) out.innerHTML = outIdle;
    }
    function setIndex(u) {
      if (u === null) { index.setAttribute('hidden', ''); return; }
      index.removeAttribute('hidden');
      index.setAttribute('x1', colX(u, TOPY));
      index.setAttribute('y1', TOPY);
      index.setAttribute('x2', colX(u, FRONT));
      index.setAttribute('y2', FRONT);
    }

    var landed = 0, landT = 0.5, scanU = first - 1.2, scanMode = 'wait', scanT = 0;
    var hover = null, source = '';
    var LAST = first + (dots.length - 1) * step;

    function frame(dt) {
      // Dots land one at a time, in table order.
      if (landed < dots.length) {
        landT -= dt;
        if (landT <= 0) { place(dots[landed], landed); dots[landed].age = 0; landed++; landT = 0.78; }
      }
      for (var i = 0; i < landed; i++) {
        var d = dots[i];
        if (d.age < 0 || d.age > 1.6) continue;
        d.age += dt;
        // Wet ink: the blot spreads past its size, then settles as it dries.
        var a = d.age;
        var r = a < 0.09 ? 6.4 * (a / 0.09) : a < 0.5 ? 6.4 - 1.9 * ((a - 0.09) / 0.41) : 4.5;
        d.el.setAttribute('r', r.toFixed(2));
        if (a > 1.6) d.el.setAttribute('r', '4.5');
      }
      if (landed < dots.length || hover !== null) return;
      // Then a hairline reads across the chart, dot by dot, and goes back.
      if (scanMode === 'wait') { scanT += dt; if (scanT > 1.2) { scanMode = 'scan'; scanU = first - 1.2; } return; }
      if (scanMode === 'scan') {
        scanU += dt * 0.62;
        setIndex(scanU);
        var near = -1;
        for (var j = 0; j < dots.length; j++) if (Math.abs(dots[j].ci - scanU) < 0.42) near = j;
        if (source !== 'table') link(near);
        if (scanU > LAST + 1.2) { scanMode = 'back'; scanT = 0; }
      } else {
        scanT += dt;
        var k = clamp(scanT / 0.7, 0, 1), e = k * k * (3 - 2 * k);
        setIndex(LAST + 1.2 - e * (LAST - first + 2.4));
        if (k >= 1) { scanMode = 'wait'; scanT = -1.5; setIndex(null); }
      }
    }
    function finish() {
      dots.forEach(function (d, r) { place(d, r); d.el.setAttribute('r', '4.5'); d.age = 9; });
      landed = dots.length;
    }
    if (reduce.matches) finish();

    rows.forEach(function (tr) {
      function on() { var r = -1; dots.forEach(function (d, i) { if (d.tr === tr) r = i; }); source = 'table'; link(r); }
      function off() { source = ''; link(-1); }
      tr.addEventListener('mouseenter', on);
      tr.addEventListener('mouseleave', off);
      tr.addEventListener('focusin', on);
      tr.addEventListener('focusout', off);
    });
    fig.addEventListener('pointermove', function (e) {
      var p = userPoint(svg, e);
      if (!p || p.x < 440 || p.x > 1420 || p.y < 380 || p.y > 680 || landed < dots.length) { leave(); return; }
      hover = clamp(colAt(p.x), first - 1.4, LAST + 1.4);
      setIndex(hover);
      var best = -1, bd = 0.9;
      dots.forEach(function (d, i) { var dd = Math.abs(d.ci - hover); if (dd < bd) { bd = dd; best = i; } });
      source = 'plate';
      link(best);
    });
    function leave() {
      if (hover === null) return;
      hover = null; source = '';
      link(-1);
      if (reduce.matches || paused) setIndex(null);
      scanMode = 'wait'; scanT = 0;
      if (scanMode === 'wait') setIndex(null);
    }
    fig.addEventListener('pointerleave', leave);
    fig.addEventListener('pointercancel', leave);

    return { el: fig, frame: frame, onReduce: function () { if (reduce.matches) { finish(); setIndex(null); } } };
  }

  /* ---------- Plate C: the tape reader ---------- */
  function plateC(fig) {
    var svg = $('svg', fig);
    var live = $('[data-live]', svg);
    if (!live) return null;
    // Three prints of the same bench: the full loop, a short loop, an empty
    // basket. Each state is one group: its print, then the tape drawn over it.
    var states = {};
    $$('[data-state]', svg).forEach(function (g) {
      states[g.getAttribute('data-state')] = {
        g: g,
        img: $('image', g),
        runs: $$('path[data-run]', g).map(function (p) {
          return {
            el: p,
            pitch: parseFloat(p.getAttribute('data-pitch')) || 16,
            dir: p.getAttribute('data-dir') === '-1' ? -1 : 1,
            s0: parseFloat(p.getAttribute('data-s0')) || 0,
            zone: p.getAttribute('data-run')
          };
        })
      };
    });
    var order = ['empty', 'short', 'full'];   // also the stacking order in the SVG
    function loadVariants() {
      order.forEach(function (n) {
        var im = states[n] && states[n].img;
        if (im && !im.getAttribute('href') && im.getAttribute('data-href')) im.setAttribute('href', im.getAttribute('data-href'));
      });
    }
    if (doc.readyState === 'complete') setTimeout(loadVariants, 600);
    else window.addEventListener('load', function () { setTimeout(loadVariants, 600); });
    var state = 'full';
    var from = null, fade = 1;
    var feed = 0, speed = 0, target = 46;     // plate pixels a second
    var grow = 0, hold = 0;
    var out = doc.querySelector('[data-readout="c"]');
    var outs = out ? $$('[data-c]', out) : [];
    var WORDS = {
      full: ['long', 'the whole session', 'overflowing'],
      short: ['short', 'a summary, then new turns', 'nearly empty'],
      empty: ['cut', 'nothing yet', 'empty']
    };
    var tick = svgEl('circle', { 'class': 'ring', r: 7, hidden: '' }, live);
    var zoneOut = out ? $('[data-c-zone]', out.parentNode) : null;
    var zoneIdle = zoneOut ? zoneOut.textContent : '';
    var ZONE = {
      back: 'Under the pointer: earlier turns, on their way back to the read head',
      head: 'Under the pointer: at the read head, being read again this turn',
      out: 'Under the pointer: read once more, dropping into the basket until the next turn'
    };

    function show() {
      // One print is always fully opaque underneath; the one above it fades.
      var ia = order.indexOf(from), ib = order.indexOf(state);
      order.forEach(function (n) {
        var s = states[n];
        if (!s) return;
        var o = 0;
        if (n === state) o = from && ia > ib ? 1 : fade;
        else if (n === from) o = ia > ib ? 1 - fade : 1;
        s.g.style.opacity = o;
        s.g.style.display = o > 0 ? '' : 'none';
      });
      var w = WORDS[state];
      for (var i = 0; i < outs.length; i++) setText(outs[i], w[i]);
    }
    function go(next) {
      if (!states[next] || next === state) return;
      loadVariants();
      from = state; state = next; fade = reduce.matches ? 1 : 0;
      if (fade === 1) from = null;
      show();
    }
    function setOffsets(s) {
      if (s) s.runs.forEach(function (r) { r.el.style.strokeDashoffset = (-((feed * r.dir + r.s0) % r.pitch)).toFixed(2); });
    }
    function offsets() {
      setOffsets(states[state]);
      if (from) setOffsets(states[from]);
    }
    function frame(dt) {
      if (from) {
        fade = Math.min(1, fade + dt / 0.7);
        if (fade >= 1) from = null;
        show();
      }
      // The sprocket: the tape picks up speed and coasts down, it never jumps.
      var want = state === 'empty' || hold > 0 ? 0 : target;
      speed += (want - speed) * Math.min(1, dt * 4);
      feed += speed * dt;
      if (hold > 0) hold -= dt;
      offsets();
      // A shortened loop grows back as the session goes on.
      if (state !== 'full' && !from) {
        grow += dt;
        if (grow > (state === 'empty' ? 6 : 10)) { grow = 0; go(state === 'empty' ? 'short' : 'full'); }
      }
    }
    show();
    offsets();

    fig.addEventListener('pointermove', function (e) {
      var p = userPoint(svg, e);
      var s = states[state];
      if (!p || !s || !s.runs.length) return;
      var best = null, bd = 60 * 60;
      s.runs.forEach(function (r) {
        var len = r.len || (r.len = r.el.getTotalLength());
        for (var l = 0; l <= len; l += 12) {
          var q = r.el.getPointAtLength(l);
          var dd = (q.x - p.x) * (q.x - p.x) + (q.y - p.y) * (q.y - p.y);
          if (dd < bd) { bd = dd; best = { x: q.x, y: q.y, zone: r.zone }; }
        }
      });
      if (best) {
        tick.removeAttribute('hidden');
        tick.setAttribute('cx', best.x);
        tick.setAttribute('cy', best.y);
        setText(zoneOut, ZONE[best.zone] || zoneIdle);
      } else leave();
    });
    function leave() { tick.setAttribute('hidden', ''); setText(zoneOut, zoneIdle); }
    fig.addEventListener('pointerleave', leave);
    fig.addEventListener('pointercancel', leave);

    return {
      el: fig,
      frame: frame,
      event: function (kind) {
        grow = 0;
        hold = 0.5;
        go(kind === 'clear' ? 'empty' : 'short');
      },
      onReduce: function () { if (reduce.matches) { from = null; fade = 1; show(); } }
    };
  }

  /* ---------- Wiring ---------- */
  var makers = { a: plateA, b: plateB, c: plateC };
  $$('figure.plate[data-plate]').forEach(function (fig) {
    var make = makers[fig.getAttribute('data-plate')];
    var p = make ? make(fig) : null;
    if (!p) return;
    p.visible = false;
    plates.push(p);
  });

  if (plates.length && 'IntersectionObserver' in window) {
    var io = new IntersectionObserver(function (entries) {
      entries.forEach(function (en) {
        plates.forEach(function (p) { if (p.el === en.target) p.visible = en.isIntersecting; });
      });
      sync();
    }, { threshold: 0.06 });
    plates.forEach(function (p) { io.observe(p.el); });
  } else {
    plates.forEach(function (p) { p.visible = true; });
    sync();
  }
  doc.addEventListener('visibilitychange', sync);
  function reduceChanged() {
    plates.forEach(function (p) { if (p.onReduce) p.onReduce(); });
    sync();
  }
  if (reduce.addEventListener) reduce.addEventListener('change', reduceChanged);
  else if (reduce.addListener) reduce.addListener(reduceChanged);

  $$('button[data-event]').forEach(function (btn) {
    btn.addEventListener('click', function () {
      var kind = btn.getAttribute('data-event');
      var id = btn.getAttribute('data-for');
      plates.forEach(function (p) {
        if (p.event && (!id || p.el.getAttribute('data-plate') === id)) p.event(kind);
      });
      flash(btn);
    });
  });
  var pauseBtn = $('button[data-plates-pause]');
  if (pauseBtn) {
    pauseBtn.addEventListener('click', function () {
      paused = !paused;
      pauseBtn.setAttribute('aria-pressed', paused ? 'true' : 'false');
      sync();
    });
  }
})();
