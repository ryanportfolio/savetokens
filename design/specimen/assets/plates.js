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

  /* ---------- Page chrome ----------
     Invert and Menu are wired by the script in each page's head, so they work
     from the first paint, before this file has arrived. */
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
        // A browser that coarsens timestamps (Firefox with resistFingerprinting)
        // reports most frames at the same instant, so the median interval is zero
        // and would make the divisor infinite and stop every plate. Then the
        // average over the window gives the frame rate instead.
        var gap = sorted[12];
        if (gap < 1) { gap = 0; for (var g = 0; g < 24; g++) gap += probe[g]; gap /= 24; }
        var hz = gap >= 1 ? 1000 / gap : 60;
        skip = Math.min(8, Math.max(1, Math.ceil(hz / 60 - 0.08)));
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
    // A plate may want to know whether its frames are being drawn (plate C's busy marks).
    for (var i = 0; i < plates.length; i++) if (plates[i].onRun) plates[i].onRun(rafId !== 0 && plates[i].visible);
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
      // Presses made while the pens were held or flying back: each lands on the new
      // sweep in the order it was made, a few columns apart so the marks stay apart.
      if (pending.length && c % 6 === 0) { var late = pending.shift(); sim.fire(late); evCur.push({ c: c, kind: late }); }
      var auto = sim.step(SWEEP / N);
      if (auto) { sim.fire(auto); evCur.push({ c: c, kind: auto }); lastEvent = 'auto /compact'; }
      sim.sample(cur, c, N);
    }
    // A press is never dropped. The readout names it at press time, and a screen
    // reader hears it once; between sweeps it waits in line for the pen.
    function fire(kind) {
      lastEvent = kind === 'new' ? 'new session' : '/' + kind;
      if (mode !== 'sweep' || filled >= N) pending.push(kind);
      else { sim.fire(kind); evCur.push({ c: filled, kind: kind }); }
      readout();
      say();
    }
    function say() {
      if (!sayEl) return;
      var line = 'Fired on the scope: ' + lastEvent + '.';
      sayEl.textContent = '';
      setTimeout(function () { sayEl.textContent = line; }, 60);
    }
    var pending = [];
    var sayEl = doc.querySelector('[data-say="a"]');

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
        }
        return;
      }
      render(false);
    }
    // The finished state: one whole sweep, drawn at once. Used when motion is
    // reduced, and as the picture behind a paused or not-yet-started plate.
    function still(eventKind) {
      sim = newSim();
      evCur = []; evOld = []; hasOld = false; lastEvent = ''; pending = [];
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
    if (doc.getElementById('plate-a-keys')) svg.setAttribute('aria-describedby', 'plate-a-keys');
    // To assistive technology the focused plate is a slider: its value is the cursor's
    // column and its value text is the four traces there. Both are written on a key
    // press only, so the sweep and the pointer stay silent.
    svg.setAttribute('role', 'slider');
    svg.setAttribute('aria-valuemin', '0');
    svg.setAttribute('aria-valuemax', String(N - 1));
    function tell() {
      svg.setAttribute('aria-valuenow', String(cursorX === null ? 0 : Math.round(cursorX - X0)));
      svg.setAttribute('aria-valuetext', cursorX === null ? 'Cursor hidden' : outs.map(function (dd) {
        return dd.previousElementSibling.lastChild.nodeValue + ': ' + dd.textContent;
      }).join(', '));
    }
    tell();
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
      tell();
    });
    svg.addEventListener('blur', function () { hideCursor(); tell(); });

    return {
      el: fig,
      frame: frame,
      event: function (kind) {
        if (reduce.matches) { still(kind); say(); return; }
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
    // that keeps every dot on the paper and inside the pen arm's reach. It places
    // the dots and is printed nowhere: the strip under the plate states the scale
    // in words, and the six values stay in the table.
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
    // The print and the pen are decoded at an idle moment after load, ahead of the
    // scroll that brings the plate in, so its first frame on screen is the whole print.
    function decodeAhead() { $$('image', svg).forEach(function (im) { if (im.decode) im.decode().catch(function () {}); }); }
    if (window.requestIdleCallback) window.requestIdleCallback(decodeAhead, { timeout: 2500 }); else setTimeout(decodeAhead, 800);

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

    return {
      el: fig, frame: frame,
      // Paused before the pen has started: show the finished chart, not blank paper.
      onRun: function (on) { if (!on && paused && landed === 0) finish(); },
      onReduce: function () { if (reduce.matches) { finish(); setIndex(null); } }
    };
  }

  /* ---------- Plate C: the tape reader ----------
     Three prints of one bench: the full loop, a short loop, an empty basket.
     The full and the short print share one drawing of the basket, so the pile
     is the full print laid over the short one a fold at a time. A fold map
     holds, for every pixel right of the reader, the step at which the fold
     drawn there is laid down, from the basket floor up, and the pile level
     moves in step with the tape feed. Every edge on screen is an edge in the
     print. The empty print draws its basket differently, so that print changes
     in one frame, and only when the pile has gone: the short print's own tape
     then runs out, or back in, along its path over plain paper. No print is
     ever faded over another. */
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
    var STEPS = 110;                          // steps in the fold map
    // Tape fed, in plate px, while a whole pile is laid, and while it is taken away. Even
    // at the fast feed the pile loses less than a quarter of itself in a quarter second.
    var GROW = 575, DRAIN = 330;
    var ZX = 664;                             // the fold map starts right of the reader
    var foldImg = $('[data-m="folds"]', svg);
    var thr = $$('[data-thr]', svg);
    var foldsReady = false;
    var mk = {};                              // the parts of the short print's mask
    ['ground', 'basket', 'exit', 'loop', 'band', 'tail'].forEach(function (k) { mk[k] = $('[data-m="' + k + '-short"]', svg); });
    // The short print's tape. Its band is wide by the reel (a doubled strand over
    // plain paper), narrower over the top, and the width of the tape past the reader.
    var backPath = doc.getElementById('c-back-s');
    var exitPath = doc.getElementById('c-exit-s');
    var bandLen = backPath ? backPath.getTotalLength() : 1;
    var exitLen = exitPath ? exitPath.getTotalLength() : 1;
    var SPLIT = 1, LOOPF = 0;                 // where the loop passes the reader, and where it leaves the reel
    if (backPath) {
      for (var bl = 0; bl <= bandLen; bl += 3) {
        var bp = backPath.getPointAtLength(bl);
        if (!LOOPF && bp.x >= 200) LOOPF = bl / bandLen;
        if (bp.x >= ZX) { SPLIT = bl / bandLen; break; }
      }
    }

    // full | short | empty. A press sets it to where the plate is going, at once. The figure's
    // data-state is written in finish() only, so it names the picture last settled on and is
    // never ahead of the drawing.
    var state = 'full';
    var how = '';                             // the event that last shortened the loop: compact | clear | new
    var phase = '';                           // '' at rest, 'out' while a press is carried out, 'thread' while a leader threads, 'grow' while the pile grows
    // Which basket is drawn: 'S' the one the short and full prints share, 'E' the empty
    // print's, 'X' while the short print's tape runs in or out over the empty print.
    var mode = 'S';
    // lv: how many steps of the fold map are laid (0 is the short loop alone, STEPS the
    // whole pile). In mode X the short print shows its loop between s0 and s1 of its
    // length, the strand from the reader up to ex of its length, and, when z is 1, the
    // basket with the tape that lies in it.
    var v = { lv: STEPS, s0: 0, s1: 1, ex: 1, z: 1 };
    var busy = false;                         // a press is being carried out, or a leader is threading
    var running = false;                      // its steps are in the queue (false while the prints still load)
    var queue = [], cur = null, rate = 1, after = null;
    var feed = 0, speed = 0, target = 46, boost = 1, hold = 0;
    var rest = 0;                             // seconds the plate has stood in a shortened state
    var midWord = '';
    var out = doc.querySelector('[data-readout="c"]');
    var outs = out ? $$('[data-c]', out) : [];
    var sayEl = doc.querySelector('[data-say="c"]');
    var WORDS = {
      full: ['long', 'the whole session', 'overflowing'],
      short: ['short', 'a summary, then new turns', 'nearly empty'],
      clear: ['cut', 'nothing yet', 'empty'],
      'new': ['a fresh leader', 'only what you send next', 'empty']
    };
    // What the readout says while the drawing is still on its way to a state.
    var GOING = { compact: 'being cut', clear: 'running out', 'new': 'being lifted out' };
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
      // `how` can be 'compact' while an earlier press is still settling an empty basket.
      var w = WORDS[state === 'empty' ? (how || 'clear') : state] || WORDS.clear;
      if (phase === 'out') w = [GOING[how], midWord, 'emptying'];
      else if (phase === 'thread') w = ['threading', w[1], 'empty'];
      else if (phase === 'grow') w = ['growing', how === 'compact' ? WORDS.short[1] : 'the new turns', 'filling'];
      for (var i = 0; i < outs.length; i++) setText(outs[i], w[i]);
      // The button of the event that shortened the loop stays held until the pile is back.
      buttons.forEach(function (b) {
        var held = state !== 'full' && b.getAttribute('data-event') === how;
        b.classList.toggle('is-held', held);
        b.setAttribute('aria-pressed', held ? 'true' : 'false');
      });
    }
    // One line for a screen reader, once per press: the event and where it leaves the plate.
    function say(kind) {
      if (!sayEl) return;
      var w = WORDS[state === 'empty' ? (how || 'clear') : state] || WORDS.clear;
      var line = (kind === 'new' ? 'New session' : '/' + kind) + '. Loop: ' + w[0] + '. Read on each turn: ' + w[1] + '. Basket: ' + w[2] + '.';
      sayEl.textContent = '';
      setTimeout(function () { sayEl.textContent = line; }, 60);
    }
    // While a change runs the figure is marked busy, for assistive technology and for
    // tools: aria-busy, and a Web Animation that lasts as long as the change does. The
    // marks follow the drawing. With the plates paused or the plate off screen a change
    // that has started stands still, so both marks come off, and go back on when the
    // frames run again. A press still waiting for its prints keeps them on.
    var mark = null;
    var drawing = false;                      // frames are being drawn for this plate
    function markBusy() {
      if (busy && (drawing || !running)) {
        fig.setAttribute('aria-busy', 'true');
        if (!mark && fig.animate) mark = fig.animate([], { duration: 6e5 });
      } else {
        fig.removeAttribute('aria-busy');
        if (mark) { mark.cancel(); mark = null; }
      }
    }
    function setBusy(on) { busy = on; markBusy(); }
    function show(p, on) {
      if (p && p.on !== on) { p.on = on; p.g.style.display = on ? '' : 'none'; }
    }
    function maskOf(p, id) {
      if (!p || p.mask === id) return;
      p.mask = id;
      if (id) p.g.setAttribute('mask', 'url(#' + id + ')'); else p.g.removeAttribute('mask');
    }
    // Show a path between fractions x0 and x1 of its length: one dash, the rest gap.
    function dash(el, x0, x1, len) {
      if (!el) return;
      if (x1 - x0 <= 0.0005) { el.setAttribute('visibility', 'hidden'); return; }
      el.removeAttribute('visibility');
      el.setAttribute('stroke-dasharray', '0 ' + (x0 * len).toFixed(1) + ' ' + ((x1 - x0) * len).toFixed(1) + ' ' + (len * 2 + 99).toFixed(0));
    }
    var shownT = -1;
    function draw() {
      var f = prints.full, s = prints.short, e = prints.empty;
      if (mode === 'S') {
        // Without the fold map the pile cannot be laid by folds: it is there or it is not.
        var t = foldsReady ? Math.round(v.lv) : (v.lv >= STEPS / 2 ? STEPS : 0);
        show(e, false);
        show(s, t < STEPS); maskOf(s, '');
        show(f, t > 0); maskOf(f, t < STEPS ? 'c-m-full' : '');
        if (t > 0 && t < STEPS && t !== shownT) {
          // Map value 255 - 2 * step: everything laid by step t comes out white, the rest black.
          shownT = t;
          var ic = (2 * t - 253.5).toFixed(1);
          thr.forEach(function (n) { n.setAttribute('intercept', ic); });
        }
      } else if (mode === 'E') {
        show(e, true); show(s, false); show(f, false);
      } else {
        show(e, true); show(f, false); show(s, true); maskOf(s, 'c-m-short');
        dash(mk.loop, Math.min(v.s0, LOOPF), Math.min(v.s1, LOOPF), bandLen);
        dash(mk.band, clamp(v.s0, LOOPF, SPLIT), clamp(v.s1, LOOPF, SPLIT), bandLen);
        dash(mk.tail, Math.max(v.s0, SPLIT), Math.max(v.s1, SPLIT), bandLen);
        dash(mk.exit, 0, v.ex, exitLen);
        if (mk.ground) mk.ground.classList.toggle('m-off', !v.z);
        if (mk.basket) mk.basket.classList.toggle('m-off', !v.z);
      }
    }
    // A change is over, or there was nothing to change: the state is what is drawn.
    function finish() {
      queue = []; cur = null; rate = 1; boost = 1; hold = 0; after = null; running = false;
      state = mode === 'E' ? 'empty' : v.lv >= STEPS ? 'full' : 'short';
      if (state === 'full') how = '';
      else if (!how) how = state === 'short' ? 'compact' : 'clear';
      // After /compact the short loop rests a moment; after a fresh leader it grows at once.
      phase = state === 'short' && how !== 'compact' ? 'grow' : '';
      fig.setAttribute('data-state', state);
      setBusy(false);
      words();
      draw();
    }

    /* The two other prints and the fold map load on the first event, or when the
       pointer or the focus first reaches the buttons. A press is answered at once
       in the readout and on the button; the drawing starts when all have decoded. */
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
    function loadFolds() {
      return new Promise(function (resolve) {
        if (!foldImg) { resolve(); return; }
        var url = foldImg.getAttribute('data-href');
        var im = new Image();
        im.onload = function () {
          var set = function () { foldImg.setAttribute('href', url); foldsReady = thr.length > 0; resolve(); };
          if (im.decode) im.decode().then(set, set); else set();
        };
        im.onerror = function () { resolve(); };
        im.src = url;
      });
    }
    function loadVariants() {
      if (!loading) loading = Promise.all([loadOne(prints.short), loadOne(prints.empty), loadFolds()]);
      return loading;
    }
    var panel = buttons.length ? buttons[0].parentNode : null;
    if (panel) {
      panel.addEventListener('pointerenter', loadVariants);
      panel.addEventListener('focusin', loadVariants);
    }
    // They are also fetched ahead, at an idle moment, so a press from the keyboard or a
    // touch does not wait for them on a slow link: once the page's own files are in, the
    // plate is within a screen of the window, and the reader has scrolled or has stayed
    // six seconds. Never in the first seconds of a visit with no input.
    var near = false, stirred = false, pageIn = doc.readyState === 'complete';
    function ahead() {
      if (loading || !near || !stirred || !pageIn) return;
      if (window.requestIdleCallback) window.requestIdleCallback(function () { loadVariants(); }, { timeout: 3000 });
      else setTimeout(loadVariants, 200);
    }
    if ('IntersectionObserver' in window) {
      new IntersectionObserver(function (entries) {
        near = entries[entries.length - 1].isIntersecting;
        ahead();
      }, { rootMargin: '100% 0px' }).observe(fig);
      window.addEventListener('scroll', function () { stirred = true; ahead(); }, { passive: true, once: true });
      var stayed = function () {
        pageIn = true;
        ahead();
        setTimeout(function () { stirred = true; ahead(); }, Math.max(0, 6000 - performance.now()));
      };
      if (pageIn) stayed(); else window.addEventListener('load', stayed);
    }

    function easeInOut(t) { return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2; }
    function easeIn(t) { return t * t; }
    // A step moves one value over a time; `also` moves a second value over the first part of it.
    function step(key, to, dur, ease, also) { return { key: key, to: to, dur: dur, ease: ease || easeInOut, also: also || null }; }
    // A fed step moves the pile level by the tape that passes, not by the clock.
    function fed(to, dist) { return { key: 'lv', to: to, dist: Math.max(1, dist) }; }
    function call(fn) { return { key: 'call', to: fn, dur: 0 }; }

    function runSteps(dt) {
      if (!running) return;
      var left = dt * rate;
      while (left > 0) {
        if (!cur) {
          if (!queue.length) {
            // A press that came in during this change starts now, from the picture as it stands.
            var a = after; after = null;
            if (a) { a(); if (queue.length) continue; }
            finish();
            return;
          }
          cur = queue.shift();
          cur.t = 0;
          if (cur.key === 'call') { cur.to(); cur = null; continue; }
          cur.from = cur.key === 'wait' ? 0 : v[cur.key];
          if (cur.also) cur.from2 = v[cur.also.key];
        }
        if (cur.dist) {
          cur.t += Math.max(speed, 0.2 * target) * left / cur.dist;
          left = 0;
          v.lv = cur.from + (cur.to - cur.from) * Math.min(1, cur.t);
          if (cur.t >= 1) cur = null;
          continue;
        }
        var use = Math.min(left, cur.dur - cur.t);
        cur.t += use; left -= use;
        var u = cur.dur > 0 ? cur.t / cur.dur : 1;
        if (cur.key !== 'wait') v[cur.key] = cur.from + (cur.to - cur.from) * cur.ease(u);
        if (cur.also) v[cur.also.key] = cur.from2 + (cur.also.to - cur.from2) * easeInOut(Math.min(1, u / cur.also.frac));
        if (cur.t >= cur.dur - 1e-6) {
          if (cur.key !== 'wait') v[cur.key] = cur.to;
          if (cur.also) v[cur.also.key] = cur.also.to;
          cur = null;
        } else break;
      }
      draw();
    }
    // Carry out everything that is planned at once: no motion allowed, or no frames running.
    function runOut() {
      for (;;) {
        while (cur || queue.length) {
          var s = cur || queue.shift();
          cur = null;
          if (s.key === 'call') s.to();
          else if (s.key !== 'wait') { v[s.key] = s.to; if (s.also) v[s.also.key] = s.also.to; }
        }
        if (!after) break;
        var a = after; after = null; a();
      }
      finish();
    }

    // A press, part one: answered at once. The readout names what is happening, the
    // button is held, and a screen reader hears the result. The drawing follows in start().
    function answer(kind) {
      rest = 0;
      // With motion off nothing grows back, so a press would leave the plate empty for the
      // rest of the visit. Each press there shows its event's end state on the full loop.
      if (reduce.matches) { state = 'full'; how = ''; phase = ''; setText(outs[1], WORDS.full[1]); }
      var going = running;
      var acts = kind === 'compact'
        ? state === 'full' || (state === 'short' && !going && v.lv > 0.5)
        : state !== 'empty' || going;
      if (acts) {
        if (phase !== 'out') midWord = outs[1] ? outs[1].textContent : '';
        how = kind;
        state = kind === 'compact' ? 'short' : 'empty';
        phase = 'out';
        setBusy(true);
      } else if (kind !== 'compact') how = kind;        // an empty basket: the readout says which event left it so
      words();
      say(kind);
    }
    // A press, part two: the drawing, once the prints have decoded.
    function start(kind) {
      // A change still running is run out quickly first, then this one starts.
      if (running) {
        var prev = after;
        after = function () { if (prev) prev(); plan(kind); };
        if (reduce.matches || !rafId) runOut(); else rate = 9;
        return;
      }
      // Motion off: the event is applied to the full loop (see answer()).
      if (reduce.matches) { mode = 'S'; v.lv = STEPS; v.s0 = 0; v.s1 = 1; v.ex = 1; v.z = 1; }
      plan(kind);
      if (reduce.matches || !rafId) { runOut(); return; }
      if (!queue.length) finish(); else { running = true; setBusy(true); draw(); }
    }
    function event(kind) {
      answer(kind);
      loadVariants().then(function () { start(kind); });
    }
    // The steps of an event, from the picture as it stands.
    function plan(kind) {
      rest = 0;
      queue = []; cur = null; rate = 1;
      var fast = call(function () { boost = 5; }), slow = call(function () { boost = 1; });
      var part = v.lv / STEPS;
      var toX = call(function () { mode = 'X'; v.s0 = 0; v.s1 = 1; v.ex = 1; v.z = 1; });
      var toE = call(function () { mode = 'E'; });
      var pop = call(function () { v.z = 0; });
      if (kind === 'compact') {
        // The blade drops. With a pile to shorten, the tape stops, then runs fast while
        // the pile is drawn off fold by fold, down to one short loop.
        bladeT = 0.6;
        if (mode === 'S' && v.lv > 0.5) { hold = 0.45; queue = [step('wait', 0, 0.4), fast, fed(0, DRAIN * part + 40), slow]; }
      } else if (mode === 'S' && kind === 'clear') {
        // The loop runs out through the head: the pile is drawn off fold by fold, the
        // last tape leaves the basket, and its tail crosses the top and passes the reel.
        queue = [fast];
        if (v.lv > 0.5) queue.push(fed(0, DRAIN * part + 30));
        queue.push(toX, pop, step('s1', 0, 0.85, easeIn, { key: 'ex', to: 0, frac: 0.35 }), slow, toE);
      } else if (mode === 'S') {
        // A new session: the tape stops, the pile is lifted off, the old loop is drawn
        // out of the reader from the head end, and a fresh leader stays in the head.
        hold = 9;
        queue = [step('wait', 0, 0.25)];
        if (v.lv > 0.5) queue.push(step('lv', 0, 0.3 + 1.3 * part, function (t) { return t; }));
        queue.push(toX, step('s0', 1, 0.95), pop, step('ex', 0, 0.25), toE);
      }
    }
    // An empty reader does not stay empty: a leader threads round the loop and
    // lands in the basket, and from there the pile grows with the tape.
    function thread() {
      rest = 0;
      loadVariants().then(function () {
        if (busy || mode !== 'E') return;
        phase = 'thread';
        setBusy(true);
        words();
        queue = [
          call(function () { mode = 'X'; v.s0 = 0; v.s1 = 0; v.ex = 0; v.z = 0; }),
          step('s1', 1, 1.3, easeInOut, { key: 'ex', to: 1, frac: 0.4 }),
          call(function () { mode = 'S'; v.lv = 0; v.s0 = 0; v.s1 = 1; v.ex = 1; v.z = 1; })
        ];
        cur = null; rate = 1; running = true;
      });
    }

    function setOffsets(p) {
      if (p && p.on) p.runs.forEach(function (r) { r.el.style.strokeDashoffset = (-((feed * r.dir + r.s0) % r.pitch)).toFixed(2); });
    }
    function frame(dt) {
      // The sprocket: the tape picks up speed and coasts down, it never jumps.
      var want = (mode === 'E' && !busy) || hold > 0 ? 0 : target * boost;
      speed += (want - speed) * Math.min(1, dt * 4);
      feed += speed * dt;
      if (hold > 0) hold -= dt;
      runSteps(dt);
      if (!busy) {
        if (mode === 'E') {
          rest += dt;
          if (rest > 2) thread();
        } else if (v.lv < STEPS) {
          // The pile grows back with the tape: one step of the fold map for a fixed length fed.
          rest += dt;
          if (how !== 'compact' || rest > 2.2) {
            if (phase !== 'grow') { phase = 'grow'; words(); }
            v.lv = Math.min(STEPS, v.lv + speed * dt * STEPS / GROW);
            if (v.lv >= STEPS) finish(); else draw();
          }
        }
      }
      setOffsets(prints.full); setOffsets(prints.short); setOffsets(prints.empty);
      if (bladeT > 0) { bladeT -= dt; if (bladeT > 0.12) blade.removeAttribute('hidden'); else blade.setAttribute('hidden', ''); }
    }
    finish();
    setOffsets(prints.full);

    fig.addEventListener('pointermove', function (e) {
      var p = userPoint(svg, e);
      var s = prints[state];
      if (!p || !s || !s.runs.length || busy || (mode === 'S' && v.lv > 0 && v.lv < STEPS)) { leave(); return; }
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
      onRun: function (on) { drawing = on; markBusy(); },
      onReduce: function () { if (reduce.matches) { if (busy) runOut(); blade.setAttribute('hidden', ''); } }
    };
  }

  /* ---------- Wiring ---------- */
  var makers = { a: plateA, b: plateB, c: plateC };
  $$('figure.plate[data-plate]').forEach(function (fig) {
    var make = makers[fig.getAttribute('data-plate')];
    // One plate failing to start must not keep the page's controls hidden.
    var p = null;
    try { p = make ? make(fig) : null; } catch (e) { if (window.console) console.error(e); }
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
  // Last step: every handler above is attached, so the controls that need this
  // file may show (site.css keeps them hidden, in their place, until this class).
  root.classList.add('plates-on');
})();
