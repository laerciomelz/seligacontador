import { comSlugs } from './autores.js';
import { estatisticas } from './estatisticas.js';
import { organogramaPublico } from './organograma.js';
import { nuvemDe } from './nuvem.js';
import { neon } from '@neondatabase/serverless';
import { driveConfigurado, baixarArquivo } from './drive.js';
import { esc, validDriveId, pageLista, pageHome, pageSecoes, pageRss, pageAutores, pageAutor, pageBusca, pageParticipar, pageNoticia, pagePagina, page404, pageManutencao } from './render.js';
import { api } from './api.js';
import { usuarioAtual, temPerfil } from './auth.js';

const POR_PAGINA = 12;
const LARGURAS = [400, 800, 1200, 1600];
const BOT = /bot|crawl|spider|slurp|preview|facebookexternalhit|monitor|curl|wget|headless|uptime/i;

const GOOGLE = 'https://www.googletagmanager.com https://*.google-analytics.com https://*.analytics.google.com';
const CSP_ADMIN = "default-src 'self'; img-src 'self' data:; style-src 'self'; script-src 'self'; frame-src https://www.youtube-nocookie.com; base-uri 'none'; form-action 'self'; frame-ancestors 'none'";
const CSP = `default-src 'self'; img-src 'self' data: ${GOOGLE}; style-src 'self'; script-src 'self' https://www.googletagmanager.com; connect-src 'self' ${GOOGLE}; frame-src https://www.youtube-nocookie.com; base-uri 'none'; form-action 'self'; frame-ancestors 'none'`;

const html = (body, status = 200, cache = 'public, max-age=60, s-maxage=300', extra = {}) =>
  new Response(body, { status, headers: { 'content-type': 'text/html; charset=utf-8', 'cache-control': cache, 'content-security-policy': CSP, 'x-content-type-options': 'nosniff', 'referrer-policy': 'strict-origin-when-cross-origin', ...extra } });

const xml = (body, tipo = 'application/xml') => new Response(body, { headers: { 'content-type': tipo + '; charset=utf-8', 'cache-control': 'public, max-age=300' } });

function db(env) {
  const sql = neon(env.NEON_URL);
  return (text, params = []) => sql.query(text, params);
}

async function categorias(q) {
  const r = await q(`select distinct categoria from noticias where status = 'publicada' and publicada_em <= now() and categoria is not null and categoria <> '' order by categoria`);
  return r.map((x) => x.categoria);
}

// Avaliação dos leitores (1 a 5 estrelas): 1 voto por visitante e matéria, que pode ser alterado.
// O visitante é um código embaralhado (hash com sal secreto) de IP + navegador; o IP em si não é guardado.
async function avaliar(env, request, url, q, nid) {
  const origem = request.headers.get('origin');
  if (origem) { try { if (new URL(origem).host !== url.host) return new Response('Origem não permitida', { status: 403 }); } catch (e) { return new Response('Origem inválida', { status: 403 }); } }
  const volta = (qs) => new Response(null, { status: 303, headers: { location: `/noticia/${nid}${qs}#avaliar`, 'cache-control': 'no-store' } });
  let nota = 0;
  try { nota = parseInt((await request.formData()).get('nota'), 10); } catch (e) { /* formulário inválido */ }
  if (!(nota >= 1 && nota <= 5)) return volta('');
  const [n] = await q(`select id from noticias where id = $1 and status = 'publicada' and publicada_em <= now()`, [nid]);
  if (!n) return new Response('Not found', { status: 404 });
  let [s] = await q(`select valor from configuracoes where chave = 'salt_avaliacao'`);
  if (!s) {
    await q(`insert into configuracoes (chave, valor) values ('salt_avaliacao', $1) on conflict do nothing`, [crypto.randomUUID() + crypto.randomUUID()]);
    [s] = await q(`select valor from configuracoes where chave = 'salt_avaliacao'`);
  }
  const bruto = new TextEncoder().encode(`${s.valor}|${request.headers.get('cf-connecting-ip') || ''}|${request.headers.get('user-agent') || ''}`);
  const visitante = [...new Uint8Array(await crypto.subtle.digest('SHA-256', bruto))].map((b) => b.toString(16).padStart(2, '0')).join('').slice(0, 40);
  await q(`insert into avaliacoes (noticia_id, visitante, nota) values ($1, $2, $3) on conflict (noticia_id, visitante) do update set nota = excluded.nota, atualizado_em = now()`, [nid, visitante, nota]);
  return volta('?avaliou=1');
}

