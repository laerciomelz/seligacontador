(function () {
  var b = document.getElementById('rss-copiar'), ok = document.getElementById('rss-ok'), campo = document.getElementById('rss-url');
  if (!b) return;
  b.addEventListener('click', function () {
    var url = b.getAttribute('data-url');
    function feito() { if (ok) { ok.hidden = false; setTimeout(function () { ok.hidden = true; }, 2500); } }
    if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(url).then(feito, function () { campo.select(); document.execCommand('copy'); feito(); });
    else { campo.select(); document.execCommand('copy'); feito(); }
  });
})();
