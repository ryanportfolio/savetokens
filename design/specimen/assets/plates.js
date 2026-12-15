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
  // A pressed event button stays cobalt while its event is still crossing the plate.
  function flash(btn) {
    btn.classList.add('is-firing');
    clearTimeout(btn._t);
    btn._t = setTimeout(function () { btn.classList.remove('is-firing'); }, 1600);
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

    while (live.firstChild) live.removeChild(live.firstChild);   // the still drawn for a page without the script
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
    function showCursor(x) {
      cursorX = clamp(x, X0, X1 - 1);
      gCur.removeAttribute('hidden');
      cLine.setAttribute('x1', cursorX);
      cLine.setAttribute('x2', cursorX);
      readout();
    }
    fig.addEventListener('pointermove', function (e) {
      var p = userPoint(svg, e);
      if (!inScope(p)) { hideCursor(); return; }
      showCursor(p.x);
    });
    function hideCursor() {
      if (cursorX === null) return;
      cursorX = null;
      gCur.setAttribute('hidden', '');
      readout();
    }
    fig.addEventListener('pointerleave', hideCursor);
    fig.addEventListener('pointercancel', hideCursor);
    // Keyboard: focus the plate, then the arrow keys walk the cursor across the screen.
    svg.setAttribute('tabindex', '0');
    svg.addEventListener('keydown', function (e) {
      var stepX = e.shiftKey ? 40 : 8;
      var at = cursorX === null ? X0 + Math.min(N, filled) - 1 : cursorX;
      if (e.key === 'ArrowLeft') showCursor(at - stepX);
      else if (e.key === 'ArrowRight') showCursor(at + stepX);
      else if (e.key === 'Home') showCursor(X0);
      else if (e.key === 'End') showCursor(X1 - 1);
      else if (e.key === 'Escape') hideCursor();
      else return;
      e.preventDefault();
    });
    svg.addEventListener('blur', hideCursor);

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
     cells when the page runs. The heavy line is zero. The pen carriage lays
     each dot: the block travels along the rail, the arm slides through the
     block to reach the row, the pen drops, the ink spreads, the pen lifts. */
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

    var ZERO = 543.0;                         // the heavy line, plate y
    var ROW = 12.35;                          // one minor grid row of the chart paper
    var TOPY = 412, FRONT = 648;
    var DOT_R = 4.5;
    function colX(i, y) { return 878.88 - 0.001 * (y - 407) + i * (57.6467 + 0.0266 * (y - 407)); }
    function colAt(x) { return (x - 878.88) / 61.27; }
    var first = -4, step = rows.length > 1 ? Math.min(2, 10 / (rows.length - 1)) : 0;

    var read = rows.map(function (tr) {
      var cell = tr.children[col];
      var text = cell ? cell.textContent.trim() : '';
      return { tr: tr, text: text, v: Number(text.replace(/−/g, '-').replace(/[%+\s]/g, '')) };
    }).filter(function (d) { return isFinite(d.v); });
    if (!read.length) return null;

    // The scale: percent per minor grid row, the finest step on a fixed ladder
    // that keeps every dot on the paper and inside the pen arm's reach.
    var REACH = 88;
    var lo = Math.min.apply(null, read.map(function (d) { return d.v; }));
    var hi = Math.max.apply(null, read.map(function (d) { return d.v; }));
    var LADDER = [1, 2, 3, 4, 5, 6, 8, 10, 12, 15, 20, 25, 30, 40, 50, 60, 80, 100];
    var pct = LADDER[LADDER.length - 1];
    for (var li = 0; li < LADDER.length; li++) {
      var k = ROW / LADDER[li];
      if ((hi - lo) * k <= REACH && ZERO - hi * k >= TOPY + 6 && ZERO - lo * k <= FRONT - 6) { pct = LADDER[li]; break; }
    }
    var PX_PER_PCT = ROW / pct;
    setText(doc.querySelector('[data-b-scale]'), 'One grid row is ' + pct + ' percent');

    while (live.firstChild) live.removeChild(live.firstChild);   // the still drawn for a page without the script
    svgEl('line', { 'data-zero': '', 'class': 'hair', x1: 475.6, y1: ZERO, x2: 1386.4, y2: ZERO }, live);
    var index = svgEl('line', { 'class': 'hair', hidden: '' }, live);
    var gDots = svgEl('g', {}, live);
    var dots = read.map(function (d, r) {
      var ci = first + r * step;
      var y = clamp(ZERO - d.v * PX_PER_PCT, TOPY + 6, FRONT - 6);
      return { tr: d.tr, v: d.v, text: d.text, ci: ci, x: colX(ci, y), y: y, el: null, ring: null };
    });

    var out = doc.querySelector('[data-readout="b"]');
    if (out && !$('[data-b-pass]', out)) {
      var hint = doc.createElement('span');
      hint.setAttribute('data-b-pass', '');
      hint.textContent = 'A hairline reads the dots in table order';
      out.appendChild(hint);
    }
    var outIdle = out ? out.innerHTML : '';
    function cellText(tr, i) { return tr.children[i] ? tr.children[i].textContent.replace(/\s+/g, ' ').trim() : ''; }

    function place(d, r, radius) {
      if (d.el) return;
      d.ring = svgEl('circle', { 'class': 'ring', cx: d.x.toFixed(2), cy: d.y.toFixed(2), r: 11, hidden: '' }, gDots);
      d.el = svgEl('circle', { 'data-dot': '', 'data-value': String(d.v), 'data-row': String(r), 'class': 'ink-fill', cx: d.x.toFixed(2), cy: d.y.toFixed(2), r: radius }, gDots);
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

    /* The pen carriage. One sprite, three parts cut from it by clip paths in
       the sprite's own pixels: the block and knob, the arm, the pen. The whole
       group is scaled into plate pixels. Pose: where the block sits on the rail
       (kx), how far the arm is drawn back through the block (e, plate pixels
       along the arm), and how far the pen is lifted in its holder. */
    var gPen = $('[data-pen]', svg);
    var gArm = gPen ? $('[data-pen-arm]', gPen) : null;
    var gNib = gPen ? $('[data-pen-nib]', gPen) : null;
    var PS = 0.4;                             // plate pixels per sprite pixel
    var TIPX = 619.5, TIPY = 871;             // the nib's point, sprite pixels
    var AXX = 0.4108, AXY = 0.9117;           // unit vector along the arm
    var LIFT = 7;
    var Y0 = Math.max.apply(null, dots.map(function (d) { return d.y; }));   // lowest dot: the arm at full reach
    var KY = Y0 - PS * TIPY;
    function poseFor(x, y) {
      var e = Math.max(0, (Y0 - y) / AXY);
      return { kx: x - PS * TIPX + AXX * e, e: e };
    }
    // Parked: over the right margin of the paper, pen up, where the engraving first drew it.
    var PARK = poseFor(1319.5, Math.min(Y0, 504.5));
    var pen = { kx: PARK.kx, e: PARK.e, lift: LIFT };
    function drawPen() {
      if (!gPen) return;
      var sx = -pen.e * AXX / PS, sy = -pen.e * AXY / PS;
      gPen.setAttribute('transform', 'translate(' + pen.kx.toFixed(2) + ' ' + KY.toFixed(2) + ') scale(' + PS + ')');
      gArm.setAttribute('transform', 'translate(' + sx.toFixed(2) + ' ' + sy.toFixed(2) + ')');
      gNib.setAttribute('transform', 'translate(' + sx.toFixed(2) + ' ' + (sy - pen.lift / PS).toFixed(2) + ')');
    }
    function minJerk(t) { t = clamp(t, 0, 1); return t * t * t * (10 - 15 * t + 6 * t * t); }

    var landed = 0;
    var phase = 'wait', pt = 0, pdur = 0.5;   // wait | travel | settle | down | ink | dwell | up | park | idle
    var fromPose = null, toPose = null;
    var scanU = first - 1.2, scanMode = 'wait', scanT = 0;
    var hover = null, source = '';
    var LAST = first + (dots.length - 1) * step;

    function travelTo(target, next) {
      fromPose = { kx: pen.kx, e: pen.e };
      toPose = target;
      pdur = 0.34 + 0.0009 * Math.abs(target.kx - pen.kx) + 0.002 * Math.abs(target.e - pen.e);
      phase = next; pt = 0;
    }
    function frame(dt) {
      pt += dt;
      if (phase === 'wait') {
        if (pt >= pdur) travelTo(poseFor(dots[landed].x, dots[landed].y), 'travel');
      } else if (phase === 'travel' || phase === 'park') {
        // The block runs along the rail; the arm starts a beat later and both ease to rest.
        var u = pt / pdur;
        pen.kx = fromPose.kx + (toPose.kx - fromPose.kx) * minJerk(u);
        pen.e = fromPose.e + (toPose.e - fromPose.e) * minJerk((u - 0.12) / 0.88);
        if (u >= 1) {
          pen.kx = toPose.kx; pen.e = toPose.e;
          if (phase === 'park') { phase = 'idle'; scanMode = 'wait'; scanT = 0; }
          else { phase = 'settle'; pdur = 0.08; }
          pt = 0;
        }
      } else if (phase === 'settle') {
        if (pt >= pdur) { phase = 'down'; pt = 0; pdur = 0.11; }
      } else if (phase === 'down') {
        var a = clamp(pt / pdur, 0, 1);
        pen.lift = LIFT * (1 - a * a);
        if (a >= 1) { pen.lift = 0; place(dots[landed], landed, 0.6); phase = 'ink'; pt = 0; pdur = 0.26; }
      } else if (phase === 'ink') {
        // Ink: the spot grows to its size under the nib and stops.
        var g = clamp(pt / pdur, 0, 1), eo = 1 - (1 - g) * (1 - g) * (1 - g);
        dots[landed].el.setAttribute('r', (0.6 + (DOT_R - 0.6) * eo).toFixed(2));
        if (g >= 1) { dots[landed].el.setAttribute('r', String(DOT_R)); phase = 'dwell'; pt = 0; pdur = 0.1; }
      } else if (phase === 'dwell') {
        if (pt >= pdur) { phase = 'up'; pt = 0; pdur = 0.12; }
      } else if (phase === 'up') {
        var b = clamp(pt / pdur, 0, 1);
        pen.lift = LIFT * (1 - (1 - b) * (1 - b));
        if (b >= 1) {
          pen.lift = LIFT;
          landed++;
          if (landed < dots.length) travelTo(poseFor(dots[landed].x, dots[landed].y), 'travel');
          else travelTo(PARK, 'park');
        }
      }
      drawPen();
      if (phase !== 'idle' || hover !== null) return;
      // With the pen parked, a hairline reads across the chart, dot by dot, and goes back.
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
        var kk = clamp(scanT / 0.7, 0, 1), ee = kk * kk * (3 - 2 * kk);
        setIndex(LAST + 1.2 - ee * (LAST - first + 2.4));
        if (kk >= 1) { scanMode = 'wait'; scanT = -1.5; setIndex(null); }
      }
    }
    // The finished state: six dots on the paper, the pen parked.
    function finish() {
      dots.forEach(function (d, r) { place(d, r, DOT_R); d.el.setAttribute('r', String(DOT_R)); });
      landed = dots.length;
      phase = 'idle';
      pen.kx = PARK.kx; pen.e = PARK.e; pen.lift = LIFT;
      drawPen();
    }
    if (reduce.matches) finish(); else drawPen();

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
      setIndex(null);
      scanMode = 'wait'; scanT = 0;
    }
    fig.addEventListener('pointerleave', leave);
    fig.addEventListener('pointercancel', leave);

    return { el: fig, frame: frame, onReduce: function () { if (reduce.matches) { finish(); setIndex(null); } } };
  }

  /* ---------- Plate C: the tape reader ----------
     Three prints of one bench: the full loop, a short loop, an empty basket.
     They hold the same pixels everywhere except the tape, the pile and the
     basket, so a change of state is a hard-edged reveal that follows the tape:
     the pile drains under a falling level line, and the loop runs out along its
     own path. No print is ever faded over another. */
  function plateC(fig) {
    var svg = $('svg', fig);
    var live = $('[data-live]', svg);
    if (!live) return null;
    var prints = {};
    $$('[data-print]', svg).forEach(function (g) {
      var name = g.getAttribute('data-print');
      prints[name] = {
        g: g,
        img: $('image', g),
        ready: !!$('image', g).getAttribute('href'),
        zone: $('[data-m="zone-' + name + '"]', svg),
        loop: $('[data-m="loop-' + name + '"]', svg),
        band: $('[data-m="band-' + name + '"]', svg),
        tail: $('[data-m="tail-' + name + '"]', svg),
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
    if (!prints.full) return null;
    var TOP = 150, BOT = 762;                 // level line travel, plate y
    var ZX = 664, ZY = 60, ZH = 900;          // the zone right of the reader, and the raster's extent
    // The loop's centreline. Left of the zone its band is wide (it lies over plain
    // paper); inside the zone it is the width of the tape, so it carries no pile.
    var backPath = doc.getElementById('c-back');
    var bandLen = backPath ? backPath.getTotalLength() : 1;
    var SPLIT = 1, LOOPF = 0;                 // where the loop enters the zone, and where it leaves the reel
    if (backPath) {
      for (var bl = 0; bl <= bandLen; bl += 3) {
        var bp = backPath.getPointAtLength(bl);
        if (!LOOPF && bp.x >= 200) LOOPF = bl / bandLen;
        if (bp.x >= ZX) { SPLIT = bl / bandLen; break; }
      }
    }

    var state = 'full';                       // full | short | empty: also data-state on the figure
    var how = '';                             // which event emptied the basket: clear | new
    // What the masks show. Full print: below its level line in the zone, and the
    // loop between f0 and f1 of its length. Short print: above its level line, and
    // the loop between s0 and s1. The empty print lies under both.
    var v = { fl: TOP, f0: 0, f1: 1, sl: BOT, s0: 0, s1: 1 };
    var masked = false;
    var queue = [], cur = null, rate = 1, after = null;
    var feed = 0, speed = 0, target = 46, boost = 1, hold = 0;
    var grow = 0;
    var out = doc.querySelector('[data-readout="c"]');
    var outs = out ? $$('[data-c]', out) : [];
    var WORDS = {
      full: ['long', 'the whole session', 'overflowing'],
      short: ['short', 'a summary, then new turns', 'nearly empty'],
      clear: ['cut', 'nothing yet', 'empty'],
      'new': ['a fresh leader', 'only what you send next', 'empty']
    };
    var ring = svgEl('circle', { 'class': 'ring', r: 7, hidden: '' }, live);
    var blade = svgEl('circle', { 'class': 'ring', cx: 742, cy: 716, r: 34, hidden: '' }, live);
    var bladeT = 0;
    var zoneOut = out ? $('[data-c-zone]', out.parentNode) : null;
    var zoneIdle = zoneOut ? zoneOut.textContent : '';
    var ZONE = {
      back: 'Under the pointer: earlier turns, on their way back to the read head',
      head: 'Under the pointer: at the read head, being read again this turn',
      out: 'Under the pointer: read once more, dropping into the basket until the next turn'
    };
    var buttons = $$('button[data-event][data-for="c"]');

    function words() {
      var w = WORDS[state === 'empty' ? (how || 'clear') : state];
      for (var i = 0; i < outs.length; i++) setText(outs[i], w[i]);
      fig.setAttribute('data-state', state);
      buttons.forEach(function (b) {
        var k = b.getAttribute('data-event');
        b.classList.toggle('is-held', (state === 'short' && k === 'compact') || (state === 'empty' && k === (how || 'clear')));
      });
    }
    function showPrint(name, on) {
      var p = prints[name];
      if (p) p.g.style.display = on ? '' : 'none';
    }
    function setMasked(on) {
      masked = on;
      ['full', 'short'].forEach(function (n) {
        var p = prints[n];
        if (!p) return;
        if (on) p.g.setAttribute('mask', 'url(#c-m-' + n + ')'); else p.g.removeAttribute('mask');
      });
    }
    function bandAttrs(p, a, b) {
      // Show the loop between fractions a and b of its length: one dash, the rest gap.
      // Three widths along the loop: the doubled strand by the reel, the single
      // strand over plain paper, and the strand inside the zone.
      var loop0 = Math.min(a, LOOPF), loop1 = Math.min(b, LOOPF);
      var main0 = clamp(a, LOOPF, SPLIT), main1 = clamp(b, LOOPF, SPLIT);
      var tail0 = Math.max(a, SPLIT), tail1 = Math.max(b, SPLIT);
      function dash(el, x0, x1) {
        if (!el) return;
        if (x1 - x0 <= 0.0005) { el.setAttribute('visibility', 'hidden'); return; }
        el.removeAttribute('visibility');
        el.setAttribute('stroke-dasharray', '0 ' + (x0 * bandLen).toFixed(1) + ' ' + ((x1 - x0) * bandLen).toFixed(1) + ' ' + (bandLen * 2).toFixed(0));
      }
      dash(p.loop, loop0, loop1);
      dash(p.band, main0, main1);
      dash(p.tail, tail0, tail1);
    }
    function applyMasks() {
      var f = prints.full, s = prints.short;
      if (f && f.zone) { f.zone.setAttribute('y', v.fl.toFixed(1)); f.zone.setAttribute('height', Math.max(0, ZY + ZH - v.fl).toFixed(1)); bandAttrs(f, v.f0, v.f1); }
      if (s && s.zone) { s.zone.setAttribute('y', ZY); s.zone.setAttribute('height', Math.max(0, v.sl - ZY).toFixed(1)); bandAttrs(s, v.s0, v.s1); }
    }
    // The steady picture of a state: one print, no mask.
    function settle() {
      setMasked(false);
      showPrint('full', state === 'full');
      showPrint('short', state === 'short');
      showPrint('empty', state === 'empty');
      cur = null; queue = []; rate = 1; boost = 1;
      words();
    }

    /* Variants load on the first event, or when the pointer or the focus first
       reaches the buttons. A change never starts before both have decoded. */
    var loading = null;
    function loadOne(p) {
      return new Promise(function (resolve) {
        if (!p || p.ready) { resolve(); return; }
        var href = p.img.getAttribute('data-href'), alt = p.img.getAttribute('data-href-alt');
        var im = new Image();
        function done(url) {
          var set = function () { p.img.setAttribute('href', url); p.ready = true; resolve(); };
          if (im.decode) im.decode().then(set, set); else set();
        }
        im.onload = function () { done(im.src); };
        im.onerror = function () {
          if (alt && im.src.indexOf(alt) < 0) { im.src = alt; return; }
          p.ready = true; resolve();
        };
        im.src = href;
      });
    }
    function loadVariants() {
      if (!loading) loading = Promise.all([loadOne(prints.short), loadOne(prints.empty)]);
      return loading;
    }
    var panel = buttons.length ? buttons[0].parentNode : null;
    if (panel) {
      panel.addEventListener('pointerenter', loadVariants);
      panel.addEventListener('focusin', loadVariants);
    }

    function easeInOut(t) { return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2; }
    function easeIn(t) { return t * t; }
    function step(key, to, dur, ease) { return { key: key, to: to, dur: dur, ease: ease || easeInOut }; }

    // Start a change from one steady state to another: stack the prints, set the
    // masks to show the old picture exactly, then run the steps.
    function begin(next, kind, steps, done) {
      var from = state;
      state = next;
      if (next === 'empty') how = kind;
      else how = '';
      words();
      if (reduce.matches) { settle(); return; }
      showPrint('empty', true);
      showPrint('short', from === 'short' || next === 'short');
      showPrint('full', from === 'full' || next === 'full');
      if (from === 'full') { v.fl = TOP; v.f0 = 0; v.f1 = 1; v.sl = BOT; v.s0 = 0; v.s1 = 1; }
      else if (from === 'short') { v.fl = BOT; v.f0 = 0; v.f1 = 0; v.sl = BOT; v.s0 = 0; v.s1 = 1; }
      else { v.fl = BOT; v.f0 = 0; v.f1 = 0; v.sl = TOP; v.s0 = 0; v.s1 = 0; }
      if (from === 'full' && next === 'short') { v.f1 = 0; }     // the short print has the same loop: nothing to protect
      setMasked(true);
      applyMasks();
      queue = steps.slice();
      cur = null;
      after = done || null;
      rate = 1;
      if (!rafId) { finishNow(); }
    }
    function finishNow() { queue = []; cur = null; settle(); if (after) { var a = after; after = null; a(); } }
    function runSteps(dt) {
      if (!masked) return;
      var left = dt * rate;
      while (left > 0) {
        if (!cur) {
          if (!queue.length) { finishNow(); return; }
          cur = queue.shift();
          cur.t = 0;
          if (cur.key === 'call') { cur.to(); cur = null; continue; }
          cur.from = cur.key === 'wait' ? 0 : v[cur.key];
        }
        var use = Math.min(left, cur.dur - cur.t);
        cur.t += use; left -= use;
        if (cur.key !== 'wait') v[cur.key] = cur.from + (cur.to - cur.from) * cur.ease(cur.dur > 0 ? cur.t / cur.dur : 1);
        if (cur.t >= cur.dur - 1e-6) { if (cur.key !== 'wait') v[cur.key] = cur.to; cur = null; } else break;
      }
      applyMasks();
    }

    function event(kind) {
      grow = 0;
      loadVariants().then(function () {
        // A change still running is run out quickly first, then this one starts.
        if (masked) { rate = 9; var prev = after; after = function () { if (prev) prev(); fire(kind); }; return; }
        fire(kind);
      });
    }
    function fire(kind) {
      grow = 0;
      var fast = function () { boost = 5; }, slow = function () { boost = 1; };
      if (kind === 'compact') {
        // Nothing left to shorten: the blade still drops, on a loop that is already short or cut.
        if (state !== 'full') { bladeT = 0.6; return; }
        // The blade drops, the tape stops, then the pile drains down to one short loop.
        hold = 0.45; bladeT = 0.6;
        begin('short', kind, [step('wait', 0, 0.4), step('call', fast, 0), step('fl', BOT, 1.35), step('call', slow, 0)]);
      } else if (kind === 'clear') {
        if (state === 'empty') { how = 'clear'; words(); return; }
        // The loop runs out through the head: the pile drains, then the tail of
        // the tape leaves the basket, crosses the top and passes the reel.
        if (state === 'full') begin('empty', kind, [step('call', fast, 0), step('fl', BOT, 1.2), step('f1', 0, 0.85, easeIn), step('call', slow, 0)]);
        else begin('empty', kind, [step('call', fast, 0), step('sl', TOP, 0.7), step('s1', 0, 0.85, easeIn), step('call', slow, 0)]);
      } else if (kind === 'new') {
        if (state === 'empty') { how = 'new'; words(); return; }
        // A new session: the tape stops, the old loop is drawn out of the reader
        // from the head end and lifted away, and a fresh leader stays in the head.
        hold = 2.4;
        if (state === 'full') begin('empty', kind, [step('wait', 0, 0.25), step('f0', 1, 0.95), step('fl', BOT, 1.05)]);
        else begin('empty', kind, [step('wait', 0, 0.25), step('s0', 1, 0.95), step('sl', TOP, 0.6)]);
      }
    }
    // A shortened loop grows back as the session goes on: the tape threads round
    // the loop again, then the pile rises.
    function growBack() {
      if (state === 'empty') begin('short', 'grow', [step('s1', 1, 1.3), step('sl', BOT, 0.9)]);
      else if (state === 'short') begin('full', 'grow', [step('fl', TOP, 1.8)]);
    }

    function setOffsets(p) {
      if (p && p.g.style.display !== 'none') p.runs.forEach(function (r) { r.el.style.strokeDashoffset = (-((feed * r.dir + r.s0) % r.pitch)).toFixed(2); });
    }
    function frame(dt) {
      runSteps(dt);
      // The sprocket: the tape picks up speed and coasts down, it never jumps.
      var want = (state === 'empty' && !masked) || hold > 0 ? 0 : target * boost;
      speed += (want - speed) * Math.min(1, dt * 4);
      feed += speed * dt;
      if (hold > 0) hold -= dt;
      setOffsets(prints.full); setOffsets(prints.short); setOffsets(prints.empty);
      if (bladeT > 0) { bladeT -= dt; if (bladeT > 0.12) blade.removeAttribute('hidden'); else blade.setAttribute('hidden', ''); }
      if (state !== 'full' && !masked) {
        grow += dt;
        if (grow > (state === 'empty' ? 6 : 10)) { grow = 0; loadVariants().then(growBack); }
      }
    }
    settle();
    setOffsets(prints.full);

    fig.addEventListener('pointermove', function (e) {
      var p = userPoint(svg, e);
      var s = prints[state];
      if (!p || !s || !s.runs.length || masked) { leave(); return; }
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
        ring.removeAttribute('hidden');
        ring.setAttribute('cx', best.x);
        ring.setAttribute('cy', best.y);
        setText(zoneOut, ZONE[best.zone] || zoneIdle);
      } else leave();
    });
    function leave() { ring.setAttribute('hidden', ''); setText(zoneOut, zoneIdle); }
    fig.addEventListener('pointerleave', leave);
    fig.addEventListener('pointercancel', leave);

    return {
      el: fig,
      frame: frame,
      event: event,
      onReduce: function () { if (reduce.matches) { after = null; settle(); blade.setAttribute('hidden', ''); } }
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
        if (!p.event || (id && p.el.getAttribute('data-plate') !== id)) return;
        // The figure records what was fired on it: the last event and a running count.
        p.el.setAttribute('data-last-event', kind);
        p.el.setAttribute('data-events', String((parseInt(p.el.getAttribute('data-events'), 10) || 0) + 1));
        p.event(kind);
      });
      if (id !== 'c') flash(btn);               // plate C holds its own button for as long as its state lasts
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
