/* ==========================================================================
   analytics.js — 파생 지표 계산 (진행률 / 추세 / 주간 요약 / 예측 / 배지)
   ========================================================================== */
(function (global) {
  'use strict';

  const A = {};

  /* ── 기본 헬퍼 ─────────────────────────────────────────────────── */
  const byDateAsc = (a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0);
  const inRange = (d, from, to) => (!from || d >= from) && (!to || d <= to);

  A.sinceISO = function (days) {
    return U.addDays(U.todayISO(), -days);
  };

  /* ── 세션 볼륨 ─────────────────────────────────────────────────── */
  /** 1세트 볼륨 = 무게 × 횟수 (자중이면 체중 추정치 사용) */
  A.setVolume = function (set, bodyWeight) {
    const reps = U.num(set.r, 0) || 0;
    const w = U.num(set.w, 0) || 0;
    const eff = w > 0 ? w : (bodyWeight ? bodyWeight * 0.65 : 0);
    return eff * reps;
  };

  A.workoutVolume = function (w, bodyWeight) {
    return U.sum((w.sets || []).map(s => A.setVolume(s, bodyWeight)));
  };

  A.workoutReps = function (w) {
    return U.sum((w.sets || []).map(s => U.num(s.r, 0) || 0));
  };

  /** Epley 1RM 추정 */
  A.e1rm = function (weight, reps) {
    const w = U.num(weight), r = U.num(reps);
    if (!w || !r || r < 1) return null;
    if (r === 1) return w;
    return w * (1 + r / 30);
  };

  A.bestE1rm = function (workout) {
    let best = null;
    (workout.sets || []).forEach(s => {
      const e = A.e1rm(s.w, s.r);
      if (e !== null && (best === null || e > best)) best = e;
    });
    return best;
  };

  /* ── 신체 ──────────────────────────────────────────────────────── */
  A.leanMass = function (entry) {
    if (!entry) return null;
    const w = U.num(entry.weightKg);
    if (!w) return null;
    if (entry.muscleKg) return null; // 골격근량은 별도 지표
    const bf = U.num(entry.bodyFatPct);
    if (bf === null) return null;
    return w * (1 - bf / 100);
  };

  /** 제지방량 — 골격근량이 아닌 체지방률 기반 */
  A.lbm = function (entry) {
    const w = U.num(entry && entry.weightKg);
    const bf = U.num(entry && entry.bodyFatPct);
    if (!w || bf === null) return null;
    return w * (1 - bf / 100);
  };

  A.latestBody = function (state) {
    const list = state.body.slice().sort(byDateAsc);
    return U.last(list);
  };

  A.bodySeries = function (state, days) {
    const from = days ? A.sinceISO(days) : null;
    return state.body.filter(b => inRange(b.date, from, null)).sort(byDateAsc);
  };

  /** 최근 n일 체중 변화 속도 (kg/주) */
  A.weightRate = function (state, days) {
    const list = A.bodySeries(state, days || 42).filter(b => U.num(b.weightKg) !== null);
    if (list.length < 2) return null;
    const base = U.parseISO(list[0].date).getTime();
    const reg = U.linreg(list.map(b => ({
      x: (U.parseISO(b.date).getTime() - base) / 86400000,
      y: U.num(b.weightKg)
    })));
    return reg ? reg.slope * 7 : null;
  };

  A.lbmRate = function (state, days) {
    const list = A.bodySeries(state, days || 56).filter(b => A.lbm(b) !== null);
    if (list.length < 2) return null;
    const base = U.parseISO(list[0].date).getTime();
    const reg = U.linreg(list.map(b => ({
      x: (U.parseISO(b.date).getTime() - base) / 86400000,
      y: A.lbm(b)
    })));
    return reg ? reg.slope * 7 : null;
  };

  /* ── 체력검정 ──────────────────────────────────────────────────── */
  /** 종목별 최신 기록 (같은 날 여러 건이면 마지막 값) */
  A.currentTest = function (state) {
    const out = { pushup: null, situp: null, run3k: null, dates: {} };
    state.tests.slice().sort(byDateAsc).forEach(t => {
      ['pushup', 'situp', 'run3k'].forEach(k => {
        const v = U.num(t[k]);
        if (v !== null) { out[k] = v; out.dates[k] = t.date; }
      });
    });
    return out;
  };

  /** 종목별 개인 최고 */
  A.bestTest = function (state) {
    const out = { pushup: null, situp: null, run3k: null };
    state.tests.forEach(t => {
      ['pushup', 'situp'].forEach(k => {
        const v = U.num(t[k]);
        if (v !== null && (out[k] === null || v > out[k])) out[k] = v;
      });
      const r = U.num(t.run3k);
      if (r !== null && (out.run3k === null || r < out.run3k)) out.run3k = r;
    });
    return out;
  };

  A.testSeries = function (state, key) {
    return state.tests
      .filter(t => U.num(t[key]) !== null)
      .sort(byDateAsc)
      .map(t => ({ date: t.date, value: U.num(t[key]) }));
  };

  /**
   * 종목별 추세 + 입대일 예측
   * → { slopePerWeek, projected, willReach, needPerWeek, weeksLeft }
   */
  A.projectEvent = function (state, key) {
    const targets = Store.targets();
    const target = targets[key];
    const series = A.testSeries(state, key);
    const enlist = state.profile.enlistDate;
    const weeksLeft = enlist ? Math.max(0, (U.daysBetween(U.todayISO(), enlist) || 0) / 7) : null;
    const higher = STD.EVENTS[key].higherBetter;

    if (!series.length) {
      return { current: null, target, slopePerWeek: null, projected: null, willReach: null, needPerWeek: null, weeksLeft, samples: 0 };
    }

    const current = U.last(series).value;
    let slopePerWeek = null;

    if (series.length >= 2) {
      const base = U.parseISO(series[0].date).getTime();
      const reg = U.linreg(series.map(s => ({
        x: (U.parseISO(s.date).getTime() - base) / 86400000,
        y: s.value
      })));
      if (reg) slopePerWeek = reg.slope * 7;
    }

    let projected = current;
    if (slopePerWeek !== null && weeksLeft !== null) projected = current + slopePerWeek * weeksLeft;

    const gap = higher ? target - current : current - target;
    const needPerWeek = (weeksLeft && weeksLeft > 0 && gap > 0) ? gap / weeksLeft : (gap > 0 ? null : 0);
    const willReach = projected === null ? null : (higher ? projected >= target : projected <= target);

    return { current, target, slopePerWeek, projected, willReach, needPerWeek, weeksLeft, samples: series.length, gap };
  };

  /* ── 주간 요약 ─────────────────────────────────────────────────── */
  /** 최근 n주 (월요일 시작) 요약 배열 — 과거 → 현재 */
  A.weeklySummaries = function (state, weeks) {
    weeks = weeks || 8;
    const bw = (A.latestBody(state) || {}).weightKg || null;
    const thisWeek = U.weekStart(U.todayISO());
    const out = [];

    for (let i = weeks - 1; i >= 0; i--) {
      const start = U.addDays(thisWeek, -7 * i);
      const end = U.addDays(start, 6);
      const ws = state.workouts.filter(w => inRange(w.date, start, end));
      const cs = state.cardio.filter(c => inRange(c.date, start, end));
      const ck = state.checkins.filter(c => inRange(c.date, start, end));

      const groups = {};
      ws.forEach(w => {
        const g = w.group || '기타';
        groups[g] = (groups[g] || 0) + (w.sets || []).length;
      });

      out.push({
        start, end,
        label: U.fmtDateShort(start),
        strengthSessions: new Set(ws.map(w => w.date)).size,
        strengthSets: U.sum(ws.map(w => (w.sets || []).length)),
        volume: U.sum(ws.map(w => A.workoutVolume(w, bw))),
        reps: U.sum(ws.map(A.workoutReps)),
        groups,
        cardioSessions: new Set(cs.map(c => c.date)).size,
        cardioKm: U.sum(cs.map(c => U.num(c.km, 0) || 0)),
        cardioSec: U.sum(cs.map(c => U.num(c.sec, 0) || 0)),
        sleepAvg: U.mean(ck.map(c => U.num(c.sleepH)).filter(v => v !== null)),
        fatigueAvg: U.mean(ck.map(c => U.num(c.fatigue)).filter(v => v !== null)),
        proteinAvg: U.mean(ck.map(c => U.num(c.proteinG)).filter(v => v !== null)),
        kcalAvg: U.mean(ck.map(c => U.num(c.kcal)).filter(v => v !== null))
      });
    }
    return out;
  };

  A.thisWeek = function (state) {
    const all = A.weeklySummaries(state, 1);
    return all[all.length - 1];
  };

  /* ── 스트릭 ────────────────────────────────────────────────────── */
  A.activeDates = function (state) {
    const s = new Set();
    state.workouts.forEach(w => s.add(w.date));
    state.cardio.forEach(c => s.add(c.date));
    return s;
  };

  A.streak = function (state) {
    const dates = A.activeDates(state);
    let cur = 0, d = U.todayISO();
    if (!dates.has(d)) d = U.addDays(d, -1); // 오늘 아직 안 했으면 어제부터
    while (dates.has(d)) { cur++; d = U.addDays(d, -1); }

    // 최장 스트릭
    const sorted = Array.from(dates).sort();
    let best = 0, run = 0, prev = null;
    sorted.forEach(x => {
      run = (prev && U.daysBetween(prev, x) === 1) ? run + 1 : 1;
      best = Math.max(best, run);
      prev = x;
    });
    return { current: cur, best, totalDays: dates.size };
  };

  /* ── 영양 목표 자동 계산 ───────────────────────────────────────── */
  /** 린매스업 기준: 단백질 1.8g/kg, 유지칼로리 +10% */
  A.nutritionTargets = function (state) {
    const body = A.latestBody(state);
    const w = U.num(body && body.weightKg) || U.num(state.goals.weightKg);
    if (!w) return { proteinG: null, kcal: null, basis: null };

    const h = U.num(state.profile.heightCm);
    const age = Store.age() || 20;
    const male = state.profile.gender !== 'female';
    // Mifflin-St Jeor
    const bmr = h ? (10 * w + 6.25 * h - 5 * age + (male ? 5 : -161)) : (male ? 24 * w : 22 * w);
    const weeklySessions = (state.goals.weeklyStrength || 0) + (state.goals.weeklyCardio || 0);
    const act = weeklySessions >= 6 ? 1.725 : weeklySessions >= 4 ? 1.55 : weeklySessions >= 2 ? 1.375 : 1.2;
    const tdee = bmr * act;
    return {
      proteinG: Math.round(w * 1.8),
      kcal: Math.round(tdee * 1.10 / 10) * 10,
      tdee: Math.round(tdee),
      basis: `체중 ${U.fmt(w, 1)}kg · 활동계수 ${act}`
    };
  };

  /* ── 회복/준비도 ───────────────────────────────────────────────── */
  /** 최근 7일 체크인 기반 0~100 */
  A.readiness = function (state) {
    const from = A.sinceISO(6);
    const ck = state.checkins.filter(c => c.date >= from);
    if (!ck.length) return null;
    const sleep = U.mean(ck.map(c => U.num(c.sleepH)).filter(v => v !== null));
    const fat = U.mean(ck.map(c => U.num(c.fatigue)).filter(v => v !== null));
    const sore = U.mean(ck.map(c => U.num(c.soreness)).filter(v => v !== null));
    const mood = U.mean(ck.map(c => U.num(c.mood)).filter(v => v !== null));

    let score = 0, parts = 0;
    if (sleep !== null) { score += U.clamp(sleep / 8, 0, 1) * 100; parts++; }
    if (fat !== null) { score += (1 - (fat - 1) / 4) * 100; parts++; }
    if (sore !== null) { score += (1 - (sore - 1) / 4) * 100; parts++; }
    if (mood !== null) { score += ((mood - 1) / 4) * 100; parts++; }
    if (!parts) return null;
    return { score: Math.round(score / parts), sleep, fatigue: fat, soreness: sore, mood, samples: ck.length };
  };

  /* ── 종합 스냅샷 (AI 컨텍스트 & 대시보드 공용) ─────────────────── */
  A.snapshot = function (state) {
    const bracket = Store.bracket();
    const targets = Store.targets();
    const cur = A.currentTest(state);
    const best = A.bestTest(state);
    const body = A.latestBody(state);
    const weeks = A.weeklySummaries(state, 8);
    const nut = A.nutritionTargets(state);
    const rd = A.readiness(state);
    const st = A.streak(state);
    const dday = state.profile.enlistDate ? U.daysBetween(U.todayISO(), state.profile.enlistDate) : null;

    const events = {};
    Object.keys(STD.EVENTS).forEach(k => {
      const p = A.projectEvent(state, k);
      events[k] = Object.assign(p, {
        grade: STD.gradeOf(k, cur[k], bracket),
        progress: STD.progressToSpecial(k, cur[k], bracket),
        best: best[k],
        lastDate: cur.dates[k] || null
      });
    });

    const progresses = Object.values(events).map(e => e.progress).filter(v => v !== null);
    const overall = progresses.length ? progresses.reduce((a, b) => a + b, 0) / progresses.length : null;

    return {
      dday,
      enlistDate: state.profile.enlistDate || null,
      age: Store.age(),
      bracket: { label: bracket.label, pushup: bracket.pushup, situp: bracket.situp, run3k: bracket.run3k },
      targetGrade: state.goals.targetGrade,
      targets,
      events,
      overallProgress: overall,
      overallGrade: STD.overallGrade(cur, bracket),
      body: body ? {
        date: body.date,
        weightKg: U.num(body.weightKg),
        bodyFatPct: U.num(body.bodyFatPct),
        muscleKg: U.num(body.muscleKg),
        lbm: U.round(A.lbm(body), 1)
      } : null,
      weightRatePerWeek: U.round(A.weightRate(state), 2),
      lbmRatePerWeek: U.round(A.lbmRate(state), 2),
      goalWeightKg: U.num(state.goals.weightKg),
      goalBodyFatPct: U.num(state.goals.bodyFatPct),
      nutrition: nut,
      readiness: rd,
      streak: st,
      weeks: weeks.map(w => ({
        week: w.label,
        strengthSessions: w.strengthSessions,
        strengthSets: w.strengthSets,
        volumeKg: Math.round(w.volume),
        groups: w.groups,
        cardioSessions: w.cardioSessions,
        cardioKm: U.round(w.cardioKm, 1),
        cardioMin: Math.round(w.cardioSec / 60),
        sleepAvg: U.round(w.sleepAvg, 1),
        fatigueAvg: U.round(w.fatigueAvg, 1),
        proteinAvg: w.proteinAvg ? Math.round(w.proteinAvg) : null
      })),
      weeklyGoals: {
        strength: state.goals.weeklyStrength,
        cardio: state.goals.weeklyCardio,
        cardioKm: state.goals.weeklyCardioKm
      },
      counts: {
        workouts: state.workouts.length,
        cardio: state.cardio.length,
        tests: state.tests.length,
        body: state.body.length
      }
    };
  };

  /* ── 배지 ──────────────────────────────────────────────────────── */
  A.badges = function (state) {
    const snap = A.snapshot(state);
    const st = snap.streak;
    const wk = A.thisWeek(state);
    const totalKm = U.sum(state.cardio.map(c => U.num(c.km, 0) || 0));
    const totalSets = U.sum(state.workouts.map(w => (w.sets || []).length));

    const defs = [
      { icon: '🔥', name: '7일 연속', ok: st.current >= 7 || st.best >= 7 },
      { icon: '⚡', name: '30일 연속', ok: st.best >= 30 },
      { icon: '🏃', name: '누적 100km', ok: totalKm >= 100 },
      { icon: '🏋️', name: '1,000세트', ok: totalSets >= 1000 },
      { icon: '💪', name: '팔굽 특급', ok: snap.events.pushup.grade === 'special' },
      { icon: '🧱', name: '윗몸 특급', ok: snap.events.situp.grade === 'special' },
      { icon: '🥇', name: '3km 특급', ok: snap.events.run3k.grade === 'special' },
      { icon: '🎖️', name: '전종목 특급', ok: snap.overallGrade === 'special' },
      { icon: '📈', name: '린매스 +2kg', ok: (() => {
          const list = state.body.filter(b => A.lbm(b) !== null).sort(byDateAsc);
          if (list.length < 2) return false;
          return A.lbm(U.last(list)) - A.lbm(list[0]) >= 2;
        })() },
      { icon: '📓', name: '기록 100회', ok: state.workouts.length + state.cardio.length >= 100 },
      { icon: '🌙', name: '수면 7h 주간', ok: !!(wk && wk.sleepAvg && wk.sleepAvg >= 7) },
      { icon: '🥩', name: '단백질 달성', ok: !!(wk && wk.proteinAvg && snap.nutrition.proteinG && wk.proteinAvg >= snap.nutrition.proteinG) }
    ];
    return defs;
  };

  global.Analytics = A;
})(window);
