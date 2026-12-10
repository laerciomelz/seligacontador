// Tema claro/escuro (carregado no <head> para evitar piscar).
(function () {
  var KEY = 'sc-tema';
  function aplicar(t) { document.documentElement.setAttribute('data-tema', t); }
  var salvo = null;
  try { salvo = localStorage.getItem(KEY); } catch (e) {}
  aplicar(salvo || (window.matchMedia && matchMedia('(prefers-color-scheme: dark)').matches ? 'escuro' : 'claro'));
  document.addEventListener('DOMContentLoaded', function () {
    var b = document.getElementById('tema');
    if (!b) return;
    b.addEventListener('click', function () {
      var n = document.documentElement.getAttribute('data-tema') === 'escuro' ? 'claro' : 'escuro';
      aplicar(n);
      try { localStorage.setItem(KEY, n); } catch (e) {}
    });
  });
})();
