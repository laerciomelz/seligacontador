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
  t = t.replace(/\[([^\]]+)\]\((\/[A-Za-z0-9\/_.#-]*)\)/g, (_, txt, url) => `<a href="${url}">${txt}</a>`);
  t = t.replace(/\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)/g, (_, txt, url) => `<a href="${url}" rel="noopener noreferrer" target="_blank">${txt}</a>`);
  t = t.replace(/`([^`]+)`/g, '<code>$1</code>');
  t = t.replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>');
  t = t.replace(/(^|[^*])\*([^*\n]+)\*/g, '$1<em>$2</em>');
  return t;
}

// ---- Tabelas: bloco Markdown com "|" vira imagem (SVG embutido), com a tabela em texto para leitores de tela
const SEP = /^\|?\s*:?-{2,}:?\s*(\|\s*:?-{2,}:?\s*)*\|?$/;
const celulas = (l) => l.trim().replace(/^\|/, '').replace(/\|$/, '').split('|').map((c) => c.trim());
const semMarcas = (t) => t.replace(/\*\*([^*]+)\*\*/g, '$1').replace(/\*([^*]+)\*/g, '$1').replace(/`([^`]+)`/g, '$1').replace(/\[([^\]]+)\]\(https?:[^)]*\)/g, '$1');

function quebra(texto, max) {
  const out = [];
  let atual = '';
  for (const pal of texto.split(/\s+/).filter(Boolean)) {
    if (atual && (atual + ' ' + pal).length > max) { out.push(atual); atual = pal; }
    else atual = atual ? atual + ' ' + pal : pal;
    while (atual.length > max) { out.push(atual.slice(0, max)); atual = atual.slice(max); }
  }
  if (atual) out.push(atual);
  return out.length ? out : [''];
}

// Lê um bloco "| a | b |" e devolve { linhas, alin } (ou null se não for tabela)
export function parseTabela(block) {
  const ls = String(block).split('\n').map((l) => l.trim());
  if (ls.length < 3 || !ls.every((l) => l.startsWith('|')) || !SEP.test(ls[1])) return null;
  const n = celulas(ls[0]).length;
  if (n < 2 || n > 8) return null;
  const alin = celulas(ls[1]).map((c) => (/^:-*:$/.test(c) ? 'middle' : /-:$/.test(c) ? 'end' : 'start'));
  const linhas = [celulas(ls[0]), ...ls.slice(2).map(celulas)].map((r) => Array.from({ length: n }, (_, i) => semMarcas(r[i] ?? '')));
  return { linhas, alin };
}

// Desenha a tabela em SVG. modo 'pagina': usa classes do site.css (tema claro/escuro).
// modo 'arquivo': SVG autônomo (cores fixas), para guardar como imagem no Drive.
export function desenharTabela({ linhas, alin }, modo = 'pagina') {
  const n = alin.length;
  const arq = modo === 'arquivo';
  const W = 760, pad = 12, fs = 15, cw = 8.2, lh = 21, vp = 10;
  const peso = Array.from({ length: n }, (_, i) => Math.min(48, Math.max(8, ...linhas.map((r) => r[i].length))));
  const soma = peso.reduce((a, b) => a + b, 0);
  const larg = peso.map((p) => Math.max(90, (W * p) / soma));
  const k = W / larg.reduce((a, b) => a + b, 0);
  const cols = larg.map((x) => x * k);
  const xs = cols.reduce((a, w, i) => (a.push(i ? a[i - 1] + cols[i - 1] : 0), a), []);
  const fundo = (ri) => (arq ? `fill="${ri === 0 ? '#be185d' : ri % 2 ? '#fdf4f8' : '#ffffff'}"` : `class="${ri === 0 ? 't-h' : ri % 2 ? 't-a' : 't-b'}"`);
  const letra = (ri) => (arq ? `fill="${ri === 0 ? '#ffffff' : '#1e1b3a'}"${ri === 0 ? ' font-weight="700"' : ''}` : `class="${ri === 0 ? 't-th' : 't-td'}"`);
  const traco = arq ? 'stroke="#ebdde6" stroke-width="1"' : 'class="t-l"';
  let y = 0;
  let svg = '';
  linhas.forEach((r, ri) => {
    const q = r.map((c, i) => quebra(c, Math.max(4, Math.floor((cols[i] - 2 * pad) / cw))));
    const h = Math.max(...q.map((x) => x.length)) * lh + 2 * vp;
    svg += `<rect ${fundo(ri)} x="0" y="${y}" width="${W}" height="${h}"/>`;
    q.forEach((ln, i) => {
      const tx = alin[i] === 'middle' ? xs[i] + cols[i] / 2 : alin[i] === 'end' ? xs[i] + cols[i] - pad : xs[i] + pad;
      ln.forEach((t, j) => { svg += `<text ${letra(ri)} x="${tx.toFixed(1)}" y="${(y + vp + lh * (j + 0.75)).toFixed(1)}" text-anchor="${alin[i]}" font-size="${fs}">${esc(t)}</text>`; });
    });
    y += h;
    svg += `<line ${traco} x1="0" y1="${y}" x2="${W}" y2="${y}"/>`;
  });
  return { svg, W, H: y };
}

export const descricaoTabela = (linhas) => `Tabela: ${linhas[0].join(', ')}`.replace(/[\[\]()]/g, '').slice(0, 200);

// SVG completo (arquivo .svg) para enviar ao Drive
export function tabelaArquivoSvg(t) {
  const { svg, W, H } = desenharTabela(t, 'arquivo');
  return `<?xml version="1.0" encoding="UTF-8"?>\n<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" font-family="Inter, Arial, Helvetica, sans-serif"><title>${esc(descricaoTabela(t.linhas))}</title><rect width="${W}" height="${H}" fill="#ffffff"/>${svg}</svg>`;
}