function registrar(ctx, q, request, caminho) {
  if (request.method !== 'GET' || BOT.test(request.headers.get('user-agent') || '')) return;
  ctx.waitUntil(q('insert into visualizacoes (caminho) values ($1)', [caminho.slice(0, 300)]).catch(() => {}));
}

// Imagens do Google Drive (o arquivo precisa estar compartilhado como "qualquer pessoa com o link")
async function imagemDrive(env, ctx, id, url) {
  if (!validDriveId(id)) return new Response('Not found', { status: 404 });
  const w0 = parseInt(url.searchParams.get('w') || '800', 10);
  const w = LARGURAS.find((x) => x >= w0) || 1600;
  const cache = caches.default;
  const chave = new Request(`${url.origin}/img/${id}?w=${w}`);
  const hit = await cache.match(chave);
  if (hit) return hit;

  let up = await fetch(`https://drive.google.com/thumbnail?id=${id}&sz=w${w}`, { redirect: 'follow' });
  let tipo = up.headers.get('content-type') || '';
  if ((!up.ok || !tipo.startsWith('image/')) && env.GOOGLE_API_KEY) {
    up = await fetch(`https://www.googleapis.com/drive/v3/files/${id}?alt=media&key=${encodeURIComponent(env.GOOGLE_API_KEY)}`);
    tipo = up.headers.get('content-type') || '';
  }
  // SVG (tabelas enviadas pelo painel): a miniatura do Drive nem sempre existe; lê o arquivo com a conta de serviço
  if ((!up.ok || !tipo.startsWith('image/')) && driveConfigurado(env)) {
    try { up = await baixarArquivo(env, id); tipo = up.headers.get('content-type') || ''; } catch { /* segue para o erro abaixo */ }
  }
  if (!up.ok || !tipo.startsWith('image/'))
    return new Response('Imagem indisponível (confira se o arquivo do Drive está compartilhado por link)', { status: 404, headers: { 'cache-control': 'public, max-age=60' } });
  const resp = new Response(up.body, { status: 200, headers: { 'content-type': tipo, 'cache-control': 'public, max-age=86400, s-maxage=604800', 'x-content-type-options': 'nosniff', ...(tipo.startsWith('image/svg') ? { 'content-security-policy': "default-src 'none'; style-src 'unsafe-inline'; sandbox" } : {}) } });
  ctx.waitUntil(cache.put(chave, resp.clone()));
  return resp;
}

function rss(env, itens) {
  const site = env.SITE_URL;
  const itensValidos = itens.filter((n) => n.publicada_em && !isNaN(new Date(n.publicada_em)));
  const ultima = itensValidos.length ? new Date(itensValidos[0].publicada_em).toUTCString() : new Date().toUTCString();
  return `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0" xmlns:atom="http://www.w3.org/2005/Atom"><channel><title>${esc(env.SITE_NAME)}</title><link>${esc(site)}</link><atom:link href="${esc(site)}/rss.xml" rel="self" type="application/rss+xml"/><description>Notícias para contadores e empresários</description><language>pt-BR</language><lastBuildDate>${ultima}</lastBuildDate>
${itensValidos.map((n) => `<item><title>${esc(n.titulo)}</title><link>${esc(site)}/noticia/${n.id}</link><guid isPermaLink="true">${esc(site)}/noticia/${n.id}</guid><pubDate>${new Date(n.publicada_em).toUTCString()}</pubDate><description>${esc(n.subtitulo || '')}</description></item>`).join('\n')}
</channel></rss>`;
}

function sitemap(env, noticias, paginas, cats, autores = []) {
  const site = env.SITE_URL;
  const u = (loc, mod) => `<url><loc>${esc(site + loc)}</loc>${mod ? `<lastmod>${new Date(mod).toISOString()}</lastmod>` : ''}</url>`;
  return `<?xml version="1.0" encoding="UTF-8"?><urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">${u('/')}${u('/noticias')}${u('/secoes')}${u('/autores')}${autores.map((a) => u(`/autor/${a}`)).join('')}${cats.map((c) => u(`/categoria/${encodeURIComponent(c)}`)).join('')}${noticias.map((n) => u(`/noticia/${n.id}`, n.atualizado_em)).join('')}${paginas.map((p) => u(`/p/${p.id}`, p.atualizado_em)).join('')}</urlset>`;
}

const cacheNuvem = { v: null, t: 0 };

