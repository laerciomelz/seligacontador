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

  f.addEventListener('submit', function (ev) {
    ev.preventDefault();
    if (!dados) return aviso('Escolha o PDF do histórico escolar.', true);
    if ($('senha').value.length < 10) return aviso('A senha precisa ter 10 caracteres ou mais.', true);
    if ($('senha').value !== $('senha2').value) return aviso('As senhas não são iguais.', true);
    var interesses = Array.prototype.map.call(f.querySelectorAll('input[name=interesse]:checked'), function (c) { return c.value; });
    if (!interesses.length) return aviso('Marque ao menos uma seção em que você tem interesse em publicar.', true);
    var a1 = $('area1').value.trim(), a2 = $('area2').value.trim();
    if (!a1) return aviso('Informe a sua área preferencial para publicar.', true);
    if (a2 && a2.toLowerCase() === a1.toLowerCase()) return aviso('A área secundária precisa ser diferente da preferencial.', true);
    if (!$('resp').checked) return aviso('Marque o termo de responsabilidade individual pelos conteúdos.', true);
    if (!$('aceite').checked) return aviso('Marque a autorização para uso dos dados.', true);
    var corpo = Object.assign({}, dados, { email: $('email').value, senha: $('senha').value, celular: $('celular').value, interesses: interesses, area_preferencial: a1, area_secundaria: a2, responsabilidade: true, aceite: true });
    $('enviar').disabled = true; aviso('Enviando…');
    fetch('/api/admin/pre-inscricao', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(corpo), credentials: 'same-origin' })
      .then(function (r) { return r.json().catch(function () { return {}; }).then(function (j) { if (!r.ok) throw new Error(j.erro || 'Não foi possível enviar.'); return j; }); })
      .then(function () { aviso('Pré-inscrição enviada! Abrindo o seu perfil…'); setTimeout(function () { location.href = '/admin/#/perfil'; }, 900); })
      .catch(function (e) { $('enviar').disabled = false; aviso(e.message, true); });
  });
})();
