// 初期描画前のテーマ適用と旧ハッシュURL (#shop-123) の転送
(function () {
  try {
    var m = /^#shop-(\d+)$/.exec(location.hash);
    if (m && location.pathname.indexOf('/shop/') === -1) {
      location.replace('./shop/' + m[1] + '/');
      return;
    }
  } catch (_) {}

  try {
    var saved = localStorage.getItem('coffeemap_theme');
    var dark = saved ? saved === 'dark' : (window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches);
    if (dark) document.documentElement.setAttribute('data-theme', 'dark');
  } catch (_) {}
})();
