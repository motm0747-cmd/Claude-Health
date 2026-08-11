/* ==========================================================================
   util.js — DOM / 날짜 / 포맷 헬퍼
   ========================================================================== */
(function (global) {
  'use strict';

  const U = {};

  /* ── DOM ───────────────────────────────────────────────────────── */
  U.$  = (sel, root) => (root || document).querySelector(sel);
  U.$$ = (sel, root) => Array.from((root || document).querySelectorAll(sel));

  U.el = function (tag, attrs, children) {
    const node = document.createElement(tag);
    if (attrs) {
      for (const k in attrs) {
        const v = attrs[k];
        if (v === null || v === undefined || v === false) continue;
        if (k === 'class') node.className = v;
        else if (k === 'html') node.innerHTML = v;
        else if (k === 'text') node.textContent = v;
        else if (k === 'dataset') Object.assign(node.dataset, v);
        else if (k.startsWith('on') && typeof v === 'function') node.addEventListener(k.slice(2), v);
        else node.setAttribute(k, v === true ? '' : v);
      }
    }
    (Array.isArray(children) ? children : children ? [children] : []).forEach(c => {
      if (c === null || c === undefined || c === false) return;
      node.appendChild(typeof c === 'string' || typeof c === 'number' ? document.createTextNode(String(c)) : c);
    });
    return node;
  };

  U.esc = function (s) {
    return String(s === null || s === undefined ? '' : s)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
  };

  U.uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);

  U.debounce = function (fn, ms) {
    let t;
    return function () {
      const a = arguments, c = this;
      clearTimeout(t);
      t = setTimeout(() => fn.apply(c, a), ms);
    };
  };

  /* ── 날짜 ──────────────────────────────────────────────────────── */
  U.todayISO = function () {
    const d = new Date();
    return U.toISO(d);
  };

  U.toISO = function (d) {
    const z = new Date(d.getTime() - d.getTimezoneOffset() * 60000);
    return z.toISOString().slice(0, 10);
  };

  U.parseISO = function (s) {
    if (!s) return null;
    const p = String(s).slice(0, 10).split('-').map(Number);
    if (p.length !== 3 || p.some(isNaN)) return null;
    return new Date(p[0], p[1] - 1, p[2]);
  };

  U.daysBetween = function (a, b) {
    const da = U.parseISO(a), db = U.parseISO(b);
    if (!da || !db) return null;
    return Math.round((db - da) / 86400000);
  };

  U.addDays = function (iso, n) {
    const d = U.parseISO(iso);
    if (!d) return null;
    d.setDate(d.getDate() + n);
    return U.toISO(d);
  };

  /** 해당 날짜가 속한 주의 월요일 (ISO 주 시작) */
  U.weekStart = function (iso) {
    const d = U.parseISO(iso);
    if (!d) return null;
    const dow = (d.getDay() + 6) % 7; // 월=0
    d.setDate(d.getDate() - dow);
    return U.toISO(d);
  };

  U.fmtDateShort = function (iso) {
    const d = U.parseISO(iso);
    if (!d) return '—';
    return (d.getMonth() + 1) + '/' + d.getDate();
  };

  U.fmtDateFull = function (iso) {
    const d = U.parseISO(iso);
    if (!d) return '—';
    const dow = ['일', '월', '화', '수', '목', '금', '토'][d.getDay()];
    return `${d.getFullYear()}. ${d.getMonth() + 1}. ${d.getDate()} (${dow})`;
  };

  /** 생년월일 → 만 나이 */
  U.ageFrom = function (birthISO, refISO) {
    const b = U.parseISO(birthISO);
    if (!b) return null;
    const r = refISO ? U.parseISO(refISO) : new Date();
    let a = r.getFullYear() - b.getFullYear();
    const m = r.getMonth() - b.getMonth();
    if (m < 0 || (m === 0 && r.getDate() < b.getDate())) a--;
    return a;
  };

  /* ── 시간 ──────────────────────────────────────────────────────── */
  /** "12:30" | "12분30초" | "750" → 초 */
  U.timeToSec = function (v) {
    if (v === null || v === undefined || v === '') return null;
    if (typeof v === 'number') return v;
    const s = String(v).trim();
    if (/^\d+(\.\d+)?$/.test(s)) return Math.round(parseFloat(s));
    const m = s.match(/^(\d+)\s*[:분']\s*(\d+(?:\.\d+)?)/);
    if (m) return Math.round(parseInt(m[1], 10) * 60 + parseFloat(m[2]));
    return null;
  };

  /** 초 → "12:30" */
  U.secToTime = function (sec) {
    if (sec === null || sec === undefined || isNaN(sec)) return '—';
    sec = Math.max(0, Math.round(sec));
    const m = Math.floor(sec / 60), s = sec % 60;
    return m + ':' + String(s).padStart(2, '0');
  };

  /** 초 → "1시간 12분" */
  U.secToHuman = function (sec) {
    if (!sec) return '0분';
    const h = Math.floor(sec / 3600), m = Math.round((sec % 3600) / 60);
    return (h ? h + '시간 ' : '') + m + '분';
  };

  /** km, 초 → "4:10 /km" */
  U.pace = function (km, sec) {
    if (!km || !sec) return '—';
    return U.secToTime(sec / km) + ' /km';
  };

  /* ── 숫자 ──────────────────────────────────────────────────────── */
  U.num = function (v, fallback) {
    const n = parseFloat(v);
    return isNaN(n) ? (fallback === undefined ? null : fallback) : n;
  };

  U.round = (v, d) => {
    if (v === null || v === undefined || isNaN(v)) return null;
    const p = Math.pow(10, d || 0);
    return Math.round(v * p) / p;
  };

  U.clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));

  U.fmt = function (v, d) {
    if (v === null || v === undefined || isNaN(v)) return '—';
    return U.round(v, d === undefined ? 1 : d).toLocaleString('ko-KR');
  };

  U.signed = function (v, d, unit) {
    if (v === null || v === undefined || isNaN(v)) return '—';
    const r = U.round(v, d === undefined ? 1 : d);
    return (r > 0 ? '+' : '') + r.toLocaleString('ko-KR') + (unit || '');
  };

  /** 최소제곱 선형회귀 — pts: [{x:number, y:number}] */
  U.linreg = function (pts) {
    const n = pts.length;
    if (n < 2) return null;
    let sx = 0, sy = 0, sxx = 0, sxy = 0;
    pts.forEach(p => { sx += p.x; sy += p.y; sxx += p.x * p.x; sxy += p.x * p.y; });
    const den = n * sxx - sx * sx;
    if (Math.abs(den) < 1e-9) return null;
    const slope = (n * sxy - sx * sy) / den;
    const intercept = (sy - slope * sx) / n;
    return { slope, intercept, at: x => slope * x + intercept };
  };

  U.mean = arr => (arr.length ? arr.reduce((a, b) => a + b, 0) / arr.length : null);
  U.sum  = arr => arr.reduce((a, b) => a + (b || 0), 0);
  U.last = arr => (arr.length ? arr[arr.length - 1] : null);

  /**
   * 가벼운 마크다운 → HTML (AI 리포트·로컬 리포트 렌더용)
   * 입력을 먼저 이스케이프한 뒤 줄 단위로 파싱하므로,
   * 헤딩 바로 다음 줄에 표가 오는 등 빈 줄이 없는 출력도 정상 처리합니다.
   */
  U.md = function (src) {
    if (!src) return '';
    const lines = U.esc(src).replace(/\r/g, '').split('\n');
    const out = [];
    let i = 0;

    const isHr = l => /^\s*(-{3,}|\*{3,}|_{3,})\s*$/.test(l);
    const isTableRow = l => /^\s*\|/.test(l);
    const isTableSep = l => /\|/.test(l) && /^[\s:|-]+$/.test(l) && /-/.test(l);
    const isUl = l => /^\s*[-*•]\s+/.test(l) && !isHr(l);
    // 1~2자리만 목록 마커로 인정 — "2026. 8. 11 기준" 같은 날짜가 목록이 되는 것을 막는다
    const isOl = l => /^\s*\d{1,2}[.)]\s+/.test(l);
    const isQuote = l => /^\s*&gt;\s?/.test(l);
    const isHeading = l => /^\s*#{1,6}\s+/.test(l);
    const cells = l => l.trim().replace(/^\||\|$/g, '').split('|').map(c => c.trim());

    while (i < lines.length) {
      const l = lines[i];

      if (!l.trim()) { i++; continue; }

      if (isHr(l)) { out.push('<hr>'); i++; continue; }

      const h = l.match(/^\s*(#{1,6})\s+(.*)$/);
      if (h) {
        const lv = Math.min(3, h[1].length);
        out.push(`<h${lv}>${inline(h[2])}</h${lv}>`);
        i++; continue;
      }

      if (isTableRow(l) && i + 1 < lines.length && isTableSep(lines[i + 1])) {
        const head = cells(l);
        i += 2;
        const rows = [];
        while (i < lines.length && isTableRow(lines[i])) { rows.push(cells(lines[i])); i++; }
        out.push('<table><thead><tr>' + head.map(c => `<th>${inline(c)}</th>`).join('') +
          '</tr></thead><tbody>' +
          rows.map(r => '<tr>' + r.map(c => `<td>${inline(c)}</td>`).join('') + '</tr>').join('') +
          '</tbody></table>');
        continue;
      }

      if (isUl(l)) {
        const items = [];
        while (i < lines.length && isUl(lines[i])) {
          items.push(`<li>${inline(lines[i].replace(/^\s*[-*•]\s+/, ''))}</li>`);
          i++;
        }
        out.push('<ul>' + items.join('') + '</ul>');
        continue;
      }

      if (isOl(l)) {
        const items = [];
        while (i < lines.length && isOl(lines[i])) {
          items.push(`<li>${inline(lines[i].replace(/^\s*\d{1,2}[.)]\s+/, ''))}</li>`);
          i++;
        }
        out.push('<ol>' + items.join('') + '</ol>');
        continue;
      }

      if (isQuote(l)) {
        const parts = [];
        while (i < lines.length && isQuote(lines[i])) {
          parts.push(lines[i].replace(/^\s*&gt;\s?/, ''));
          i++;
        }
        out.push('<blockquote>' + inline(parts.join(' ')) + '</blockquote>');
        continue;
      }

      const para = [];
      while (i < lines.length && lines[i].trim() &&
             !isHeading(lines[i]) && !isUl(lines[i]) && !isOl(lines[i]) &&
             !isQuote(lines[i]) && !isTableRow(lines[i]) && !isHr(lines[i])) {
        para.push(lines[i]);
        i++;
      }
      if (para.length) out.push('<p>' + para.map(inline).join('<br>') + '</p>');
      else { out.push('<p>' + inline(lines[i]) + '</p>'); i++; }
    }

    return out.join('');

    function inline(t) {
      return t
        .replace(/`([^`]+)`/g, '<code>$1</code>')
        .replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>')
        .replace(/(^|[\s(])\*([^*\n]+)\*/g, '$1<em>$2</em>')
        .replace(/(^|[\s(])_([^_\n]+)_/g, '$1<em>$2</em>');
    }
  };

  /* ── 파일 ──────────────────────────────────────────────────────── */
  U.download = function (filename, text, mime) {
    const blob = new Blob([text], { type: (mime || 'application/json') + ';charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = U.el('a', { href: url, download: filename });
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  U.toCSV = function (rows) {
    return rows.map(r => r.map(c => {
      const s = c === null || c === undefined ? '' : String(c);
      return /[",\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
    }).join(',')).join('\n');
  };

  global.U = U;
})(window);
