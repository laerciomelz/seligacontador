/**
 * EXTRATOR DO GOOGLE SITES (publicado) -> GOOGLE DOCS
 *
 * O Google Sites novo não tem API. Este script lê o site pelo endereço PUBLICADO,
 * segue os links do menu, e grava cada página como um Google Doc numa pasta do Drive,
 * mais um documento "00 - Índice das páginas".
 *
 * COMO USAR
 * 1. Em script.google.com, crie um projeto, cole este arquivo em Code.gs e salve.
 * 2. Confira a CONFIG abaixo.
 * 3. Execute a função iniciarExtracao e autorize (Drive, Documentos, serviços externos, gatilhos).
 * 4. Se passar de ~4,5 min, o script agenda sozinho a continuação (gatilho de 1 min) e se encerra ao terminar.
 *    Acompanhe em Execuções ou rode statusExtracao.
 *
 * LIMITES: só pega o que está PUBLICADO (se você editou depois, clique em Publicar antes) e páginas
 * alcançáveis por links; páginas ocultas do menu entram em URLS_EXTRAS.
 */

const CONFIG = {
  SITE_BASE: 'https://sites.google.com/view/cicnvm',            // só segue links que comecem assim
  URLS_INICIAIS: ['https://sites.google.com/view/cicnvm/'],
  URLS_EXTRAS: [],                                              // páginas fora do menu, se houver
  PASTA_DESTINO_ID: '',                                         // vazio = cria a pasta abaixo no Meu Drive
  NOME_PASTA: 'Site cicnvm - páginas extraídas',
  INCLUIR_IMAGENS: true,
  LARGURA_MAX_IMG: 450,                                         // pontos (página A4 útil ~ 450)
  LIMITE_MS: 270000,                                            // 4,5 min por execução
  PAUSA_MS: 400,
};

const ESTADO_ARQ = '_estado_extracao.json';

// ============ PONTOS DE ENTRADA ============

function iniciarExtracao() {
  const pasta = CONFIG.PASTA_DESTINO_ID ? DriveApp.getFolderById(CONFIG.PASTA_DESTINO_ID) : DriveApp.createFolder(CONFIG.NOME_PASTA);
  PropertiesService.getScriptProperties().setProperty('PASTA_ID', pasta.getId());
  const fila = CONFIG.URLS_INICIAIS.concat(CONFIG.URLS_EXTRAS).map(normalizarUrl_).filter(Boolean);
  gravarEstado_(pasta, { fila: fila, vistos: {}, hashes: {}, indice: [], erros: [], seq: 0 });
  Logger.log('Pasta: ' + pasta.getUrl());
  continuarExtracao();
}

function continuarExtracao() {
  const lock = LockService.getScriptLock();
  if (!lock.tryLock(5000)) return;
  try {
    apagarGatilhos_();
    const pastaId = PropertiesService.getScriptProperties().getProperty('PASTA_ID');
    if (!pastaId) throw new Error('Rode iniciarExtracao primeiro.');
    const pasta = DriveApp.getFolderById(pastaId);
    const est = lerEstado_(pasta);
    if (!est) throw new Error('Estado não encontrado na pasta (já finalizado?). Rode iniciarExtracao para recomeçar.');

    const t0 = Date.now();
    while (est.fila.length && Date.now() - t0 < CONFIG.LIMITE_MS) {
      const url = est.fila.shift();
      const k = chave_(url);
      if (est.vistos[k]) continue;
      est.vistos[k] = true;
      try {
        processarPagina_(url, pasta, est);
      } catch (e) {
        est.erros.push({ url: url, erro: String(e && e.message || e) });
        Logger.log('ERRO em ' + url + ': ' + e);
      }
      gravarEstado_(pasta, est);
      Utilities.sleep(CONFIG.PAUSA_MS);
    }

    if (est.fila.length) {
      ScriptApp.newTrigger('continuarExtracao').timeBased().after(60 * 1000).create();
      Logger.log('Continua em 1 min. Páginas feitas: ' + est.indice.length + ' | na fila: ' + est.fila.length);
    } else {
      finalizar_(pasta, est);
    }
  } finally {
    lock.releaseLock();
  }
}

