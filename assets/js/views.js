/* ==========================================================================
   views.js — 화면 렌더러
   ========================================================================== */
(function (global) {
  'use strict';

  const el = U.el;
  const V = {};

  V.META = {
    dashboard: ['대시보드', '오늘의 상태와 특급 달성 진행률'],
    goals:     ['목표 설정', '프로필 · 특급 기준 · 체성분 · 주간 루틴'],
    log:       ['운동 기록', '근력과 유산소 세션을 남깁니다'],
    test:      ['체력검정', '3종목 측정 · 실전 타이머 · 등급 추이'],
    body:      ['신체 · 컨디션', '체성분과 회복 지표를 추적합니다'],
    analytics: ['분석', '볼륨 · 추세 · 기록 · 배지'],
    coach:     ['AI 코치', '리포트 생성과 질문'],
    settings:  ['설정', 'AI 연동 · 기준표 · 데이터 관리']
  };

  /* ── 공통 빌더 ─────────────────────────────────────────────────── */
  function card(o) {
    const head = (o.title || o.actions) ? el('div', { class: 'card-head' }, [
      o.title ? el('h3', { text: o.title }) : null,
      o.sub ? el('span', { class: 'sub', text: o.sub }) : null,
      el('span', { class: 'spacer' }),
      ...(o.actions || [])
    ]) : null;
    return el('div', { class: 'card' + (o.class ? ' ' + o.class : '') },
      [head].concat(o.body || []).filter(Boolean));
  }

  function stat(label, value, unit, delta, deltaClass) {
    return el('div', { class: 'stat' }, [
      el('div', { class: 'stat-label', text: label }),
      el('div', { class: 'stat-value', html: U.esc(value) + (unit ? `<small>${U.esc(unit)}</small>` : '') }),
      delta ? el('div', { class: 'stat-delta ' + (deltaClass || 'flat'), text: delta }) : null
    ]);
  }

  function pill(text, cls) { return el('span', { class: 'pill ' + (cls || 'neutral'), text }); }

  function note(level, icon, html) {
    return el('div', { class: 'note ' + level }, [
      el('span', { class: 'ico', text: icon }),
      el('div', { html })
    ]);
  }

  function empty(title, body, actionLabel, onAction) {
    return el('div', { class: 'empty' }, [
      el('strong', { text: title }),
      el('div', { text: body }),
      onAction ? el('div', { style: 'margin-top:14px' }, [
        el('button', { class: 'btn btn-sm', onclick: onAction, text: actionLabel })
      ]) : null
    ]);
  }

  function field(label, control, hint) {
    return el('label', { class: 'field' }, [
      el('span', { text: label }),
      control,
      hint ? el('span', { class: 'hint', text: hint }) : null
    ]);
  }

  function input(name, o) {
    return el('input', Object.assign({ name, type: 'text', autocomplete: 'off' }, o || {}));
  }

  function select(name, options, value) {
    const s = el('select', { name });
    options.forEach(([v, label]) => {
      const op = el('option', { value: v, text: label });
      if (String(v) === String(value)) op.selected = true;
      s.appendChild(op);
    });
    return s;
  }

  function seg(options, value, onPick) {
    const wrap = el('div', { class: 'seg' });
    options.forEach(([v, label]) => {
      wrap.appendChild(el('button', {
        type: 'button',
        class: String(v) === String(value) ? 'on' : '',
        text: label,
        onclick: () => onPick(v)
      }));
    });
    return wrap;
  }

  const INS_ICON = { bad: '🔴', warn: '🟡', ok: '🟢', info: '🔵' };
  function insightNote(i) {
    const level = i.level === 'bad' ? 'bad' : i.level === 'warn' ? 'warn' : i.level === 'ok' ? 'ok' : '';
    return note(level, INS_ICON[i.level], `<strong>${U.esc(i.title)}</strong><br>${U.md(i.body).replace(/^<p>|<\/p>$/g, '')}`);
  }

  /* ══════════════════════════════════════════════════════════════
     대시보드
     ══════════════════════════════════════════════════════════════ */
  V.dashboard = function (s) {
    const snap = Analytics.snapshot(s);
    const wrap = el('div', { class: 'stack' });

    /* 히어로 */
    const ring = Chart.ringBlock({
      value: snap.overallProgress || 0, size: 116, stroke: 11,
      centerValue: snap.overallProgress !== null ? Math.round(snap.overallProgress * 100) + '%' : '—',
      centerLabel: '특급 달성률'
    });

    const heroRight = el('div', { class: 'stack-sm', style: 'flex:1;min-width:0' }, [
      el('div', { class: 'row-between' }, [
        el('div', {}, [
          el('div', { class: 'stat-label', text: snap.enlistDate ? `입대 ${U.fmtDateFull(snap.enlistDate)}` : '입대일 미설정' }),
          el('div', { class: 'stat-value', html: snap.dday !== null
            ? (snap.dday >= 0 ? `D-${snap.dday}` : `D+${-snap.dday}`) + `<small>${snap.dday >= 0 ? '약 ' + Math.floor(snap.dday / 7) + '주 남음' : '입대 후'}</small>`
            : '—' })
        ]),
        el('div', { style: 'text-align:right' }, [
          el('div', { class: 'stat-label', text: '종합 등급' }),
          el('div', { style: 'margin-top:5px' }, [
            pill(STD.gradeLabel(snap.overallGrade) || '측정 필요', STD.gradeClass(snap.overallGrade))
          ])
        ])
      ]),
      el('div', { class: 'small muted', text: `${snap.bracket.label} 기준 · ${s.profile.branch || '육군'}${snap.age !== null ? ` · 만 ${snap.age}세` : ''}` })
    ]);

    wrap.appendChild(card({
      body: [el('div', { class: 'ring-wrap' }, [ring, heroRight])]
    }));

    /* 종목별 진행 */
    const rows = Object.keys(STD.EVENTS).map(k => {
      const ev = STD.EVENTS[k], e = snap.events[k];
      const p = e.progress === null ? 0 : e.progress;
      const done = e.grade === 'special';
      return el('div', { class: 'event-row' }, [
        el('div', {}, [
          el('div', { class: 'event-name', text: ev.label }),
          el('div', { class: 'small muted', text: ev.sub })
        ]),
        el('div', {}, [
          el('div', { class: 'bar' + (done ? ' ok' : '') }, [el('i', { style: `width:${Math.round(p * 100)}%` })]),
          el('div', { class: 'event-nums' }, [
            el('span', { html: `현재 <b>${U.esc(STD.fmtValue(k, e.current))}</b>` }),
            el('span', { text: '→' }),
            el('span', { html: `목표 <b>${U.esc(STD.fmtValue(k, e.target))}</b>` }),
            e.samples >= 2 && e.projected !== null
              ? el('span', { class: e.willReach ? 'up' : 'down', text: `예측 ${STD.fmtValue(k, e.projected)}` })
              : null
          ])
        ]),
        pill(STD.gradeLabel(e.grade) || '미측정', STD.gradeClass(e.grade))
      ]);
    });

    wrap.appendChild(card({
      title: '체력검정 3종목',
      sub: snap.overallProgress !== null ? `특급 대비 ${Math.round(snap.overallProgress * 100)}%` : '측정 기록 없음',
      actions: [el('button', { class: 'btn btn-sm btn-quiet', text: '측정 기록', onclick: () => App.go('test') })],
      body: rows.length ? rows : [empty('아직 측정 기록이 없습니다', '기준선을 잡아야 계획이 생깁니다.', '지금 측정하기', () => App.go('test'))]
    }));

    /* 이번 주 요약 */
    const wk = Analytics.thisWeek(s);
    const rd = snap.readiness;
    wrap.appendChild(el('div', { class: 'grid g4' }, [
      card({ body: [stat('이번 주 근력', String(wk.strengthSessions), `/${s.goals.weeklyStrength}회`,
        `${wk.strengthSets}세트 · ${U.fmt(wk.volume / 1000, 1)}톤`, 'flat')] }),
      card({ body: [stat('이번 주 유산소', U.fmt(wk.cardioKm, 1), `/${s.goals.weeklyCardioKm}km`,
        `${wk.cardioSessions}회 · ${U.secToHuman(wk.cardioSec)}`, 'flat')] }),
      card({ body: [stat('회복 준비도', rd ? String(rd.score) : '—', rd ? '/100' : '',
        rd ? `수면 ${U.fmt(rd.sleep, 1)}h · 피로 ${U.fmt(rd.fatigue, 1)}/5` : '체크인 기록 없음',
        rd ? (rd.score >= 75 ? 'up' : rd.score < 55 ? 'down' : 'flat') : 'flat')] }),
      card({ body: [stat('연속 훈련', String(snap.streak.current), '일',
        `최장 ${snap.streak.best}일 · 총 ${snap.streak.totalDays}일`, 'flat')] })
    ]));

    /* 체성분 */
    const bodySeries = Analytics.bodySeries(s, 120);
    const bodyCard = card({
      title: '체성분 추이',
      sub: snap.weightRatePerWeek !== null ? `주 ${U.signed(snap.weightRatePerWeek, 2, 'kg')}` : '',
      actions: [el('button', { class: 'btn btn-sm btn-quiet', text: '＋ 측정', onclick: () => V.openBodyModal() })],
      body: bodySeries.length >= 2 ? [
        Chart.line({
          height: 170,
          series: [
            { name: '체중', color: '#cc785c', points: bodySeries.map(b => ({ y: U.num(b.weightKg), label: U.fmtDateShort(b.date) })) },
            { name: '제지방', color: '#6a9e78', points: bodySeries.map(b => ({ y: Analytics.lbm(b), label: U.fmtDateShort(b.date) })) }
          ].filter(x => x.points.some(p => p.y !== null)),
          xLabels: bodySeries.map(b => U.fmtDateShort(b.date)),
          target: snap.goalWeightKg ? { value: snap.goalWeightKg, label: '목표 체중' } : null,
          yFmt: v => U.fmt(v, 0),
          area: false
        }),
        el('div', { class: 'legend' }, [
          el('span', { html: '<i style="background:#cc785c"></i>체중(kg)' }),
          el('span', { html: '<i style="background:#6a9e78"></i>제지방(kg)' })
        ])
      ] : [empty('체성분 기록이 2회 이상 필요합니다', '주 1회, 기상 직후 공복 상태로 재면 노이즈가 가장 적습니다.', '＋ 측정 기록', () => V.openBodyModal())]
    });

    /* 핵심 진단 */
    const ins = Coach.insights(s).slice(0, 4);
    const insCard = card({
      title: '코치 진단',
      actions: [el('button', { class: 'btn btn-sm btn-quiet', text: '전체 보기', onclick: () => App.go('coach') })],
      body: ins.length ? ins.map(insightNote) : [empty('데이터를 모으는 중', '기록이 쌓이면 진단이 나옵니다.')]
    });

    wrap.appendChild(el('div', { class: 'grid g2' }, [bodyCard, insCard]));

    /* 최근 기록 */
    const recent = s.workouts.map(w => ({ t: 'w', d: w.date, o: w }))
      .concat(s.cardio.map(c => ({ t: 'c', d: c.date, o: c })))
      .sort((a, b) => (a.d < b.d ? 1 : -1)).slice(0, 6);

    const recentCard = card({
      title: '최근 기록',
      actions: [el('button', { class: 'btn btn-sm btn-quiet', text: '전체 보기', onclick: () => App.go('log') })],
      body: [
        recent.length
          ? el('div', { style: 'margin:0 -18px -16px' }, recent.map(r => r.t === 'w' ? workoutEntry(r.o, s, true) : cardioEntry(r.o, true)))
          : empty('아직 기록이 없습니다', '첫 세션을 남겨보세요.', '＋ 기록하기', () => V.openQuickLog())
      ]
    });
    wrap.appendChild(recentCard);

    return wrap;
  };

  /* ══════════════════════════════════════════════════════════════
     목표 설정
     ══════════════════════════════════════════════════════════════ */
  V.goals = function (s) {
    const wrap = el('div', { class: 'stack' });
    const p = s.profile, g = s.goals;

    const setP = (k, v) => Store.commit(st => { st.profile[k] = v; }, { silent: true });
    const setG = (k, v) => Store.commit(st => { st.goals[k] = v; }, { silent: true });

    /* 프로필 */
    wrap.appendChild(card({
      title: '프로필',
      sub: '연령대에 따라 특급 기준이 달라집니다',
      body: [el('div', { class: 'form-grid' }, [
        field('이름 (선택)', input('name', { value: p.name, placeholder: '홍길동', oninput: e => setP('name', e.target.value) })),
        field('성별', select('gender', [['male', '남성'], ['female', '여성']], p.gender)),
        field('생년월일', input('birthDate', { type: 'date', value: p.birthDate, onchange: e => { setP('birthDate', e.target.value); App.render(); } })),
        field('키 (cm)', input('heightCm', { type: 'number', step: '0.1', value: p.heightCm ?? '', placeholder: '175', oninput: e => setP('heightCm', U.num(e.target.value)) })),
        field('입대 예정일', input('enlistDate', { type: 'date', value: p.enlistDate, onchange: e => { setP('enlistDate', e.target.value); App.render(); } }), '남은 주차 역산의 기준'),
        field('군별', select('branch', [['육군', '육군'], ['해군', '해군'], ['공군', '공군'], ['해병대', '해병대'], ['기타', '기타']], p.branch))
      ])]
    }));
    wrap.lastChild.querySelector('[name=gender]').addEventListener('change', e => { setP('gender', e.target.value); App.render(); });
    wrap.lastChild.querySelector('[name=branch]').addEventListener('change', e => setP('branch', e.target.value));

    /* 목표 등급 */
    const bracket = Store.bracket();
    const targets = Store.targets();

    const gradeRow = el('div', { class: 'stack-sm' }, [
      seg([['special', '특급'], ['g1', '1급'], ['g2', '2급'], ['g3', '3급']], g.targetGrade,
        v => Store.commit(st => { st.goals.targetGrade = v; })),
      el('div', { class: 'small muted', text: `${bracket.label} 기준 적용 중` })
    ]);

    const targetTable = el('div', { class: 'table-wrap' }, [
      (() => {
        const t = el('table');
        t.innerHTML = `<thead><tr><th>종목</th><th class="num">3급</th><th class="num">2급</th><th class="num">1급</th><th class="num">특급</th><th class="num">내 목표</th></tr></thead>`;
        const tb = el('tbody');
        Object.keys(STD.EVENTS).forEach(k => {
          const tr = el('tr');
          tr.innerHTML = `<td>${STD.EVENTS[k].label}</td>` +
            ['g3', 'g2', 'g1', 'special'].map(gg => `<td class="num">${U.esc(STD.fmtValue(k, bracket[k][gg]))}</td>`).join('') +
            `<td class="num" style="color:var(--clay);font-weight:600">${U.esc(STD.fmtValue(k, targets[k]))}</td>`;
          tb.appendChild(tr);
        });
        t.appendChild(tb);
        return t;
      })()
    ]);

    const customToggle = el('label', { class: 'switch' }, [
      (() => {
        const i = el('input', { type: 'checkbox' });
        i.checked = !!g.useCustomTargets;
        i.addEventListener('change', e => Store.commit(st => { st.goals.useCustomTargets = e.target.checked; }));
        return i;
      })(),
      el('span', { text: '등급 기준 대신 직접 목표치 입력' })
    ]);

    const customFields = el('div', { class: 'form-grid', style: g.useCustomTargets ? '' : 'display:none' }, [
      field('팔굽혀펴기 (회)', input('cPush', { type: 'number', value: g.pushup ?? '', placeholder: String(bracket.pushup.special), oninput: e => setG('pushup', U.num(e.target.value)) })),
      field('윗몸일으키기 (회)', input('cSit', { type: 'number', value: g.situp ?? '', placeholder: String(bracket.situp.special), oninput: e => setG('situp', U.num(e.target.value)) })),
      field('3km 달리기', input('cRun', { value: g.run3k ? U.secToTime(g.run3k) : '', placeholder: U.secToTime(bracket.run3k.special), onchange: e => { setG('run3k', U.timeToSec(e.target.value)); App.render(); } }), '분:초 형식 (예 12:30)')
    ]);

    wrap.appendChild(card({
      title: '체력검정 목표',
      body: [gradeRow, targetTable, customToggle, customFields,
        note('', '🏃', `3km ${U.esc(U.secToTime(targets.run3k))} = 평균 <strong>${U.esc(U.secToTime(targets.run3k / 3))}/km</strong> 페이스. 400m 랩 기준 <strong>${U.esc(U.secToTime(targets.run3k / 7.5))}</strong>.`)
      ]
    }));

    /* 체성분 목표 */
    const body = Analytics.latestBody(s);
    const nut = Analytics.nutritionTargets(s);
    wrap.appendChild(card({
      title: '체성분 · 린매스업 목표',
      sub: body ? `현재 ${U.fmt(body.weightKg, 1)}kg` : '측정 기록 없음',
      body: [
        el('div', { class: 'form-grid' }, [
          field('목표 체중 (kg)', input('gw', { type: 'number', step: '0.1', value: g.weightKg ?? '', oninput: e => setG('weightKg', U.num(e.target.value)) })),
          field('목표 체지방률 (%)', input('gbf', { type: 'number', step: '0.1', value: g.bodyFatPct ?? '', oninput: e => setG('bodyFatPct', U.num(e.target.value)) })),
          field('목표 제지방량 (kg)', input('glbm', { type: 'number', step: '0.1', value: g.leanMassKg ?? '', oninput: e => setG('leanMassKg', U.num(e.target.value)) }))
        ]),
        nut.proteinG ? note('clay', '🥩',
          `자동 계산된 권장치 — 단백질 <strong>${nut.proteinG}g</strong> · 칼로리 <strong>${U.esc(U.fmt(nut.kcal, 0))}kcal</strong> (유지 ${U.esc(U.fmt(nut.tdee, 0))}kcal +10%). ${U.esc(nut.basis)}`)
          : note('', 'ℹ️', '체중과 키를 입력하면 단백질·칼로리 목표가 자동 계산됩니다.'),
        el('div', { class: 'form-grid' }, [
          field('단백질 목표 (g/일)', input('gp', { type: 'number', value: g.proteinG ?? '', placeholder: nut.proteinG ? String(nut.proteinG) : '', oninput: e => setG('proteinG', U.num(e.target.value)) }), '비우면 자동 계산값 사용'),
          field('칼로리 목표 (kcal/일)', input('gk', { type: 'number', value: g.kcal ?? '', placeholder: nut.kcal ? String(nut.kcal) : '', oninput: e => setG('kcal', U.num(e.target.value)) }))
        ])
      ]
    }));

    /* 주간 루틴 */
    wrap.appendChild(card({
      title: '주간 루틴 목표',
      body: [el('div', { class: 'form-grid' }, [
        field('근력 세션 (회/주)', input('ws', { type: 'number', min: '0', max: '14', value: g.weeklyStrength ?? '', oninput: e => setG('weeklyStrength', U.num(e.target.value, 0)) })),
        field('유산소 세션 (회/주)', input('wc', { type: 'number', min: '0', max: '14', value: g.weeklyCardio ?? '', oninput: e => setG('weeklyCardio', U.num(e.target.value, 0)) })),
        field('주간 달리기 (km)', input('wkm', { type: 'number', min: '0', value: g.weeklyCardioKm ?? '', oninput: e => setG('weeklyCardioKm', U.num(e.target.value, 0)) }))
      ])]
    }));

    wrap.appendChild(el('div', { class: 'inline' }, [
      el('button', { class: 'btn', text: '저장하고 대시보드로', onclick: () => { Store.commit(() => {}); App.toast('목표를 저장했습니다', 'ok'); App.go('dashboard'); } }),
      el('span', { class: 'small muted', text: '입력은 자동 저장됩니다.' })
    ]));

    return wrap;
  };

  /* ══════════════════════════════════════════════════════════════
     운동 기록
     ══════════════════════════════════════════════════════════════ */
  let logTab = 'strength';

  V.log = function (s) {
    const wrap = el('div', { class: 'stack' });

    wrap.appendChild(el('div', { class: 'row-between' }, [
      seg([['strength', '근력'], ['cardio', '유산소']], logTab, v => { logTab = v; App.render(); }),
      el('div', { class: 'inline' }, [
        el('button', { class: 'btn', text: logTab === 'strength' ? '＋ 근력 기록' : '＋ 유산소 기록',
          onclick: () => logTab === 'strength' ? V.openWorkoutModal() : V.openCardioModal() })
      ])
    ]));

    if (logTab === 'strength') {
      const wk = Analytics.thisWeek(s);
      wrap.appendChild(el('div', { class: 'grid g4' }, [
        card({ body: [stat('이번 주 세션', String(wk.strengthSessions), `/${s.goals.weeklyStrength}`)] }),
        card({ body: [stat('총 세트', String(wk.strengthSets), '세트')] }),
        card({ body: [stat('총 볼륨', U.fmt(wk.volume / 1000, 1), '톤')] }),
        card({ body: [stat('총 반복', U.fmt(wk.reps, 0), '회')] })
      ]));

      const groups = groupByDate(s.workouts);
      wrap.appendChild(card({
        class: 'pad0',
        body: groups.length
          ? groups.map(([date, list]) => el('div', {}, [
              el('div', { style: 'padding:11px 16px 5px;font-size:11.5px;color:var(--text-3);background:var(--surface-2);border-bottom:1px solid var(--line)' },
                `${U.fmtDateFull(date)} · ${list.length}종목 · ${U.sum(list.map(w => (w.sets || []).length))}세트`),
              ...list.map(w => workoutEntry(w, s))
            ]))
          : [empty('근력 기록이 없습니다', '운동명·무게·횟수만 남기면 볼륨과 1RM이 자동 계산됩니다.', '＋ 첫 기록 남기기', () => V.openWorkoutModal())]
      }));
    } else {
      const wk = Analytics.thisWeek(s);
      const totalKm = U.sum(s.cardio.map(c => U.num(c.km, 0) || 0));
      wrap.appendChild(el('div', { class: 'grid g4' }, [
        card({ body: [stat('이번 주 세션', String(wk.cardioSessions), `/${s.goals.weeklyCardio}`)] }),
        card({ body: [stat('이번 주 거리', U.fmt(wk.cardioKm, 1), `/${s.goals.weeklyCardioKm}km`)] }),
        card({ body: [stat('이번 주 시간', U.fmt(wk.cardioSec / 60, 0), '분')] }),
        card({ body: [stat('누적 거리', U.fmt(totalKm, 1), 'km')] })
      ]));

      const groups = groupByDate(s.cardio);
      wrap.appendChild(card({
        class: 'pad0',
        body: groups.length
          ? groups.map(([date, list]) => el('div', {}, [
              el('div', { style: 'padding:11px 16px 5px;font-size:11.5px;color:var(--text-3);background:var(--surface-2);border-bottom:1px solid var(--line)' },
                U.fmtDateFull(date)),
              ...list.map(c => cardioEntry(c))
            ]))
          : [empty('유산소 기록이 없습니다', '3km 기록은 주 3회 이상 달릴 때 가장 빨리 붙습니다.', '＋ 첫 기록 남기기', () => V.openCardioModal())]
      }));
    }

    return wrap;
  };

  function groupByDate(list) {
    const m = new Map();
    list.slice().sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : 0))
      .forEach(x => {
        if (!m.has(x.date)) m.set(x.date, []);
        m.get(x.date).push(x);
      });
    return Array.from(m.entries());
  }

  function workoutEntry(w, s, showDate) {
    const bw = (Analytics.latestBody(s) || {}).weightKg;
    const vol = Analytics.workoutVolume(w, bw);
    const e1 = Analytics.bestE1rm(w);
    return el('div', { class: 'entry' }, [
      showDate ? el('div', { class: 'entry-date', text: U.fmtDateShort(w.date) }) : null,
      el('div', { class: 'entry-main' }, [
        el('div', { class: 'entry-title' }, [
          el('span', { text: w.name }),
          w.group ? pill(w.group, 'neutral') : null
        ]),
        el('div', { class: 'set-chips' }, (w.sets || []).map(st =>
          el('span', { class: 'set-chip', text: (st.w ? U.fmt(st.w, 1) + 'kg × ' : '') + (st.r || 0) + '회' + (st.rpe ? ` · RPE${st.rpe}` : '') })
        )),
        el('div', { class: 'entry-meta', text:
          `${(w.sets || []).length}세트 · ${U.fmt(Analytics.workoutReps(w), 0)}회` +
          (vol ? ` · 볼륨 ${U.fmt(vol, 0)}kg` : '') +
          (e1 ? ` · 추정 1RM ${U.fmt(e1, 1)}kg` : '') +
          (w.note ? ` · ${w.note}` : '') })
      ]),
      el('div', { class: 'entry-actions' }, [
        el('button', { class: 'icon-btn', text: '✎', title: '수정', onclick: () => V.openWorkoutModal(w) }),
        el('button', { class: 'icon-btn', text: '🗑', title: '삭제', onclick: () => App.confirmDelete('workouts', w.id, w.name) })
      ])
    ]);
  }

  function cardioEntry(c, showDate) {
    const mode = (Store.CARDIO_MODES.find(m => m.key === c.mode) || { label: c.mode });
    return el('div', { class: 'entry' }, [
      showDate ? el('div', { class: 'entry-date', text: U.fmtDateShort(c.date) }) : null,
      el('div', { class: 'entry-main' }, [
        el('div', { class: 'entry-title' }, [
          el('span', { text: mode.label }),
          c.km ? pill(U.fmt(c.km, 2) + 'km', 'neutral') : null
        ]),
        el('div', { class: 'entry-meta', text:
          [c.sec ? U.secToHuman(c.sec) : null,
           (c.km && c.sec) ? U.pace(c.km, c.sec) : null,
           c.hr ? `평균 ${c.hr}bpm` : null,
           c.note || null].filter(Boolean).join(' · ') || '—' })
      ]),
      el('div', { class: 'entry-actions' }, [
        el('button', { class: 'icon-btn', text: '✎', onclick: () => V.openCardioModal(c) }),
        el('button', { class: 'icon-btn', text: '🗑', onclick: () => App.confirmDelete('cardio', c.id, mode.label) })
      ])
    ]);
  }

  /* ── 근력 기록 모달 ────────────────────────────────────────────── */
  V.openWorkoutModal = function (existing) {
    const w = existing || { date: U.todayISO(), name: '', group: '', sets: [{ w: '', r: '', rpe: '' }], note: '' };
    const setsWrap = el('div', { class: 'stack-sm' });

    function addRow(st) {
      const row = el('div', { class: 'inline', style: 'gap:6px;flex-wrap:nowrap' }, [
        el('span', { class: 'small muted', style: 'width:26px;flex:none', text: '' }),
        input('w', { type: 'number', step: '0.5', placeholder: 'kg', value: st.w ?? '', style: 'flex:1;min-width:0' }),
        input('r', { type: 'number', placeholder: '횟수', value: st.r ?? '', style: 'flex:1;min-width:0' }),
        select('rpe', [['', 'RPE'], ['6', '6'], ['7', '7'], ['7.5', '7.5'], ['8', '8'], ['8.5', '8.5'], ['9', '9'], ['9.5', '9.5'], ['10', '10']], st.rpe ?? ''),
        el('button', { class: 'icon-btn', type: 'button', text: '✕', onclick: () => { row.remove(); renumber(); } })
      ]);
      row.querySelector('select').style.flex = '0 0 78px';
      setsWrap.appendChild(row);
      renumber();
    }
    function renumber() {
      U.$$('.inline', setsWrap).forEach((r, i) => { r.firstChild.textContent = (i + 1) + '.'; });
    }
    (w.sets && w.sets.length ? w.sets : [{ w: '', r: '', rpe: '' }]).forEach(addRow);

    const nameInput = input('name', { value: w.name, placeholder: '운동명 입력 또는 선택', list: 'exlist' });
    const dl = el('datalist', { id: 'exlist' });
    Store.EXERCISES.forEach(e => dl.appendChild(el('option', { value: e.name, label: e.group })));
    const groupSel = select('group', [['', '자동']].concat(['가슴', '등', '어깨', '하체', '팔', '코어', '기타'].map(g => [g, g])), w.group);
    nameInput.addEventListener('change', () => {
      const found = Store.EXERCISES.find(e => e.name === nameInput.value.trim());
      if (found && !groupSel.value) groupSel.value = found.group;
    });

    const noteInput = input('note', { value: w.note, placeholder: '컨디션, 통증, 폼 메모 등' });
    const dateInput = input('date', { type: 'date', value: w.date });

    App.modal({
      title: existing ? '근력 기록 수정' : '근력 기록',
      body: [
        dl,
        el('div', { class: 'form-grid' }, [field('날짜', dateInput), field('부위', groupSel)]),
        field('운동', nameInput),
        el('div', {}, [
          el('div', { class: 'row-between', style: 'margin-bottom:7px' }, [
            el('span', { class: 'small muted', text: '세트 (무게 · 횟수 · RPE)' }),
            el('div', { class: 'inline' }, [
              el('button', { class: 'link-btn', type: 'button', text: '＋ 세트', onclick: () => addRow({ w: '', r: '', rpe: '' }) }),
              el('button', { class: 'link-btn', type: 'button', text: '직전 복사', onclick: () => {
                const rows = U.$$('.inline', setsWrap);
                const last = rows[rows.length - 1];
                if (!last) return addRow({ w: '', r: '', rpe: '' });
                addRow({ w: last.children[1].value, r: last.children[2].value, rpe: last.children[3].value });
              } })
            ])
          ]),
          setsWrap
        ]),
        field('메모', noteInput),
        note('', '💡', '자중 운동은 무게를 비워두세요. 볼륨 계산 시 체중의 65%로 환산합니다.')
      ],
      foot: [
        existing ? el('button', { class: 'btn btn-quiet left', text: '삭제', onclick: () => { App.closeModal(); App.confirmDelete('workouts', existing.id, existing.name); } }) : null,
        el('button', { class: 'btn btn-quiet', text: '취소', onclick: App.closeModal }),
        el('button', { class: 'btn', text: '저장', onclick: () => {
          const name = nameInput.value.trim();
          if (!name) return App.toast('운동명을 입력하세요', 'bad');
          const sets = U.$$('.inline', setsWrap).map(r => ({
            w: U.num(r.children[1].value),
            r: U.num(r.children[2].value),
            rpe: U.num(r.children[3].value)
          })).filter(x => x.r);
          if (!sets.length) return App.toast('최소 1세트의 횟수를 입력하세요', 'bad');
          const found = Store.EXERCISES.find(e => e.name === name);
          const payload = {
            date: dateInput.value || U.todayISO(),
            name, group: groupSel.value || (found ? found.group : '기타'),
            sets, note: noteInput.value.trim()
          };
          if (existing) Store.update('workouts', existing.id, payload);
          else Store.add('workouts', payload);
          App.closeModal();
          App.toast('기록했습니다', 'ok');
        } })
      ].filter(Boolean)
    });
  };

  /* ── 유산소 기록 모달 ──────────────────────────────────────────── */
  V.openCardioModal = function (existing) {
    const c = existing || { date: U.todayISO(), mode: 'run', km: '', sec: '', hr: '', note: '' };
    const dateInput = input('date', { type: 'date', value: c.date });
    const modeSel = select('mode', Store.CARDIO_MODES.map(m => [m.key, m.label]), c.mode);
    const kmInput = input('km', { type: 'number', step: '0.01', value: c.km ?? '', placeholder: '5.0' });
    const timeInput = input('time', { value: c.sec ? U.secToTime(c.sec) : '', placeholder: '25:30' });
    const hrInput = input('hr', { type: 'number', value: c.hr ?? '', placeholder: '160' });
    const noteInput = input('note', { value: c.note, placeholder: '인터벌 8×400m 등' });
    const paceOut = el('div', { class: 'note clay', style: 'display:none' });

    function updatePace() {
      const km = U.num(kmInput.value), sec = U.timeToSec(timeInput.value);
      if (km && sec) {
        const t = Store.targets();
        const goal = t.run3k / 3, cur = sec / km;
        paceOut.style.display = '';
        paceOut.innerHTML = `<span class="ico">🏃</span><div>평균 페이스 <strong>${U.esc(U.pace(km, sec))}</strong> · 특급 목표 페이스 ${U.esc(U.secToTime(goal))}/km 대비 <strong>${U.esc(U.signed(cur - goal, 0, '초'))}</strong>` +
          `<br>이 페이스로 3km 환산 시 <strong>${U.esc(U.secToTime(cur * 3))}</strong></div>`;
      } else paceOut.style.display = 'none';
    }
    kmInput.addEventListener('input', updatePace);
    timeInput.addEventListener('input', updatePace);
    updatePace();

    App.modal({
      title: existing ? '유산소 기록 수정' : '유산소 기록',
      body: [
        el('div', { class: 'form-grid' }, [field('날짜', dateInput), field('종류', modeSel)]),
        el('div', { class: 'form-grid' }, [
          field('거리 (km)', kmInput),
          field('시간', timeInput, '분:초 또는 분'),
          field('평균 심박 (bpm)', hrInput)
        ]),
        paceOut,
        field('메모', noteInput)
      ],
      foot: [
        existing ? el('button', { class: 'btn btn-quiet left', text: '삭제', onclick: () => { App.closeModal(); App.confirmDelete('cardio', existing.id, '유산소 기록'); } }) : null,
        el('button', { class: 'btn btn-quiet', text: '취소', onclick: App.closeModal }),
        el('button', { class: 'btn', text: '저장', onclick: () => {
          const sec = U.timeToSec(timeInput.value);
          const km = U.num(kmInput.value);
          if (!sec && !km) return App.toast('거리 또는 시간을 입력하세요', 'bad');
          const payload = {
            date: dateInput.value || U.todayISO(), mode: modeSel.value,
            km, sec, hr: U.num(hrInput.value), note: noteInput.value.trim()
          };
          if (existing) Store.update('cardio', existing.id, payload);
          else Store.add('cardio', payload);
          App.closeModal();
          App.toast('기록했습니다', 'ok');
        } })
      ].filter(Boolean)
    });
  };

  /* ══════════════════════════════════════════════════════════════
     체력검정
     ══════════════════════════════════════════════════════════════ */
  V.test = function (s) {
    const wrap = el('div', { class: 'stack' });
    const snap = Analytics.snapshot(s);
    const bracket = Store.bracket();

    wrap.appendChild(el('div', { class: 'row-between' }, [
      el('div', { class: 'small muted', text: `${bracket.label} · 목표 ${STD.gradeLabel(s.goals.targetGrade)}` }),
      el('div', { class: 'inline' }, [
        el('button', { class: 'btn btn-quiet', text: '⏱ 2분 측정 도구', onclick: () => V.openTimerModal() }),
        el('button', { class: 'btn', text: '＋ 측정 기록', onclick: () => V.openTestModal() })
      ])
    ]));

    /* 종목 카드 3개 */
    wrap.appendChild(el('div', { class: 'grid g3' }, Object.keys(STD.EVENTS).map(k => {
      const ev = STD.EVENTS[k], e = snap.events[k];
      const series = Analytics.testSeries(s, k);
      return card({
        title: ev.label,
        actions: [pill(STD.gradeLabel(e.grade) || '미측정', STD.gradeClass(e.grade))],
        body: [
          stat('현재 기록', STD.fmtValue(k, e.current), '', `개인 최고 ${STD.fmtValue(k, e.best)}`, 'flat'),
          el('div', { class: 'bar' + (e.grade === 'special' ? ' ok' : ''), style: 'margin:10px 0 6px' },
            [el('i', { style: `width:${Math.round((e.progress || 0) * 100)}%` })]),
          el('div', { class: 'small muted', text: `특급 ${STD.fmtValue(k, e.target)}` +
            (e.needPerWeek ? ` · 주당 ${k === 'run3k' ? Math.round(e.needPerWeek) + '초 단축' : '+' + U.fmt(e.needPerWeek, 1) + ev.unit} 필요` : '') }),
          series.length >= 2 ? Chart.line({
            height: 120,
            series: [{ points: series.map(x => ({ y: x.value, label: U.fmtDateShort(x.date) })) }],
            xLabels: series.map(x => U.fmtDateShort(x.date)),
            target: { value: e.target, label: '특급' },
            yFmt: v => k === 'run3k' ? U.secToTime(v) : U.fmt(v, 0)
          }) : el('div', { class: 'small muted', style: 'padding:14px 0 4px', text: '2회 이상 측정하면 추세선이 나타납니다.' })
        ]
      });
    })));

    /* 기록 표 */
    const rows = s.tests.slice().sort((a, b) => (a.date < b.date ? 1 : -1));
    wrap.appendChild(card({
      title: '측정 기록',
      class: 'pad0',
      body: [rows.length ? el('div', { class: 'table-wrap' }, [(() => {
        const t = el('table');
        t.innerHTML = `<thead><tr><th>날짜</th><th class="num">팔굽혀펴기</th><th class="num">윗몸일으키기</th><th class="num">3km</th><th>종합</th><th>메모</th><th></th></tr></thead>`;
        const tb = el('tbody');
        rows.forEach(r => {
          const tr = el('tr');
          const g = STD.overallGrade(r, Store.bracket(r.date));
          ['pushup', 'situp', 'run3k'].forEach(() => {});
          tr.appendChild(el('td', { text: U.fmtDateShort(r.date) }));
          ['pushup', 'situp', 'run3k'].forEach(k => {
            const gr = STD.gradeOf(k, U.num(r[k]), Store.bracket(r.date));
            tr.appendChild(el('td', { class: 'num' }, [
              el('span', { text: STD.fmtValue(k, U.num(r[k])) + ' ' }),
              gr ? pill(STD.gradeLabel(gr), STD.gradeClass(gr)) : null
            ]));
          });
          tr.appendChild(el('td', {}, [pill(STD.gradeLabel(g) || '—', STD.gradeClass(g))]));
          tr.appendChild(el('td', { text: r.note || '' }));
          const act = el('td', {}, [
            el('button', { class: 'icon-btn', text: '✎', onclick: () => V.openTestModal(r) }),
            el('button', { class: 'icon-btn', text: '🗑', onclick: () => App.confirmDelete('tests', r.id, U.fmtDateShort(r.date) + ' 측정') })
          ]);
          tr.appendChild(act);
          tb.appendChild(tr);
        });
        t.appendChild(tb);
        return t;
      })()]) : empty('측정 기록이 없습니다', '기준선을 잡아야 모든 예측이 시작됩니다.', '＋ 첫 측정 기록', () => V.openTestModal())]
    }));

    wrap.appendChild(note('', '⚠️',
      '기준표는 공개된 육군 체력검정(남군) 기준을 참고한 <strong>기본값</strong>입니다. 연도·부대별로 달라질 수 있으니 <strong>설정 → 기준표 편집</strong>에서 실제 적용 기준으로 맞춰 사용하세요.'));

    return wrap;
  };

  V.openTestModal = function (existing) {
    const r = existing || { date: U.todayISO(), pushup: '', situp: '', run3k: '', note: '' };
    const dateInput = input('date', { type: 'date', value: r.date });
    const pu = input('pushup', { type: 'number', value: r.pushup ?? '', placeholder: '2분 최대 반복' });
    const su = input('situp', { type: 'number', value: r.situp ?? '', placeholder: '2분 최대 반복' });
    const run = input('run3k', { value: r.run3k ? U.secToTime(r.run3k) : '', placeholder: '12:30' });
    const noteInput = input('note', { value: r.note, placeholder: '날씨, 트랙, 컨디션 등' });
    const preview = el('div', { class: 'stack-sm' });

    function updatePreview() {
      const b = Store.bracket(dateInput.value);
      preview.innerHTML = '';
      const rec = { pushup: U.num(pu.value), situp: U.num(su.value), run3k: U.timeToSec(run.value) };
      const rowList = Object.keys(STD.EVENTS).map(k => {
        const g = STD.gradeOf(k, rec[k], b);
        if (g === null) return null;
        return el('div', { class: 'row-between' }, [
          el('span', { class: 'small', text: STD.EVENTS[k].label }),
          el('div', { class: 'inline' }, [
            el('span', { class: 'small muted', text: `특급 ${STD.fmtValue(k, b[k].special)}` }),
            pill(STD.gradeLabel(g), STD.gradeClass(g))
          ])
        ]);
      }).filter(Boolean);
      if (rowList.length) {
        preview.appendChild(el('div', { class: 'note' }, [
          el('span', { class: 'ico', text: '📋' }),
          el('div', { class: 'stack-sm', style: 'flex:1' }, rowList)
        ]));
      }
    }
    [pu, su, run, dateInput].forEach(i => i.addEventListener('input', updatePreview));
    updatePreview();

    App.modal({
      title: existing ? '측정 기록 수정' : '체력검정 측정',
      body: [
        field('측정일', dateInput),
        el('div', { class: 'form-grid' }, [
          field('팔굽혀펴기 (회)', pu, '2분'),
          field('윗몸일으키기 (회)', su, '2분'),
          field('3km 달리기', run, '분:초')
        ]),
        preview,
        field('메모', noteInput)
      ],
      foot: [
        existing ? el('button', { class: 'btn btn-quiet left', text: '삭제', onclick: () => { App.closeModal(); App.confirmDelete('tests', existing.id, '측정 기록'); } }) : null,
        el('button', { class: 'btn btn-quiet', text: '취소', onclick: App.closeModal }),
        el('button', { class: 'btn', text: '저장', onclick: () => {
          const payload = {
            date: dateInput.value || U.todayISO(),
            pushup: U.num(pu.value), situp: U.num(su.value), run3k: U.timeToSec(run.value),
            note: noteInput.value.trim()
          };
          if (payload.pushup === null && payload.situp === null && payload.run3k === null) {
            return App.toast('최소 한 종목은 입력하세요', 'bad');
          }
          if (existing) Store.update('tests', existing.id, payload);
          else Store.add('tests', payload);
          App.closeModal();
          App.toast('측정 기록을 저장했습니다', 'ok');
        } })
      ].filter(Boolean)
    });
  };

  /* ── 2분 타이머 + 카운터 ───────────────────────────────────────── */
  V.openTimerModal = function () {
    let total = 120, left = total, count = 0, timer = null, running = false;
    const display = el('div', { class: 'timer-display', text: U.secToTime(left) });
    const counter = el('button', { class: 'counter-btn', type: 'button', text: '0' });
    const hint = el('div', { class: 'small muted', style: 'text-align:center', text: '화면을 탭할 때마다 1회 카운트됩니다' });
    const eventSel = select('ev', [['pushup', '팔굽혀펴기'], ['situp', '윗몸일으키기']], 'pushup');
    const durSel = select('dur', [['120', '2분'], ['60', '1분'], ['180', '3분']], '120');

    function tick() {
      left--;
      display.textContent = U.secToTime(left);
      if (left <= 10) display.style.color = 'var(--bad)';
      if (left <= 0) {
        stop();
        display.textContent = '0:00';
        beep();
        App.toast(`종료 — ${count}회`, 'ok');
      }
    }
    function beep() {
      try {
        const ctx = new (window.AudioContext || window.webkitAudioContext)();
        const o = ctx.createOscillator(), g = ctx.createGain();
        o.connect(g); g.connect(ctx.destination);
        o.frequency.value = 880; g.gain.value = 0.15;
        o.start(); setTimeout(() => { o.stop(); ctx.close(); }, 550);
      } catch (e) { /* 무음 환경 무시 */ }
    }
    function start() {
      if (running) return;
      running = true; startBtn.textContent = '일시정지';
      timer = setInterval(tick, 1000);
    }
    function stop() {
      running = false; startBtn.textContent = '시작';
      clearInterval(timer); timer = null;
    }
    function reset() {
      stop(); total = parseInt(durSel.value, 10); left = total; count = 0;
      display.textContent = U.secToTime(left);
      display.style.color = '';
      counter.textContent = '0';
    }

    counter.addEventListener('click', () => {
      if (!running && left === total) start();
      if (left <= 0) return;
      count++; counter.textContent = String(count);
      if (navigator.vibrate) navigator.vibrate(12);
    });
    durSel.addEventListener('change', reset);

    const startBtn = el('button', { class: 'btn btn-quiet', type: 'button', text: '시작', onclick: () => running ? stop() : start() });

    App.modal({
      title: '실전 측정 타이머',
      body: [
        el('div', { class: 'form-grid' }, [field('종목', eventSel), field('시간', durSel)]),
        display,
        counter,
        hint,
        el('div', { class: 'inline', style: 'justify-content:center' }, [
          startBtn,
          el('button', { class: 'btn btn-quiet', type: 'button', text: '리셋', onclick: reset }),
          el('button', { class: 'btn btn-quiet', type: 'button', text: '−1', onclick: () => { count = Math.max(0, count - 1); counter.textContent = String(count); } })
        ])
      ],
      foot: [
        el('button', { class: 'btn btn-quiet', text: '닫기', onclick: () => { stop(); App.closeModal(); } }),
        el('button', { class: 'btn', text: '기록으로 저장', onclick: () => {
          if (!count) return App.toast('카운트가 0입니다', 'bad');
          stop();
          const key = eventSel.value;
          const today = U.todayISO();
          const same = Store.state.tests.find(t => t.date === today);
          if (same) Store.update('tests', same.id, { [key]: count });
          else Store.add('tests', { date: today, [key]: count });
          App.closeModal();
          App.toast(`${STD.EVENTS[key].label} ${count}회 저장`, 'ok');
        } })
      ],
      onClose: stop
    });
  };

  /* ══════════════════════════════════════════════════════════════
     신체 · 컨디션
     ══════════════════════════════════════════════════════════════ */
  V.body = function (s) {
    const wrap = el('div', { class: 'stack' });
    const snap = Analytics.snapshot(s);
    const b = Analytics.latestBody(s);
    const today = U.todayISO();
    const todayCheck = s.checkins.find(c => c.date === today);

    wrap.appendChild(el('div', { class: 'row-between' }, [
      el('div', { class: 'small muted', text: b ? `최근 측정 ${U.fmtDateFull(b.date)}` : '체성분 기록 없음' }),
      el('div', { class: 'inline' }, [
        el('button', { class: 'btn btn-quiet', text: todayCheck ? '오늘 컨디션 수정' : '＋ 오늘 컨디션', onclick: () => V.openCheckinModal(todayCheck) }),
        el('button', { class: 'btn', text: '＋ 체성분 측정', onclick: () => V.openBodyModal() })
      ])
    ]));

    /* 요약 타일 */
    const lbm = b ? Analytics.lbm(b) : null;
    wrap.appendChild(el('div', { class: 'grid g4' }, [
      card({ body: [stat('체중', b ? U.fmt(b.weightKg, 1) : '—', 'kg',
        snap.weightRatePerWeek !== null ? `주 ${U.signed(snap.weightRatePerWeek, 2, 'kg')}` : '',
        snap.weightRatePerWeek > 0 ? 'up' : snap.weightRatePerWeek < 0 ? 'down' : 'flat')] }),
      card({ body: [stat('체지방률', b && b.bodyFatPct ? U.fmt(b.bodyFatPct, 1) : '—', '%',
        s.goals.bodyFatPct ? `목표 ${U.fmt(s.goals.bodyFatPct, 1)}%` : '')] }),
      card({ body: [stat('제지방량', lbm ? U.fmt(lbm, 1) : '—', 'kg',
        snap.lbmRatePerWeek !== null ? `주 ${U.signed(snap.lbmRatePerWeek, 2, 'kg')}` : '',
        snap.lbmRatePerWeek > 0 ? 'up' : snap.lbmRatePerWeek < 0 ? 'down' : 'flat')] }),
      card({ body: [stat('골격근량', b && b.muscleKg ? U.fmt(b.muscleKg, 1) : '—', 'kg', '인바디 기준')] })
    ]));

    /* 린매스업 진단 */
    const lm = Coach.insights(s).filter(i => i.tag === '체성분' || i.tag === '영양');
    if (lm.length) wrap.appendChild(card({ title: '린매스업 진단', body: lm.map(insightNote) }));

    /* 차트 */
    const series = Analytics.bodySeries(s, 240);
    wrap.appendChild(el('div', { class: 'grid g2' }, [
      card({
        title: '체중 · 제지방',
        body: series.length >= 2 ? [
          Chart.line({
            height: 200,
            series: [
              { name: '체중', color: '#cc785c', points: series.map(x => ({ y: U.num(x.weightKg), label: U.fmtDateShort(x.date) })) },
              { name: '제지방', color: '#6a9e78', points: series.map(x => ({ y: Analytics.lbm(x), label: U.fmtDateShort(x.date) })) },
              { name: '골격근량', color: '#6d8bab', points: series.map(x => ({ y: U.num(x.muscleKg), label: U.fmtDateShort(x.date) })) }
            ].filter(x => x.points.some(p => p.y !== null)),
            xLabels: series.map(x => U.fmtDateShort(x.date)),
            target: s.goals.weightKg ? { value: s.goals.weightKg, label: '목표' } : null,
            yFmt: v => U.fmt(v, 0), area: false
          }),
          el('div', { class: 'legend' }, [
            el('span', { html: '<i style="background:#cc785c"></i>체중' }),
            el('span', { html: '<i style="background:#6a9e78"></i>제지방' }),
            el('span', { html: '<i style="background:#6d8bab"></i>골격근량' })
          ])
        ] : [empty('데이터가 부족합니다', '2회 이상 측정하면 추이가 표시됩니다.')]
      }),
      card({
        title: '체지방률',
        body: series.filter(x => x.bodyFatPct).length >= 2 ? [
          Chart.line({
            height: 200,
            series: [{ color: '#c99a4e', points: series.filter(x => x.bodyFatPct).map(x => ({ y: U.num(x.bodyFatPct), label: U.fmtDateShort(x.date) })) }],
            xLabels: series.filter(x => x.bodyFatPct).map(x => U.fmtDateShort(x.date)),
            target: s.goals.bodyFatPct ? { value: s.goals.bodyFatPct, label: '목표' } : null,
            yFmt: v => U.fmt(v, 1) + '%'
          })
        ] : [empty('데이터가 부족합니다', '체지방률을 2회 이상 입력해 주세요.')]
      })
    ]));

    /* 체크인 히스토리 */
    const ck = s.checkins.slice().sort((a, b2) => (a.date < b2.date ? 1 : -1)).slice(0, 21);
    wrap.appendChild(card({
      title: '컨디션 체크인',
      sub: snap.readiness ? `최근 7일 준비도 ${snap.readiness.score}/100` : '',
      class: 'pad0',
      body: [ck.length ? el('div', { class: 'table-wrap' }, [(() => {
        const t = el('table');
        t.innerHTML = `<thead><tr><th>날짜</th><th class="num">수면</th><th class="num">피로</th><th class="num">근육통</th><th class="num">기분</th><th class="num">단백질</th><th class="num">칼로리</th><th></th></tr></thead>`;
        const tb = el('tbody');
        ck.forEach(c => {
          const tr = el('tr');
          tr.innerHTML =
            `<td>${U.esc(U.fmtDateShort(c.date))}</td>` +
            `<td class="num">${c.sleepH ? U.esc(U.fmt(c.sleepH, 1)) + 'h' : '—'}</td>` +
            `<td class="num">${c.fatigue || '—'}</td>` +
            `<td class="num">${c.soreness || '—'}</td>` +
            `<td class="num">${c.mood || '—'}</td>` +
            `<td class="num">${c.proteinG ? U.esc(U.fmt(c.proteinG, 0)) + 'g' : '—'}</td>` +
            `<td class="num">${c.kcal ? U.esc(U.fmt(c.kcal, 0)) : '—'}</td>`;
          const td = el('td', {}, [
            el('button', { class: 'icon-btn', text: '✎', onclick: () => V.openCheckinModal(c) }),
            el('button', { class: 'icon-btn', text: '🗑', onclick: () => App.confirmDelete('checkins', c.id, U.fmtDateShort(c.date) + ' 체크인') })
          ]);
          tr.appendChild(td);
          tb.appendChild(tr);
        });
        t.appendChild(tb);
        return t;
      })()]) : empty('체크인 기록이 없습니다', '수면·피로만 매일 남겨도 과훈련을 미리 잡아냅니다.', '＋ 오늘 체크인', () => V.openCheckinModal())]
    }));

    return wrap;
  };

  V.openBodyModal = function (existing) {
    const b = existing || { date: U.todayISO(), weightKg: '', bodyFatPct: '', muscleKg: '', note: '' };
    const dateInput = input('date', { type: 'date', value: b.date });
    const w = input('w', { type: 'number', step: '0.1', value: b.weightKg ?? '', placeholder: '70.5' });
    const bf = input('bf', { type: 'number', step: '0.1', value: b.bodyFatPct ?? '', placeholder: '15.0' });
    const mk = input('mk', { type: 'number', step: '0.1', value: b.muscleKg ?? '', placeholder: '34.0' });
    const noteInput = input('note', { value: b.note, placeholder: '측정 조건 등' });
    const out = el('div', { class: 'note', style: 'display:none' });

    function calc() {
      const wv = U.num(w.value), bfv = U.num(bf.value);
      if (wv && bfv !== null) {
        const lbm = wv * (1 - bfv / 100);
        out.style.display = '';
        out.innerHTML = `<span class="ico">🧮</span><div>제지방량 <strong>${U.esc(U.fmt(lbm, 1))}kg</strong> · 체지방량 <strong>${U.esc(U.fmt(wv - lbm, 1))}kg</strong></div>`;
      } else out.style.display = 'none';
    }
    [w, bf].forEach(i => i.addEventListener('input', calc));
    calc();

    App.modal({
      title: existing ? '체성분 수정' : '체성분 측정',
      body: [
        field('측정일', dateInput),
        el('div', { class: 'form-grid' }, [
          field('체중 (kg)', w),
          field('체지방률 (%)', bf),
          field('골격근량 (kg)', mk, '인바디 등')
        ]),
        out,
        field('메모', noteInput),
        note('', '💡', '같은 시간·같은 조건(기상 직후, 공복, 화장실 후)으로 재야 추세가 신뢰할 만합니다.')
      ],
      foot: [
        existing ? el('button', { class: 'btn btn-quiet left', text: '삭제', onclick: () => { App.closeModal(); App.confirmDelete('body', existing.id, '체성분 기록'); } }) : null,
        el('button', { class: 'btn btn-quiet', text: '취소', onclick: App.closeModal }),
        el('button', { class: 'btn', text: '저장', onclick: () => {
          const payload = {
            date: dateInput.value || U.todayISO(),
            weightKg: U.num(w.value), bodyFatPct: U.num(bf.value), muscleKg: U.num(mk.value),
            note: noteInput.value.trim()
          };
          if (payload.weightKg === null) return App.toast('체중을 입력하세요', 'bad');
          if (existing) Store.update('body', existing.id, payload);
          else Store.add('body', payload);
          App.closeModal();
          App.toast('저장했습니다', 'ok');
        } })
      ].filter(Boolean)
    });
  };

  V.openCheckinModal = function (existing) {
    const c = existing || { date: U.todayISO(), sleepH: '', fatigue: 3, soreness: 3, mood: 3, proteinG: '', kcal: '', note: '' };
    const dateInput = input('date', { type: 'date', value: c.date });
    const sleep = input('sleep', { type: 'number', step: '0.5', value: c.sleepH ?? '', placeholder: '7.5' });
    const protein = input('protein', { type: 'number', value: c.proteinG ?? '', placeholder: '140' });
    const kcal = input('kcal', { type: 'number', value: c.kcal ?? '', placeholder: '2800' });
    const noteInput = input('note', { value: c.note, placeholder: '' });
    const scale = { fatigue: c.fatigue || 3, soreness: c.soreness || 3, mood: c.mood || 3 };

    function scaleField(key, label, lo, hi) {
      const holder = el('div');
      function draw() {
        holder.innerHTML = '';
        holder.appendChild(seg([1, 2, 3, 4, 5].map(n => [n, String(n)]), scale[key], v => { scale[key] = Number(v); draw(); }));
      }
      draw();
      return field(`${label} (1=${lo} · 5=${hi})`, holder);
    }

    const nut = Analytics.nutritionTargets(Store.state);

    App.modal({
      title: existing ? '컨디션 수정' : '오늘의 컨디션',
      body: [
        el('div', { class: 'form-grid' }, [field('날짜', dateInput), field('수면 (시간)', sleep)]),
        scaleField('fatigue', '피로도', '개운함', '매우 피곤'),
        scaleField('soreness', '근육통', '없음', '심함'),
        scaleField('mood', '컨디션·기분', '나쁨', '좋음'),
        el('div', { class: 'form-grid' }, [
          field('단백질 (g)', protein, nut.proteinG ? `목표 ${nut.proteinG}g` : ''),
          field('칼로리 (kcal)', kcal, nut.kcal ? `목표 ${U.fmt(nut.kcal, 0)}kcal` : '')
        ]),
        field('메모', noteInput)
      ],
      foot: [
        existing ? el('button', { class: 'btn btn-quiet left', text: '삭제', onclick: () => { App.closeModal(); App.confirmDelete('checkins', existing.id, '체크인'); } }) : null,
        el('button', { class: 'btn btn-quiet', text: '취소', onclick: App.closeModal }),
        el('button', { class: 'btn', text: '저장', onclick: () => {
          const date = dateInput.value || U.todayISO();
          const payload = {
            date, sleepH: U.num(sleep.value),
            fatigue: scale.fatigue, soreness: scale.soreness, mood: scale.mood,
            proteinG: U.num(protein.value), kcal: U.num(kcal.value), note: noteInput.value.trim()
          };
          const dup = Store.state.checkins.find(x => x.date === date && (!existing || x.id !== existing.id));
          if (existing) Store.update('checkins', existing.id, payload);
          else if (dup) Store.update('checkins', dup.id, payload);
          else Store.add('checkins', payload);
          App.closeModal();
          App.toast('저장했습니다', 'ok');
        } })
      ].filter(Boolean)
    });
  };

  /* ══════════════════════════════════════════════════════════════
     분석
     ══════════════════════════════════════════════════════════════ */
  V.analytics = function (s) {
    const wrap = el('div', { class: 'stack' });
    const weeks = Analytics.weeklySummaries(s, 12);
    const snap = Analytics.snapshot(s);

    wrap.appendChild(el('div', { class: 'grid g2' }, [
      card({
        title: '주간 근력 볼륨',
        sub: '최근 12주 · kg',
        body: [Chart.bar({
          height: 190,
          bars: weeks.map(w => ({ label: w.label, value: Math.round(w.volume), sub: `${w.strengthSets}세트` })),
          yFmt: v => v >= 1000 ? U.fmt(v / 1000, 0) + 't' : U.fmt(v, 0)
        })]
      }),
      card({
        title: '주간 달리기 거리',
        sub: `목표 ${s.goals.weeklyCardioKm}km`,
        body: [Chart.bar({
          height: 190,
          bars: weeks.map(w => ({ label: w.label, value: U.round(w.cardioKm, 1), color: '#6d8bab', sub: `${w.cardioSessions}회` })),
          target: { value: s.goals.weeklyCardioKm },
          yFmt: v => U.fmt(v, 0)
        })]
      })
    ]));

    /* 부위별 세트 */
    const g4w = {};
    weeks.slice(-4).forEach(w => Object.keys(w.groups).forEach(k => { g4w[k] = (g4w[k] || 0) + w.groups[k]; }));
    const gkeys = Object.keys(g4w).sort((a, b) => g4w[b] - g4w[a]);
    const gtotal = U.sum(gkeys.map(k => g4w[k]));

    wrap.appendChild(el('div', { class: 'grid g2' }, [
      card({
        title: '부위별 세트 분포',
        sub: '최근 4주',
        body: gkeys.length ? gkeys.map(k => el('div', { style: 'margin-bottom:9px' }, [
          el('div', { class: 'row-between', style: 'margin-bottom:4px' }, [
            el('span', { class: 'small', text: k }),
            el('span', { class: 'small muted', text: `${g4w[k]}세트 · ${Math.round(g4w[k] / gtotal * 100)}%` })
          ]),
          el('div', { class: 'bar' }, [el('i', { style: `width:${Math.round(g4w[k] / gtotal * 100)}%` })])
        ])) : [empty('데이터 없음', '근력 기록을 남기면 분포가 표시됩니다.')]
      }),
      card({
        title: '주간 세션 수',
        body: [Chart.bar({
          height: 190,
          bars: weeks.map(w => ({ label: w.label, value: w.strengthSessions + w.cardioSessions, sub: `근력 ${w.strengthSessions} · 유산소 ${w.cardioSessions}`, color: '#6a9e78' })),
          target: { value: (s.goals.weeklyStrength || 0) + (s.goals.weeklyCardio || 0) },
          yFmt: v => U.fmt(v, 0)
        })]
      })
    ]));

    /* 종목 추이 */
    wrap.appendChild(el('div', { class: 'section-title', text: '체력검정 종목 추이' }));
    wrap.appendChild(el('div', { class: 'grid g3' }, Object.keys(STD.EVENTS).map(k => {
      const series = Analytics.testSeries(s, k);
      const e = snap.events[k];
      return card({
        title: STD.EVENTS[k].label,
        sub: e.slopePerWeek !== null ? (k === 'run3k' ? `주 ${U.signed(-e.slopePerWeek, 1, '초 단축')}` : `주 ${U.signed(e.slopePerWeek, 1, '회')}`) : '',
        body: [series.length >= 2 ? Chart.line({
          height: 150,
          series: [{ points: series.map(x => ({ y: x.value, label: U.fmtDateShort(x.date) })) }],
          xLabels: series.map(x => U.fmtDateShort(x.date)),
          target: { value: e.target, label: '특급' },
          yFmt: v => k === 'run3k' ? U.secToTime(v) : U.fmt(v, 0)
        }) : empty('기록 부족', '2회 이상 측정 필요')]
      });
    })));

    /* 개인 최고 (1RM 추정) */
    const prs = {};
    s.workouts.forEach(w => {
      const e = Analytics.bestE1rm(w);
      if (e === null) return;
      if (!prs[w.name] || e > prs[w.name].e1rm) prs[w.name] = { e1rm: e, date: w.date, group: w.group };
    });
    const prList = Object.entries(prs).sort((a, b) => b[1].e1rm - a[1].e1rm).slice(0, 12);

    const repPrs = {};
    s.workouts.forEach(w => {
      const maxReps = Math.max.apply(null, (w.sets || []).map(x => U.num(x.r, 0) || 0).concat([0]));
      if (!maxReps) return;
      if (!repPrs[w.name] || maxReps > repPrs[w.name].reps) repPrs[w.name] = { reps: maxReps, date: w.date };
    });

    wrap.appendChild(el('div', { class: 'section-title', text: '개인 기록' }));
    wrap.appendChild(el('div', { class: 'grid g2' }, [
      card({
        title: '추정 1RM Top',
        sub: 'Epley 공식',
        class: 'pad0',
        body: [prList.length ? el('div', { class: 'table-wrap' }, [(() => {
          const t = el('table');
          t.innerHTML = '<thead><tr><th>운동</th><th>부위</th><th class="num">추정 1RM</th><th class="num">달성일</th></tr></thead>';
          const tb = el('tbody');
          prList.forEach(([name, v]) => {
            tb.appendChild(el('tr', { html: `<td>${U.esc(name)}</td><td>${U.esc(v.group || '')}</td><td class="num"><strong>${U.esc(U.fmt(v.e1rm, 1))}kg</strong></td><td class="num">${U.esc(U.fmtDateShort(v.date))}</td>` }));
          });
          t.appendChild(tb);
          return t;
        })()]) : empty('무게를 입력한 기록이 없습니다', '바벨·덤벨 운동에 무게를 넣으면 1RM이 추정됩니다.')]
      }),
      card({
        title: '최다 반복 기록',
        class: 'pad0',
        body: [Object.keys(repPrs).length ? el('div', { class: 'table-wrap' }, [(() => {
          const t = el('table');
          t.innerHTML = '<thead><tr><th>운동</th><th class="num">최다 반복</th><th class="num">달성일</th></tr></thead>';
          const tb = el('tbody');
          Object.entries(repPrs).sort((a, b) => b[1].reps - a[1].reps).slice(0, 12).forEach(([name, v]) => {
            tb.appendChild(el('tr', { html: `<td>${U.esc(name)}</td><td class="num"><strong>${v.reps}회</strong></td><td class="num">${U.esc(U.fmtDateShort(v.date))}</td>` }));
          });
          t.appendChild(tb);
          return t;
        })()]) : empty('기록 없음', '근력 기록을 남겨보세요.')]
      })
    ]));

    /* 배지 */
    const badges = Analytics.badges(s);
    wrap.appendChild(card({
      title: '배지',
      sub: `${badges.filter(b => b.ok).length} / ${badges.length} 달성`,
      body: [el('div', { class: 'badge-grid' }, badges.map(b => el('div', { class: 'badge' + (b.ok ? ' earned' : '') }, [
        el('div', { class: 'bi', text: b.icon }),
        el('div', { class: 'bn', text: b.name })
      ])))]
    }));

    return wrap;
  };

  /* ══════════════════════════════════════════════════════════════
     AI 코치
     ══════════════════════════════════════════════════════════════ */
  let reportBusy = false;
  let chatBusy = false;

  V.coach = function (s) {
    const wrap = el('div', { class: 'stack' });
    const hasKey = Coach.hasKey(s);
    const aiOn = hasKey && s.settings.aiEnabled;

    /* 상태 배너 */
    wrap.appendChild(aiOn
      ? note('ok', '✦', `Gemini <strong>${U.esc(s.settings.geminiModel)}</strong> 연동됨 — 서술형 심층 리포트를 생성합니다.`)
      : note('warn', '✦', '현재 <strong>로컬 규칙기반 코치</strong>로 동작 중입니다. 설정에서 Gemini API 키(무료)를 등록하면 서술형 심층 리포트로 업그레이드됩니다. ' +
          '<button class="link-btn" data-goto="settings">설정으로 이동 →</button>'));

    /* 리포트 생성 */
    const reportOut = el('div');
    const genBtn = el('button', {
      class: 'btn',
      text: aiOn ? '✦ AI 리포트 생성' : '리포트 생성',
      onclick: async () => {
        if (reportBusy) return;
        reportBusy = true;
        genBtn.disabled = true;
        genBtn.innerHTML = '<span class="spinner"></span> 분석 중…';
        reportOut.innerHTML = '';
        try {
          const r = await Coach.generateReport(Store.state);
          const rec = {
            id: U.uid(), date: U.todayISO(),
            title: `${U.fmtDateShort(U.todayISO())} 주간 리포트`,
            text: r.text, source: r.source
          };
          Store.commit(st => { st.reports.unshift(rec); st.reports = st.reports.slice(0, 40); }, { silent: true });
          reportBusy = false;
          App.render();
          App.toast(r.source === 'gemini' ? 'AI 리포트를 생성했습니다' : '로컬 리포트를 생성했습니다', 'ok');
        } catch (e) {
          reportBusy = false;
          genBtn.disabled = false;
          genBtn.textContent = '다시 시도';
          reportOut.appendChild(note('bad', '⚠️', U.esc(e.message)));
        }
      }
    });

    const latest = s.reports[0];
    wrap.appendChild(card({
      title: '주간 리포트',
      sub: latest ? `최근 생성 ${U.fmtDateFull(latest.date)}` : '아직 생성한 리포트가 없습니다',
      actions: [
        latest ? el('button', { class: 'btn btn-sm btn-quiet', text: '⤓ 저장', onclick: () => U.download(`claude-health-report-${latest.date}.md`, latest.text, 'text/markdown') }) : null,
        genBtn
      ].filter(Boolean),
      body: [
        reportOut,
        latest
          ? el('div', {}, [
              el('div', { class: 'tag-row', style: 'margin-bottom:10px' }, [
                pill(latest.source === 'gemini' ? '✦ Gemini' : '로컬 코치', latest.source === 'gemini' ? 'g-special' : 'neutral'),
                pill(U.fmtDateShort(latest.date), 'neutral')
              ]),
              el('div', { class: 'md', html: U.md(latest.text) })
            ])
          : empty('리포트를 생성해 보세요', '지금까지의 기록을 종합해 진단과 다음 주 계획을 만들어 드립니다.')
      ]
    }));

    /* 진단 */
    const ins = Coach.insights(s);
    wrap.appendChild(card({
      title: '전체 진단',
      sub: `${ins.filter(i => i.level === 'bad').length}건 위험 · ${ins.filter(i => i.level === 'warn').length}건 주의`,
      body: ins.length ? ins.map(insightNote) : [empty('데이터 부족', '기록이 쌓이면 진단이 나옵니다.')]
    }));

    /* 다음 주 처방 */
    const rx = Coach.prescription(s);
    wrap.appendChild(card({
      title: '다음 주 훈련 처방',
      sub: rx.deload ? '디로드 주간 (볼륨 70%)' : '규칙기반 자동 생성',
      body: [
        el('div', { class: 'stack-sm', style: 'margin-bottom:12px' }, rx.notes.map(n => note('', '·', U.md(n).replace(/^<p>|<\/p>$/g, '')))),
        el('div', { class: 'grid g3' }, rx.days.map(d => el('div', {
          style: 'border:1px solid var(--line);border-radius:12px;padding:12px 13px;background:var(--surface-2)'
        }, [
          el('div', { class: 'row-between', style: 'margin-bottom:7px' }, [
            el('strong', { style: 'font-size:13px', text: d.day }),
            el('span', { class: 'small muted', text: d.focus })
          ]),
          el('ul', { style: 'margin:0;padding-left:16px;font-size:12.2px;line-height:1.65;color:var(--text-2)' },
            d.items.map(i => el('li', { text: i })))
        ])))
      ]
    }));

    /* 채팅 */
    const chatLog = el('div', { class: 'chat-log' });
    function drawChat() {
      chatLog.innerHTML = '';
      if (!s.chat.length) {
        chatLog.appendChild(el('div', { class: 'small muted', text: '예: "3km 12분30초 끊으려면 인터벌을 어떻게 짜야 하나요?", "체지방 안 늘리고 증량하는 식단 알려주세요"' }));
      }
      s.chat.slice(-20).forEach(m => {
        chatLog.appendChild(el('div', { class: 'msg ' + (m.role === 'ai' ? 'ai' : '') }, [
          el('div', { class: 'who', text: m.role === 'ai' ? '✦' : '나' }),
          el('div', { class: 'bubble md', html: U.md(m.text) })
        ]));
      });
      chatLog.scrollTop = chatLog.scrollHeight;
    }
    drawChat();

    const qInput = el('textarea', { placeholder: aiOn ? '무엇이든 물어보세요' : 'Gemini API 키를 등록하면 사용할 수 있습니다', rows: 2 });
    if (!aiOn) qInput.disabled = true;

    async function send() {
      const q = qInput.value.trim();
      if (!q || chatBusy) return;
      chatBusy = true;
      qInput.value = '';
      const history = Store.state.chat.slice(-6).map(m => ({ role: m.role, text: m.text }));
      Store.commit(st => { st.chat.push({ role: 'user', text: q, ts: Date.now() }); }, { silent: true });
      drawChat();
      chatLog.appendChild(el('div', { class: 'msg ai' }, [
        el('div', { class: 'who', text: '✦' }),
        el('div', { class: 'bubble small muted', html: '<span class="spinner"></span> 생각하는 중…' })
      ]));
      chatLog.scrollTop = chatLog.scrollHeight;
      try {
        const ans = await Coach.ask(Store.state, q, history);
        Store.commit(st => { st.chat.push({ role: 'ai', text: ans, ts: Date.now() }); }, { silent: true });
      } catch (e) {
        Store.commit(st => { st.chat.push({ role: 'ai', text: '⚠️ ' + e.message, ts: Date.now() }); }, { silent: true });
      }
      chatBusy = false;
      drawChat();
    }
    qInput.addEventListener('keydown', e => {
      if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); send(); }
    });

    wrap.appendChild(card({
      title: '코치에게 질문',
      sub: aiOn ? 'Enter 전송 · Shift+Enter 줄바꿈' : '',
      actions: s.chat.length ? [el('button', { class: 'link-btn', text: '대화 지우기', onclick: () => Store.commit(st => { st.chat = []; }) })] : [],
      body: [
        chatLog,
        el('div', { class: 'inline', style: 'margin-top:12px;align-items:flex-end' }, [
          el('div', { style: 'flex:1' }, [qInput]),
          el('button', { class: 'btn', text: '전송', onclick: send, disabled: !aiOn })
        ])
      ]
    }));

    /* 지난 리포트 */
    if (s.reports.length > 1) {
      wrap.appendChild(card({
        title: '지난 리포트',
        class: 'pad0',
        body: [el('div', {}, s.reports.slice(1).map(r => el('div', { class: 'entry' }, [
          el('div', { class: 'entry-date', text: U.fmtDateShort(r.date) }),
          el('div', { class: 'entry-main' }, [
            el('div', { class: 'entry-title' }, [el('span', { text: r.title }), pill(r.source === 'gemini' ? 'Gemini' : '로컬', 'neutral')]),
            el('div', { class: 'entry-meta', text: r.text.replace(/[#*`|>-]/g, ' ').replace(/\s+/g, ' ').slice(0, 110) + '…' })
          ]),
          el('div', { class: 'entry-actions' }, [
            el('button', { class: 'icon-btn', text: '👁', title: '열기', onclick: () => App.modal({
              title: r.title,
              body: [el('div', { class: 'md', html: U.md(r.text) })],
              foot: [el('button', { class: 'btn btn-quiet', text: '닫기', onclick: App.closeModal })]
            }) }),
            el('button', { class: 'icon-btn', text: '🗑', onclick: () => App.confirmDelete('reports', r.id, r.title) })
          ])
        ])))]
      }));
    }

    return wrap;
  };

  /* ══════════════════════════════════════════════════════════════
     설정
     ══════════════════════════════════════════════════════════════ */
  V.settings = function (s) {
    const wrap = el('div', { class: 'stack' });
    const set = (k, v) => Store.commit(st => { st.settings[k] = v; }, { silent: true });

    /* AI */
    const keyInput = input('key', { type: 'password', value: s.settings.geminiKey, placeholder: 'AIza…', oninput: e => set('geminiKey', e.target.value.trim()) });
    const modelSel = select('model', [
      ['gemini-2.5-flash', 'gemini-2.5-flash (권장 · 무료)'],
      ['gemini-2.5-flash-lite', 'gemini-2.5-flash-lite (가장 빠름)'],
      ['gemini-2.0-flash', 'gemini-2.0-flash'],
      ['gemini-2.5-pro', 'gemini-2.5-pro (유료 한도 필요할 수 있음)']
    ], s.settings.geminiModel);
    modelSel.addEventListener('change', e => set('geminiModel', e.target.value));

    const testOut = el('div');
    const aiToggle = el('label', { class: 'switch' }, [
      (() => {
        const i = el('input', { type: 'checkbox' });
        i.checked = !!s.settings.aiEnabled;
        i.addEventListener('change', e => Store.commit(st => { st.settings.aiEnabled = e.target.checked; }));
        return i;
      })(),
      el('span', { text: 'AI 리포트 사용 (끄면 로컬 코치만 사용)' })
    ]);

    wrap.appendChild(card({
      title: 'AI 연동 (Google Gemini)',
      sub: Coach.hasKey(s) ? '키 등록됨' : '키 미등록 — 로컬 코치로 동작',
      body: [
        note('', '🔑', 'Google AI Studio(<span class="mono">aistudio.google.com/apikey</span>)에서 무료 API 키를 발급받아 붙여넣으세요. ' +
          '키는 이 브라우저의 localStorage에만 저장되며 어디에도 전송되지 않습니다(Google API 호출 제외).'),
        el('div', { class: 'form-grid' }, [
          field('Gemini API 키', keyInput),
          field('모델', modelSel)
        ]),
        aiToggle,
        el('div', { class: 'inline' }, [
          el('button', {
            class: 'btn btn-quiet', text: '연결 테스트',
            onclick: async function () {
              const btn = this;
              btn.disabled = true; btn.innerHTML = '<span class="spinner"></span> 확인 중…';
              testOut.innerHTML = '';
              try {
                const r = await Coach.callGemini(Store.state, '연결 테스트입니다. "연결 성공"이라고만 답하세요.');
                testOut.appendChild(note('ok', '✅', '연결 성공 — ' + U.esc(r.slice(0, 60))));
              } catch (e) {
                testOut.appendChild(note('bad', '❌', U.esc(e.message)));
              }
              btn.disabled = false; btn.textContent = '연결 테스트';
            }
          }),
          el('span', { class: 'small muted', text: '무료 등급은 분당·일일 요청 한도가 있습니다.' })
        ]),
        testOut
      ]
    }));

    /* 테마 */
    wrap.appendChild(card({
      title: '화면',
      body: [
        field('테마', seg([['dark', '다크'], ['light', '크림']], s.settings.theme, v => {
          Store.commit(st => { st.settings.theme = v; });
          App.applyTheme();
        }))
      ]
    }));

    /* 기준표 편집 */
    const bracketSel = select('bk', s.brackets.map(b => [b.id, b.label]), Store.bracket().id);
    const editWrap = el('div');
    function drawBracket() {
      const b = s.brackets.find(x => x.id === bracketSel.value) || s.brackets[0];
      editWrap.innerHTML = '';
      const t = el('table');
      t.innerHTML = '<thead><tr><th>종목</th><th class="num">특급</th><th class="num">1급</th><th class="num">2급</th><th class="num">3급</th></tr></thead>';
      const tb = el('tbody');
      Object.keys(STD.EVENTS).forEach(k => {
        const tr = el('tr', {}, [el('td', { text: STD.EVENTS[k].label })]);
        ['special', 'g1', 'g2', 'g3'].forEach(g => {
          const isRun = k === 'run3k';
          const inp = input('v', {
            value: isRun ? U.secToTime(b[k][g]) : b[k][g],
            style: 'width:82px;text-align:right;padding:4px 7px',
            onchange: e => {
              const v = isRun ? U.timeToSec(e.target.value) : U.num(e.target.value);
              if (v === null) { e.target.value = isRun ? U.secToTime(b[k][g]) : b[k][g]; return; }
              Store.commit(st => {
                const target = st.brackets.find(x => x.id === b.id);
                if (target) target[k][g] = v;
              }, { silent: true });
              App.toast('기준을 수정했습니다', 'ok');
            }
          });
          tr.appendChild(el('td', { class: 'num' }, [inp]));
        });
        tb.appendChild(tr);
      });
      t.appendChild(tb);
      editWrap.appendChild(el('div', { class: 'table-wrap' }, [t]));
    }
    bracketSel.addEventListener('change', drawBracket);
    drawBracket();

    wrap.appendChild(card({
      title: '체력검정 기준표 편집',
      sub: '실제 적용 기준에 맞게 수정하세요',
      body: [
        note('warn', '⚠️', '기본값은 공개된 육군 체력검정(남군) 기준을 참고한 값입니다. 연도·군별·부대별로 다를 수 있으니 <strong>반드시 본인에게 적용되는 실제 기준으로 확인·수정</strong>해서 사용하세요. 3km는 분:초로 입력합니다.'),
        field('연령 구간', bracketSel),
        editWrap,
        el('button', { class: 'btn btn-quiet btn-sm', text: '기본값으로 복원', onclick: () => {
          if (!confirm('기준표를 기본값으로 되돌릴까요?')) return;
          Store.commit(st => { st.brackets = STD.defaultBrackets(); });
          App.toast('복원했습니다', 'ok');
        } })
      ]
    }));

    /* 데이터 */
    const importInput = el('input', { type: 'file', accept: '.json', style: 'display:none' });
    importInput.addEventListener('change', e => {
      const f = e.target.files[0];
      if (!f) return;
      const fr = new FileReader();
      fr.onload = () => {
        try {
          Store.importJSON(fr.result);
          App.toast('가져오기 완료', 'ok');
          App.render();
        } catch (err) {
          App.toast('가져오기 실패: ' + err.message, 'bad');
        }
      };
      fr.readAsText(f);
      e.target.value = '';
    });

    const counts = Analytics.snapshot(s).counts;
    wrap.appendChild(card({
      title: '데이터 관리',
      sub: `근력 ${counts.workouts} · 유산소 ${counts.cardio} · 측정 ${counts.tests} · 체성분 ${counts.body}`,
      body: [
        note('', '💾', '모든 데이터는 이 브라우저에만 저장됩니다. 기기를 바꾸거나 브라우저 데이터를 지우면 사라지므로 <strong>주기적으로 JSON 백업</strong>을 받아두세요.'),
        importInput,
        el('div', { class: 'inline' }, [
          el('button', { class: 'btn btn-quiet', text: '⤓ JSON 백업', onclick: () => U.download(`claude-health-backup-${U.todayISO()}.json`, Store.exportJSON()) }),
          el('button', { class: 'btn btn-quiet', text: '⤒ JSON 복원', onclick: () => importInput.click() }),
          el('button', { class: 'btn btn-quiet', text: '⤓ 운동 CSV', onclick: () => exportWorkoutCSV(s) }),
          el('button', { class: 'btn btn-quiet', text: '⤓ 측정 CSV', onclick: () => exportTestCSV(s) })
        ]),
        el('div', { class: 'divider' }),
        el('button', { class: 'btn btn-danger', text: '모든 데이터 삭제', onclick: () => {
          if (!confirm('정말 모든 기록을 삭제할까요? 되돌릴 수 없습니다.')) return;
          if (!confirm('마지막 확인입니다. 백업을 받으셨나요?')) return;
          Store.reset();
          App.applyTheme();
          App.toast('초기화했습니다', 'ok');
          App.go('dashboard');
        } })
      ]
    }));

    wrap.appendChild(card({
      title: '이 앱에 대하여',
      body: [
        el('div', { class: 'md', html: U.md([
          '**Claude Health** — 군 체력검정 특급 대비 + 린매스업 초개인화 트레이닝 기록 앱.',
          '',
          '- 빌드 도구 없는 정적 단일 페이지 앱 (HTML/CSS/JS)',
          '- 데이터는 브라우저 localStorage에만 저장',
          '- AI 리포트: Google Gemini (무료 등급) · 키가 없으면 규칙기반 로컬 코치로 동작',
          '',
          '> 이 앱이 제공하는 내용은 의학적 조언이 아닙니다. 통증·어지럼·흉통 등 이상 증상이 있으면 즉시 훈련을 중단하고 전문가와 상담하세요.'
        ].join('\n')) })
      ]
    }));

    return wrap;
  };

  function exportWorkoutCSV(s) {
    const rows = [['날짜', '구분', '운동', '부위', '세트', '무게kg', '횟수', 'RPE', '거리km', '시간초', '메모']];
    s.workouts.slice().sort((a, b) => (a.date < b.date ? -1 : 1)).forEach(w => {
      (w.sets || []).forEach((st, i) => {
        rows.push([w.date, '근력', w.name, w.group || '', i + 1, st.w ?? '', st.r ?? '', st.rpe ?? '', '', '', i === 0 ? (w.note || '') : '']);
      });
    });
    s.cardio.slice().sort((a, b) => (a.date < b.date ? -1 : 1)).forEach(c => {
      const m = Store.CARDIO_MODES.find(x => x.key === c.mode);
      rows.push([c.date, '유산소', m ? m.label : c.mode, '', '', '', '', '', c.km ?? '', c.sec ?? '', c.note || '']);
    });
    U.download(`claude-health-workouts-${U.todayISO()}.csv`, '﻿' + U.toCSV(rows), 'text/csv');
  }

  function exportTestCSV(s) {
    const rows = [['날짜', '팔굽혀펴기', '윗몸일으키기', '3km(초)', '3km(기록)', '종합등급', '메모']];
    s.tests.slice().sort((a, b) => (a.date < b.date ? -1 : 1)).forEach(t => {
      const g = STD.overallGrade(t, Store.bracket(t.date));
      rows.push([t.date, t.pushup ?? '', t.situp ?? '', t.run3k ?? '', t.run3k ? U.secToTime(t.run3k) : '', STD.gradeLabel(g) || '', t.note || '']);
    });
    U.download(`claude-health-tests-${U.todayISO()}.csv`, '﻿' + U.toCSV(rows), 'text/csv');
  }

  /* ── 빠른 기록 ─────────────────────────────────────────────────── */
  V.openQuickLog = function () {
    const opt = (icon, label, desc, fn) => el('button', {
      class: 'ghost-btn', style: 'display:flex;gap:11px;align-items:center;padding:13px;width:100%',
      onclick: () => { App.closeModal(); fn(); }
    }, [
      el('span', { style: 'font-size:19px', text: icon }),
      el('span', { style: 'display:flex;flex-direction:column;gap:1px;text-align:left' }, [
        el('strong', { style: 'font-size:13.5px;color:var(--text)', text: label }),
        el('span', { class: 'small muted', text: desc })
      ])
    ]);

    App.modal({
      title: '무엇을 기록할까요?',
      body: [
        opt('🏋️', '근력 운동', '운동명 · 세트 · 무게 · 횟수', () => V.openWorkoutModal()),
        opt('🏃', '유산소', '거리 · 시간 · 페이스 자동 계산', () => V.openCardioModal()),
        opt('▣', '체력검정 측정', '팔굽혀펴기 · 윗몸일으키기 · 3km', () => V.openTestModal()),
        opt('⏱', '2분 측정 타이머', '타이머 + 탭 카운터로 실전 측정', () => V.openTimerModal()),
        opt('◐', '체성분', '체중 · 체지방률 · 골격근량', () => V.openBodyModal()),
        opt('🌙', '오늘 컨디션', '수면 · 피로 · 근육통 · 식사', () => V.openCheckinModal(
          Store.state.checkins.find(c => c.date === U.todayISO())))
      ],
      foot: [el('button', { class: 'btn btn-quiet', text: '닫기', onclick: App.closeModal })]
    });
  };

  global.Views = V;
})(window);
