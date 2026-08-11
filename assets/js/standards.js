/* ==========================================================================
   standards.js — 체력검정 등급 기준 & 판정
   ⚠ 기본값은 육군 체력검정(남군) 공개 기준을 참고한 값입니다.
     부대/연도별로 달라질 수 있으므로 설정 화면에서 직접 수정할 수 있습니다.
   ========================================================================== */
(function (global) {
  'use strict';

  const GRADES = ['special', 'g1', 'g2', 'g3'];

  const GRADE_LABEL = {
    special: '특급',
    g1: '1급',
    g2: '2급',
    g3: '3급',
    fail: '불합격'
  };

  const GRADE_CLASS = {
    special: 'g-special', g1: 'g-1', g2: 'g-2', g3: 'g-3', fail: 'g-fail'
  };

  const EVENTS = {
    pushup: { key: 'pushup', label: '팔굽혀펴기', unit: '회', sub: '2분', higherBetter: true },
    situp:  { key: 'situp',  label: '윗몸일으키기', unit: '회', sub: '2분', higherBetter: true },
    run3k:  { key: 'run3k',  label: '3km 달리기', unit: '',   sub: '기록', higherBetter: false }
  };

  /* 연령대별 기준. run3k 값은 "초" 단위(상한). */
  const DEFAULT_TABLE = {
    male: [
      {
        id: 'm21', label: '21세 이하', maxAge: 21,
        pushup: { special: 72, g1: 64, g2: 56, g3: 48 },
        situp:  { special: 86, g1: 78, g2: 70, g3: 62 },
        run3k:  { special: 750, g1: 812, g2: 874, g3: 936 }   // 12:30 / 13:32 / 14:34 / 15:36
      },
      {
        id: 'm26', label: '22~26세', maxAge: 26,
        pushup: { special: 68, g1: 60, g2: 52, g3: 44 },
        situp:  { special: 82, g1: 74, g2: 66, g3: 58 },
        run3k:  { special: 762, g1: 824, g2: 886, g3: 948 }   // 12:42 / 13:44 / 14:46 / 15:48
      },
      {
        id: 'm31', label: '27~31세', maxAge: 31,
        pushup: { special: 64, g1: 56, g2: 48, g3: 40 },
        situp:  { special: 78, g1: 70, g2: 62, g3: 54 },
        run3k:  { special: 774, g1: 836, g2: 898, g3: 960 }   // 12:54 / 13:56 / 14:58 / 16:00
      },
      {
        id: 'm36', label: '32~36세', maxAge: 36,
        pushup: { special: 60, g1: 52, g2: 44, g3: 36 },
        situp:  { special: 74, g1: 66, g2: 58, g3: 50 },
        run3k:  { special: 786, g1: 848, g2: 910, g3: 972 }   // 13:06 / 14:08 / 15:10 / 16:12
      },
      {
        id: 'm99', label: '37세 이상', maxAge: 999,
        pushup: { special: 56, g1: 48, g2: 40, g3: 32 },
        situp:  { special: 70, g1: 62, g2: 54, g3: 46 },
        run3k:  { special: 798, g1: 860, g2: 922, g3: 984 }   // 13:18 / 14:20 / 15:22 / 16:24
      }
    ]
  };

  const S = {};
  S.GRADES = GRADES;
  S.GRADE_LABEL = GRADE_LABEL;
  S.GRADE_CLASS = GRADE_CLASS;
  S.EVENTS = EVENTS;
  S.DEFAULT_TABLE = DEFAULT_TABLE;

  S.defaultBrackets = function () {
    return JSON.parse(JSON.stringify(DEFAULT_TABLE.male));
  };

  /** 나이 → 해당 연령 구간 */
  S.bracketFor = function (brackets, age) {
    const list = brackets && brackets.length ? brackets : S.defaultBrackets();
    const a = (age === null || age === undefined || isNaN(age)) ? 20 : age;
    return list.find(b => a <= b.maxAge) || list[list.length - 1];
  };

  /** 기록 → 등급 키 */
  S.gradeOf = function (eventKey, value, bracket) {
    if (value === null || value === undefined || isNaN(value) || !bracket) return null;
    const t = bracket[eventKey];
    if (!t) return null;
    const higher = EVENTS[eventKey].higherBetter;
    for (const g of GRADES) {
      if (higher ? value >= t[g] : value <= t[g]) return g;
    }
    return 'fail';
  };

  S.gradeLabel = g => GRADE_LABEL[g] || '기록 없음';
  S.gradeClass = g => GRADE_CLASS[g] || 'neutral';

  /**
   * 특급 기준 대비 달성률(0~1).
   * 달리기는 시간이므로 "기준 / 기록"으로 계산 (기록이 짧을수록 1에 가까움).
   * 3급 미만 구간에서도 완만하게 떨어지도록 하한을 두지 않고 0에서 클램프.
   */
  S.progressToSpecial = function (eventKey, value, bracket) {
    if (value === null || value === undefined || isNaN(value) || !bracket) return null;
    const target = bracket[eventKey].special;
    if (EVENTS[eventKey].higherBetter) {
      return Math.max(0, Math.min(1, value / target));
    }
    if (value <= 0) return null;
    return Math.max(0, Math.min(1, target / value));
  };

  /** 세 종목 평균 달성률 (기록 있는 종목만) */
  S.overallProgress = function (record, bracket) {
    const parts = [];
    Object.keys(EVENTS).forEach(k => {
      const p = S.progressToSpecial(k, record ? record[k] : null, bracket);
      if (p !== null) parts.push(p);
    });
    if (!parts.length) return null;
    return parts.reduce((a, b) => a + b, 0) / parts.length;
  };

  /** 전체 등급 = 세 종목 중 가장 낮은 등급 */
  S.overallGrade = function (record, bracket) {
    const gs = Object.keys(EVENTS)
      .map(k => S.gradeOf(k, record ? record[k] : null, bracket))
      .filter(Boolean);
    if (gs.length < 3) return null;
    const order = GRADES.concat('fail');
    return gs.reduce((worst, g) => (order.indexOf(g) > order.indexOf(worst) ? g : worst), 'special');
  };

  /** 값 표시 포맷 */
  S.fmtValue = function (eventKey, value) {
    if (value === null || value === undefined || isNaN(value)) return '—';
    if (eventKey === 'run3k') return U.secToTime(value);
    return Math.round(value) + '회';
  };

  /** 목표 3km 페이스 (초/km) */
  S.runPacePerKm = sec3k => (sec3k ? sec3k / 3 : null);

  global.STD = S;
})(window);
