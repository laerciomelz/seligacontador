// Leitor do histórico escolar do SIGAA (PDF). Roda no navegador do estudante; o PDF não é enviado a nenhum servidor,
// só os campos lidos (nome, CPF, matrícula, CRA, extensão pendente e data de emissão).
(function () {
  'use strict';
  var LIMITE = 10 * 1024 * 1024;
  var lib = null;
  function carregarPdf() {
    if (!lib) lib = import('/assets/pdfjs/pdf.min.mjs').then(function (m) { m.GlobalWorkerOptions.workerSrc = '/assets/pdfjs/pdf.worker.min.mjs'; return m; });
    return lib;
  }
  // texto do PDF em linhas (itens com a mesma posição vertical, da esquerda para a direita)
  function linhasDoPdf(buf) {
    return carregarPdf().then(function (m) {
      return m.getDocument({ data: new Uint8Array(buf), isEvalSupported: false, useSystemFonts: false }).promise;
    }).then(function (pdf) {
      var out = [], seq = Promise.resolve();
      for (var n = 1; n <= Math.min(pdf.numPages, 12); n++) (function (num) {
        seq = seq.then(function () { return pdf.getPage(num); }).then(function (pg) { return pg.getTextContent(); }).then(function (tc) {
          var ls = [];
          tc.items.forEach(function (it) {
            if (it.str === undefined || !it.str.trim()) return;
            var y = it.transform[5], l = null;
            for (var k = ls.length - 1; k >= 0 && k >= ls.length - 6; k--) if (Math.abs(ls[k].y - y) <= 2.5) { l = ls[k]; break; }
            if (!l) { l = { y: y, it: [] }; ls.push(l); }
            l.it.push({ x: it.transform[4], s: it.str });
          });
          ls.sort(function (a, b) { return b.y - a.y; });
          ls.forEach(function (l) { l.it.sort(function (a, b) { return a.x - b.x; }); out.push(l.it.map(function (i) { return i.s; }).join(' ').replace(/\s+/g, ' ').trim()); });
        });
      })(n);
      return seq.then(function () { return out; });
    });
  }
  function achar(linhas, re) { for (var i = 0; i < linhas.length; i++) { var m = linhas[i].match(re); if (m) return m; } return null; }

  function interpretar(linhas) {
    var txt = linhas.join('\n');
    if (!/Hist[óo]rico Escolar/i.test(txt) || !/UNEMAT|Universidade do Estado de Mato Grosso/i.test(txt)) throw new Error('Este arquivo não parece ser o Histórico Escolar da UNEMAT emitido no SIGAA.');
    var curso = achar(linhas, /^Curso:\s*(.+)$/);
    curso = curso ? curso[1] : '';
    if (!/CI[ÊE]NCIAS CONT[ÁA]BEIS/i.test(curso)) throw new Error('O histórico precisa ser do curso de Ciências Contábeis.');
    var nome = achar(linhas, /^Nome:\s*(.+?)(?:\s+(?:Data de Nascimento|Matr[íi]cula):.*)?$/);
    var cpf = achar(linhas, /CPF ou Passaporte:\s*([\d.\-\/ ]+)/);
    var mat = achar(linhas, /Matr[íi]cula:\s*(\d{5,20})/);
    var cra = achar(linhas, /CRA:\s*(\d+(?:[.,]\d+)?)/);
    var emi = achar(linhas, /Emitido em:\s*(\d{2})\/(\d{2})\/(\d{4})(?:\s+[àa]s\s+(\d{1,2}):(\d{2}))?/);
    // quadro "Carga Horária Integralizada/Pendente": a coluna Extensão fica na posição indicada pelo cabeçalho
    var iq = -1; linhas.forEach(function (l, i) { if (iq < 0 && /Carga Hor[áa]ria Integralizada\/Pendente/i.test(l)) iq = i; });
    var ext = null;
    if (iq >= 0) {
      var cab = null, pend = null;
      for (var i = iq + 1; i < Math.min(linhas.length, iq + 12); i++) {
        if (!cab && /Extens[ãa]o/i.test(linhas[i]) && /Obrigat[óo]rias/i.test(linhas[i])) cab = linhas[i];
        else if (cab && /^Pendente\b/i.test(linhas[i])) { pend = linhas[i]; break; }
      }
      if (cab && pend) {
        var cols = (cab.match(/Obrigat[óo]rias|Eletivas|Complementares|Extens[ãa]o|Total/gi) || []);
        var vals = (pend.match(/\d+(?:[.,]\d+)?\s*h/gi) || []).map(function (v) { return parseFloat(v.replace(',', '.')); });
        var pos = cols.map(function (c) { return c.toLowerCase().slice(0, 4); }).indexOf('exte');
        if (pos >= 0 && vals.length === cols.length) ext = Math.round(vals[pos]);
      }
    }
    if (!nome || !cpf || !mat || !cra || !emi) throw new Error('Não consegui ler todos os dados do histórico. Envie o PDF original emitido no SIGAA (sem fotografar ou editar).');
    if (ext === null) throw new Error('Não encontrei a carga horária de extensão pendente. Envie o histórico original emitido no SIGAA.');
    var iso = emi[3] + '-' + emi[2] + '-' + emi[1] + 'T' + String(emi[4] || '00').padStart(2, '0') + ':' + (emi[5] || '00') + ':00-04:00'; // horário de Mato Grosso
    return { nome: nome[1].replace(/\s+/g, ' ').trim(), cpf: cpf[1].replace(/\D/g, ''), matricula: mat[1], cra: parseFloat(cra[1].replace(',', '.')), extensao_pendente: ext, emitido_em: iso, curso: curso };
  }

  window.Historico = {
    ler: function (arquivo) {
      if (!arquivo) return Promise.reject(new Error('Escolha o arquivo PDF do histórico.'));
      if (!/\.pdf$/i.test(arquivo.name) && arquivo.type !== 'application/pdf') return Promise.reject(new Error('O arquivo precisa ser um PDF.'));
      if (arquivo.size > LIMITE) return Promise.reject(new Error('O arquivo é grande demais (máximo 10 MB).'));
      return arquivo.arrayBuffer().then(linhasDoPdf).then(interpretar);
    },
    interpretar: interpretar,
    formatarEmissao: function (iso) { return iso ? new Date(iso).toLocaleString('pt-BR', { timeZone: 'America/Cuiaba', dateStyle: 'short', timeStyle: 'short' }) : '—'; },
  };
})();
