/* ==========================================================================
   coach.js — AI 코치
   1) 규칙기반 로컬 엔진 : 항상 동작 (오프라인, 무료, 즉시)
   2) Gemini 연동       : API 키가 있으면 서술형 심층 리포트로 업그레이드
   ========================================================================== */
(function (global) {
  'use strict';

  const C = {};

  /* ══════════════════════════════════════════════════════════════
     1. 규칙기반 진단
     ══════════════════════════════════════════════════════════════ */

  /** @returns {{level:'ok'|'warn'|'bad'|'info', title:string, body:string, tag:string}[]} */
  C.insights = function (state) {
    const s = Analytics.snapshot(state);
    const out = [];
    const push = (level, tag, title, body) => out.push({ level, tag, title, body });

    /* 셋업 점검 */
    if (!s.enlistDate) {
      push('info', '설정', '입대일을 먼저 넣어주세요',
        '입대일이 있어야 남은 주차를 역산해 "주당 몇 회씩 늘려야 하는지"를 계산할 수 있습니다.');
    }
    if (!state.tests.length) {
      push('info', '설정', '기준 측정을 해보세요',
        '체력검정 탭에서 팔굽혀펴기·윗몸일으키기·3km를 한 번 측정하면 그때부터 모든 예측이 켜집니다.');
    }

    /* 종목별 진단 */
    Object.keys(STD.EVENTS).forEach(key => {
      const ev = STD.EVENTS[key];
      const e = s.events[key];
      if (e.current === null) return;

      const curTxt = STD.fmtValue(key, e.current);
      const tgtTxt = STD.fmtValue(key, e.target);

      if (e.grade === 'special') {
        push('ok', ev.label, `${ev.label} 특급 달성 (${curTxt})`,
          `기준 ${tgtTxt}을 이미 넘었습니다. 이제는 올리기보다 **유지 + 다른 종목 보강**이 총점에 유리합니다. 주 1~2회 유지 세션이면 충분합니다.`);
        return;
      }

      const gapTxt = key === 'run3k'
        ? `${U.secToTime(e.gap)} 단축 필요`
        : `${Math.ceil(e.gap)}${ev.unit} 부족`;

      if (e.weeksLeft === null) {
        push('warn', ev.label, `${ev.label} ${STD.gradeLabel(e.grade) || '미달'} · ${curTxt}`,
          `특급까지 ${gapTxt}. 입대일을 설정하면 주차별 필요 개선량을 계산해 드립니다.`);
        return;
      }

      const needTxt = e.needPerWeek === null ? '—'
        : key === 'run3k' ? `주당 ${Math.round(e.needPerWeek)}초 단축`
        : `주당 +${U.fmt(e.needPerWeek, 1)}${ev.unit}`;

      if (e.samples < 2) {
        push('warn', ev.label, `${ev.label} ${curTxt} → ${tgtTxt}`,
          `남은 ${Math.floor(e.weeksLeft)}주 동안 **${needTxt}** 페이스면 특급입니다. 측정이 1회뿐이라 추세 예측은 아직 못 합니다 — 2~3주 뒤 재측정하세요.`);
        return;
      }

      const trendTxt = key === 'run3k'
        ? `주당 ${U.signed(-e.slopePerWeek, 1, '초 단축')}`
        : `주당 ${U.signed(e.slopePerWeek, 1, ev.unit)}`;

      if (e.willReach) {
        push('ok', ev.label, `${ev.label} 특급 도달 예상 (${trendTxt})`,
          `현재 추세면 입대 시점에 **${STD.fmtValue(key, e.projected)}** — 기준 ${tgtTxt}을 통과합니다. 지금 루틴을 유지하세요.`);
      } else {
        const shortfall = key === 'run3k'
          ? `${U.secToTime(Math.abs(e.projected - e.target))} 초과`
          : `${Math.ceil(Math.abs(e.target - e.projected))}${ev.unit} 부족`;
        push('bad', ev.label, `${ev.label} 특급 미달 예상 — 개입 필요`,
          `현재 추세(${trendTxt})면 입대 시점 **${STD.fmtValue(key, e.projected)}**, ${shortfall}입니다. 필요 페이스는 ${needTxt} — 주간 볼륨을 올리거나 훈련 방식을 바꿔야 합니다.`);
      }
    });

    /* 훈련 빈도 */
    const wk = Analytics.thisWeek(state);
    const gS = state.goals.weeklyStrength || 0;
    const gC = state.goals.weeklyCardio || 0;
    if (gS && wk.strengthSessions < gS) {
      push(wk.strengthSessions === 0 ? 'bad' : 'warn', '루틴',
        `이번 주 근력 ${wk.strengthSessions}/${gS}회`,
        `목표까지 ${gS - wk.strengthSessions}회 남았습니다. 주 ${gS}회 유지가 린매스업의 최소 조건입니다.`);
    } else if (gS) {
      push('ok', '루틴', `이번 주 근력 ${wk.strengthSessions}/${gS}회 달성`, '빈도는 충분합니다. 이제 세트당 강도(RPE 7~9)를 보세요.');
    }
    if (gC && wk.cardioSessions < gC) {
      push('warn', '루틴', `이번 주 유산소 ${wk.cardioSessions}/${gC}회`,
        `3km 기록은 주 ${gC}회 이상 달릴 때 가장 빨리 붙습니다. 인터벌 1 · 템포 1 · LSD 1 조합을 권합니다.`);
    }

    /* 체성분 — 린매스업 */
    const rate = s.weightRatePerWeek;
    const w = s.body ? s.body.weightKg : null;
    if (rate !== null && w) {
      const pct = (rate / w) * 100;
      if (pct > 0.6) {
        push('warn', '체성분', `체중 증가가 빠릅니다 (주 ${U.signed(rate, 2, 'kg')})`,
          `주당 체중의 0.6%를 넘으면 증가분의 상당 부분이 체지방입니다. 린매스업 최적 구간은 **주 +${U.fmt(w * 0.0025, 2)}~${U.fmt(w * 0.005, 2)}kg**. 칼로리를 200~300kcal 줄이세요.`);
      } else if (pct < -0.2) {
        push('bad', '체성분', `체중이 줄고 있습니다 (주 ${U.signed(rate, 2, 'kg')})`,
          `린매스업 목표와 반대 방향입니다. 유산소 볼륨 대비 섭취가 부족합니다 — 하루 300kcal, 특히 탄수화물을 추가하세요.`);
      } else if (pct >= 0.1) {
        push('ok', '체성분', `린매스업 페이스 양호 (주 ${U.signed(rate, 2, 'kg')})`,
          `주당 체중의 ${U.fmt(pct, 2)}% 증가 — 체지방 증가를 최소화하는 이상적 구간입니다.`);
      } else {
        push('info', '체성분', `체중 거의 유지 (주 ${U.signed(rate, 2, 'kg')})`,
          `현재는 리컴프(체중 유지·체성분 개선) 구간입니다. 체력검정 기록이 오르는 중이라면 나쁘지 않습니다.`);
      }
    }
    if (s.lbmRatePerWeek !== null && s.lbmRatePerWeek < 0 && s.weightRatePerWeek > 0) {
      push('bad', '체성분', '체중은 느는데 제지방은 줄고 있습니다',
        '증량분이 전부 지방으로 가고 있습니다. 단백질 섭취와 근력 훈련 강도를 먼저 점검하세요.');
    }

    /* 영양 */
    const nut = s.nutrition;
    const lastWeek = s.weeks[s.weeks.length - 1];
    if (nut.proteinG && lastWeek && lastWeek.proteinAvg !== null) {
      if (lastWeek.proteinAvg < nut.proteinG * 0.85) {
        push('warn', '영양', `단백질 ${lastWeek.proteinAvg}g / 목표 ${nut.proteinG}g`,
          `체중 1kg당 1.8g이 린매스업 기준선입니다. ${Math.ceil(nut.proteinG - lastWeek.proteinAvg)}g 부족 — 닭가슴살 100g ≈ 23g, 계란 1개 ≈ 6g.`);
      } else {
        push('ok', '영양', `단백질 목표 충족 (${lastWeek.proteinAvg}g)`, '이 페이스를 유지하세요.');
      }
    } else if (nut.proteinG) {
      push('info', '영양', `단백질 목표 ${nut.proteinG}g / 일`,
        `유지칼로리 약 ${U.fmt(nut.tdee, 0)}kcal, 린매스업 권장 ${U.fmt(nut.kcal, 0)}kcal. 신체·컨디션 탭에서 기록하면 달성률을 추적합니다.`);
    }

    /* 회복 */
    const rd = s.readiness;
    if (rd) {
      if (rd.score < 55) {
        push('bad', '회복', `회복 준비도 ${rd.score}/100 — 과부하 신호`,
          `수면 ${U.fmt(rd.sleep, 1)}h · 피로 ${U.fmt(rd.fatigue, 1)}/5. 이번 주는 볼륨을 30% 줄인 디로드를 넣으세요. 피로 상태의 훈련은 기록을 올리지 못하고 부상 위험만 키웁니다.`);
      } else if (rd.score >= 78) {
        push('ok', '회복', `회복 준비도 ${rd.score}/100 — 양호`, '고강도 세션을 배치하기 좋은 주입니다.');
      }
      if (rd.sleep !== null && rd.sleep < 6.5) {
        push('warn', '회복', `평균 수면 ${U.fmt(rd.sleep, 1)}시간`,
          '수면 7시간 미만이면 근합성과 지구력 적응이 모두 떨어집니다. 훈련 추가보다 수면 30분 추가가 효과가 큽니다.');
      }
    }

    /* 볼륨 추세 */
    const ws = s.weeks;
    if (ws.length >= 4) {
      const recent = U.mean(ws.slice(-2).map(x => x.volumeKg));
      const prev = U.mean(ws.slice(-4, -2).map(x => x.volumeKg));
      if (prev > 0) {
        const d = (recent - prev) / prev;
        if (d < -0.2) {
          push('warn', '볼륨', `근력 볼륨 ${U.fmt(d * 100, 0)}% 감소`,
            '최근 2주 총 볼륨이 그 전 2주보다 크게 줄었습니다. 의도한 디로드가 아니라면 세트 수를 복구하세요.');
        } else if (d > 0.35) {
          push('warn', '볼륨', `근력 볼륨 ${U.signed(d * 100, 0, '%')} 급증`,
            '주당 10% 이내 증가가 안전 구간입니다. 급증은 관절·건 부상의 가장 흔한 원인입니다.');
        } else if (d > 0.03) {
          push('ok', '볼륨', `근력 볼륨 ${U.signed(d * 100, 0, '%')} 점진 증가`, '점진적 과부하가 잘 걸리고 있습니다.');
        }
      }
    }

    /* 부위 밸런스 */
    const g8 = {};
    ws.slice(-4).forEach(x => {
      Object.keys(x.groups || {}).forEach(k => { g8[k] = (g8[k] || 0) + x.groups[k]; });
    });
    const push_ = (g8['가슴'] || 0) + (g8['어깨'] || 0);
    const pull_ = g8['등'] || 0;
    if (push_ + pull_ >= 20) {
      if (pull_ < push_ * 0.7) {
        push('warn', '밸런스', '밀기 대비 당기기 부족',
          `최근 4주 밀기 ${push_}세트 vs 당기기 ${pull_}세트. 어깨 건강과 자세를 위해 1:1에 가깝게 맞추세요.`);
      }
    }
    if ((g8['하체'] || 0) < (push_ + pull_) * 0.25 && push_ + pull_ >= 20) {
      push('warn', '밸런스', '하체 볼륨 부족',
        '3km 달리기와 행군 모두 하체 근지구력에 직결됩니다. 주 2회 스쿼트·런지 계열을 넣으세요.');
    }

    /* 스트릭 */
    const st = s.streak;
    if (st.current >= 3) {
      push('ok', '습관', `${st.current}일 연속 훈련 중`, `최장 기록은 ${st.best}일입니다. 흐름을 유지하세요.`);
    }

    const order = { bad: 0, warn: 1, ok: 2, info: 3 };
    return out.sort((a, b) => order[a.level] - order[b.level]);
  };

  /* ══════════════════════════════════════════════════════════════
     2. 다음 주 처방 (규칙기반)
     ══════════════════════════════════════════════════════════════ */

  C.prescription = function (state) {
    const s = Analytics.snapshot(state);
    const t = s.targets;
    const cur = {
      pushup: s.events.pushup.current,
      situp: s.events.situp.current,
      run3k: s.events.run3k.current
    };

    // 목표 페이스 (초/km)
    const goalPace = t.run3k / 3;
    const pace = sec => U.secToTime(sec) + '/km';
    const intervalPace = pace(goalPace - 12);
    const tempoPace = pace(goalPace + 22);
    const easyPace = pace(goalPace + 75);

    // 근지구력 세트 처방 — 최대 반복의 50~60%로 5세트 (GTG)
    const setFor = max => (max ? Math.max(5, Math.round(max * 0.55)) : null);
    const puSet = setFor(cur.pushup);
    const suSet = setFor(cur.situp);

    const rd = s.readiness;
    const deload = rd && rd.score < 55;
    const intensity = deload ? 0.7 : 1;
    const adj = n => (n ? Math.round(n * intensity) : null);

    const days = [
      {
        day: '월', focus: '상체 밀기 + 팔굽혀펴기',
        items: [
          '벤치프레스 4×6~8 (RPE 8)',
          '오버헤드프레스 3×8~10',
          '인클라인 덤벨프레스 3×10~12',
          '케이블 푸시다운 3×12~15',
          puSet ? `팔굽혀펴기 ${adj(puSet)}회 × 5세트 (세트간 90초)` : '팔굽혀펴기 최대반복 테스트 후 세트 설계'
        ]
      },
      {
        day: '화', focus: '러닝 인터벌 (VO2max)',
        items: [
          '워밍업 10분 조깅 + 드릴',
          `400m × ${deload ? 5 : 8}회 @ ${intervalPace} (레스트 90초 걷기)`,
          '쿨다운 10분',
          '코어: 플랭크 3×60초'
        ]
      },
      {
        day: '수', focus: '하체',
        items: [
          '백스쿼트 4×5~8 (RPE 8)',
          '루마니안 데드리프트 3×8~10',
          '워킹런지 3×20보',
          '레그컬 3×12',
          '카프레이즈 4×15'
        ]
      },
      {
        day: '목', focus: '템포런 + 윗몸일으키기',
        items: [
          `템포런 20~25분 @ ${tempoPace}`,
          suSet ? `윗몸일으키기 ${adj(suSet)}회 × 5세트 (세트간 60초)` : '윗몸일으키기 2분 최대반복 측정',
          '행잉 레그레이즈 3×12'
        ]
      },
      {
        day: '금', focus: '상체 당기기',
        items: [
          '풀업 4×최대반복 (부족하면 랫풀다운 4×8~10)',
          '바벨로우 4×8',
          '시티드 케이블로우 3×12',
          '바벨컬 3×10',
          '페이스풀 3×15'
        ]
      },
      {
        day: '토', focus: 'LSD + 서킷',
        items: [
          `가볍게 40~50분 @ ${easyPace}`,
          puSet ? `서킷: 팔굽 ${Math.round(adj(puSet) * 0.7)}회 + 윗몸 ${Math.round(adj(suSet || 20) * 0.7)}회 + 버피 10회 × 4라운드` : '서킷 4라운드'
        ]
      },
      { day: '일', focus: '완전 휴식 / 스트레칭', items: ['가벼운 산책 20~30분', '고관절·흉추 모빌리티 15분', '체중·체지방 측정 후 기록'] }
    ];

    const notes = [];
    if (deload) notes.push('⚠ 회복 준비도가 낮아 이번 주는 **디로드(볼륨 70%)** 로 자동 조정했습니다.');
    if (s.dday !== null && s.dday <= 21) notes.push('🎯 입대 3주 이내 — 근력 볼륨은 절반으로 줄이고 검정 3종목 실전 연습 비중을 높이세요.');
    if (s.nutrition.proteinG) notes.push(`🥩 하루 단백질 ${s.nutrition.proteinG}g · 칼로리 ${U.fmt(s.nutrition.kcal, 0)}kcal 목표.`);
    notes.push(`🏃 3km 목표 ${U.secToTime(t.run3k)} = 평균 ${pace(goalPace)} 유지.`);

    return { days, notes, deload, goalPace, intervalPace, tempoPace, easyPace };
  };

  /* ══════════════════════════════════════════════════════════════
     3. 로컬 리포트 (마크다운)
     ══════════════════════════════════════════════════════════════ */

  C.localReport = function (state) {
    const s = Analytics.snapshot(state);
    const ins = C.insights(state);
    const rx = C.prescription(state);
    const L = [];

    L.push('# 주간 트레이닝 리포트');
    L.push(`${U.fmtDateFull(U.todayISO())} 기준` +
      (s.dday !== null ? ` · 입대까지 **D-${s.dday}** (약 ${Math.floor(s.dday / 7)}주)` : ''));
    L.push('');

    L.push('## 1. 체력검정 현황');
    L.push('| 종목 | 현재 | 특급 기준 | 등급 | 입대 시점 예측 |');
    L.push('|---|---|---|---|---|');
    Object.keys(STD.EVENTS).forEach(k => {
      const e = s.events[k];
      L.push(`| ${STD.EVENTS[k].label} | ${STD.fmtValue(k, e.current)} | ${STD.fmtValue(k, e.target)} | ${STD.gradeLabel(e.grade)} | ${e.projected !== null && e.samples >= 2 ? STD.fmtValue(k, e.projected) + (e.willReach ? ' ✅' : ' ⚠️') : '—'} |`);
    });
    L.push('');
    if (s.overallProgress !== null) {
      L.push(`특급 기준 대비 종합 달성률 **${Math.round(s.overallProgress * 100)}%** · 종합 등급 **${STD.gradeLabel(s.overallGrade) || '측정 미완료'}**`);
      L.push('');
    }

    L.push('## 2. 체성분 · 린매스업');
    if (s.body) {
      L.push(`- 최근 측정(${U.fmtDateShort(s.body.date)}): 체중 **${U.fmt(s.body.weightKg, 1)}kg**` +
        (s.body.bodyFatPct !== null ? ` · 체지방률 **${U.fmt(s.body.bodyFatPct, 1)}%**` : '') +
        (s.body.lbm !== null ? ` · 제지방 **${U.fmt(s.body.lbm, 1)}kg**` : '') +
        (s.body.muscleKg !== null ? ` · 골격근량 **${U.fmt(s.body.muscleKg, 1)}kg**` : ''));
      if (s.weightRatePerWeek !== null) L.push(`- 체중 변화 속도: 주 **${U.signed(s.weightRatePerWeek, 2, 'kg')}**`);
      if (s.lbmRatePerWeek !== null) L.push(`- 제지방 변화 속도: 주 **${U.signed(s.lbmRatePerWeek, 2, 'kg')}**`);
      if (s.goalWeightKg) L.push(`- 목표 체중까지 ${U.signed(s.goalWeightKg - s.body.weightKg, 1, 'kg')}`);
    } else {
      L.push('- 체성분 기록이 없습니다. 신체·컨디션 탭에서 주 1회 같은 조건(기상 직후, 공복)으로 측정하세요.');
    }
    if (s.nutrition.proteinG) {
      L.push(`- 권장 섭취: 단백질 **${s.nutrition.proteinG}g** · 칼로리 **${U.fmt(s.nutrition.kcal, 0)}kcal** (유지 ${U.fmt(s.nutrition.tdee, 0)}kcal 기준 +10%)`);
    }
    L.push('');

    L.push('## 3. 최근 4주 훈련량');
    L.push('| 주 | 근력 세션 | 세트 | 볼륨(kg) | 유산소 | 거리(km) |');
    L.push('|---|---|---|---|---|---|');
    s.weeks.slice(-4).forEach(w => {
      L.push(`| ${w.week} | ${w.strengthSessions} | ${w.strengthSets} | ${U.fmt(w.volumeKg, 0)} | ${w.cardioSessions} | ${U.fmt(w.cardioKm, 1)} |`);
    });
    L.push('');
    if (s.readiness) {
      L.push(`회복 준비도 **${s.readiness.score}/100** — 수면 ${U.fmt(s.readiness.sleep, 1)}h · 피로 ${U.fmt(s.readiness.fatigue, 1)}/5 · 근육통 ${U.fmt(s.readiness.soreness, 1)}/5`);
      L.push('');
    }

    L.push('## 4. 진단');
    const icon = { bad: '🔴', warn: '🟡', ok: '🟢', info: '🔵' };
    ins.slice(0, 10).forEach(i => L.push(`- ${icon[i.level]} **${i.title}** — ${i.body}`));
    L.push('');

    L.push('## 5. 다음 주 처방');
    rx.notes.forEach(n => L.push(`- ${n}`));
    L.push('');
    rx.days.forEach(d => {
      L.push(`**${d.day} · ${d.focus}**`);
      d.items.forEach(it => L.push(`- ${it}`));
      L.push('');
    });

    L.push('---');
    L.push('_규칙기반 로컬 코치가 생성했습니다. 설정에서 Gemini API 키를 등록하면 서술형 심층 리포트로 업그레이드됩니다._');
    return L.join('\n');
  };

  /* ══════════════════════════════════════════════════════════════
     4. Gemini 연동
     ══════════════════════════════════════════════════════════════ */

  const SYSTEM_PROMPT = [
    '당신은 대한민국 군 체력검정(특급) 대비와 린매스업을 동시에 지도하는 최고 수준의 스트렝스&컨디셔닝 코치입니다.',
    '',
    '전문 영역: 근지구력(팔굽혀펴기·윗몸일으키기) 프로그래밍, 3km 달리기 페이스 전략, 동시성 훈련(concurrent training)의 간섭효과 관리,',
    '점진적 과부하, 린매스업을 위한 영양 설계, 피로·회복 관리.',
    '',
    '작성 원칙:',
    '1. 반드시 한국어로, 반말이 아닌 정중하고 간결한 문체로 씁니다.',
    '2. 제공된 JSON 데이터의 숫자만 근거로 삼습니다. 데이터에 없는 수치를 지어내지 않습니다. 없으면 "기록 없음"이라고 명시합니다.',
    '3. 일반론("꾸준히 하세요")을 금지합니다. 항상 이 사용자의 실제 수치를 인용해 구체적으로 말합니다.',
    '4. 남은 주차로 역산해 "주당 필요 개선량"을 계산하고, 현재 추세와 비교해 도달 가능 여부를 판정합니다.',
    '5. 근력 훈련과 유산소가 서로 간섭하지 않도록 배치 순서와 요일을 지정합니다.',
    '6. 마크다운으로 작성합니다. 표와 굵은 글씨를 적극 활용하되 코드블록은 쓰지 않습니다.',
    '7. 통증·부상·과훈련 신호가 보이면 훈련 강행 대신 감량과 전문가 상담을 권합니다. 의학적 진단은 하지 않습니다.',
    '8. 보충제·약물은 권하지 않습니다. 식품 기반 영양만 다룹니다.'
  ].join('\n');

  const REPORT_PROMPT = [
    '아래 JSON은 사용자의 실제 훈련 기록 요약입니다. 이를 바탕으로 주간 리포트를 작성하세요.',
    '',
    '반드시 다음 5개 섹션을 이 순서로 포함하세요:',
    '',
    '## 한 줄 총평',
    '이번 주 상태를 한 문장으로. 가장 중요한 하나의 문제 또는 성과를 짚습니다.',
    '',
    '## 특급 달성 로드맵',
    '세 종목 각각에 대해 [현재 → 특급 기준 → 남은 주차 기준 주당 필요 개선량 → 현재 추세로 도달 가능한지]를 표로 정리하고,',
    '가장 위험한 종목 하나를 지목해 왜 위험한지 설명하세요.',
    '',
    '## 린매스업 진단',
    '체중 변화 속도, 제지방 변화, 단백질·칼로리 섭취를 근거로 지금 증량 속도가 적절한지 판정하세요.',
    '체지방만 늘고 있으면 명확히 경고하세요.',
    '',
    '## 이번 주 문제점 3가지',
    '기록 데이터에서 실제로 관찰되는 문제만 우선순위 순으로. 각 항목에 근거 숫자를 반드시 붙이세요.',
    '',
    '## 다음 주 훈련 계획',
    '월~일 7일 계획을 표로. 각 날짜에 종목·세트×횟수·목표 페이스까지 구체적으로 적으세요.',
    '팔굽혀펴기/윗몸일으키기는 현재 최대 반복수를 기준으로 세트당 반복수를 계산해 제시하세요.',
    '달리기는 목표 3km 기록에서 역산한 구간별 페이스(초/km)를 명시하세요.',
    '',
    '분량은 900~1400자 내외로 밀도 있게 작성하세요.'
  ].join('\n');

  C.hasKey = function (state) {
    return !!(state.settings.geminiKey && state.settings.geminiKey.trim());
  };

  /** Gemini generateContent 호출 */
  C.callGemini = async function (state, userText, history) {
    const key = (state.settings.geminiKey || '').trim();
    if (!key) throw new Error('Gemini API 키가 없습니다. 설정 탭에서 등록하세요.');
    const model = state.settings.geminiModel || 'gemini-2.5-flash';
    const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(key)}`;

    const contents = [];
    (history || []).forEach(m => {
      contents.push({ role: m.role === 'ai' ? 'model' : 'user', parts: [{ text: m.text }] });
    });
    contents.push({ role: 'user', parts: [{ text: userText }] });

    const body = {
      system_instruction: { parts: [{ text: SYSTEM_PROMPT }] },
      contents,
      generationConfig: {
        temperature: 0.65,
        topP: 0.95,
        maxOutputTokens: 4096
      },
      safetySettings: []
    };
    // 2.5 flash 계열은 사고 토큰이 출력 예산을 잠식해 빈 응답이 나올 수 있어 비활성화
    if (/2\.5-flash/.test(model)) {
      body.generationConfig.thinkingConfig = { thinkingBudget: 0 };
    }

    let res;
    try {
      res = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body)
      });
    } catch (e) {
      throw new Error('네트워크 오류입니다. 인터넷 연결을 확인하세요.');
    }

    if (!res.ok) {
      let detail = '';
      try {
        const j = await res.json();
        detail = (j.error && j.error.message) || '';
      } catch (e) { /* noop */ }
      if (res.status === 400 && /API key/i.test(detail)) throw new Error('API 키가 올바르지 않습니다.');
      if (res.status === 403) throw new Error('API 키 권한이 없습니다. Google AI Studio에서 키를 다시 확인하세요.');
      if (res.status === 429) throw new Error('무료 사용량 한도에 도달했습니다. 잠시 후 다시 시도하세요.');
      if (res.status === 404) throw new Error(`모델 "${model}" 을 찾을 수 없습니다. 설정에서 다른 모델을 선택하세요.`);
      throw new Error(`Gemini 오류 ${res.status}${detail ? ' — ' + detail : ''}`);
    }

    const data = await res.json();
    const cand = data.candidates && data.candidates[0];
    if (!cand) {
      const blocked = data.promptFeedback && data.promptFeedback.blockReason;
      throw new Error(blocked ? `요청이 차단되었습니다 (${blocked})` : '응답이 비어 있습니다.');
    }
    const text = (cand.content && cand.content.parts || [])
      .map(p => p.text || '').join('').trim();
    if (!text) throw new Error('응답이 비어 있습니다. 모델을 바꾸거나 다시 시도하세요.');
    return text;
  };

  /** AI 심층 리포트 */
  C.aiReport = async function (state) {
    const snap = Analytics.snapshot(state);
    const payload = JSON.stringify(compact(snap), null, 1);
    const prompt = REPORT_PROMPT + '\n\n```json\n' + payload + '\n```';
    return C.callGemini(state, prompt);
  };

  /** 자유 질문 */
  C.ask = async function (state, question, history) {
    const snap = Analytics.snapshot(state);
    const payload = JSON.stringify(compact(snap), null, 1);
    const prompt = [
      '아래는 사용자의 현재 훈련 데이터입니다. 이 수치를 근거로 질문에 답하세요.',
      '질문이 데이터와 무관한 일반 운동/영양 질문이면 데이터를 억지로 끌어오지 말고 정확히 답하되,',
      '이 사용자의 목표(군 체력검정 특급 + 린매스업)에 맞게 조정해 설명하세요.',
      '답변은 400자 내외로 간결하게, 마크다운으로 작성하세요.',
      '',
      '```json',
      payload,
      '```',
      '',
      '질문: ' + question
    ].join('\n');
    return C.callGemini(state, prompt, history);
  };

  /** 프롬프트 토큰 절약을 위해 null 필드 제거 */
  function compact(obj) {
    if (Array.isArray(obj)) return obj.map(compact);
    if (obj && typeof obj === 'object') {
      const out = {};
      Object.keys(obj).forEach(k => {
        const v = compact(obj[k]);
        if (v === null || v === undefined) return;
        if (typeof v === 'object' && !Array.isArray(v) && Object.keys(v).length === 0) return;
        out[k] = v;
      });
      return out;
    }
    return obj;
  }

  /** 리포트 생성 진입점 — 키가 있으면 AI, 없으면 로컬. 실패 시 로컬로 폴백. */
  C.generateReport = async function (state) {
    if (state.settings.aiEnabled && C.hasKey(state)) {
      try {
        const text = await C.aiReport(state);
        return { text, source: 'gemini' };
      } catch (e) {
        return {
          text: '> ⚠️ AI 리포트 생성에 실패해 로컬 코치 리포트로 대체했습니다: ' + e.message + '\n\n' + C.localReport(state),
          source: 'local',
          error: e.message
        };
      }
    }
    return { text: C.localReport(state), source: 'local' };
  };

  C.SYSTEM_PROMPT = SYSTEM_PROMPT;
  global.Coach = C;
})(window);
