/* ==========================================================================
   chart.js — 의존성 없는 경량 SVG 차트 (라인 / 바 / 링)
   컨테이너 실제 픽셀 폭에 맞춰 viewBox를 잡으므로 좁은 화면에서도
   글자·선이 찌그러지지 않습니다.
   ========================================================================== */
(function (global) {
  'use strict';

  const NS = 'http://www.w3.org/2000/svg';
  const PALETTE = ['#cc785c', '#6d8bab', '#6a9e78', '#c99a4e', '#9b7cb0'];

  function svg(tag, attrs) {
    const n = document.createElementNS(NS, tag);
    for (const k in attrs) {
      if (attrs[k] === null || attrs[k] === undefined) continue;
      n.setAttribute(k, attrs[k]);
    }
    return n;
  }

  function text(cls, x, y, anchor, content, style) {
    const t = svg('text', { class: cls, x, y, 'text-anchor': anchor, style });
    t.textContent = content;
    return t;
  }

  function niceScale(min, max, ticks) {
    if (min === max) { min -= 1; max += 1; }
    const raw = (max - min) / (ticks || 4);
    const mag = Math.pow(10, Math.floor(Math.log10(Math.abs(raw) || 1)));
    const norm = raw / mag;
    const step = (norm <= 1 ? 1 : norm <= 2 ? 2 : norm <= 5 ? 5 : 10) * mag;
    return { min: Math.floor(min / step) * step, max: Math.ceil(max / step) * step, step };
  }

  /** 컨테이너 폭을 측정해 실제 픽셀 좌표계로 그려주는 래퍼 */
  function responsive(height, build) {
    const holder = document.createElement('div');
    holder.style.width = '100%';
    holder.style.height = height + 'px';
    let lastW = 0;

    function draw() {
      const w = Math.round(holder.clientWidth || (holder.parentElement && holder.parentElement.clientWidth) || 600);
      if (w < 40 || Math.abs(w - lastW) < 8) return;
      lastW = w;
      holder.innerHTML = '';
      holder.appendChild(build(w, height));
    }

    requestAnimationFrame(draw);
    if (global.ResizeObserver) new ResizeObserver(draw).observe(holder);
    else global.addEventListener('resize', U.debounce(draw, 150));
    return holder;
  }

  const Chart = {};
  Chart.PALETTE = PALETTE;

  /**
   * 라인 차트
   * opts: { series:[{name,color,points:[{y,label}]}], height, target:{value,label},
   *         yFmt, xLabels:[..], area:bool }
   */
  Chart.line = function (opts) {
    const H = opts.height || 190;
    return responsive(H, (W) => buildLine(opts, W, H));
  };

  function buildLine(opts, W, H) {
    const yFmt = opts.yFmt || (v => U.fmt(v, 1));
    const series = (opts.series || []).filter(s => s.points && s.points.some(p => p.y !== null && !isNaN(p.y)));

    const root = svg('svg', { class: 'chart', viewBox: `0 0 ${W} ${H}`, width: '100%', height: H });

    if (!series.length) {
      root.appendChild(text('axis-text', W / 2, H / 2, 'middle', '데이터 없음'));
      return root;
    }

    const all = series.flatMap(s => s.points.map(p => p.y)).filter(v => v !== null && !isNaN(v));
    let lo = Math.min.apply(null, all), hi = Math.max.apply(null, all);
    const hasTarget = opts.target && opts.target.value !== null && opts.target.value !== undefined;
    if (hasTarget) { lo = Math.min(lo, opts.target.value); hi = Math.max(hi, opts.target.value); }
    const pad = (hi - lo) * 0.12 || Math.abs(hi * 0.05) || 1;
    const sc = niceScale(lo - pad, hi + pad, 4);

    // Y축 라벨 폭 측정 (대략)
    const sample = [sc.min, sc.max].map(yFmt).reduce((a, b) => (a.length > b.length ? a : b), '');
    const padL = Math.max(30, sample.length * 6.4 + 8);
    const padR = 10, padT = 10, padB = 22;

    const n = Math.max.apply(null, series.map(s => s.points.length));
    const maxX = Math.max(1, n - 1);
    const px = i => padL + (i / maxX) * (W - padL - padR);
    const py = v => padT + (1 - (v - sc.min) / (sc.max - sc.min || 1)) * (H - padT - padB);

    for (let v = sc.min; v <= sc.max + 1e-9; v += sc.step) {
      const y = py(v);
      root.appendChild(svg('line', { class: 'grid-line', x1: padL, x2: W - padR, y1: y, y2: y }));
      root.appendChild(text('axis-text', padL - 6, y + 3.5, 'end', yFmt(v)));
    }

    if (hasTarget) {
      const y = py(opts.target.value);
      root.appendChild(svg('line', { class: 'target-line', x1: padL, x2: W - padR, y1: y, y2: y }));
      if (opts.target.label) {
        root.appendChild(text('axis-text', W - padR, y - 5, 'end', opts.target.label, 'fill:var(--clay)'));
      }
    }

    const xl = opts.xLabels || [];
    if (xl.length) {
      const maxLabels = Math.max(2, Math.floor((W - padL - padR) / 46));
      const stepN = Math.max(1, Math.ceil(xl.length / maxLabels));
      xl.forEach((lab, i) => {
        if (i % stepN !== 0 && i !== xl.length - 1) return;
        root.appendChild(text('axis-text', px(i), H - 6, 'middle', lab));
      });
    }

    series.forEach((s, si) => {
      const color = s.color || PALETTE[si % PALETTE.length];
      const pts = s.points.map((p, i) => ({ x: px(i), y: py(p.y), raw: p }))
        .filter(p => !isNaN(p.y) && p.raw.y !== null);
      if (!pts.length) return;

      if (opts.area !== false && series.length === 1) {
        const gid = 'g' + Math.random().toString(36).slice(2, 9);
        const defs = svg('defs');
        const lg = svg('linearGradient', { id: gid, x1: 0, y1: 0, x2: 0, y2: 1 });
        lg.appendChild(svg('stop', { offset: '0%', 'stop-color': color, 'stop-opacity': .22 }));
        lg.appendChild(svg('stop', { offset: '100%', 'stop-color': color, 'stop-opacity': 0 }));
        defs.appendChild(lg);
        root.appendChild(defs);
        root.appendChild(svg('path', {
          fill: `url(#${gid})`, stroke: 'none',
          d: `M${pts[0].x},${H - padB} ` + pts.map(p => `L${p.x},${p.y}`).join(' ') +
             ` L${pts[pts.length - 1].x},${H - padB} Z`
        }));
      }

      root.appendChild(svg('path', {
        class: 'series-line', stroke: color,
        d: 'M' + pts.map(p => `${p.x},${p.y}`).join(' L')
      }));

      const r = pts.length > 30 ? 2 : 3.2;
      pts.forEach(p => {
        const c = svg('circle', { class: 'series-dot', cx: p.x, cy: p.y, r, fill: color });
        const ti = svg('title');
        ti.textContent = (p.raw.label ? p.raw.label + ' · ' : '') + yFmt(p.raw.y);
        c.appendChild(ti);
        root.appendChild(c);
      });
    });

    return root;
  }

  /**
   * 세로 막대 차트
   * opts: { bars:[{label,value,color,sub}], height, yFmt, target:{value} }
   */
  Chart.bar = function (opts) {
    const H = opts.height || 180;
    return responsive(H, (W) => buildBar(opts, W, H));
  };

  function buildBar(opts, W, H) {
    const bars = opts.bars || [];
    const yFmt = opts.yFmt || (v => U.fmt(v, 0));
    const root = svg('svg', { class: 'chart', viewBox: `0 0 ${W} ${H}`, width: '100%', height: H });
    if (!bars.length) {
      root.appendChild(text('axis-text', W / 2, H / 2, 'middle', '데이터 없음'));
      return root;
    }

    const hi = Math.max.apply(null, bars.map(b => b.value || 0)
      .concat(opts.target && opts.target.value ? [opts.target.value] : [0]));
    const sc = niceScale(0, hi * 1.12 || 1, 4);

    const sample = [sc.min, sc.max].map(yFmt).reduce((a, b) => (a.length > b.length ? a : b), '');
    const padL = Math.max(28, sample.length * 6.4 + 8);
    const padR = 10, padT = 10, padB = 22;
    const py = v => padT + (1 - (v - sc.min) / (sc.max - sc.min || 1)) * (H - padT - padB);

    for (let v = sc.min; v <= sc.max + 1e-9; v += sc.step) {
      const y = py(v);
      root.appendChild(svg('line', { class: 'grid-line', x1: padL, x2: W - padR, y1: y, y2: y }));
      root.appendChild(text('axis-text', padL - 6, y + 3.5, 'end', yFmt(v)));
    }

    if (opts.target && opts.target.value) {
      const y = py(opts.target.value);
      root.appendChild(svg('line', { class: 'target-line', x1: padL, x2: W - padR, y1: y, y2: y }));
    }

    const slot = (W - padL - padR) / bars.length;
    const bw = Math.max(3, Math.min(36, slot * 0.62));
    const maxLabels = Math.max(2, Math.floor((W - padL - padR) / 40));
    const stepN = Math.max(1, Math.ceil(bars.length / maxLabels));

    bars.forEach((b, i) => {
      const x = padL + slot * i + (slot - bw) / 2;
      const y = py(b.value || 0);
      const h = Math.max(1, (H - padB) - y);
      const rect = svg('rect', { class: 'bar-rect', x, y, width: bw, height: h, rx: Math.min(4, bw / 2), fill: b.color || 'var(--clay)' });
      const ti = svg('title');
      ti.textContent = b.label + ' · ' + yFmt(b.value) + (b.sub ? ' · ' + b.sub : '');
      rect.appendChild(ti);
      root.appendChild(rect);

      if (i % stepN === 0) root.appendChild(text('axis-text', x + bw / 2, H - 6, 'middle', b.label));
    });

    return root;
  }

  /** 도넛 게이지 */
  Chart.ring = function (opts) {
    const size = opts.size || 108;
    const stroke = opts.stroke || 10;
    const r = (size - stroke) / 2;
    const c = 2 * Math.PI * r;
    const v = U.clamp(opts.value || 0, 0, 1);

    const root = svg('svg', { width: size, height: size, viewBox: `0 0 ${size} ${size}`, class: 'chart' });
    root.appendChild(svg('circle', {
      cx: size / 2, cy: size / 2, r, fill: 'none', stroke: 'var(--surface-3)', 'stroke-width': stroke
    }));
    const arc = svg('circle', {
      cx: size / 2, cy: size / 2, r, fill: 'none',
      stroke: opts.color || 'var(--clay)', 'stroke-width': stroke, 'stroke-linecap': 'round',
      'stroke-dasharray': `${c * v} ${c}`,
      transform: `rotate(-90 ${size / 2} ${size / 2})`
    });
    arc.style.transition = 'stroke-dasharray .6s cubic-bezier(.22,.61,.36,1)';
    root.appendChild(arc);
    return root;
  };

  /** 링 + 중앙 텍스트 */
  Chart.ringBlock = function (opts) {
    const size = opts.size || 108;
    const wrap = U.el('div', { class: 'ring', style: `width:${size}px;height:${size}px` });
    wrap.appendChild(Chart.ring(opts));
    wrap.appendChild(U.el('div', { class: 'ring-center' }, [
      U.el('div', { class: 'rv', text: opts.centerValue || '' }),
      U.el('div', { class: 'rl', text: opts.centerLabel || '' })
    ]));
    return wrap;
  };

  global.Chart = Chart;
})(window);
