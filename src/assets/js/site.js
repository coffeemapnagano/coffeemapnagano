// 共通UI: テーマ切替 / モバイルメニュー / お気に入り / 「行った」記録 / ランダム / シェア / SW登録
(function () {
  'use strict';

  var FAV_KEY = 'coffeemap_favorites';
  var VISITED_KEY = 'coffeemap_visited';
  var base = document.body.getAttribute('data-base') || './';

  function readIds(key) {
    try {
      var raw = JSON.parse(localStorage.getItem(key) || '[]');
      return Array.isArray(raw) ? raw.filter(function (n) { return Number.isInteger(n) && n > 0; }) : [];
    } catch (_) {
      return [];
    }
  }

  function writeIds(key, list) {
    try {
      localStorage.setItem(key, JSON.stringify(list));
    } catch (_) {}
  }

  var favs = readIds(FAV_KEY);
  var visited = readIds(VISITED_KEY);

  var toastTimer = null;
  function toast(msg) {
    var el = document.querySelector('[data-toast]');
    if (!el) return;
    el.textContent = msg;
    el.classList.add('is-visible');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { el.classList.remove('is-visible'); }, 2200);
  }

  function syncStoreUI() {
    var favSet = new Set(favs);
    var visSet = new Set(visited);

    document.querySelectorAll('[data-fav]').forEach(function (btn) {
      var id = Number(btn.getAttribute('data-fav'));
      var on = favSet.has(id);
      btn.setAttribute('aria-pressed', on ? 'true' : 'false');
    });

    document.querySelectorAll('[data-fav-count]').forEach(function (badge) {
      badge.textContent = String(favs.length);
      badge.hidden = favs.length === 0;
    });

    document.querySelectorAll('[data-visited]').forEach(function (btn) {
      var id = Number(btn.getAttribute('data-visited'));
      btn.setAttribute('aria-pressed', visSet.has(id) ? 'true' : 'false');
    });

    document.querySelectorAll('[data-shop]').forEach(function (card) {
      var id = Number(card.getAttribute('data-id'));
      var mark = card.querySelector('[data-visited-mark]');
      if (mark) mark.hidden = !visSet.has(id);
    });
  }

  function toggleId(list, key, id) {
    var idx = list.indexOf(id);
    var added = idx === -1;
    if (added) list.push(id);
    else list.splice(idx, 1);
    writeIds(key, list);
    syncStoreUI();
    document.dispatchEvent(new CustomEvent('coffeemap:store-change'));
    return added;
  }

  document.addEventListener('click', function (e) {
    var favBtn = e.target.closest('[data-fav]');
    if (favBtn) {
      e.preventDefault();
      var id = Number(favBtn.getAttribute('data-fav'));
      if (id > 0) {
        var added = toggleId(favs, FAV_KEY, id);
        toast(added ? 'お気に入りに追加しました' : 'お気に入りから外しました');
      }
      return;
    }

    var visBtn = e.target.closest('[data-visited]');
    if (visBtn) {
      e.preventDefault();
      var vid = Number(visBtn.getAttribute('data-visited'));
      if (vid > 0) {
        var marked = toggleId(visited, VISITED_KEY, vid);
        toast(marked ? '「行った」に記録しました' : '「行った」記録を解除しました');
      }
      return;
    }

    var rndBtn = e.target.closest('[data-random]');
    if (rndBtn) {
      var pool = (rndBtn.getAttribute('data-random') || '').split(',').filter(Boolean);
      if (pool.length) {
        var pick = pool[Math.floor(Math.random() * pool.length)];
        location.href = base + 'shop/' + encodeURIComponent(pick) + '/';
      }
      return;
    }

    var shareBtn = e.target.closest('[data-share]');
    if (shareBtn) {
      var url = shareBtn.getAttribute('data-url') || location.href;
      var title = shareBtn.getAttribute('data-title') || document.title;
      if (navigator.share) {
        navigator.share({ title: title, url: url }).catch(function () {});
      } else if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(url).then(function () {
          toast('リンクをコピーしました');
        }).catch(function () {});
      }
      return;
    }

    var themeBtn = e.target.closest('[data-theme-toggle]');
    if (themeBtn) {
      var isDark = document.documentElement.getAttribute('data-theme') === 'dark';
      var next = isDark ? 'light' : 'dark';
      if (next === 'dark') document.documentElement.setAttribute('data-theme', 'dark');
      else document.documentElement.removeAttribute('data-theme');
      try { localStorage.setItem('coffeemap_theme', next); } catch (_) {}
      toast(next === 'dark' ? 'ダークモードに切り替えました' : 'ライトモードに切り替えました');
      return;
    }

    var menuBtn = e.target.closest('[data-menu-toggle]');
    if (menuBtn) {
      var open = document.body.classList.toggle('menu-open');
      menuBtn.setAttribute('aria-expanded', open ? 'true' : 'false');
      return;
    }

    if (document.body.classList.contains('menu-open') && !e.target.closest('.site-header')) {
      document.body.classList.remove('menu-open');
      var mb = document.querySelector('[data-menu-toggle]');
      if (mb) mb.setAttribute('aria-expanded', 'false');
    }
  });

  document.addEventListener('keydown', function (e) {
    if (e.key === 'Escape' && document.body.classList.contains('menu-open')) {
      document.body.classList.remove('menu-open');
      var mb = document.querySelector('[data-menu-toggle]');
      if (mb) mb.setAttribute('aria-expanded', 'false');
    }
  });

  syncStoreUI();

  function checkLegacyHash() {
    var m = /^#shop-(\d+)$/.exec(location.hash);
    if (m && location.pathname.indexOf('/shop/') === -1) {
      location.replace(base + 'shop/' + m[1] + '/');
    }
  }
  window.addEventListener('hashchange', checkLegacyHash);
  checkLegacyHash();

  window.CM = {
    toast: toast,
    getFavs: function () { return favs.slice(); },
    getVisited: function () { return visited.slice(); },
  };

  if ('serviceWorker' in navigator && (location.protocol === 'https:' || location.hostname === 'localhost' || location.hostname === '127.0.0.1')) {
    window.addEventListener('load', function () {
      navigator.serviceWorker.register(base + 'sw.js').catch(function () {});
    });
  }
})();
