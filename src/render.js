// Renderização HTML do site público (servidor). Tudo que vem do banco é escapado.

export const esc = (s) =>
  String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

const DRIVE_ID = /^[A-Za-z0-9_-]{10,80}$/;
export const validDriveId = (id) => typeof id === 'string' && DRIVE_ID.test(id);

export const imgUrl = (id, w = 800) => `/img/${encodeURIComponent(id)}?w=${w}`;

export function fmtDate(d) {
  if (!d) return '';
  return new Intl.DateTimeFormat('pt-BR', { day: '2-digit', month: 'long', year: 'numeric', timeZone: 'America/Cuiaba' }).format(new Date(d));
}

export function slugify(s) {
  return String(s ?? '')
    .normalize('NFD').replace(/[\u0300-\u036f]/g, '')
    .toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '')
    .slice(0, 80) || 'noticia';
}

// ---- Markdown simples e seguro: ## ### listas - , **negrito**, *itálico*, `código`, [texto](https://...), ![legenda](drive:ID)
function inline(raw) {
  let t = esc(raw);
  t = t.replace(/!\[([^\]]*)\]\(drive:([A-Za-z0-9_-]{10,80})\)/g,
    (_, alt, id) => `<figure><img src="${imgUrl(id, 1200)}" alt="${alt}" loading="lazy">${alt ? `<figcaption>${alt}</figcaption>` : ''}</figure>`);
  t = t.replace(/\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)/g, (_, txt, url) => `<a href="${url}" rel="noopener noreferrer" target="_blank">${txt}</a>`);
  t = t.replace(/`([^`]+)`/g, '<code>$1</code>');
  t = t.replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>');
  t = t.replace(/(^|[^*])\*([^*\n]+)\*/g, '$1<em>$2</em>');
  return t;
}

export function mdToHtml(src) {
  const blocks = String(src ?? '').replace(/\r\n?/g, '\n').split(/\n{2,}/);
  const out = [];
  for (const b of blocks) {
    const block = b.trim();
    if (!block) continue;
    if (/^#### /.test(block)) out.push(`<h4>${inline(block.slice(5))}</h4>`);
    else if (/^### /.test(block)) out.push(`<h3>${inline(block.slice(4))}</h3>`);
    else if (/^## /.test(block)) out.push(`<h2>${inline(block.slice(3))}</h2>`);
    else if (/^(- |\* )/.test(block) && block.split('\n').every((l) => /^(- |\* )/.test(l)))
      out.push(`<ul>${block.split('\n').map((l) => `<li>${inline(l.slice(2))}</li>`).join('')}</ul>`);
    else if (/^\d+\. /.test(block) && block.split('\n').every((l) => /^\d+\. /.test(l)))
      out.push(`<ol>${block.split('\n').map((l) => `<li>${inline(l.replace(/^\d+\. /, ''))}</li>`).join('')}</ol>`);
    else if (/^> /.test(block)) out.push(`<blockquote>${inline(block.replace(/^> ?/gm, '')).replace(/\n/g, '<br>')}</blockquote>`);
    else if (/^!\[[^\]]*\]\(drive:[A-Za-z0-9_-]{10,80}\)$/.test(block)) out.push(inline(block));
    else out.push(`<p>${inline(block).replace(/\n/g, '<br>')}</p>`);
  }
  return out.join('\n');
}

// ---- Layout
export function layout(env, { title, desc, path = '/', image, type = 'website', body, categorias = [], extraHead = '', publishedTime, keywords = '' }) {
  const site = env.SITE_URL || '';
  const name = env.SITE_NAME || 'Se Liga Contador';
  const fullTitle = title ? `${title} | ${name}` : `${name} — informação para contadores e empresários`;
  const description = desc || 'Notícias e conteúdos para contadores e empresários.';
  const canonical = site + path;
  const ogImg = image ? site + image : '';
  const nav = categorias.map((c) => `<a href="/categoria/${encodeURIComponent(c)}">${esc(c)}</a>`).join('');
  return `<!doctype html>
