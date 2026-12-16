// Painel Se Liga Contador. Conteúdo dinâmico entra por textContent/value (sem innerHTML).
(function () {
  'use strict';
  var raiz = document.getElementById('raiz');
  var eu = null;
  var PERFIS = ['Coordenador', 'Vice-coordenador', 'Imprensa', 'Publicações', 'Líder', 'Creditante', 'Professor', 'Aluno TCC', 'Candidato'];

  // ---------- utilidades
  function h(tag, attrs, kids) {
    var el = document.createElement(tag);
    Object.keys(attrs || {}).forEach(function (k) {
      var v = attrs[k];
      if (v === false || v == null) return;
      if (k === 'class') el.className = v;
      else if (k.slice(0, 2) === 'on') el.addEventListener(k.slice(2), v);
      else if (k === 'value') el.value = v;
      else if (k === 'checked') el.checked = !!v;
      else el.setAttribute(k, v === true ? '' : v);
    });
    (function anexar(lista) {
      [].concat(lista == null ? [] : lista).forEach(function (c) {
        if (c == null || c === false || c === true) return;
        if (Array.isArray(c)) return anexar(c);
        el.appendChild(typeof c === 'string' || typeof c === 'number' ? document.createTextNode(String(c)) : c);
      });
    })(kids);
    return el;
  }

  function api(method, caminho, corpo) {
    return fetch('/api/admin/' + caminho, {
      method: method, credentials: 'same-origin',
      headers: { 'content-type': 'application/json' },
      body: corpo === undefined ? undefined : JSON.stringify(corpo),
    }).then(function (r) {
      return r.json().catch(function () { return {}; }).then(function (d) {
        if (r.status === 401 && eu) { eu = null; boot(); }
        if (!r.ok) { var er = new Error(d.erro || 'Erro ' + r.status); er.status = r.status; er.dados = d; throw er; }
        return d;
      });
    });
  }

  function tem(p) { return !!eu && eu.perfis.indexOf(p) >= 0; }
  function autorRole() { return tem('Creditante') || tem('Líder') || tem('Professor'); }
  function area(a) { return tem('Coordenador') || (!!eu && (eu.areas || []).indexOf(a) >= 0); }
  function podeTcc() { return area('tcc') || area('tcc_aluno'); }
  window.fmtEmissao = function (iso) { return iso ? new Date(iso).toLocaleString('pt-BR', { timeZone: 'America/Cuiaba', dateStyle: 'short', timeStyle: 'short' }) : '—'; };
  function soCandidato() { return !!eu && !tem('Coordenador') && (eu.perfis || []).length > 0 && (eu.perfis || []).every(function (p) { return p === 'Candidato'; }); }
  function soAluno() { return area('tcc_aluno') && !area('tcc'); }
  function pode(perfil) { return tem('Coordenador') || tem(perfil); }
  function aviso(el, texto, tipo) { el.textContent = texto; el.className = 'msg ' + (tipo || 'ok'); }
  function limparAviso(el) { el.textContent = ''; el.className = 'oculto'; }
  // progresso em relação às metas configuradas (créditos e matérias validadas)
  function progressoMeta(r, cfg) {
    var pct = function (v, m) { return m > 0 ? Math.round((100 * v) / m) : null; };
    // meta individual (matérias) tem prioridade; os créditos da meta = matérias × valor do autor
    var temInd = r.meta_materias != null;
    var metaM = temInd ? r.meta_materias : cfg.meta_materias;
    var metaC = temInd && cfg.autor > 0 ? r.meta_materias * cfg.autor : cfg.meta_creditos;
    var pc = pct(r.saldo, metaC), pm = pct(r.validadas, metaM);
    var partes = [];
    if (pm !== null) partes.push(pm + '% das matérias (' + r.validadas + '/' + metaM + ')');
    if (pc !== null) partes.push(pc + '% dos créditos (' + String(r.saldo).replace('.', ',') + '/' + String(metaC).replace('.', ',') + ')');
    var base = pc !== null ? pc : pm;
    return { pc: pc, pm: pm, base: base, texto: partes.length ? partes.join(' · ') : '—' };
  }
  // estrelas dos leitores: soma das notas, nº de votos e média
  function estrelasTxt(soma, votos) { return votos ? '★ ' + (soma / votos).toFixed(2).replace('.', ',') + ' (soma ' + soma + ' · ' + votos + ' voto' + (votos === 1 ? '' : 's') + ')' : '—'; }
  function celulaMeta(r, cfg) {
    var m = progressoMeta(r, cfg);
    if (m.base === null) return h('span', {}, '—');
    return h('span', { class: 'meta-cel' }, [h('progress', { max: 100, value: Math.min(100, m.base) }), h('span', { class: 'dica' }, m.texto)]);
  }

  function duracao(seg) { seg = Math.round(seg || 0); if (seg < 60) return seg ? seg + ' s' : '—'; var m = Math.floor(seg / 60), hh = Math.floor(m / 60); return hh ? hh + ' h ' + (m % 60) + ' min' : m + ' min'; }
  function fmt(iso) { return iso ? new Date(iso).toLocaleString('pt-BR', { timeZone: 'America/Cuiaba' }) : '—'; }
  function paraLocal(iso) {
    if (!iso) return '';
    var d = new Date(iso), p = function (n) { return String(n).padStart(2, '0'); };
    return d.getFullYear() + '-' + p(d.getMonth() + 1) + '-' + p(d.getDate()) + 'T' + p(d.getHours()) + ':' + p(d.getMinutes());
  }
  function driveId(v) {
    v = (v || '').trim();
    var m = v.match(/\/d\/([A-Za-z0-9_-]{10,80})/) || v.match(/[?&]id=([A-Za-z0-9_-]{10,80})/) || v.match(/\/folders\/([A-Za-z0-9_-]{10,80})/);
    return m ? m[1] : v;
  }
  function ytValido(v) { return /(?:youtu\.be\/|youtube\.com\/(?:watch\?(?:.*&)?v=|shorts\/|embed\/|live\/))([A-Za-z0-9_-]{11})/.exec(v || ''); }
  function irPara(destino) { location.hash = destino; }

  // ---------- casca (menu lateral)
  // ---------- utilidades: copiar, batimento de acesso, sugestão
  function copiarTexto(txt) {
    if (navigator.clipboard && navigator.clipboard.writeText) return navigator.clipboard.writeText(txt);
    return new Promise(function (ok, falha) {
      var ta = h('textarea', {}); ta.value = txt; document.body.appendChild(ta); ta.select();
      try { document.execCommand('copy') ? ok() : falha(new Error('cópia não permitida')); } catch (e) { falha(e); } ta.remove();
    });
  }
  var pingAtivo = false;
  function iniciarPing() {
    if (pingAtivo) return; pingAtivo = true;
    var enviar = function () { if (!document.hidden && eu) api('POST', 'ping', { pagina: location.hash.slice(1) || '/' }).catch(function () { /* ignora */ }); };
    enviar(); setInterval(enviar, 60000);
    document.addEventListener('visibilitychange', function () { if (!document.hidden) enviar(); });
  }
  // ---------- instalar como aplicativo (PWA)
  var pedidoInstalar = null;
  function jaInstalado() { return (window.matchMedia && matchMedia('(display-mode: standalone)').matches) || navigator.standalone === true; }
  function ehIOS() { return /iphone|ipad|ipod/i.test(navigator.userAgent); }
  function atualizarInstalar() {
    document.querySelectorAll('.instalar').forEach(function (b) { b.classList.toggle('oculto', jaInstalado() || !(pedidoInstalar || ehIOS())); });
  }
  function botaoInstalar() {
    var b = h('button', { class: 'btn sec instalar oculto', type: 'button', title: 'Instalar o painel como aplicativo', onclick: function () {
      if (pedidoInstalar) {
        pedidoInstalar.prompt();
        pedidoInstalar.userChoice.then(function () { pedidoInstalar = null; atualizarInstalar(); });
      } else if (ehIOS()) {
        alert('Para instalar no iPhone/iPad: toque no botão Compartilhar do Safari e escolha "Adicionar à Tela de Início".');
      }
    } }, '📲 Instalar como aplicativo');
    setTimeout(atualizarInstalar, 0);
    return b;
  }
  window.addEventListener('beforeinstallprompt', function (e) { e.preventDefault(); pedidoInstalar = e; atualizarInstalar(); });
  window.addEventListener('appinstalled', function () { pedidoInstalar = null; atualizarInstalar(); });
  if ('serviceWorker' in navigator) navigator.serviceWorker.register('/admin/sw.js', { scope: '/admin/' }).catch(function () {});

  function abrirSugestao(titulo) {
    var texto = h('textarea', { rows: 5, placeholder: 'Descreva a sugestão ou o problema encontrado' }), msg = h('div', { class: 'oculto' });
    var pagina = (titulo || 'Painel') + ' (' + (location.hash || '#/') + ')';
    var fundo = modal([h('h3', {}, 'Enviar sugestão'),
      h('p', { class: 'dica' }, 'Página: ' + pagina + ' · Enviada por: ' + eu.nome),
      texto, msg,
      h('p', {}, [h('button', { class: 'btn', onclick: function () {
        api('POST', 'sugestoes', { pagina: pagina, texto: texto.value }).then(function () { aviso(msg, 'Sugestão enviada. Obrigado!', 'ok'); setTimeout(function () { fundo.remove(); }, 1200); })
          .catch(function (e) { aviso(msg, e.message, 'erro'); });
      } }, 'Enviar'), ' ', h('button', { class: 'btn sec', onclick: function () { fundo.remove(); } }, 'Cancelar')])]);
  }

  function casca(ativo, titulo, conteudo, acoesTopo) {
    iniciarPing();
    var tema = h('button', { class: 'icone', type: 'button', title: 'Alternar tema claro/escuro', onclick: function () {
      var n = document.documentElement.getAttribute('data-tema') === 'escuro' ? 'claro' : 'escuro';
      document.documentElement.setAttribute('data-tema', n);
      try { localStorage.setItem('sc-tema', n); } catch (e) { /* sem armazenamento */ }
    } }, '◐');
    var link = function (rota, rotulo, sub) { return h('a', { class: (sub ? 'sub ' : '') + (ativo === rota ? 'ativo' : ''), href: '#/' + rota }, rotulo); };
    var nav = h('nav', { class: 'nav' }, [
      soCandidato() ? null : link('', 'Dashboard'),
      (area('noticias') || area('escrever') || area('revisao')) ? link('noticias', 'Notícias') : null,
      area('paginas') ? link('paginas', 'Páginas Dinâmicas') : null,
      podeTcc() ? link('tcc', 'TCC') : null,
      tem('Coordenador') ? link('creditos', 'Créditos') : null,
      tem('Coordenador') ? link('usuarios', 'Usuários') : null,
      area('organograma') ? link('organograma', 'Organograma') : null,
      tem('Coordenador') ? link('configuracoes', 'Configurações') : null,
    ]);
    var lateral = h('aside', { class: 'lateral' }, [
      h('div', { class: 'marca' }, [h('img', { src: '/assets/favicon-48.png', width: 24, height: 24, alt: '' }), h('span', {}, 'Se Liga Contador')]), nav,
      h('div', { class: 'rodape-lat' }, [
        h('a', { class: 'quem' + (ativo === 'perfil' ? ' ativo' : ''), href: '#/perfil', title: 'Abrir meu perfil (' + eu.email + ')' }, eu.nome),
        h('button', { class: 'icone', type: 'button', title: 'Trocar minha senha', onclick: trocarSenha }, '🔑'),
        tema,
        h('button', { class: 'icone', type: 'button', title: 'Sair', onclick: function () {
          api('POST', 'logout', {}).then(function () { eu = null; boot(); });
        } }, '⎋'),
      ]),
      h('button', { class: 'btn sec sugestao', type: 'button', title: 'Enviar uma sugestão sobre esta página', onclick: function () { abrirSugestao(titulo); } }, '💡 Sugestão'),
      botaoInstalar(),
    ]);
    var topo = h('div', { class: 'topo-pag' }, [h('h1', {}, titulo), acoesTopo || null]);
    var faixa = eu.visao_de ? h('div', { class: 'faixa-visao' }, [
      h('span', {}, 'Visualizando como ' + eu.nome + ' (somente leitura). Você é ' + eu.visao_de.nome + '.'),
      h('button', { class: 'btn mini', type: 'button', onclick: function () { api('POST', 'visao/sair', {}).then(function () { location.hash = '#/usuarios'; boot(); }); } }, 'Voltar ao meu usuário')]) : null;
    raiz.replaceChildren.apply(raiz, [faixa, h('div', { class: 'app' }, [lateral, h('main', { class: 'conteudo' }, [topo, conteudo])])].filter(Boolean));
  }

  function modal(corpo) {
    var fundo = h('div', { class: 'modal', onclick: function (e) { if (e.target === fundo) fundo.remove(); } }, h('div', {}, corpo));
    document.body.appendChild(fundo);
    return fundo;
  }

  // ---------- notificações em pop (novidades desde a última vez que esta pessoa viu)
  var notifTimer = null, notifUsuario = null;
  function chaveVisto() { return 'notif_visto_' + (eu ? eu.id : 0); }
  function lerVisto() { try { return localStorage.getItem(chaveVisto()) || ''; } catch (e) { return ''; } }
  function gravarVisto(v) { try { localStorage.setItem(chaveVisto(), v); } catch (e) {} }
  function caixaPops() {
    var c = document.getElementById('pops');
    if (!c) { c = h('div', { id: 'pops', class: 'pops', 'aria-live': 'polite' }); document.body.appendChild(c); }
    return c;
  }
  function pop(icone, titulo, texto, destino) {
    var el = h('div', { class: 'pop' }, [
      h('div', { class: 'pop-corpo', role: destino ? 'link' : null, tabindex: destino ? 0 : null, onclick: function () { if (destino) location.hash = destino; el.remove(); } }, [
        h('b', {}, icone + ' ' + titulo), h('span', {}, texto)]),
      h('button', { class: 'pop-x', type: 'button', title: 'Fechar', onclick: function () { el.remove(); } }, '×')]);
    caixaPops().appendChild(el);
    while (caixaPops().children.length > 6) caixaPops().firstChild.remove();
  }
  function mostrarNotificacoes(itens) {
    var grupos = { enviada: [], rascunho: [], inscricao: [] };
    itens.forEach(function (x) { if (grupos[x.tipo]) grupos[x.tipo].push(x); });
    var cfg = {
      enviada: ['📨', 'Matéria enviada para revisão', 'Matérias enviadas para revisão', '#/noticias'],
      rascunho: ['📝', 'Novo rascunho', 'Novos rascunhos de liderados', '#/noticias'],
      inscricao: ['🙋', 'Nova pré-inscrição de Creditante', 'Novas pré-inscrições de Creditante', '#/usuarios']
    };
    Object.keys(grupos).forEach(function (t) {
      var g = grupos[t]; if (!g.length) return; var c = cfg[t];
      if (g.length > 3) { pop(c[0], g.length + ' ' + c[2].toLowerCase(), g.slice(0, 3).map(function (x) { return x.titulo; }).join('; ') + '…', c[3]); return; }
      g.forEach(function (x) {
        pop(c[0], c[1], x.titulo + (x.autor && t !== 'inscricao' ? ' — ' + x.autor : ''), t === 'inscricao' ? c[3] : '#/noticias/' + x.id);
      });
    });
  }
  function checarNotificacoes() {
    if (!eu || eu.visao_de || document.hidden) return;
    var desde = lerVisto();
    api('GET', 'notificacoes' + (desde ? '?desde=' + encodeURIComponent(desde) : '')).then(function (r) {
      gravarVisto(r.agora);
      if (r.itens.length) mostrarNotificacoes(r.itens);
    }).catch(function () {});
  }
  function iniciarNotificacoes() {
    if (!eu || eu.visao_de || soCandidato()) return;
    if (notifUsuario === eu.id) return;
    notifUsuario = eu.id;
    checarNotificacoes();
    clearInterval(notifTimer);
    notifTimer = setInterval(checarNotificacoes, 60000);
    document.addEventListener('visibilitychange', function () { if (!document.hidden) checarNotificacoes(); });
  }

  // ---------- esqueci minha senha / criar nova senha pelo link do e-mail
  function telaEsqueci() {
    var email = h('input', { type: 'email', autocomplete: 'username' }), msg = h('div', { class: 'oculto' });
    var enviar = function () {
      api('POST', 'esqueci', { email: email.value }).then(function (r) { aviso(msg, r.mensagem, 'ok'); }).catch(function (e) { aviso(msg, e.message, 'erro'); });
    };
    raiz.replaceChildren(h('div', { class: 'login' }, h('div', { class: 'caixa' }, [
      h('h1', {}, 'Esqueci minha senha'),
      h('p', { class: 'dica' }, 'Informe o e-mail do seu cadastro. Enviaremos um link para você criar uma nova senha, sem precisar da antiga.'),
      h('label', {}, 'E-mail'), email, msg,
      h('p', {}, h('button', { class: 'btn', onclick: enviar }, 'Enviar link')),
      h('p', { class: 'dica' }, h('a', { href: '#', onclick: function (e) { e.preventDefault(); telaLogin(false); } }, 'Voltar para entrar')),
    ])));
    email.focus();
  }

  function telaRedefinir(token) {
    var nova = h('input', { type: 'password', autocomplete: 'new-password' }), conf = h('input', { type: 'password', autocomplete: 'new-password' }), msg = h('div', { class: 'oculto' });
    var salvar = function () {
      if (nova.value !== conf.value) { aviso(msg, 'As senhas não são iguais.', 'erro'); return; }
      api('POST', 'redefinir', { token: token, senha: nova.value }).then(function () {
        aviso(msg, 'Senha alterada. Você já pode entrar.', 'ok');
        setTimeout(function () { location.hash = ''; telaLogin(false); }, 1500);
      }).catch(function (e) { aviso(msg, e.message, 'erro'); });
    };
    raiz.replaceChildren(h('div', { class: 'login' }, h('div', { class: 'caixa' }, [
      h('h1', {}, 'Criar nova senha'),
      h('label', {}, 'Nova senha (10 caracteres ou mais)'), nova, h('label', {}, 'Repita a nova senha'), conf, msg,
      h('p', {}, h('button', { class: 'btn', onclick: salvar }, 'Salvar nova senha')),
    ])));
    nova.focus();
  }

  function trocarSenha() {
    var atual = h('input', { type: 'password', autocomplete: 'current-password' });
    var nova = h('input', { type: 'password', autocomplete: 'new-password' });
    var msg = h('div', { class: 'oculto' });
    var m = modal([
      h('h2', {}, 'Trocar minha senha'), h('label', {}, 'Senha atual'), atual, h('label', {}, 'Nova senha (10 caracteres ou mais)'), nova, msg,
      h('div', { class: 'linha' }, [
        h('button', { class: 'btn', onclick: function () {
          api('PUT', 'eu/senha', { atual: atual.value, nova: nova.value }).then(function () { m.remove(); }).catch(function (e) { aviso(msg, e.message, 'erro'); });
        } }, 'Salvar'),
        h('button', { class: 'btn sec', onclick: function () { m.remove(); } }, 'Cancelar'),
      ]),
    ]);
  }



  // foto de usuário: escolhe a imagem, recorta em quadrado no navegador e envia ao Drive (caminho = 'eu/foto' ou 'usuarios/ID/foto')
  function blocoFoto(o) {
    var msgFoto = h('div', { class: 'oculto' });
    var img = o.fotoId ? h('img', { class: 'foto-perfil', src: '/img/' + encodeURIComponent(o.fotoId) + '?w=400&v=' + Date.now(), alt: 'Foto' }) : h('div', { class: 'foto-perfil vazia' }, 'Sem foto');
    var previa = h('div', { class: 'foto-box' }, img), preparada = null;
    var arq = h('input', { type: 'file', accept: 'image/jpeg,image/png,image/webp', disabled: o.desativado });
    var enviar = h('button', { class: 'btn', type: 'button', disabled: true, onclick: function () {
      enviar.disabled = true; aviso(msgFoto, 'Enviando ao Drive…', 'ok');
      api('POST', o.caminho, { imagem: preparada }).then(function (r) { aviso(msgFoto, 'Foto salva no Drive como "' + r.arquivo + '".', 'ok'); })
        .catch(function (e) { enviar.disabled = false; aviso(msgFoto, e.message, 'erro'); });
    } }, 'Enviar foto');
    // recebe um arquivo/Blob de imagem (do computador ou da área de transferência), recorta em quadrado e mostra a prévia
    function usarImagem(f) {
      enviar.disabled = true; preparada = null;
      if (!f) return;
      if (f.size > 15 * 1024 * 1024) { aviso(msgFoto, 'Escolha uma imagem de até 15 MB.', 'erro'); return; }
      var lr = new FileReader();
      lr.onload = function () {
        var im = new Image();
        im.onload = function () {
          var lado = Math.min(im.width, im.height), cv = document.createElement('canvas');
          cv.width = cv.height = 480;
          cv.getContext('2d').drawImage(im, (im.width - lado) / 2, (im.height - lado) / 2, lado, lado, 0, 0, 480, 480);
          preparada = cv.toDataURL('image/jpeg', 0.85);
          previa.replaceChildren(h('img', { class: 'foto-perfil', src: preparada, alt: 'Prévia da foto' }));
          limparAviso(msgFoto); enviar.disabled = false;
        };
        im.onerror = function () { aviso(msgFoto, 'Não foi possível ler essa imagem.', 'erro'); };
        im.src = lr.result;
      };
      lr.readAsDataURL(f);
    }
    arq.addEventListener('change', function () { usarImagem(arq.files && arq.files[0]); });
    var colar = h('button', { class: 'btn sec', type: 'button', disabled: o.desativado, title: 'Cola a imagem copiada (Ctrl+V também funciona nesta tela)', onclick: function () {
      if (!navigator.clipboard || !navigator.clipboard.read) { aviso(msgFoto, 'Este navegador não permite colar por botão. Use Ctrl+V.', 'erro'); return; }
      navigator.clipboard.read().then(function (itens) {
        for (var i = 0; i < itens.length; i++) {
          var tipo = itens[i].types.filter(function (t) { return t.indexOf('image/') === 0; })[0];
          if (tipo) { itens[i].getType(tipo).then(usarImagem); return; }
        }
        aviso(msgFoto, 'Não há imagem na área de transferência.', 'erro');
      }).catch(function () { aviso(msgFoto, 'Não consegui ler a área de transferência. Autorize o acesso ou use Ctrl+V.', 'erro'); });
    } }, 'Colar imagem');
    // Ctrl+V em qualquer ponto da tela (fora de campos de texto) cola a imagem na foto; o ouvinte se desfaz quando o bloco sai da tela
    function aoColar(ev) {
      if (!previa.isConnected) { document.removeEventListener('paste', aoColar); return; }
      if (o.desativado) return;
      var alvo = ev.target && ev.target.tagName;
      if (alvo === 'INPUT' || alvo === 'TEXTAREA') return;
      var its = (ev.clipboardData && ev.clipboardData.items) || [];
      for (var i = 0; i < its.length; i++) {
        if (its[i].type.indexOf('image/') === 0) { ev.preventDefault(); usarImagem(its[i].getAsFile()); return; }
      }
    }
    document.addEventListener('paste', aoColar);
    return h('div', { class: 'caixa' }, [h('h3', {}, 'Foto'),
      h('p', { class: 'dica' }, o.driveOk === false ? 'O envio ao Drive ainda não está configurado.' : 'A imagem é recortada em quadrado e gravada na pasta de imagens do Drive com o nome completo (' + o.nome + '.jpg). Você pode escolher o arquivo, clicar em Colar imagem ou usar Ctrl+V. Uma nova foto substitui a anterior. Se você colar o arquivo com esse nome direto na pasta do Drive, ele é usado automaticamente.'),
      previa, h('p', {}, [arq, ' ', colar]), msgFoto, h('p', {}, enviar)]);
  }

  // ---------- meu perfil
  // alvoId = null: o próprio perfil; com id (só Coordenador): a mesma tela do usuário escolhido, com os campos de administração no lugar de "Minibiografia e acesso"
  function telaPerfil(alvoId) {
    var ext = alvoId != null;
    var corpo = h('div', {}, h('p', { class: 'dica' }, 'Carregando…'));
    casca(ext ? 'usuarios' : 'perfil', ext ? 'Editar usuário' : 'Meu perfil', corpo);
    var somenteLeitura = !ext && !!eu.visao_de;
    Promise.all([api('GET', ext ? 'usuarios/' + alvoId + '/perfil' : 'eu/perfil'), api('GET', ext ? 'xp?usuario=' + alvoId : 'xp').catch(function () { return null; }), api('GET', ext ? 'creditos/usuario/' + alvoId : 'creditos/meu').catch(function () { return null; })]).then(function (rs) {
      var p = rs[0], xpd = rs[1], cre = rs[2];
      var c = p.contagem, est = p.estrelas;
      var cartao = function (t, n, sub) { return h('div', { class: 'cartao' }, [h('div', { class: 't' }, t), h('div', { class: 'n' }, String(n)), h('div', { class: 't' }, sub || '')]); };
      var cartoes = h('div', { class: 'cartoes' }, [
        cartao('Rascunhos', c.rascunho, c.devolvidas ? c.devolvidas + ' devolvida' + (c.devolvidas === 1 ? '' : 's') + ' para ajustes' : 'em elaboração'),
        cartao('Em revisão', c.enviada, 'aguardando o líder'),
        cartao('Aprovadas', c.aprovada, 'aguardando publicação'),
        cartao('Publicadas', c.publicada, p.meta_materias != null ? 'meta: ' + p.meta_materias + ' matérias' : 'no site'),
        cartao('Estrelas dos leitores', est.votos ? '★ ' + est.media.toFixed(2).replace('.', ',') : '—', est.votos ? 'soma ' + est.soma + ' · ' + est.votos + ' voto' + (est.votos === 1 ? '' : 's') : 'ainda sem avaliações'),
        cartao('Créditos', String(p.saldo).replace('.', ','), p.lider_nome ? 'líder: ' + p.lider_nome : ''),
      ]);

      var rv = p.revisao, painelRev = null;
      if (rv) {
        var dias = rv.mais_antiga ? Math.max(0, Math.floor((Date.now() - new Date(rv.mais_antiga).getTime()) / 86400000)) : null;
        var cartaoRev = function (t, n, sub, rota) { return h(rota && !somenteLeitura ? 'button' : 'div', { type: rota ? 'button' : null, class: 'cartao' + (rota && !somenteLeitura ? ' clic' : ''), onclick: rota && !somenteLeitura ? function () { irPara(rota); } : null }, [h('div', { class: 't' }, t), h('div', { class: 'n' }, String(n)), h('div', { class: 't' }, sub || '')]); };
        painelRev = h('div', {}, [h('h3', {}, 'Desempenho como revisor'),
          h('p', { class: 'dica' }, rv.escopo === 'todos' ? 'Considera as matérias de todos os creditantes.' : 'Considera as matérias dos ' + rv.liderados + ' creditante' + (rv.liderados === 1 ? '' : 's') + ' que você lidera.'),
          h('div', { class: 'cartoes' }, [
            cartaoRev('Aguardando minha revisão', rv.fila, dias === null ? 'fila vazia' : 'a mais antiga há ' + dias + (dias === 1 ? ' dia' : ' dias'), 'revisao'),
            cartaoRev('Devolvidas p/ ajustes', rv.devolvidas, 'aguardando o autor corrigir'),
            cartaoRev('Aprovadas por mim', rv.aprovadas, rv.aguardando_publicacao + ' aguardando publicação'),
            cartaoRev('Publicadas após minha aprovação', rv.publicadas, 'no site'),
            cartaoRev('Estrelas das que aprovei', rv.estrelas.votos ? '★ ' + rv.estrelas.media.toFixed(2).replace('.', ',') : '—', rv.estrelas.votos ? 'soma ' + rv.estrelas.soma + ' · ' + rv.estrelas.votos + ' voto' + (rv.estrelas.votos === 1 ? '' : 's') : 'ainda sem avaliações'),
            cartaoRev('Créditos de revisão', String(rv.creditos.valor).replace('.', ','), rv.creditos.n + ' lançamento' + (rv.creditos.n === 1 ? '' : 's')),
          ]),
          rv.equipe ? h('div', {}, [h('h3', {}, 'Minha equipe: meta individual e progresso'),
            h('p', { class: 'dica' }, 'Progresso = matérias aprovadas ou publicadas ÷ meta individual. Só você e a coordenação veem as metas.'),
            h('table', {}, [h('thead', {}, h('tr', {}, ['Creditante', 'Meta (matérias)', 'Aprovadas ou publicadas', 'Publicadas', 'Em andamento', 'Progresso'].map(function (c) { return h('th', {}, c); }))),
              h('tbody', {}, rv.equipe.length ? rv.equipe.map(function (x) {
                var pc = x.meta > 0 ? Math.round(100 * x.validadas / x.meta) + '%' : '—';
                return h('tr', {}, [h('td', {}, x.nome), h('td', {}, String(x.meta)), h('td', {}, String(x.validadas)), h('td', {}, String(x.publicadas)), h('td', {}, String(x.em_andamento)), h('td', {}, pc)]);
              }) : h('tr', {}, h('td', { colspan: 6 }, 'Você ainda não tem creditantes na equipe.')))])]) : null]);
      }
      var caixaFoto = blocoFoto({ caminho: ext ? 'usuarios/' + alvoId + '/foto' : 'eu/foto', nome: p.nome, fotoId: p.foto_drive_id, driveOk: p.drive_ok, desativado: somenteLeitura });
      if (ext) {
        var msgAtivo = h('div', { class: 'oculto' });
        caixaFoto.appendChild(h('div', {}, [msgAtivo, h('p', {}, [p.ativo
          ? h('button', { class: 'btn sec', type: 'button', title: 'O usuário deixa de conseguir entrar; matérias e créditos são mantidos', onclick: function () {
            if (!confirm('Inativar ' + p.nome + '? O acesso dele(a) será bloqueado e as sessões abertas encerradas. Matérias e créditos são mantidos.')) return;
            api('POST', 'usuarios/' + alvoId + '/ativo', { ativo: false }).then(function () { telaPerfil(alvoId); }).catch(function (e) { aviso(msgAtivo, e.message, 'erro'); });
          } }, 'Inativar usuário')
          : h('button', { class: 'btn', type: 'button', onclick: function () {
            api('POST', 'usuarios/' + alvoId + '/ativo', { ativo: true }).then(function () { telaPerfil(alvoId); }).catch(function (e) { aviso(msgAtivo, e.message, 'erro'); });
          } }, 'Reativar usuário'), p.ativo ? null : h('span', { class: 'dica' }, ' Usuário inativo: não consegue entrar.')].filter(Boolean))]));
      }

      // biografia e e-mail
      var bio = h('textarea', { rows: 6, maxlength: 800, disabled: somenteLeitura, placeholder: 'Conte em poucas linhas quem você é, seu curso e seus interesses.' }); bio.value = p.bio || '';
      var cont = h('span', { class: 'dica' }, bio.value.length + '/800');
      bio.addEventListener('input', function () { cont.textContent = bio.value.length + '/800'; });
      var email = h('input', { type: 'email', value: p.email, disabled: somenteLeitura, autocomplete: 'email' });
      var senhaAtual = h('input', { type: 'password', autocomplete: 'current-password', disabled: somenteLeitura });
      var msgDados = h('div', { class: 'oculto' });
      var celular = h('input', { type: 'tel', inputmode: 'tel', placeholder: '(65) 99999-9999', autocomplete: 'tel', disabled: somenteLeitura }), celularPronto = false;
      var caixaDados = h('div', { class: 'caixa' }, [h('h3', {}, 'Minibiografia e acesso'),
        h('label', {}, 'Nome (definido pelo Coordenador)'), h('input', { type: 'text', value: p.nome, disabled: true }),
        h('label', {}, 'Minibiografia (aparece na sua página de autor, no site)'), bio, cont,
        h('label', {}, 'E-mail'), email,
        ext ? null : h('label', {}, 'WhatsApp com DDD (só você e a coordenação veem)'), ext ? null : celular,
        h('label', {}, 'Senha atual (só para trocar o e-mail)'), senhaAtual, msgDados,
        somenteLeitura ? h('p', { class: 'dica' }, 'Modo visualização: edição desativada.') : null]);
      // Salvar e Trocar senha ficam embaixo da foto (coluna da esquerda)
      if (!ext) caixaFoto.appendChild(h('p', { class: 'rodape-foto' }, [h('button', { class: 'btn', type: 'button', disabled: somenteLeitura, onclick: function () {
          api('PUT', 'eu/perfil', celularPronto ? { bio: bio.value, email: email.value, senha_atual: senhaAtual.value, celular: celular.value } : { bio: bio.value, email: email.value, senha_atual: senhaAtual.value }).then(function () { senhaAtual.value = ''; aviso(msgDados, 'Dados salvos.', 'ok'); })
            .catch(function (e) { aviso(msgDados, e.message, 'erro'); });
        } }, 'Salvar'), ' ', h('button', { class: 'btn sec', type: 'button', disabled: somenteLeitura, onclick: trocarSenha }, 'Trocar senha')]));

      // minhas matérias
      var linhas = p.materias.map(function (x) {
        return h('tr', {}, [h('td', {}, String(x.id)), h('td', {}, x.titulo), h('td', {}, (SIT[x.status] || x.status) + (x.status === 'rascunho' && x.obs_revisao ? ' (devolvida)' : '')), h('td', {}, estrelasTxt(x.soma, x.votos)),
          h('td', { class: 'acoes' }, (area('noticias') || area('escrever')) && !somenteLeitura ? h('button', { class: 'btn sec mini', onclick: function () { irPara('#/noticias/' + x.id); } }, 'Abrir') : '')]);
      });
      var tabela = h('div', { class: 'caixa' }, [h('h3', {}, ext ? 'Matérias do usuário' : 'Minhas matérias'),
        h('table', {}, [h('thead', {}, h('tr', {}, ['ID', 'Título', 'Situação', 'Estrelas dos leitores', ''].map(function (c) { return h('th', {}, c); }))),
          h('tbody', {}, linhas.length ? linhas : h('tr', {}, h('td', { colspan: 5 }, 'Nenhuma matéria sua ainda.')))])]);

      // índice XP do usuário
      var xpBox = null;
      if (xpd && xpd.eu) {
        var cx = function (t, v, sub) { return h('div', { class: 'cartao' }, [h('div', { class: 't' }, t), h('div', { class: 'n' }, String(v)), h('div', { class: 't' }, sub || '')]); };
        xpBox = h('div', {}, [h('h3', {}, 'Meu XP'),
          h('div', { class: 'cartoes' }, [cx('XP', xpd.eu.xp, xpd.posicao + 'º entre ' + xpd.total), cx('Matérias publicadas', xpd.eu.materias, '× ' + xpd.pesos.materia), cx('Sugestões aceitas', xpd.eu.sugestoes, '× ' + xpd.pesos.sugestao), cx('Dias com acesso', xpd.eu.acessos, '× ' + xpd.pesos.acesso)])]);
      }
      // extrato de horas creditadas
      var extBox = null;
      if (cre && (cre.extrato.length || p.saldo || p.perfis.indexOf('Creditante') >= 0 || p.perfis.indexOf('Líder') >= 0)) {
        var rotP = { autor: 'Autor da matéria', lider: 'Líder (aprovação)' }, nm = function (v) { return String(v).replace('.', ','); };
        extBox = h('div', { class: 'caixa' }, [h('h3', {}, 'Extrato de horas creditadas'),
          h('p', { class: 'dica' }, 'Saldo: ' + nm(cre.saldo) + (p.meta_creditos != null ? ' · meta: ' + nm(p.meta_creditos) : '')),
          h('table', {}, [h('thead', {}, h('tr', {}, ['Data', 'Matéria', 'Papel', 'Créditos'].map(function (x) { return h('th', {}, x); }))),
            h('tbody', {}, cre.extrato.length ? cre.extrato.map(function (x) { return h('tr', {}, [h('td', {}, fmt(x.criado_em)), h('td', {}, x.noticia_titulo || '—'), h('td', {}, rotP[x.papel] || x.papel), h('td', {}, nm(x.valor))]); }) : h('tr', {}, h('td', { colspan: 4 }, 'Nenhum crédito lançado ainda.')))])]);
      }
      // histórico escolar (CRA e extensão pendente): ver e reenviar atualizado
      var boxHist = h('div', { class: 'caixa' + (ext ? ' oculto' : '') });
      if (!ext) api('GET', 'eu/historico').then(function (hs) {
        celular.value = hs.celular || ''; celularPronto = true;
        var nm = function (v) { return String(v).replace('.', ','); };
        var msgH = h('div', { class: 'oculto' }), arq = h('input', { type: 'file', class: 'arq-oculto', accept: 'application/pdf,.pdf', disabled: somenteLeitura });
        var carregarH = window.Historico ? Promise.resolve() : new Promise(function (ok, no) { var sc = document.createElement('script'); sc.src = '/assets/historico.js'; sc.onload = ok; sc.onerror = function () { no(new Error('Não foi possível carregar o leitor do histórico.')); }; document.head.appendChild(sc); });
        arq.addEventListener('change', function () {
          var f = arq.files && arq.files[0]; if (!f) return;
          aviso(msgH, 'Lendo o histórico…', 'ok');
          carregarH.then(function () { return window.Historico.ler(f); }).then(function (d) {
            if (!confirm('Enviar o histórico emitido em ' + window.Historico.formatarEmissao(d.emitido_em) + '?\nCRA ' + nm(d.cra) + ' · extensão pendente ' + d.extensao_pendente + ' h')) { arq.value = ''; limparAviso(msgH); return; }
            return api('PUT', 'eu/historico', d).then(function (r) { aviso(msgH, 'Histórico enviado. CRA ' + nm(r.cra) + ' · extensão pendente ' + r.extensao_pendente + ' h' + (r.meta_materias != null ? ' · nova meta: ' + r.meta_materias + ' matéria(s).' : '.'), 'ok'); arq.value = ''; });
          }).catch(function (e) { aviso(msgH, e.message, 'erro'); arq.value = ''; });
        });
        boxHist.replaceChildren(h('h3', {}, 'Meu histórico escolar'),
          h('p', {}, hs.enviado ? 'CRA ' + nm(hs.cra) + ' · extensão pendente ' + hs.extensao_pendente + ' h · histórico emitido em ' + window.fmtEmissao(hs.emitido_em) + (hs.meta_materias != null ? ' · meta: ' + hs.meta_materias + ' matéria(s)' : '') : 'Nenhum histórico enviado ainda.'),
          h('p', { class: 'dica' }, hs.candidato ? 'Sua pré-inscrição está em análise. Se for aceito no projeto, envie aqui o histórico atualizado para recalcular a sua meta.' : 'Envie um histórico mais recente (emitido no SIGAA) para recalcular a sua meta de produção.'),
          h('label', { class: 'btn sec envio-arq' }, ['Escolher o PDF do histórico', arq]), msgH);
      }).catch(function () { boxHist.className = 'oculto'; });
      var caixaAdm = ext ? caixaAdminUsuario(alvoId, p) : null;
      if (ext) caixaFoto.appendChild(h('p', { class: 'rodape-foto' }, [h('button', { class: 'btn', type: 'button', onclick: caixaAdm._salvar }, 'Salvar'), ' ', h('button', { class: 'btn sec', type: 'button', onclick: function () { irPara('#/usuarios'); } }, 'Voltar')]));
      var topo = h('div', { class: 'perfil-topo' }, [caixaFoto, ext ? caixaAdm : caixaDados]);
      corpo.replaceChildren.apply(corpo, (soCandidato() && !ext ? [topo, boxHist] : [topo, boxHist, cartoes, painelRev, xpBox, extBox, tabela]).filter(Boolean));
    }).catch(function (e) { corpo.replaceChildren(h('p', { class: 'msg erro' }, e.message)); });
  }

  // ---------- login e instalação
  function telaLogin(setup) {
    var nome = h('input', { type: 'text', autocomplete: 'name' });
    var email = h('input', { type: 'email', autocomplete: 'username' });
    var senha = h('input', { type: 'password', autocomplete: setup ? 'new-password' : 'current-password' });
    var token = h('input', { type: 'password' });
    var msg = h('div', { class: 'oculto' }), avisoInicial = h('p', { class: 'dica aviso-inicial' });
    function enviar() {
      var req = setup
        ? api('POST', 'setup', { token: token.value, nome: nome.value, email: email.value, senha: senha.value })
        : api('POST', 'login', { email: email.value, senha: senha.value });
      req.then(function () { boot(); }).catch(function (e) { aviso(msg, e.message, 'erro'); });
    }
    [email, senha, token].forEach(function (i) { i.addEventListener('keydown', function (e) { if (e.key === 'Enter') enviar(); }); });
    raiz.replaceChildren(h('div', { class: 'login' }, h('div', { class: 'caixa' }, [
      h('h1', {}, setup ? 'Instalação: criar o primeiro usuário' : 'Entrar'),
      setup ? [h('label', {}, 'Token de instalação (SETUP_TOKEN)'), token, h('label', {}, 'Nome'), nome] : null,
      h('label', {}, 'E-mail'), email, h('label', {}, setup ? 'Senha (10 caracteres ou mais)' : 'Senha'), senha, msg,
      h('p', {}, h('button', { class: 'btn', onclick: enviar }, setup ? 'Criar e entrar' : 'Entrar')),
      setup ? null : h('p', { class: 'dica' }, h('a', { href: '#', onclick: function (e) { e.preventDefault(); telaEsqueci(); } }, 'Esqueci minha senha')),
      setup ? null : avisoInicial,
    ])));
    if (!setup) api('GET', 'aviso-login').then(function (r) {
      if (r.senha_inicial) avisoInicial.replaceChildren(h('b', {}, 'Primeiro acesso? '), 'Entre com o seu e-mail e a senha inicial ', h('b', {}, r.senha_inicial), ' (os números de 0 a 9). Ao entrar pela primeira vez, o sistema pede que você crie uma nova senha.');
    }).catch(function () {});
    (setup ? token : email).focus();
  }

  // primeiro acesso com a senha inicial: não libera o painel até criar uma senha nova
  function telaTrocaObrigatoria() {
    var atual = h('input', { type: 'password', autocomplete: 'current-password' });
    var nova = h('input', { type: 'password', autocomplete: 'new-password' });
    var conf = h('input', { type: 'password', autocomplete: 'new-password' });
    var msg = h('div', { class: 'oculto' });
    function salvar() {
      if (nova.value !== conf.value) { aviso(msg, 'A confirmação não é igual à nova senha.', 'erro'); return; }
      api('PUT', 'eu/senha', { atual: atual.value, nova: nova.value }).then(function () { boot(); }).catch(function (e) { aviso(msg, e.message, 'erro'); });
    }
    [atual, nova, conf].forEach(function (i) { i.addEventListener('keydown', function (e) { if (e.key === 'Enter') salvar(); }); });
    raiz.replaceChildren(h('div', { class: 'login' }, h('div', { class: 'caixa' }, [
      h('h1', {}, 'Crie sua nova senha'),
      h('p', { class: 'dica' }, 'Este é o seu primeiro acesso (ou sua senha foi redefinida). Por segurança, troque a senha inicial por uma só sua antes de continuar.'),
      h('label', {}, 'Senha atual (a inicial)'), atual, h('label', {}, 'Nova senha (10 caracteres ou mais, diferente da inicial)'), nova, h('label', {}, 'Repita a nova senha'), conf, msg,
      h('p', {}, [h('button', { class: 'btn', onclick: salvar }, 'Salvar e entrar'), ' ', h('button', { class: 'btn sec', onclick: function () { api('POST', 'logout', {}).then(function () { eu = null; boot(); }); } }, 'Sair')]),
    ])));
    atual.focus();
  }

  // ---------- dashboard
  // meta global de publicações: creditantes × horas por ano (semestre = metade)
  function metaGlobal(g) {
    var caixa = h('div', { class: 'caixa' }, h('h2', {}, 'Meta global de publicações'));
    if (!g || !(g.horas_ano > 0)) { caixa.appendChild(h('p', { class: 'dica' }, 'Defina a meta de créditos em Configurações › Créditos para exibir a meta global.')); return caixa; }
    var fmtn = function (v) { return String(Math.round(v * 10) / 10).replace('.', ','); };
    var metaAno = g.creditantes * g.horas_ano, metaSem = metaAno / 2, ma = g.valor_materia > 0 ? metaAno / g.valor_materia : 0;
    var linha = function (rot, v, meta, sufixo) {
      var pc = meta > 0 ? Math.round((100 * v) / meta) : 0;
      return h('div', { class: 'meta-cel' }, [h('span', {}, rot + ': ' + fmtn(v) + ' de ' + fmtn(meta) + ' ' + sufixo + ' (' + pc + '%)'), h('progress', { max: 100, value: Math.min(100, pc) })]);
    };
    caixa.appendChild(h('p', { class: 'dica' }, g.creditantes + ' creditantes × ' + fmtn(g.horas_ano) + ' h/ano = ' + fmtn(metaAno) + ' h/ano (' + fmtn(g.horas_ano / 2) + ' h por semestre por creditante, ' + fmtn(metaSem) + ' h no semestre)' + (ma ? ' · equivale a ' + fmtn(ma) + ' matérias por ano' : '') + '.'));
    caixa.appendChild(linha('Ano', g.cred_ano, metaAno, 'h'));
    caixa.appendChild(linha('Semestre atual (' + g.semestre + 'º)', g.cred_sem, metaSem, 'h'));
    caixa.appendChild(h('p', { class: 'dica' }, 'Matérias publicadas: ' + g.mat_ano + ' no ano · ' + g.mat_sem + ' no semestre. Horas = créditos lançados.'));
    return caixa;
  }

  // gráfico de linhas acumulado: notícias enviadas e publicadas por mês
  function graficoEvolucao(serie) {
    var caixa = h('div', { class: 'caixa' }, h('h2', {}, 'Evolução das notícias (acumulado)'));
    if (!serie.length) { caixa.appendChild(h('p', { class: 'dica' }, 'Ainda não há notícias enviadas.')); return caixa; }
    var NS = 'http://www.w3.org/2000/svg', W = 720, H = 260, L = 40, R = 16, T = 16, B = 40;
    // até ~2 meses de histórico: pontos por dia; acima disso: por mês
    var dia = (new Date(serie[serie.length - 1].dia) - new Date(serie[0].dia)) / 864e5 <= 62, grp = {}, ordem = [];
    serie.forEach(function (s) { var k = dia ? s.dia : s.dia.slice(0, 7); if (!grp[k]) { grp[k] = { mes: k, enviadas: 0, publicadas: 0 }; ordem.push(k); } grp[k].enviadas += s.enviadas; grp[k].publicadas += s.publicadas; });
    var rot = function (k) { return dia ? k.slice(8) + '/' + k.slice(5, 7) : k.slice(5) + '/' + k.slice(2, 4); };
    var ae = 0, ap = 0, pts = ordem.map(function (k) { ae += grp[k].enviadas; ap += grp[k].publicadas; return { mes: k, e: ae, p: ap }; });
    var max = Math.max(1, pts[pts.length - 1].e, pts[pts.length - 1].p), passo = Math.max(1, Math.ceil(max / 5)), topo = Math.ceil(max / passo) * passo;
    var n = pts.length, x = function (i) { return L + (n === 1 ? (W - L - R) / 2 : i * (W - L - R) / (n - 1)); }, y = function (v) { return T + (H - T - B) * (1 - v / topo); };
    var svg = document.createElementNS(NS, 'svg');
    svg.setAttribute('viewBox', '0 0 ' + W + ' ' + H); svg.setAttribute('width', '100%'); svg.setAttribute('role', 'img'); svg.setAttribute('aria-label', 'Evolução acumulada de notícias enviadas e publicadas');
    var el = function (tag, at, txt) { var e = document.createElementNS(NS, tag); Object.keys(at).forEach(function (k) { e.setAttribute(k, at[k]); }); if (txt != null) e.textContent = txt; svg.appendChild(e); return e; };
    for (var v = 0; v <= topo; v += passo) {
      el('line', { x1: L, x2: W - R, y1: y(v), y2: y(v), stroke: '#e5e7eb' });
      el('text', { x: L - 6, y: y(v) + 4, 'text-anchor': 'end', 'font-size': 11, fill: '#6b7280' }, String(v));
    }
    var cada = Math.ceil(n / 10);
    pts.forEach(function (p, i) { if (i % cada === 0 || i === n - 1) el('text', { x: x(i), y: H - B + 16, 'text-anchor': 'middle', 'font-size': 11, fill: '#6b7280' }, rot(p.mes)); });
    [['e', '#be185d', 'Enviadas'], ['p', '#0f766e', 'Publicadas']].forEach(function (c) {
      el('polyline', { points: pts.map(function (p, i) { return x(i) + ',' + y(p[c[0]]); }).join(' '), fill: 'none', stroke: c[1], 'stroke-width': 2.5, 'stroke-linejoin': 'round' });
      pts.forEach(function (p, i) { var o = el('circle', { cx: x(i), cy: y(p[c[0]]), r: 3.5, fill: c[1] }); var t = document.createElementNS(NS, 'title'); t.textContent = c[2] + ' até ' + rot(p.mes) + ': ' + p[c[0]]; o.appendChild(t); });
    });
    var u = pts[n - 1];
    caixa.appendChild(h('p', { class: 'dica' }, 'Linha rosa: enviadas (' + u.e + ') · linha verde: publicadas (' + u.p + ') · valores acumulados por ' + (dia ? 'dia' : 'mês') + '.'));
    caixa.appendChild(svg);
    return caixa;
  }

  // fluxo da matéria até o site: quatro etapas clicáveis que filtram a lista e mostram quantas matérias há em cada uma
  function fluxoEtapas(rows, aplicar, ativo) {
    var etapas = [['rascunho', 'Rascunho', 'Autor', 'Escreve, declara o uso de IA e envia.'], ['enviada', 'Em revisão', 'Líder', 'Aprova ou devolve ao autor.'],
      ['aprovada', 'Aprovada', 'Líder', 'Aguarda a publicação.'], ['publicada', 'Publicada', 'Coordenador', 'No site; crédito do autor lançado.']];
    // quantidade por seção dentro de cada etapa (só as seções que têm matérias nela)
    var porSecao = function (st) {
      var c = {};
      rows.forEach(function (x) { if (x.status === st) { var k = x.categoria || 'Sem seção'; c[k] = (c[k] || 0) + 1; } });
      var nomes = Object.keys(c).sort(function (a, b) { return a.localeCompare(b, 'pt-BR'); });
      return h('ul', { class: 'fl-cats' }, nomes.length ? nomes.map(function (k) { return h('li', {}, [h('span', {}, k), h('b', {}, String(c[k]))]); }) : h('li', { class: 'fl-vazio' }, 'nenhuma'));
    };
    var itens = etapas.map(function (e, k) {
      var n = rows.filter(function (x) { return x.status === e[0]; }).length, ch = 'etapa:' + e[0];
      return h('li', { class: 'fl-item' }, h('button', { type: 'button', class: 'fl-etapa' + (k === 3 ? ' fl-fim' : '') + (ativo === ch ? ' ativo' : ''), title: 'Clique para filtrar a lista (clique de novo para limpar)', onclick: function () { aplicar(ch, function (x) { return x.status === e[0]; }); } },
        [h('span', { class: 'fl-n' }, String(k + 1)), h('b', {}, e[1]), h('span', { class: 'fl-qtd' }, String(n)), h('span', { class: 'fl-quem' }, e[2]), h('span', { class: 'fl-txt' }, e[3]), porSecao(e[0])]));
    });
    return h('div', { class: 'caixa fl-caixa' }, [h('h3', {}, 'Caminho da matéria até o site'), h('ol', { class: 'fluxo' }, itens),
      h('p', { class: 'dica' }, 'Devolvida: volta ao autor como rascunho, com a observação do revisor. O Coordenador também pode publicar uma matéria ainda em revisão.')]);
  }

  // coloca o caminho da guia na barra de endereço sem recarregar a tela (voltar/avançar do navegador reabre a guia)
  function urlGuia(caminho) { var h0 = '#/' + caminho; if (location.hash !== h0) { try { history.pushState(null, '', h0); } catch (e) { /* sem histórico */ } } }

  function telaDashboard(guiaUrl) {
    var corpo = h('div');
    var periodo = h('select', { onchange: carregar }, [['0', 'Todo o tempo'], ['30', 'Últimos 30 dias'], ['7', 'Últimos 7 dias']].map(function (o) { return h('option', { value: o[0] }, o[1]); }));
    var ga = h('a', { class: 'btn sec', href: 'https://analytics.google.com/analytics/web/', target: '_blank', rel: 'noopener noreferrer', title: 'Abrir o Google Analytics em outra aba (entre com a conta do Google que administra o site)' }, '📊 Google Analytics');
    casca('', 'Dashboard', corpo, h('div', { class: 'linha' }, [ga, periodo]));
    // guias do Dashboard: Resumo, Mais vistas e, para o Coordenador, Ranking de XP e Créditos por Creditante
    var guiaAtual = guiaUrl || 'resumo';
    function montarGuias(resumo, vistas) {
      var xp = h('div'), cred = h('div');
      var defs = [{ id: 'resumo', r: 'Resumo', p: resumo }, { id: 'vistas', r: 'Mais vistas', p: vistas }]
        .concat(tem('Coordenador') ? [{ id: 'xp', r: 'Ranking de XP', p: xp }, { id: 'creditos', r: 'Créditos por Creditante', p: cred }] : []);
      var ir = function (id, empurrar) { guiaAtual = id; if (empurrar) urlGuia('dashboard/' + id); defs.forEach(function (g) { g.b.className = 'guia' + (g.id === id ? ' ativa' : ''); g.p.hidden = g.id !== id; }); };
      defs.forEach(function (g) { g.b = h('button', { type: 'button', class: 'guia', onclick: function () { ir(g.id, true); } }, g.r); });
      corpo.replaceChildren.apply(corpo, [h('div', { class: 'guias' }, defs.map(function (g) { return g.b; }))].concat(defs.map(function (g) { return g.p; })));
      ir(defs.some(function (g) { return g.id === guiaAtual; }) ? guiaAtual : 'resumo');
      return { resumo: resumo, xp: xp, cred: cred };
    }
    function carregar() {
      api('GET', 'dashboard?dias=' + periodo.value).then(function (d) {
        var c = function (t, n, s) { return h('div', { class: 'cartao' }, [h('div', { class: 't' }, t), h('div', { class: 'n' }, String(n)), h('div', { class: 't' }, s || '')]); };
        var paineis = montarGuias(
          h('div', {}, [h('div', { class: 'cartoes' }, [
            c('Notícias', d.noticias, d.noticias_mes + ' no último mês'),
            c('Notícias publicadas', d.publicadas), c('Páginas dinâmicas', d.paginas), c('Visualizações', d.visualizacoes, 'hoje: ' + d.visualizacoes_hoje + ' · sem contar robôs'),
          ]), metaGlobal(d.meta_global), graficoEvolucao(d.serie || [])]),
          h('div', { class: 'caixa' }, [h('h2', {}, 'Páginas e matérias mais vistas'), h('p', { class: 'dica' }, 'Código: N = notícia, P = página dinâmica, S = seção, A = autor (número do cadastro).'), h('table', {}, [
            h('thead', {}, h('tr', {}, [h('th', {}, 'Código'), h('th', {}, 'Título'), h('th', {}, 'Autor'), h('th', {}, 'Visualizações')])),
            h('tbody', {}, d.top.length ? d.top.map(function (r) { return h('tr', {}, [h('td', {}, r.ref || (r.noticia_id ? String(r.noticia_id) : r.caminho)), h('td', {}, r.titulo || (function () { try { return decodeURIComponent(r.caminho); } catch (e) { return r.caminho; } })()), h('td', {}, r.autoria || '—'), h('td', {}, r.n)]); }) : h('tr', {}, h('td', { colspan: 4 }, 'Ainda não há visualizações.'))),
          ])])
        );
        if (tem('Coordenador')) paineis.xp.appendChild(caixaXp());
        if (tem('Coordenador')) Promise.all([api('GET', 'creditos'), api('GET', 'configuracoes/creditos')]).then(function (res) {
          var rows = res[0], cfg = res[1];
          var meta = function (r) { return celulaMeta(r, cfg); };
          var cre = rows.filter(function (r) { return r.perfis.indexOf('Creditante') >= 0; });
          var ativos = cre.filter(function (r) { return r.ativo; }).length;
          var tot = cre.reduce(function (s, r) { return s + r.saldo; }, 0), lanc = cre.reduce(function (s, r) { return s + r.lancamentos; }, 0);
          paineis.cred.appendChild(h('div', { class: 'caixa' }, [
            h('h2', {}, 'Créditos por Creditante'),
            h('p', {}, ativos + ' ativo(s) de ' + cre.length + ' · ' + cre.reduce(function (s, r) { return s + r.enviadas; }, 0) + ' enviada(s) · ' + cre.reduce(function (s, r) { return s + r.validadas; }, 0) + ' validada(s) · ' + lanc + ' lançamento(s) · ' + String(tot).replace('.', ',') + ' crédito(s) no total'),
            h('table', {}, [
              h('thead', {}, h('tr', {}, ['Nome', 'Situação', 'Matérias enviadas', 'Matérias validadas', 'Lançamentos', 'Créditos', 'Meta', 'Estrelas dos leitores', ''].map(function (c) { return h('th', {}, c); }))),
              h('tbody', {}, cre.map(function (r) { return h('tr', {}, [h('td', {}, r.nome), h('td', {}, r.ativo ? 'Ativo' : 'Inativo'), h('td', {}, r.enviadas), h('td', {}, r.validadas), h('td', {}, r.lancamentos), h('td', {}, String(r.saldo).replace('.', ',')), h('td', {}, meta(r)), h('td', {}, estrelasTxt(r.estrelas_soma, r.estrelas_votos)),
                h('td', { class: 'acoes' }, h('button', { class: 'btn sec mini', onclick: function () { irPara('#/creditos/' + r.id); } }, 'Extrato'))]); })),
            ]),
          ]));
        }).catch(function () {});
        if (autorRole()) api('GET', 'creditos/meu').then(function (c) {
          var m = c.cfg ? progressoMeta({ saldo: c.saldo, validadas: c.validadas, meta_materias: c.meta_materias }, c.cfg) : { base: null };
          paineis.resumo.insertBefore(h('div', { class: 'cartoes' }, h('div', { class: 'cartao' }, [h('div', { class: 't' }, 'Meus créditos'), h('div', { class: 'n' }, String(c.saldo).replace('.', ',')), h('div', { class: 't' }, c.extrato.length + ' lançamento(s) · ' + c.validadas + ' matéria(s) validada(s)'),
            m.base === null ? null : h('div', { class: 'meta-cel' }, [h('progress', { max: 100, value: Math.min(100, m.base) }), h('span', { class: 't' }, 'Meta: ' + m.texto)])].filter(Boolean))), paineis.resumo.firstChild);
        }).catch(function () {});
      }).catch(function (e) { aviso(corpo, e.message, 'erro'); });
    }
    carregar();
  }

  // ---------- listas (notícias, páginas, usuários)
  function telaLista(cfg) {
    var dados = [], pagina = 1, ordem = null; // ordem: { i: índice da coluna, dir: 1 | -1 }
    var idsBusca = null, tBusca = null; // ids achados pelo servidor (cfg.buscaApi): pesquisa em todos os campos do registro
    var busca = h('input', { type: 'text', placeholder: cfg.placeholderBusca || (cfg.buscaApi ? 'Pesquisar em qualquer campo (título, texto, autoria, palavras-chave…)' : 'Pesquisar'), oninput: function () {
      pagina = 1; idsBusca = null; desenhar();
      if (!cfg.buscaApi) return;
      clearTimeout(tBusca); var t0 = busca.value.trim();
      if (t0.length < 2) { idsBusca = null; desenhar(); return; }
      tBusca = setTimeout(function () {
        api('GET', cfg.buscaApi + '?q=' + encodeURIComponent(t0)).then(function (ids) { if (busca.value.trim() === t0) { idsBusca = {}; ids.forEach(function (i) { idsBusca[i] = 1; }); desenhar(); } }).catch(function () {});
      }, 300);
    } });
    var corpoTab = h('tbody');
    var info = h('span');
    var porPag = h('select', { onchange: function () { pagina = 1; desenhar(); } }, [10, 25, 50].map(function (n) { return h('option', { value: n }, 'Exibir ' + n + ' linhas por página'); }));
    var msg = h('div', { class: 'oculto' });
    var cabeca = h('thead'), sel = {}, botaoLote = null;
    var cartoesBox = h('div'), topoBox = h('div'), filtroAtivo = cfg.filtroInicial || null;
    // filtro em lista suspensa na linha da busca (cfg.seletor = { todos: 'Todas as seções', valores: function (dados), de: function (linha) })
    var seletor = cfg.seletor ? h('select', { class: 'sel-filtro', title: 'Filtrar', onchange: function () { pagina = 1; desenhar(); } }, h('option', { value: '' }, cfg.seletor.todos)) : null;
    function montarSeletor() {
      if (!seletor) return;
      var atual = seletor.value, vs = cfg.seletor.valores(dados);
      seletor.replaceChildren.apply(seletor, [h('option', { value: '' }, cfg.seletor.todos)].concat(vs.map(function (v) { return h('option', { value: v }, v); })));
      seletor.value = vs.indexOf(atual) >= 0 ? atual : '';
    }
    var conteudo = h('div', {}, [
      topoBox, cartoesBox,
      h('div', { class: 'barra' }, [cfg.lote ? (botaoLote = h('button', { class: 'btn', onclick: function () {
        var ids = Object.keys(sel).filter(function (k) { return sel[k]; }).map(Number);
        if (!ids.length || !confirm('Publicar ' + ids.length + ' matéria(s) agora?')) return;
        api('POST', cfg.lote.api, { ids: ids }).then(function (r) {
          var falhas = r.resultados.filter(function (x) { return !x.ok; });
          sel = {}; carregar();
          aviso(msg, r.publicadas + ' publicada(s).' + (falhas.length ? ' Não publicadas: ' + falhas.map(function (x) { return '#' + x.id + ' (' + x.erro + ')'; }).join('; ') : ''), falhas.length ? 'erro' : 'ok');
        }).catch(function (e) { aviso(msg, e.message, 'erro'); });
      } }, 'Publicar selecionadas')) : null, cfg.semAdd ? null : h('button', { class: 'btn sec', onclick: function () { irPara('#/' + cfg.rota + '/novo'); } }, '+ Adicionar'), seletor, busca]),
      msg,
      h('table', {}, [cabeca, corpoTab]),
      h('div', { class: 'pag' }, [
        h('button', { class: 'btn sec mini', onclick: function () { if (pagina > 1) { pagina--; desenhar(); } } }, '‹'),
        h('button', { class: 'btn sec mini', onclick: function () { pagina++; desenhar(); } }, '›'), info, porPag,
      ]),
    ]);
    casca(cfg.rota, cfg.titulo, conteudo);
    // valor usado para ordenar: ord() da coluna, senão o texto exibido
    function chave(c, r) {
      var v = c.ord ? c.ord(r) : c.f(r);
      if (v && v.nodeType) v = v.textContent;
      return v == null ? '' : v;
    }
    function ordenar(lista) {
      if (!ordem) return lista;
      var c = cfg.colunas[ordem.i];
      return lista.slice().sort(function (a, b) {
        var x = chave(c, a), y = chave(c, b), vazioX = x === '' || x === '—', vazioY = y === '' || y === '—';
        if (vazioX || vazioY) return vazioX === vazioY ? 0 : (vazioX ? 1 : -1); // vazios sempre no fim
        var nx = typeof x === 'number' ? x : Number(String(x).replace(',', '.')), ny = typeof y === 'number' ? y : Number(String(y).replace(',', '.'));
        var r = isFinite(nx) && isFinite(ny) && String(x).trim() !== '' && String(y).trim() !== '' ? nx - ny : String(x).localeCompare(String(y), 'pt-BR', { numeric: true, sensitivity: 'base' });
        return r * ordem.dir;
      });
    }
    function desenharCabeca() {
      cabeca.replaceChildren(h('tr', {}, (cfg.lote ? [h('th', {}, h('input', { type: 'checkbox', title: 'Marcar todas desta página', onchange: function (ev) {
        corpoTab.querySelectorAll('input.sel-lote').forEach(function (cb) { cb.checked = ev.target.checked; sel[cb.getAttribute('data-id')] = ev.target.checked; });
        contarSel();
      } }))] : []).concat(cfg.colunas.map(function (c, i) {
        var marca = ordem && ordem.i === i ? (ordem.dir === 1 ? ' ▲' : ' ▼') : '';
        return h('th', { class: 'ord', title: 'Clique para ordenar', 'aria-sort': ordem && ordem.i === i ? (ordem.dir === 1 ? 'ascending' : 'descending') : 'none', onclick: function () {
          ordem = ordem && ordem.i === i ? (ordem.dir === 1 ? { i: i, dir: -1 } : null) : { i: i, dir: 1 };
          pagina = 1; desenharCabeca(); desenhar();
        } }, c.rotulo + marca);
      })).concat(h('th'))));
    }
    function contarSel() { if (botaoLote) { var n = Object.keys(sel).filter(function (k) { return sel[k]; }).length; botaoLote.textContent = 'Publicar selecionadas' + (n ? ' (' + n + ')' : ''); botaoLote.disabled = !n; } }
    desenharCabeca();
    function desenhar() {
      var termo = busca.value.trim().toLowerCase();
      var filtrado = dados.filter(function (r) { return (!filtroAtivo || filtroAtivo.fn(r)) && (!seletor || !seletor.value || cfg.seletor.de(r) === seletor.value) && (!termo || (cfg.camposBusca ? cfg.camposBusca(r) : JSON.stringify(r)).toLowerCase().indexOf(termo) >= 0 || (idsBusca && idsBusca[r.id])); });
      filtrado = ordenar(filtrado);
      var n = parseInt(porPag.value, 10), total = Math.max(1, Math.ceil(filtrado.length / n));
      if (pagina > total) pagina = total;
      info.textContent = 'Página ' + pagina + ' de ' + total + ' · ' + filtrado.length + ' registro(s)';
      corpoTab.replaceChildren.apply(corpoTab, filtrado.slice((pagina - 1) * n, pagina * n).map(function (r) {
        return h('tr', {}, (cfg.lote ? [h('td', {}, cfg.lote.pode && !cfg.lote.pode(r) ? null : h('input', { type: 'checkbox', class: 'sel-lote', 'data-id': r.id, checked: !!sel[r.id], onchange: function (ev) { sel[r.id] = ev.target.checked; contarSel(); } }))] : []).concat(cfg.colunas.map(function (c) { return h('td', {}, c.f(r)); })).concat(h('td', { class: 'acoes' }, [
          cfg.extras ? cfg.extras(r, carregar, msg) : null, ' ',
          h('button', { class: 'btn sec mini', onclick: function () { var rl = cfg.rotaLinha && cfg.rotaLinha(r); irPara('#/' + (rl ? rl.rota : cfg.rota) + '/' + r.id); } }, (cfg.rotaLinha && cfg.rotaLinha(r) || {}).rotulo || 'Editar'), ' ',
          cfg.semExcluir ? null : h('button', { class: 'btn perigo mini', onclick: function () {
            if (!confirm('Excluir "' + (r.titulo || r.nome) + '" definitivamente?')) return;
            api('DELETE', (cfg.apiDel || cfg.api) + '/' + r.id).then(carregar).catch(function (e) { aviso(msg, e.message, 'erro'); });
          } }, 'Excluir'),
        ])));
      }));
      contarSel();
    }
    // aplica (ou limpa, ao clicar de novo) o filtro de um cartão
    function aplicar(chave, fn) {
      filtroAtivo = filtroAtivo && filtroAtivo.chave === chave ? null : { chave: chave, fn: fn };
      pagina = 1; if (cfg.cartoes) cartoesBox.replaceChildren(cfg.cartoes(dados, aplicar, filtroAtivo && filtroAtivo.chave)); desenhar();
    }
    function carregar() { api('GET', cfg.api).then(function (r) { dados = r; montarSeletor(); if (cfg.topo) topoBox.replaceChildren(cfg.topo(r)); if (cfg.cartoes) cartoesBox.replaceChildren(cfg.cartoes(r, aplicar, filtroAtivo && filtroAtivo.chave)); desenhar(); }).catch(function (e) { aviso(msg, e.message, 'erro'); }); }
    carregar();
  }

  // matéria enviada (ou aprovada, para o Coordenador) de outra pessoa que o usuário pode revisar: o botão da lista vira "Revisar"
  function podeRevisar(x) { return area('revisao') && (x.status === 'enviada' || (x.status === 'aprovada' && tem('Coordenador'))) && x.autor_id !== eu.id; }

  var tituloLinha = function (r) { return h('span', { class: r.status === 'publicada' ? '' : 'rascunho-tit' }, r.titulo + (r.status === 'publicada' ? '' : ' (' + (SIT[r.status] || r.status).toLowerCase() + ')')); };

  // ---------- editor de blocos
  function envolver(ta, a, b) {
    var s = ta.selectionStart, e = ta.selectionEnd, v = ta.value;
    ta.value = v.slice(0, s) + a + v.slice(s, e) + b + v.slice(e);
    ta.focus(); ta.setSelectionRange(s + a.length, e + a.length);
  }
  function prefixar(ta, pref) {
    var v = ta.value, ini = v.lastIndexOf('\n', ta.selectionStart - 1) + 1, fimN = v.indexOf('\n', ta.selectionEnd), fim = fimN < 0 ? v.length : fimN;
    var novo = v.slice(ini, fim).split('\n').map(function (l, i) { return pref.replace('#N', i + 1) + l.replace(/^(#{1,4} |- |> |\d+\. )/, ''); }).join('\n');
    ta.value = v.slice(0, ini) + novo + v.slice(fim);
    ta.focus(); ta.setSelectionRange(ini, ini + novo.length);
  }

  function seletorDrive(aoEscolher) {
    var pasta = h('input', { type: 'text', placeholder: 'Link ou ID da pasta do Drive (vazio = pasta padrão do site)' });
    var grade = h('div', { class: 'miniaturas' });
    var msg = h('div', { class: 'oculto' });
    var m = modal([
      h('h2', {}, 'Escolher imagem da pasta do Drive'), pasta,
      h('p', {}, h('button', { class: 'btn sec', onclick: listar }, 'Listar imagens')), msg, grade,
    ]);
    function listar() {
      limparAviso(msg);
      api('GET', 'drive' + (pasta.value.trim() ? '?pasta=' + encodeURIComponent(driveId(pasta.value)) : '')).then(function (arq) {
        grade.replaceChildren.apply(grade, arq.map(function (a) {
          return h('div', { class: 'mini', onclick: function () { aoEscolher(a.id); m.remove(); } }, [h('img', { src: '/img/' + a.id + '?w=400', alt: a.name, loading: 'lazy' }), a.name.slice(0, 24)]);
        }));
        if (!arq.length) aviso(msg, 'Nenhuma imagem nesta pasta.', 'erro');
      }).catch(function (e) { aviso(msg, e.message, 'erro'); });
    }
    listar();
  }

  function blocoCasca(rotulo, conteudo, container, get) {
    var el = h('div', { class: 'bloco' }, [
      h('div', { class: 'bloco-topo' }, [
        h('span', { class: 'esp' }, rotulo),
        h('button', { class: 'icone', type: 'button', title: 'Subir', onclick: function () { if (el.previousElementSibling) container.insertBefore(el, el.previousElementSibling); } }, '↑'),
        h('button', { class: 'icone', type: 'button', title: 'Descer', onclick: function () { if (el.nextElementSibling) container.insertBefore(el.nextElementSibling, el); } }, '↓'),
        h('button', { class: 'icone', type: 'button', title: 'Remover bloco', onclick: function () { if (confirm('Remover este bloco?')) el.remove(); } }, '🗑'),
      ]),
      conteudo,
    ]);
    el._get = get;
    return el;
  }

  var CRIADORES = {
    texto: function (b, c) {
      var ta = h('textarea', { class: 'tx-md', value: b.texto || '' });
      var bt = function (rot, fn, dica) { return h('button', { type: 'button', title: dica || rot, onclick: fn }, rot); };
      var ferr = h('div', { class: 'ferram' }, [
        bt('B', function () { envolver(ta, '**', '**'); }, 'Negrito'), bt('I', function () { envolver(ta, '*', '*'); }, 'Itálico'),
        bt('🔗', function () { var u = prompt('Endereço do link (https://...)'); if (u) envolver(ta, '[', '](' + u + ')'); }, 'Link'),
        bt('• Lista', function () { prefixar(ta, '- '); }), bt('1. Lista', function () { prefixar(ta, '#N. '); }), bt('❝ Citação', function () { prefixar(ta, '> '); }),
        bt('Normal', function () { prefixar(ta, ''); }), bt('Título 1', function () { prefixar(ta, '## '); }), bt('Título 2', function () { prefixar(ta, '### '); }), bt('Título 3', function () { prefixar(ta, '#### '); }),
      ]);
      return blocoCasca('Texto', [ferr, ta], c, function () { return { tipo: 'texto', texto: ta.value }; });
    },
    imagem: function (b, c) {
      var lista = h('div');
      function linha(id, leg, fonte) {
        var di = h('input', { type: 'text', placeholder: 'Link ou ID do arquivo no Drive', value: id || '' });
        var le = h('input', { type: 'text', placeholder: 'Legenda', value: leg || '' });
        var fo = h('input', { type: 'text', placeholder: 'Fonte da imagem (nome do autor ou link)', value: fonte || '' });
        var im = h('img', { alt: '' });
        function prev() { var x = driveId(di.value); if (/^[A-Za-z0-9_-]{10,80}$/.test(x)) im.src = '/img/' + x + '?w=400'; else im.removeAttribute('src'); }
        di.addEventListener('change', prev); prev();
        var row = h('div', { class: 'img-item' }, [im, di, le, fo, h('button', { class: 'icone', type: 'button', onclick: function () { row.remove(); } }, '×')]);
        row._get = function () { return { drive_id: driveId(di.value), legenda: le.value, fonte: fo.value }; };
        row._set = function (v) { di.value = v; prev(); };
        lista.appendChild(row);
        return row;
      }
      (b.itens && b.itens.length ? b.itens : [{}]).forEach(function (i) { linha(i.drive_id, i.legenda, i.fonte); });
      var msgUp = h('div', { class: 'oculto' }), arqUp = h('input', { type: 'file', accept: 'image/jpeg,image/png,image/webp', multiple: true, class: 'oculto' });
      function enviarArquivos(fs) {
        if (!noticiaAtualId) { aviso(msgUp, 'Salve a matéria como rascunho antes de enviar imagens: o nome do arquivo usa o número dela.', 'erro'); return; }
        fs.reduce(function (p, f) {
          return p.then(function () {
            if (f.size > 25 * 1024 * 1024) throw new Error(f.name + ': escolha imagens de até 25 MB.');
            aviso(msgUp, 'Enviando ' + f.name + ' ao Drive…', 'ok');
            return new Promise(function (ok, no) {
              var lr = new FileReader();
              lr.onload = function () {
                var im = new Image();
                im.onload = function () {
                  // o Apps Script do Drive aceita até ~600 mil caracteres em base64: reduz até caber
                  var lado = 1800, q = 0.86, saida = '', cv = document.createElement('canvas');
                  for (var t = 0; t < 12; t++) {
                    var k = Math.min(1, lado / Math.max(im.width, im.height));
                    cv.width = Math.round(im.width * k); cv.height = Math.round(im.height * k);
                    var cx = cv.getContext('2d'); cx.fillStyle = '#fff'; cx.fillRect(0, 0, cv.width, cv.height); cx.drawImage(im, 0, 0, cv.width, cv.height);
                    saida = cv.toDataURL('image/jpeg', q);
                    if (saida.length < 560000) break;
                    if (q > 0.55) q -= 0.1; else lado = Math.round(lado * 0.8);
                  }
                  ok(saida);
                };
                im.onerror = function () { no(new Error(f.name + ': não consegui ler a imagem.')); };
                im.src = lr.result;
              };
              lr.onerror = function () { no(new Error(f.name + ': falha ao ler o arquivo.')); };
              lr.readAsDataURL(f);
            }).then(function (url) { return api('POST', 'noticias/' + noticiaAtualId + '/imagem', { imagem: url }); })
              .then(function (r) { var rw = linha(r.drive_id, ''); rw._set(r.drive_id); aviso(msgUp, 'Gravada no Drive como ' + r.arquivo + '. Lembre de salvar a matéria.', 'ok'); });
          });
        }, Promise.resolve()).catch(function (e) { aviso(msgUp, e.message, 'erro'); });
      }
      arqUp.addEventListener('change', function () { var fs = [].slice.call(arqUp.files || []); arqUp.value = ''; enviarArquivos(fs); });
      // Ctrl+V com imagem na área de transferência: vai para o bloco de imagens em que você mexeu por último
      var colar = function (ev) {
        if (!lista.isConnected) { document.removeEventListener('paste', colar); return; }
        var itens = [].slice.call((ev.clipboardData && ev.clipboardData.items) || []).filter(function (i) { return i.kind === 'file' && /^image\//.test(i.type); });
        if (!itens.length || window.__blocoImg !== lista) return;
        ev.preventDefault();
        enviarArquivos(itens.map(function (i, n) { var f = i.getAsFile(); return f; }).filter(Boolean));
      };
      document.addEventListener('paste', colar);
      window.__blocoImg = window.__blocoImg && window.__blocoImg.isConnected ? window.__blocoImg : lista;
      var acoes = h('div', { class: 'linha' }, [
        h('button', { class: 'btn sec mini', type: 'button', onclick: function () { arqUp.click(); } }, 'Enviar imagem do computador'), arqUp,
        h('button', { class: 'btn sec mini', type: 'button', onclick: function () {
          if (!navigator.clipboard || !navigator.clipboard.read) { aviso(msgUp, 'Este navegador não permite o botão Colar. Clique no bloco e use Ctrl+V.', 'erro'); return; }
          navigator.clipboard.read().then(function (its) {
            var ps = [];
            its.forEach(function (it) { var tp = it.types.filter(function (x) { return /^image\//.test(x); })[0]; if (tp) ps.push(it.getType(tp).then(function (bl) { return new File([bl], 'colada.' + tp.split('/')[1], { type: tp }); })); });
            if (!ps.length) { aviso(msgUp, 'Não há imagem na área de transferência. Copie uma imagem e tente de novo.', 'erro'); return; }
            return Promise.all(ps).then(enviarArquivos);
          }).catch(function () { aviso(msgUp, 'O navegador não liberou a área de transferência. Permita o acesso ou clique no bloco e use Ctrl+V.', 'erro'); });
        } }, 'Colar imagem'),
        h('button', { class: 'btn sec mini', type: 'button', onclick: function () { linha('', ''); } }, '+ Imagem'),
        h('button', { class: 'btn sec mini', type: 'button', onclick: function () { seletorDrive(function (id) { var r = linha(id, ''); r._set(id); }); } }, 'Escolher da pasta do Drive'),
      ]);
      var casca2 = blocoCasca('Imagem (Google Drive)', [lista, acoes, msgUp, h('p', { class: 'dica' }, 'O arquivo no Drive precisa estar compartilhado como “Qualquer pessoa com o link”. A primeira imagem da notícia vira a capa. Também dá para colar (Ctrl+V) uma imagem copiada.')], c,
        function () { return { tipo: 'imagem', itens: [].slice.call(lista.children).map(function (r) { return r._get(); }) }; });
      ['mouseenter', 'focusin', 'click'].forEach(function (e) { casca2.addEventListener(e, function () { window.__blocoImg = lista; }); });
      return casca2;
    },
    video: function (b, c) {
      var url = h('input', { type: 'text', placeholder: 'Link do YouTube (vídeo, shorts ou youtu.be)', value: b.url || '' });
      var leg = h('input', { type: 'text', placeholder: 'Legenda', value: b.legenda || '' });
      var prev = h('div');
      function atualizar() { var m = ytValido(url.value); prev.replaceChildren.apply(prev, m ? [h('iframe', { class: 'video-prev', src: 'https://www.youtube-nocookie.com/embed/' + m[1], allowfullscreen: true, loading: 'lazy' })] : []); }
      url.addEventListener('change', atualizar); atualizar();
      return blocoCasca('Vídeo', [url, leg, prev], c, function () { return { tipo: 'video', url: url.value, legenda: leg.value }; });
    },
    documento: function (b, c) {
      var tit = h('input', { type: 'text', placeholder: 'Título do botão', value: b.titulo || '' });
      var di = h('input', { type: 'text', placeholder: 'Link ou ID do arquivo no Drive', value: b.drive_id || '' });
      return blocoCasca('Documento (Google Drive)', [tit, di], c, function () { return { tipo: 'documento', titulo: tit.value, drive_id: driveId(di.value) }; });
    },
    citacao: function (b, c) {
      var tx = h('textarea', { value: b.texto || '' });
      var au = h('input', { type: 'text', placeholder: 'Autor da citação', value: b.autor || '' });
      return blocoCasca('Citação', [tx, au], c, function () { return { tipo: 'citacao', texto: tx.value, autor: au.value }; });
    },
    botao: function (b, c) {
      var ro = h('input', { type: 'text', placeholder: 'Texto do botão', value: b.rotulo || '' });
      var ur = h('input', { type: 'text', placeholder: 'https://...', value: b.url || '' });
      return blocoCasca('Botão', [ro, ur], c, function () { return { tipo: 'botao', rotulo: ro.value, url: ur.value }; });
    },
    numeros: function (b, c) {
      var tx = h('textarea', { rows: 5, placeholder: 'Um número por linha: Valor | Rótulo (ex.: 3.000 h | Carga horária total)', value: (b.itens || []).map(function (i) { return [i.valor, i.rotulo].join(' | '); }).join('\n') });
      return blocoCasca('Números em destaque', [tx], c, function () {
        return { tipo: 'numeros', itens: tx.value.split('\n').map(function (l) { var p = l.split('|').map(function (x) { return x.trim(); }); return { valor: p[0] || '', rotulo: p[1] || '' }; }).filter(function (i) { return i.valor && i.rotulo; }) };
      });
    },
    estatisticas: function (b, c) {
      return blocoCasca('Estatísticas do projeto', [h('p', { class: 'dica' }, 'Cards automáticos: notícias enviadas e publicadas, autores, horas de extensão creditadas e usuários, com comparação ao semestre anterior. Os números se atualizam sozinhos.')], c, function () { return { tipo: 'estatisticas' }; });
    },
    organograma: function (b, c) {
      return blocoCasca('Organograma do projeto', [h('p', { class: 'dica' }, 'Mostra o organograma (somente leitura) montado em Configurações → Organograma: caixas das funções e equipes dos líderes. Atualiza sozinho.')], c, function () { return { tipo: 'organograma' }; });
    },
    linha_tempo: function (b, c) {
      var tx = h('textarea', { rows: 8, placeholder: 'Um marco por linha: Quando | Título | Texto', value: (b.itens || []).map(function (i) { return [i.quando, i.titulo, i.texto].join(' | '); }).join('\n') });
      return blocoCasca('Linha do tempo', [tx], c, function () {
        return { tipo: 'linha_tempo', itens: tx.value.split('\n').map(function (l) { var p = l.split('|').map(function (x) { return x.trim(); }); return { quando: p[0] || '', titulo: p[1] || '', texto: p.slice(2).join(' | ') }; }).filter(function (i) { return i.quando && (i.titulo || i.texto); }) };
      });
    },
    sanfona: function (b, c) {
      var itens = h('div'); var lista = (b.itens && b.itens.length ? b.itens : [{ titulo: '', texto: '' }]);
      function linha(i) {
        var t = h('input', { type: 'text', placeholder: 'Título da seção', value: i.titulo || '' });
        var x = h('textarea', { rows: 5, placeholder: 'Texto (Markdown)', value: i.texto || '' });
        var a = h('input', { type: 'checkbox' }); a.checked = !!i.aberto;
        var el = h('div', { class: 'caixa' }, [t, x, h('label', {}, [a, ' Começa aberta']), h('button', { class: 'btn sec', type: 'button', onclick: function () { el.remove(); } }, 'Remover seção')]);
        el._get = function () { return { titulo: t.value, texto: x.value, aberto: a.checked }; };
        return el;
      }
      lista.forEach(function (i) { itens.appendChild(linha(i)); });
      var mais = h('button', { class: 'btn sec', type: 'button', onclick: function () { itens.appendChild(linha({})); } }, '+ Seção');
      return blocoCasca('Seções sanfona', [itens, mais], c, function () { return { tipo: 'sanfona', itens: [].slice.call(itens.children).map(function (e) { return e._get(); }) }; });
    },
    cartoes: function (b, c) {
      var tx = h('textarea', { rows: 8, placeholder: 'Um cartão por linha: Título | Resumo | /p/3 ou https://...', value: (b.itens || []).map(function (i) { return [i.titulo, i.resumo, i.link].join(' | '); }).join('\n') });
      return blocoCasca('Cartões', [tx], c, function () {
        return { tipo: 'cartoes', itens: tx.value.split('\n').map(function (l) { var p = l.split('|').map(function (x) { return x.trim(); }); return { titulo: p[0] || '', resumo: p[1] || '', link: p[2] || '' }; }).filter(function (i) { return i.titulo && i.link; }) };
      });
    },
    tabela: function (b, c) {
      var tit = h('input', { type: 'text', placeholder: 'Título da tabela (opcional)', value: b.titulo || '' });
      var linhas = [(b.colunas || ['Coluna 1', 'Coluna 2'])].concat(b.linhas || []);
      var tx = h('textarea', { rows: 8, placeholder: 'Uma linha por linha da tabela, colunas separadas por |. A primeira linha é o cabeçalho.', value: linhas.map(function (l) { return l.join(' | '); }).join('\n') });
      return blocoCasca('Tabela', [tit, tx], c, function () {
        var ls = tx.value.split('\n').filter(function (l) { return l.trim(); }).map(function (l) { return l.split('|').map(function (x) { return x.trim(); }); });
        return { tipo: 'tabela', titulo: tit.value, colunas: ls[0] || [], linhas: ls.slice(1) };
      });
    },
  };
  var ROTULOS = { texto: 'Texto', imagem: 'Imagem', video: 'Vídeo', documento: 'Documento', citacao: 'Citação', botao: 'Botão', cartoes: 'Cartões', numeros: 'Números', estatisticas: 'Estatísticas', organograma: 'Organograma', linha_tempo: 'Linha do tempo', sanfona: 'Sanfona', tabela: 'Tabela' };

  function editorBlocos(iniciais) {
    var lista = h('div');
    function add(b) { lista.appendChild(CRIADORES[b.tipo](b, lista)); }
    (iniciais || []).forEach(function (b) { if (CRIADORES[b.tipo]) add(b); });
    var botoes = h('div', { class: 'add-blocos' }, Object.keys(ROTULOS).map(function (t) {
      return h('button', { class: 'btn sec', type: 'button', onclick: function () { add({ tipo: t }); } }, ROTULOS[t]);
    }));
    return { el: h('div', {}, [lista, botoes]), get: function () { return [].slice.call(lista.children).map(function (e) { return e._get(); }); },
      // acrescenta blocos importados; se o editor só tem um texto vazio, ele é substituído
      importar: function (novos) {
        var vazio = lista.children.length === 1 && lista.firstChild._get().tipo === 'texto' && !String(lista.firstChild._get().texto || '').trim();
        if (vazio) lista.firstChild.remove();
        novos.forEach(add);
      } };
  }

  // ---------- editor comum (notícia e página)
  function campoSlug(textoAviso) {
    var inp = h('input', { type: 'text', readonly: true });
    var btn = h('button', { class: 'btn sec', type: 'button', onclick: function () { inp.removeAttribute('readonly'); inp.focus(); } }, '✎');
    return { inp: inp, el: [h('label', {}, 'Link'), h('div', { class: 'slug' }, [inp, btn]), h('p', { class: 'aviso' }, textoAviso)] };
  }

  var SIT = { rascunho: 'Rascunho', enviada: 'Em revisão', aprovada: 'Aprovada', publicada: 'Publicada' };

  var noticiaAtualId = null;
  // importa um arquivo (DOCX, TXT, PDF, MD) e transforma em blocos da notícia; as tabelas viram blocos "Tabela"
  function botaoImportar(campoTitulo, editor, campos) {
    var inp = h('input', { type: 'file', accept: '.docx,.txt,.md,.pdf', class: 'oculto' });
    var info = h('div', { class: 'oculto' });
    var btn = h('button', { class: 'btn sec', type: 'button', title: 'Subir um arquivo DOCX, TXT ou PDF e transformar o conteúdo no texto da notícia', onclick: function () { inp.click(); } }, '📄 Importar arquivo (DOCX, TXT, PDF)');
    inp.addEventListener('change', function () {
      var arq = inp.files && inp.files[0]; inp.value = '';
      if (!arq) return;
      limparAviso(info); btn.disabled = true; btn.textContent = 'Lendo o arquivo…';
      var carregar = window.ImportarDoc ? Promise.resolve() : new Promise(function (ok, no) { var sc = document.createElement('script'); sc.src = '/assets/importar.js'; sc.onload = ok; sc.onerror = function () { no(new Error('Não foi possível carregar o leitor de arquivos.')); }; document.head.appendChild(sc); });
      carregar.then(function () { return window.ImportarDoc.ler(arq); }).then(function (r) {
        editor().importar(r.blocos);
        if (r.titulo && !campoTitulo.value.trim()) campoTitulo.value = r.titulo;
        var preenchidos = [r.titulo ? 'título' : null];
        if (r.subtitulo && !campos.subtitulo.value.trim()) { campos.subtitulo.value = r.subtitulo; preenchidos.push('subtítulo'); }
        if (r.palavras && !campos.palavras_chave.value.trim()) { campos.palavras_chave.value = r.palavras; preenchidos.push('palavras-chave'); }
        var nt = r.blocos.filter(function (b) { return b.tipo === 'tabela'; }).length;
        aviso(info, 'Arquivo lido: ' + r.blocos.length + ' bloco(s)' + (preenchidos.filter(Boolean).length ? ', campos preenchidos: ' + preenchidos.filter(Boolean).join(', ') : '') + (nt ? ', ' + nt + ' tabela(s)' : '') + '. Revise o texto e as tabelas antes de enviar.' + (r.avisos.length ? ' ' + r.avisos.join(' ') : ''), 'ok');
      }).catch(function (e) { aviso(info, e.message || String(e), 'erro'); }).then(function () { btn.disabled = false; btn.textContent = '📄 Importar arquivo (DOCX, TXT, PDF)'; });
    });
    return h('div', {}, [btn, inp, info]);
  }

  // declaração de uso de IA: "não usei" ou "usei para:" com itens, ferramentas de cada item e um campo livre
  function caixaIA(opcoes, inicial, somenteLeitura) {
    var ini = inicial || null, base = {};
    ((ini && ini.itens) || []).forEach(function (i) { base[i.id] = i; });
    var nao = h('input', { type: 'radio', name: 'uso-ia' }), sim = h('input', { type: 'radio', name: 'uso-ia' });
    nao.checked = !!ini && ini.usou === false; sim.checked = !!ini && ini.usou === true;
    var lista = h('div', { class: 'ia-itens' }), linhas = [];
    opcoes.forEach(function (o) {
      var cb = h('input', { type: 'checkbox' }), det = h('div', { class: 'ia-det oculto' });
      var marcadas = (base[o.id] && base[o.id].ias) || [];
      var ias = o.ias.map(function (nm) { var c = h('input', { type: 'checkbox' }); c.checked = marcadas.indexOf(nm) >= 0; c.disabled = !!somenteLeitura; return { nome: nm, c: c, el: h('label', { class: 'ia-ferr' }, [c, ' ' + nm]) }; });
      var outra = h('input', { type: 'text', placeholder: 'Outra ferramenta (qual?)', value: (base[o.id] && base[o.id].outra) || '', maxlength: 80 }); outra.disabled = !!somenteLeitura;
      det.append.apply(det, ias.map(function (x) { return x.el; }).concat([outra]));
      cb.checked = !!base[o.id]; cb.disabled = !!somenteLeitura;
      var mostra = function () { det.className = 'ia-det' + (cb.checked ? '' : ' oculto'); };
      cb.addEventListener('change', mostra); mostra();
      linhas.push({ o: o, cb: cb, ias: ias, outra: outra });
      lista.appendChild(h('div', { class: 'ia-item' }, [h('label', {}, [cb, ' ' + o.rotulo]), det]));
    });
    var outro = h('input', { type: 'text', placeholder: 'Outro uso de IA (descreva) — deixe em branco se não houver', value: (ini && ini.outro) || '', maxlength: 300 }); outro.disabled = !!somenteLeitura;
    var corpoSim = h('div', {}, [h('p', { class: 'dica' }, 'Marque cada uso e, em seguida, as ferramentas usadas nele:'), lista, h('label', {}, 'Outro uso'), outro]);
    var atualiza = function () { corpoSim.className = sim.checked ? '' : 'oculto'; };
    nao.disabled = sim.disabled = !!somenteLeitura;
    nao.addEventListener('change', atualiza); sim.addEventListener('change', atualiza); atualiza();
    return {
      el: h('div', { class: 'caixa' }, [h('div', { class: 'rot' }, 'Declaração de uso de IA'),
        h('p', { class: 'dica' }, 'Obrigatória para enviar a matéria. Esta declaração aparece no fim do texto publicado.'),
        h('label', { class: 'ia-op' }, [nao, ' Não usei IA neste texto']), h('label', { class: 'ia-op' }, [sim, ' Usei IA para:']), corpoSim]),
      get: function () {
        if (!sim.checked && !nao.checked) return undefined;
        if (nao.checked) return { usou: false, itens: [], outro: '' };
        return { usou: true, outro: outro.value.trim(), itens: linhas.filter(function (l) { return l.cb.checked; }).map(function (l) { return { id: l.o.id, ias: l.ias.filter(function (x) { return x.c.checked; }).map(function (x) { return x.nome; }), outra: l.outra.value.trim() }; }) };
      },
    };
  }

  function telaNoticia(id, voltar) {
    noticiaAtualId = id || null;
    var ehEditor = area('noticias');
    var rotaLista = voltar || 'noticias';
    var f = {};
    ['titulo', 'subtitulo', 'palavras_chave', 'autoria_texto', 'autoria_fotos'].forEach(function (k) { f[k] = h('input', { type: 'text' }); });
    f.categoria = h('select');
    f.data = h('input', { type: 'datetime-local' });
    f.publicado = h('input', { type: 'checkbox' });
    f.destaque = h('input', { type: 'checkbox' });
    var slug = campoSlug('Atenção! Alterar o link desta notícia afetará o acesso pelo link antigo.');
    var blocos = editorBlocos([]);
    var declIA = null;
    var msg = h('div', { class: 'oculto' });
    var atual = { slug: '' };

    function carregarCategorias(selecionar) {
      return api('GET', 'categorias').then(function (cs) {
        f.categoria.replaceChildren.apply(f.categoria, [h('option', { value: '' }, '— sem categoria —')].concat(cs.map(function (c) { return h('option', { value: c.nome, 'data-id': c.id }, c.nome); })));
        f.categoria.value = selecionar || '';
        if (selecionar && f.categoria.value !== selecionar) { f.categoria.appendChild(h('option', { value: selecionar }, selecionar)); f.categoria.value = selecionar; }
      });
    }
    var catAdd = h('button', { class: 'btn sec', type: 'button', onclick: function () {
      var n = prompt('Nome da nova categoria'); if (!n) return;
      api('POST', 'categorias', { nome: n }).then(function () { return carregarCategorias(n.trim()); }).catch(function (e) { aviso(msg, e.message, 'erro'); });
    } }, '+');
    var catEd = h('button', { class: 'btn sec', type: 'button', title: 'Renomear categoria', onclick: function () {
      var op = f.categoria.selectedOptions[0]; if (!op || !op.getAttribute('data-id')) return;
      var n = prompt('Novo nome da categoria', op.value); if (!n) return;
      api('PUT', 'categorias/' + op.getAttribute('data-id'), { nome: n }).then(function () { return carregarCategorias(n.trim()); }).catch(function (e) { aviso(msg, e.message, 'erro'); });
    } }, '✎');

    function montar(n) {
      blocos = editorBlocos(n.blocos || []);
      var ro = !!n.somente_leitura;
      var faixas = [];
      if (n.id) faixas.push(h('div', { class: 'msg ok' }, 'Situação: ' + (SIT[n.status] || n.status)));
      if (n.obs_revisao && n.status === 'rascunho') faixas.push(h('div', { class: 'msg erro' }, 'Devolvida para ajustes: ' + n.obs_revisao));
      var colDir = [];
      if (ehEditor) colDir.push(h('div', { class: 'caixa' }, [h('div', { class: 'rot' }, 'Publicação'), h('label', {}, 'Data de publicação'), f.data,
        h('label', { class: 'interruptor' }, [h('div', {}, [h('b', {}, 'Publicado'), h('span', {}, 'Marque para publicar no site')]), f.publicado]),
        h('label', { class: 'interruptor' }, [h('div', {}, [h('b', {}, 'Destaque'), h('span', {}, 'Esta notícia é um destaque')]), f.destaque])]));
      var selAutor = h('select', {}, [h('option', { value: '' }, 'Selecione um creditante...')]);
      api('GET', 'autores').then(function (lista) {
        lista.forEach(function (a) { selAutor.appendChild(h('option', { value: a.nome }, a.nome)); });
      }).catch(function () { /* sem lista: o campo de texto continua livre */ });
      var addAutor = function () {
        var nome = selAutor.value; if (!nome) return;
        var atuais = f.autoria_texto.value.split(';').map(function (t) { return t.trim(); }).filter(Boolean);
        if (atuais.indexOf(nome) < 0) atuais.push(nome);
        f.autoria_texto.value = atuais.join('; '); selAutor.value = '';
      };
      colDir.push(h('div', { class: 'caixa' }, [h('div', { class: 'rot' }, 'Autoria'),
        h('label', {}, 'Adicionar autor da lista de creditantes'),
        h('div', { class: 'linha-add' }, [selAutor, h('button', { class: 'btn sec', type: 'button', onclick: addAutor }, '+ Adicionar')]),
        h('label', {}, 'Texto (vários autores separados por ponto e vírgula)'), f.autoria_texto, h('label', {}, 'Fotos'), f.autoria_fotos]));
      var catLinha = ehEditor ? [f.categoria, catEd, catAdd] : [f.categoria];
      var corpo = h('fieldset', { class: 'semborda', disabled: ro }, [
        h('div', { class: 'cols' }, [
          h('div', {}, [h('div', { class: 'caixa' }, [h('div', { class: 'rot' }, 'Cabeçalho'),
            h('label', {}, 'Título'), f.titulo, h('label', {}, 'Subtítulo'), f.subtitulo, h('label', {}, 'Palavras-chave'), f.palavras_chave,
            h('label', {}, 'Categorias'), h('div', { class: 'slug' }, catLinha),
            (id && ehEditor) ? slug.el : null])]),
          h('div', {}, colDir),
        ]),
        declIA ? declIA.el : null,
        h('div', { class: 'caixa' }, [h('div', { class: 'rot' }, 'Conteúdo'), ro ? null : botaoImportar(f.titulo, function () { return blocos; }, f), blocos.el]),
      ]);
      var conteudo = h('div', {}, [faixas, corpo, msg]);
      var acoes = [];
      acoes.push(h('button', { class: 'btn sec', type: 'button', title: 'Gerar um prompt de revisão para usar em uma IA', onclick: function () {
        abrirPrompt({ titulo: f.titulo.value, subtitulo: f.subtitulo.value, categoria: f.categoria.value, autoria: f.autoria_texto.value, blocos: blocos.get() });
      } }, 'Prompt'));
      if (id) acoes.push(h('button', { class: 'btn sec', onclick: function () { if (ro) window.open('/admin-preview/noticia/' + id, '_blank'); else salvar(true, false); } }, 'Preview'));
      else if (!ro) acoes.push(h('button', { class: 'btn sec', onclick: function () { salvar(true, false); } }, 'Preview'));
      if (!ro) acoes.push(h('button', { class: 'btn', onclick: function () { salvar(false, false); } }, ehEditor ? 'Salvar' : 'Salvar rascunho'));
      if (!ro && (!ehEditor || n.status === 'rascunho')) acoes.push(h('button', { class: 'btn', onclick: function () { salvar(false, true); } }, 'Enviar para revisão'));
      if (n.pode_revisar && n.status === 'enviada') acoes.push(h('button', { class: 'btn', onclick: function () {
        api('POST', 'noticias/' + id + '/aprovar', {}).then(function () { irPara('#/' + rotaLista); }).catch(function (e) { aviso(msg, e.message, 'erro'); });
      } }, 'Aprovar'));
      if (n.pode_revisar) acoes.push(h('button', { class: 'btn perigo', onclick: function () {
        var obs = prompt('Orientações para o autor (o que ajustar):'); if (obs === null) return;
        api('POST', 'noticias/' + id + '/devolver', { obs: obs }).then(function () { irPara('#/' + rotaLista); }).catch(function (e) { aviso(msg, e.message, 'erro'); });
      } }, 'Devolver ao autor'));
      acoes.push(h('button', { class: 'btn sec', onclick: function () { irPara('#/' + rotaLista); } }, '✕'));
      casca(rotaLista, id ? 'Editar Notícia' : 'Nova Notícia', conteudo, h('div', { class: 'linha' }, acoes));
    }

    var ignoradas = [];
    function avisoRepetida(similares, seguir) {
      var fundo = modal([h('h3', {}, 'Esta matéria parece repetida'),
        h('p', { class: 'dica' }, 'Encontramos matérias parecidas já cadastradas. Confira antes de gravar para não publicar o mesmo assunto duas vezes:'),
        h('ul', {}, similares.map(function (x) {
          return h('li', {}, [h('a', { href: '#/noticias/' + x.id, target: '_blank', rel: 'noopener' }, x.titulo),
            ' (' + x.status + (x.autor ? ', ' + x.autor : '') + ') — ' + (x.texto_parecido >= 35 ? 'texto ' + x.texto_parecido + '% parecido' : 'título ' + x.titulo_parecido + '% parecido')]);
        })),
        h('div', { class: 'linha' }, [
          h('button', { class: 'btn', type: 'button', onclick: function () { similares.forEach(function (x) { ignoradas.push(x.id); }); fundo.remove(); seguir(); } }, 'Gravar mesmo assim'),
          h('button', { class: 'btn sec', type: 'button', onclick: function () { fundo.remove(); } }, 'Cancelar')])]);
    }

    function salvar(preview, enviar) {
      var janela = preview ? window.open('', '_blank') : null;
      var corpo = {
        titulo: f.titulo.value, subtitulo: f.subtitulo.value, palavras_chave: f.palavras_chave.value, categoria: f.categoria.value,
        autoria_texto: f.autoria_texto.value, autoria_fotos: f.autoria_fotos.value, destaque: f.destaque.checked, publicado: f.publicado.checked,
        publicada_em: f.data.value ? new Date(f.data.value).toISOString() : null, blocos: blocos.get(), acao: enviar ? 'enviar' : undefined,
      };
      var ia = declIA ? declIA.get() : undefined;
      if (ia) corpo.uso_ia = ia;
      if (enviar && declIA && !ia) { aviso(msg, 'Preencha a declaração de uso de IA (usei ou não usei) antes de enviar.', 'erro'); return; }
      if (id && ehEditor && slug.inp.value && slug.inp.value !== atual.slug) corpo.slug = slug.inp.value;
      if (ignoradas.length) corpo.ignorar_ids = ignoradas;
      api(id ? 'PUT' : 'POST', 'noticias' + (id ? '/' + id : ''), corpo).then(function (r) {
        if (janela) janela.location = '/admin-preview/noticia/' + r.id;
        if (enviar) { irPara('#/' + rotaLista); return; }
        if (!id) { irPara('#/' + rotaLista + '/' + r.id); return; }
        if (r.slug) { atual.slug = r.slug; slug.inp.value = r.slug; slug.inp.setAttribute('readonly', ''); }
        aviso(msg, 'Salvo.', 'ok');
      }).catch(function (e) {
        if (janela) janela.close();
        if (e.status === 409 && e.dados && e.dados.repetida) { avisoRepetida(e.dados.similares || [], function () { salvar(preview, enviar); }); return; }
        aviso(msg, e.message, 'erro');
      });
    }

    var carga = Promise.all([id ? api('GET', 'noticias/' + id) : Promise.resolve({ blocos: [{ tipo: 'texto', texto: '' }] }), api('GET', 'ia-opcoes')]);
    carga.then(function (r) {
      var n = r[0]; declIA = caixaIA(r[1], n.uso_ia, n.somente_leitura);
      montar(n);
      f.titulo.value = n.titulo || ''; f.subtitulo.value = n.subtitulo || ''; f.palavras_chave.value = n.palavras_chave || '';
      f.autoria_texto.value = n.autoria_texto || (id || ehEditor ? '' : eu.nome); f.autoria_fotos.value = n.autoria_fotos || '';
      f.publicado.checked = n.status === 'publicada'; f.destaque.checked = !!n.destaque; f.data.value = paraLocal(n.publicada_em || new Date().toISOString());
      atual.slug = n.slug || ''; slug.inp.value = n.slug || '';
      return carregarCategorias(n.categoria || '');
    }).catch(function (e) { raiz.textContent = e.message; });
  }

  // ---------- conferência com a lista de participantes do SIGAA (tudo no navegador; o CPF não é guardado nem enviado)
  function semAcento(t) { return String(t || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z\s]/g, ' ').replace(/\s+/g, ' ').trim(); }
  function lerListaSigaa(texto) {
    var nomes = [], vistos = {};
    String(texto || '').split(/\r?\n/).forEach(function (l) {
      var m = l.match(/^\s*\d+\s*-\s*(?:\d{3}\.?\d{3}\.?\d{3}-?\d{2}\s+)?(.+?)\s*(?:\t|\s{2,}|\s+DISCENTE\b|$)/i);
      if (!m) return;
      var nome = m[1].replace(/\s+DISCENTE EM CREDITA[ÇC][ÃA]O.*$/i, '').trim();
      if (nome.length < 5 || /\d/.test(nome)) return;
      var k = semAcento(nome);
      if (k && !vistos[k]) { vistos[k] = 1; nomes.push(nome); }
    });
    return nomes;
  }
  function conferirLista(texto, usuarios) {
    var nomes = lerListaSigaa(texto);
    var chaves = usuarios.map(function (u) { return { u: u, k: semAcento(u.nome) }; });
    var achou = {}, ok = [], novos = [];
    nomes.forEach(function (n) {
      var k = semAcento(n);
      var u = chaves.filter(function (c) { return c.k === k; })[0] || chaves.filter(function (c) { return c.k && (c.k.indexOf(k) === 0 || k.indexOf(c.k) === 0); })[0];
      if (u) { achou[u.u.id] = 1; ok.push({ nome: n, u: u.u }); } else novos.push(n);
    });
    var fora = usuarios.filter(function (u) { return u.perfis.indexOf('Creditante') >= 0 && !achou[u.id]; });
    return { total: nomes.length, ok: ok, novos: novos, fora: fora };
  }
  function painelConferencia(usuarios) {
    var msgI = h('div', { class: 'oculto' });
    function botaoInativar(fora) {
      var alvo = fora.filter(function (u) { return u.ativo && u.perfis.indexOf('Coordenador') < 0; });
      if (!alvo.length) return h('p', { class: 'dica' }, 'Nenhum usuário ativo a inativar.');
      return h('p', {}, [h('button', { class: 'btn perigo', type: 'button', onclick: function () {
        if (!confirm('Inativar ' + alvo.length + ' usuário(s) que não estão na lista?\n\n' + alvo.map(function (u) { return '• ' + u.nome; }).join('\n') + '\n\nEles perdem o acesso ao painel; os créditos já lançados são mantidos. Dá para reativar depois.')) return;
        var feitos = 0, erros = 0;
        alvo.reduce(function (p, u) {
          return p.then(function () { return api('POST', 'usuarios/' + u.id + '/ativo', { ativo: false }).then(function () { feitos++; }).catch(function () { erros++; }); });
        }, Promise.resolve()).then(function () {
          aviso(msgI, feitos + ' inativado(s)' + (erros ? '; ' + erros + ' não puderam ser inativados.' : '.') + ' Recarregando a lista...', erros ? 'erro' : 'ok');
          setTimeout(function () { location.reload(); }, 1200);
        });
      } }, 'Inativar os ' + alvo.length + ' que estão fora da lista'), msgI]);
    }
    var area = h('textarea', { rows: 6, placeholder: 'Cole aqui a Lista de Participantes do SIGAA (Lista de Discentes em Creditação)' });
    var saida = h('div');
    var lista = function (titulo, itens, dica) {
      return h('div', { class: 'caixa' }, [h('div', { class: 'rot' }, titulo + ' (' + itens.length + ')'), dica ? h('p', { class: 'dica' }, dica) : null,
        itens.length ? h('ul', {}, itens.map(function (t) { return h('li', {}, t); })) : h('p', { class: 'dica' }, 'Nenhum.')]);
    };
    var det = h('details', { class: 'caixa' }, [h('summary', {}, 'Conferir lista de creditantes do SIGAA'),
      h('p', { class: 'dica' }, 'Cole a lista e clique em Conferir. A análise é feita no seu navegador: os CPFs não são enviados nem guardados; só os nomes são comparados com os usuários cadastrados.'),
      area, h('p', {}, h('button', { class: 'btn', type: 'button', onclick: function () {
        var r = conferirLista(area.value, usuarios);
        if (!r.total) { saida.replaceChildren(h('p', { class: 'msg erro' }, 'Não encontrei nomes. Cole a tabela "Lista de Discentes em Creditação" do SIGAA.')); return; }
        saida.replaceChildren(
          h('p', {}, r.total + ' nome(s) na lista do SIGAA.'),
          lista('Na lista e já cadastrados', r.ok.map(function (x) { return x.nome + (x.u.ativo ? '' : ' (cadastrado como inativo)'); })),
          lista('Na lista e sem cadastro', r.novos, 'Para cadastrar, use "Novo usuário" com o e-mail do estudante (a lista do SIGAA não traz e-mail).'),
          lista('Cadastrados como Creditante e fora da lista', r.fora.map(function (u) { return u.nome + (u.ativo ? '' : ' (já inativo)'); }), 'Estes não constam na lista do SIGAA.'),
          botaoInativar(r.fora));
      } }, 'Conferir')), saida]);
    return det;
  }

  // ---------- prompt de revisão para IA (texto neutro; copia e abre a IA escolhida)
  function montarPrompt(d) {
    var texto = d.blocos.filter(function (b) { return b.tipo === 'texto'; }).map(function (b) { return b.texto; }).join('\n\n');
    return [
      'Você atuará como revisor de textos técnicos de Contabilidade e Gestão. Abaixo está uma matéria escrita por estudante para o site Se Liga Contador, voltado a contadores e empresários.',
      '',
      'TAREFAS',
      '1. Revisão do texto: ajuste ortografia, gramática, pontuação, concordância e clareza, mantendo o sentido, o público-alvo e o tom informativo.',
      '2. Fundamentação: liste cada afirmação que traga dado, conceito técnico, norma ou valor numérico e indique, para cada uma, a fonte publicada que a sustenta (livro, artigo científico, norma ou página oficial), com autor, ano, título e link (DOI ou URL). Quando não localizar fonte verificável, escreva "fonte não localizada" e não crie referências.',
      '3. Similaridade textual: indique trechos que reproduzam a redação de fontes conhecidas; para cada trecho, informe a fonte provável e proponha reescrita com palavras próprias ou citação com indicação de autoria. Informe que esta análise não substitui um verificador de similaridade.',
      '4. Resultado: apresente (a) o texto revisado, (b) a tabela de afirmações e fontes, (c) a lista das alterações feitas, (d) os pontos que dependem de confirmação do autor e (e) o texto revisado em um arquivo Word (.docx) pronto para importar no site, seguindo o FORMATO DO ARQUIVO abaixo.',
      '',
      'REGRAS',
      '- Não acrescente fatos ausentes do original sem indicá-los como sugestão.',
      '- Preserve a estrutura em Markdown, as tabelas e os links existentes.',
      '- Use linguagem neutra e descritiva, sem termos de avaliação.',
      '- Responda em português do Brasil.',
      '',
      'FORMATO DO ARQUIVO .DOCX (o site lê estes elementos e os converte automaticamente)',
      '- Título da matéria na primeira linha, com o estilo "Título" do Word, sem numeração.',
      '- Logo abaixo do título: o subtítulo (uma frase de até 150 caracteres que complete o título), com o estilo "Subtítulo" do Word.',
      '- Em seguida, uma linha no formato "Palavras-chave: termo 1; termo 2; termo 3" (de 4 a 7 termos, separados por ponto e vírgula, sem ponto final).',
      '- Abertura: um parágrafo de entrada, sem cabeçalho, que responda à pergunta do título e destaque em negrito a ideia principal.',
      '- Seções com o estilo "Título 1" (e subseções, se necessário, com "Título 2"), com títulos curtos e informativos. Nunca simule título só com negrito ou tamanho de letra.',
      '- Parágrafos curtos, em estilo "Normal". Para destaques use negrito ou itálico; para links use hiperlink do Word.',
      '- Listas com marcadores reais do Word (lista com marcadores), nunca o caractere de bolinha digitado.',
      '- Tabelas: use tabelas reais do Word, com a primeira linha como cabeçalho, sem células mescladas, sem tabelas dentro de tabelas e com textos curtos nas células (até 12 colunas). Use tabela para comparar situações, estudos ou números; cada tabela deve vir logo após o parágrafo que a introduz.',
      '- Estrutura sugerida: abertura; seções temáticas (com tabela quando houver comparação); "O que isso significa para quem empreende" (lista); "Conclusão"; "Referências".',
      '- Citações no texto no formato Autor (ano), com sobrenome em maiúscula e minúscula, por exemplo Weyl e Fabinger (2013) ou (Politi & Mattos, 2011).',
      '- Referências ao final, sob o título "Referências" (estilo "Título 1"), em ordem alfabética, no padrão ABNT, cada uma terminando com o link de acesso (DOI ou URL) como hiperlink. Inclua somente fontes que você verificou; não invente referências.',
      '- Não inclua imagens, caixas de texto, cabeçalho, rodapé, sumário, índice, notas de rodapé nem a declaração de uso de IA (ela é preenchida no site).',
      '- Extensão: entre 600 e 900 palavras, salvo orientação diferente do autor. Linguagem clara para contadores e empresários.',
      '',
      'DADOS DA MATÉRIA',
      'Título: ' + (d.titulo || '(sem título)'),
      d.subtitulo ? 'Subtítulo: ' + d.subtitulo : null,
      d.categoria ? 'Seção: ' + d.categoria : null,
      d.autoria ? 'Autoria: ' + d.autoria : null,
      '',
      'TEXTO DO AUTOR',
      texto || '(sem texto)',
    ].filter(function (l) { return l !== null; }).join('\n');
  }
  // prompt para criar ou padronizar uma Página Dinâmica em qualquer IA: descreve os blocos aceitos, o Markdown e a identidade visual, e pede a resposta em JSON pronto para "Aplicar JSON"
  function montarPromptPagina(d) {
    var atual = JSON.stringify(d.blocos || [], null, 2);
    return [
      'Você atuará como redator e diagramador de páginas para o site Se Liga Contador (seligacontador.com.br), site informativo de Contabilidade e Gestão voltado a contadores e empresários, mantido por estudantes e professores de Ciências Contábeis da UNEMAT.',
      '',
      'OBJETIVO',
      'Criar (ou reorganizar, se já houver conteúdo abaixo) o conteúdo de uma página do site, respeitando o visual e a identidade do site. A resposta será colada no editor de Páginas Dinâmicas, por isso deve seguir exatamente o formato descrito.',
      '',
      'IDENTIDADE VISUAL E TOM (o visual é aplicado pelo site; você escolhe apenas estrutura e texto)',
      '- Cores do site: rosa #be185d (destaque e links), verde-azulado #0f766e (apoio), texto #1e1b3a, fundos claros #ffffff e #fdf4f8; há tema escuro automático. Não use HTML, CSS, cores nem emojis: o site aplica o estilo sozinho.',
      '- Tom: informativo, claro e acessível, em português do Brasil; linguagem neutra e descritiva, sem termos de avaliação e sem promessas.',
      '- Hierarquia: título da página já existe no cabeçalho; no texto use "##" para seções e "###" para subseções (nunca "#").',
      '- Parágrafos curtos, listas quando houver itens, no máximo uma ideia por parágrafo.',
      '',
      'FORMATO DA RESPOSTA',
      'Responda somente com uma lista JSON válida de blocos (sem comentários, sem texto antes ou depois, dentro de um único bloco de código). Cada bloco é um objeto com "tipo". Tipos aceitos e campos:',
      '- {"tipo":"texto","texto":"Markdown"}: Markdown aceito: ## e ### títulos, listas com "- ", **negrito**, *itálico*, [texto](https://...), tabelas com | e linha de separação |---|---|. Imagens só por ![legenda](drive:ID_DO_ARQUIVO) quando o ID for informado por mim.',
      '- {"tipo":"citacao","texto":"...","autor":"..."}',
      '- {"tipo":"cartoes","itens":[{"titulo":"...","resumo":"...","link":"/p/ID ou https://..."}]} (até 24 itens)',
      '- {"tipo":"numeros","itens":[{"valor":"59","rotulo":"Matérias publicadas"}]} (até 12; use só números que eu informar)',
      '- {"tipo":"tabela","titulo":"opcional","colunas":["Item","Valor"],"linhas":[["A","10"],["B","20"]]} (tabelas de dados; até 12 colunas)',
      '- {"tipo":"linha_tempo","itens":[{"quando":"2026","titulo":"...","texto":"..."}]}',
      '- {"tipo":"sanfona","itens":[{"titulo":"Pergunta","texto":"Markdown da resposta","aberto":false}]} (perguntas frequentes)',
      '- {"tipo":"botao","rotulo":"Saiba mais","url":"https://..."}',
      '- {"tipo":"video","url":"link do YouTube","legenda":"..."}; {"tipo":"documento","drive_id":"ID","titulo":"..."}; {"tipo":"imagem","itens":[{"drive_id":"ID","legenda":"...","fonte":"..."}]}: só quando eu informar os IDs.',
      '- {"tipo":"estatisticas"} (painel de estatísticas do site) e {"tipo":"organograma"} (organograma do projeto): sem outros campos.',
      '',
      'REGRAS',
      '- Não invente dados, números, nomes, datas, links, normas nem IDs de arquivos; onde faltar informação, escreva no texto "[a confirmar]".',
      '- Cite a fonte de qualquer dado técnico ou norma (autor, ano, título e link), sem criar referências inexistentes.',
      '- Comece por um bloco de texto de abertura curto, organize o restante em blocos que facilitem a leitura (cartões, linha do tempo, sanfona) e termine, se fizer sentido, com um bloco "botao".',
      '- Mantenha os blocos de tipos especiais ("estatisticas", "organograma") se já existirem no conteúdo atual.',
      '',
      'PÁGINA',
      'Título: ' + (d.titulo || '(sem título)'),
      '',
      'CONTEÚDO ATUAL (JSON; base para reorganizar e padronizar. Se estiver vazio, crie do zero a partir do que eu pedir abaixo)',
      atual,
      '',
      'O QUE QUERO NESTA PÁGINA',
      '(descreva aqui o assunto, o público e o que a página deve conter)',
    ].join('\n');
  }
  function abrirPrompt(dados, cfg) {
    cfg = cfg || {};
    var area = h('textarea', { rows: 14 }); area.value = (cfg.montar || montarPrompt)(dados);
    var msg = h('div', { class: 'oculto' });
    var IAS = [
      { nome: 'Claude', simbolo: '✳', url: 'https://claude.ai/new' },
      { nome: 'Gemini', simbolo: '✦', url: 'https://gemini.google.com/app' },
      { nome: 'ChatGPT', simbolo: '⬡', url: 'https://chatgpt.com/' },
    ];
    var botoes = IAS.map(function (ia) {
      return h('button', { class: 'btn ia', type: 'button', title: 'Copiar o prompt e abrir ' + ia.nome, onclick: function () {
        var janela = window.open(ia.url, '_blank'); if (janela) janela.opener = null;
        copiarTexto(area.value).then(function () { aviso(msg, 'Prompt copiado. Cole (Ctrl+V) na conversa do ' + ia.nome + (janela ? '.' : ' — abra ' + ia.url + ' (o navegador bloqueou a nova aba).'), 'ok'); })
          .catch(function () { aviso(msg, 'Não consegui copiar automaticamente. Selecione o texto acima e copie (Ctrl+C).', 'erro'); });
      } }, [h('span', { class: 'ia-ico', 'aria-hidden': 'true' }, ia.simbolo), ' Copiar e abrir ' + ia.nome]);
    });
    var fundo = modal([h('h3', {}, cfg.titulo || 'Prompt de revisão'),
      h('p', { class: 'dica' }, cfg.dica || 'O prompt inclui o texto do autor. Você pode editá-lo antes de copiar. Os símbolos dos botões são ilustrativos.'),
      area, msg, h('p', { class: 'linha-ia' }, botoes),
      h('p', {}, h('button', { class: 'btn sec', onclick: function () { fundo.remove(); } }, 'Fechar'))]);
  }

  // ---------- Evoluir: sugestões recebidas e melhorias feitas (só Coordenador)
  function telaEvoluir(alvo) {
    var corpo = alvo || h('div'), msg = h('div', { class: 'oculto' }), filtro = 'pendente', dados = null;
    if (!alvo) casca('evoluir', 'Evoluir', corpo);
    var SITS = { pendente: 'Pendente', feito: 'Feito', negado: 'Negado' };
    function desenhar() {
      var sug = dados.sugestoes, cont = function (st) { return sug.filter(function (x) { return x.status === st; }).length; };
      var cartao = function (chave, rotulo, n) { return h('button', { type: 'button', class: 'cartao clic' + (filtro === chave ? ' ativo' : ''), onclick: function () { filtro = chave; desenhar(); } }, [h('div', { class: 't' }, rotulo), h('div', { class: 'n' }, String(n))]); };
      var lista = sug.filter(function (x) { return filtro === 'todas' || x.status === filtro; });
      var muda = function (x, st) {
        var resp = null;
        if (st !== 'pendente') { resp = prompt('Resposta ao autor da sugestão (opcional):', x.resposta || ''); if (resp === null) return; }
        api('PUT', 'sugestoes/' + x.id, { status: st, resposta: resp }).then(carregar).catch(function (e) { aviso(msg, e.message, 'erro'); });
      };
      corpo.replaceChildren(
        h('div', { class: 'cartoes' }, [cartao('pendente', 'Pendentes', cont('pendente')), cartao('feito', 'Feitas', cont('feito')), cartao('negado', 'Negadas', cont('negado')), cartao('todas', 'Todas', sug.length),
          h('div', { class: 'cartao' }, [h('div', { class: 't' }, 'Melhorias registradas'), h('div', { class: 'n' }, String(dados.melhorias.length))])]),
        msg,
        h('div', { class: 'caixa' }, [h('div', { class: 'rot' }, 'Sugestões (' + (SITS[filtro] || 'Todas') + ')'),
          lista.length ? h('table', {}, [h('thead', {}, h('tr', {}, ['Data', 'Quem sugeriu', 'Página', 'Sugestão', 'Situação', ''].map(function (t) { return h('th', {}, t); }))),
            h('tbody', {}, lista.map(function (x) {
              return h('tr', {}, [h('td', {}, fmt(x.criado_em)), h('td', {}, x.usuario_nome), h('td', {}, x.pagina),
                h('td', {}, [x.texto, x.resposta ? h('div', { class: 'dica' }, 'Resposta: ' + x.resposta) : null]), h('td', {}, SITS[x.status] || x.status),
                h('td', { class: 'acoes' }, [
                  x.status !== 'feito' ? h('button', { class: 'btn sec mini', onclick: function () { muda(x, 'feito'); } }, 'Feito') : null, ' ',
                  x.status !== 'negado' ? h('button', { class: 'btn sec mini', onclick: function () { muda(x, 'negado'); } }, 'Negar') : null, ' ',
                  x.status !== 'pendente' ? h('button', { class: 'btn sec mini', onclick: function () { muda(x, 'pendente'); } }, 'Reabrir') : null, ' ',
                  h('button', { class: 'btn perigo mini', onclick: function () { if (confirm('Excluir esta sugestão?')) api('DELETE', 'sugestoes/' + x.id).then(carregar); } }, 'Excluir')])]);
            }))]) : h('p', { class: 'dica' }, 'Nenhuma sugestão nesta situação.')]),
        h('div', { class: 'caixa' }, [h('div', { class: 'rot' }, 'Melhorias feitas no painel'),
          dados.melhorias.length ? h('table', {}, [h('thead', {}, h('tr', {}, ['Data', 'Melhoria', 'Detalhes'].map(function (t) { return h('th', {}, t); }))),
            h('tbody', {}, dados.melhorias.map(function (x) { return h('tr', {}, [h('td', {}, fmt(x.criado_em)), h('td', {}, h('b', {}, x.titulo)), h('td', {}, x.descricao || '')]); }))])
            : h('p', { class: 'dica' }, 'Nenhuma melhoria registrada ainda.')]));
    }
    function carregar() { api('GET', 'sugestoes').then(function (r) { dados = r; desenhar(); }).catch(function (e) { aviso(corpo, e.message, 'erro'); }); }
    carregar();
  }

  // ---------- índice XP
  // matriz de acesso: funções (linhas) × tipos de usuário (colunas); o Coordenador sempre tem tudo
  function caixaAcesso() {
    var msgA = h('div', { class: 'oculto' }), tab = h('div'), estado = null, marcas = {};
    function desenhar() {
      var cab = [h('th', {}, 'Menu e função')].concat(estado.perfis.map(function (p) { return h('th', { class: 'c' }, p); }));
      var linhas = []; var ultimo = null;
      estado.areas.forEach(function (a) {
        if (a.menu !== ultimo) { ultimo = a.menu; linhas.push(h('tr', { class: 'grp' }, h('td', { colspan: String(estado.perfis.length + 1) }, a.menu))); }
        linhas.push(h('tr', {}, [h('td', {}, a.rotulo)].concat(estado.perfis.map(function (p) {
          var ck = h('input', { type: 'checkbox' }); ck.checked = estado.matriz[a.id].indexOf(p) >= 0;
          ck.addEventListener('change', function () {
            var l = estado.matriz[a.id].filter(function (x) { return x !== p; }); if (ck.checked) l.push(p); estado.matriz[a.id] = l;
          });
          return h('td', { class: 'c' }, ck);
        }))));
      });
      tab.replaceChildren(h('div', { class: 'rolagem' }, h('table', {}, [h('thead', {}, h('tr', {}, cab)), h('tbody', {}, linhas)])));
    }
    api('GET', 'configuracoes/acesso').then(function (r) { estado = r; desenhar(); }).catch(function (e) { aviso(msgA, e.message, 'erro'); });
    return h('div', { class: 'caixa' }, [h('div', { class: 'rot' }, 'Quem vê cada menu'),
      h('p', { class: 'dica' }, 'Marque o que cada tipo de usuário pode fazer. O Coordenador sempre tem acesso a tudo, e Configurações, Usuários e Créditos de todos são só dele. A regra vale no servidor, não só no menu, e vale no próximo login do usuário.'),
      tab,
      h('p', {}, h('button', { class: 'btn', type: 'button', onclick: function () {
        api('PUT', 'configuracoes/acesso', { matriz: estado.matriz }).then(function () { aviso(msgA, 'Acessos salvos.', 'ok'); }).catch(function (e) { aviso(msgA, e.message, 'erro'); });
      } }, 'Salvar acessos')), msgA]);
  }

  // categorias das matérias (Configurações): listar, renomear, criar e excluir as vazias
  function caixaCategorias() {
    var msgC = h('div', { class: 'oculto' }), lista = h('div'), novo = h('input', { type: 'text', placeholder: 'Nome da nova categoria', maxlength: 60 });
    function carregar() {
      api('GET', 'categorias').then(function (cs) {
        lista.replaceChildren.apply(lista, cs.map(function (c) {
          var nm = h('input', { type: 'text', value: c.nome, maxlength: 60 });
          return h('div', { class: 'barra' }, [nm, h('span', { class: 'dica' }, c.materias + ' matéria(s)'),
            h('button', { class: 'btn sec mini', type: 'button', onclick: function () {
              var v = nm.value.trim(); if (!v || v === c.nome) return;
              api('PUT', 'categorias/' + c.id, { nome: v }).then(function () { aviso(msgC, 'Renomeada. As ' + c.materias + ' matéria(s) foram atualizadas.', 'ok'); carregar(); }).catch(function (e) { aviso(msgC, e.message, 'erro'); });
            } }, 'Salvar nome'),
            h('button', { class: 'btn sec mini', type: 'button', disabled: c.materias > 0, title: c.materias ? 'Só categorias sem matérias podem ser excluídas' : 'Excluir', onclick: function () {
              if (!confirm('Excluir a categoria "' + c.nome + '"?')) return;
              api('DELETE', 'categorias/' + c.id).then(function () { carregar(); }).catch(function (e) { aviso(msgC, e.message, 'erro'); });
            } }, 'Excluir')]);
        }));
      }).catch(function (e) { aviso(msgC, e.message, 'erro'); });
    }
    carregar();
    return h('div', { class: 'caixa' }, [h('div', { class: 'rot' }, 'Categorias das matérias'), lista,
      h('div', { class: 'barra' }, [novo, h('button', { class: 'btn', type: 'button', onclick: function () {
        if (!novo.value.trim()) return;
        api('POST', 'categorias', { nome: novo.value }).then(function () { novo.value = ''; aviso(msgC, 'Categoria criada.', 'ok'); carregar(); }).catch(function (e) { aviso(msgC, e.message, 'erro'); });
      } }, 'Adicionar categoria')]),
      h('p', { class: 'dica' }, 'Renomear atualiza todas as matérias da categoria. A Imprensa também pode criar e renomear dentro da matéria.'), msgC]);
  }

  // pesos do índice XP (ficam em Configurações; só o Coordenador altera)
  function caixaPesosXp() {
    var msgX = h('div', { class: 'oculto' }), pm = h('input', { type: 'number', min: 0 }), ps = h('input', { type: 'number', min: 0 }), pa = h('input', { type: 'number', min: 0 });
    api('GET', 'xp').then(function (r) { pm.value = r.pesos.materia; ps.value = r.pesos.sugestao; pa.value = r.pesos.acesso; }).catch(function (e) { aviso(msgX, e.message, 'erro'); });
    return h('div', { class: 'caixa' }, [h('div', { class: 'rot' }, 'Pesos do índice XP'),
      h('label', {}, 'Por matéria publicada'), pm, h('label', {}, 'Por sugestão aceita'), ps, h('label', {}, 'Por dia com acesso'), pa,
      h('p', { class: 'dica' }, 'XP = matérias × peso + sugestões × peso + dias com acesso × peso. Vale para professores, creditantes, líderes e coordenadores.'),
      h('p', {}, h('button', { class: 'btn', type: 'button', onclick: function () {
        api('PUT', 'xp/pesos', { materia: pm.value, sugestao: ps.value, acesso: pa.value }).then(function () { aviso(msgX, 'Pesos salvos.', 'ok'); }).catch(function (e) { aviso(msgX, e.message, 'erro'); });
      } }, 'Salvar pesos')), msgX]);
  }

  // ranking de XP (só Coordenador), exibido no Dashboard
  function caixaXp() {
    var corpo = h('div', { class: 'caixa' }, h('h2', {}, 'Ranking de XP'));
    var msg = h('div', { class: 'oculto' });
    api('GET', 'xp').then(function (r) {
      var cartao = function (t, v, sub) { return h('div', { class: 'cartao' }, [h('div', { class: 't' }, t), h('div', { class: 'v' }, String(v)), sub ? h('div', { class: 'dica' }, sub) : null]); };
      corpo.append(msg,
        h('p', { class: 'dica' }, 'XP = matérias publicadas × ' + r.pesos.materia + ' + sugestões aceitas × ' + r.pesos.sugestao + ' + dias com acesso × ' + r.pesos.acesso + '. É separado dos créditos de extensão, que contam só para alunos Creditantes e Líderes.' + (r.ranking ? ' Os pesos são editados em Configurações.' : '')));
      if (r.eu) corpo.append(h('div', { class: 'cartoes' }, [cartao('Seu XP', r.eu.xp, r.posicao + 'º entre ' + r.total), cartao('Matérias publicadas', r.eu.materias), cartao('Sugestões aceitas', r.eu.sugestoes), cartao('Dias com acesso', r.eu.acessos)]));
      else corpo.append(h('p', { class: 'dica' }, 'Seu perfil não participa do ranking de XP.'));
      if (r.ranking) {
        corpo.append(h('table', {}, [
          h('thead', {}, h('tr', {}, ['#', 'Nome', 'Perfis', 'Matérias', 'Sugestões', 'Dias de acesso', 'XP'].map(function (x) { return h('th', {}, x); }))),
          h('tbody', {}, r.ranking.map(function (x, i) { return h('tr', {}, [h('td', {}, i + 1), h('td', {}, x.nome), h('td', {}, x.perfis.join(', ')), h('td', {}, x.materias), h('td', {}, x.sugestoes), h('td', {}, x.acessos), h('td', {}, h('b', {}, x.xp))]); }))]));
      }
    }).catch(function (e) { aviso(msg, e.message, 'erro'); corpo.append(msg); });
    return corpo;
  }

  // ---------- TCC: emissor de documentos (Coordenador e Professor)
  function telaTcc() {
    var corpo = h('div'); casca('tcc', 'TCC: emissor de documentos', corpo);
    var msg = h('div', { class: 'oculto' });
    var nota = h('input', { type: 'text', placeholder: 'Orientador pretendido (substituição)' }), decl = h('input', { type: 'text', placeholder: 'Nome do declarante (declaração de banca)' });
    var busca = h('input', { type: 'search', placeholder: 'Buscar por acadêmico, orientador ou título' });
    var fase = h('select', {}, [h('option', { value: '' }, 'Todas as fases'), h('option', { value: 'TCC 1' }, 'TCC 1'), h('option', { value: 'TCC 2' }, 'TCC 2')]);
    var sit = h('select', {}, [h('option', { value: '' }, 'Todas as situações'), h('option', { value: 'Ativo' }, 'Ativo'), h('option', { value: 'Aprovado' }, 'Aprovado'), h('option', { value: 'Inativo' }, 'Inativo'), h('option', { value: 'Desistente' }, 'Desistente')]);
    var pessoas = h('datalist', { id: 'pessoas-tcc' });
    var lista = h('div'), dados = [], modelos = [], aluno = soAluno(), admin = tem('Coordenador'), marcados = {};
    var CAMPOS = [['aluno', 'Acadêmico'], ['matricula', 'Matrícula'], ['fase', 'Fase (TCC 1 ou TCC 2)'], ['status', 'Situação (Ativo, Aprovado, Inativo)'], ['orientador', 'Orientador'], ['coorientador', 'Coorientador'], ['membro1', 'Membro 1 da banca'], ['membro2', 'Membro 2 da banca'], ['titulo', 'Título'], ['inicio', 'Início da orientação (dd/mm/aaaa)'], ['fim', 'Término da orientação (dd/mm/aaaa)'], ['sem_qualificacao', 'Semestre do TCC 1'], ['sem_defesa', 'Semestre do TCC 2'], ['data_qualificacao', 'Data da qualificação'], ['data_banca', 'Data da banca'], ['horario', 'Horário'], ['sala', 'Sala'], ['etapa', 'Etapa']];
    function formTrabalho(t) {
      var novo = !t, ent = {}, m2 = h('div', { class: 'oculto' });
      var DOC = ['orientador', 'coorientador', 'membro1', 'membro2'];
      var campos = CAMPOS.map(function (c) {
        var i = h('input', { type: 'text', value: (t && t[c[0]]) || '' });
        if (DOC.indexOf(c[0]) >= 0) { i.setAttribute('list', 'pessoas-tcc'); i.placeholder = 'Escolha no cadastro ou digite (membro externo)'; }
        ent[c[0]] = i; return [h('label', {}, c[1]), i]; });
      if (aluno) Object.keys(ent).forEach(function (k) { ent[k].disabled = true; });
      var docs = novo ? null : h('div', { class: 'barra' }, [h('b', {}, 'Documentos já preenchidos:')].concat(modelos.filter(function (mo) { return !mo.fase || mo.fase === t.fase; }).map(function (mo) {
        return h('button', { class: 'btn sec mini', type: 'button', title: mo.nome, onclick: function () { abrir(t, mo); } }, mo.tipo || mo.nome);
      })));
      var fm = modal([h('h2', {}, novo ? 'Novo trabalho de TCC' : (aluno ? 'Meu trabalho: ' : 'Ficha: ') + t.aluno), docs].concat([].concat.apply([], campos)).concat([m2,
        h('p', {}, [aluno ? null : h('button', { class: 'btn', type: 'button', onclick: function () {
          var b = {}; CAMPOS.forEach(function (c) { b[c[0]] = ent[c[0]].value; });
          api(novo ? 'POST' : 'PUT', 'tcc/trabalhos' + (novo ? '' : '/' + t.id), b).then(function () { fm.remove(); recarregar(); })
            .catch(function (e) { aviso(m2, e.message, 'erro'); });
        } }, 'Salvar'), ' ', h('button', { class: 'btn sec', type: 'button', onclick: function () { fm.remove(); } }, aluno ? 'Fechar' : 'Cancelar')])]));
    }
    function formAcesso(t) {
      var m2 = h('div', { class: 'oculto' }), em = h('input', { type: 'email', value: t.email_aluno || '', placeholder: 'E-mail do acadêmico (ex.: nome@unemat.br)' });
      var fm = modal([h('h2', {}, 'Liberar acesso: ' + t.aluno),
        h('p', { class: 'dica' }, 'O acadêmico recebe um link por e-mail para criar a própria senha (vale 2 dias). Depois entra com este e-mail e emite só os documentos dele: aceite de orientação, aceite de coorientação, desistência e substituição.'),
        h('label', {}, 'E-mail'), em, m2,
        h('p', {}, [h('button', { class: 'btn', type: 'button', onclick: function () {
          api('POST', 'tcc/trabalhos/' + t.id + '/acesso', { email: em.value }).then(function (r) {
            aviso(m2, r.enviado ? 'Acesso liberado e e-mail enviado.' : 'Acesso liberado, mas o e-mail não saiu. Peça ao acadêmico para usar "Esqueci minha senha" na tela de entrada.', r.enviado ? 'ok' : 'erro'); recarregar();
          }).catch(function (e) { aviso(m2, e.message, 'erro'); });
        } }, 'Liberar e enviar link'), ' ', h('button', { class: 'btn sec', type: 'button', onclick: function () { fm.remove(); } }, 'Fechar')])]);
    }
    function montarConfigTcc(el) {
      var m2 = h('div', { class: 'oculto' }), ent = {}, ROT = { INSTITUICAO: 'Instituição', UNIDADE: 'Unidade (faculdade/departamento)', CAMPUS: 'Câmpus', NOME_CURSO: 'Curso', COORDENADOR_CURSO: 'Coordenador(a) do curso', CIDADE: 'Cidade', RESOLUCAO: 'Resolução do TCC' };
      el.append(h('h3', {}, 'Dados da instituição nos documentos'), h('p', { class: 'dica' }, 'Estes dados preenchem todos os modelos de documento do TCC.'));
      api('GET', 'tcc/parametros').then(function (par) {
        var cs = Object.keys(ROT).map(function (k) { var i = h('input', { type: 'text', value: par[k] || '' }); ent[k] = i; return [h('label', {}, ROT[k]), i]; });
        el.append.apply(el, [].concat.apply([], cs).concat([m2, h('p', {}, h('button', { class: 'btn', type: 'button', onclick: function () {
          var b = {}; Object.keys(ROT).forEach(function (k) { b[k] = ent[k].value; });
          api('PUT', 'tcc/parametros', b).then(function () { aviso(m2, 'Dados salvos.', 'ok'); }).catch(function (e) { aviso(m2, e.message, 'erro'); });
        } }, 'Salvar'))]));
        el.append(h('h3', {}, 'Modelos de documento'), h('table', {}, [h('thead', {}, h('tr', {}, ['Código', 'Documento', 'Fase'].map(function (x) { return h('th', {}, x); }))),
          h('tbody', {}, modelos.map(function (mo) { return h('tr', {}, [h('td', {}, mo.id), h('td', {}, mo.tipo || mo.nome), h('td', {}, mo.fase || 'Todas')]); }))]));
      }).catch(function (e) { aviso(msg, e.message, 'erro'); });
    }
    function recarregar() { api('GET', 'tcc/trabalhos').then(function (r) { dados = r; desenhar(); }).catch(function (e) { aviso(msg, e.message, 'erro'); }); }
    function abrir(t, mo) {
      api('POST', 'tcc/emitir', { trabalho_id: t.id, modelo_id: mo.id, novo_orientador: nota.value, declarante: decl.value }).then(function (r) {
        var doc = h('div', { class: 'doc' }); doc.innerHTML = r.html;
        var fecha = function () { m.remove(); };
        var m = modal([
          h('div', { class: 'nao-imprimir' }, [r.faltando.length ? h('p', { class: 'msg erro' }, 'Campos sem dado (aparecem como ________): ' + r.faltando.join(', ') + '. Complete no cadastro ou preencha à mão.') : null,
            h('p', {}, [h('button', { class: 'btn', type: 'button', onclick: function () {
              document.body.classList.add('imprimindo'); var t0 = document.title; document.title = r.titulo;
              setTimeout(function () { window.print(); document.body.classList.remove('imprimindo'); document.title = t0; }, 50);
            } }, 'Imprimir / salvar em PDF'), ' ', h('button', { class: 'btn sec', type: 'button', onclick: fecha }, 'Fechar')])]), doc]);
      }).catch(function (e) { aviso(msg, e.message, 'erro'); });
    }
    var selModelo = h('select', {}, [h('option', { value: '*' }, 'Todos os documentos da fase')]);
    var contagem = h('b', {}, '0 selecionado(s)'), contagem2 = h('b', {}, '0 selecionado(s)');
    function ids() { return Object.keys(marcados).filter(function (k) { return marcados[k]; }).map(Number); }
    // cartões de resumo: cada um define um filtro (cartao.teste) e compara com o semestre anterior
    var cartao = null, semRef = h('select', {}), painelCartoes = h('div');
    function semAnterior(sm) { var a = sm.split('/'), ano = +a[0], n = +a[1]; return n === 1 ? (ano - 1) + '/2' : ano + '/1'; }
    function semestres() {
      var set = {}; dados.forEach(function (t) { [t.sem_qualificacao, t.sem_defesa].forEach(function (v) { if (/^\d{4}\/\d$/.test(v || '')) set[v] = 1; }); });
      return Object.keys(set).sort().reverse();
    }
    function definicoes(sm) {
      var ativo = function (t) { return t.status === 'Ativo' && (t.fase === 'TCC 1' || t.fase === 'TCC 2'); };
      return [
        { id: 'ativos', rotulo: 'Alunos ativos em TCC', teste: ativo, valor: dados.filter(ativo).length, sub: 'TCC 1: ' + dados.filter(function (t) { return ativo(t) && t.fase === 'TCC 1'; }).length + ' · TCC 2: ' + dados.filter(function (t) { return ativo(t) && t.fase === 'TCC 2'; }).length },
        { id: 'tcc1', rotulo: 'TCC 1 em ' + sm, por: function (x) { return function (t) { return t.sem_qualificacao === x; }; } },
        { id: 'tcc2', rotulo: 'TCC 2 em ' + sm, por: function (x) { return function (t) { return t.sem_defesa === x; }; } },
        { id: 'aprov', rotulo: 'Aprovados em ' + sm, por: function (x) { return function (t) { return t.status === 'Aprovado' && t.sem_defesa === x; }; } },
        { id: 'saidas', rotulo: 'Desistentes e inativos', teste: function (t) { return t.status === 'Desistente' || t.status === 'Inativo'; }, valor: dados.filter(function (t) { return t.status === 'Desistente' || t.status === 'Inativo'; }).length, sub: 'todos os semestres' },
      ].map(function (d) {
        if (d.por) {
          d.teste = d.por(sm); d.valor = dados.filter(d.teste).length;
          var ant = dados.filter(d.por(semAnterior(sm))).length, dif = d.valor - ant;
          d.sub = (dif > 0 ? '+' : '') + dif + ' vs ' + semAnterior(sm) + ' (' + ant + ')';
        }
        return d;
      });
    }
    function desenharCartoes() {
      var sems = semestres(); if (!sems.length) { painelCartoes.replaceChildren(); return; }
      if (!semRef.options.length) { sems.forEach(function (x) { semRef.appendChild(h('option', { value: x }, x)); }); semRef.value = sems[0]; }
      var defs = definicoes(semRef.value);
      if (cartao) { var d0 = defs.filter(function (d) { return d.id === cartao.id; })[0]; cartao = d0 || null; }
      painelCartoes.replaceChildren(h('div', { class: 'barra' }, [h('label', {}, 'Semestre de referência'), semRef, cartao ? h('button', { class: 'btn sec mini', type: 'button', onclick: function () { cartao = null; desenhar(); } }, 'Limpar filtro do cartão') : null]),
        h('div', { class: 'cartoes' }, defs.map(function (d) {
          return h('button', { type: 'button', class: 'cartao clic' + (cartao && cartao.id === d.id ? ' ativo' : ''), onclick: function () { cartao = cartao && cartao.id === d.id ? null : d; fase.value = ''; sit.value = ''; desenhar(); } },
            [h('div', { class: 't' }, d.rotulo), h('div', { class: 'n' }, String(d.valor)), h('div', { class: 't' }, d.sub)]);
        })));
    }
    semRef.addEventListener('change', function () { desenhar(); });
    function visiveis() {
      var q = busca.value.toLowerCase();
      return dados.filter(function (t) {
        return (!cartao || cartao.teste(t)) && (!fase.value || t.fase === fase.value) && (!sit.value || t.status === sit.value) &&
          (!q || [t.aluno, t.orientador, t.membro1, t.membro2, t.titulo].join(' ').toLowerCase().indexOf(q) >= 0);
      });
    }
    function emitirLote() {
      var sel = dados.filter(function (t) { return marcados[t.id]; });
      if (!sel.length) { aviso(msg, 'Marque ao menos um acadêmico.', 'erro'); return; }
      var tarefas = [];
      sel.forEach(function (t) {
        modelos.filter(function (mo) { return selModelo.value === '*' ? mo.fase === t.fase : mo.id === selModelo.value && (!mo.fase || mo.fase === t.fase); })
          .forEach(function (mo) { tarefas.push({ t: t, mo: mo }); });
      });
      if (!tarefas.length) { aviso(msg, 'Nenhum documento deste tipo se aplica à fase dos selecionados.', 'erro'); return; }
      aviso(msg, 'Gerando ' + tarefas.length + ' documento(s)…', 'ok');
      var htmls = [], falt = {};
      tarefas.reduce(function (p, x) {
        return p.then(function () { return api('POST', 'tcc/emitir', { trabalho_id: x.t.id, modelo_id: x.mo.id, novo_orientador: nota.value, declarante: decl.value }).then(function (r) {
          htmls.push(r.html); if (r.faltando.length) falt[x.t.aluno] = (falt[x.t.aluno] || []).concat(r.faltando);
        }); });
      }, Promise.resolve()).then(function () {
        limparAviso(msg);
        var doc = h('div'); doc.innerHTML = htmls.map(function (x) { return '<div class="doc quebra">' + x + '</div>'; }).join('');
        var nomes = Object.keys(falt);
        var m = modal([h('div', { class: 'nao-imprimir' }, [
          nomes.length ? h('p', { class: 'msg erro' }, 'Campos sem dado (saem como ________): ' + nomes.map(function (n) { return n + ' (' + falt[n].filter(function (v, i, a) { return a.indexOf(v) === i; }).join(', ') + ')'; }).join('; ') + '.') : null,
          h('p', {}, [h('button', { class: 'btn', type: 'button', onclick: function () {
            document.body.classList.add('imprimindo'); var t0 = document.title; document.title = 'Documentos de TCC';
            setTimeout(function () { window.print(); document.body.classList.remove('imprimindo'); document.title = t0; }, 50);
          } }, 'Imprimir tudo / salvar em PDF (' + htmls.length + ')'), ' ', h('button', { class: 'btn sec', type: 'button', onclick: function () { m.remove(); } }, 'Fechar')])]), doc]);
      }).catch(function (e) { aviso(msg, e.message, 'erro'); });
    }
    function acaoLote(acao, rotulo) {
      var sel = ids(); if (!sel.length) { aviso(msg, 'Marque ao menos um acadêmico.', 'erro'); return; }
      if (!confirm(rotulo + ' ' + sel.length + ' acadêmico(s)?')) return;
      api('POST', 'tcc/lote', { ids: sel, acao: acao }).then(function (r) {
        aviso(msg, r.alterados + ' alterado(s)' + (r.ignorados ? ', ' + r.ignorados + ' ignorado(s) (sem permissão ou já na fase 2)' : '') + '.', 'ok'); marcados = {}; recarregar();
      }).catch(function (e) { aviso(msg, e.message, 'erro'); });
    }
    function desenhar() {
      if (!aluno) desenharCartoes();
      var vis = visiveis();
      contagem.textContent = ids().length + ' selecionado(s)'; contagem2.textContent = contagem.textContent;
      var todos = h('input', { type: 'checkbox', title: 'Marcar todos os listados' });
      todos.checked = vis.length > 0 && vis.every(function (t) { return marcados[t.id]; });
      todos.addEventListener('change', function () { vis.forEach(function (t) { marcados[t.id] = todos.checked; }); desenhar(); });
      var cab = (aluno ? [] : [h('th', {}, todos)]).concat(['Acadêmico', 'Fase', 'Situação', 'Orientador', 'Banca'].map(function (x) { return h('th', {}, x); }));
      if (aluno) cab.push(h('th', {}, 'Documentos'));
      lista.replaceChildren(h('p', { class: 'dica' }, vis.length + ' de ' + dados.length + ' trabalho(s). Clique no nome para abrir a ficha: ver, editar e imprimir os documentos dele.'), h('table', {}, [
        h('thead', {}, h('tr', {}, cab)),
        h('tbody', {}, vis.map(function (t) {
          var ck = h('input', { type: 'checkbox' }); ck.checked = !!marcados[t.id];
          ck.addEventListener('change', function () { marcados[t.id] = ck.checked; contagem.textContent = ids().length + ' selecionado(s)'; contagem2.textContent = contagem.textContent; });
          var nome = h('a', { href: '#', onclick: function (e) { e.preventDefault(); formTrabalho(t); } }, [h('b', {}, t.aluno)]);
          var cels = [h('td', {}, [nome, t.titulo ? h('div', { class: 'dica' }, t.titulo) : null]), h('td', {}, t.fase || '—'), h('td', {}, t.status || '—'),
            h('td', {}, t.orientador || '—'), h('td', {}, [t.membro1, t.membro2].filter(Boolean).join('; ') || '—')];
          if (aluno) cels.push(h('td', { class: 'acoes' }, modelos.filter(function (mo) { return !mo.fase || mo.fase === t.fase; }).map(function (mo) {
            return h('button', { class: 'btn sec mini', type: 'button', title: mo.nome, onclick: function () { abrir(t, mo); } }, mo.tipo || mo.nome);
          })));
          else cels.unshift(h('td', {}, ck));
          return h('tr', {}, cels);
        }))]));
    }
    [busca, nota, decl].forEach(function (i) { i.addEventListener('input', desenhar); });
    [fase, sit].forEach(function (i) { i.addEventListener('change', desenhar); });
    // guias: Trabalhos (lista e ações em lote), Documentos (emissão) e Configuração (só Coordenador)
    var painelCfg = h('div', { class: 'oculto' });
    var GT = [
      { id: 'trabalhos', rotulo: 'Trabalhos', painel: h('div', {}, [
        admin ? h('div', { class: 'barra' }, [h('button', { class: 'btn', type: 'button', onclick: function () { formTrabalho(null); } }, 'Novo trabalho')]) : null,
        aluno ? null : painelCartoes,
        h('div', { class: 'barra' }, [busca, fase, sit]),
        aluno ? null : h('div', { class: 'barra' }, [contagem,
          h('button', { class: 'btn sec', type: 'button', onclick: function () { acaoLote('promover', 'Promover para o TCC 2:'); } }, 'Promover TCC 1 → TCC 2'),
          h('button', { class: 'btn sec', type: 'button', onclick: function () { acaoLote('aprovar', 'Marcar como aprovado:'); } }, 'Aprovar'),
          h('button', { class: 'btn sec', type: 'button', onclick: function () { acaoLote('desistente', 'Marcar como desistente:'); } }, 'Desistente')]),
        lista]) },
      { id: 'documentos', rotulo: 'Documentos', painel: h('div', { class: 'oculto' }, [
        h('p', { class: 'dica' }, aluno ? 'Escolha o documento na lista da guia Trabalhos. Para a substituição, informe abaixo o orientador pretendido.'
          : 'Marque os acadêmicos na guia Trabalhos, escolha o documento e emita. O modelo é preenchido com os dados do cadastro e abre para imprimir ou salvar em PDF.'),
        h('div', { class: 'barra' }, aluno ? [nota] : [nota, decl]),
        aluno ? null : h('div', { class: 'barra' }, [contagem2, selModelo, h('button', { class: 'btn', type: 'button', onclick: emitirLote }, 'Emitir documentos')]),
        h('p', {}, [h('a', { class: 'btn sec', target: '_blank', rel: 'noopener', href: 'https://cms.unemat.br/download/documentos/bloco-documento-arquivo/gIoIMolj2q8YSvHTw8n2gkBhYdQCqrTJ5lozd4BV/Diretrizes-e-Procedimentos-Relativos-ao-Trabalho-de-Conclusao-de-Curso-Tcc-Resolucao-0472025-Conepe.pdf' }, 'Resolução 047/2025-CONEPE (TCC na UNEMAT)')])]) },
    ];
    if (admin) GT.push({ id: 'configuracao', rotulo: 'Configuração', painel: painelCfg, montar: function () { montarConfigTcc(painelCfg); } });
    GT.forEach(function (g) {
      g.botao = h('button', { type: 'button', class: 'guia' }, g.rotulo);
      g.botao.addEventListener('click', function () { guiaTcc(g.id); });
    });
    function guiaTcc(qual) {
      GT.forEach(function (g) {
        g.botao.className = 'guia' + (g.id === qual ? ' ativa' : '');
        g.painel.className = g.id === qual ? '' : 'oculto';
        if (g.id === qual && g.montar && !g.pronto) { g.pronto = true; g.montar(); }
      });
      contagem2.textContent = contagem.textContent;
    }
    corpo.append(pessoas);
    if (!soAluno()) api('GET', 'tcc/pessoas').then(function (r) { r.forEach(function (x) { pessoas.appendChild(h('option', { value: x.nome })); }); }).catch(function () {});
    corpo.append(msg, h('div', { class: 'guias' }, GT.map(function (g) { return g.botao; })));
    GT.forEach(function (g) { corpo.append(g.painel); });
    guiaTcc('trabalhos');
    Promise.all([api('GET', 'tcc/trabalhos'), api('GET', 'tcc/modelos')]).then(function (r) { dados = r[0]; modelos = r[1]; modelos.forEach(function (mo) { selModelo.appendChild(h('option', { value: mo.id }, mo.tipo || mo.nome)); }); desenhar(); })
      .catch(function (e) { aviso(msg, e.message, 'erro'); });
  }

  // ---------- configurações gerais (só Coordenador)
  function telaConfiguracoes(guiaInicial) {
    var corpo = h('div');
    // guias: Geral (conteúdo abaixo), Acesso aos menus e Evoluir; as duas últimas carregam ao abrir
    var GUIAS = [
      { id: 'geral', rotulo: 'Geral', painel: corpo },
      { id: 'acessos', rotulo: 'Acesso aos menus', painel: h('div', { class: 'oculto' }), montar: function (el) { el.appendChild(caixaAcesso()); } },
      { id: 'evoluir', rotulo: 'Evoluir', painel: h('div', { class: 'oculto' }), montar: telaEvoluir },
    ];
    GUIAS.forEach(function (g) {
      g.botao = h('button', { type: 'button', class: 'guia' }, g.rotulo);
      g.botao.addEventListener('click', function () { mostrarGuia(g.id, true); });
    });
    function mostrarGuia(qual, empurrar) {
      if (empurrar) urlGuia(qual === 'geral' ? 'configuracoes' : qual);
      GUIAS.forEach(function (g) {
        g.botao.className = 'guia' + (g.id === qual ? ' ativa' : '');
        if (g.id === 'geral') corpo.hidden = qual !== 'geral'; else g.painel.className = g.id === qual ? '' : 'oculto';
        if (g.id === qual && g.montar && !g.pronto) { g.pronto = true; g.montar(g.painel); }
      });
    }
    casca('configuracoes', 'Configurações', h('div', {}, [h('div', { class: 'guias' }, GUIAS.map(function (g) { return g.botao; })), corpo].concat(GUIAS.slice(1).map(function (g) { return g.painel; }))));
    mostrarGuia(guiaInicial || 'geral');
    var msg = h('div', { class: 'oculto' });
    api('GET', 'configuracoes/geral').then(function (c) {
      var pasta = h('input', { type: 'text', value: c.pasta_imagens, placeholder: c.pasta_padrao ? 'Vazio = ' + c.pasta_padrao : 'Link ou ID da pasta do Drive' });
      var sim = function (v) { return v ? 'configurado' : 'não configurado'; };
      var msgM = h('div', { class: 'oculto' }), msgGa = h('div', { class: 'oculto' });
      var txtAviso = h('textarea', { rows: 6 }); txtAviso.value = c.aviso_noticias || ''; var msgAv = h('div', { class: 'oculto' });
      var gaId = h('input', { type: 'text', value: c.ga_id || '', placeholder: 'G-XXXXXXXXXX' });
      var estado = h('b', {}, c.manutencao ? 'FORA DO AR (em manutenção)' : 'NO AR');
      var botaoM = h('button', { class: c.manutencao ? 'btn' : 'btn perigo', onclick: function () {
        var novo = !c.manutencao;
        if (novo && !confirm('Tirar o site do ar? Os visitantes verão a tela de manutenção. O painel continua acessível.')) return;
        api('PUT', 'configuracoes/geral', { manutencao: novo }).then(function (r) {
          c.manutencao = r.manutencao; estado.textContent = c.manutencao ? 'FORA DO AR (em manutenção)' : 'NO AR';
          botaoM.textContent = c.manutencao ? 'Colocar o site no ar' : 'Tirar o site do ar'; botaoM.className = c.manutencao ? 'btn' : 'btn perigo';
          aviso(msgM, c.manutencao ? 'Site em manutenção.' : 'Site no ar.', 'ok');
        }).catch(function (e) { aviso(msgM, e.message, 'erro'); });
      } }, c.manutencao ? 'Colocar o site no ar' : 'Tirar o site do ar');
      corpo.replaceChildren(
        h('div', { class: 'caixa' }, [h('div', { class: 'rot' }, 'Situação do site'),
          h('p', {}, ['Agora o site está: ', estado]),
          h('p', { class: 'dica' }, 'Fora do ar, os visitantes veem a tela de manutenção. O painel de administração continua acessível.'),
          h('p', {}, botaoM), msgM]),
        h('div', { class: 'caixa' }, [h('div', { class: 'rot' }, 'Aviso no rodapé das notícias'),
          h('label', {}, 'Texto do aviso (aparece depois de "Aviso:" no fim de toda matéria)'), txtAviso,
          h('p', { class: 'dica' }, 'Deixe vazio para não mostrar aviso. Mudanças aparecem no site em poucos minutos.'),
          h('p', {}, h('button', { class: 'btn', onclick: function () {
            api('PUT', 'configuracoes/geral', { aviso_noticias: txtAviso.value })
              .then(function () { aviso(msgAv, txtAviso.value.trim() ? 'Aviso salvo.' : 'Aviso removido do rodapé das notícias.', 'ok'); })
              .catch(function (e) { aviso(msgAv, e.message, 'erro'); });
          } }, 'Salvar aviso')), msgAv]),
        h('div', { class: 'caixa' }, [h('div', { class: 'rot' }, 'Google Analytics'),
          h('label', {}, 'ID de métricas do GA4'), gaId,
          h('p', { class: 'dica' }, 'Formato G-XXXXXXXXXX (Google Analytics › Administrador › Fluxos de dados › seu site). Vazio = Analytics desligado. Vale só para o site público, não para o painel.'),
          h('p', {}, h('button', { class: 'btn', onclick: function () {
            api('PUT', 'configuracoes/geral', { ga_id: gaId.value })
              .then(function (r) { gaId.value = r.ga_id; aviso(msgGa, r.ga_id ? 'Analytics ativado.' : 'Analytics desligado.', 'ok'); })
              .catch(function (e) { aviso(msgGa, e.message, 'erro'); });
          } }, 'Salvar')), msgGa]),
        caixaCategorias(),
        caixaPesosXp(),
        h('div', { class: 'caixa' }, [h('div', { class: 'rot' }, 'Pasta do Drive para imagens'),
          h('label', {}, 'Pasta usada no seletor de imagens das matérias'), pasta,
          h('p', { class: 'dica' }, 'Cole o link ou o ID da pasta. Deixe vazio para usar a pasta padrão do site.'),
          h('p', {}, h('button', { class: 'btn', onclick: function () {
            api('PUT', 'configuracoes/geral', { pasta_imagens: pasta.value })
              .then(function () { aviso(msg, 'Pasta salva.', 'ok'); })
              .catch(function (e) { aviso(msg, e.message, 'erro'); });
          } }, 'Salvar pasta')), msg]),
        h('div', { class: 'caixa' }, [h('div', { class: 'rot' }, 'Conexão com o Google Drive'),
          h('p', {}, 'Apps Script (GDRIVE_APPS_URL e GDRIVE_APPS_TOKEN): ' + sim(c.apps_script)),
          h('p', {}, 'Conta de serviço (GDRIVE_SA_JSON): ' + sim(c.conta_servico)),
          h('p', {}, 'Chave de API (GOOGLE_API_KEY): ' + sim(c.google_api_key)),
          h('p', { class: 'dica' }, 'Esses segredos ficam no Cloudflare e não aparecem aqui.'),
          h('p', {}, [
            h('a', { class: 'btn sec', target: '_blank', rel: 'noopener', href: 'https://drive.google.com/drive/folders/' + encodeURIComponent(c.pasta_imagens || c.pasta_padrao) }, 'Abrir pasta do Drive'), ' ',
            c.apps_editor ? h('a', { class: 'btn sec', target: '_blank', rel: 'noopener', href: c.apps_editor }, 'Abrir Google Apps Script') : null,
            ' ', h('a', { class: 'btn sec', target: '_blank', rel: 'noopener', href: 'https://dash.cloudflare.com/?to=/:account/workers/services/view/seligacontador/production/settings' }, 'Abrir variáveis do Cloudflare'),
          ])]),
        h('div', { class: 'caixa' }, [h('div', { class: 'rot' }, 'Script do Apps Script (Code.gs)'),
          h('p', { class: 'dica' }, 'Recebe imagens de tabelas e fotos de usuários e lista as imagens da pasta. Usa a pasta configurada acima. O TOKEN fica só nas propriedades do script, não neste código.'),
          (function () {
            var area = h('textarea', { rows: 12, readonly: true, class: 'codigo', placeholder: 'Clique em "Mostrar" para carregar o código.' }), m2 = h('div', { class: 'oculto' });
            var carregar = function () { return area.value ? Promise.resolve(area.value) : api('GET', 'configuracoes/script').then(function (r) { area.value = r.codigo; return r.codigo; }); };
            return h('div', {}, [area, m2, h('p', {}, [
              h('button', { class: 'btn', type: 'button', onclick: function () {
                carregar().then(copiarTexto).then(function () { aviso(m2, 'Script copiado. Cole no editor do Apps Script (Ctrl+V).', 'ok'); }).catch(function (e) { aviso(m2, e.message || 'Não foi possível copiar; selecione o texto e copie.', 'erro'); });
              } }, 'Copiar script'), ' ',
              h('button', { class: 'btn sec', type: 'button', onclick: function () { carregar().catch(function (e) { aviso(m2, e.message, 'erro'); }); } }, 'Mostrar')])]);
          })()]),
        h('div', { class: 'caixa' }, [h('div', { class: 'rot' }, 'Como conectar o Drive pelo Apps Script'),
          h('ol', {}, [
            h('li', {}, 'Clique em "Copiar script" (abaixo), abra o Apps Script (botão acima), apague o código antigo e cole este.'),
            h('li', {}, 'Em Implantar > Gerenciar implantações, edite a implantação, escolha Nova versão e implante. Assim a URL não muda.'),
            h('li', {}, 'Em Configurações do projeto > Propriedades do script, confirme que existe a propriedade TOKEN (um texto longo e secreto).'),
            h('li', {}, 'Abra as variáveis do Cloudflare (botão acima), em Variables and Secrets.'),
            h('li', {}, 'Crie ou edite o segredo GDRIVE_APPS_URL com a URL da implantação (termina em /exec).'),
            h('li', {}, 'Crie ou edite o segredo GDRIVE_APPS_TOKEN com o mesmo texto da propriedade TOKEN.'),
            h('li', {}, 'Clique em Deploy para salvar. Só uma implantação nova no Apps Script muda a URL.'),
            h('li', {}, 'Teste: abra uma matéria e clique em Listar imagens; as imagens da pasta devem aparecer.')
          ])]),
        h('div', { class: 'caixa' }, [h('div', { class: 'rot' }, 'Créditos'),
          h('p', {}, h('a', { href: '#/creditos/configuracao' }, 'Valores, perfis e metas dos créditos ›'))])
      );
    }).catch(function (e) { aviso(corpo, e.message, 'erro'); });
  }

  // ---------- configuração dos créditos (só Coordenador)
  function telaConfigCreditos() {
    var corpo = h('div');
    casca('configuracoes', 'Configuração de créditos', corpo);
    var num = function (v) { return String(v).replace('.', ','); };
    var msg = h('div', { class: 'oculto' });
    var PERF = ['Creditante', 'Líder', 'Imprensa', 'Publicações', 'Coordenador'];
    api('GET', 'configuracoes/creditos').then(function (c) {
      var vA = h('input', { type: 'text', value: num(c.autor) }), vL = h('input', { type: 'text', value: num(c.lider) });
      var mM = h('input', { type: 'text', value: num(c.meta_materias) }), mC = h('input', { type: 'text', value: num(c.meta_creditos) });
      function checks(sel) {
        return PERF.map(function (p) {
          var cx = h('input', { type: 'checkbox' }); cx.checked = sel.indexOf(p) >= 0; cx.dataset.perfil = p;
          return h('label', { class: 'chk' }, [cx, ' ' + p]);
        });
      }
      var ca = checks(c.perfis_autor), cl = checks(c.perfis_lider);
      var marcados = function (lista) { return lista.map(function (l) { return l.firstChild; }).filter(function (x) { return x.checked; }).map(function (x) { return x.dataset.perfil; }); };
      corpo.replaceChildren(
        h('p', {}, h('a', { href: '#/creditos' }, '‹ Voltar aos créditos')),
        h('div', { class: 'caixa' }, [h('div', { class: 'rot' }, 'Valor por papel (créditos por matéria publicada)'),
          h('label', {}, 'Autor da matéria'), vA,
          h('p', { class: 'dica' }, 'Líder: a pontuação é proporcional ao desempenho da equipe. Ele soma a meta de créditos (abaixo) quando o líder e os liderados têm aprovadas ou publicadas 100% das metas individuais, e pode passar disso.')]),
        h('div', { class: 'caixa' }, [h('div', { class: 'rot' }, 'Quem recebe créditos'),
          h('label', {}, 'Como autor, recebem os perfis:'), h('div', {}, ca),
          h('label', {}, 'Como aprovador, recebem os perfis:'), h('div', {}, cl)]),
        h('div', { class: 'caixa' }, [h('div', { class: 'rot' }, 'Meta por Creditante (0 = sem meta)'),
          h('label', {}, 'Matérias validadas'), mM, h('label', {}, 'Créditos'), mC]),
        msg,
        h('p', {}, h('button', { class: 'btn', onclick: function () {
          api('PUT', 'configuracoes/creditos', { autor: vA.value, lider: vL.value, meta_materias: mM.value, meta_creditos: mC.value, perfis_autor: marcados(ca), perfis_lider: marcados(cl) })
            .then(function () { aviso(msg, 'Configuração salva. Valores e perfis valem para as próximas publicações; as metas aparecem já no dashboard.', 'ok'); })
            .catch(function (e) { aviso(msg, e.message, 'erro'); });
        } }, 'Salvar configuração'))
      );
    }).catch(function (e) { aviso(corpo, e.message, 'erro'); });
  }

  // ---------- créditos
  // ---------- planilha .xlsx gerada no navegador (zip sem compressão, texto em linha); abas: [{ nome, colunas: [{ t: título, l: largura }], linhas: [[...]] }]
  function montarXlsx(abas) {
    var enc = new TextEncoder();
    var esc = function (v) { return String(v).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }).replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, ''); };
    var col = function (n) { var r = ''; n++; while (n > 0) { var m = (n - 1) % 26; r = String.fromCharCode(65 + m) + r; n = Math.floor((n - 1) / 26); } return r; };
    var celula = function (v, i, j, negrito) {
      var ref = col(j) + (i + 1), st = negrito ? ' s="1"' : '';
      if (v === null || v === undefined || v === '') return '';
      if (typeof v === 'number' && isFinite(v)) return '<c r="' + ref + '"' + st + '><v>' + v + '</v></c>';
      return '<c r="' + ref + '"' + st + ' t="inlineStr"><is><t xml:space="preserve">' + esc(v) + '</t></is></c>';
    };
    var arquivos = [];
    arquivos.push(['[Content_Types].xml', '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>' + abas.map(function (a, k) { return '<Override PartName="/xl/worksheets/sheet' + (k + 1) + '.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>'; }).join('') + '</Types>']);
    arquivos.push(['_rels/.rels', '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>']);
    arquivos.push(['xl/workbook.xml', '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets>' + abas.map(function (a, k) { return '<sheet name="' + esc(a.nome.slice(0, 31)) + '" sheetId="' + (k + 1) + '" r:id="rId' + (k + 1) + '"/>'; }).join('') + '</sheets></workbook>']);
    arquivos.push(['xl/_rels/workbook.xml.rels', '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' + abas.map(function (a, k) { return '<Relationship Id="rId' + (k + 1) + '" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet' + (k + 1) + '.xml"/>'; }).join('') + '<Relationship Id="rId' + (abas.length + 1) + '" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>']);
    arquivos.push(['xl/styles.xml', '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><fonts count="2"><font><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="11"/><name val="Calibri"/></font></fonts><fills count="2"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill></fills><borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders><cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs><cellXfs count="2"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/><xf numFmtId="0" fontId="1" fillId="0" borderId="0" xfId="0" applyFont="1"/></cellXfs><cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>']);
    abas.forEach(function (a, k) {
      var linhas = [a.colunas.map(function (c) { return c.t; })].concat(a.linhas);
      arquivos.push(['xl/worksheets/sheet' + (k + 1) + '.xml', '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetViews><sheetView workbookViewId="0"><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews><cols>' +
        a.colunas.map(function (c, j) { return '<col min="' + (j + 1) + '" max="' + (j + 1) + '" width="' + (c.l || 16) + '" customWidth="1"/>'; }).join('') + '</cols><sheetData>' +
        linhas.map(function (l, i) { return '<row r="' + (i + 1) + '">' + l.map(function (v, j) { return celula(v, i, j, i === 0); }).join('') + '</row>'; }).join('') + '</sheetData></worksheet>']);
    });
    var tabela = null;
    function crc(b) {
      if (!tabela) { tabela = []; for (var n = 0; n < 256; n++) { var c = n; for (var k = 0; k < 8; k++) c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1; tabela[n] = c >>> 0; } }
      var x = 0xFFFFFFFF; for (var i = 0; i < b.length; i++) x = tabela[(x ^ b[i]) & 0xFF] ^ (x >>> 8); return (x ^ 0xFFFFFFFF) >>> 0;
    }
    var partes = [], central = [], desloc = 0;
    var u16 = function (n) { return [n & 255, (n >>> 8) & 255]; }, u32 = function (n) { return [n & 255, (n >>> 8) & 255, (n >>> 16) & 255, (n >>> 24) & 255]; };
    arquivos.forEach(function (f) {
      var nome = enc.encode(f[0]), dados = enc.encode(f[1]), c = crc(dados);
      var cab = [].concat(u32(0x04034b50), u16(20), u16(0x0800), u16(0), u16(0), u16(0x21), u32(c), u32(dados.length), u32(dados.length), u16(nome.length), u16(0));
      partes.push(new Uint8Array(cab), nome, dados);
      central.push(new Uint8Array([].concat(u32(0x02014b50), u16(20), u16(20), u16(0x0800), u16(0), u16(0), u16(0x21), u32(c), u32(dados.length), u32(dados.length), u16(nome.length), u16(0), u16(0), u16(0), u16(0), u32(0), u32(desloc))), nome);
      desloc += cab.length + nome.length + dados.length;
    });
    var tamCentral = 0; central.forEach(function (c) { partes.push(c); tamCentral += c.length; });
    partes.push(new Uint8Array([].concat(u32(0x06054b50), u16(0), u16(0), u16(arquivos.length), u16(arquivos.length), u32(tamCentral), u32(desloc), u16(0))));
    return new Blob(partes, { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
  }

  // relatório final dos créditos: resumo por autor, matérias publicadas de cada autor, quem não publicou e totais
  function baixarRelatorioCreditos(msg) {
    aviso(msg, 'Montando o relatório…', 'ok');
    return api('GET', 'creditos/relatorio').then(function (r) {
      var perfisAut = function (x) { return x.perfis.filter(function (p) { return ['Líder', 'Creditante', 'Aluno TCC'].indexOf(p) >= 0; }).join(', '); };
      var media = function (soma, votos) { return votos ? Math.round((100 * soma) / votos) / 100 : ''; };
      var pub = r.autores.filter(function (x) { return x.publicadas > 0; }), sem = r.autores.filter(function (x) { return x.publicadas === 0 && x.ativo; });
      var metaDe = function (x) { return x.meta_materias != null ? x.meta_materias : (r.cfg.meta_materias || ''); };
      var unicas = {}; r.materias.forEach(function (m) { unicas[m.id] = 1; });
      var totalCred = r.autores.reduce(function (a, x) { return a + x.saldo; }, 0);
      var abas = [
        { nome: 'Resumo', colunas: [{ t: 'Indicador', l: 46 }, { t: 'Valor', l: 20 }], linhas: [
          ['Autores com matéria publicada', pub.length], ['Autores ativos sem matéria publicada', sem.length], ['Matérias publicadas (sem repetir)', Object.keys(unicas).length],
          ['Créditos lançados', Math.round(totalCred * 100) / 100], ['Gerado em', fmt(new Date().toISOString())]] },
        { nome: 'Por autor', colunas: [{ t: 'Autor', l: 36 }, { t: 'Perfil', l: 18 }, { t: 'Líder', l: 30 }, { t: 'Situação', l: 10 }, { t: 'Matérias publicadas', l: 12 }, { t: 'Em andamento', l: 12 }, { t: 'Meta (matérias)', l: 12 }, { t: '% da meta', l: 10 }, { t: 'Créditos', l: 10 }, { t: 'Estrelas (média)', l: 12 }, { t: 'Votos', l: 8 }],
          linhas: r.autores.map(function (x) { var mt = metaDe(x); return [x.nome, perfisAut(x), x.lider || '', x.ativo ? 'Ativo' : 'Inativo', x.publicadas, x.em_andamento, mt, mt ? Math.round(100 * x.publicadas / mt) : '', Math.round(x.saldo * 100) / 100, media(x.estrelas_soma, x.estrelas_votos), x.estrelas_votos]; }) },
        { nome: 'Matérias por autor', colunas: [{ t: 'Autor', l: 36 }, { t: 'ID', l: 6 }, { t: 'Título', l: 70 }, { t: 'Seção', l: 30 }, { t: 'Publicada em', l: 18 }, { t: 'Autoria completa', l: 50 }, { t: 'Créditos do autor', l: 12 }, { t: 'Estrelas (média)', l: 12 }, { t: 'Votos', l: 8 }],
          linhas: r.materias.map(function (m) { return [m.autor, m.id, m.titulo, m.categoria || '', fmt(m.publicada_em), m.autoria_texto || '', Math.round(m.creditos * 100) / 100, media(m.estrelas_soma, m.estrelas_votos), m.estrelas_votos]; }) },
        { nome: 'Sem publicação', colunas: [{ t: 'Autor', l: 36 }, { t: 'Perfil', l: 18 }, { t: 'Líder', l: 30 }, { t: 'Em andamento', l: 12 }, { t: 'E-mail', l: 34 }],
          linhas: sem.map(function (x) { return [x.nome, perfisAut(x), x.lider || '', x.em_andamento, x.email]; }) },
      ];
      var blob = montarXlsx(abas), a = h('a', { href: URL.createObjectURL(blob), download: 'relatorio-creditos-' + new Date().toISOString().slice(0, 10) + '.xlsx' });
      document.body.appendChild(a); a.click(); setTimeout(function () { URL.revokeObjectURL(a.href); a.remove(); }, 1000);
      aviso(msg, 'Relatório baixado: ' + pub.length + ' autor(es) com matéria publicada, ' + sem.length + ' ativo(s) sem publicação, ' + r.materias.length + ' matéria(s) detalhada(s).', 'ok');
    }).catch(function (e) { aviso(msg, e.message, 'erro'); });
  }

  function telaCreditos(uid) {
    var corpo = h('div');
    var coord = tem('Coordenador');
    var msgRel = h('div', { class: 'oculto' });
    casca('creditos', coord ? 'Créditos' : 'Meus créditos', h('div', {}, [msgRel, corpo]), coord && !uid ? h('button', { class: 'btn', type: 'button', title: 'Baixar planilha Excel com o resumo por autor, as matérias de cada autor e quem não publicou', onclick: function () { baixarRelatorioCreditos(msgRel); } }, '⬇ Baixar relatório (Excel)') : null);
    var num = function (v) { return String(v).replace('.', ','); };
    var rotuloPapel = { autor: 'Autor da matéria', lider: 'Líder (aprovação)' };
    function tabelaExtrato(ext) {
      return h('table', {}, [
        h('thead', {}, h('tr', {}, ['Data', 'Matéria', 'Papel', 'Créditos'].map(function (c) { return h('th', {}, c); }))),
        h('tbody', {}, ext.length ? ext.map(function (x) { return h('tr', {}, [h('td', {}, fmt(x.criado_em)), h('td', {}, x.noticia_titulo || '—'), h('td', {}, rotuloPapel[x.papel] || x.papel), h('td', {}, num(x.valor))]); }) : h('tr', {}, h('td', { colspan: 4 }, 'Nenhum lançamento ainda.'))),
      ]);
    }
    var cartao = function (t, v) { return h('div', { class: 'cartoes' }, h('div', { class: 'cartao' }, [h('div', { class: 't' }, t), h('div', { class: 'n' }, num(v))])); };
    function falha(e) { aviso(corpo, e.message, 'erro'); }
    if (uid) {
      api('GET', 'creditos/usuario/' + uid).then(function (d) {
        corpo.replaceChildren(h('p', {}, h('a', { href: '#/creditos' }, '‹ Voltar')), h('h2', {}, d.usuario.nome + ' · ' + d.usuario.email), cartao('Saldo de créditos', d.saldo), h('div', { class: 'caixa' }, tabelaExtrato(d.extrato)));
      }).catch(falha);
    } else if (coord) {
      var lista = h('div');
      Promise.all([api('GET', 'creditos'), api('GET', 'configuracoes/creditos')]).then(function (res) {
        var rows = res[0], cfgC = res[1];
        lista.replaceChildren(h('table', {}, [
          h('thead', {}, h('tr', {}, ['Nome', 'E-mail', 'Perfil', 'Lançamentos', 'Saldo', 'Progresso da meta', 'Estrelas dos leitores', ''].map(function (c) { return h('th', {}, c); }))),
          h('tbody', {}, rows.length ? rows.map(function (r) { return h('tr', {}, [h('td', {}, r.nome), h('td', {}, r.email), h('td', {}, r.perfis.filter(function (p) { return p === 'Líder' || p === 'Creditante'; }).join(', ')), h('td', {}, r.lancamentos), h('td', {}, num(r.saldo)), h('td', {}, celulaMeta(r, cfgC)), h('td', {}, estrelasTxt(r.estrelas_soma, r.estrelas_votos)),
            h('td', { class: 'acoes' }, h('button', { class: 'btn sec mini', onclick: function () { irPara('#/creditos/' + r.id); } }, 'Extrato'))]); }) : h('tr', {}, h('td', { colspan: 8 }, 'Nenhum Creditante ou Líder cadastrado.'))),
        ]));
      }).catch(falha);
      corpo.replaceChildren(
        h('p', {}, h('a', { href: '#/creditos/configuracao' }, 'Configurar valores, metas e perfis dos créditos ›')),
        h('div', { class: 'caixa' }, [h('div', { class: 'rot' }, 'Saldo por pessoa'), lista]));
    } else {
      api('GET', 'creditos/meu').then(function (d) {
        corpo.replaceChildren(cartao('Meu saldo de créditos', d.saldo), h('div', { class: 'caixa' }, tabelaExtrato(d.extrato)));
      }).catch(falha);
    }
  }

  function telaPagina(id) {
    var titulo = h('input', { type: 'text' });
    var publicado = h('input', { type: 'checkbox' });
    var slug = campoSlug('Atenção! Alterar o link desta página afetará o acesso pelo link antigo.');
    var editor = editorBlocos([]);
    var msg = h('div', { class: 'oculto' });
    var atual = { slug: '' };
    var holder = null;
    var jsonTx = h('textarea', { class: 'codigo', rows: 14, spellcheck: false, placeholder: '[ { "tipo": "texto", "texto": "## Título\\n\\nParágrafo" } ]' });
    var jsonMsg = h('div', { class: 'oculto' });
    function aplicarJson() {
      var v;
      try { v = JSON.parse(jsonTx.value); } catch (e) { aviso(jsonMsg, 'JSON inválido: ' + e.message, 'erro'); return; }
      if (v && !Array.isArray(v) && Array.isArray(v.blocos)) v = v.blocos;
      if (!Array.isArray(v)) { aviso(jsonMsg, 'Use uma lista de blocos: [ { "tipo": ... } ].', 'erro'); return; }
      var ok = v.filter(function (b) { return b && CRIADORES[b.tipo]; });
      editor = editorBlocos(ok); holder.replaceChildren(editor.el);
      aviso(jsonMsg, 'Aplicado: ' + ok.length + ' bloco(s)' + (ok.length < v.length ? ' (' + (v.length - ok.length) + ' ignorado(s) por tipo desconhecido)' : '') + '. Clique em Salvar para gravar.', ok.length < v.length ? 'erro' : 'ok');
    }

    function montar(p) {
      editor = editorBlocos(p.blocos || []);
      var conteudo = h('div', {}, [
        h('div', { class: 'caixa' }, [h('div', { class: 'rot' }, 'Cabeçalho'), h('label', {}, 'Título'), titulo, id ? slug.el : null,
          h('label', { class: 'interruptor' }, [h('div', {}, [h('b', {}, 'Publicada'), h('span', {}, 'A página fica acessível em /p/número')]), publicado])]),
        h('div', { class: 'caixa' }, [h('div', { class: 'rot' }, 'Conteúdo'), (holder = h('div', {}, [editor.el]))]),
        h('div', { class: 'caixa' }, [h('div', { class: 'rot' }, 'Avançado: conteúdo em JSON'),
          h('p', { class: 'aviso' }, 'Edite ou cole a lista de blocos em JSON (tipos: texto, imagem, video, documento, citacao, botao, cartoes, numeros, linha_tempo, sanfona, tabela). "Mostrar JSON" copia os blocos atuais; "Aplicar JSON" substitui o conteúdo acima. Blocos inválidos são descartados ao salvar.'),
          jsonTx, jsonMsg,
          h('div', { class: 'linha' }, [
            h('button', { class: 'btn sec', type: 'button', onclick: function () { jsonTx.value = JSON.stringify(editor.get(), null, 2); aviso(jsonMsg, 'JSON gerado a partir dos blocos atuais.', 'ok'); } }, 'Mostrar JSON'),
            h('button', { class: 'btn sec', type: 'button', onclick: aplicarJson }, 'Aplicar JSON'),
          ])]),
        msg, h('button', { class: 'btn', onclick: function () { salvar(false); } }, 'Salvar'),
      ]);
      casca('paginas', id ? 'Editar Página Dinâmica' : 'Nova Página Dinâmica', conteudo, h('div', { class: 'linha' }, [
        h('button', { class: 'btn sec', type: 'button', title: 'Gerar um prompt para criar ou padronizar esta página em uma IA, com o visual e a identidade do site', onclick: function () {
          abrirPrompt({ titulo: titulo.value, blocos: editor.get() }, { montar: montarPromptPagina, titulo: 'Prompt para a página', dica: 'O prompt descreve os blocos do site, o Markdown aceito e a identidade visual, e inclui o conteúdo atual. Escreva no fim o que você quer na página, copie e cole na IA. Cole a resposta (JSON) em "Avançado: conteúdo em JSON" e clique em Aplicar JSON.' });
        } }, 'Prompt'),
        h('button', { class: 'btn sec', onclick: function () { salvar(true); } }, 'Preview'),
        h('button', { class: 'btn', onclick: function () { salvar(false); } }, 'Salvar'),
        h('button', { class: 'btn sec', onclick: function () { irPara('#/paginas'); } }, '✕'),
      ]));
    }
    function salvar(preview) {
      var janela = preview ? window.open('', '_blank') : null;
      var corpo = { titulo: titulo.value, publicado: publicado.checked, blocos: editor.get() };
      if (id && slug.inp.value && slug.inp.value !== atual.slug) corpo.slug = slug.inp.value;
      api(id ? 'PUT' : 'POST', 'paginas' + (id ? '/' + id : ''), corpo).then(function (r) {
        if (janela) janela.location = '/admin-preview/pagina/' + r.id;
        if (!id) { irPara('#/paginas/' + r.id); return; }
        atual.slug = r.slug; slug.inp.value = r.slug; slug.inp.setAttribute('readonly', '');
        aviso(msg, 'Salvo.', 'ok');
      }).catch(function (e) { if (janela) janela.close(); aviso(msg, e.message, 'erro'); });
    }
    (id ? api('GET', 'paginas/' + id) : Promise.resolve({ blocos: [{ tipo: 'texto', texto: '' }] })).then(function (p) {
      montar(p); titulo.value = p.titulo || ''; publicado.checked = p.status === 'publicada'; atual.slug = p.slug || ''; slug.inp.value = p.slug || '';
    }).catch(function (e) { raiz.textContent = e.message; });
  }

  // campos de administração de um usuário (nome, e-mail, senha, perfis, líder, meta, bio, ativo); usado na tela do perfil (edição) e no cadastro novo
  function caixaAdminUsuario(id, u) {
    var nome = h('input', { type: 'text', value: u.nome || '' }), email = h('input', { type: 'email', value: u.email || '' }), senha = h('input', { type: 'password', autocomplete: 'new-password' });
    var ativo = h('input', { type: 'checkbox', checked: u.ativo !== false });
    var lider = h('select', {}, [h('option', { value: '' }, 'Sem líder (revisa o Coordenador)')]);
    var meta = h('input', { type: 'number', min: 0, max: 1000, step: 1, placeholder: 'Sem meta individual', value: u.meta_materias == null ? '' : u.meta_materias });
    var perfis = PERFIS.map(function (p) { return { p: p, i: h('input', { type: 'checkbox', checked: (u.perfis || []).indexOf(p) >= 0 }) }; });
    var funcao = h('input', { type: 'text', maxlength: 80, placeholder: 'Ex.: Líder 1, Assessoria Contábil', value: u.funcao || '' });
    var tema = h('input', { type: 'text', maxlength: 120, placeholder: 'Ex.: Radar da Reforma Tributária', value: u.tema || '' });
    var ordem = h('input', { type: 'number', min: 0, max: 999, step: 1, placeholder: 'Em branco: por nome', value: u.ordem_org == null ? '' : u.ordem_org });
    var msg = h('div', { class: 'oculto' });
    var bio = h('textarea', { rows: 5, maxlength: 800, placeholder: 'Minibiografia exibida na página de autor do site' }); bio.value = u.bio || '';
    api('GET', 'usuarios').then(function (todos) {
      todos.filter(function (x) { return x.ativo && (x.perfis.indexOf('Líder') >= 0 || x.perfis.indexOf('Coordenador') >= 0 || x.perfis.indexOf('Vice-coordenador') >= 0) && x.id !== id; }).forEach(function (x) { lider.appendChild(h('option', { value: x.id }, x.nome)); });
      lider.value = u.lider_id == null ? '' : String(u.lider_id);
    }).catch(function () {});
    function salvar() {
      var corpo = { nome: nome.value, email: email.value, senha: senha.value, ativo: ativo.checked, meta_materias: meta.value, lider_id: lider.value, funcao: funcao.value, tema: tema.value, ordem_org: ordem.value, perfis: perfis.filter(function (x) { return x.i.checked; }).map(function (x) { return x.p; }) };
      api(id ? 'PUT' : 'POST', 'usuarios' + (id ? '/' + id : ''), corpo)
        .then(function () { return id ? api('PUT', 'usuarios/' + id + '/bio', { bio: bio.value }) : null; })
        .then(function () { irPara('#/usuarios'); }).catch(function (e) { aviso(msg, e.message, 'erro'); });
    }
    var caixa = h('div', { class: 'caixa' }, [h('h3', {}, id ? 'Dados e acesso do usuário' : 'Novo usuário'),
      h('label', {}, 'Nome'), nome, h('label', {}, 'E-mail (usado para entrar)'), email,
      h('label', {}, id ? 'Nova senha (deixe em branco para manter)' : 'Senha (10 caracteres ou mais)'), senha,
      h('label', {}, 'Perfis'), h('div', { class: 'perfis' }, perfis.map(function (x) { return h('label', {}, [x.i, x.p]); })),
      h('p', { class: 'dica' }, 'Coordenador e Vice-coordenador: tudo, inclusive usuários e publicação · Imprensa: notícias · Publicações: páginas · Líder: escreve e aprova matérias · Creditante: escreve matérias e recebe créditos.'),
      h('label', {}, 'Líder responsável pela revisão das matérias deste usuário'), lider,
      h('label', {}, 'Função no organograma (só quem tem função aparece como caixa no organograma)'), funcao,
      h('label', {}, 'Tema da equipe ou da área'), tema,
      h('label', {}, 'Ordem entre os da mesma linha'), ordem,
      h('label', {}, 'Meta individual (matérias validadas)'), meta,
      h('p', { class: 'dica' }, 'Meta própria deste usuário. Os créditos da meta = matérias × valor do autor. Em branco, vale a meta geral das Configurações de créditos.'),
      id ? [h('label', {}, 'Minibiografia (até 800 caracteres)'), bio] : null,
      h('label', { class: 'interruptor' }, [h('div', {}, [h('b', {}, 'Ativo'), h('span', {}, 'Usuário inativo não consegue entrar')]), ativo]),
      msg,
      id ? null : h('div', { class: 'linha' }, [h('button', { class: 'btn', onclick: salvar }, 'Salvar'), h('button', { class: 'btn sec', onclick: function () { irPara('#/usuarios'); } }, 'Voltar')])]);
    if (id) caixa._salvar = salvar;
    return caixa;
  }
  function telaUsuario(id) {
    if (id) return telaPerfil(id); // edição = a mesma tela do perfil
    casca('usuarios', 'Novo Usuário', caixaAdminUsuario(null, { perfis: ['Imprensa'], ativo: true }));
  }

  // aba "Banco de dados": diagrama dos grupos de tabelas do Neon (cartões ligados por chaves e vínculos do código); clique no grupo, na tabela e no campo para ver as telas que os usam
  function telaBanco(alvo) {
    alvo.replaceChildren(h('p', { class: 'dica' }, 'Carregando a estrutura do banco…'));
    api('GET', 'banco/estrutura').then(function (r) {
      var porNome = {}; r.tabelas.forEach(function (t) { porNome[t.nome] = t; });
      var grupoDe = {}; r.grupos.forEach(function (g) { g.tabelas.forEach(function (n) { grupoDe[n] = g; }); });
      var sel = { grupo: null, tabela: null, campo: null };
      var tam = function (b) { return b >= 1048576 ? (b / 1048576).toFixed(1).replace('.', ',') + ' MB' : Math.max(1, Math.round(b / 1024)) + ' KB'; };
      var milhar = function (n) { return n == null ? '?' : String(n).replace(/\B(?=(\d{3})+(?!\d))/g, '.'); };
      var soma = function (g, f) { return g.tabelas.reduce(function (a, n) { return a + (f(porNome[n]) || 0); }, 0); };
      var tl = function (arr) { return arr && arr.length ? h('ul', { class: 'bd-telas' }, arr.map(function (t) { return h('li', {}, t); })) : h('p', { class: 'dica' }, 'Nenhuma tela encontrada na varredura.'); };
      var raizBd = h('div');
      var nota = h('p', { class: 'dica' }, 'A estrutura vem do Neon ao vivo. As telas vêm de uma varredura automática do código (consultas SQL de cada tela e do site), gerada em ' + fmt(r.gerado_em) + '; é aproximada, e campos genéricos (id, nome, status…) aparecem em todas as telas que usam a tabela.');
      var NS = 'http://www.w3.org/2000/svg';

      // ligações entre grupos: quantas chaves/vínculos unem cada par
      var pares = {};
      r.ligacoes.forEach(function (l) {
        var a = grupoDe[l.de], b = grupoDe[l.para]; if (!a || !b || a === b) return;
        var k = [a.nome, b.nome].sort().join('|'); (pares[k] = pares[k] || { a: a, b: b, n: 0, itens: [] }); pares[k].n++; pares[k].itens.push(l.de + ' → ' + l.para);
      });

      function visaoGrupos() {
        var filtro = h('input', { type: 'search', placeholder: 'Filtrar tabelas ou campos…' });
        var grade = h('div', { class: 'bd-grade' }), svg = document.createElementNS(NS, 'svg'), mapa = h('div', { class: 'bd-mapa' }, [svg, grade]);
        svg.setAttribute('class', 'bd-linhas');
        var cartoes = r.grupos.map(function (g) {
          var c = h('button', { type: 'button', class: 'bd-grupo', title: 'Abrir o grupo ' + g.nome, onclick: function () { sel.grupo = g; sel.tabela = null; sel.campo = null; desenhar(); } }, [
            h('b', {}, g.nome), h('span', {}, g.tabelas.length + (g.tabelas.length === 1 ? ' tabela · ' : ' tabelas · ') + milhar(soma(g, function (t) { return t.linhas; })) + ' linhas'),
            h('em', {}, tam(soma(g, function (t) { return t.bytes; })))]);
          c.style.borderLeftColor = g.cor; return c;
        });
        cartoes.forEach(function (c) { grade.appendChild(c); });
        function linhas() {
          svg.replaceChildren();
          var m = mapa.getBoundingClientRect(); svg.setAttribute('width', m.width); svg.setAttribute('height', m.height);
          var centro = function (g) { var b = cartoes[r.grupos.indexOf(g)].getBoundingClientRect(); return [b.left - m.left + b.width / 2, b.top - m.top + b.height / 2]; };
          Object.keys(pares).forEach(function (k) {
            var p = pares[k], x = centro(p.a), y = centro(p.b), ln = document.createElementNS(NS, 'line');
            ln.setAttribute('x1', x[0]); ln.setAttribute('y1', x[1]); ln.setAttribute('x2', y[0]); ln.setAttribute('y2', y[1]);
            ln.setAttribute('stroke-width', String(Math.min(2 + p.n * 1.5, 10))); ln.setAttribute('class', 'bd-lig');
            var tt = document.createElementNS(NS, 'title'); tt.textContent = p.a.nome + ' ↔ ' + p.b.nome + ': ' + p.itens.join('; '); ln.appendChild(tt);
            svg.appendChild(ln);
          });
        }
        function filtrar() {
          var f = filtro.value.trim().toLowerCase();
          r.grupos.forEach(function (g, i) {
            var bate = !f || g.tabelas.some(function (n) { return n.indexOf(f) >= 0 || porNome[n].colunas.some(function (c) { return c.nome.indexOf(f) >= 0; }); });
            cartoes[i].className = 'bd-grupo' + (bate ? '' : ' apagado');
          });
        }
        filtro.addEventListener('input', filtrar);
        raizBd.replaceChildren(filtro, mapa, h('p', { class: 'dica' }, 'Cada cartão é um grupo de tabelas; as linhas mostram as ligações entre grupos (mais grossa = mais ligações; passe o mouse para ver quais). Clique em um grupo para ver as tabelas, os campos e as telas que os usam.'));
        requestAnimationFrame(linhas);
        if (!window.__bdResize) { window.__bdResize = true; window.addEventListener('resize', function () { if (document.body.contains(svg)) linhas(); }); }
      }

      function visaoGrupo() {
        var g = sel.grupo;
        var lista = h('div', { class: 'bd-lista' }), detalhe = h('div', { class: 'bd-detalhe' });
        function desenharLista() {
          lista.replaceChildren.apply(lista, g.tabelas.map(function (n) {
            var t = porNome[n];
            return h('button', { type: 'button', class: 'bd-tab' + (n === sel.tabela ? ' ativa' : ''), onclick: function () { sel.tabela = n; sel.campo = null; desenharLista(); desenharDetalhe(); } },
              [h('b', {}, n), h('em', {}, t.colunas.length + ' campos · ' + milhar(t.linhas) + ' linhas · ' + tam(t.bytes) + ' · ' + t.telas.length + ' telas')]);
          }));
        }
        function desenharDetalhe() {
          var t = sel.tabela ? porNome[sel.tabela] : null;
          if (!t) { detalhe.replaceChildren(h('p', { class: 'dica' }, 'Escolha uma tabela à esquerda para ver os campos e as telas que a usam.')); return; }
          var c = sel.campo ? t.colunas.filter(function (x) { return x.nome === sel.campo; })[0] : null;
          var liga = r.ligacoes.filter(function (l) { return l.de === t.nome || l.para === t.nome; });
          detalhe.replaceChildren(
            h('h3', {}, t.nome),
            h('p', { class: 'dica' }, milhar(t.linhas) + ' linhas · ' + tam(t.bytes) + '. Clique em um campo para ver as telas que o usam.'),
            h('div', { class: 'rolagem' }, h('table', {}, [
              h('thead', {}, h('tr', {}, ['Campo', 'Tipo', 'Chave', 'Telas'].map(function (x) { return h('th', {}, x); }))),
              h('tbody', {}, t.colunas.map(function (x) {
                return h('tr', { class: 'bd-campo' + (x.nome === sel.campo ? ' ativa' : ''), onclick: function () { sel.campo = x.nome; desenharDetalhe(); } }, [
                  h('td', {}, x.nome), h('td', {}, x.tipo + (x.nulo ? '' : ' · obrigatório')),
                  h('td', {}, [x.pk ? 'PK' : '', x.fk ? ' → ' + x.fk : ''].join('') || '—'), h('td', {}, x.telas ? String(x.telas.length) : '?')]);
              }))])),
            c ? h('div', { class: 'caixa' }, [h('h4', {}, 'Telas que usam ' + t.nome + '.' + c.nome), c.telas ? tl(c.telas) : h('p', { class: 'dica' }, 'Campo novo, ainda fora do mapa. Rode scripts/gerar-mapa-dados.mjs.')]) : null,
            h('div', { class: 'caixa' }, [h('h4', {}, 'Telas que usam a tabela ' + t.nome), tl(t.telas)]),
            liga.length ? h('div', { class: 'caixa' }, [h('h4', {}, 'Ligações com outras tabelas'), h('ul', { class: 'bd-telas' }, liga.map(function (l) {
              var outra = l.de === t.nome ? l.para : l.de;
              return h('li', {}, [h('a', { href: '#', onclick: function (e) { e.preventDefault(); sel.grupo = grupoDe[outra]; sel.tabela = outra; sel.campo = null; desenhar(); } }, outra), ' (' + (grupoDe[outra] ? grupoDe[outra].nome : '') + '): ' + l.campo + (l.tipo === 'logica' ? ' — vínculo feito pelo código' : '')]);
            }))]) : null);
        }
        raizBd.replaceChildren(
          h('p', {}, h('button', { type: 'button', class: 'btn sec mini', onclick: function () { sel.grupo = null; sel.tabela = null; sel.campo = null; desenhar(); } }, '← Todos os grupos')),
          h('h3', { class: 'bd-titulo' }, [h('span', { class: 'bd-ponto' }), g.nome]),
          h('div', { class: 'bd' }, [lista, detalhe]));
        raizBd.querySelector('.bd-ponto').style.background = g.cor;
        desenharLista(); desenharDetalhe();
      }
      function desenhar() { if (sel.grupo) visaoGrupo(); else visaoGrupos(); }
      alvo.replaceChildren(nota, raizBd); desenhar();
    }).catch(function (e) { alvo.replaceChildren(h('p', { class: 'msg erro' }, e.message)); });
  }

  // ---------- organograma: árvore montada pelo líder de cada usuário (lider_id); quem tem função vira caixa, os demais aparecem na equipe do líder
  function telaOrganograma(guiaUrl) {
    var edita = tem('Coordenador'); // Líder e demais perfis liberados só enxergam: sem banco de dados, sem cadastro e sem atribuição de líder
    var corpo = h('div', {}, h('p', { class: 'dica' }, 'Carregando…'));
    var painelBanco = h('div', { class: 'oculto' }), bancoCarregado = false;
    var gOrg = h('button', { type: 'button', class: 'guia ativa' }, 'Organograma'), gBanco = h('button', { type: 'button', class: 'guia' }, 'Banco de dados');
    function mostrar(qual, empurrar) {
      if (empurrar) urlGuia(qual === 'banco' ? 'organograma/banco' : 'organograma');
      gOrg.className = 'guia' + (qual === 'org' ? ' ativa' : ''); gBanco.className = 'guia' + (qual === 'banco' ? ' ativa' : '');
      corpo.className = qual === 'org' ? '' : 'oculto'; painelBanco.className = qual === 'banco' ? '' : 'oculto';
      if (qual === 'banco' && !bancoCarregado) { bancoCarregado = true; telaBanco(painelBanco); }
    }
    gOrg.addEventListener('click', function () { mostrar('org', true); }); gBanco.addEventListener('click', function () { mostrar('banco', true); });
    casca('organograma', 'Organograma', h('div', {}, [edita ? h('div', { class: 'guias' }, [gOrg, gBanco]) : null, corpo, painelBanco].filter(Boolean)));
    if (guiaUrl === 'banco' && edita) mostrar('banco');
    var aviso0 = h('div', { class: 'oculto' });
    // define o líder de um usuário pela caixa de seleção da lista "sem líder"; grava ao clicar em Salvar
    function atribuir(y, lider, falhou) {
      api('PUT', 'usuarios/' + y.id + '/lider', { lider_id: lider.id }).then(function () {
        aviso(aviso0, y.nome + ' agora está na equipe de ' + lider.nome + ' (' + lider.funcao + '). Gravado.', 'ok');
        return carregarOrg();
      }).catch(function (er) {
        var m = /failed to fetch|networkerror|load failed/i.test(er.message || '') ? 'Não consegui falar com o servidor (conexão ou publicação em andamento). Aguarde um minuto, atualize com Ctrl+F5 e clique em Salvar de novo.' : er.message;
        aviso(aviso0, m, 'erro'); if (falhou) falhou();
      });
    }
    var podeSerLider = function (x) { return x.ativo && (x.perfis.indexOf('Líder') >= 0 || x.perfis.indexOf('Vice-coordenador') >= 0 || x.perfis.indexOf('Coordenador') >= 0); };
    function carregarOrg() { return api('GET', 'organograma').then(function (rows) {
      var porId = {}; rows.forEach(function (x) { porId[x.id] = x; });
      var no = function (x) { return !!(x && x.funcao); };
      var filhos = function (x) { return rows.filter(function (y) { return y.lider_id === x.id; }); };
      var abrir = function (x) { return edita ? function () { irPara('#/usuarios/' + x.id); } : null; };
      var qtd = function (n) { return n + (n === 1 ? ' matéria publicada' : ' matérias publicadas'); };
      function caixa(x) {
        var equipe = filhos(x).filter(function (y) { return !no(y); });
        var uniao = {}; (x.pub || []).forEach(function (i) { uniao[i] = 1; }); equipe.forEach(function (y) { (y.pub || []).forEach(function (i) { uniao[i] = 1; }); });
        var totalEquipe = Object.keys(uniao).length;
        var cxNo = h('div', { class: 'org-no' }, [
          h('button', { type: 'button', class: 'org-cx' + (x.ativo ? '' : ' inativo'), title: edita ? 'Abrir o cadastro de ' + x.nome : x.nome, onclick: abrir(x) }, [
            h('b', {}, x.funcao), x.tema ? h('i', {}, x.tema) : null, h('span', {}, x.nome),
            h('em', { class: 'qtd', title: x.andamento ? x.andamento + ' em andamento (rascunho, revisão ou aguardando publicação)' : '' }, qtd((x.pub || []).length))].filter(Boolean)),
          equipe.length ? h('div', { class: 'equipe' }, equipe.map(function (y) {
            return h('button', { type: 'button', class: 'membro' + (y.ativo ? '' : ' inativo'), title: (y.andamento ? y.andamento + ' em andamento' : ''), onclick: abrir(y) }, [h('span', {}, y.nome), h('em', { class: 'qtd' }, String((y.pub || []).length))]);
          }).concat([h('div', { class: 'total-equipe' }, 'Equipe: ' + qtd(totalEquipe))])) : null].filter(Boolean));
        return cxNo;
      }
      function arvore(lista) {
        return h('ul', {}, lista.map(function (x) {
          var f = filhos(x).filter(no);
          var li = h('li', {}, [caixa(x), f.length ? arvore(f) : null].filter(Boolean));
          return li;
        }));
      }
      var raizes = rows.filter(function (x) { return no(x) && !no(porId[x.lider_id]); });
      var soltos = rows.filter(function (x) { return !no(x) && x.ativo && !no(porId[x.lider_id]) && x.perfis.join() !== 'Professor'; });
      corpo.replaceChildren.apply(corpo, [
        aviso0,
        h('p', { class: 'dica' }, 'Total do site: ' + qtd(Object.keys(rows.reduce(function (a, r) { (r.pub || []).forEach(function (i) { a[i] = 1; }); return a; }, {})).length) + '. Uma matéria com mais de um autor conta para cada autor, mas só uma vez no total da equipe.'),
        !edita ? null : h('p', { class: 'dica' }, 'A hierarquia vem do campo "Líder" de cada usuário; a função e o tema são definidos na edição do usuário. Clique em um nome para abrir o cadastro. Na lista de quem está sem líder, escolha o líder na caixa de seleção ao lado do nome e clique em Salvar.'),
        raizes.length ? h('div', { class: 'org' }, arvore(raizes)) : h('p', { class: 'dica' }, 'Nenhum usuário tem função definida ainda. Edite um usuário e preencha "Função no organograma".'),
        edita && soltos.length ? h('div', { class: 'caixa' }, [h('h3', {}, 'Sem líder ou equipe definidos'), h('p', { class: 'dica' }, 'Clique no nome para abrir o perfil. Escolha o líder na caixa ao lado para colocar a pessoa na equipe e clique em Salvar. Número = matérias publicadas.'),
          h('div', { class: 'solta-lista' }, soltos.map(function (y) {
            var salvar = h('button', { type: 'button', class: 'btn mini', disabled: true, title: 'Gravar o líder escolhido para ' + y.nome }, 'Salvar');
            var sel = h('select', { class: 'sel-lider', title: 'Escolher o líder de ' + y.nome, onchange: function () { salvar.disabled = !sel.value; } }, [h('option', { value: '' }, 'Escolher líder…')].concat(rows.filter(podeSerLider).filter(function (l) { return l.id !== y.id; }).map(function (l) {
              return h('option', { value: l.id }, (l.funcao ? l.funcao + ' — ' : '') + l.nome);
            })));
            salvar.addEventListener('click', function () {
              var l = porId[parseInt(sel.value, 10)]; if (!l) return;
              salvar.disabled = true; salvar.textContent = 'Salvando…';
              atribuir(y, l, function () { salvar.textContent = 'Salvar'; salvar.disabled = !sel.value; });
            });
            return h('div', { class: 'solta-linha' }, [
              h('button', { type: 'button', class: 'membro', title: y.andamento ? y.andamento + ' em andamento' : '', onclick: abrir(y) }, [h('span', {}, y.nome), h('em', { class: 'qtd' }, String((y.pub || []).length))]), sel, salvar]);
          }))]) : null].filter(Boolean));
    }).catch(function (e) { corpo.replaceChildren(h('p', { class: 'msg erro' }, e.message)); }); }
    carregarOrg();
  }

  // ---------- roteamento
  var filtroInicial = null; // etapa a mostrar ao abrir Notícias (vem de atalhos como "Aguardando minha revisão")
  function rotear() {
    if (!eu) return;
    iniciarNotificacoes();
    var r = location.hash.replace(/^#\/?/, '').split('/');
    var id = r[1] && /^\d+$/.test(r[1]) ? parseInt(r[1], 10) : null;
    var novo = r[1] === 'novo';
    if (r[0] === 'perfil') return telaPerfil();
    if (soCandidato()) { location.hash = '#/perfil'; return; }
    if (r[0] === 'noticias' && (area('noticias') || area('escrever') || area('revisao'))) {
      if (novo || id) return telaNoticia(id);
      var etapaIni = filtroInicial; filtroInicial = null;
      var coordN = tem('Coordenador'), podePub = function (x) { return x.status === 'enviada' || x.status === 'aprovada'; };
      return telaLista({ rota: 'noticias', api: 'noticias', filtroInicial: etapaIni ? { chave: 'etapa:' + etapaIni, fn: function (x) { return x.status === etapaIni; } } : null,
        lote: coordN ? { api: 'noticias/publicar-lote', pode: podePub } : null,
        rotaLinha: function (x) { return podeRevisar(x) ? { rota: 'revisao', rotulo: 'Revisar' } : null; }, camposBusca: function (x) { return [x.titulo, x.categoria, x.autoria_texto, typeof x.criado_por === 'string' ? x.criado_por : ''].join(' '); }, placeholderBusca: 'Pesquisar por nome do autor, título ou seção', titulo: 'Notícias', colunas: [
        { rotulo: 'ID', f: function (x) { return x.id; } }, { rotulo: 'Publicada em', f: function (x) { return fmt(x.publicada_em); }, ord: function (x) { return x.publicada_em || ''; } },
        { rotulo: 'Título', f: tituloLinha }, { rotulo: 'Situação', f: function (x) { return SIT[x.status] || x.status; } },
        { rotulo: 'Seção', f: function (x) { return x.categoria || '—'; } },
        { rotulo: 'Estrelas dos leitores', f: function (x) { return estrelasTxt(x.estrelas_soma, x.votos); }, ord: function (x) { return x.votos ? x.media : ''; } },
        { rotulo: 'Autor', f: function (x) { return x.autoria_texto || x.criado_por || '—'; } }],
        extras: function (x, recarregar, msg) {
          if (coordN && podePub(x)) return h('button', { class: 'btn mini', title: 'Publicar esta matéria agora', onclick: function () {
            if (!confirm('Publicar "' + x.titulo + '" agora?')) return;
            api('POST', 'noticias/' + x.id + '/publicar', {}).then(recarregar).catch(function (e) { aviso(msg, e.message, 'erro'); });
          } }, 'Publicar');
          if (!area('noticias') || x.status !== 'rascunho') return null;
          return h('button', { class: 'btn sec mini', title: 'Mandar esta matéria para a revisão de um líder', onclick: function () {
            api('POST', 'noticias/' + x.id + '/enviar', {}).then(recarregar).catch(function (e) { aviso(msg, e.message, 'erro'); });
          } }, 'Enviar p/ revisão');
        },
        seletor: { todos: 'Todas as seções', valores: function (rows) { var v = {}; rows.forEach(function (x) { v[x.categoria || 'Sem seção'] = 1; }); return Object.keys(v).sort(function (a, b) { return a.localeCompare(b, 'pt-BR'); }); }, de: function (x) { return x.categoria || 'Sem seção'; } },
        cartoes: function (rows, aplicar, ativo) { return fluxoEtapas(rows, aplicar, ativo); } });
    }
    if (r[0] === 'revisao' && area('revisao')) {
      if (id) return telaNoticia(id, 'revisao');
      filtroInicial = 'enviada'; location.hash = '#/noticias'; return;
    }
    if (r[0] === 'xp') return irPara('#/');
    if (r[0] === 'xp' || (r[0] === 'creditos' && !tem('Coordenador'))) { location.hash = '#/perfil'; return; }
    if (soAluno() && !tem('Coordenador') && r[0] !== 'tcc' && r[0] !== 'perfil') { location.hash = '#/tcc'; return; }
    if (r[0] === 'tcc' && podeTcc()) return telaTcc();
    if (r[0] === 'organograma' && area('organograma')) return telaOrganograma(r[1]);
    if (r[0] === 'acessos' && tem('Coordenador')) return telaConfiguracoes('acessos');
    if (r[0] === 'evoluir' && tem('Coordenador')) return telaConfiguracoes('evoluir');
    if (r[0] === 'configuracoes' && tem('Coordenador')) return telaConfiguracoes();
    if (r[0] === 'creditos' && r[1] === 'configuracao' && tem('Coordenador')) return telaConfigCreditos();
    if (r[0] === 'creditos' && (autorRole() || tem('Coordenador'))) return telaCreditos(id);
    if (r[0] === 'paginas' && area('paginas')) {
      if (novo || id) return telaPagina(id);
      return telaLista({ rota: 'paginas', api: 'paginas', titulo: 'Páginas Dinâmicas', colunas: [
        { rotulo: 'ID', f: function (x) { return x.id; } }, { rotulo: 'Atualizada em', f: function (x) { return fmt(x.atualizado_em); } },
        { rotulo: 'Título', f: tituloLinha }, { rotulo: 'Endereço', f: function (x) { return '/p/' + x.id; } }] });
    }
    if (r[0] === 'usuarios' && tem('Coordenador')) {
      if (novo || id) return telaUsuario(id);
      return telaLista({ rota: 'usuarios', api: 'usuarios', titulo: 'Usuários', colunas: [
        { rotulo: 'ID', f: function (x) { return x.id; } }, { rotulo: 'Nome', ord: function (x) { return x.nome; }, f: function (x) {
          return h('span', { class: 'nome-ic' }, [
            h('span', { class: 'ic' + (x.tem_foto ? '' : ' off'), title: x.tem_foto ? 'Tem foto gravada' : 'Sem foto' }, x.tem_foto ? '👤' : ''),
            h('span', { class: 'ic' + (x.tem_bio ? '' : ' off'), title: x.tem_bio ? 'Tem biografia gravada' : 'Sem biografia' }, x.tem_bio ? '📄' : ''),
            x.nome + (x.ativo ? '' : ' (inativo)')]);
        } },
        { rotulo: 'Líder (revisor)', f: function (x) { return x.lider_nome || '—'; } },
        { rotulo: 'CRA', f: function (x) { return x.cra == null ? '—' : String(x.cra).replace('.', ','); }, ord: function (x) { return x.cra == null ? '' : x.cra; } },
        { rotulo: 'Extensão pendente', f: function (x) { return x.extensao_pendente == null ? '—' : x.extensao_pendente + ' h'; }, ord: function (x) { return x.extensao_pendente == null ? '' : x.extensao_pendente; } },
        { rotulo: 'WhatsApp', f: function (x) { return x.celular || '—'; } },
        { rotulo: 'Áreas em ordem de preferência', f: function (x) { return x.areas_ordem && x.areas_ordem.length ? x.areas_ordem.map(function (n, k) { return (k + 1) + 'º ' + n; }).join(' › ') : '—'; } },
        { rotulo: 'Meta (matérias)', f: function (x) { return x.meta_materias == null ? '—' : String(x.meta_materias); }, ord: function (x) { return x.meta_materias == null ? '' : x.meta_materias; } },
        { rotulo: 'E-mail', f: function (x) { return x.email; } }, { rotulo: 'Perfil', f: function (x) { return x.perfis.join(', '); } },
        { rotulo: 'Acessos', f: function (x) { return String(x.acessos || 0); }, ord: function (x) { return x.acessos || 0; } },
        { rotulo: 'Tempo de uso', f: function (x) { return duracao(x.segundos); }, ord: function (x) { return x.segundos || 0; } },
        { rotulo: 'Última atividade', f: function (x) { return fmt(x.ultima_atividade || x.ultimo_acesso); }, ord: function (x) { return x.ultima_atividade || x.ultimo_acesso || ''; } }],
        topo: function (rows) {
          var m3 = h('div', { class: 'oculto' });
          return h('div', {}, [painelConferencia(rows), h('p', {}, [h('button', { class: 'btn sec', type: 'button', title: 'Liga a cada usuário a foto da pasta do Drive que tem o nome completo dele', onclick: function () {
            aviso(m3, 'Lendo a pasta do Drive…', 'ok');
            api('POST', 'usuarios/sincronizar-fotos', {}).then(function (r) { aviso(m3, r.atualizadas + ' foto(s) ligada(s) a usuários. ' + (r.sem_foto.length ? 'Sem foto: ' + r.sem_foto.length + ' usuário(s).' : 'Todos os usuários têm foto.'), 'ok'); })
              .catch(function (e) { aviso(m3, e.message, 'erro'); });
          } }, 'Sincronizar fotos do Drive')]), m3]);
        },
        cartoes: function (rows, aplicar, ativo) {
          var n = function (f) { return String(rows.filter(f).length); };
          var tem = function (p) { return function (x) { return x.perfis.indexOf(p) >= 0; }; };
          var c = function (chave, t, v, sub, fn) { return h('button', { type: 'button', class: 'cartao clic' + (ativo === chave ? ' ativo' : ''), title: 'Clique para filtrar a lista', onclick: function () { aplicar(chave, fn); } }, [h('div', { class: 't' }, t), h('div', { class: 'n' }, v), h('div', { class: 't' }, sub || '')]); };
          var at = function (p) { return function (x) { return x.ativo && tem(p)(x); }; };
          return h('div', { class: 'cartoes' }, [
            c('todos', 'Usuários', String(rows.length), 'cadastrados', function () { return true; }),
            c('ativos', 'Ativos', n(function (x) { return x.ativo; }), 'com acesso liberado', function (x) { return x.ativo; }),
            c('inativos', 'Inativos', n(function (x) { return !x.ativo; }), 'sem acesso', function (x) { return !x.ativo; }),
            c('candidatos', 'Candidatos', n(tem('Candidato')), 'pré-inscritos (ordene por CRA)', tem('Candidato')),
            c('creditantes', 'Creditantes', n(tem('Creditante')), n(at('Creditante')) + ' ativos', tem('Creditante')),
            c('professores', 'Professores', n(tem('Professor')), n(at('Professor')) + ' ativos', tem('Professor')),
            c('lideres', 'Líderes', n(tem('Líder')), n(at('Líder')) + ' ativos', tem('Líder')),
            c('coord', 'Coordenadores', n(tem('Coordenador')), n(at('Coordenador')) + ' ativos', tem('Coordenador')),
          ]);
        },
        extras: function (x, recarregar, msg) {
          return h('span', {}, [x.ativo && x.id !== eu.id ? h('button', { class: 'btn sec mini', title: 'Ver o painel como este usuário vê (somente leitura)', onclick: function () {
            api('POST', 'usuarios/' + x.id + '/entrar-como', {}).then(function () { location.hash = '#/perfil'; boot(); }).catch(function (e) { aviso(msg, e.message, 'erro'); });
          } }, 'Entrar como') : null, ' ', h('button', { class: 'btn sec mini', title: x.ativo ? 'Impedir o acesso deste usuário' : 'Liberar o acesso deste usuário', onclick: function () {
            api('POST', 'usuarios/' + x.id + '/ativo', { ativo: !x.ativo }).then(recarregar).catch(function (e) { aviso(msg, e.message, 'erro'); });
          } }, x.ativo ? 'Inativar' : 'Ativar')]);
        } });
    }
    telaDashboard(r[0] === 'dashboard' ? r[1] : null);
  }

  function boot() {
    var mr = location.hash.match(/^#\/redefinir\/([0-9a-f]{64})$/);
    if (mr) { telaRedefinir(mr[1]); return; }
    api('GET', 'eu').then(function (u) { eu = u; if (u.trocar_senha && !u.visao_de) telaTrocaObrigatoria(); else rotear(); }).catch(function () {
      eu = null;
      api('GET', 'setup').then(function (s) { telaLogin(!!s.precisaSetup); }).catch(function () { telaLogin(false); });
    });
  }
  window.addEventListener('hashchange', rotear);
  boot();
})();
