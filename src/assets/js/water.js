// カスタムウォーター計算ツール（innerHTML・インラインイベント不使用）
(function () {
  'use strict';

  var volEl = document.getElementById('wcVolume');
  var mgEl = document.getElementById('wcMg');
  var caEl = document.getElementById('wcCa');
  var khEl = document.getElementById('wcKh');
  if (!volEl || !mgEl || !caEl || !khEl) return;

  var presetBtns = Array.from(document.querySelectorAll('[data-preset]'));

  function setOut(name, val) {
    document.querySelectorAll('[data-out="' + name + '"]').forEach(function (el) {
      el.textContent = String(val);
    });
  }

  function update() {
    var volume = Number(volEl.value);
    var mg = Number(mgEl.value);
    var ca = Number(caEl.value);
    var kh = Number(khEl.value);

    document.getElementById('wcVolumeVal').textContent = String(volume);
    document.getElementById('wcMgVal').textContent = String(mg);
    document.getElementById('wcCaVal').textContent = String(ca);
    document.getElementById('wcKhVal').textContent = String(kh);

    var volumeL = volume / 1000;
    var mgSol = parseFloat((mg * volumeL).toFixed(1));
    var caSol = parseFloat((ca * volumeL).toFixed(1));
    var khSol = parseFloat((kh * volumeL).toFixed(1));
    var water = parseFloat((volume - mgSol - caSol - khSol).toFixed(1));
    var gh = mg + ca;

    setOut('mg', mgSol);
    setOut('ca', caSol);
    setOut('kh', khSol);
    setOut('water', water);
    setOut('volume', volume);
    setOut('gh', gh);
    setOut('kh2', kh);

    var cur = mg + ',' + ca + ',' + kh;
    presetBtns.forEach(function (btn) {
      btn.setAttribute('aria-pressed', btn.getAttribute('data-preset') === cur ? 'true' : 'false');
    });
  }

  [volEl, mgEl, caEl, khEl].forEach(function (el) {
    el.addEventListener('input', update);
  });

  presetBtns.forEach(function (btn) {
    btn.addEventListener('click', function () {
      var parts = (btn.getAttribute('data-preset') || '').split(',').map(Number);
      if (parts.length === 3) {
        mgEl.value = String(parts[0]);
        caEl.value = String(parts[1]);
        khEl.value = String(parts[2]);
        update();
      }
    });
  });

  update();
})();