function tabelaHtml(block) {
  const t = parseTabela(block);
  if (!t) return null;
  const { svg, W, H } = desenharTabela(t, 'pagina');
  const { linhas } = t;
  const resumo = descricaoTabela(linhas);
  const txt = `<table class="so-leitor"><thead><tr>${linhas[0].map((c) => `<th>${esc(c)}</th>`).join('')}</tr></thead><tbody>${linhas.slice(1).map((r) => `<tr>${r.map((c) => `<td>${esc(c)}</td>`).join('')}</tr>`).join('')}</tbody></table>`;
  return `<figure class="tabela"><svg class="tabela-svg" viewBox="0 0 ${W} ${H}" role="img" aria-label="${esc(resumo)}" xmlns="http://www.w3.org/2000/svg">${svg}</svg>${txt}</figure>`;
}

export function mdToHtml(src) {
  const blocks = String(src ?? '').replace(/\r\n?/g, '\n').split(/\n{2,}/);
  const out = [];
  for (const b of blocks) {
    const block = b.trim();
    if (!block) continue;
    const tab = block.startsWith('|') ? tabelaHtml(block) : null;
    if (tab) out.push(tab);
    else if (/^#### /.test(block)) out.push(`<h4>${inline(block.slice(5))}</h4>`);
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
// Emblema do projeto (arquivo enviado pelo coordenador): /assets/emblema.png
export const caduceu = (cls = '') => `<img class="${cls}" src="/assets/emblema.png" alt="" width="96" height="104" decoding="async">`;

export function layout(env, { title, desc, path = '/', image, type = 'website', body, categorias = [], extraHead = '', publishedTime, keywords = '' }) {
  const site = env.SITE_URL || '';
  const name = env.SITE_NAME || 'Se Liga Contador';
  const fullTitle = title ? `${title} | ${name}` : `${name} — informação para contadores e empresários`;
  const description = desc || 'Notícias e conteúdos para contadores e empresários.';
  const canonical = site + path;
  const ogImg = image ? site + image : '';
  const atual = (href, pref) => (path === href || (pref && path.startsWith(pref)) ? ' aria-current="page"' : '');
  const nav = `<a href="/"${atual('/')}>Início</a><a href="/noticias"${atual('/noticias', '/noticia')}>Notícias</a><a href="/secoes"${atual('/secoes', '/categoria')}>Seções</a><a href="/autores"${atual('/autores', '/autor')}>Autores</a><a href="/p/2"${atual('/p/2')}>Contábeis Nova Mutum</a><a href="/p/1"${atual('/p/sobre')}>Sobre</a>`;
  const navSecoes = categorias.map((c) => `<a href="/categoria/${encodeURIComponent(c)}">${esc(c)}</a>`).join('');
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
<link rel="icon" href="/assets/favicon-32.png" sizes="32x32" type="image/png"><link rel="icon" href="/assets/favicon-192.png" sizes="192x192" type="image/png"><link rel="apple-touch-icon" href="/assets/apple-touch-icon.png">
<meta property="og:type" content="${type}">
<meta property="og:site_name" content="${esc(name)}">
<meta property="og:title" content="${esc(title || name)}">
<meta property="og:description" content="${esc(description)}">
<meta property="og:url" content="${esc(canonical)}">
${ogImg ? `<meta property="og:image" content="${esc(ogImg)}">` : ''}
${publishedTime ? `<meta property="article:published_time" content="${esc(publishedTime)}">` : ''}
<meta name="twitter:card" content="${ogImg ? 'summary_large_image' : 'summary'}">
<script src="/assets/site.js"></script>
${env.GA_ID ? `<script async src="https://www.googletagmanager.com/gtag/js?id=${esc(env.GA_ID)}"></script><script src="/assets/ga.js" data-id="${esc(env.GA_ID)}"></script>` : ''}
<link rel="stylesheet" href="/assets/site.css">
${extraHead}
</head>
<body>
<header class="topo">
  <div class="wrap topo-in">
    <a class="marca" href="/">${caduceu('marca-ico')}<span class="marca-nome">${esc(name)}</span></a>
    <nav class="menu" aria-label="Principal">${nav}</nav>
    <form class="busca-topo" action="/busca" method="get" role="search"><input type="search" name="q" placeholder="Buscar" aria-label="Buscar no site" maxlength="80"><button type="submit" aria-label="Buscar" title="Buscar"><svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><circle cx="11" cy="11" r="7"/><path d="M20 20l-4-4"/></svg></button></form>
    <a class="entrar" href="/admin" aria-label="Entrar" title="Entrar"><svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><circle cx="12" cy="8" r="4"/><path d="M4 21c0-4.4 3.6-7 8-7s8 2.6 8 7"/></svg></a>
    <button id="tema" class="tema" type="button" aria-label="Alternar tema claro/escuro" title="Alternar tema claro/escuro"><svg class="i-sol" viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/></svg><svg class="i-lua" viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M21 12.8A9 9 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8z"/></svg></button>
  </div>
</header>
<main class="wrap">
${body}
</main>
<footer class="rodape">
  <div class="wrap rodape-cols">
    <div><strong>${esc(name)}</strong><p>Informação para contadores e empresários. Projeto de extensão da UNEMAT.</p></div>
    <div><h3>Navegue</h3><a href="/noticias">Notícias</a><a href="/secoes">Seções</a><a href="/autores">Autores</a><a href="/p/1">Sobre o projeto</a><a href="/rss">RSS</a></div>
    ${navSecoes ? `<div><h3>Seções</h3>${navSecoes}</div>` : ''}
  </div>
  <div class="wrap rodape-copy"><small>© 2017–${new Date().getFullYear()} ${esc(name)} · Laércio Juarez Melz. Todos os direitos reservados.</small></div>
</footer>
</body>
</html>`;
}

function card(n, big = false) {
  const img = n.imagem_drive_id && validDriveId(n.imagem_drive_id)
    ? `<a class="card-img" href="/noticia/${n.id}"><img src="${imgUrl(n.imagem_drive_id, big ? 1200 : 800)}" alt="${esc(n.imagem_legenda || n.titulo)}" loading="${big ? 'eager' : 'lazy'}"></a>`
    : '';
  return `<article class="card${big ? ' card-big' : ''}">
${img}
<div class="card-txt">
${n.categoria ? `<a class="tag" href="/categoria/${encodeURIComponent(n.categoria)}">${esc(n.categoria)}</a>` : ''}
<h2><a href="/noticia/${n.id}">${esc(n.titulo)}</a></h2>
${n.subtitulo ? `<p>${esc(n.subtitulo)}</p>` : ''}
<p class="meta">${n.autoria_texto ? `Por ${esc(n.autoria_texto)} · ` : ''}<time datetime="${esc(new Date(n.publicada_em).toISOString())}">${esc(fmtDate(n.publicada_em))}</time></p>
</div>
</article>`;
}

const chips = (cats, ativa) => (cats.length
  ? `<nav class="chips" aria-label="Seções"><a href="/noticias"${!ativa ? ' aria-current="page"' : ''}>Todas</a>${cats.map((c) => `<a href="/categoria/${encodeURIComponent(c)}"${c === ativa ? ' aria-current="page"' : ''}>${esc(c)}</a>`).join('')}</nav>`
  : '');

const grade = (lista) => `<section class="grade">${lista.map((n) => card(n)).join('')}</section>`;
const plural = (n, um, varios) => `${n} ${n === 1 ? um : varios}`;

export function pageLista(env, { noticias, categorias, categoria, pagina, temMais }) {
  const titulo = categoria || 'Notícias';
  let corpo;
  if (!noticias.length) {
    corpo = `<p class="vazio">Nenhuma notícia publicada ${categoria ? `em “${esc(categoria)}”` : 'ainda'}.</p>`;
  } else {
    const [primeira, ...resto] = noticias;
    corpo = `<section class="grade">${card(primeira, pagina === 1)}${resto.map((n) => card(n)).join('')}</section>
<nav class="paginas">${pagina > 1 ? `<a href="?p=${pagina - 1}">← Mais recentes</a>` : '<span></span>'}${temMais ? `<a href="?p=${pagina + 1}">Mais antigas →</a>` : ''}</nav>`;
  }
  const body = `<h1 class="titulo-pagina">${esc(titulo)}</h1>${chips(categorias, categoria)}${corpo}`;
  const path = categoria ? `/categoria/${encodeURIComponent(categoria)}` : '/noticias';
  return layout(env, { title: titulo, path: pagina > 1 ? `${path}?p=${pagina}` : path, body, categorias,
    desc: categoria ? `Matérias da seção ${categoria}.` : 'Todas as notícias e matérias publicadas.' });
}

const formBusca = (q = '') => `<form class="busca" action="/busca" method="get" role="search"><input type="search" name="q" value="${esc(q)}" placeholder="Buscar por assunto, seção ou autor" aria-label="Buscar no site" maxlength="80"><button class="botao" type="submit">Buscar</button></form>`;

export function pageHome(env, { destaque, recentes, secoes, autores, total, categorias, nuvem = [] }) {
  const hero = `<section class="hero">
${caduceu('hero-emblema')}
<p class="hero-sup">Projeto de extensão · UNEMAT</p>
<h1>Informação para contadores e empresários</h1>
<p class="hero-sub">Matérias sobre contabilidade, gestão e atualidades, escritas pelos estudantes do projeto e revisadas por líderes de equipe.</p>
${formBusca()}
<p class="hero-links"><a class="botao" href="/noticias">Ver todas as notícias</a><a class="botao sec" href="/p/1">Conheça o projeto</a></p>
<p class="hero-links"><a class="botao sec" href="/participar">Quero participar como Creditante</a></p>
</section>`;
  let miolo = '', destaqueHtml = '';
  if (destaque) {
    destaqueHtml = `<section class="bloco-home"><h2 class="secao-titulo">Em destaque</h2>${card(destaque, true)}</section>`;
    if (recentes.length) miolo += `<section class="bloco-home"><h2 class="secao-titulo">Últimas matérias</h2>${grade(recentes)}<p class="ver-mais"><a href="/noticias">Ver todas as notícias →</a></p></section>`;
  } else {
    miolo += '<p class="vazio">Em breve, as primeiras matérias serão publicadas aqui.</p>';
  }
  const temas = [
    ['Gestão financeira', 'Receita, lucro e caixa: entenda a diferença e use os números para decidir.'],
    ['Custos e preço de venda', 'Como formar o preço, o markup e a margem sem perder dinheiro.'],
    ['Reforma Tributária', 'IBS, CBS e o que muda no dia a dia de contadores e empresas.'],
    ['Tecnologia e contabilidade', 'Inteligência artificial e ferramentas que já fazem parte da rotina contábil.'],
    ['Boas práticas gerenciais', 'Rotinas, controles e indicadores como o EBITDA para gerir melhor o negócio.'],
    ['Contabilidade gerencial', 'Informação contábil a serviço de quem toma decisões.'],
  ];
  miolo += `<section class="bloco-home"><h2 class="secao-titulo">O que você encontra aqui</h2><div class="pilares">${temas.map(([t, d]) => `<div class="pilar"><strong>${esc(t)}</strong><span>${esc(d)}</span></div>`).join('')}</div></section>`;
  miolo += `<section class="bloco-home"><h2 class="secao-titulo">Como o conteúdo é feito</h2><ol class="passos">
<li><b>Estudantes escrevem</b><span>As matérias são produzidas por estudantes de Ciências Contábeis participantes do projeto.</span></li>
<li><b>Líderes revisam</b><span>Cada texto passa pela revisão de um líder de equipe antes de seguir.</span></li>
<li><b>Coordenação publica</b><span>A coordenação do projeto aprova e publica, com os créditos de autoria.</span></li>
</ol></section>
<section class="bloco-home chamada"><h2>Contabilidade explicada para quem decide</h2><p>Leia as matérias, assine o RSS ou conheça o projeto de extensão da UNEMAT por trás do site.</p><p><a class="botao" href="/noticias">Ler as notícias</a><a class="botao sec" href="/p/1">Sobre o projeto</a><a class="botao sec" href="/rss">Assinar o RSS</a></p></section>`;
  if (secoes.length) miolo += `<section class="bloco-home"><h2 class="secao-titulo">Seções</h2><div class="secoes">${secoes.map((s) => `<a class="secao-card" href="/categoria/${encodeURIComponent(s.categoria)}"><strong>${esc(s.categoria)}</strong><span>${plural(s.n, 'matéria', 'matérias')}</span></a>`).join('')}</div></section>`;
  if (autores.length) miolo += `<section class="bloco-home"><h2 class="secao-titulo">Quem escreve</h2><div class="chips">${autores.slice(0, 12).map((a) => `<a href="/autor/${a.slug}">${esc(a.nome)} <small>${a.n}</small></a>`).join('')}</div><p class="ver-mais"><a href="/autores">Ver todos os autores →</a></p></section>`;
  const stats = total ? `<ul class="stats"><li><b>${total}</b> ${total === 1 ? 'matéria' : 'matérias'}</li><li><b>${secoes.length}</b> ${secoes.length === 1 ? 'seção' : 'seções'}</li><li><b>${autores.length}</b> ${autores.length === 1 ? 'autor' : 'autores'}</li></ul>` : '';
  const nuvemHtml = nuvem.length ? `<section class="bloco-home"><h2 class="secao-titulo">Palavras mais presentes nas matérias</h2><p class="nuvem">${nuvem.map((w) => `<a class="p${w.nivel}" href="/busca?q=${encodeURIComponent(w.palavra)}" title="Ver matérias com “${esc(w.palavra)}”">${esc(w.palavra)}</a>`).join(' ')}</p></section>` : '';
  return layout(env, { title: '', path: '/', body: hero + destaqueHtml + nuvemHtml + stats + miolo, categorias,
    desc: 'Notícias e conteúdos sobre contabilidade e gestão para contadores e empresários. Projeto de extensão da UNEMAT.' });
}

export function pageRss(env, { categorias }) {
  const feed = `${env.SITE_URL}/rss.xml`, e = encodeURIComponent(feed);
  const corpo = `<h1 class="titulo-pagina">Assine o RSS</h1>
<p>O RSS avisa você de cada matéria nova no seu leitor de notícias, sem precisar abrir o site. Copie o endereço abaixo e cole no leitor de sua preferência, ou use um dos atalhos.</p>
<p><input id="rss-url" type="text" readonly value="${esc(feed)}" style="width:100%;max-width:520px;padding:10px;border:1px solid var(--lin,#ccc);border-radius:8px;font:inherit"></p>
<p><button id="rss-copiar" type="button" class="botao" data-url="${esc(feed)}" style="border:0;cursor:pointer;font:inherit;font-weight:600">Copiar endereço do RSS</button><span id="rss-ok" class="dica" hidden> Copiado!</span></p>
<h2>Abrir direto no leitor</h2>
<p><a class="botao sec" target="_blank" rel="noopener" href="https://feedly.com/i/subscription/feed%2F${e}">Feedly</a><a class="botao sec" target="_blank" rel="noopener" href="https://www.inoreader.com/?add_feed=${e}">Inoreader</a><a class="botao sec" target="_blank" rel="noopener" href="https://newsblur.com/?url=${e}">NewsBlur</a><a class="botao sec" href="${esc(feed)}">Ver o feed (XML)</a></p>
<p class="dica">Dica: no Feedly, Inoreader ou NewsBlur, crie uma conta gratuita e o site passa a aparecer na sua lista de fontes.</p>`;
  return layout(env, { title: 'Assinar o RSS', path: '/rss', body: corpo, categorias, desc: 'Receba as matérias do Se Liga Contador no seu leitor de notícias.' }).replace('</body>', '<script src="/assets/rss.js"></script></body>');
}

export function pageSecoes(env, { secoes, categorias }) {
  const corpo = secoes.length
    ? `<div class="secoes">${secoes.map((s) => `<a class="secao-card" href="/categoria/${encodeURIComponent(s.categoria)}"><strong>${esc(s.categoria)}</strong><span>${plural(s.n, 'matéria', 'matérias')}</span></a>`).join('')}</div>`
    : '<p class="vazio">As seções aparecem aqui quando houver matérias publicadas.</p>';
  return layout(env, { title: 'Seções', path: '/secoes', body: `<h1 class="titulo-pagina">Seções</h1>${corpo}`, categorias, desc: 'Seções temáticas do Se Liga Contador.' });
}

export function pageAutores(env, { autores, categorias }) {
  const corpo = autores.length
    ? `<div class="secoes">${autores.map((a) => `<a class="secao-card" href="/autor/${a.slug}"><strong>${esc(a.nome)}</strong><span>${plural(a.n, 'matéria', 'matérias')}</span></a>`).join('')}</div>`
    : '<p class="vazio">Os autores aparecem aqui quando houver matérias publicadas.</p>';
  return layout(env, { title: 'Autores', path: '/autores', body: `<h1 class="titulo-pagina">Autores</h1><p class="intro">Estudantes do projeto que escrevem as matérias do site.</p>${corpo}`, categorias, desc: 'Autores das matérias do Se Liga Contador.' });
}

export function pageAutor(env, { nome, slug, noticias, categorias, perfil }) {
  const foto = perfil && perfil.foto_drive_id && validDriveId(perfil.foto_drive_id) ? `<img class="autor-foto" src="${imgUrl(perfil.foto_drive_id, 400)}" alt="Foto de ${esc(nome)}" width="120" height="120" loading="lazy">` : '';
  const bio = perfil && perfil.bio ? `<p class="autor-bio">${esc(perfil.bio).replace(/\n/g, '<br>')}</p>` : '';
  const cab = foto || bio ? `<div class="autor-cab"><div class="autor-texto"><h1 class="titulo-pagina">${esc(nome)}</h1>${bio}</div>${foto}</div>` : `<h1 class="titulo-pagina">${esc(nome)}</h1>`;
  const body = `${cab}<p class="intro">${noticias.length ? plural(noticias.length, 'matéria publicada', 'matérias publicadas') + '.' : 'Ainda sem matérias publicadas.'}</p>${noticias.length ? grade(noticias) : ''}<p class="ver-mais"><a href="/autores">← Todos os autores</a></p>`;
  return layout(env, { title: nome, path: `/autor/${slug}`, body, categorias, desc: `Matérias escritas por ${nome}.` });
}

export function pageBusca(env, { termo, noticias, categorias }) {
  let corpo = '';
  if (termo.length >= 2) corpo = noticias.length
    ? `<p class="intro">${plural(noticias.length, 'resultado', 'resultados')} para “${esc(termo)}”.</p>${grade(noticias)}`
    : `<p class="vazio">Nada encontrado para “${esc(termo)}”. Tente outra palavra.</p>`;
  else if (termo) corpo = '<p class="vazio">Digite ao menos 2 letras.</p>';
  const r = layout(env, { title: termo ? `Busca: ${termo}` : 'Buscar', path: '/busca', body: `<h1 class="titulo-pagina">Buscar</h1>${formBusca(termo)}${corpo}`, categorias });
  return r.replace('<head>', '<head>\n<meta name="robots" content="noindex">');
}

const ytValido = (id) => /^[A-Za-z0-9_-]{11}$/.test(id || '');

export function renderBlocos(blocos) {
  return (Array.isArray(blocos) ? blocos : []).map((b) => {
    if (b.tipo === 'texto') return `<div class="bloco-texto">${mdToHtml(b.texto)}</div>`;
    if (b.tipo === 'imagem') {
      const fonteHtml = (f) => { f = String(f || '').trim(); if (!f) return ''; const m = /^https?:\/\/\S+$/i.test(f); return m ? `<small class="fonte">Fonte: <a href="${esc(f)}" target="_blank" rel="noopener nofollow">${esc(f)}</a></small>` : `<small class="fonte">Fonte: ${esc(f)}</small>`; };
      const itens = (b.itens || []).filter((i) => validDriveId(i.drive_id));
      const fig = (i, w) => `<figure><img src="${imgUrl(i.drive_id, w)}" alt="${esc(i.legenda || '')}" loading="lazy">${i.legenda ? `<figcaption>${esc(i.legenda)}</figcaption>` : ''}${fonteHtml(i.fonte)}</figure>`;
      if (itens.length === 1) return `<div class="bloco-imagem">${fig(itens[0], 1200)}</div>`;
      return `<div class="bloco-imagens">${itens.map((i) => fig(i, 800)).join('')}</div>`;
    }
    if (b.tipo === 'video' && ytValido(b.yt))
      return `<figure class="bloco-video"><div class="video"><iframe src="https://www.youtube-nocookie.com/embed/${b.yt}" title="${esc(b.legenda || 'Vídeo')}" loading="lazy" allowfullscreen referrerpolicy="strict-origin-when-cross-origin"></iframe></div>${b.legenda ? `<figcaption>${esc(b.legenda)}</figcaption>` : ''}</figure>`;
    if (b.tipo === 'documento' && validDriveId(b.drive_id))
      return `<p class="bloco-doc"><a class="botao sec" href="https://drive.google.com/file/d/${b.drive_id}/view" target="_blank" rel="noopener noreferrer">${esc(b.titulo || 'Abrir documento')}</a></p>`;
    if (b.tipo === 'citacao') return `<blockquote class="bloco-citacao"><p>${esc(b.texto).replace(/\n/g, '<br>')}</p>${b.autor ? `<cite>${esc(b.autor)}</cite>` : ''}</blockquote>`;
    if (b.tipo === 'tabela' && Array.isArray(b.colunas) && Array.isArray(b.linhas))
      return `<div class="tabela-bloco">${b.titulo ? `<p class="tabela-titulo">${esc(b.titulo)}</p>` : ''}<div class="tabela-rolagem"><table><thead><tr>${b.colunas.map((c) => `<th>${esc(c)}</th>`).join('')}</tr></thead><tbody>${b.linhas.map((l) => `<tr>${b.colunas.map((_, i) => `<td>${esc(l[i] || '')}</td>`).join('')}</tr>`).join('')}</tbody></table></div></div>`;
    if (b.tipo === 'numeros')
      return `<div class="numeros">${(b.itens || []).filter((i) => i && i.valor && i.rotulo).map((i) => `<div class="numero"><b>${esc(i.valor)}</b><span>${esc(i.rotulo)}</span></div>`).join('')}</div>`;
    if (b.tipo === 'estatisticas' && b.dados) {
      const fmtN = (v) => (Number.isInteger(v) ? String(v) : v.toLocaleString('pt-BR', { maximumFractionDigits: 1 }));
      const d = b.dados;
      return `<div class="estatisticas">${d.itens.map((i) => {
        const dif = i.anterior > 0 ? Math.round(((i.atual - i.anterior) / i.anterior) * 100) : null;
        const comp = dif === null ? `<span class="est-neutro">sem base no semestre anterior</span>` : `<span class="${dif >= 0 ? 'est-sobe' : 'est-desce'}">${dif >= 0 ? '▲' : '▼'} ${Math.abs(dif)}% sobre ${esc(d.anterior)}</span>`;
        return `<div class="est-card"><span class="est-rot">${esc(i.rotulo)}</span><b>${fmtN(i.total)}</b><span class="est-sub">${esc(d.semestre)}: ${fmtN(i.atual)} · ${esc(d.anterior)}: ${fmtN(i.anterior)}</span>${comp}</div>`;
      }).join('')}</div>`;
    }
    if (b.tipo === 'organograma' && Array.isArray(b.dados)) {
      const rows = b.dados, porId = new Map(rows.map((x) => [x.id, x]));
      const no = (x) => !!(x && x.funcao);
      const filhos = (x) => rows.filter((y) => y.lider_id === x.id);
      const nomeOrg = (x) => (x.slug ? `<a href="/autor/${esc(x.slug)}" title="Ver as matérias de ${esc(x.nome)}">${esc(x.nome)}</a>` : esc(x.nome));
      const caixa = (x) => {
        const equipe = filhos(x).filter((y) => !no(y));
        return `<div class="org-no"><div class="org-cx"><b>${esc(x.funcao)}</b>${x.tema ? `<i>${esc(x.tema)}</i>` : ''}<span>${nomeOrg(x)}</span></div>${equipe.length ? `<div class="equipe">${equipe.map((y) => `<div class="membro">${nomeOrg(y)}</div>`).join('')}</div>` : ''}</div>`;
      };
      const arvore = (lista) => `<ul>${lista.map((x) => { const f = filhos(x).filter(no); return `<li>${caixa(x)}${f.length ? arvore(f) : ''}</li>`; }).join('')}</ul>`;
      const raizes = rows.filter((x) => no(x) && !no(porId.get(x.lider_id)));
      return raizes.length ? `<div class="org">${arvore(raizes)}</div>` : '';
    }
    if (b.tipo === 'linha_tempo')
      return `<ol class="linha-tempo">${(b.itens || []).filter((i) => i && i.quando).map((i) => `<li><span class="lt-quando">${esc(i.quando)}</span>${i.titulo ? `<strong>${esc(i.titulo)}</strong>` : ''}${i.texto ? `<p>${esc(i.texto)}</p>` : ''}</li>`).join('')}</ol>`;
    if (b.tipo === 'sanfona')
      return `<div class="sanfona">${(b.itens || []).filter((i) => i && i.titulo && i.texto).map((i) => `<details${i.aberto ? ' open' : ''}><summary>${esc(i.titulo)}</summary><div class="bloco-texto">${mdToHtml(i.texto)}</div></details>`).join('')}</div>`;
    if (b.tipo === 'cartoes') {
      const ok = (l) => /^\/p\/\d+$/.test(l) || /^https?:\/\//i.test(l);
      const its = (b.itens || []).filter((i) => i && i.titulo && ok(i.link || ''));
      return `<div class="cartoes">${its.map((i) => `<a class="cartao" href="${esc(i.link)}"${i.link.startsWith('/') ? '' : ' target="_blank" rel="noopener noreferrer"'}><strong>${esc(i.titulo)}</strong><span>${esc(i.resumo || '')}</span><em>Abrir →</em></a>`).join('')}</div>`;
    }
    if (b.tipo === 'botao' && /^https?:\/\//i.test(b.url || ''))
      return `<p class="bloco-botao"><a class="botao" href="${esc(b.url)}" target="_blank" rel="noopener noreferrer">${esc(b.rotulo || 'Saiba mais')}</a></p>`;
    return '';
  }).join('\n');
}

export const AVISO_PADRAO = 'Os artigos e opiniões publicados no portal Se Liga Contador são de inteira responsabilidade de seus respectivos autores e refletem seus pontos de vista pessoais e acadêmicos. O conteúdo não expressa, necessariamente, a posição oficial do projeto de extensão ou as diretrizes institucionais da Universidade do Estado de Mato Grosso (UNEMAT).';
function blocoAviso(env) {
  const t = String(env.AVISO_NOTICIAS !== undefined ? env.AVISO_NOTICIAS : AVISO_PADRAO).trim();
  return t ? `<aside class="aviso-materia" aria-label="Aviso"><p><strong>Aviso:</strong> ${esc(t).replace(/\n+/g, '<br>')}</p></aside>` : '';
}

function blocoAvaliacao(n, aval = {}, aviso = '') {
  const total = aval.total || 0, media = aval.media || 0;
  const cheia = Math.round(media);
  const resumo = total ? `Nota média <b>${media.toFixed(1).replace('.', ',')}</b> de 5 · ${plural(total, 'avaliação', 'avaliações')}` : 'Seja o primeiro a avaliar esta matéria.';
  const botoes = [1, 2, 3, 4, 5].map((i) => `<button type="submit" name="nota" value="${i}" class="estrela${i <= cheia ? ' cheia' : ''}" aria-label="${i} ${i === 1 ? 'estrela' : 'estrelas'}" title="${i} ${i === 1 ? 'estrela' : 'estrelas'}">★</button>`).join('');
  return `<section class="avaliacao" id="avaliar"><h2>O que você achou desta matéria?</h2>
<form method="post" action="/avaliar/${n.id}" class="estrelas">${botoes}</form>
<p class="resumo-nota">${resumo}</p>${aviso ? `<p class="aviso-nota" role="status">${esc(aviso)}</p>` : ''}</section>`;
}

import { textoUsoIA } from './ia.js';
export function pageNoticia(env, { n, categorias, aval, aviso }) {
  const autoria = [n.autoria_texto ? `Texto: ${esc(n.autoria_texto)}` : '', n.autoria_fotos ? `Fotos: ${esc(n.autoria_fotos)}` : ''].filter(Boolean).join(' · ');
  const ld = {
    '@context': 'https://schema.org', '@type': 'NewsArticle', headline: n.titulo,
    datePublished: new Date(n.publicada_em).toISOString(), dateModified: new Date(n.atualizado_em).toISOString(),
    author: n.autoria_texto ? { '@type': 'Person', name: n.autoria_texto } : undefined,
    image: n.imagem_drive_id ? [env.SITE_URL + imgUrl(n.imagem_drive_id, 1600)] : undefined,
    mainEntityOfPage: `${env.SITE_URL}/noticia/${n.id}`,
  };
  const body = `<article class="materia">
<header>
${n.categoria ? `<a class="tag" href="/categoria/${encodeURIComponent(n.categoria)}">${esc(n.categoria)}</a>` : ''}
<h1>${esc(n.titulo)}</h1>
${n.subtitulo ? `<p class="linha-fina">${esc(n.subtitulo)}</p>` : ''}
<p class="meta">${autoria ? `${autoria} · ` : ''}<time datetime="${esc(new Date(n.publicada_em).toISOString())}">${esc(fmtDate(n.publicada_em))}</time></p>
</header>
<div class="texto">${renderBlocos(n.blocos)}</div>
${textoUsoIA(n.uso_ia) ? `<aside class="decl-ia"><b>Declaração de uso de IA</b><p>${esc(textoUsoIA(n.uso_ia))}</p></aside>` : ''}
</article>
${blocoAvaliacao(n, aval, aviso)}
${blocoAviso(env)}`;
  return layout(env, {
    title: n.titulo, desc: n.subtitulo, keywords: n.palavras_chave, path: `/noticia/${n.id}`, type: 'article', body, categorias,
    image: n.imagem_drive_id ? imgUrl(n.imagem_drive_id, 1200) : '', publishedTime: new Date(n.publicada_em).toISOString(),
    extraHead: `<script type="application/ld+json">${JSON.stringify(ld).replace(/</g, '\\u003c')}</script>`,
  });
}

export function pagePagina(env, { p, categorias }) {
  const body = `<article class="materia"><header><h1>${esc(p.titulo)}</h1></header><div class="texto">${renderBlocos(p.blocos)}</div></article>`;
  return layout(env, { title: p.titulo, path: `/p/${p.id}`, body, categorias });
}

export function page404(env, categorias = []) {
  return layout(env, { title: 'Página não encontrada', path: '/404', categorias,
    body: `<h1 class="titulo-pagina">Página não encontrada</h1><p><a href="/">Voltar para o início</a></p>` });
}

export function pageParticipar(env, { categorias, secoes = [] }) {
  const body = `<h1 class="titulo-pagina">Quero participar como Creditante</h1>
<section class="info-pre"><h2>O objetivo do projeto</h2>
<p>O Se Liga Contador é um projeto de extensão da UNEMAT (Ciências Contábeis, Nova Mutum) que leva informação de qualidade sobre contabilidade e gestão a contadores e empresários. Os estudantes escrevem as matérias, líderes de equipe revisam e a coordenação publica, e o estudante cumpre horas de extensão com a produção de conteúdo real.</p>
<h2>Como funcionam a metodologia e a creditação</h2>
<ol class="fluxo-pre" aria-label="Fluxograma do processo">
<li class="fp-caixa"><b>1. Pré-inscrição</b><span>Você envia o histórico escolar e os seus dados.</span></li>
<li class="fp-caixa"><b>2. Seleção</b><span>Havendo mais interessados do que vagas, a seleção considera o CRA.</span></li>
<li class="fp-caixa"><b>3. Equipe e meta</b><span>Aceito, você passa a Creditante, entra em uma equipe com um líder e recebe a meta: as horas de extensão pendentes no histórico, convertidas em número de matérias.</span></li>
<li class="fp-caixa"><b>4. Escrita</b><span>Você escreve a matéria em uma seção do seu interesse. Ela começa como rascunho e, ao enviar, você declara se usou inteligência artificial.</span></li>
<li class="fp-decisao"><b>5. O líder revisa</b><span>A matéria está correta?</span></li>
<li class="fp-ramos"><span class="fp-nao">Não: volta para você com pedidos de ajuste (passo 4)</span><span class="fp-sim">Sim: aprovada</span></li>
<li class="fp-caixa"><b>6. Publicação</b><span>A coordenação publica a matéria com o seu nome como autor.</span></li>
<li class="fp-caixa fp-fim"><b>7. Horas creditadas</b><span>As horas de extensão são creditadas a você quando a matéria é publicada, no valor definido pela coordenação para cada matéria.</span></li>
</ol>
<p class="dica">Depois de aceito, envie o histórico atualizado pelo seu perfil para recalcular a sua meta.</p></section>
<form id="pre" class="form-pre" novalidate>
<fieldset><legend>1. Histórico escolar</legend>
<p class="dica">No SIGAA, emita o <b>Histórico Escolar</b> em PDF e escolha o arquivo abaixo. Ele é lido no seu navegador: o PDF não é enviado ao site, só os dados listados abaixo.</p>
<div class="envio-arq"><label class="botao" for="hist">Escolher o PDF do histórico</label><input type="file" id="hist" class="arq-oculto" accept="application/pdf,.pdf"><span id="arqnome" class="arq-nome">Nenhum arquivo escolhido</span></div>
<dl id="lido" class="lido oculto"></dl>
</fieldset>
<fieldset id="acesso" disabled><legend>2. Seu acesso e suas áreas de interesse</legend>
<div class="campo"><label>E-mail de acesso<input type="email" id="email" autocomplete="username" maxlength="200" required></label><p class="fin"><b>Para que usamos:</b> entrar no painel do site. Sigiloso.</p></div>
<div class="campo"><label>Senha <small>(mínimo de 10 caracteres)</small><input type="password" id="senha" autocomplete="new-password" minlength="10" required></label><p class="fin"><b>Para que usamos:</b> proteger o seu acesso. É guardada de forma criptografada, e ninguém consegue lê-la.</p></div>
<div class="campo"><label>Repita a senha<input type="password" id="senha2" autocomplete="new-password" required></label></div>
<div class="campo"><label>WhatsApp com DDD<input type="tel" id="celular" autocomplete="tel" inputmode="tel" placeholder="(65) 99999-9999" required></label><p class="fin"><b>Para que usamos:</b> comunicação do projeto. Sigiloso.</p></div>
<div class="bloco-rank"><p><b>Ordene as áreas por preferência</b></p>
<p class="dica">As áreas aparecem em ordem aleatória. Arraste cada caixa (ou use as setas) até a ordem que você deseja: a primeira é a área em que você mais quer publicar, e a última é a que menos quer. <b>Para que usamos:</b> formar as equipes e planejar as próximas seções do site. Sigiloso.</p>
<ol id="rank" class="rank" data-areas="${esc(JSON.stringify(secoes))}" aria-label="Áreas em ordem de preferência"></ol>
<label class="aceite"><input type="checkbox" id="rankok"> Confirmo que esta é a minha ordem de preferência.</label></div>
</fieldset>
<fieldset><legend>3. Sigilo dos seus dados</legend>
<p class="sigilo"><b>Sigilo:</b> todos os dados pedidos neste formulário, exceto o nome nas notícias publicadas, são sigilosos. Só a coordenação do projeto e você mesmo (no seu perfil) têm acesso. Eles não são publicados nem compartilhados.</p>
</fieldset>
<fieldset><legend>4. Responsabilidade individual pelo conteúdo</legend>
<ul class="finalidades">
<li>Você é o autor e responde <b>individualmente</b> pelo que escreve e envia: correção, veracidade e originalidade.</li>
<li>Não copie textos de terceiros. Cite as fontes de dados, legislação e normas em que se baseou.</li>
<li>Declare o uso de inteligência artificial e confira tudo o que ela produzir. A responsabilidade pelo conteúdo é sua, não da ferramenta.</li>
<li>Use somente imagens, tabelas e dados que você tem direito de usar.</li>
<li>Seu nome aparece como autor das matérias publicadas. As matérias são informativas e não substituem a orientação de um profissional.</li>
<li>Matérias com problemas podem ser devolvidas para ajuste ou retiradas do site pela coordenação.</li>
</ul>
<label class="aceite"><input type="checkbox" id="resp"> Li e assumo a responsabilidade individual pelos conteúdos que eu produzir para o projeto.</label>
<label class="aceite"><input type="checkbox" id="aceite"> Autorizo o uso dos meus dados para as finalidades descritas acima.</label>
<button class="botao" type="submit" id="enviar">Enviar pré-inscrição</button>
</fieldset>
<p id="msg" class="msg-pre" role="alert"></p>
</form>
<p class="dica">Já tem cadastro? <a href="/admin">Entre no painel</a>. Depois da pré-inscrição você acessa apenas o seu perfil.</p>
<script src="/assets/historico.js"></script><script src="/assets/participar.js"></script>`;
  return layout(env, { title: 'Quero participar como Creditante', path: '/participar', body, categorias, desc: 'Pré-inscrição de estudantes de Ciências Contábeis da UNEMAT como Creditantes do projeto Se Liga Contador.' });
}

export function pageManutencao(env) {
  const nome = esc(env.SITE_NAME || 'Se Liga Contador');
  return `<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex"><title>Em manutenção | ${nome}</title><link rel="icon" href="/assets/favicon-32.png" sizes="32x32" type="image/png"><link rel="icon" href="/assets/favicon-192.png" sizes="192x192" type="image/png"><link rel="apple-touch-icon" href="/assets/apple-touch-icon.png"><script src="/assets/site.js"></script><link rel="stylesheet" href="/assets/site.css"></head><body class="manut"><main class="manut-caixa"><div class="manut-icone" aria-hidden="true">🛠</div><p class="manut-marca">${nome}</p><h1>Estamos em manutenção</h1><p>Estamos preparando novidades para você: notícias e conteúdos para contadores e empresários.</p><p>Voltamos em breve. Obrigado pela paciência!</p></main></body></html>`;
}
