/* ==========================================================================
   app.js — 라우터 / 모달 / 토스트 / 초기화
   ========================================================================== */
(function (global) {
  'use strict';

  const App = {};
  let route = 'dashboard';
  let modalOnClose = null;

  /* ── 테마 ──────────────────────────────────────────────────────── */
  App.applyTheme = function () {
    const t = Store.state.settings.theme === 'light' ? 'light' : 'dark';
    document.documentElement.setAttribute('data-theme', t);
    const meta = document.querySelector('meta[name=theme-color]');
    if (meta) meta.setAttribute('content', t === 'light' ? '#f0eee6' : '#141413');
  };

  /* ── 라우팅 ────────────────────────────────────────────────────── */
  App.go = function (r) {
    if (!Views.META[r]) r = 'dashboard';
    route = r;
    Store.commit(st => { st.settings.lastRoute = r; }, { silent: true });
    if (location.hash.slice(1) !== r) {
      history.replaceState(null, '', '#' + r);
    }
    closeSidebar();
    App.render();
    document.querySelector('.main').scrollIntoView({ block: 'start' });
    window.scrollTo(0, 0);
  };

  App.render = function () {
    const s = Store.state;
    const meta = Views.META[route];
    U.$('#pageTitle').textContent = meta[0];
    U.$('#pageSub').textContent = meta[1];

    U.$$('.nav-item').forEach(b => b.classList.toggle('active', b.dataset.route === route));

    // D-day 칩
    const dd = s.profile.enlistDate ? U.daysBetween(U.todayISO(), s.profile.enlistDate) : null;
    U.$('#ddayValue').textContent = dd === null ? '—' : (dd >= 0 ? 'D-' + dd : 'D+' + -dd);
    U.$('#brandSub').textContent = s.profile.name ? `${s.profile.name} · 특급 전사 프로젝트` : '특급 전사 프로젝트';

    const view = U.$('#view');
    view.innerHTML = '';
    try {
      view.appendChild(Views[route](s));
    } catch (e) {
      console.error(e);
      view.appendChild(U.el('div', { class: 'note bad' }, [
        U.el('span', { class: 'ico', text: '⚠️' }),
        U.el('div', { html: '화면을 그리는 중 오류가 발생했습니다.<br><span class="mono small">' + U.esc(e.message) + '</span>' })
      ]));
    }

    // 뷰 내부의 data-goto 처리
    U.$$('[data-goto]', view).forEach(b => b.addEventListener('click', () => App.go(b.dataset.goto)));
  };

  /* ── 모달 ──────────────────────────────────────────────────────── */
  App.modal = function (o) {
    const host = U.$('#modalHost');
    U.$('#modalTitle').textContent = o.title || '';
    const body = U.$('#modalBody');
    const foot = U.$('#modalFoot');
    body.innerHTML = '';
    foot.innerHTML = '';
    (o.body || []).forEach(n => n && body.appendChild(n));
    (o.foot || []).forEach(n => n && foot.appendChild(n));
    modalOnClose = o.onClose || null;
    host.hidden = false;
    document.body.style.overflow = 'hidden';
    const first = body.querySelector('input:not([type=hidden]), select, textarea');
    if (first && window.matchMedia('(min-width: 761px)').matches) setTimeout(() => first.focus(), 40);
  };

  App.closeModal = function () {
    U.$('#modalHost').hidden = true;
    document.body.style.overflow = '';
    if (modalOnClose) { try { modalOnClose(); } catch (e) { /* noop */ } }
    modalOnClose = null;
  };

  App.confirmDelete = function (collection, id, label) {
    App.modal({
      title: '삭제할까요?',
      body: [U.el('div', { class: 'note bad' }, [
        U.el('span', { class: 'ico', text: '🗑' }),
        U.el('div', { html: `<strong>${U.esc(label || '이 기록')}</strong> 을(를) 삭제합니다. 되돌릴 수 없습니다.` })
      ])],
      foot: [
        U.el('button', { class: 'btn btn-quiet', text: '취소', onclick: App.closeModal }),
        U.el('button', { class: 'btn btn-danger', text: '삭제', onclick: () => {
          Store.remove(collection, id);
          App.closeModal();
          App.toast('삭제했습니다', 'ok');
        } })
      ]
    });
  };

  /* ── 토스트 ────────────────────────────────────────────────────── */
  App.toast = function (msg, kind) {
    const host = U.$('#toastHost');
    const t = U.el('div', { class: 'toast ' + (kind || ''), text: msg });
    host.appendChild(t);
    setTimeout(() => {
      t.style.transition = 'opacity .25s, transform .25s';
      t.style.opacity = '0';
      t.style.transform = 'translateY(6px)';
      setTimeout(() => t.remove(), 260);
    }, 2200);
  };

  /* ── 사이드바(모바일) ──────────────────────────────────────────── */
  function openSidebar() {
    U.$('#sidebar').classList.add('open');
    U.$('#scrim').classList.add('on');
  }
  function closeSidebar() {
    U.$('#sidebar').classList.remove('open');
    U.$('#scrim').classList.remove('on');
  }

  /* ── 온보딩 ────────────────────────────────────────────────────── */
  function maybeOnboard() {
    const s = Store.state;
    const fresh = !s.profile.birthDate && !s.profile.enlistDate && !s.tests.length && !s.workouts.length;
    if (!fresh) return;

    const birth = U.el('input', { type: 'date' });
    const enlist = U.el('input', { type: 'date' });
    const height = U.el('input', { type: 'number', step: '0.1', placeholder: '175' });
    const weight = U.el('input', { type: 'number', step: '0.1', placeholder: '68.0' });

    App.modal({
      title: '시작하기',
      body: [
        U.el('div', { class: 'md', html: U.md([
          '**특급 기준까지 남은 거리를 계산하려면 두 가지가 필요합니다.**',
          '',
          '- 생년월일 → 연령대별 특급 기준 결정',
          '- 입대 예정일 → 남은 주차로 주당 필요 개선량 역산',
          '',
          '나중에 목표 설정 탭에서 언제든 바꿀 수 있습니다.'
        ].join('\n')) }),
        U.el('div', { class: 'form-grid' }, [
          U.el('label', { class: 'field' }, [U.el('span', { text: '생년월일' }), birth]),
          U.el('label', { class: 'field' }, [U.el('span', { text: '입대 예정일' }), enlist]),
          U.el('label', { class: 'field' }, [U.el('span', { text: '키 (cm)' }), height]),
          U.el('label', { class: 'field' }, [U.el('span', { text: '현재 체중 (kg)' }), weight])
        ])
      ],
      foot: [
        U.el('button', { class: 'btn btn-quiet', text: '나중에', onclick: App.closeModal }),
        U.el('button', { class: 'btn', text: '시작', onclick: () => {
          Store.commit(st => {
            if (birth.value) st.profile.birthDate = birth.value;
            if (enlist.value) st.profile.enlistDate = enlist.value;
            if (height.value) st.profile.heightCm = U.num(height.value);
          }, { silent: true });
          if (weight.value) Store.add('body', { date: U.todayISO(), weightKg: U.num(weight.value) });
          else Store.commit(() => {});
          App.closeModal();
          App.toast('설정을 저장했습니다', 'ok');
        } })
      ]
    });
  }

  /* ── 초기화 ────────────────────────────────────────────────────── */
  function init() {
    Store.init();
    App.applyTheme();

    Store.subscribe(() => App.render());

    U.$$('.nav-item').forEach(b => b.addEventListener('click', () => App.go(b.dataset.route)));
    U.$('#menuBtn').addEventListener('click', openSidebar);
    U.$('#scrim').addEventListener('click', closeSidebar);
    U.$('#quickLogBtn').addEventListener('click', () => Views.openQuickLog());
    U.$('#ddayChip').addEventListener('click', () => App.go('goals'));
    U.$('#themeToggle').addEventListener('click', () => {
      Store.commit(st => { st.settings.theme = st.settings.theme === 'light' ? 'dark' : 'light'; }, { silent: true });
      App.applyTheme();
    });

    U.$$('[data-close]').forEach(b => b.addEventListener('click', App.closeModal));
    document.addEventListener('keydown', e => {
      if (e.key === 'Escape' && !U.$('#modalHost').hidden) App.closeModal();
      // 단축키: 숫자 1~8로 탭 이동 (입력 중이 아닐 때)
      const tag = (e.target.tagName || '').toLowerCase();
      if (['input', 'textarea', 'select'].includes(tag)) return;
      if (!U.$('#modalHost').hidden) return;
      const keys = ['dashboard', 'goals', 'log', 'test', 'body', 'analytics', 'coach', 'settings'];
      const n = parseInt(e.key, 10);
      if (n >= 1 && n <= keys.length) App.go(keys[n - 1]);
      if (e.key === 'n' || e.key === 'ㅜ') Views.openQuickLog();
    });

    window.addEventListener('hashchange', () => {
      const r = location.hash.slice(1);
      if (r && Views.META[r] && r !== route) App.go(r);
    });

    const initial = location.hash.slice(1) || Store.state.settings.lastRoute || 'dashboard';
    route = Views.META[initial] ? initial : 'dashboard';
    App.render();
    maybeOnboard();
  }

  global.App = App;

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})(window);
