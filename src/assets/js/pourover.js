// ドリップレシピ＆タイマー（CSP完全準拠: インラインイベント・インラインstyle・危険なinnerHTML不使用）
(function () {
  'use strict';

  var app = document.getElementById('po-app');
  var dialog = document.getElementById('po-dialog');
  var form = document.querySelector('[data-po-form]');
  if (!app || !dialog || !form) return;

  var STORAGE_KEY = 'coffeemap_pourover_v1';
  var DEFAULT_STEPS = [
    { id: 1, name: '蒸らし', water: 30, time: 30, description: '全体にお湯を注ぎガスを抜く' },
    { id: 2, name: 'ステップ1', water: 90, time: 30, description: '' },
    { id: 3, name: 'ステップ2', water: 120, time: 45, description: '' },
  ];

  // ─── Audio Engine ───────────────────────────
  var audioCtx = null;
  function resumeAudio() {
    try {
      var AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return;
      if (!audioCtx) audioCtx = new AC();
      if (audioCtx.state === 'suspended') audioCtx.resume().catch(function () {});
    } catch (_) {}
  }
  function beep(freq, dur, vol) {
    if (!audioCtx || vol <= 0) return;
    try {
      if (audioCtx.state === 'suspended') audioCtx.resume().catch(function () {});
      var osc = audioCtx.createOscillator();
      var gain = audioCtx.createGain();
      osc.connect(gain);
      gain.connect(audioCtx.destination);
      osc.frequency.setValueAtTime(freq, audioCtx.currentTime);
      osc.type = 'sine';
      var now = audioCtx.currentTime;
      gain.gain.setValueAtTime(0, now);
      gain.gain.linearRampToValueAtTime(vol, now + 0.04);
      gain.gain.exponentialRampToValueAtTime(0.001, now + dur);
      osc.start(now);
      osc.stop(now + dur + 0.08);
    } catch (_) {}
  }

  // ─── State ──────────────────────────────────
  var state = {
    coffeeGrams: 15,
    ratio: 16,
    steps: DEFAULT_STEPS.map(function (s) { return Object.assign({}, s); }),
    mode: 'build',
    volume: 0.5,
    timerActive: false,
    currentTime: 0,
    currentStepIndex: 0,
    isPreparing: false,
    countdownTime: 10,
    timerInterval: null,
    editingId: null,
    editingNew: false,
  };

  try {
    var saved = JSON.parse(localStorage.getItem(STORAGE_KEY) || 'null');
    if (saved && Array.isArray(saved.steps) && saved.steps.length) {
      state.coffeeGrams = Math.min(40, Math.max(8, Number(saved.coffeeGrams) || 15));
      state.ratio = Math.min(20, Math.max(10, Number(saved.ratio) || 16));
      state.steps = saved.steps.slice(0, 12).map(function (s, idx) {
        return {
          id: Number(s.id) || (idx + 1),
          name: String(s.name || 'ステップ').slice(0, 30),
          water: Math.max(0, Number(s.water) || 0),
          time: Math.max(0, Number(s.time) || 0),
          description: String(s.description || '').slice(0, 120),
        };
      });
    }
  } catch (_) {}

  function persist() {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify({
        coffeeGrams: state.coffeeGrams,
        ratio: state.ratio,
        steps: state.steps,
      }));
    } catch (_) {}
  }

  // ─── Safe DOM Helpers ───────────────────────
  function h(tag, attrs, children) {
    var node = document.createElement(tag);
    if (attrs) {
      Object.keys(attrs).forEach(function (k) {
        var v = attrs[k];
        if (v === null || v === undefined || v === false) return;
        if (k === 'class') node.className = v;
        else if (k === 'text') node.textContent = String(v);
        else if (typeof v === 'function' && k.indexOf('on') === 0) node.addEventListener(k.slice(2), v);
        else node.setAttribute(k, v === true ? '' : String(v));
      });
    }
    (children || []).forEach(function (c) {
      if (c === null || c === undefined || c === false) return;
      node.appendChild(typeof c === 'string' ? document.createTextNode(c) : c);
    });
    return node;
  }

  function targetWater() { return Math.round(state.coffeeGrams * state.ratio); }
  function totalWater() { return state.steps.reduce(function (s, st) { return s + Number(st.water); }, 0); }
  function totalTime() { return state.steps.reduce(function (s, st) { return s + Number(st.time); }, 0); }
  function fmtTime(sec) { return Math.floor(sec / 60) + ':' + String(sec % 60).padStart(2, '0'); }

  // ─── Build View ─────────────────────────────
  function renderBuild() {
    var target = targetWater();
    var totalW = totalWater();
    var totalT = totalTime();
    var over = totalW > target;

    var gramsVal = h('span', { text: state.coffeeGrams });
    var ratioVal = h('span', { text: '1:' + state.ratio });
    var targetVal = h('span', { text: target });
    var totalWEl = h('p', { class: 'po-summary-num' + (over ? ' is-over' : '') }, [
      String(totalW), h('small', { text: 'ml' }),
    ]);
    var prog = h('progress', {
      class: 'po-progress' + (over ? ' is-over' : ''),
      max: String(Math.max(target, 1)),
      value: String(Math.min(totalW, Math.max(target, 1))),
    });

    function refreshSummary() {
      var t = targetWater();
      var w = totalWater();
      var isOver = w > t;
      gramsVal.textContent = String(state.coffeeGrams);
      ratioVal.textContent = '1:' + state.ratio;
      targetVal.textContent = String(t);
      totalWEl.className = 'po-summary-num' + (isOver ? ' is-over' : '');
      prog.className = 'po-progress' + (isOver ? ' is-over' : '');
      prog.max = Math.max(t, 1);
      prog.value = Math.min(w, Math.max(t, 1));
      persist();
    }

    var configPanel = h('div', { class: 'panel' }, [
      h('div', { class: 'field' }, [
        h('div', { class: 'field-head' }, [
          h('label', { for: 'po-grams', text: 'コーヒー豆の量' }),
          h('output', { class: 'field-value' }, [gramsVal, h('small', { text: 'g' })]),
        ]),
        h('input', {
          id: 'po-grams', class: 'range', type: 'range', min: '8', max: '40', step: '1',
          value: String(state.coffeeGrams),
          oninput: function (e) { state.coffeeGrams = Number(e.target.value); refreshSummary(); },
        }),
      ]),
      h('div', { class: 'field' }, [
        h('div', { class: 'field-head' }, [
          h('label', { for: 'po-ratio', text: '抽出比率' }),
          h('output', { class: 'field-value' }, [ratioVal]),
        ]),
        h('input', {
          id: 'po-ratio', class: 'range', type: 'range', min: '10', max: '20', step: '0.5',
          value: String(state.ratio),
          oninput: function (e) { state.ratio = Number(e.target.value); refreshSummary(); },
        }),
      ]),
      h('hr'),
      h('div', { class: 'po-summary' }, [
        h('div', null, [
          h('span', { class: 'field-label', text: '目標湯量' }),
          h('p', { class: 'po-summary-num' }, [targetVal, h('small', { text: 'ml' })]),
        ]),
        h('div', { class: 'right' }, [
          h('span', { class: 'field-label', text: 'ステップ合計' }),
          totalWEl,
        ]),
      ]),
      prog,
    ]);

    var accW = 0;
    var stepButtons = state.steps.map(function (st, idx) {
      accW += Number(st.water);
      var endW = accW;
      return h('button', {
        type: 'button', class: 'po-step',
        onclick: function () { openStepDialog(st, false); },
      }, [
        h('div', { class: 'po-step-left' }, [
          h('span', { class: 'po-step-idx', text: idx + 1 }),
          h('div', null, [
            h('p', { class: 'po-step-title', text: st.name }),
            h('p', { class: 'po-step-desc', text: st.description || 'タップして編集' }),
          ]),
        ]),
        h('div', { class: 'po-step-meta' }, [
          h('strong', { text: '+' + st.water + 'ml（計' + endW + 'ml）' }),
          h('span', { text: st.time + '秒' }),
        ]),
      ]);
    });

    var stepsSection = h('div', null, [
      h('div', { class: 'section-head' }, [
        h('h2', { text: '抽出ステップ' }),
        h('span', { class: 'pill', text: '合計 ' + fmtTime(totalT) }),
      ]),
      h('div', { class: 'po-steps' }, stepButtons.concat([
        h('button', {
          type: 'button', class: 'po-add',
          onclick: function () {
            openStepDialog({
              id: Date.now(),
              name: 'ステップ ' + (state.steps.length),
              water: 50,
              time: 30,
              description: '',
            }, true);
          },
        }, ['＋ ステップを追加']),
      ])),
    ]);

    var startBtn = h('button', {
      type: 'button', class: 'btn block',
      onclick: function () {
        if (!state.steps.length) return;
        state.mode = 'timer';
        resetTimer();
        render();
      },
    }, ['タイマー画面へ進む']);

    app.replaceChildren(configPanel, stepsSection, startBtn);
  }

  // ─── Timer View ─────────────────────────────
  function resetTimer() {
    state.timerActive = false;
    clearInterval(state.timerInterval);
    state.currentTime = 0;
    state.currentStepIndex = 0;
    state.isPreparing = false;
    state.countdownTime = 10;
  }

  function tick() {
    if (state.isPreparing) {
      state.countdownTime--;
      if (state.countdownTime > 0 && state.countdownTime <= 3) beep(880, 0.1, state.volume);
      if (state.countdownTime <= 0) {
        beep(1760, 0.35, state.volume);
        state.isPreparing = false;
      }
    } else {
      state.currentTime++;
      var acc = 0;
      var found = -1;
      for (var i = 0; i < state.steps.length; i++) {
        var dur = Number(state.steps[i].time);
        if (state.currentTime >= acc && state.currentTime < acc + dur) { found = i; break; }
        acc += dur;
      }
      if (found !== -1) {
        state.currentStepIndex = found;
        var prevT = state.steps.slice(0, found).reduce(function (s, st) { return s + Number(st.time); }, 0);
        var rem = prevT + Number(state.steps[found].time) - state.currentTime;
        if (rem > 0 && rem <= 3) beep(880, 0.1, state.volume);
        if (rem === 0) beep(1760, 0.28, state.volume);
      } else if (state.currentTime >= totalTime()) {
        state.currentStepIndex = state.steps.length;
        state.timerActive = false;
        clearInterval(state.timerInterval);
        beep(1760, 0.4, state.volume);
      }
    }
    renderTimer();
  }

  function toggleTimer() {
    if (!state.timerActive) {
      resumeAudio();
      if (state.currentTime === 0 && state.countdownTime > 0) state.isPreparing = true;
      state.timerActive = true;
      state.timerInterval = setInterval(tick, 1000);
    } else {
      state.timerActive = false;
      clearInterval(state.timerInterval);
    }
    renderTimer();
  }

  function makeRing(progress, modeClass) {
    var ns = 'http://www.w3.org/2000/svg';
    var r = 104;
    var circ = 2 * Math.PI * r;
    var offset = circ - progress * circ;
    var svg = document.createElementNS(ns, 'svg');
    svg.setAttribute('width', '240');
    svg.setAttribute('height', '240');
    svg.setAttribute('viewBox', '0 0 240 240');
    var bg = document.createElementNS(ns, 'circle');
    bg.setAttribute('cx', '120'); bg.setAttribute('cy', '120'); bg.setAttribute('r', String(r));
    bg.setAttribute('stroke-width', '10'); bg.setAttribute('fill', 'none');
    bg.setAttribute('class', 'po-ring-bg');
    var fg = document.createElementNS(ns, 'circle');
    fg.setAttribute('cx', '120'); fg.setAttribute('cy', '120'); fg.setAttribute('r', String(r));
    fg.setAttribute('stroke-width', '10'); fg.setAttribute('fill', 'none');
    fg.setAttribute('stroke-linecap', 'round');
    fg.setAttribute('stroke-dasharray', String(circ));
    fg.setAttribute('stroke-dashoffset', String(offset));
    fg.setAttribute('class', 'po-ring-fg' + (modeClass ? ' ' + modeClass : ''));
    svg.appendChild(bg);
    svg.appendChild(fg);
    return svg;
  }

  function renderTimer() {
    var steps = state.steps;
    var active = steps[state.currentStepIndex];
    var done = state.currentStepIndex >= steps.length;

    if (done) {
      app.replaceChildren(h('div', { class: 'panel center' }, [
        h('p', { class: 'eyebrow', text: 'Complete' }),
        h('h2', { class: 'page-title', text: 'Enjoy Your Coffee!' }),
        h('p', { class: 'note', text: '抽出が完了しました。' }),
        h('div', { class: 'hero-actions center' }, [
          h('button', {
            type: 'button', class: 'btn btn-ghost',
            onclick: function () { resetTimer(); state.mode = 'build'; render(); },
          }, ['レシピに戻る']),
          h('button', {
            type: 'button', class: 'btn',
            onclick: function () { resetTimer(); renderTimer(); },
          }, ['もう一度淹れる']),
        ]),
      ]));
      return;
    }

    var progress = 0, remaining = 0, label = '';
    if (state.isPreparing) {
      progress = Math.min(Math.max((10 - state.countdownTime) / 10, 0), 1);
      remaining = state.countdownTime;
      label = '準備カウントダウン';
    } else if (active) {
      var prevT = steps.slice(0, state.currentStepIndex).reduce(function (s, st) { return s + Number(st.time); }, 0);
      remaining = Math.max(0, prevT + Number(active.time) - state.currentTime);
      var dur = Math.max(Number(active.time), 1);
      progress = Math.min(Math.max((dur - remaining) / dur, 0), 1);
      label = '残り秒数';
    }

    var prevW = steps.slice(0, state.currentStepIndex).reduce(function (s, st) { return s + Number(st.water); }, 0);
    var stepTargetW = prevW + (active ? Number(active.water) : 0);
    var next = steps[state.currentStepIndex + 1];
    var ringCls = state.isPreparing ? 'is-prep' : (remaining <= 5 ? 'is-warn' : '');

    var header = h('div', { class: 'panel po-timer-head' }, [
      h('div', { class: 'po-timer-metrics' }, [
        h('div', null, [h('small', { text: 'Total Time' }), h('strong', { text: fmtTime(state.currentTime) })]),
        h('div', null, [h('small', { text: 'Target Water' }), h('strong', { text: totalWater() + 'ml' })]),
      ]),
      h('span', { class: 'pill', text: state.isPreparing ? '準備中' : (state.timerActive ? '抽出中' : '待機中') }),
    ]);

    var stepInfo = h('div', { class: 'center' }, state.isPreparing ? [
      h('p', { class: 'eyebrow', text: 'Preparation' }),
      h('h2', { class: 'city-title center', text: 'ドリッパーとお湯を準備してください' }),
    ] : [
      h('p', { class: 'eyebrow', text: 'Step ' + (state.currentStepIndex + 1) + ' / ' + steps.length }),
      h('h2', { class: 'page-title', text: active ? active.name : '' }),
      h('p', { class: 'note', text: (active && active.description) || '目標湯量まで注いでください' }),
    ]);

    var ring = h('div', { class: 'po-ring' }, [
      makeRing(progress, ringCls),
      h('div', { class: 'po-ring-center' }, [
        h('span', { class: 'field-label', text: label }),
        h('span', { class: 'po-ring-num', text: remaining }),
        state.isPreparing
          ? h('button', {
              type: 'button', class: 'chip',
              onclick: function () { state.isPreparing = false; state.countdownTime = 0; beep(1760, 0.3, state.volume); renderTimer(); },
            }, ['スキップ'])
          : h('span', { class: 'po-ring-water', text: stepTargetW + ' ml まで' }),
      ]),
    ]);

    var nextBox = (!state.isPreparing && next)
      ? h('div', { class: 'panel po-summary' }, [
          h('div', null, [h('span', { class: 'field-label', text: '次のステップ' }), h('strong', { text: next.name })]),
          h('span', { class: 'tone-teal', text: '+' + next.water + 'ml / ' + next.time + '秒' }),
        ])
      : null;

    var controls = h('div', { class: 'po-controls' }, [
      h('button', {
        type: 'button', class: 'btn grow' + (state.timerActive ? ' btn-ghost' : ''),
        onclick: toggleTimer,
      }, [state.timerActive ? '一時停止' : (state.currentTime === 0 && state.countdownTime === 10 ? 'タイマー開始' : '再開')]),
      h('button', {
        type: 'button', class: 'btn btn-ghost',
        onclick: function () { resetTimer(); renderTimer(); },
      }, ['リセット']),
      h('button', {
        type: 'button', class: 'btn btn-ghost',
        onclick: function () { resetTimer(); state.mode = 'build'; render(); },
      }, ['戻る']),
    ]);

    var volBox = h('div', { class: 'panel po-vol' }, [
      h('label', { for: 'po-vol', class: 'field-label', text: '通知音' }),
      h('input', {
        id: 'po-vol', class: 'range', type: 'range', min: '0', max: '1', step: '0.1',
        value: String(state.volume),
        oninput: function (e) { state.volume = Number(e.target.value); },
      }),
    ]);

    app.replaceChildren(header, stepInfo, ring, nextBox || document.createTextNode(''), controls, volBox);
  }

  function render() {
    if (state.mode === 'timer') renderTimer();
    else renderBuild();
  }

  // ─── Step Dialog ────────────────────────────
  var nameIn = document.getElementById('po-name');
  var waterIn = document.getElementById('po-water');
  var timeIn = document.getElementById('po-time');
  var descIn = document.getElementById('po-desc');
  var delBtn = document.querySelector('[data-po="delete-step"]');

  function openStepDialog(step, isNew) {
    state.editingId = step.id;
    state.editingNew = isNew;
    nameIn.value = step.name;
    waterIn.value = String(step.water);
    timeIn.value = String(step.time);
    descIn.value = step.description || '';
    document.querySelectorAll('[data-sync="po-water"]').forEach(function (r) { r.value = String(step.water); });
    document.querySelectorAll('[data-sync="po-time"]').forEach(function (r) { r.value = String(step.time); });
    if (delBtn) delBtn.hidden = isNew || state.steps.length <= 1;
    if (dialog.showModal) dialog.showModal();
    else dialog.setAttribute('open', '');
  }

  document.querySelectorAll('[data-sync]').forEach(function (range) {
    var targetId = range.getAttribute('data-sync');
    var numEl = document.getElementById(targetId);
    if (!numEl) return;
    range.addEventListener('input', function () { numEl.value = range.value; });
    numEl.addEventListener('input', function () { range.value = numEl.value; });
  });

  form.addEventListener('submit', function (e) {
    var submitter = e.submitter;
    if (submitter && submitter.value === 'cancel') return;
    e.preventDefault();
    var entry = {
      id: state.editingId,
      name: (nameIn.value || 'ステップ').trim().slice(0, 30),
      water: Math.max(0, Number(waterIn.value) || 0),
      time: Math.max(0, Number(timeIn.value) || 0),
      description: (descIn.value || '').trim().slice(0, 120),
    };
    if (state.editingNew) state.steps.push(entry);
    else state.steps = state.steps.map(function (s) { return s.id === entry.id ? entry : s; });
    persist();
    dialog.close();
    render();
  });

  if (delBtn) {
    delBtn.addEventListener('click', function () {
      if (state.steps.length <= 1) return;
      state.steps = state.steps.filter(function (s) { return s.id !== state.editingId; });
      persist();
      dialog.close();
      render();
    });
  }

  var resetDefaultBtn = document.querySelector('[data-po="reset-default"]');
  if (resetDefaultBtn) {
    resetDefaultBtn.addEventListener('click', function () {
      resetTimer();
      state.mode = 'build';
      state.coffeeGrams = 15;
      state.ratio = 16;
      state.steps = DEFAULT_STEPS.map(function (s) { return Object.assign({}, s); });
      persist();
      render();
      if (window.CM) window.CM.toast('デフォルトのレシピに戻しました');
    });
  }

  render();
})();