<html lang="pt-BR">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(fullTitle)}</title>
<meta name="description" content="${esc(description)}">
${keywords ? `<meta name="keywords" content="${esc(keywords)}">` : ''}
<link rel="canonical" href="${esc(canonical)}">
<link rel="alternate" type="application/rss+xml" title="${esc(name)}" href="/rss.xml">
<link rel="icon" href="/assets/favicon.svg" type="image/svg+xml">
<meta property="og:type" content="${type}">
<meta property="og:site_name" content="${esc(name)}">
<meta property="og:title" content="${esc(title || name)}">
<meta property="og:description" content="${esc(description)}">
<meta property="og:url" content="${esc(canonical)}">
${ogImg ? `<meta property="og:image" content="${esc(ogImg)}">` : ''}
${publishedTime ? `<meta property="article:published_time" content="${esc(publishedTime)}">` : ''}
<meta name="twitter:card" content="${ogImg ? 'summary_large_image' : 'summary'}">
<script src="/assets/site.js"></script>
<link rel="stylesheet" href="/assets/site.css">
${extraHead}
</head>
<body>
<header class="topo">
  <div class="wrap topo-in">
    <a class="marca" href="/"><span class="marca-nome">${esc(name)}</span></a>
    <nav class="menu" aria-label="Categorias"><a href="/">Início</a>${nav}</nav>
    <button id="tema" class="tema" type="button" aria-label="Alternar tema claro/escuro">◐</button>
  </div>
</header>
<main class="wrap">
${body}
</main>
<footer class="rodape">
  <div class="wrap">
    <p><strong>${esc(name)}</strong> · informação para contadores e empresários · projeto de extensão da UNEMAT.</p>
    <p><a href="/rss.xml">RSS</a></p>
  </div>
</footer>
</body>
</html>`;
}

function card(n, big = false) {
  const img = n.imagem_drive_id && validDriveId(n.imagem_drive_id)
    ? `<a class="card-img" href="/noticia/${esc(n.slug)}"><img src="${imgUrl(n.imagem_drive_id, big ? 1200 : 800)}" alt="${esc(n.imagem_legenda || n.titulo)}" loading="${big ? 'eager' : 'lazy'}"></a>`
    : '';
  return `<article class="card${big ? ' card-big' : ''}">
${img}
<div class="card-txt">
${n.categoria ? `<a class="tag" href="/categoria/${encodeURIComponent(n.categoria)}">${esc(n.categoria)}</a>` : ''}
<h2><a href="/noticia/${esc(n.slug)}">${esc(n.titulo)}</a></h2>
${n.subtitulo ? `<p>${esc(n.subtitulo)}</p>` : ''}
<time datetime="${esc(new Date(n.publicada_em).toISOString())}">${esc(fmtDate(n.publicada_em))}</time>
</div>
</article>`;
}

export function pageLista(env, { noticias, categorias, categoria, pagina, temMais }) {
  let body;
  if (!noticias.length) {
    body = `<p class="vazio">Nenhuma notícia publicada ${categoria ? `em “${esc(categoria)}”` : 'ainda'}.</p>`;
  } else {
    const [primeira, ...resto] = noticias;
    const destaque = pagina === 1 ? card(primeira, true) : card(primeira);
    body = `${categoria ? `<h1 class="titulo-pagina">${esc(categoria)}</h1>` : ''}
