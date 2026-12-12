// Formulário público "Quero participar como Creditante": lê o histórico no navegador e envia a pré-inscrição.
(function () {
  'use strict';
  var f = document.getElementById('pre');
  if (!f) return;
  var $ = function (id) { return document.getElementById(id); };
  var dados = null, msg = $('msg');
  function aviso(t, erro) { msg.textContent = t; msg.className = 'msg-pre' + (erro ? ' erro' : ''); }
  function linha(dl, rotulo, valor, fin) {
    var it = document.createElement('div'), esq = document.createElement('div'), a = document.createElement('dt'), b = document.createElement('dd'), f = document.createElement('p'), n = document.createElement('b');
    it.className = 'lido-item'; a.textContent = rotulo; b.textContent = valor; f.className = 'fin'; n.textContent = 'Para que usamos: '; f.appendChild(n); f.appendChild(document.createTextNode(fin));
    esq.appendChild(a); esq.appendChild(b); it.appendChild(esq); it.appendChild(f); dl.appendChild(it);
  }
  var mascara = function (v, ini, fim) { return v.slice(0, ini).replace(/\d/g, '•') + '…' + v.slice(-fim); };

  $('hist').addEventListener('change', function () {
    dados = null; $('acesso').disabled = true; $('lido').className = 'lido oculto'; $('lido').replaceChildren();
    var arq = this.files && this.files[0];
    $('arqnome').textContent = arq ? arq.name : 'Nenhum arquivo escolhido';
    if (!arq) return;
    aviso('Lendo o histórico…');
    window.Historico.ler(arq).then(function (d) {
      dados = d;
      var dl = $('lido');
      linha(dl, 'Nome', d.nome, 'cadastro e assinatura das matérias. É a única informação pública, como autor das notícias publicadas.');
      linha(dl, 'CPF', '•••.•••.•••-' + d.cpf.slice(-2), 'identificar você no cadastro. Sigiloso.');
      linha(dl, 'Matrícula', mascara(d.matricula, d.matricula.length - 3, 3), 'segunda identificação do estudante. Sigilosa.');
      linha(dl, 'CRA', String(d.cra).replace('.', ','), 'ordenar os candidatos na seleção. Sigiloso.');
      linha(dl, 'Extensão pendente', d.extensao_pendente + ' h', 'definir a sua meta individual de produção. Sigiloso.');
      linha(dl, 'Histórico emitido em', window.Historico.formatarEmissao(d.emitido_em), 'controlar as atualizações: só aceitamos um histórico mais recente. Sigiloso.');
      dl.className = 'lido'; $('acesso').disabled = false;
      aviso('Confira os dados lidos e preencha o seu acesso.');
    }).catch(function (e) { aviso(e.message || 'Não foi possível ler o arquivo.', true); });
  });

  // ---------- ordenar as áreas por preferência (arrastar com mouse/dedo ou usar as setas)
  (function () {
    var ul = $('rank'); if (!ul) return;
    var areas = []; try { areas = JSON.parse(ul.getAttribute('data-areas') || '[]'); } catch (e) { areas = []; }
    for (var i = areas.length - 1; i > 0; i--) { var j = crypto.getRandomValues(new Uint32Array(1))[0] % (i + 1), t = areas[i]; areas[i] = areas[j]; areas[j] = t; } // ordem inicial aleatória
    function numerar() { Array.prototype.forEach.call(ul.children, function (li, k) { li.querySelector('.rk-n').textContent = (k + 1) + 'º'; li.querySelector('.rk-sobe').disabled = k === 0; li.querySelector('.rk-desce').disabled = k === ul.children.length - 1; }); }
    function mexer(li, dir) { var alvo = dir < 0 ? li.previousElementSibling : li.nextElementSibling; if (!alvo) return; ul.insertBefore(li, dir < 0 ? alvo : alvo.nextElementSibling); numerar(); li.querySelector(dir < 0 ? '.rk-sobe' : '.rk-desce').focus(); $('rankok').checked = false; }
    function botao(cls, txt, rotulo) { var b = document.createElement('button'); b.type = 'button'; b.className = 'rk-b ' + cls; b.textContent = txt; b.setAttribute('aria-label', rotulo); return b; }
    areas.forEach(function (nome) {
      var li = document.createElement('li'); li.className = 'rk-item'; li.setAttribute('data-area', nome);
      var n = document.createElement('span'); n.className = 'rk-n';
      var al = document.createElement('span'); al.className = 'rk-alca'; al.textContent = '⋮⋮'; al.title = 'Arraste para mudar a ordem';
      var tx = document.createElement('span'); tx.className = 'rk-txt'; tx.textContent = nome;
      var up = botao('rk-sobe', '▲', 'Subir ' + nome), dn = botao('rk-desce', '▼', 'Descer ' + nome);
      up.addEventListener('click', function () { mexer(li, -1); }); dn.addEventListener('click', function () { mexer(li, 1); });
      li.appendChild(n); li.appendChild(al); li.appendChild(tx); li.appendChild(up); li.appendChild(dn);
      // arrastar (pointer events: funciona com mouse e com toque)
      al.addEventListener('pointerdown', function (ev) {
        ev.preventDefault(); al.setPointerCapture(ev.pointerId); li.classList.add('arrastando');
        function mover(e) {
          var irmaos = Array.prototype.filter.call(ul.children, function (x) { return x !== li; });
          for (var k = 0; k < irmaos.length; k++) { var r = irmaos[k].getBoundingClientRect(); if (e.clientY < r.top + r.height / 2) { ul.insertBefore(li, irmaos[k]); numerar(); return; } }
          ul.appendChild(li); numerar();
        }
        function fim() { li.classList.remove('arrastando'); al.removeEventListener('pointermove', mover); al.removeEventListener('pointerup', fim); al.removeEventListener('pointercancel', fim); $('rankok').checked = false; }
        al.addEventListener('pointermove', mover); al.addEventListener('pointerup', fim); al.addEventListener('pointercancel', fim);
      });
      ul.appendChild(li);
    });
    numerar();
  })();

  f.addEventListener('submit', function (ev) {
    ev.preventDefault();
    if (!dados) return aviso('Escolha o PDF do histórico escolar.', true);
    if ($('senha').value.length < 10) return aviso('A senha precisa ter 10 caracteres ou mais.', true);
    if ($('senha').value !== $('senha2').value) return aviso('As senhas não são iguais.', true);
    if (!$('rankok').checked) return aviso('Confirme a sua ordem de preferência das áreas.', true);
    var ordem = Array.prototype.map.call($('rank').children, function (li) { return li.getAttribute('data-area'); });
    if (!$('resp').checked) return aviso('Marque o termo de responsabilidade individual pelos conteúdos.', true);
    if (!$('aceite').checked) return aviso('Marque a autorização para uso dos dados.', true);
    var corpo = Object.assign({}, dados, { email: $('email').value, senha: $('senha').value, celular: $('celular').value, areas_ordem: ordem, responsabilidade: true, aceite: true });
    $('enviar').disabled = true; aviso('Enviando…');
    fetch('/api/admin/pre-inscricao', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(corpo), credentials: 'same-origin' })
      .then(function (r) { return r.json().catch(function () { return {}; }).then(function (j) { if (!r.ok) throw new Error(j.erro || 'Não foi possível enviar.'); return j; }); })
      .then(function () { aviso('Pré-inscrição enviada! Abrindo o seu perfil…'); setTimeout(function () { location.href = '/admin/#/perfil'; }, 900); })
      .catch(function (e) { $('enviar').disabled = false; aviso(e.message, true); });
  });
})();