function statusExtracao() {
  const pastaId = PropertiesService.getScriptProperties().getProperty('PASTA_ID');
  if (!pastaId) { Logger.log('Nada iniciado.'); return; }
  const est = lerEstado_(DriveApp.getFolderById(pastaId));
  if (!est) { Logger.log('Finalizado (sem estado pendente). Pasta: ' + DriveApp.getFolderById(pastaId).getUrl()); return; }
  Logger.log('Feitas: ' + est.indice.length + ' | na fila: ' + est.fila.length + ' | erros: ' + est.erros.length);
}

// ============ PROCESSAMENTO ============

function processarPagina_(url, pasta, est) {
  const resp = UrlFetchApp.fetch(codificarUrl_(url), {
    muteHttpExceptions: true, followRedirects: true,
    headers: { 'Accept-Language': 'pt-BR,pt;q=0.9' },
  });
  const cod = resp.getResponseCode();
  if (cod !== 200) throw new Error('HTTP ' + cod);
  const html = resp.getContentText('UTF-8');

  descobrirLinks_(html).forEach(function (u) {
    if (!est.vistos[chave_(u)] && est.fila.indexOf(u) < 0) est.fila.push(u);
  });

  const titulo = tituloDe_(html, url);
  const itens = htmlParaItens_(extrairCorpo_(html), url);
  const assinatura = Utilities.base64Encode(Utilities.computeDigest(Utilities.DigestAlgorithm.MD5,
    itens.map(function (i) { return i.texto || i.src || i.url || ''; }).join('|')));

  const caminho = url.replace(CONFIG.SITE_BASE, '').replace(/^\/+|\/+$/g, '') || '(raiz)';
  if (est.hashes[assinatura]) {
    est.indice.push({ titulo: titulo, url: url, doc: '', obs: 'mesmo conteúdo de ' + est.hashes[assinatura] });
    return;
  }
  est.hashes[assinatura] = caminho;

  est.seq += 1;
  const nome = ('0' + est.seq).slice(-2) + ' - ' + caminho.replace(/\//g, '-') + ' - ' + titulo;
  const docUrl = criarDoc_(nome.slice(0, 120), titulo, itens, url, pasta);
  est.indice.push({ titulo: titulo, url: url, doc: docUrl, obs: '' });
}

function criarDoc_(nome, titulo, itens, url, pasta) {
  const doc = DocumentApp.create(nome);
  const body = doc.getBody();

  const ori = body.appendParagraph('Origem: ' + url);
  ori.editAsText().setItalic(true).setLinkUrl(8, ori.getText().length - 1, url);
  body.appendParagraph(titulo).setHeading(DocumentApp.ParagraphHeading.TITLE);

  itens.forEach(function (it) {
    try {
      if (it.tipo === 'img') {
        if (CONFIG.INCLUIR_IMAGENS) anexarImagem_(body, it);
        return;
      }
      if (it.tipo === 'embed') {
        const pe = body.appendParagraph('Conteúdo incorporado: ' + it.url);
        pe.editAsText().setLinkUrl(22, pe.getText().length - 1, it.url);
        return;
      }
      let p;
      if (it.tipo === 'li') {
        p = body.appendListItem(it.texto);
        p.setGlyphType(DocumentApp.GlyphType.BULLET);
      } else {
        p = body.appendParagraph(it.texto);
        const h = /^h([1-6])$/.exec(it.tipo);
        if (h) p.setHeading([null, DocumentApp.ParagraphHeading.HEADING1, DocumentApp.ParagraphHeading.HEADING2, DocumentApp.ParagraphHeading.HEADING3,
          DocumentApp.ParagraphHeading.HEADING4, DocumentApp.ParagraphHeading.HEADING5, DocumentApp.ParagraphHeading.HEADING6][+h[1]]);
        else p.setHeading(DocumentApp.ParagraphHeading.NORMAL);
      }
      const t = p.editAsText();
      (it.neg || []).forEach(function (r) { t.setBold(r.ini, r.fim - 1, true); });
      (it.ita || []).forEach(function (r) { t.setItalic(r.ini, r.fim - 1, true); });
      (it.links || []).forEach(function (r) { t.setLinkUrl(r.ini, r.fim - 1, r.url); });
    } catch (e) {
      Logger.log('Item ignorado em "' + nome + '": ' + e);
    }
  });

  try {
    if (body.getNumChildren() > 1) {
      const c0 = body.getChild(0);
      if (c0.getType() === DocumentApp.ElementType.PARAGRAPH && c0.asParagraph().getText() === '') body.removeChild(c0);
    }
  } catch (e) { /* mantém o parágrafo vazio */ }

  doc.saveAndClose();
  const arq = DriveApp.getFileById(doc.getId());
  arq.moveTo(pasta);
  return arq.getUrl();
}

function anexarImagem_(body, it) {
  let src = it.src;
  if (src.indexOf('//') === 0) src = 'https:' + src;
  else if (src.charAt(0) === '/') src = 'https://sites.google.com' + src;
  if (!/^https?:/i.test(src)) return;
  // imagens do Google: pede JPEG redimensionado (o Docs não aceita WebP)
  if (/googleusercontent\.com/.test(src)) src = src.replace(/=[^=\/]*$/, '') + '=w1000-rj';
  try {
    const r = UrlFetchApp.fetch(src, { muteHttpExceptions: true });
    const blob = r.getBlob();
    if (r.getResponseCode() !== 200 || !/^image\/(png|jpe?g|gif)/i.test(blob.getContentType() || '')) throw new Error('tipo/estado ' + r.getResponseCode());
    const img = body.appendImage(blob);
    const w = img.getWidth();
    if (w > CONFIG.LARGURA_MAX_IMG) {
      const h = img.getHeight();
      img.setWidth(CONFIG.LARGURA_MAX_IMG).setHeight(Math.round(h * CONFIG.LARGURA_MAX_IMG / w));
    }
  } catch (e) {
    const p = body.appendParagraph('[imagem não copiada: ' + it.src + ']');
    p.editAsText().setItalic(true);
  }
}

function finalizar_(pasta, est) {
  const doc = DocumentApp.create('00 - Índice das páginas');
  const body = doc.getBody();
  body.appendParagraph('Índice das páginas extraídas de ' + CONFIG.SITE_BASE).setHeading(DocumentApp.ParagraphHeading.HEADING1);
  body.appendParagraph('Extração em ' + Utilities.formatDate(new Date(), 'America/Cuiaba', 'dd/MM/yyyy HH:mm') + ' | páginas: ' + est.indice.length + ' | erros: ' + est.erros.length);
  const linhas = [['Título', 'Endereço no site', 'Documento']].concat(est.indice.map(function (i) {
    return [i.titulo, i.url, i.doc || i.obs];
  }));
  const tab = body.appendTable(linhas);
  tab.getRow(0).editAsText().setBold(true);
  if (est.erros.length) {
    body.appendParagraph('Páginas com erro').setHeading(DocumentApp.ParagraphHeading.HEADING2);
    est.erros.forEach(function (e) { body.appendListItem(e.url + ' — ' + e.erro); });
  }
  try { if (body.getChild(0).asParagraph().getText() === '' && body.getNumChildren() > 1) body.removeChild(body.getChild(0)); } catch (e) {}
  doc.saveAndClose();
  DriveApp.getFileById(doc.getId()).moveTo(pasta);

  const ef = pasta.getFilesByName(ESTADO_ARQ);
  while (ef.hasNext()) ef.next().setTrashed(true);
  apagarGatilhos_();
  Logger.log('CONCLUÍDO. Páginas: ' + est.indice.length + ' | erros: ' + est.erros.length + ' | Pasta: ' + pasta.getUrl());
}

// ============ ESTADO E GATILHOS ============

function lerEstado_(pasta) {
  const it = pasta.getFilesByName(ESTADO_ARQ);
  return it.hasNext() ? JSON.parse(it.next().getBlob().getDataAsString()) : null;
}
function gravarEstado_(pasta, est) {
  const txt = JSON.stringify(est);
  const it = pasta.getFilesByName(ESTADO_ARQ);
  if (it.hasNext()) it.next().setContent(txt); else pasta.createFile(ESTADO_ARQ, txt, MimeType.PLAIN_TEXT);
}
function apagarGatilhos_() {
  ScriptApp.getProjectTriggers().forEach(function (t) {
    if (t.getHandlerFunction() === 'continuarExtracao') ScriptApp.deleteTrigger(t);
  });
}

// ============ URLs ============

function normalizarUrl_(u) {
  if (!u) return '';
  u = String(u).replace(/&amp;/g, '&').split('#')[0].split('?')[0].trim();
  if (u.charAt(0) === '/') u = 'https://sites.google.com' + u;
  if (u.indexOf(CONFIG.SITE_BASE) !== 0) return '';
  try { u = decodeURI(u); } catch (e) {}
  return u.replace(/\/+$/, '') || CONFIG.SITE_BASE;
}
function chave_(u) { return normalizarUrl_(u).toLowerCase(); }
function codificarUrl_(u) { try { return encodeURI(decodeURI(u)); } catch (e) { return u; } }

function descobrirLinks_(html) {
  const achados = {}, re = /href\s*=\s*["']([^"']+)["']/gi;
  let m;
  while ((m = re.exec(html))) {
    const u = normalizarUrl_(m[1]);
    if (u && !/\.(pdf|png|jpe?g|gif|zip|docx?|xlsx?|pptx?)$/i.test(u)) achados[u] = true;
  }
  return Object.keys(achados);
}

// ============ HTML -> itens ============

function tituloDe_(html, url) {
  let m = html.match(/<meta[^>]+property=["']og:title["'][^>]+content=["']([^"']+)["']/i)
    || html.match(/<meta[^>]+content=["']([^"']+)["'][^>]+property=["']og:title["']/i)
    || html.match(/<title[^>]*>([^<]+)<\/title>/i);
  let t = m ? decodificar_(m[1]).replace(/\s+/g, ' ').trim() : '';
  if (!t) t = decodeURIComponent(url.split('/').filter(String).pop() || 'Página');
  return t.replace(/[\\\/:*?"<>|]/g, '-').slice(0, 90);
}

function extrairCorpo_(html) {
  let h = html.replace(/<!--[\s\S]*?-->/g, '');
  const mm = h.match(/<main[\s\S]*?<\/main>/i);
  h = mm ? mm[0] : ((h.match(/<body[\s\S]*<\/body>/i) || [h])[0]);
  return h.replace(/<(header|nav|footer)\b[\s\S]*?<\/\1>/gi, '');
}

function decodificar_(s) {
  return String(s)
    .replace(/&nbsp;/g, ' ').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;|&apos;/g, "'")
    .replace(/&#x([0-9a-f]+);/gi, function (_, h) { return String.fromCodePoint(parseInt(h, 16)); })
    .replace(/&#(\d+);/g, function (_, d) { return String.fromCodePoint(parseInt(d, 10)); })
    .replace(/&amp;/g, '&');
}

function atributo_(attrs, nome) {
  const m = new RegExp('\\b' + nome + '\\s*=\\s*(?:"([^"]*)"|\'([^\']*)\')', 'i').exec(attrs);
  return m ? decodificar_(m[1] !== undefined ? m[1] : m[2]) : '';
}

function htmlParaItens_(html, baseUrl) {
  const itens = [];
  const BLOCOS = /^(p|div|section|article|ul|ol|table|tr|td|th|thead|tbody|blockquote|figure|figcaption|main|aside|pre|hr|dl|dt|dd|form|br)$/;
  const IGNORAR = { script: 1, style: 1, svg: 1, noscript: 1, template: 1, button: 1, select: 1 };
  let buf = '', links = [], neg = [], ita = [];
  let tipo = 'p', emLi = false;
  let linkIni = -1, linkUrl = '', negIni = -1, negN = 0, itaIni = -1, itaN = 0, ignorando = 0, pularTexto = false;

  function flush() {
    if (linkIni >= 0 && linkUrl) links.push({ ini: linkIni, fim: buf.length, url: linkUrl });
    if (negIni >= 0) neg.push({ ini: negIni, fim: buf.length });
    if (itaIni >= 0) ita.push({ ini: itaIni, fim: buf.length });
    const esq = buf.length - buf.replace(/^\s+/, '').length;
    const txt = buf.trim();
    if (txt) {
      const aj = function (r) { return { ini: Math.max(0, r.ini - esq), fim: Math.min(txt.length, r.fim - esq), url: r.url }; };
      const ok = function (r) { return r.fim > r.ini; };
      itens.push({ tipo: emLi ? 'li' : tipo, texto: txt, links: links.map(aj).filter(ok), neg: neg.map(aj).filter(ok), ita: ita.map(aj).filter(ok) });
    }
    buf = ''; links = []; neg = []; ita = [];
    if (linkIni >= 0) linkIni = 0;
    if (negIni >= 0) negIni = 0;
    if (itaIni >= 0) itaIni = 0;
  }

  const re = /<(\/?)([a-zA-Z][a-zA-Z0-9]*)([^>]*)>|([^<]+)/g;
  let m;
  while ((m = re.exec(html))) {
    if (m[4] !== undefined) {
      if (ignorando) continue;
      if (pularTexto) { pularTexto = false; continue; }
      let t = decodificar_(m[4]).replace(/\s+/g, ' ');
      if (!buf || /\s$/.test(buf)) t = t.replace(/^\s+/, '');
      buf += t;
      continue;
    }
    const fecha = m[1] === '/', tag = m[2].toLowerCase(), attrs = m[3] || '';
    if (IGNORAR[tag]) {
      if (fecha) ignorando = Math.max(0, ignorando - 1);
      else if (!/\/\s*$/.test(attrs)) ignorando++;
      continue;
    }
    if (ignorando) continue;
    if (!fecha && /material-icons|google-symbols|google-material-icons/.test(attrs)) { pularTexto = true; continue; }

    if (/^h[1-6]$/.test(tag)) { flush(); tipo = fecha ? 'p' : tag; continue; }
    if (tag === 'li') { flush(); emLi = !fecha; continue; }
    if (tag === 'a') {
      if (!fecha) { const h = atributo_(attrs, 'href'); linkUrl = h ? resolverUrl_(h, baseUrl) : ''; linkIni = linkUrl ? buf.length : -1; }
      else { if (linkIni >= 0 && linkUrl) links.push({ ini: linkIni, fim: buf.length, url: linkUrl }); linkIni = -1; linkUrl = ''; }
      continue;
    }
    if (tag === 'strong' || tag === 'b') {
      if (!fecha) { if (negN++ === 0) negIni = buf.length; } else if (negN > 0 && --negN === 0) { if (negIni >= 0) neg.push({ ini: negIni, fim: buf.length }); negIni = -1; }
      continue;
    }
    if (tag === 'em' || tag === 'i') {
      if (!fecha) { if (itaN++ === 0) itaIni = buf.length; } else if (itaN > 0 && --itaN === 0) { if (itaIni >= 0) ita.push({ ini: itaIni, fim: buf.length }); itaIni = -1; }
      continue;
    }
    if (tag === 'img' && !fecha) {
      flush();
      const src = atributo_(attrs, 'src') || atributo_(attrs, 'data-src');
      if (src && !/^data:/i.test(src)) itens.push({ tipo: 'img', src: src, alt: atributo_(attrs, 'alt') });
      continue;
    }
    if (tag === 'iframe' && !fecha) {
      flush();
      const src = atributo_(attrs, 'src') || atributo_(attrs, 'data-src');
      if (src) itens.push({ tipo: 'embed', url: resolverUrl_(src, baseUrl) });
      continue;
    }
    if (BLOCOS.test(tag)) flush();
  }
  flush();
  return itens;
}

function resolverUrl_(h, base) {
  h = h.trim();
  if (/^(javascript:|#)/i.test(h)) return '';
  if (/^https?:\/\//i.test(h)) return h;
  if (h.indexOf('//') === 0) return 'https:' + h;
  if (h.charAt(0) === '/') return 'https://sites.google.com' + h;
  if (/^mailto:/i.test(h)) return h;
  return '';
}