export default {
  async fetch(request, env, ctx) {
    const url = new URL(request.url);
    const { pathname } = url;

    if (url.hostname.startsWith('www.')) {
      url.hostname = url.hostname.slice(4);
      return Response.redirect(url.toString(), 301);
    }

    try {
      if (pathname.startsWith('/assets/')) return env.ASSETS.fetch(request);

      if (pathname === '/admin' || pathname === '/admin/') {
        const r = await env.ASSETS.fetch(new Request(new URL('/admin/', url), request));
        const h = new Headers(r.headers);
        h.set('x-robots-tag', 'noindex'); h.set('content-security-policy', CSP_ADMIN); h.set('cache-control', 'no-store');
        return new Response(r.body, { status: r.status, headers: h });
      }

      const q = db(env);

      if (pathname.startsWith('/api/admin')) return await api(request, env, url, q);

      // Pré-visualização de rascunhos (exige login)
      const mp = pathname.match(/^\/admin-preview\/(noticia|pagina)\/(\d+)$/);
      if (mp) {
        const u = await usuarioAtual(request, q);
        if (!u) return new Response('Não autorizado', { status: 401 });
        const cats = await categorias(q);
        const noindex = { 'x-robots-tag': 'noindex' };
        if (mp[1] === 'noticia') {
          const [n] = await q('select * from noticias where id = $1', [mp[2]]);
          if (!n) return html(page404(env, cats), 404, 'no-store', noindex);
          if (!(temPerfil(u, 'Imprensa') || n.criado_por === u.id || (u.perfis.includes('Líder') && ['enviada', 'aprovada'].includes(n.status)))) return new Response('Sem acesso', { status: 403 });
          n.publicada_em = n.publicada_em || new Date();
          return html(pageNoticia(env, { n, categorias: cats }), 200, 'no-store', noindex);
        }
        if (!temPerfil(u, 'Publicações')) return new Response('Sem acesso', { status: 403 });
        const [p] = await q('select * from paginas where id = $1', [mp[2]]);
        if (!p) return html(page404(env, cats), 404, 'no-store', noindex);
        return html(pagePagina(env, { p, categorias: cats }), 200, 'no-store', noindex);
      }

      const ma0 = pathname.match(/^\/avaliar\/(\d+)$/);
      if (ma0 && request.method === 'POST') return avaliar(env, request, url, q, parseInt(ma0[1], 10));

      if (request.method !== 'GET' && request.method !== 'HEAD') return new Response('Método não permitido', { status: 405 });

      let manut = env.MANUTENCAO === '1';
      try {
        for (const c of await q(`select chave, valor from configuracoes where chave in ('manutencao', 'ga_id', 'aviso_noticias')`)) {
          if (c.chave === 'manutencao') manut = c.valor === '1';
          if (c.chave === 'aviso_noticias') env = { ...env, AVISO_NOTICIAS: c.valor };
          if (c.chave === 'ga_id' && /^G-[A-Z0-9]{4,14}$/.test(c.valor)) env = { ...env, GA_ID: c.valor }; // Google Analytics (opcional)
        }
      } catch (e) { /* mantém o valor padrão */ }
      if (manut && pathname !== '/robots.txt')
        return new Response(pageManutencao(env), { status: 503, headers: { 'content-type': 'text/html; charset=utf-8', 'retry-after': '3600', 'cache-control': 'no-store', 'content-security-policy': CSP } });

      const mi = pathname.match(/^\/img\/([^/]+)$/);
      if (mi) return await imagemDrive(env, ctx, decodeURIComponent(mi[1]), url);

      if (pathname === '/robots.txt')
        return new Response(`User-agent: *\nDisallow: /admin\nDisallow: /admin-preview\nDisallow: /api/\nDisallow: /busca\nSitemap: ${env.SITE_URL}/sitemap.xml\n`, { headers: { 'content-type': 'text/plain; charset=utf-8' } });

      const pub = `status = 'publicada' and publicada_em <= now()`;

      if (pathname === '/rss.xml') return xml(rss(env, await q(`select id, slug, titulo, subtitulo, publicada_em from noticias where ${pub} order by publicada_em desc limit 30`)), 'application/rss+xml');
      if (pathname === '/sitemap.xml') {
        const [ns, ps, cs, as] = await Promise.all([
          q(`select id, slug, atualizado_em from noticias where ${pub} order by publicada_em desc limit 5000`),
          q(`select id, slug, atualizado_em from paginas where status = 'publicada' limit 5000`),
          categorias(q),
          q(`select distinct trim(a) autoria_texto from noticias, regexp_split_to_table(autoria_texto, '\\s*;\\s*') a where ${pub} and trim(a) <> ''`),
        ]);
        return xml(sitemap(env, ns, ps, cs, (await comSlugs(q, as.map((x) => ({ nome: x.autoria_texto })))).map((x) => x.slug)));
      }

      const cats = await categorias(q);

      if (pathname === '/participar') return html(pageParticipar(env, { categorias: cats, secoes: (await q('select nome from categorias order by nome')).map((x) => x.nome) }), 200, 'public, max-age=60');

      const CAMPOS = 'id, slug, titulo, subtitulo, categoria, autoria_texto, imagem_drive_id, imagem_legenda, publicada_em, destaque';

      if (pathname === '/') {
        const [dest] = await q(`select ${CAMPOS} from noticias where ${pub} order by destaque desc, publicada_em desc limit 1`);
        const [recentes, secoes, autores0, [{ n: total }]] = await Promise.all([
          q(`select ${CAMPOS} from noticias where ${pub} and ($1::int is null or id <> $1) order by publicada_em desc limit 6`, [dest ? dest.id : null]),
          q(`select categoria, count(*)::int n from noticias where ${pub} and coalesce(categoria,'') <> '' group by 1 order by n desc, 1`),
          q(`select trim(a) nome, count(*)::int n from noticias, regexp_split_to_table(autoria_texto, '\\s*;\\s*') a where ${pub} and trim(a) <> '' group by 1 order by n desc, 1`),
          q(`select count(*)::int n from noticias where ${pub}`),
        ]);
        const autores = await comSlugs(q, autores0);
        let nuvem = cacheNuvem.v;
        if (!nuvem || Date.now() - cacheNuvem.t > 600000) {
          nuvem = nuvemDe(await q(`select titulo, subtitulo, palavras_chave, blocos from noticias where ${pub} limit 300`));
          cacheNuvem.v = nuvem; cacheNuvem.t = Date.now();
        }
        registrar(ctx, q, request, '/');
        return html(pageHome(env, { destaque: dest, recentes, secoes, autores, total, categorias: cats, nuvem }));
      }

      if (pathname === '/rss') return html(pageRss(env, { categorias: cats }));

      if (pathname === '/secoes') {
        const secoes = await q(`select categoria, count(*)::int n from noticias where ${pub} and coalesce(categoria,'') <> '' group by 1 order by 1`);
        return html(pageSecoes(env, { secoes, categorias: cats }));
      }

      if (pathname === '/autores') {
        const autores = await comSlugs(q, await q(`select trim(a) nome, count(*)::int n from noticias, regexp_split_to_table(autoria_texto, '\\s*;\\s*') a where ${pub} and trim(a) <> '' group by 1 order by 1`));
        return html(pageAutores(env, { autores, categorias: cats }));
      }

      const ma = pathname.match(/^\/autor\/([^/]+)$/);
      if (ma) {
        const param = decodeURIComponent(ma[1]);
        const todos = await comSlugs(q, await q(`select distinct trim(a) nome from noticias, regexp_split_to_table(autoria_texto, '\\s*;\\s*') a where ${pub} and trim(a) <> ''`));
        let achado = todos.find((a) => a.slug === param) || todos.find((a) => a.nome === param);
        if (!achado) {
          // quem aparece no organograma tem página mesmo sem matéria publicada
          const org = await q(`select nome from usuarios where ativo and (funcao is not null or (lider_id is not null and not (perfis = array['Professor']::text[])))`);
          achado = (await comSlugs(q, org)).find((a) => a.slug === param);
          if (!achado) return html(page404(env, cats), 404);
          const [perfil0] = await q(`select bio, foto_drive_id from usuarios where ativo and lower(nome) = lower($1) limit 1`, [achado.nome]);
          registrar(ctx, q, request, pathname);
          return html(pageAutor(env, { nome: achado.nome, slug: achado.slug, noticias: [], categorias: cats, perfil: perfil0 }));
        }
        if (achado.slug !== param) return Response.redirect(`${url.origin}/autor/${achado.slug}`, 301);
        const nome = achado.nome;
        const lista = await q(`select ${CAMPOS} from noticias where ${pub} and $1 = any(array(select trim(x) from regexp_split_to_table(coalesce(autoria_texto,''), '\\s*;\\s*') x)) order by publicada_em desc limit 60`, [nome]);
        if (!lista.length) return html(page404(env, cats), 404);
        registrar(ctx, q, request, pathname);
        const [perfil] = await q(`select bio, foto_drive_id from usuarios where ativo and lower(nome) = lower($1) limit 1`, [nome]);
        return html(pageAutor(env, { nome, slug: achado.slug, noticias: lista, categorias: cats, perfil }));
      }

      if (pathname === '/busca') {
        const termo = (url.searchParams.get('q') || '').trim().slice(0, 80);
        let lista = [];
        if (termo.length >= 2) {
          const pad = '%' + termo.replace(/[\\%_]/g, (m) => '\\' + m) + '%';
          lista = await q(
            `select ${CAMPOS} from noticias where ${pub} and (titulo ilike $1 or coalesce(subtitulo,'') ilike $1 or coalesce(palavras_chave,'') ilike $1
             or coalesce(autoria_texto,'') ilike $1 or coalesce(categoria,'') ilike $1 or blocos::text ilike $1) order by publicada_em desc limit 30`, [pad]);
        }
        return html(pageBusca(env, { termo, noticias: lista, categorias: cats }), 200, 'public, max-age=0, s-maxage=60');
      }

      if (pathname === '/noticias' || /^\/categoria\/[^/]+$/.test(pathname)) {
        const cat = pathname === '/noticias' ? null : decodeURIComponent(pathname.split('/')[2]);
        const pagina = Math.max(1, parseInt(url.searchParams.get('p') || '1', 10) || 1);
        const lista = await q(
          `select ${CAMPOS} from noticias
           where ${pub} and ($1::text is null or categoria = $1) order by publicada_em desc limit $2 offset $3`,
          [cat, POR_PAGINA + 1, (pagina - 1) * POR_PAGINA],
        );
        if (cat && !lista.length && pagina === 1) return html(page404(env, cats), 404);
        const pagina1 = lista.slice(0, POR_PAGINA);
        const k = pagina === 1 && !cat ? pagina1.findIndex((n) => n.destaque) : -1;
        if (k > 0) pagina1.unshift(pagina1.splice(k, 1)[0]);
        registrar(ctx, q, request, url.pathname + (pagina > 1 ? `?p=${pagina}` : ''));
        return html(pageLista(env, { noticias: pagina1, categorias: cats, categoria: cat, pagina, temMais: lista.length > POR_PAGINA }));
      }

      const mn = pathname.match(/^\/noticia\/([a-z0-9-]+)$/);
      if (mn) {
        const porId = /^\d+$/.test(mn[1]);
        const [n] = porId
          ? await q(`select * from noticias where id = $1 and ${pub}`, [parseInt(mn[1], 10)])
          : await q(`select * from noticias where slug = $1 and ${pub}`, [mn[1]]);
        if (!n) return html(page404(env, cats), 404);
        if (!porId) return new Response(null, { status: 301, headers: { location: `/noticia/${n.id}` } }); // endereço antigo (slug)
        registrar(ctx, q, request, pathname);
        const [aval] = await q('select coalesce(avg(nota), 0)::float8 media, count(*)::int total from avaliacoes where noticia_id = $1', [n.id]);
        const avisoNota = url.searchParams.get('avaliou') === '1' ? 'Obrigado pela sua avaliação!' : '';
        return html(pageNoticia(env, { n, categorias: cats, aval, aviso: avisoNota }), 200, avisoNota ? 'no-store' : undefined);
      }

      const mg = pathname.match(/^\/p\/([a-z0-9-]+)$/);
      if (mg) {
        const porId = /^\d+$/.test(mg[1]);
        const [p] = porId
          ? await q(`select * from paginas where id = $1 and status = 'publicada'`, [parseInt(mg[1], 10)])
          : await q(`select * from paginas where slug = $1 and status = 'publicada'`, [mg[1]]);
        if (!p) return html(page404(env, cats), 404);
        if (!porId) return new Response(null, { status: 301, headers: { location: `/p/${p.id}` } }); // endereço antigo (slug)
        registrar(ctx, q, request, pathname);
        const bl = typeof p.blocos === 'string' ? JSON.parse(p.blocos) : p.blocos;
        if (Array.isArray(bl) && bl.some((b) => b && b.tipo === 'estatisticas')) {
          const dados = await estatisticas(q);
          p.blocos = bl.map((b) => (b && b.tipo === 'estatisticas' ? { ...b, dados } : b));
        }
        const atuais = Array.isArray(p.blocos) ? p.blocos : bl;
        if (Array.isArray(atuais) && atuais.some((b) => b && b.tipo === 'organograma')) {
          const org = await organogramaPublico(q);
          p.blocos = atuais.map((b) => (b && b.tipo === 'organograma' ? { ...b, dados: org } : b));
        }
        return html(pagePagina(env, { p, categorias: cats }));
      }

      return html(page404(env, cats), 404);
    } catch (e) {
      console.error('erro', e && e.message);
      return html('<!doctype html><meta charset="utf-8"><title>Erro</title><p>Algo deu errado. Tente novamente em instantes.</p>', 500, 'no-store');
    }
  },
};
