// Leitor de arquivos para o editor de notícias: DOCX, TXT/MD e PDF viram blocos (texto em Markdown e tabelas).
// Tudo roda no navegador do autor; o arquivo não é enviado a nenhum servidor.
(function () {
  'use strict';
  var LIMITE = 15 * 1024 * 1024;

  // ---------- utilidades
  function limpa(t) { return String(t || '').replace(/ /g, ' ').replace(/[ \t]+/g, ' ').trim(); }
  function celula(t) { return limpa(t).replace(/\|/g, '/').replace(/\s*\n\s*/g, ' '); }
  function novoTexto(partes) { var t = partes.join('\n\n').trim(); return t ? { tipo: 'texto', texto: t } : null; }
  function montarTabela(linhas) {
    var n = Math.min(12, Math.max.apply(null, linhas.map(function (l) { return l.length; })));
    var norm = linhas.map(function (l) { var r = l.slice(0, n).map(celula); while (r.length < n) r.push(''); return r; });
    var cab = norm[0];
    cab = cab.map(function (c, i) { return c || 'Coluna ' + (i + 1); });
    return { tipo: 'tabela', titulo: '', colunas: cab, linhas: norm.slice(1) };
  }
  // acumula parágrafos e tabelas na ordem do documento
  function Construtor() {
    var blocos = [], buf = [];
    return {
      par: function (t) {
        if (!t || !t.trim()) return;
        var lista = /^\s*- /.test(t), ant = buf[buf.length - 1];
        if (lista && ant !== undefined && /(^|\n)\s*- /.test(ant) && !/\n\n/.test(ant)) buf[buf.length - 1] = ant + '\n' + t; else buf.push(t);
      },
      tabela: function (linhas) {
        if (linhas.length < 2) { if (linhas.length) this.par(linhas[0].join(' ')); return; }
        var b = novoTexto(buf); if (b) blocos.push(b); buf = [];
        blocos.push(montarTabela(linhas));
      },
      fim: function () { var b = novoTexto(buf); if (b) blocos.push(b); buf = []; return blocos; },
    };
  }

  // ---------- DOCX (zip + XML)
  function u16(d, o) { return d[o] | (d[o + 1] << 8); }
  function u32(d, o) { return (d[o] | (d[o + 1] << 8) | (d[o + 2] << 16) | (d[o + 3] << 24)) >>> 0; }
  function lerZip(buf) {
    var d = new Uint8Array(buf), fim = -1;
    for (var i = d.length - 22; i >= Math.max(0, d.length - 65600); i--) if (u32(d, i) === 0x06054b50) { fim = i; break; }
    if (fim < 0) throw new Error('O arquivo não parece um DOCX válido.');
    var n = u16(d, fim + 10), o = u32(d, fim + 16), itens = {};
    for (var k = 0; k < n; k++) {
      if (u32(d, o) !== 0x02014b50) break;
      var met = u16(d, o + 10), tam = u32(d, o + 20), nl = u16(d, o + 28), el = u16(d, o + 30), cl = u16(d, o + 32), loc = u32(d, o + 42);
      var nome = new TextDecoder().decode(d.subarray(o + 46, o + 46 + nl));
      itens[nome] = { met: met, tam: tam, loc: loc };
      o += 46 + nl + el + cl;
    }
    function ler(nome) {
      var it = itens[nome]; if (!it) return Promise.resolve(null);
      var p = it.loc, nl = u16(d, p + 26), el = u16(d, p + 28), ini = p + 30 + nl + el, dados = d.subarray(ini, ini + it.tam);
      if (it.met === 0) return Promise.resolve(new TextDecoder().decode(dados));
      if (it.met !== 8 || typeof DecompressionStream === 'undefined') return Promise.reject(new Error('Este navegador não consegue abrir o DOCX. Use um navegador atualizado.'));
      var ds = new DecompressionStream('deflate-raw');
      return new Response(new Blob([dados]).stream().pipeThrough(ds)).arrayBuffer().then(function (ab) { return new TextDecoder().decode(ab); });
    }
    return ler;
  }
  var W = 'http://schemas.openxmlformats.org/wordprocessingml/2006/main';
  var R = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships';
  function filhos(no, nome) { var r = []; for (var c = no.firstChild; c; c = c.nextSibling) if (c.nodeType === 1 && c.localName === nome) r.push(c); return r; }
  function um(no, nome) { return filhos(no, nome)[0] || null; }
  function atr(no, nome) { return no ? (no.getAttributeNS(W, nome) || no.getAttribute('w:' + nome)) : null; }
  function ligado(no) { if (!no) return false; var v = atr(no, 'val'); return v === null || !/^(0|false|off|none)$/i.test(v); }

  function textoPar(p, rels, md) {
    var segs = [];
    function run(r, url) {
      var rp = um(r, 'rPr'), t = '';
      for (var c = r.firstChild; c; c = c.nextSibling) {
        if (c.nodeType !== 1) continue;
        if (c.localName === 't') t += c.textContent;
        else if (c.localName === 'tab') t += ' ';
        else if (c.localName === 'br' || c.localName === 'cr') t += '\n';
      }
      if (!t) return;
      segs.push({ t: t, b: !!(rp && ligado(um(rp, 'b'))), i: !!(rp && ligado(um(rp, 'i'))), url: url || null });
    }
    function varre(no, url) {
      for (var c = no.firstChild; c; c = c.nextSibling) {
        if (c.nodeType !== 1) continue;
        if (c.localName === 'r') run(c, url);
        else if (c.localName === 'hyperlink') { var id = c.getAttributeNS(R, 'id') || c.getAttribute('r:id'); varre(c, id && rels[id] ? rels[id] : url); }
        else if (c.localName === 'ins' || c.localName === 'smartTag' || c.localName === 'sdt' || c.localName === 'sdtContent') varre(c, url);
      }
    }
    varre(p, null);
    if (!md) return segs.map(function (s) { return s.t; }).join('');
    // junta trechos vizinhos com o mesmo formato e aplica **negrito**, *itálico* e [link](url)
    var jun = [];
    segs.forEach(function (s) { var u = jun[jun.length - 1]; if (u && u.b === s.b && u.i === s.i && u.url === s.url) u.t += s.t; else jun.push({ t: s.t, b: s.b, i: s.i, url: s.url }); });
    return jun.map(function (s) {
      var m = /^(\s*)([\s\S]*?)(\s*)$/.exec(s.t), x = m[2];
      if (!x) return s.t;
      if (s.b && s.i) x = '***' + x + '***'; else if (s.b) x = '**' + x + '**'; else if (s.i) x = '*' + x + '*';
      if (s.url) x = '[' + x + '](' + s.url + ')';
      return m[1] + x + m[3];
    }).join('');
  }

  function lerDocx(buf) {
    var ler = lerZip(buf), avisos = [];
    return Promise.all([ler('word/document.xml'), ler('word/_rels/document.xml.rels')]).then(function (r) {
      if (!r[0]) throw new Error('Não encontrei o texto dentro do DOCX.');
      var dom = new DOMParser().parseFromString(r[0], 'application/xml');
      if (dom.getElementsByTagName('parsererror').length) throw new Error('O DOCX está corrompido ou protegido.');
      var rels = {};
      if (r[1]) {
        var rd = new DOMParser().parseFromString(r[1], 'application/xml'), rs = rd.getElementsByTagName('Relationship');
        for (var i = 0; i < rs.length; i++) if (/^https?:/i.test(rs[i].getAttribute('Target') || '')) rels[rs[i].getAttribute('Id')] = rs[i].getAttribute('Target');
      }
      var body = dom.getElementsByTagNameNS(W, 'body')[0], cb = Construtor(), titulo = '', subtitulo = '', primeiro = true, imagens = 0;
      function paragrafo(p) {
        if (p.getElementsByTagNameNS(W, 'drawing').length || p.getElementsByTagNameNS(W, 'pict').length) imagens++;
        var ppr = um(p, 'pPr'), est = ppr && um(ppr, 'pStyle') ? atr(um(ppr, 'pStyle'), 'val') || '' : '';
        var plano = limpa(textoPar(p, rels, false));
        if (!plano) return;
        var md = limpa(textoPar(p, rels, true)).replace(/^\*\*(.+)\*\*$/, function (_, x) { return /^(heading|t[ií]tulo|ttulo)/i.test(est) ? x : '**' + x + '**'; });
        if (/^(subtitle|subt[ií]tulo|subttulo)$/i.test(est) && !subtitulo) { subtitulo = plano; primeiro = false; return; }
        var tit = /^(title|t[ií]tulo|ttulo)$/i.test(est), mh = /^(heading|t[ií]tulo|ttulo)\s*(\d)/i.exec(est);
        if (tit || (mh && mh[2] === '1' && !titulo && primeiro)) { if (!titulo) { titulo = plano; primeiro = false; return; } }
        primeiro = false;
        if (mh) { var nv = Math.min(4, parseInt(mh[2], 10) + 1); cb.par(new Array(nv + 1).join('#') + ' ' + md.replace(/^\*+|\*+$/g, '')); return; }
        var np = ppr ? um(ppr, 'numPr') : null;
        if (np || /list|lista/i.test(est)) { var ilvl = np && um(np, 'ilvl') ? parseInt(atr(um(np, 'ilvl'), 'val') || '0', 10) : 0; cb.par((new Array(ilvl + 1).join('  ')) + '- ' + md); return; }
        cb.par(md);
      }
      function tabela(t) {
        var linhas = filhos(t, 'tr').map(function (tr) {
          return filhos(tr, 'tc').map(function (tc) { return filhos(tc, 'p').map(function (p) { return limpa(textoPar(p, rels, false)); }).filter(Boolean).join(' '); });
        }).filter(function (l) { return l.some(Boolean); });
        if (linhas.length) cb.tabela(linhas);
        primeiro = false;
      }
      for (var c = body.firstChild; c; c = c.nextSibling) {
        if (c.nodeType !== 1) continue;
        if (c.localName === 'p') paragrafo(c); else if (c.localName === 'tbl') tabela(c);
      }
      if (imagens) avisos.push('O arquivo tem ' + imagens + ' imagem(ns), que não foram importadas: adicione-as pelo bloco Imagem.');
      return { titulo: titulo, subtitulo: subtitulo, blocos: cb.fim(), avisos: avisos };
    });
  }

  // ---------- TXT / MD
  function decodificar(buf) {
    var t = new TextDecoder('utf-8').decode(buf);
    if (t.indexOf('�') >= 0) t = new TextDecoder('windows-1252').decode(buf);
    return t.replace(/^﻿/, '').replace(/\r\n?/g, '\n');
  }
  function celulasTab(l) { return l.indexOf('\t') >= 0 ? l.split('\t') : (/\s{3,}/.test(l.trim()) ? l.trim().split(/\s{3,}/) : null); }
  function lerTxt(buf) {
    var linhas = decodificar(buf).split('\n'), cb = Construtor(), titulo = '', i = 0, par = [];
    function fecha() { if (par.length) { cb.par(par.join(' ').replace(/\s+/g, ' ').trim()); par = []; } }
    while (i < linhas.length && !linhas[i].trim()) i++;
    // primeira linha curta, sem ponto final e seguida de linha em branco = título
    if (i < linhas.length && linhas[i].trim().length <= 150 && !/[.;:,]$/.test(linhas[i].trim()) && (i + 1 >= linhas.length || !linhas[i + 1].trim())) { titulo = linhas[i].trim().replace(/^#+\s*/, ''); i++; }
    for (; i < linhas.length; i++) {
      var l = linhas[i], t = l.trim();
      if (!t) { fecha(); continue; }
      // tabela com | (Markdown) ou com tabulações/espaços largos, em 2 ou mais linhas seguidas
      var pipe = t.indexOf('|') >= 0 && t.split('|').length >= 2, tab = !pipe && celulasTab(l) && celulasTab(l).length >= 2;
      if (pipe || tab) {
        var grupo = [], j = i;
        while (j < linhas.length && linhas[j].trim()) {
          var tj = linhas[j].trim(), cs = pipe ? (tj.indexOf('|') >= 0 ? tj.replace(/^\||\|$/g, '').split('|') : null) : celulasTab(linhas[j]);
          if (!cs || cs.length < 2) break;
          if (!(pipe && /^[\s|:\-]+$/.test(tj))) grupo.push(cs.map(limpa));
          j++;
        }
        if (grupo.length >= 2) { fecha(); cb.tabela(grupo); i = j - 1; continue; }
      }
      if (/^#{1,6}\s/.test(t)) { fecha(); cb.par('#' + t.replace(/^#+/, '#').replace(/^#(?!#)/, '##')); continue; }
      // linha curta, sem pontuação final, isolada por linhas em branco = subtítulo
      var ant = i === 0 || !linhas[i - 1].trim(), dep = i + 1 >= linhas.length || !linhas[i + 1].trim();
      if (/^(subt[ií]tulo|palavras[\s-]*chave)\s*:/i.test(t)) { fecha(); cb.par(t); continue; }
      if (ant && dep && t.length <= 90 && !/[.;:,]$/.test(t) && !/^[-*•]\s/.test(t)) { fecha(); cb.par('## ' + t); continue; }
      if (/^[-*•]\s/.test(t)) { fecha(); cb.par('- ' + t.replace(/^[-*•]\s+/, '')); continue; }
      par.push(t);
    }
    fecha();
    return Promise.resolve({ titulo: titulo, blocos: cb.fim(), avisos: [] });
  }

  // ---------- PDF (pdf.js, servido pelo próprio site)
  var pdfLib = null;
  function carregarPdf() {
    if (pdfLib) return pdfLib;
    pdfLib = import('/assets/pdfjs/pdf.min.mjs').then(function (m) { m.GlobalWorkerOptions.workerSrc = '/assets/pdfjs/pdf.worker.min.mjs'; return m; });
    return pdfLib;
  }
  function lerPdf(buf) {
    return carregarPdf().then(function (lib) {
      return lib.getDocument({ data: new Uint8Array(buf), isEvalSupported: false, useSystemFonts: false }).promise;
    }).then(function (pdf) {
      var paginas = [], seq = Promise.resolve();
      for (var n = 1; n <= pdf.numPages; n++) (function (num) {
        seq = seq.then(function () { return pdf.getPage(num); }).then(function (pg) { return pg.getTextContent(); }).then(function (tc) { paginas.push(tc.items.filter(function (it) { return it.str !== undefined; })); });
      })(n);
      return seq.then(function () { return paginas; });
    }).then(function (paginas) {
      // linhas por página: agrupa por posição vertical e ordena da esquerda para a direita
      var todas = [], tamanhos = [];
      paginas.forEach(function (itens, pi) {
        var ls = [];
        itens.forEach(function (it) {
          if (!it.str.trim() && !it.hasEOL) return;
          var x = it.transform[4], y = it.transform[5], alt = Math.abs(it.transform[3]) || it.height || 10, l = null;
          for (var k = ls.length - 1; k >= 0 && k >= ls.length - 4; k--) if (Math.abs(ls[k].y - y) <= Math.max(2, alt * 0.35)) { l = ls[k]; break; }
          if (!l) { l = { y: y, alt: alt, it: [] }; ls.push(l); }
          l.it.push({ x: x, w: it.width, s: it.str, alt: alt }); l.alt = Math.max(l.alt, alt);
        });
        ls.sort(function (a, b) { return b.y - a.y; });
        ls.forEach(function (l) {
          l.it.sort(function (a, b) { return a.x - b.x; });
          var cel = [], atual = null, fimX = null;
          l.it.forEach(function (p) {
            if (atual && p.x - fimX <= Math.max(10, l.alt * 1.0)) { atual.s += (p.x - fimX > l.alt * 0.12 ? ' ' : '') + p.s; atual.fim = p.x + p.w; }
            else { atual = { s: p.s, x: p.x, fim: p.x + p.w }; cel.push(atual); }
            fimX = p.x + p.w;
          });
          l.cel = cel.map(function (c) { return { s: limpa(c.s), x: c.x }; }).filter(function (c) { return c.s; });
          l.txt = l.cel.map(function (c) { return c.s; }).join(' ');
          l.pag = pi;
          if (l.txt) { todas.push(l); tamanhos.push(Math.round(l.alt * 10) / 10); }
        });
      });
      // cabeçalhos e rodapés repetidos em várias páginas e números de página sozinhos
      var cont = {};
      todas.forEach(function (l) { var k = l.txt.replace(/\d+/g, '#'); (cont[k] = cont[k] || {})[l.pag] = 1; });
      var lin = todas.filter(function (l) { var k = l.txt.replace(/\d+/g, '#'); return !(paginas.length >= 3 && Object.keys(cont[k]).length >= Math.max(3, paginas.length * 0.6) && l.txt.length < 120) && !/^(p[aá]gina\s+)?\d+(\s*(\/|de)\s*\d+)?$/i.test(l.txt); });
      // tamanho de letra do corpo = o mais frequente
      var freq = {}; tamanhos.forEach(function (t) { freq[t] = (freq[t] || 0) + 1; });
      var corpoTam = +Object.keys(freq).sort(function (a, b) { return freq[b] - freq[a]; })[0] || 10;
      var cb = Construtor(), titulo = '', par = [], antY = null, antPag = -1, antAlt = corpoTam, i = 0;
      function fecha() { if (par.length) { cb.par(par.join(' ').replace(/\s+/g, ' ').trim()); par = []; } }
      // linha "tabular": 2 ou mais colunas bem separadas
      function tabular(l) { return l.cel.length >= 2 && l.alt <= corpoTam * 1.15 && l.cel.every(function (c) { return c.s.length <= 60; }); }
      var maior = 0; lin.forEach(function (l) { if (l.pag === 0 && l.alt > maior) maior = l.alt; });
      while (i < lin.length) {
        var l = lin[i];
        if (tabular(l)) {
          var g = [l], j = i + 1;
          while (j < lin.length && tabular(lin[j]) && lin[j].pag === l.pag && Math.abs(lin[j].cel.length - l.cel.length) <= 1) { g.push(lin[j]); j++; }
          if (g.length >= 2) {
            fecha();
            var nc = Math.max.apply(null, g.map(function (x) { return x.cel.length; }));
            // alinha as células às colunas pela posição horizontal da linha mais completa
            var ref = g.filter(function (x) { return x.cel.length === nc; })[0].cel.map(function (c) { return c.x; });
            cb.tabela(g.map(function (x) {
              var out = []; for (var c = 0; c < nc; c++) out.push('');
              x.cel.forEach(function (c) { var k = 0, dm = 1e9; ref.forEach(function (rx, ix) { var d = Math.abs(rx - c.x); if (d < dm) { dm = d; k = ix; } }); out[k] = out[k] ? out[k] + ' ' + c.s : c.s; });
              return out;
            }));
            antY = null; i = j; continue;
          }
        }
        var gde = l.alt >= corpoTam * 1.18 && l.txt.length <= 160;
        if (gde) {
          fecha();
          if (!titulo && l.pag === 0 && l.alt >= maior - 0.5) titulo = l.txt; else cb.par((l.alt >= corpoTam * 1.5 ? '## ' : '### ') + l.txt);
          antY = null; i++; continue;
        }
        // quebra de parágrafo por espaço vertical maior que o normal ou por mudança de página com linha terminada em ponto
        var novoPar = antY !== null && l.pag === antPag && (antY - l.y) > l.alt * 1.7;
        if (novoPar || (l.pag !== antPag && par.length && /[.!?:]$/.test(par[par.length - 1]))) fecha();
        var t = l.txt;
        if (/^[•▪◦●-]\s*\S/.test(t) && !/^-\d/.test(t)) { fecha(); cb.par('- ' + t.replace(/^[•▪◦●-]\s*/, '')); antY = null; i++; continue; }
        if (par.length && /\S-$/.test(par[par.length - 1]) && /^[a-zà-ú]/.test(t)) par[par.length - 1] = par[par.length - 1].slice(0, -1) + t; else par.push(t);
        antY = l.y; antPag = l.pag; antAlt = l.alt; i++;
      }
      fecha();
      var blocos = cb.fim();
      if (!blocos.length) throw new Error('Não encontrei texto neste PDF (pode ser um documento escaneado, só com imagens).');
      return { titulo: titulo, blocos: blocos, avisos: ['PDF: confira os parágrafos, títulos e tabelas, pois a leitura depende de como o arquivo foi gerado.'] };
    });
  }

  // procura nos textos as linhas "Subtítulo: ..." e "Palavras-chave: ..." e as tira do corpo
  function extrairMeta(r) {
    var sub = r.subtitulo || '', pal = '';
    var reS = /^\**\s*subt[ií]tulo\s*\**\s*:\s*\**\s*(.+?)\s*$/i, reP = /^\**\s*palavras[\s-]*chave\s*\**\s*:\s*\**\s*(.+?)\s*$/i;
    r.blocos = r.blocos.map(function (b) {
      if (b.tipo !== 'texto') return b;
      var partes = b.texto.split(/\n{2,}/).filter(function (par) {
        var t = par.trim(), m;
        if (!pal && (m = reP.exec(t))) { pal = m[1]; return false; }
        if (!sub && (m = reS.exec(t))) { sub = m[1].replace(/\*+/g, ''); return false; }
        return true;
      });
      return { tipo: 'texto', texto: partes.join('\n\n') };
    }).filter(function (b) { return b.tipo !== 'texto' || b.texto.trim(); });
    r.subtitulo = sub.slice(0, 500);
    r.palavras = pal.replace(/\*+/g, '').split(/\s*[;·|]\s*|\s*,\s*/).map(function (x) { return x.replace(/\.$/, '').trim(); }).filter(Boolean).slice(0, 12).join('; ');
    return r;
  }

  // ---------- entrada
  window.ImportarDoc = {
    ler: function (arq) {
      if (arq.size > LIMITE) return Promise.reject(new Error('Arquivo muito grande (máximo 15 MB).'));
      var nome = (arq.name || '').toLowerCase();
      return arq.arrayBuffer().then(function (buf) {
        if (/\.docx$/.test(nome)) return lerDocx(buf);
        if (/\.pdf$/.test(nome)) return lerPdf(buf);
        if (/\.(txt|md)$/.test(nome)) return lerTxt(buf);
        if (/\.doc$/.test(nome)) throw new Error('O formato .doc antigo não é aceito: salve o arquivo como .docx no Word e envie de novo.');
        throw new Error('Formato não aceito. Envie um arquivo DOCX, TXT ou PDF.');
      }).then(extrairMeta).then(function (r) { r.avisos = r.avisos || []; if (!r.blocos.length) throw new Error('O arquivo não tem texto para importar.'); return r; });
    },
  };
})();
