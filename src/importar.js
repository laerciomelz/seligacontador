// Importa uma matéria de uma página do Google Sites (site antigo): título, autor, categoria e texto em blocos.
const ENT = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ' };
const dec = (s) => s.replace(/&(#x?[0-9a-f]+|[a-z]+);/gi, (m, e) => {
  if (e[0] === '#') { const n = e[1].toLowerCase() === 'x' ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10); return Number.isFinite(n) && n > 0 && n < 0x10ffff ? String.fromCodePoint(n) : m; }
  return ENT[e.toLowerCase()] ?? m;
});
const texto = (h) => dec(h.replace(/<br\s*\/?>/gi, '\n').replace(/<[^>]+>/g, '')).replace(/[ \t ]+/g, ' ').split('\n').map((l) => l.trim()).filter(Boolean);

export function urlSitesOk(u) {
  return /^https:\/\/sites\.google\.com\/view\/[A-Za-z0-9_-]+\/[^\s"'<>]+$/.test(u);
}

export function normTitulo(s) {
  return String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
}

export function extrairMateria(html) {
  let h = String(html || '').replace(/<!--[\s\S]*?-->/g, '');
  h = h.replace(/<(script|style|noscript|nav|header|footer|svg)\b[\s\S]*?<\/\1>/gi, '');
  const re = /<(h[1-6]|p|li)\b[^>]*>([\s\S]*?)<\/\1>/gi;
  let titulo = '', autor = '', categoria = '';
  const out = [];
  let m;
  while ((m = re.exec(h))) {
    const tag = m[1].toLowerCase();
    const linhas = texto(m[2]);
    if (!linhas.length) continue;
    if (tag[0] === 'h') {
      const t = linhas.join(' ');
      if (!titulo && tag === 'h1') { titulo = t; continue; }
      out.push((tag === 'h4' || tag === 'h5' || tag === 'h6' ? '### ' : '## ') + t);
      continue;
    }
    for (const l of linhas) {
      let r;
      if (!autor && (r = l.match(/^Autor(?:a|es|as)?:\s*(.+)$/i))) { autor = r[1].trim(); continue; }
      if (!categoria && (r = l.match(/^Categoria:\s*(.+)$/i))) { categoria = r[1].trim(); continue; }
      if (titulo && normTitulo(l) === normTitulo(titulo) && !out.length) continue;
      if (/^(Página atualizada|Sites do Google|Denunciar abuso)/i.test(l)) continue;
      out.push(tag === 'li' ? '- ' + l : l);
    }
  }
  // junta itens de lista consecutivos; separa o resto por linha em branco
  let md = '';
  for (let i = 0; i < out.length; i++) {
    const lista = out[i].startsWith('- ');
    md += out[i] + (lista && (out[i + 1] || '').startsWith('- ') ? '\n' : '\n\n');
  }
  md = md.trim();
  return { titulo, autor, categoria, blocos: md ? [{ tipo: 'texto', texto: md.slice(0, 60000) }] : [], caracteres: md.length };
}
