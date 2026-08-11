/* ==========================================================================
   store.js — 상태 + localStorage 영속화
   ========================================================================== */
(function (global) {
  'use strict';

  const KEY = 'claude-health/v1';
  const SCHEMA = 1;

  const EXERCISES = [
    // name, group, 자중 여부
    ['벤치프레스', '가슴', false], ['인클라인 덤벨프레스', '가슴', false], ['체스트 플라이', '가슴', false],
    ['푸시업', '가슴', true], ['딥스', '가슴', true],
    ['풀업', '등', true], ['랫풀다운', '등', false], ['바벨로우', '등', false],
    ['시티드 케이블로우', '등', false], ['데드리프트', '등', false],
    ['오버헤드프레스', '어깨', false], ['사이드 레터럴레이즈', '어깨', false], ['페이스풀', '어깨', false],
    ['백스쿼트', '하체', false], ['프론트스쿼트', '하체', false], ['레그프레스', '하체', false],
    ['루마니안 데드리프트', '하체', false], ['런지', '하체', false], ['레그컬', '하체', false],
    ['레그 익스텐션', '하체', false], ['카프레이즈', '하체', false],
    ['바벨컬', '팔', false], ['덤벨컬', '팔', false], ['케이블 푸시다운', '팔', false],
    ['윗몸일으키기', '코어', true], ['행잉 레그레이즈', '코어', true], ['플랭크', '코어', true],
    ['러시안 트위스트', '코어', true]
  ].map(([name, group, bw]) => ({ name, group, bw }));

  const CARDIO_MODES = [
    { key: 'run', label: '러닝(야외)', dist: true },
    { key: 'treadmill', label: '트레드밀', dist: true },
    { key: 'interval', label: '인터벌', dist: true },
    { key: 'ruck', label: '군장/행군', dist: true },
    { key: 'bike', label: '사이클', dist: true },
    { key: 'row', label: '로잉', dist: true },
    { key: 'swim', label: '수영', dist: true },
    { key: 'jumprope', label: '줄넘기', dist: false },
    { key: 'hike', label: '등산', dist: true },
    { key: 'other', label: '기타', dist: false }
  ];

  function defaults() {
    return {
      schema: SCHEMA,
      profile: {
        name: '',
        gender: 'male',
        birthDate: '',
        heightCm: null,
        enlistDate: '',
        startDate: U.todayISO(),
        branch: '육군'
      },
      goals: {
        targetGrade: 'special',
        useCustomTargets: false,
        pushup: null, situp: null, run3k: null,
        weightKg: null,
        bodyFatPct: null,
        leanMassKg: null,
        proteinG: null,
        kcal: null,
        weeklyStrength: 4,
        weeklyCardio: 3,
        weeklyCardioKm: 20
      },
      brackets: STD.defaultBrackets(),
      workouts: [],   // {id,date,name,group,sets:[{w,r,rpe}],note}
      cardio: [],     // {id,date,mode,km,sec,hr,note}
      tests: [],      // {id,date,pushup,situp,run3k,note}
      body: [],       // {id,date,weightKg,bodyFatPct,muscleKg,note}
      checkins: [],   // {id,date,sleepH,fatigue,soreness,mood,proteinG,kcal,note}
      reports: [],    // {id,date,range,title,text,source}
      chat: [],       // {role,text,ts}
      settings: {
        theme: 'dark',
        aiProvider: 'gemini',
        geminiKey: '',
        geminiModel: 'gemini-2.5-flash',
        aiEnabled: true,
        lastRoute: 'dashboard'
      }
    };
  }

  function merge(base, patch) {
    if (!patch || typeof patch !== 'object') return base;
    const out = Array.isArray(base) ? base.slice() : Object.assign({}, base);
    for (const k in patch) {
      const pv = patch[k];
      if (pv && typeof pv === 'object' && !Array.isArray(pv) && base && typeof base[k] === 'object' && !Array.isArray(base[k])) {
        out[k] = merge(base[k], pv);
      } else if (pv !== undefined) {
        out[k] = pv;
      }
    }
    return out;
  }

  const listeners = [];
  let state = defaults();

  function load() {
    try {
      const raw = localStorage.getItem(KEY);
      if (raw) state = merge(defaults(), JSON.parse(raw));
    } catch (e) {
      console.warn('저장된 데이터를 읽지 못했습니다:', e);
    }
    if (!state.brackets || !state.brackets.length) state.brackets = STD.defaultBrackets();
    return state;
  }

  const persist = U.debounce(function () {
    try {
      localStorage.setItem(KEY, JSON.stringify(state));
    } catch (e) {
      console.error('저장 실패', e);
      if (global.App && App.toast) App.toast('저장 공간이 부족합니다', 'bad');
    }
  }, 180);

  function emit() {
    listeners.forEach(fn => { try { fn(state); } catch (e) { console.error(e); } });
  }

  const Store = {
    EXERCISES,
    CARDIO_MODES,
    KEY,

    get state() { return state; },

    init: load,

    subscribe(fn) { listeners.push(fn); return () => listeners.splice(listeners.indexOf(fn), 1); },

    /** 변경 후 저장 + 리렌더 트리거 */
    commit(mutator, opts) {
      if (typeof mutator === 'function') mutator(state);
      persist();
      if (!opts || opts.silent !== true) emit();
    },

    /** 컬렉션 추가 (날짜 내림차순 유지) */
    add(collection, item) {
      Store.commit(s => {
        item.id = item.id || U.uid();
        s[collection].push(item);
        s[collection].sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : 0));
      });
      return item;
    },

    update(collection, id, patch) {
      Store.commit(s => {
        const i = s[collection].findIndex(x => x.id === id);
        if (i >= 0) s[collection][i] = merge(s[collection][i], patch);
        s[collection].sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : 0));
      });
    },

    remove(collection, id) {
      Store.commit(s => {
        const i = s[collection].findIndex(x => x.id === id);
        if (i >= 0) s[collection].splice(i, 1);
      });
    },

    find(collection, id) {
      return state[collection].find(x => x.id === id) || null;
    },

    /** 나이 (생년월일 없으면 null) */
    age(refISO) {
      return U.ageFrom(state.profile.birthDate, refISO);
    },

    /** 현재 적용 연령 구간 */
    bracket(refISO) {
      return STD.bracketFor(state.brackets, Store.age(refISO));
    },

    /** 실제 목표치 (커스텀 목표 우선, 없으면 등급 기준) */
    targets() {
      const b = Store.bracket();
      const g = state.goals;
      const base = g.targetGrade === 'custom' ? 'special' : g.targetGrade;
      const t = {
        pushup: b.pushup[base],
        situp: b.situp[base],
        run3k: b.run3k[base]
      };
      if (g.useCustomTargets) {
        if (g.pushup) t.pushup = g.pushup;
        if (g.situp) t.situp = g.situp;
        if (g.run3k) t.run3k = g.run3k;
      }
      return t;
    },

    exportJSON() {
      return JSON.stringify(state, null, 2);
    },

    importJSON(text) {
      const parsed = JSON.parse(text);
      if (!parsed || typeof parsed !== 'object') throw new Error('형식이 올바르지 않습니다');
      state = merge(defaults(), parsed);
      persist();
      emit();
    },

    reset() {
      state = defaults();
      try { localStorage.removeItem(KEY); } catch (e) { /* noop */ }
      emit();
    }
  };

  global.Store = Store;
})(window);
