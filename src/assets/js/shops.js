// 店舗一覧ページの検索・エリア/市町村絞り込み・フラグ・並び替え（innerHTML 不使用）
(function () {
  'use strict';

  var form = document.querySelector('[data-filters]');
  var grid = document.querySelector('[data-grid]');
  if (!form || !grid) return;

  var qInput = form.querySelector('[data-filter-q]');
  var areaSel = form.querySelector('[data-filter-area]');
  var citySel = form.querySelector('[data-filter-city]');
  var sortSel = form.querySelector('[data-filter-sort]');
  var flagBtns = Array.from(form.querySelectorAll('[data-filter-flag]'));
  var countEl = document.querySelector('[data-result-count]');
  var emptyEl = document.querySelector('[data-empty]');
  var cards = Array.from(grid.querySelectorAll('[data-shop]'));
  var cityOptions = Array.from(citySel.querySelectorAll('option[data-area]'));

  cards.forEach(function (c, idx) { c._initialOrder = idx; });

  var flags = new Set();

  function syncCitySelect() {
    var area = areaSel.value;
    cityOptions.forEach(function (opt) {
      var match = !area || opt.getAttribute('data-area') === area;
      opt.hidden = !match;
      opt.disabled = !match;
    });
    if (area && citySel.selectedOptions[0] && citySel.selectedOptions[0].disabled) {
      citySel.value = '';
    }
  }

  function readQueryParams() {
    var sp = new URLSearchParams(location.search);
    if (sp.get('q')) qInput.value = sp.get('q');
    if (sp.get('area')) areaSel.value = sp.get('area');
    syncCitySelect();
    if (sp.get('city')) citySel.value = sp.get('city');
    if (sp.get('sort')) sortSel.value = sp.get('sort');
    var f = (sp.get('f') || '').split(',').filter(Boolean);
    f.forEach(function (k) { flags.add(k); });
    flagBtns.forEach(function (btn) {
      btn.setAttribute('aria-pressed', flags.has(btn.getAttribute('data-filter-flag')) ? 'true' : 'false');
    });
  }

  function writeQueryParams() {
    var sp = new URLSearchParams();
    if (qInput.value.trim()) sp.set('q', qInput.value.trim());
    if (areaSel.value) sp.set('area', areaSel.value);
    if (citySel.value) sp.set('city', citySel.value);
    if (sortSel.value && sortSel.value !== 'area') sp.set('sort', sortSel.value);
    if (flags.size) sp.set('f', Array.from(flags).join(','));
    var qs = sp.toString();
    history.replaceState(null, '', location.pathname + (qs ? '?' + qs : ''));
  }

  function apply() {
    var q = qInput.value.trim().toLowerCase();
    var area = areaSel.value;
    var city = citySel.value;
    var sort = sortSel.value;
    var favSet = new Set(window.CM ? window.CM.getFavs() : []);
    var visSet = new Set(window.CM ? window.CM.getVisited() : []);

    var sorted = cards.slice();
    if (sort === 'new') {
      sorted.sort(function (a, b) {
        return (b.getAttribute('data-added') || '').localeCompare(a.getAttribute('data-added') || '') ||
          Number(b.getAttribute('data-id')) - Number(a.getAttribute('data-id'));
      });
    } else if (sort === 'name') {
      sorted.sort(function (a, b) {
        return (a.getAttribute('data-name') || '').localeCompare(b.getAttribute('data-name') || '', 'ja');
      });
    } else {
      sorted.sort(function (a, b) { return a._initialOrder - b._initialOrder; });
    }

    var shown = 0;
    var frag = document.createDocumentFragment();
    sorted.forEach(function (card) {
      var id = Number(card.getAttribute('data-id'));
      var ok = true;
      if (area && card.getAttribute('data-area') !== area) ok = false;
      if (ok && city && card.getAttribute('data-city') !== city) ok = false;
      if (ok && q && (card.getAttribute('data-search') || '').indexOf(q) === -1) ok = false;
      if (ok && flags.has('online') && card.getAttribute('data-online') !== '1') ok = false;
      if (ok && flags.has('ig') && card.getAttribute('data-ig') !== '1') ok = false;
      if (ok && flags.has('fav') && !favSet.has(id)) ok = false;
      if (ok && flags.has('visited') && !visSet.has(id)) ok = false;
      if (ok && flags.has('notvisited') && visSet.has(id)) ok = false;

      card.hidden = !ok;
      if (ok) shown++;
      frag.appendChild(card);
    });
    grid.appendChild(frag);

    if (countEl) countEl.textContent = String(shown);
    if (emptyEl) emptyEl.hidden = shown > 0;
    writeQueryParams();

    var favOnly = flags.has('fav') && flags.size === 1 && !area && !city && !q;
    document.querySelectorAll('.mobile-dock .dock-item').forEach(function (a) {
      var href = a.getAttribute('href') || '';
      var isFavTab = href.indexOf('f=fav') !== -1;
      var isShopsTab = href.indexOf('shops/') !== -1 && !isFavTab;
      if (isFavTab) {
        if (favOnly) a.setAttribute('aria-current', 'page');
        else a.removeAttribute('aria-current');
      } else if (isShopsTab) {
        if (!favOnly) a.setAttribute('aria-current', 'page');
        else a.removeAttribute('aria-current');
      }
    });
  }

  qInput.addEventListener('input', apply);
  areaSel.addEventListener('change', function () { syncCitySelect(); apply(); });
  citySel.addEventListener('change', apply);
  sortSel.addEventListener('change', apply);

  flagBtns.forEach(function (btn) {
    btn.addEventListener('click', function () {
      var k = btn.getAttribute('data-filter-flag');
      if (flags.has(k)) flags.delete(k);
      else {
        if (k === 'visited') flags.delete('notvisited');
        if (k === 'notvisited') flags.delete('visited');
        flags.add(k);
      }
      flagBtns.forEach(function (b) {
        b.setAttribute('aria-pressed', flags.has(b.getAttribute('data-filter-flag')) ? 'true' : 'false');
      });
      apply();
    });
  });

  document.querySelectorAll('[data-filter-reset]').forEach(function (btn) {
    btn.addEventListener('click', function () {
      qInput.value = '';
      areaSel.value = '';
      citySel.value = '';
      sortSel.value = 'area';
      flags.clear();
      flagBtns.forEach(function (b) { b.setAttribute('aria-pressed', 'false'); });
      syncCitySelect();
      apply();
    });
  });

  document.addEventListener('coffeemap:store-change', apply);

  document.addEventListener('keydown', function (e) {
    if (e.key === '/' && !/^(INPUT|TEXTAREA|SELECT)$/.test((e.target && e.target.tagName) || '')) {
      e.preventDefault();
      qInput.focus();
    }
  });

  readQueryParams();
  apply();
})();