<section class="grade">${destaque}${resto.map((n) => card(n)).join('')}</section>
<nav class="paginas">${pagina > 1 ? `<a href="?p=${pagina - 1}">← Mais recentes</a>` : '<span></span>'}${temMais ? `<a href="?p=${pagina + 1}">Mais antigas →</a>` : ''}</nav>`;
  }
  const path = categoria ? `/categoria/${encodeURIComponent(categoria)}` : '/';
  return layout(env, { title: categoria || '', path: pagina > 1 ? `${path}?p=${pagina}` : path, body, categorias,
    desc: categoria ? `Notícias de ${categoria}.` : '' });
}

const ytValido = (id) => /^[A-Za-z0-9_-]{11}$/.test(id || '');

export function renderBlocos(blocos) {
  return (Array.isArray(blocos) ? blocos : []).map((b) => {
    if (b.tipo === 'texto') return `<div class="bloco-texto">${mdToHtml(b.texto)}</div>`;
    if (b.tipo === 'imagem') {
      const itens = (b.itens || []).filter((i) => validDriveId(i.drive_id));
      const fig = (i, w) => `<figure><img src="${imgUrl(i.drive_id, w)}" alt="${esc(i.legenda || '')}" loading="lazy">${i.legenda ? `<figcaption>${esc(i.legenda)}</figcaption>` : ''}</figure>`;
      if (itens.length === 1) return `<div class="bloco-imagem">${fig(itens[0], 1200)}</div>`;
      return `<div class="bloco-imagens">${itens.map((i) => fig(i, 800)).join('')}</div>`;
    }
    if (b.tipo === 'video' && ytValido(b.yt))
      return `<figure class="bloco-video"><div class="video"><iframe src="https://www.youtube-nocookie.com/embed/${b.yt}" title="${esc(b.legenda || 'Vídeo')}" loading="lazy" allowfullscreen referrerpolicy="strict-origin-when-cross-origin"></iframe></div>${b.legenda ? `<figcaption>${esc(b.legenda)}</figcaption>` : ''}</figure>`;
    if (b.tipo === 'documento' && validDriveId(b.drive_id))
      return `<p class="bloco-doc"><a class="botao sec" href="https://drive.google.com/file/d/${b.drive_id}/view" target="_blank" rel="noopener noreferrer">${esc(b.titulo || 'Abrir documento')}</a></p>`;
    if (b.tipo === 'citacao') return `<blockquote class="bloco-citacao"><p>${esc(b.texto).replace(/\n/g, '<br>')}</p>${b.autor ? `<cite>${esc(b.autor)}</cite>` : ''}</blockquote>`;
    if (b.tipo === 'botao' && /^https?:\/\//i.test(b.url || ''))
      return `<p class="bloco-botao"><a class="botao" href="${esc(b.url)}" target="_blank" rel="noopener noreferrer">${esc(b.rotulo || 'Saiba mais')}</a></p>`;
    return '';
  }).join('\n');
}

export function pageNoticia(env, { n, categorias }) {
  const autoria = [n.autoria_texto ? `Texto: ${esc(n.autoria_texto)}` : '', n.autoria_fotos ? `Fotos: ${esc(n.autoria_fotos)}` : ''].filter(Boolean).join(' · ');
  const ld = {
    '@context': 'https://schema.org', '@type': 'NewsArticle', headline: n.titulo,
    datePublished: new Date(n.publicada_em).toISOString(), dateModified: new Date(n.atualizado_em).toISOString(),
    author: n.autoria_texto ? { '@type': 'Person', name: n.autoria_texto } : undefined,
    image: n.imagem_drive_id ? [env.SITE_URL + imgUrl(n.imagem_drive_id, 1600)] : undefined,
    mainEntityOfPage: `${env.SITE_URL}/noticia/${n.slug}`,
  };
  const body = `<article class="materia">
<header>
${n.categoria ? `<a class="tag" href="/categoria/${encodeURIComponent(n.categoria)}">${esc(n.categoria)}</a>` : ''}
<h1>${esc(n.titulo)}</h1>
${n.subtitulo ? `<p class="linha-fina">${esc(n.subtitulo)}</p>` : ''}
<p class="meta">${autoria ? `${autoria} · ` : ''}<time datetime="${esc(new Date(n.publicada_em).toISOString())}">${esc(fmtDate(n.publicada_em))}</time></p>
</header>
<div class="texto">${renderBlocos(n.blocos)}</div>
</article>`;
  return layout(env, {
    title: n.titulo, desc: n.subtitulo, keywords: n.palavras_chave, path: `/noticia/${n.slug}`, type: 'article', body, categorias,
    image: n.imagem_drive_id ? imgUrl(n.imagem_drive_id, 1200) : '', publishedTime: new Date(n.publicada_em).toISOString(),
    extraHead: `<script type="application/ld+json">${JSON.stringify(ld).replace(/</g, '\\u003c')}</script>`,
  });
}

export function pagePagina(env, { p, categorias }) {
  const body = `<article class="materia"><header><h1>${esc(p.titulo)}</h1></header><div class="texto">${renderBlocos(p.blocos)}</div></article>`;
  return layout(env, { title: p.titulo, path: `/p/${p.slug}`, body, categorias });
}

export function page404(env, categorias = []) {
  return layout(env, { title: 'Página não encontrada', path: '/404', categorias,
    body: `<h1 class="titulo-pagina">Página não encontrada</h1><p><a href="/">Voltar para o início</a></p>` });
}

export function pageManutencao(env) {
  const nome = esc(env.SITE_NAME || 'Se Liga Contador');
  return `<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex"><title>Em manutenção | ${nome}</title><link rel="icon" href="/assets/favicon.svg" type="image/svg+xml"><script src="/assets/site.js"></script><link rel="stylesheet" href="/assets/site.css"></head><body class="manut"><main class="manut-caixa"><div class="manut-icone" aria-hidden="true">🛠</div><p class="manut-marca">${nome}</p><h1>Estamos em manutenção</h1><p>Estamos preparando novidades para você: notícias e conteúdos para contadores e empresários.</p><p>Voltamos em breve. Obrigado pela paciência!</p></main></body></html>`;
}
