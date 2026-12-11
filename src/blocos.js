// Blocos de conteúdo (notícias e páginas): validação no servidor. Tipos: texto, imagem, video, documento, citacao, botao, cartoes, numeros, linha_tempo, sanfona.

const ID = /^[A-Za-z0-9_-]{10,80}$/;
const s = (v, max) => (typeof v === 'string' ? v.trim().slice(0, max) : '');

export function driveId(v) {
  const t = s(v, 400);
  const m = t.match(/\/d\/([A-Za-z0-9_-]{10,80})/) || t.match(/[?&]id=([A-Za-z0-9_-]{10,80})/) || t.match(/\/folders\/([A-Za-z0-9_-]{10,80})/);
  const id = m ? m[1] : t;
  return ID.test(id) ? id : '';
}

export function ytId(v) {
  const m = s(v, 400).match(/(?:youtu\.be\/|youtube\.com\/(?:watch\?(?:.*&)?v=|shorts\/|embed\/|live\/))([A-Za-z0-9_-]{11})/);
  return m ? m[1] : '';
}

export function urlOk(v) {
  const t = s(v, 1000);
  return /^https?:\/\/[^\s"'<>]+$/i.test(t) ? t : '';
}

export function limparBlocos(entrada) {
  const out = [];
  for (const b of (Array.isArray(entrada) ? entrada : []).slice(0, 120)) {
    if (!b || typeof b !== 'object') continue;
    if (b.tipo === 'texto') {
      const texto = typeof b.texto === 'string' ? b.texto.slice(0, 60000) : '';
      if (texto.trim()) out.push({ tipo: 'texto', texto });
    } else if (b.tipo === 'imagem') {
      const itens = (Array.isArray(b.itens) ? b.itens : []).slice(0, 40)
        .map((i) => ({ drive_id: driveId(i?.drive_id), legenda: s(i?.legenda, 300), fonte: s(i?.fonte, 300) })).filter((i) => i.drive_id);
      if (itens.length) out.push({ tipo: 'imagem', itens });
    } else if (b.tipo === 'video') {
      const yt = ytId(b.url);
      if (yt) out.push({ tipo: 'video', url: s(b.url, 400), yt, legenda: s(b.legenda, 300) });
    } else if (b.tipo === 'documento') {
      const id = driveId(b.drive_id);
      if (id) out.push({ tipo: 'documento', drive_id: id, titulo: s(b.titulo, 200) || 'Abrir documento' });
    } else if (b.tipo === 'citacao') {
      const texto = s(b.texto, 3000);
      if (texto) out.push({ tipo: 'citacao', texto, autor: s(b.autor, 200) });
    } else if (b.tipo === 'cartoes') {
      const itens = (Array.isArray(b.itens) ? b.itens : []).slice(0, 24).map((i) => {
        const link = s(i?.link, 1000);
        return { titulo: s(i?.titulo, 120), resumo: s(i?.resumo, 400), link: /^\/p\/\d{1,9}$/.test(link) ? link : urlOk(link) };
      }).filter((i) => i.titulo && i.link);
      if (itens.length) out.push({ tipo: 'cartoes', itens });
    } else if (b.tipo === 'numeros') {
      const itens = (Array.isArray(b.itens) ? b.itens : []).slice(0, 12)
        .map((i) => ({ valor: s(i?.valor, 20), rotulo: s(i?.rotulo, 80) })).filter((i) => i.valor && i.rotulo);
      if (itens.length) out.push({ tipo: 'numeros', itens });
    } else if (b.tipo === 'estatisticas') {
      out.push({ tipo: 'estatisticas' });
    } else if (b.tipo === 'organograma') {
      out.push({ tipo: 'organograma' });
    } else if (b.tipo === 'linha_tempo') {
      const itens = (Array.isArray(b.itens) ? b.itens : []).slice(0, 60)
        .map((i) => ({ quando: s(i?.quando, 40), titulo: s(i?.titulo, 160), texto: s(i?.texto, 2000) })).filter((i) => i.quando && (i.titulo || i.texto));
      if (itens.length) out.push({ tipo: 'linha_tempo', itens });
    } else if (b.tipo === 'sanfona') {
      const itens = (Array.isArray(b.itens) ? b.itens : []).slice(0, 30)
        .map((i) => ({ titulo: s(i?.titulo, 160), texto: typeof i?.texto === 'string' ? i.texto.slice(0, 30000) : '', aberto: !!i?.aberto }))
        .filter((i) => i.titulo && i.texto.trim());
      if (itens.length) out.push({ tipo: 'sanfona', itens });
    } else if (b.tipo === 'tabela') {
      const colunas = (Array.isArray(b.colunas) ? b.colunas : []).slice(0, 12).map((c) => s(c, 80));
      const linhas = (Array.isArray(b.linhas) ? b.linhas : []).slice(0, 300)
        .map((l) => colunas.map((_, i) => s(Array.isArray(l) ? l[i] : '', 400))).filter((l) => l.some((c) => c));
      if (colunas.some((c) => c) && linhas.length) out.push({ tipo: 'tabela', titulo: s(b.titulo, 200), colunas, linhas });
    } else if (b.tipo === 'botao') {
      const url = urlOk(b.url);
      if (url) out.push({ tipo: 'botao', rotulo: s(b.rotulo, 80) || 'Saiba mais', url });
    }
  }
  return out;
}

// Primeira imagem do conteúdo vira a capa nas listas e nas redes sociais.
export function capaDe(blocos) {
  for (const b of blocos) if (b.tipo === 'imagem' && b.itens.length) return { id: b.itens[0].drive_id, legenda: b.itens[0].legenda || null };
  return { id: null, legenda: null };
}
