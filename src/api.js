// API do painel (/api/admin/*). Login por e-mail e senha (Neon), sessão por cookie HttpOnly.
import { hashSenha, confereSenha, sha256hex, iguais, criarSessao, cookieSessao, usuarioAtual, temPerfil, lerCookie } from './auth.js';
import { limparBlocos, capaDe, driveId } from './blocos.js';
import { slugify, validDriveId, AVISO_PADRAO } from './render.js';
import { converterTabelas } from './tabelas.js';
import { ITENS_IA, limparUsoIA, declarou } from './ia.js';
import { APPS_SCRIPT } from './appsscript.js';
import MAPA_DADOS from './mapa-dados.json';
import { sincronizarFotos, pastaImagens, normNome } from './fotos.js';
import { listarImagens, enviarFoto, driveConfigurado, enviarEmail } from './drive.js';

export const PERFIS = ['Coordenador', 'Vice-coordenador', 'Imprensa', 'Publicações', 'Líder', 'Creditante', 'Professor', 'Aluno TCC', 'Candidato'];

const json = (data, status = 200, headers = {}) =>
  new Response(JSON.stringify(data), { status, headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store', 'x-robots-tag': 'noindex', ...headers } });

const t = (v, max) => (typeof v === 'string' ? v.trim().slice(0, max) : '');
const emailOk = (e) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e) && e.length <= 200;
const slugOk = (s) => /^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(s) && s.length <= 80;
const dataOk = (v) => { const d = new Date(v); return typeof v === 'string' && v && !isNaN(d) ? d.toISOString() : null; };

// ---- matriz de acesso: área (função) × tipo de usuário; o Coordenador sempre tem tudo
export const AREAS = [
  { id: 'paginas', menu: 'Páginas Dinâmicas', rotulo: 'Abrir e editar as páginas do site', padrao: ['Publicações'] },
  { id: 'escrever', menu: 'Imprensa › Notícias', rotulo: 'Escrever e enviar as próprias matérias', padrao: ['Líder', 'Creditante', 'Professor'] },
  { id: 'noticias', menu: 'Imprensa › Notícias', rotulo: 'Editar qualquer matéria, categorias e publicar', padrao: ['Imprensa'] },
  { id: 'revisao', menu: 'Imprensa › Revisão', rotulo: 'Revisar e aprovar matérias dos liderados', padrao: ['Líder'] },
  { id: 'organograma', menu: 'Organograma', rotulo: 'Ver o organograma da equipe (somente leitura)', padrao: ['Líder'] },
  { id: 'tcc', menu: 'TCC › Documentos e bancas', rotulo: 'Documentos e bancas dos trabalhos que orienta', padrao: ['Professor'] },
  { id: 'tcc_aluno', menu: 'TCC › Meus documentos', rotulo: 'Documentos do próprio trabalho (acadêmico)', padrao: ['Aluno TCC'] },
  { id: 'imagens', menu: 'Dentro das telas', rotulo: 'Escolher e enviar imagens (Drive)', padrao: ['Imprensa', 'Creditante', 'Líder', 'Professor'] },
  { id: 'xp', menu: 'Dentro das telas', rotulo: 'Ver o índice XP', padrao: ['Professor', 'Creditante', 'Líder', 'Vice-coordenador'] },
];
async function carregarMatriz(q) {
  let salva = {};
  try { const r = (await q(`select valor from configuracoes where chave = 'matriz_acesso'`))[0]; if (r) salva = JSON.parse(r.valor) || {}; } catch (e) { salva = {}; }
  return Object.fromEntries(AREAS.map((a) => [a.id, Array.isArray(salva[a.id]) ? salva[a.id].filter((p) => PERFIS.includes(p)) : a.padrao]));
}
// grupos do diagrama do banco (aba Banco de dados do Organograma); tabela fora da lista cai em "Outros"
const GRUPOS_BANCO = [
  { nome: 'Notícias e páginas', cor: '#be185d', tabelas: ['noticias', 'categorias', 'paginas', 'avaliacoes'] },
  { nome: 'Usuários e acesso', cor: '#0f766e', tabelas: ['usuarios', 'sessoes', 'login_falhas', 'redefinicoes', 'acessos'] },
  { nome: 'Créditos e XP', cor: '#d97706', tabelas: ['creditos'] },
  { nome: 'Visitas do site', cor: '#2563eb', tabelas: ['visualizacoes'] },
  { nome: 'TCC', cor: '#7c5cbf', tabelas: ['tcc_trabalhos', 'tcc_modelos', 'tcc_documentos', 'tcc_parametros'] },
  { nome: 'Evolução do projeto', cor: '#a3b81f', tabelas: ['sugestoes', 'melhorias'] },
  { nome: 'Configuração', cor: '#8a8f98', tabelas: ['configuracoes'] },
];
// ligações que o banco não declara como chave estrangeira, mas o código usa
const LIGACOES_LOGICAS = [
  { de: 'noticias', para: 'categorias', campo: 'categoria = categorias.nome' },
  { de: 'visualizacoes', para: 'noticias', campo: 'caminho /noticia/ID' },
  { de: 'visualizacoes', para: 'paginas', campo: 'caminho /p/ID' },
];
// senha inicial dos acadêmicos (números de 0 a 9): quem entra com ela é obrigado a trocar no primeiro acesso
const SENHA_INICIAL = '0123456789';
const areasDe = (perfis, matriz) => AREAS.filter((a) => perfis.includes('Coordenador') || matriz[a.id].some((p) => perfis.includes(p))).map((a) => a.id);

// ---- pré-inscrição de creditantes: dados lidos do histórico escolar (SIGAA) no navegador do estudante
const soDigitos = (v) => String(v || '').replace(/\D/g, '');
function cpfOk(c) {
  if (!/^\d{11}$/.test(c) || /^(\d)\1{10}$/.test(c)) return false;
  for (const n of [9, 10]) { let s = 0; for (let i = 0; i < n; i++) s += Number(c[i]) * (n + 1 - i); if (((s * 10) % 11) % 10 !== Number(c[n])) return false; }
  return true;
}
// meta individual: horas de extensão pendentes ÷ horas creditadas por matéria (arredondado para cima)
const metaPorExtensao = (ext, cfg) => (cfg.autor > 0 ? Math.min(1000, Math.ceil(ext / cfg.autor)) : null);
function dadosHistorico(b) {
  const cpf = soDigitos(b.cpf), matricula = soDigitos(b.matricula), cra = Number(String(b.cra).replace(',', '.')), ext = Number(b.extensao_pendente), emitido = dataOk(b.emitido_em);
  if (!cpfOk(cpf)) return { erro: 'Não foi possível ler um CPF válido no histórico. Envie o histórico original emitido no SIGAA.' };
  if (!/^\d{5,20}$/.test(matricula)) return { erro: 'Não foi possível ler a matrícula no histórico.' };
  if (!(cra >= 0 && cra <= 10)) return { erro: 'Não foi possível ler o CRA no histórico.' };
  if (!Number.isInteger(ext) || ext < 0 || ext > 1000) return { erro: 'Não foi possível ler a carga horária de extensão pendente no histórico.' };
  if (!emitido || new Date(emitido).getTime() > Date.now() + 864e5) return { erro: 'Não foi possível ler a data de emissão do histórico.' };
  if (!/CONT[ÁA]BEIS/i.test(String(b.curso || ''))) return { erro: 'O histórico precisa ser do curso de Ciências Contábeis.' };
  return { cpf, matricula, cra: Math.round(cra * 10000) / 10000, ext, emitido };
}
const celularOk = (v) => { const c = soDigitos(v); return c.length === 10 || c.length === 11 ? c : null; };

async function slugLivre(q, tabela, base) {
  const usados = new Set((await q(`select slug from ${tabela} where slug = $1 or slug like $2`, [base, `${base}-%`])).map((r) => r.slug));
  let slug = base;
  for (let i = 2; usados.has(slug); i++) slug = `${base}-${i}`;
  return slug;
}

const comUnico = async (fn) => {
  try { return await fn(); } catch (e) {
    if (e && e.code === '23505') return json({ erro: 'Já existe um registro com esse valor (endereço ou e-mail).' }, 409);
    throw e;
  }
};

// matéria "é do usuário" se o nome dele consta na autoria (nomes separados por ';', sem distinguir acentos/maiúsculas); sem autoria, vale quem criou
const SEM_ACENTO = (c) => `lower(translate(${c}, 'áàâãäéèêëíìîïóòôõöúùûüçÁÀÂÃÄÉÈÊËÍÌÎÏÓÒÔÕÖÚÙÛÜÇ', 'aaaaaeeeeiiiiooooouuuucAAAAAEEEEIIIIOOOOOUUUUC'))`;
const DOS_AUTORES = `(exists (select 1 from regexp_split_to_table(coalesce(n.autoria_texto, ''), '\\s*;\\s*') x where ${SEM_ACENTO('trim(x)')} = ${SEM_ACENTO('trim(u.nome)')}
  or (position(' ' in trim(x)) > 0 and ${SEM_ACENTO('trim(u.nome)')} like ${SEM_ACENTO('trim(x)')} || ' %')
  or (position(' ' in trim(u.nome)) > 0 and ${SEM_ACENTO('trim(x)')} like ${SEM_ACENTO('trim(u.nome)')} || ' %')) or (coalesce(trim(n.autoria_texto), '') = '' and n.criado_por = u.id))`;
const META_CREDITANTES = 40; // nº de creditantes previsto para a meta global
const CHAVES_CRED = ['credito_autor', 'credito_lider', 'credito_meta_materias', 'credito_meta_creditos', 'credito_perfis_autor', 'credito_perfis_lider'];
async function valoresCredito(q) {
  const c = Object.fromEntries((await q(`select chave, valor from configuracoes where chave = any($1)`, [CHAVES_CRED])).map((r) => [r.chave, r.valor]));
  const num = (v, pad) => (v === undefined || v === '' || !Number.isFinite(Number(v)) ? pad : Number(v));
  const lista = (v, pad) => (v === undefined ? pad : String(v).split(',').filter((p) => PERFIS.includes(p)));
  return {
    autor: num(c.credito_autor, 1), lider: num(c.credito_lider, 1),
    meta_materias: num(c.credito_meta_materias, 0), meta_creditos: num(c.credito_meta_creditos, 0),
    // créditos de extensão por matéria: só alunos Creditantes e Líderes (professores e coordenadores usam o índice XP)
    perfis_autor: lista(c.credito_perfis_autor, ['Creditante', 'Líder']).filter((p) => ['Creditante', 'Líder'].includes(p)), perfis_lider: lista(c.credito_perfis_lider, ['Líder']).filter((p) => p === 'Líder'),
  };
}

// Lança os créditos quando a matéria é publicada (uma vez por matéria e papel).
async function lancarCreditos(q, nid) {
  const cfg = await valoresCredito(q);
  const [n] = await q(`select n.id, n.titulo, n.criado_por, n.aprovada_por, n.autoria_texto, a.perfis as perfis_autor, l.perfis as perfis_lider
    from noticias n left join usuarios a on a.id = n.criado_por left join usuarios l on l.id = n.aprovada_por where n.id = $1`, [nid]);
  if (!n) return;
  const eh = (perfis, ...ps) => Array.isArray(perfis) && ps.some((p) => perfis.includes(p));
  // o crédito de autor vai para as pessoas citadas em "Texto:" (autoria), e não para quem apenas salvou a matéria no painel;
  // sem nenhum autor reconhecido no cadastro, vale quem criou a matéria
  if (cfg.autor > 0) {
    const sa = (x) => x.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();
    const nomes = String(n.autoria_texto || '').split(';').map(sa).filter(Boolean);
    let autores = nomes.length ? await q(`select id, perfis from usuarios where ativo and ${SEM_ACENTO('trim(nome)')} = any($1::text[]) order by array_position($1::text[], ${SEM_ACENTO('trim(nome)')})`, [nomes]) : [];
    if (!autores.length && n.criado_por) autores = [{ id: n.criado_por, perfis: n.perfis_autor }];
    // há um só crédito de autor por matéria (índice único): vale o primeiro autor citado que tenha perfil de creditação
    // Coordenador não recebe créditos (usa o índice XP)
    const a1 = autores.find((a) => eh(a.perfis, ...cfg.perfis_autor) && !eh(a.perfis, 'Coordenador'));
    if (a1)
      await q(`insert into creditos (usuario_id, noticia_id, noticia_titulo, papel, valor) values ($1,$2,$3,'autor',$4) on conflict do nothing`, [a1.id, n.id, n.titulo, cfg.autor]);
  }
  await recalcularLideranca(q);
}

// Pontuação da liderança: cada Líder soma 240 h (meta de créditos) quando ele e a equipe aprovam/publicam 100% das metas individuais.
// pontos = meta_creditos × matérias aprovadas ou publicadas (do líder e dos liderados) ÷ soma das metas individuais (líder + liderados); pode passar de 100%.
// Fica em um único lançamento 'lider' por Líder (sem matéria), recalculado a cada aprovação, publicação ou consulta de créditos.
export async function recalcularLideranca(q) {
  const cfg = await valoresCredito(q);
  const lideres = cfg.meta_creditos > 0 ? await q(`select id from usuarios where ativo and 'Líder' = any(perfis) and not ('Coordenador' = any(perfis))`) : [];
  const us = await q(`select id, nome, lider_id, meta_materias from usuarios where ativo`);
  const sa = (x) => String(x || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();
  const porNome = new Map(us.map((x) => [sa(x.nome), x.id]));
  const feitas = new Map();
  for (const n of await q(`select criado_por, autoria_texto from noticias where status in ('aprovada','publicada')`)) {
    const autor = String(n.autoria_texto || '').split(';').map(sa).map((x) => porNome.get(x)).find(Boolean) || n.criado_por;
    if (autor) feitas.set(autor, (feitas.get(autor) || 0) + 1);
  }
  const existentes = await q(`select id, usuario_id from creditos where papel = 'lider' and noticia_id is null`);
  const manter = new Set();
  for (const l of lideres) {
    const equipe = us.filter((x) => x.id === l.id || x.lider_id === l.id);
    const meta = equipe.reduce((t, x) => t + (x.meta_materias == null ? cfg.meta_materias : x.meta_materias), 0);
    const feito = equipe.reduce((t, x) => t + (feitas.get(x.id) || 0), 0);
    if (meta <= 0) continue;
    const pontos = Math.ceil(Math.round((cfg.meta_creditos * feito / meta) * 100) / 100); // inteiro, arredondado para cima
    const titulo = `Pontuação da liderança: ${feito} de ${meta} matérias da equipe`;
    const ex = existentes.find((e) => e.usuario_id === l.id);
    manter.add(l.id);
    if (ex) await q(`update creditos set valor = $2, noticia_titulo = $3 where id = $1`, [ex.id, pontos, titulo]);
    else if (pontos > 0) await q(`insert into creditos (usuario_id, noticia_id, noticia_titulo, papel, valor) values ($1, null, $2, 'lider', $3)`, [l.id, titulo, pontos]);
  }
  for (const e of existentes) if (!manter.has(e.usuario_id)) await q(`delete from creditos where id = $1`, [e.id]);
}

async function haOutroCoordenador(q, exceto) {
  const [r] = await q(`select count(*)::int n from usuarios where ativo and 'Coordenador' = any(perfis) and id <> $1`, [exceto]);
  return r.n > 0;
}

// ---------- aviso de matéria repetida: compara título e texto com as matérias já cadastradas
const PARADAS = new Set(['para', 'com', 'uma', 'como', 'dos', 'das', 'nos', 'nas', 'que', 'por', 'sua', 'seu', 'suas', 'seus', 'mais', 'sobre', 'entre', 'pode', 'ser', 'sao', 'foi', 'ate', 'nao', 'sem', 'ao', 'aos', 'pela', 'pelo', 'pelas', 'pelos']);
const palavrasDe = (t) => String(t || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9\s]/g, ' ').split(/\s+/).filter(Boolean);
const textoDosBlocos = (b) => { let bl = b; if (typeof bl === 'string') { try { bl = JSON.parse(bl); } catch { bl = []; } } return (Array.isArray(bl) ? bl : []).filter((x) => x && x.tipo === 'texto').map((x) => String(x.texto || '')).join(' '); };
const blocosDeCinco = (pal) => { const r = new Set(); for (let i = 0; i + 5 <= pal.length; i++) r.add(pal.slice(i, i + 5).join(' ')); return r; };
async function acharSimilares(q, titulo, blocos, excluirId, ignorar) {
  const tNovo = new Set(palavrasDe(titulo).filter((w) => w.length > 2 && !PARADAS.has(w)));
  const pNovo = palavrasDe(textoDosBlocos(blocos)), sNovo = blocosDeCinco(pNovo);
  const rows = await q(`select n.id, n.titulo, n.status, n.blocos, coalesce(nullif(trim(n.autoria_texto), ''), x.nome) autor from noticias n left join usuarios x on x.id = n.criado_por where ($1::bigint is null or n.id <> $1)`, [excluirId || null]);
  const achados = [];
  for (const r of rows) {
    if (ignorar.includes(Number(r.id))) continue;
    const tR = new Set(palavrasDe(r.titulo).filter((w) => w.length > 2 && !PARADAS.has(w)));
    let inter = 0; for (const w of tNovo) if (tR.has(w)) inter++;
    const uniao = tNovo.size + tR.size - inter, simTitulo = uniao ? inter / uniao : 0;
    let simTexto = 0;
    if (pNovo.length >= 40) {
      const sR = blocosDeCinco(palavrasDe(textoDosBlocos(r.blocos)));
      if (sR.size && sNovo.size) { let c = 0; for (const x of sNovo) if (sR.has(x)) c++; simTexto = Math.max(c / sNovo.size, c / sR.size); }
    }
    if (simTitulo >= 0.6 || simTexto >= 0.35)
      achados.push({ id: Number(r.id), titulo: r.titulo, status: r.status, autor: r.autor || '', titulo_parecido: Math.round(simTitulo * 100), texto_parecido: Math.round(simTexto * 100) });
  }
  return achados.sort((a, b) => Math.max(b.titulo_parecido, b.texto_parecido) - Math.max(a.titulo_parecido, a.texto_parecido)).slice(0, 5);
}

// aviso por e-mail quando uma matéria vai para revisão: vai para o líder do autor; sem líder, para o(s) Coordenador(es)
async function avisarRevisao(env, q, url, id) {
  try {
    const [n] = await q(`select n.titulo, n.criado_por, x.nome autor, x.lider_id from noticias n left join usuarios x on x.id = n.criado_por where n.id = $1`, [id]);
    if (!n) return;
    let dest = [];
    if (n.lider_id && n.lider_id !== n.criado_por)
      dest = await q(`select nome, email from usuarios where id = $1 and ativo and email <> ''`, [n.lider_id]);
    if (!dest.length)
      dest = await q(`select nome, email from usuarios where 'Coordenador' = any(perfis) and ativo and email <> '' and id is distinct from $1`, [n.criado_por]);
    const link = `${url.origin}/admin/#/noticias/${id}`;
    for (const d of dest) {
      try {
        await enviarEmail(env, d.email, 'Se Liga Contador: matéria enviada para revisão',
          `Olá, ${String(d.nome).split(' ')[0]}.\n\n${n.autor || 'Um autor'} enviou uma matéria para revisão:\n\n${n.titulo}\n\nAbra para revisar:\n${link}\n\nSe Liga Contador`);
      } catch (e) { console.error('aviso de revisão falhou', e && e.message); }
    }
  } catch (e) { console.error('aviso de revisão falhou', e && e.message); }
}

export async function api(request, env, url, q) {
  const metodo = request.method;
  const m = url.pathname.replace(/^\/api\/admin\/?/, '').split('/').filter(Boolean);
  const origem = request.headers.get('origin');
  if (metodo !== 'GET' && origem) {
    let ok = false; try { ok = new URL(origem).host === url.host; } catch (e) { /* inválida */ }
    if (!ok) return json({ erro: 'Origem inválida' }, 403);
  }
  const corpo = async () => { try { return await request.json(); } catch (e) { return {}; } };
  const ip = request.headers.get('cf-connecting-ip') || '';
  const id = m[1] && /^\d+$/.test(m[1]) ? parseInt(m[1], 10) : null;

  // ---------- sem login: instalação e entrada
  if (m[0] === 'aviso-login' && metodo === 'GET') return json({ senha_inicial: SENHA_INICIAL });
  if (m[0] === 'setup') {
    const [{ n }] = await q('select count(*)::int n from usuarios');
    if (metodo === 'GET') return json({ precisaSetup: Number(n) === 0 });
    if (metodo === 'POST') {
      if (Number(n) > 0) return json({ erro: 'A instalação já foi feita.' }, 409);
      if (!env.SETUP_TOKEN) return json({ erro: 'SETUP_TOKEN não está configurado no Worker.' }, 503);
      const [{ f }] = await q(`select count(*)::int f from login_falhas where email = '(setup)' and em > now() - interval '15 minutes'`);
      if (f >= 5) return json({ erro: 'Muitas tentativas. Aguarde 15 minutos.' }, 429);
      const b = await corpo();
      if (!(await iguais(String(b.token || ''), env.SETUP_TOKEN))) {
        await q(`insert into login_falhas (email, ip) values ('(setup)', $1)`, [ip]);
        return json({ erro: 'Token de instalação inválido.' }, 403);
      }
      const nome = t(b.nome, 120), email = t(b.email, 200).toLowerCase(), senha = String(b.senha || '');
      if (!nome || !emailOk(email) || senha.length < 10) return json({ erro: 'Informe nome, e-mail válido e senha com 10 caracteres ou mais.' }, 400);
      const [u] = await q(`insert into usuarios (nome, email, senha_hash, perfis) values ($1,$2,$3,$4) returning id`, [nome, email, await hashSenha(senha), ['Coordenador', 'Imprensa', 'Publicações']]);
      return json({ ok: true }, 201, { 'set-cookie': cookieSessao(await criarSessao(q, u.id)) });
    }
  }

  // ---------- esqueci minha senha: link por e-mail (vale 1 hora, uso único)
  if (m[0] === 'esqueci' && metodo === 'POST') {
    const email = t((await corpo()).email, 200).toLowerCase();
    const resposta = json({ ok: true, mensagem: 'Se o e-mail estiver cadastrado, enviamos um link para criar uma nova senha. Ele vale por 1 hora.' });
    if (!emailOk(email)) return resposta;
    const [usr] = await q('select id, nome, email from usuarios where lower(email) = $1 and ativo', [email]);
    if (!usr) return resposta;
    const [{ n }] = await q(`select count(*)::int n from redefinicoes where usuario_id = $1 and criado_em > now() - interval '1 hour'`, [usr.id]);
    if (n >= 3) return resposta;
    const bytes = crypto.getRandomValues(new Uint8Array(32));
    const token = [...bytes].map((x) => x.toString(16).padStart(2, '0')).join('');
    await q(`delete from redefinicoes where expira_em < now() - interval '1 day'`);
    await q(`insert into redefinicoes (usuario_id, token_hash, expira_em) values ($1, $2, now() + interval '1 hour')`, [usr.id, await sha256hex(token)]);
    try {
      await enviarEmail(env, usr.email, 'Se Liga Contador: criar nova senha',
        `Olá, ${usr.nome.split(' ')[0]}.\n\nPara criar uma nova senha, abra o link abaixo (vale por 1 hora e só pode ser usado uma vez):\n\n${url.origin}/admin/#/redefinir/${token}\n\nSe você não pediu isso, ignore esta mensagem; sua senha continua a mesma.\n\nSe Liga Contador`);
    } catch (e) { console.error('envio de e-mail falhou', e && e.message); }
    return resposta;
  }
  if (m[0] === 'redefinir' && metodo === 'POST') {
    const b = await corpo();
    const token = String(b.token || ''), senha = String(b.senha || '');
    if (!/^[0-9a-f]{64}$/.test(token)) return json({ erro: 'Link inválido.' }, 400);
    if (senha.length < 10) return json({ erro: 'A nova senha precisa ter 10 caracteres ou mais.' }, 400);
    const [r] = await q(`update redefinicoes set usado_em = now() where token_hash = $1 and usado_em is null and expira_em > now() returning usuario_id`, [await sha256hex(token)]);
    if (!r) return json({ erro: 'Este link expirou ou já foi usado. Peça um novo em "Esqueci minha senha".' }, 400);
    await q('update usuarios set senha_hash = $2, trocar_senha = false where id = $1 and ativo', [r.usuario_id, await hashSenha(senha)]);
    await q('delete from sessoes where usuario_id = $1', [r.usuario_id]);
    await q('delete from login_falhas where lower(email) = (select lower(email) from usuarios where id = $1)', [r.usuario_id]);
    return json({ ok: true });
  }

  if (m[0] === 'login' && metodo === 'POST') {
    const b = await corpo();
    const email = t(b.email, 200).toLowerCase(), senha = String(b.senha || '');
    const [lim] = await q(`select count(*) filter (where lower(email) = $1)::int por_email, count(*) filter (where ip = $2 and email <> '(pre-inscricao)')::int por_ip from login_falhas where em > now() - interval '15 minutes'`, [email, ip]);
    if (lim.por_email >= 5 || lim.por_ip >= 20) return json({ erro: 'Muitas tentativas. Aguarde 15 minutos.' }, 429);
    const [usr] = await q('select * from usuarios where lower(email) = $1 and ativo', [email]);
    const ok = usr ? await confereSenha(senha, usr.senha_hash) : (await hashSenha(senha), false);
    if (!ok) {
      await q('insert into login_falhas (email, ip) values ($1, $2)', [email, ip]);
      await q(`delete from login_falhas where em < now() - interval '1 day'`);
      return json({ erro: 'E-mail ou senha inválidos.' }, 401);
    }
    await q('delete from login_falhas where lower(email) = $1', [email]);
    await q('update usuarios set ultimo_acesso = now() where id = $1', [usr.id]);
    return json({ ok: true, usuario: { id: usr.id, nome: usr.nome, email: usr.email, perfis: usr.perfis, trocar_senha: !!usr.trocar_senha, areas: areasDe(usr.perfis, await carregarMatriz(q)) } }, 200, { 'set-cookie': cookieSessao(await criarSessao(q, usr.id)) });
  }

  // ---------- pré-inscrição pública (formulário "Quero participar como Creditante")
  if (m[0] === 'pre-inscricao' && metodo === 'POST') {
    const [lim] = await q(`select count(*)::int n from login_falhas where email = '(pre-inscricao)' and ip = $1 and em > now() - interval '1 hour'`, [ip]);
    if (lim.n >= 30) return json({ erro: 'Muitas inscrições deste endereço. Tente novamente em 1 hora.' }, 429);
    await q(`insert into login_falhas (email, ip) values ('(pre-inscricao)', $1)`, [ip]);
    const b = await corpo();
    if (b.aceite !== true) return json({ erro: 'Marque a autorização para uso dos dados.' }, 400);
    if (b.responsabilidade !== true) return json({ erro: 'Marque o termo de responsabilidade individual pelos conteúdos.' }, 400);
    const secoes = (await q('select nome from categorias')).map((x) => x.nome);
    const ordem = Array.isArray(b.areas_ordem) ? b.areas_ordem.filter((x) => typeof x === 'string') : [];
    if (ordem.length !== secoes.length || new Set(ordem).size !== ordem.length || !secoes.every((x) => ordem.includes(x))) return json({ erro: 'Ordene todas as áreas por preferência (a lista da página mudou? Recarregue e tente de novo).' }, 400);
    const nome = t(b.nome, 120), email = t(b.email, 200).toLowerCase(), senha = String(b.senha || ''), cel = celularOk(b.celular);
    if (nome.split(/\s+/).length < 2) return json({ erro: 'Não foi possível ler o nome completo no histórico.' }, 400);
    if (!emailOk(email)) return json({ erro: 'Informe um e-mail válido.' }, 400);
    if (senha.length < 10) return json({ erro: 'A senha precisa ter 10 caracteres ou mais.' }, 400);
    if (!cel) return json({ erro: 'Informe o WhatsApp com DDD (10 ou 11 números).' }, 400);
    const meta = metaPorExtensao(d.ext, await valoresCredito(q));
    try {
      const [r] = await q(`insert into usuarios (nome, email, senha_hash, perfis, ativo, cpf, matricula, cra, extensao_pendente, celular, historico_emitido_em, historico_enviado_em, pre_inscricao_em, meta_materias, areas_ordem)
        values ($1,$2,$3,array['Candidato'],true,$4,$5,$6,$7,$8,$9,now(),now(),$10,$11) returning id`, [nome, email, await hashSenha(senha), d.cpf, d.matricula, d.cra, d.ext, cel, d.emitido, meta, ordem]);
      return json({ ok: true }, 201, { 'set-cookie': cookieSessao(await criarSessao(q, r.id)) });
    } catch (e) {
      if (e && e.code === '23505') {
        const c = String(e.constraint || '');
        return json({ erro: c.includes('cpf') ? 'Já existe uma inscrição com este CPF. Entre no painel com o e-mail e a senha cadastrados (ou use "Esqueci minha senha").'
          : c.includes('matricula') ? 'Já existe uma inscrição com esta matrícula. Entre no painel com o e-mail e a senha cadastrados (ou use "Esqueci minha senha").'
          : 'Este e-mail já está cadastrado. Entre no painel (ou use "Esqueci minha senha").' }, 409);
      }
      throw e;
    }
  }

  if (m[0] === 'logout' && metodo === 'POST') {
    const tk = lerCookie(request);
    if (tk) await q('delete from sessoes where token_hash = $1', [await sha256hex(tk)]);
    return json({ ok: true }, 200, { 'set-cookie': cookieSessao('', 0) });
  }

  // ---------- com login
  const u = await usuarioAtual(request, q);
  if (!u) return json({ erro: 'Não autorizado' }, 401);
  // senha inicial: até trocar, só é possível ver o próprio usuário e trocar a senha
  if (u.trocar_senha && !u.visao_de && !(m[0] === 'eu' && ((!m[1] && metodo === 'GET') || (m[1] === 'senha' && metodo === 'PUT')))) return json({ erro: 'Crie uma nova senha antes de continuar.', trocar_senha: true }, 403);
  const exige = (...p) => (temPerfil(u, ...p) ? null : json({ erro: 'Seu perfil não tem acesso a esta área.' }, 403));
  const matriz = await carregarMatriz(q);
  u.areas = areasDe(u.perfis, matriz);
  const podeArea = (...a) => a.some((x) => u.areas.includes(x));
  const exigeArea = (...a) => (podeArea(...a) ? null : json({ erro: 'Seu perfil não tem acesso a esta área.' }, 403));

  if (m[0] === 'eu' && !m[1] && metodo === 'GET') return json(u);

  // ---------- histórico escolar do próprio usuário (CRA e extensão pendente): ver e reenviar atualizado
  if (m[0] === 'eu' && m[1] === 'historico' && metodo === 'GET') {
    const [r] = await q(`select cra::float8 cra, extensao_pendente, historico_emitido_em emitido_em, historico_enviado_em enviado_em, meta_materias, celular from usuarios where id = $1`, [u.id]);
    return json({ ...r, enviado: r.cra != null, candidato: u.perfis.includes('Candidato') });
  }
  if (m[0] === 'eu' && m[1] === 'historico' && metodo === 'PUT') {
    if (u.visao_de) return json({ erro: 'Modo visualização: edição desativada.' }, 403);
    const d = dadosHistorico(await corpo());
    if (d.erro) return json({ erro: d.erro }, 400);
    const [at] = await q('select cpf, matricula, historico_emitido_em from usuarios where id = $1', [u.id]);
    if ((at.cpf && at.cpf !== d.cpf) || (at.matricula && at.matricula !== d.matricula)) return json({ erro: 'Este histórico é de outra pessoa: CPF ou matrícula diferentes do seu cadastro.' }, 400);
    if (at.historico_emitido_em && d.emitido <= new Date(at.historico_emitido_em).toISOString()) return json({ erro: 'Este histórico não é mais recente que o já enviado. Emita um novo no SIGAA.' }, 400);
    const meta = u.perfis.includes('Coordenador') ? null : metaPorExtensao(d.ext, await valoresCredito(q));
    return comUnico(async () => {
      await q(`update usuarios set cpf = $2, matricula = $3, cra = $4, extensao_pendente = $5, historico_emitido_em = $6, historico_enviado_em = now(), meta_materias = coalesce($7::int, meta_materias) where id = $1`, [u.id, d.cpf, d.matricula, d.cra, d.ext, d.emitido, meta]);
      await recalcularLideranca(q);
      return json({ ok: true, cra: d.cra, extensao_pendente: d.ext, meta_materias: meta });
    });
  }

  // ---------- "entrar como": o administrador vê o painel como o usuário vê (somente leitura)
  if (m[0] === 'visao' && m[1] === 'sair' && metodo === 'POST') {
    if (!u.visao_de) return json({ erro: 'Você não está no modo "entrar como".' }, 400);
    const tk = lerCookie(request);
    if (tk) await q('delete from sessoes where token_hash = $1', [await sha256hex(tk)]);
    const [real] = await q('select id from usuarios where id = $1 and ativo', [u.visao_de.id]);
    if (!real) return json({ ok: true }, 200, { 'set-cookie': cookieSessao('', 0) });
    return json({ ok: true }, 200, { 'set-cookie': cookieSessao(await criarSessao(q, real.id)) });
  }
  if (u.visao_de && metodo !== 'GET') { // modo visualização: nada é gravado em nome do usuário visto
    if (m[0] === 'ping') return json({ ok: true });
    return json({ erro: 'Modo visualização: não é possível alterar dados em nome do usuário. Volte ao seu usuário para editar.' }, 403);
  }
  if (m[0] === 'usuarios' && m[2] === 'entrar-como' && metodo === 'POST') {
    const x = exige(); if (x) return x;
    if (u.visao_de) return json({ erro: 'Volte ao seu usuário antes de entrar como outro.' }, 400);
    if (!id || id === u.id) return json({ erro: 'Escolha outro usuário.' }, 400);
    const [alvo] = await q('select id, nome, ativo from usuarios where id = $1', [id]);
    if (!alvo) return json({ erro: 'Usuário não encontrado.' }, 404);
    if (!alvo.ativo) return json({ erro: 'Este usuário está inativo.' }, 400);
    const tk = lerCookie(request);
    if (tk) await q('delete from sessoes where token_hash = $1', [await sha256hex(tk)]);
    return json({ ok: true, nome: alvo.nome }, 200, { 'set-cookie': cookieSessao(await criarSessao(q, alvo.id, u.id, 2), 2 * 3600) });
  }

  // ---------- meu perfil: cards de desempenho, biografia, e-mail e foto
  const perfilProprio = m[0] === 'eu' && m[1] === 'perfil' && metodo === 'GET';
  const perfilDeOutro = m[0] === 'usuarios' && id && m[2] === 'perfil' && metodo === 'GET';
  if (perfilProprio || perfilDeOutro) {
    if (perfilDeOutro) { const x = exige(); if (x) return x; }
    const [alvo] = await q('select id, perfis from usuarios where id = $1', [perfilProprio ? u.id : id]);
    if (!alvo) return json({ erro: 'Não encontrado' }, 404);
    const uu = alvo; // usuário cujo perfil é montado (o próprio, ou outro quando o Coordenador abre a edição)
    try { await sincronizarFotos(env, q, uu.id); } catch (e) { /* Drive fora do ar: mostra a foto já guardada */ }
    const [p] = await q(`select u.id, u.nome, u.email, u.perfis, u.bio, u.foto_drive_id, u.meta_materias, u.ativo, u.lider_id, u.funcao, u.tema, u.ordem_org, (select l.nome from usuarios l where l.id = u.lider_id) lider_nome from usuarios u where u.id = $1`, [uu.id]);
    const materias = await q(`select n.id, n.titulo, n.status, n.publicada_em, n.obs_revisao, coalesce(a.soma, 0)::int soma, coalesce(a.votos, 0)::int votos
      from noticias n join usuarios u on u.id = $1
      left join (select noticia_id, sum(nota)::int soma, count(*)::int votos from avaliacoes group by 1) a on a.noticia_id = n.id
      where ${DOS_AUTORES} order by n.atualizado_em desc`, [uu.id]);
    const cont = (st, f) => materias.filter((x) => x.status === st && (!f || f(x))).length;
    const soma = materias.reduce((a, x) => a + x.soma, 0), votos = materias.reduce((a, x) => a + x.votos, 0);
    const [{ saldo }] = await q(`select coalesce(sum(valor), 0)::float saldo from creditos where usuario_id = $1`, [uu.id]);
    // desempenho como revisor (Líder: matérias dos seus liderados; Coordenador: todas)
    let revisao = null;
    if (uu.perfis.includes('Líder') || uu.perfis.includes('Coordenador')) {
      const todos = uu.perfis.includes('Coordenador');
      const lids = (await q('select id from usuarios where lider_id = $1', [uu.id])).map((r) => r.id);
      const escopo = todos ? 'true' : 'n.criado_por = any($2::int[])';
      const args = todos ? [uu.id] : [uu.id, lids];
      const [fila] = await q(`select count(*) filter (where n.status = 'enviada')::int fila, min(n.atualizado_em) filter (where n.status = 'enviada') mais_antiga,
        count(*) filter (where n.status = 'rascunho' and n.obs_revisao is not null)::int devolvidas from noticias n where ${escopo} and n.criado_por is distinct from $1`, args);
      const aprov = await q(`select n.status, count(*)::int n, coalesce(sum(a.soma), 0)::int soma, coalesce(sum(a.votos), 0)::int votos from noticias n
        left join (select noticia_id, sum(nota)::int soma, count(*)::int votos from avaliacoes group by 1) a on a.noticia_id = n.id where n.aprovada_por = $1 group by n.status`, [uu.id]);
      const por = (st) => aprov.find((x) => x.status === st) || { n: 0, soma: 0, votos: 0 };
      const [cr] = await q(`select count(*)::int n, coalesce(sum(valor), 0)::float valor from creditos where usuario_id = $1 and papel = 'lider'`, [uu.id]);
      // acompanhamento da equipe: meta individual e progresso de cada liderado (só o líder e a coordenação veem)
      const cfgE = await valoresCredito(q);
      const equipe = todos ? null : (await q(`select u.id, u.nome, u.meta_materias,
          count(n.id) filter (where n.status in ('aprovada','publicada'))::int validadas, count(n.id) filter (where n.status = 'publicada')::int publicadas,
          count(n.id) filter (where n.status in ('rascunho','enviada'))::int em_andamento
        from usuarios u left join noticias n on ${DOS_AUTORES} where u.lider_id = $1 and u.ativo group by u.id, u.nome, u.meta_materias order by u.nome`, [uu.id]))
        .map((x) => ({ id: x.id, nome: x.nome, meta: x.meta_materias == null ? cfgE.meta_materias : x.meta_materias, validadas: x.validadas, publicadas: x.publicadas, em_andamento: x.em_andamento }));
      revisao = { equipe, escopo: todos ? 'todos' : 'liderados', liderados: lids.length, fila: fila.fila, mais_antiga: fila.mais_antiga, devolvidas: fila.devolvidas,
        aprovadas: por('aprovada').n + por('publicada').n, aguardando_publicacao: por('aprovada').n, publicadas: por('publicada').n,
        estrelas: { soma: por('publicada').soma, votos: por('publicada').votos, media: por('publicada').votos ? por('publicada').soma / por('publicada').votos : null }, creditos: cr };
    }
    return json({ ...p, materias, saldo, revisao,
      contagem: { rascunho: cont('rascunho'), devolvidas: cont('rascunho', (x) => !!x.obs_revisao), enviada: cont('enviada'), aprovada: cont('aprovada'), publicada: cont('publicada') },
      estrelas: { soma, votos, media: votos ? soma / votos : null }, drive_ok: driveConfigurado(env) });
  }
  if (m[0] === 'eu' && m[1] === 'perfil' && metodo === 'PUT') {
    const b = await corpo();
    const bio = t(b.bio, 800);
    const email = t(b.email, 200).toLowerCase();
    if (!emailOk(email)) return json({ erro: 'Informe um e-mail válido.' }, 400);
    const [atual] = await q('select email, senha_hash from usuarios where id = $1', [u.id]);
    if (email !== atual.email.toLowerCase()) {
      if (!(await confereSenha(String(b.senha_atual || ''), atual.senha_hash))) return json({ erro: 'Para trocar o e-mail, informe sua senha atual.' }, 400);
    }
    const cel = b.celular === undefined ? undefined : celularOk(b.celular);
    if (b.celular !== undefined && String(b.celular).trim() !== '' && !cel) return json({ erro: 'Informe o WhatsApp com DDD (10 ou 11 números).' }, 400);
    return comUnico(async () => { await q('update usuarios set bio = $2, email = $3, celular = case when $4::boolean then $5 else celular end where id = $1', [u.id, bio || null, email, b.celular !== undefined, cel || null]); return json({ ok: true }); });
  }
  // grava a foto (JPEG já recortado pelo painel) no Drive com o nome completo e guarda o ID no usuário
  const salvarFoto = async (alvo, b) => {
    const base64 = String(b.imagem || '').replace(/^data:image\/jpeg;base64,/, '');
    if (!/^[A-Za-z0-9+/]+={0,2}$/.test(base64) || base64.length < 100 || base64.length > 450000) return json({ erro: 'Foto inválida ou grande demais (máximo ~300 KB).' }, 400);
    if (!base64.startsWith('/9j/')) return json({ erro: 'A foto precisa ser JPEG.' }, 400);
    if (!driveConfigurado(env)) return json({ erro: 'O envio ao Drive não está configurado (Apps Script).' }, 501);
    const nome = alvo.nome.normalize('NFC').replace(/[^\p{L}\p{N} ._-]/gu, '').replace(/\s+/g, ' ').trim().slice(0, 90) || `usuario ${alvo.id}`;
    try {
      const fid = await enviarFoto(env, { nome: `${nome}.jpg`, base64, pasta: await pastaImagens(env, q) });
      await q('update usuarios set foto_drive_id = $2 where id = $1', [alvo.id, fid]);
      return json({ ok: true, foto_drive_id: fid, arquivo: `${nome}.jpg` });
    } catch (e) { return json({ erro: e.message }, 502); }
  };
  if (m[0] === 'eu' && m[1] === 'foto' && metodo === 'POST') return salvarFoto(u, await corpo());
  if (m[0] === 'usuarios' && id && m[2] === 'foto' && metodo === 'POST') {
    const x = exige(); if (x) return x;
    const [alvo] = await q('select id, nome from usuarios where id = $1', [id]);
    return alvo ? salvarFoto(alvo, await corpo()) : json({ erro: 'Não encontrado' }, 404);
  }
  // define só o líder (arrastar e soltar no organograma); null tira o usuário da equipe
  if (m[0] === 'usuarios' && id && m[2] === 'lider' && metodo === 'PUT') {
    const x = exige(); if (x) return x;
    const b = await corpo();
    const liderId = b.lider_id === '' || b.lider_id == null ? null : parseInt(b.lider_id, 10);
    if (liderId !== null) {
      if (!Number.isInteger(liderId) || liderId === id) return json({ erro: 'Líder inválido.' }, 400);
      if (!(await q(`select 1 from usuarios where id = $1 and ativo and ('Líder' = any(perfis) or 'Coordenador' = any(perfis) or 'Vice-coordenador' = any(perfis))`, [liderId])).length) return json({ erro: 'O líder escolhido precisa estar ativo e ter o perfil Líder, Vice-coordenador ou Coordenador.' }, 400);
      // evita ciclo: o novo líder não pode ser liderado, direta ou indiretamente, por este usuário
      const [ciclo] = await q(`with recursive c as (select id, lider_id from usuarios where id = $1 union select u.id, u.lider_id from usuarios u join c on c.lider_id = u.id) select 1 x from c where id = $2`, [liderId, id]);
      if (ciclo) return json({ erro: 'Essa escolha criaria um ciclo na hierarquia.' }, 400);
    }
    const r = await q('update usuarios set lider_id = $2 where id = $1 returning id, nome, lider_id', [id, liderId]);
    return r.length ? json(r[0]) : json({ erro: 'Não encontrado' }, 404);
  }
  if (m[0] === 'usuarios' && id && m[2] === 'bio' && metodo === 'PUT') {
    const x = exige(); if (x) return x;
    const r = await q('update usuarios set bio = $2 where id = $1 returning id', [id, t((await corpo()).bio, 800) || null]);
    return r.length ? json({ ok: true }) : json({ erro: 'Não encontrado' }, 404);
  }
  if (m[0] === 'usuarios' && m[1] === 'sincronizar-fotos' && metodo === 'POST') {
    const x = exige(); if (x) return x;
    try { return json(await sincronizarFotos(env, q)); } catch (e) { return json({ erro: 'Drive: ' + e.message }, 502); }
  }

  if (m[0] === 'eu' && m[1] === 'senha' && metodo === 'PUT') {
    const b = await corpo();
    const [r] = await q('select senha_hash from usuarios where id = $1', [u.id]);
    if (!(await confereSenha(String(b.atual || ''), r.senha_hash))) return json({ erro: 'Senha atual incorreta.' }, 400);
    if (String(b.nova || '').length < 10) return json({ erro: 'A nova senha precisa ter 10 caracteres ou mais.' }, 400);
    if (String(b.nova) === SENHA_INICIAL || String(b.nova) === String(b.atual || '')) return json({ erro: 'Escolha uma senha diferente da atual e da senha inicial.' }, 400);
    await q('update usuarios set senha_hash = $2, trocar_senha = false where id = $1', [u.id, await hashSenha(String(b.nova))]);
    await q('delete from sessoes where usuario_id = $1', [u.id]);
    return json({ ok: true }, 200, { 'set-cookie': cookieSessao(await criarSessao(q, u.id)) });
  }

  if (m[0] === 'dashboard' && metodo === 'GET') {
    const dias = parseInt(url.searchParams.get('dias') || '0', 10);
    const desde = dias > 0 ? new Date(Date.now() - dias * 864e5).toISOString() : '1970-01-01T00:00:00Z';
    const [r] = await q(
      `select (select count(*) from noticias)::int noticias,
              (select count(*) from noticias where criado_em > now() - interval '30 days')::int noticias_mes,
              (select count(*) from noticias where status = 'publicada')::int publicadas,
              (select count(*) from paginas)::int paginas,
              (select count(*) from visualizacoes where em >= $1::timestamptz)::int visualizacoes,
              (select count(*) from visualizacoes where (em at time zone 'America/Cuiaba')::date = (now() at time zone 'America/Cuiaba')::date)::int visualizacoes_hoje`, [desde]);
    // meta global: 40 creditantes × meta anual (horas/créditos por ano; semestre = metade)
    const cfgC = await valoresCredito(q);
    const [mg] = await q(`select
        (select coalesce(sum(valor), 0)::float8 from creditos where (criado_em at time zone 'America/Cuiaba') >= date_trunc('year', now() at time zone 'America/Cuiaba')) cred_ano,
        (select coalesce(sum(valor), 0)::float8 from creditos where (criado_em at time zone 'America/Cuiaba') >= case when extract(month from now() at time zone 'America/Cuiaba') <= 6 then date_trunc('year', now() at time zone 'America/Cuiaba') else date_trunc('year', now() at time zone 'America/Cuiaba') + interval '6 months' end) cred_sem,
        (select count(*)::int from noticias where status = 'publicada' and (publicada_em at time zone 'America/Cuiaba') >= date_trunc('year', now() at time zone 'America/Cuiaba')) mat_ano,
        (select count(*)::int from noticias where status = 'publicada' and (publicada_em at time zone 'America/Cuiaba') >= case when extract(month from now() at time zone 'America/Cuiaba') <= 6 then date_trunc('year', now() at time zone 'America/Cuiaba') else date_trunc('year', now() at time zone 'America/Cuiaba') + interval '6 months' end) mat_sem`);
    r.meta_global = { creditantes: META_CREDITANTES, horas_ano: cfgC.meta_creditos, materias_ano: cfgC.meta_materias, valor_materia: cfgC.autor, ...mg, semestre: new Date(Date.now() - 4 * 36e5).getUTCMonth() < 6 ? 1 : 2 };
    // evolução: enviadas (data do envio; publicadas direto contam na publicação) e publicadas, por dia
    r.serie = await q(`select to_char(d, 'YYYY-MM-DD') dia, sum(e)::int enviadas, sum(p)::int publicadas from (
        select (coalesce(enviada_em, publicada_em) at time zone 'America/Cuiaba')::date d, 1 e, 0 p from noticias where coalesce(enviada_em, publicada_em) is not null
        union all select (publicada_em at time zone 'America/Cuiaba')::date, 0, 1 from noticias where publicada_em is not null and status = 'publicada') x
      group by d order by d`);
    r.top = await q(`select coalesce('/noticia/' || nt.id::text, '/p/' || pg.id::text, v.caminho) caminho, nt.id noticia_id,
      coalesce(nt.titulo, pg.titulo, case v.caminho when '/' then 'Página inicial' when '/noticias' then 'Notícias' when '/secoes' then 'Seções' when '/autores' then 'Autores' when '/busca' then 'Busca' else null end) titulo,
      nt.autoria_texto autoria, count(*)::int n
      from visualizacoes v left join noticias nt on v.caminho = '/noticia/' || nt.id::text or v.caminho = '/noticia/' || nt.slug
      left join paginas pg on v.caminho = '/p/' || pg.id::text or v.caminho = '/p/' || pg.slug
      where v.em >= $1::timestamptz group by 1, 2, 3, 4 order by n desc limit 50`, [desde]);
    // código padronizado de cada linha: N = notícia, P = página, S = seção, A = autor (id do cadastro); as fixas mantêm o endereço
    const norm = (x) => String(x || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[-_]+/g, ' ').replace(/\s+/g, ' ').trim();
    const dec = (x) => { try { return decodeURIComponent(x); } catch (e) { return x; } };
    const cats = (await q('select id, nome from categorias')).map((c) => ({ id: c.id, nome: c.nome, k: norm(c.nome) }));
    const usrs = (await q('select id, nome from usuarios')).map((c) => ({ id: c.id, nome: c.nome, k: norm(c.nome) }));
    const acha = (lista, k) => lista.find((c) => c.k === k) || lista.find((c) => c.k.startsWith(k) || k.startsWith(c.k));
    r.top = r.top.map((x) => {
      const cam = dec(x.caminho);
      let ref = null, titulo = x.titulo;
      if (x.noticia_id) ref = 'N' + x.noticia_id;
      else if (/^\/p\/\d+$/.test(cam)) ref = 'P' + cam.slice(3);
      else if (cam.startsWith('/categoria/')) { const nome = cam.slice(11), c = acha(cats, norm(nome)); ref = c ? 'S' + c.id : 'S—'; titulo = 'Seção: ' + (c ? c.nome : nome); }
      else if (cam.startsWith('/autor/')) { const nome = cam.slice(7).split(';')[0], c = acha(usrs, norm(nome)); ref = c ? 'A' + c.id : 'A—'; titulo = 'Autor: ' + (c ? c.nome : nome); }
      return { ...x, ref: ref || x.caminho, titulo: titulo || cam };
    });
    return json(r);
  }

  if (m[0] === 'ia-opcoes' && metodo === 'GET') return json(ITENS_IA);

  // ---------- categorias
  if (m[0] === 'categorias') {
    if (metodo === 'GET') return json(await q('select c.id, c.nome, (select count(*)::int from noticias n where n.categoria = c.nome) as materias from categorias c order by c.nome'));
    const x = exigeArea('noticias'); if (x) return x;
    if (metodo === 'POST') {
      const nome = t((await corpo()).nome, 60);
      if (!nome) return json({ erro: 'Informe o nome.' }, 400);
      await q('insert into categorias (nome) values ($1) on conflict do nothing', [nome]);
      return json({ ok: true, nome }, 201);
    }
    if (metodo === 'PUT' && id) {
      const nome = t((await corpo()).nome, 60);
      if (!nome) return json({ erro: 'Informe o nome.' }, 400);
      return comUnico(async () => {
        const [antes] = await q('select nome from categorias where id = $1', [id]);
        if (!antes) return json({ erro: 'Não encontrada' }, 404);
        await q('update categorias set nome = $2 where id = $1', [id, nome]);
        await q('update noticias set categoria = $2 where categoria = $1', [antes.nome, nome]);
        return json({ ok: true, nome });
      });
    }
    if (metodo === 'DELETE' && id) {
      const [c] = await q('select nome from categorias where id = $1', [id]);
      if (!c) return json({ erro: 'Não encontrada' }, 404);
      const [{ n }] = await q('select count(*)::int n from noticias where categoria = $1', [c.nome]);
      if (n) return json({ erro: `Há ${n} matéria(s) nesta categoria. Renomeie-a ou mude as matérias antes de excluir.` }, 400);
      await q('delete from categorias where id = $1', [id]);
      return json({ ok: true });
    }
  }

  // ---------- notícias
  if (m[0] === 'noticias') {
    const editor = podeArea('noticias');
    const coord = u.perfis.includes('Coordenador');
    const lider = podeArea('revisao');
    const autor = podeArea('escrever') || lider;
    if (!editor && !autor) return json({ erro: 'Seu perfil não tem acesso a esta área.' }, 403);
    // o Líder só revisa matérias de quem ele lidera (usuarios.lider_id); o Coordenador revisa todas
    const liderados = lider && !coord ? (await q('select id from usuarios where lider_id = $1', [u.id])).map((r) => r.id) : [];
    const podeVer = (n) => editor || n.criado_por === u.id || (lider && liderados.includes(n.criado_por) && ['enviada', 'aprovada'].includes(n.status));

    // sobe uma imagem da matéria ao Drive com o nome NNNN_II (NNNN = número da matéria, II = número da imagem nela)
    if (id && m[2] === 'imagem' && metodo === 'POST') {
      const [n] = await q('select id, criado_por, status from noticias where id = $1', [id]);
      if (!n || !podeVer(n)) return json({ erro: 'Matéria não encontrada.' }, 404);
      const b = await corpo(), base64 = String(b.imagem || '').replace(/^data:image\/jpeg;base64,/, '');
      if (!/^[A-Za-z0-9+/]+={0,2}$/.test(base64) || base64.length < 100 || base64.length > 5500000 || !base64.startsWith('/9j/')) return json({ erro: 'Imagem inválida ou grande demais (JPEG, até ~4 MB).' }, 400);
      if (!driveConfigurado(env)) return json({ erro: 'O envio ao Drive não está configurado (Apps Script).' }, 501);
      const [{ seq }] = await q('update noticias set imagens_seq = coalesce(imagens_seq, 0) + 1 where id = $1 returning imagens_seq as seq', [id]);
      const nome = `${String(id).padStart(4, '0')}_${String(seq).padStart(2, '0')}`;
      try {
        const fid = await enviarFoto(env, { nome: `${nome}.jpg`, base64, pasta: await pastaImagens(env, q) });
        return json({ ok: true, drive_id: fid, arquivo: `${nome}.jpg` });
      } catch (e) { return json({ erro: e.message }, 502); }
    }
    // pesquisa em qualquer campo da matéria (título, subtítulo, palavras-chave, texto, autoria, fotos, legendas, seção, situação, datas, observações, autor, endereço, número)
    if (metodo === 'GET' && m[1] === 'busca') {
      const termo = t(url.searchParams.get('q'), 120);
      if (!termo) return json([]);
      const filtro = editor ? '' : lider ? `and (n.criado_por = $2 or (n.status = 'enviada' and n.criado_por in (select id from usuarios where lider_id = $2)))` : 'and n.criado_por = $2';
      const campos = `concat_ws(' ', n.id::text, n.slug, n.titulo, n.subtitulo, n.palavras_chave, n.categoria, n.autoria_texto, n.autoria_fotos, n.status, n.obs_revisao, n.imagem_legenda, n.blocos::text, u.nome, to_char(n.publicada_em at time zone 'America/Cuiaba', 'DD/MM/YYYY HH24:MI'), to_char(n.criado_em at time zone 'America/Cuiaba', 'DD/MM/YYYY HH24:MI'), case when n.destaque then 'destaque' end)`;
      const rows = await q(`select n.id from noticias n left join usuarios u on u.id = n.criado_por where ${SEM_ACENTO(campos)} like '%' || ${SEM_ACENTO('$1')} || '%' ${filtro} limit 1000`, editor ? [termo] : [termo, u.id]);
      return json(rows.map((r) => Number(r.id)));
    }
    if (metodo === 'GET' && !m[1]) {
      const filtro = editor ? '' : lider ? `where n.criado_por = $1 or (n.status = 'enviada' and n.criado_por in (select id from usuarios where lider_id = $1))` : 'where n.criado_por = $1';
      const rows = await q(`select n.id, n.slug, n.titulo, n.status, n.publicada_em, n.criado_em, n.criado_por as autor_id, u.nome as criado_por, n.autoria_texto, n.categoria, (select round(avg(a.nota)::numeric, 2)::float8 from avaliacoes a where a.noticia_id = n.id) media, (select count(*)::int from avaliacoes a where a.noticia_id = n.id) votos, (select coalesce(sum(a.nota), 0)::int from avaliacoes a where a.noticia_id = n.id) estrelas_soma from noticias n left join usuarios u on u.id = n.criado_por ${filtro} order by coalesce(n.publicada_em, n.criado_em) desc limit 500`, editor ? [] : [u.id]);
      const st = url.searchParams.get('status');
      const sts = st ? st.split(',') : null;
      return json(sts ? rows.filter((r) => sts.includes(r.status)) : rows);
    }
    if (metodo === 'GET' && id) {
      const [n] = await q('select * from noticias where id = $1', [id]);
      if (!n) return json({ erro: 'Não encontrada' }, 404);
      if (!podeVer(n)) return json({ erro: 'Sem acesso a esta matéria.' }, 403);
      n.somente_leitura = !editor && !(n.criado_por === u.id && n.status === 'rascunho');
      n.pode_revisar = (lider || coord) && (n.status === 'enviada' || (coord && n.status === 'aprovada')) && (coord || (n.criado_por !== u.id && liderados.includes(n.criado_por)));
      return json(n);
    }
    if (metodo === 'DELETE' && id) {
      const [n] = await q('select criado_por, status from noticias where id = $1', [id]);
      if (!n) return json({ erro: 'Não encontrada' }, 404);
      if (!editor && !(n.criado_por === u.id && n.status === 'rascunho')) return json({ erro: 'Sem permissão para excluir.' }, 403);
      await q('delete from noticias where id = $1', [id]);
      return json({ ok: true });
    }

    // publicação direta (só Coordenador): uma matéria ou várias de uma vez
    const publicarUma = async (nid) => {
      const [n] = await q('select id, titulo, status, blocos from noticias where id = $1', [nid]);
      if (!n) return { id: nid, ok: false, erro: 'Não encontrada.' };
      if (n.status === 'publicada') return { id: nid, ok: false, erro: 'Já está publicada.' };
      if (!['enviada', 'aprovada'].includes(n.status)) return { id: nid, ok: false, erro: 'Só matérias enviadas ou aprovadas podem ser publicadas.' };
      const bl = typeof n.blocos === 'string' ? JSON.parse(n.blocos) : n.blocos;
      if (!Array.isArray(bl) || !bl.length) return { id: nid, ok: false, erro: 'A matéria não tem conteúdo.' };
      await q(`update noticias set status = 'publicada', publicada_em = coalesce(publicada_em, now()), enviada_em = coalesce(enviada_em, now()), atualizado_em = now() where id = $1`, [nid]);
      await lancarCreditos(q, nid);
      return { id: nid, ok: true };
    };
    if (metodo === 'POST' && m[1] === 'publicar-lote') {
      if (!coord) return json({ erro: 'Só o Coordenador publica matérias.' }, 403);
      const ids = [...new Set(((await corpo()).ids || []).map(Number).filter((x) => Number.isInteger(x) && x > 0))].slice(0, 200);
      if (!ids.length) return json({ erro: 'Selecione ao menos uma matéria.' }, 400);
      const resultados = [];
      for (const nid of ids) resultados.push(await publicarUma(nid));
      return json({ resultados, publicadas: resultados.filter((r) => r.ok).length });
    }
    if (metodo === 'POST' && id && m[2] === 'publicar') {
      if (!coord) return json({ erro: 'Só o Coordenador publica matérias.' }, 403);
      const r = await publicarUma(id);
      return r.ok ? json({ ok: true, status: 'publicada' }) : json({ erro: r.erro }, r.erro === 'Não encontrada.' ? 404 : 400);
    }
    // revisão: aprovar (Líder/Coordenador) e devolver ao autor
    if (metodo === 'POST' && id && m[2] === 'enviar') {
      if (!editor) return json({ erro: 'Sem permissão.' }, 403);
      const [n] = await q('select status, blocos from noticias where id = $1', [id]);
      if (!n) return json({ erro: 'Não encontrada' }, 404);
      if (n.status !== 'rascunho') return json({ erro: 'Só rascunhos podem ser enviados para revisão.' }, 400);
      const bl = typeof n.blocos === 'string' ? JSON.parse(n.blocos) : n.blocos;
      if (!Array.isArray(bl) || !bl.some((b) => b && b.tipo === 'texto' && String(b.texto || '').trim())) return json({ erro: 'A matéria ainda não tem conteúdo.' }, 400);
      await q(`update noticias set status = 'enviada', enviada_em = now(), atualizado_em = now() where id = $1`, [id]);
      await avisarRevisao(env, q, url, id);
      return json({ ok: true, status: 'enviada' });
    }
    if (metodo === 'POST' && id && (m[2] === 'aprovar' || m[2] === 'devolver')) {
      if (!lider && !coord) return json({ erro: 'Só Líder ou Coordenador revisam matérias.' }, 403);
      const [n] = await q('select criado_por, status from noticias where id = $1', [id]);
      if (!n) return json({ erro: 'Não encontrada' }, 404);
      if (n.criado_por === u.id && !coord) return json({ erro: 'Você não pode revisar a própria matéria.' }, 403);
      if (!coord && !liderados.includes(n.criado_por)) return json({ erro: 'Esta matéria não é de um creditante que você lidera.' }, 403);
      if (m[2] === 'aprovar') {
        if (n.status !== 'enviada') return json({ erro: 'Só matérias enviadas para revisão podem ser aprovadas.' }, 400);
        await q(`update noticias set status = 'aprovada', aprovada_por = $2, aprovada_em = now(), obs_revisao = null, atualizado_em = now() where id = $1`, [id, u.id]);
        await recalcularLideranca(q);
        return json({ ok: true, status: 'aprovada' });
      }
      if (n.status !== 'enviada' && !(coord && n.status === 'aprovada')) return json({ erro: 'Esta matéria não está em revisão.' }, 400);
      const obs = t((await corpo()).obs, 1000);
      await q(`update noticias set status = 'rascunho', aprovada_por = null, aprovada_em = null, obs_revisao = $2, atualizado_em = now() where id = $1`, [id, obs || null]);
      return json({ ok: true, status: 'rascunho' });
    }

    if ((metodo === 'POST' && !m[1]) || (metodo === 'PUT' && id && !m[2])) {
      const b = await corpo();
      let ex = null;
      if (metodo === 'PUT') {
        [ex] = await q('select status, criado_por from noticias where id = $1', [id]);
        if (!ex) return json({ erro: 'Não encontrada' }, 404);
        if (!editor && !(ex.criado_por === u.id && ex.status === 'rascunho')) return json({ erro: 'Só é possível editar suas matérias enquanto forem rascunho.' }, 403);
      }
      const d = {
        titulo: t(b.titulo, 200).toLocaleUpperCase('pt-BR'), subtitulo: t(b.subtitulo, 500), palavras: t(b.palavras_chave, 300),
        categoria: t(b.categoria, 60) || null, texto: t(b.autoria_texto, 120) || null, fotos: t(b.autoria_fotos, 120) || null,
        destaque: editor && !!b.destaque, data: editor ? dataOk(b.publicada_em) : null,
        blocos: limparBlocos(b.blocos),
        status: editor
          ? (b.publicado === true ? 'publicada' : b.acao === 'enviar' ? 'enviada' : ex && ['enviada', 'aprovada'].includes(ex.status) ? ex.status : 'rascunho')
          : (b.acao === 'enviar' ? 'enviada' : 'rascunho'),
      };
      if (!d.titulo) return json({ erro: 'Informe o título.' }, 400);
      d.ia = limparUsoIA(b.uso_ia);
      if (d.status === 'enviada' && !declarou(d.ia)) {
        const [g] = metodo === 'PUT' && b.uso_ia === undefined ? await q('select uso_ia from noticias where id = $1', [id]) : [];
        if (!declarou(g && g.uso_ia)) return json({ erro: 'Preencha a declaração de uso de IA (usei ou não usei) antes de enviar para revisão.' }, 400);
      }
      const ignorar = Array.isArray(b.ignorar_ids) ? b.ignorar_ids.map(Number).filter(Number.isFinite) : [];
      const parecidas = await acharSimilares(q, d.titulo, d.blocos, metodo === 'PUT' ? id : null, ignorar);
      if (parecidas.length) return json({ erro: 'Esta matéria parece repetida.', repetida: true, similares: parecidas }, 409);
      d.blocos = await converterTabelas(d.blocos, env, 'tabela');
      if (d.status === 'enviada' && !d.blocos.length) return json({ erro: 'Escreva o conteúdo antes de enviar para revisão.' }, 400);
      if (d.categoria) {
        if (editor) await q('insert into categorias (nome) values ($1) on conflict do nothing', [d.categoria]);
        else if (!(await q('select 1 from categorias where nome = $1', [d.categoria])).length) d.categoria = null;
      }
      const capa = capaDe(d.blocos);
      const comuns = [d.titulo, d.subtitulo, d.palavras, d.categoria, d.texto, d.fotos, d.destaque, d.status, d.data, JSON.stringify(d.blocos), capa.id, capa.legenda];
      return comUnico(async () => {
        let r;
        if (metodo === 'POST') {
          const slug = await slugLivre(q, 'noticias', slugify(d.titulo));
          [r] = await q(
            `insert into noticias (slug, titulo, subtitulo, palavras_chave, categoria, autoria_texto, autoria_fotos, destaque, status, publicada_em, blocos, imagem_drive_id, imagem_legenda, criado_por)
             values ($1,$2,$3,$4,$5,$6,$7,$8,$9, case when $9 = 'publicada' then coalesce($10::timestamptz, now()) else $10::timestamptz end, $11::jsonb, $12, $13, $14) returning id, slug`,
            [slug, ...comuns, u.id]);
          if (d.ia) await q('update noticias set uso_ia = $2::jsonb where id = $1', [r.id, JSON.stringify(d.ia)]);
          if (d.status === 'publicada') await lancarCreditos(q, r.id);
          if (d.status === 'enviada') await avisarRevisao(env, q, url, r.id);
          return json(r, 201);
        }
        if (editor) {
          const novoSlug = typeof b.slug === 'string' && slugOk(b.slug.trim()) ? b.slug.trim() : null;
          [r] = await q(
            `update noticias set titulo=$2, subtitulo=$3, palavras_chave=$4, categoria=$5, autoria_texto=$6, autoria_fotos=$7, destaque=$8, status=$9,
               publicada_em = case when $9 = 'publicada' then coalesce($10::timestamptz, publicada_em, now()) else coalesce($10::timestamptz, publicada_em) end,
               blocos=$11::jsonb, imagem_drive_id=$12, imagem_legenda=$13, slug = coalesce($14, slug), atualizado_em = now()
             where id = $1 returning id, slug, publicada_em`,
            [id, ...comuns, novoSlug]);
          if (d.ia) await q('update noticias set uso_ia = $2::jsonb where id = $1', [id, JSON.stringify(d.ia)]);
          if (d.status === 'publicada' && ex.status !== 'publicada') await lancarCreditos(q, id);
          if (d.status === 'enviada' && ex.status !== 'enviada') await avisarRevisao(env, q, url, id);
          return json(r);
        }
        [r] = await q(
          `update noticias set titulo=$2, subtitulo=$3, palavras_chave=$4, categoria=$5, autoria_texto=$6, autoria_fotos=$7, status=$8,
             blocos=$9::jsonb, imagem_drive_id=$10, imagem_legenda=$11, obs_revisao = case when $8 = 'enviada' then null else obs_revisao end, atualizado_em = now()
           where id = $1 returning id, slug, status`,
          [id, d.titulo, d.subtitulo, d.palavras, d.categoria, d.texto, d.fotos, d.status, JSON.stringify(d.blocos), capa.id, capa.legenda]);
        if (d.ia) await q('update noticias set uso_ia = $2::jsonb where id = $1', [id, JSON.stringify(d.ia)]);
        if (d.status === 'enviada' && ex.status !== 'enviada') await avisarRevisao(env, q, url, id);
        return json(r);
      });
    }
  }

  // ---------- créditos
  if (m[0] === 'creditos' && metodo === 'GET') {
    await recalcularLideranca(q);
    if (m[1] === 'meu') {
      const extrato = await q('select id, noticia_id, noticia_titulo, papel, valor::float8 valor, criado_em from creditos where usuario_id = $1 order by criado_em desc limit 500', [u.id]);
      const [pr] = await q(`select u.meta_materias, (select count(*)::int from noticias n where ${DOS_AUTORES} and n.status in ('aprovada','publicada')) validadas from usuarios u where u.id = $1`, [u.id]);
      const cfg = await valoresCredito(q);
      return json({ saldo: extrato.reduce((s, r) => s + r.valor, 0), extrato, validadas: pr ? pr.validadas : 0, meta_materias: pr ? pr.meta_materias : null, cfg: { autor: cfg.autor, meta_materias: cfg.meta_materias, meta_creditos: cfg.meta_creditos } });
    }
    const x = exige(); if (x) return x; // só Coordenador
    // relatório final: resumo por autor, matérias publicadas de cada autor e quem ainda não publicou
    if (m[1] === 'relatorio') {
      const cfg = await valoresCredito(q);
      const autores = await q(`select u.id, u.nome, u.email, u.perfis, u.ativo, u.meta_materias, (select l.nome from usuarios l where l.id = u.lider_id) lider,
        coalesce((select sum(c.valor) from creditos c where c.usuario_id = u.id), 0)::float8 saldo,
        (select count(*)::int from noticias n where ${DOS_AUTORES} and n.status = 'publicada') publicadas,
        (select count(*)::int from noticias n where ${DOS_AUTORES} and n.status in ('rascunho','enviada','aprovada')) em_andamento,
        (select coalesce(sum(a.nota), 0)::int from avaliacoes a join noticias n on n.id = a.noticia_id where ${DOS_AUTORES} and n.status = 'publicada') estrelas_soma,
        (select count(*)::int from avaliacoes a join noticias n on n.id = a.noticia_id where ${DOS_AUTORES} and n.status = 'publicada') estrelas_votos
        from usuarios u where u.perfis && array['Creditante','Líder','Aluno TCC']::text[] or u.id in (select usuario_id from creditos) order by u.nome`);
      const materias = await q(`select u.id uid, u.nome autor, n.id, n.titulo, n.categoria, n.publicada_em, n.autoria_texto,
        coalesce((select sum(c.valor) from creditos c where c.noticia_id = n.id and c.usuario_id = u.id), 0)::float8 creditos,
        coalesce((select sum(a.nota) from avaliacoes a where a.noticia_id = n.id), 0)::int estrelas_soma,
        (select count(*)::int from avaliacoes a where a.noticia_id = n.id) estrelas_votos
        from usuarios u join noticias n on n.status = 'publicada' and ${DOS_AUTORES} order by u.nome, n.publicada_em`);
      return json({ cfg, autores, materias });
    }
    if (m[1] === 'usuario' && m[2] && /^\d+$/.test(m[2])) {
      const [p] = await q('select id, nome, email from usuarios where id = $1', [parseInt(m[2], 10)]);
      if (!p) return json({ erro: 'Não encontrado' }, 404);
      const extrato = await q('select id, noticia_id, noticia_titulo, papel, valor::float8 valor, criado_em from creditos where usuario_id = $1 order by criado_em desc limit 500', [p.id]);
      return json({ usuario: p, saldo: extrato.reduce((s, r) => s + r.valor, 0), extrato });
    }
    if (!m[1]) return json(await q(`select u.id, u.nome, u.email, u.perfis, u.ativo, u.meta_materias, coalesce(sum(c.valor), 0)::float8 saldo, count(c.id)::int lancamentos,
      (select count(*)::int from noticias n where ${DOS_AUTORES} and n.status in ('enviada','aprovada','publicada')) enviadas,
      (select count(*)::int from noticias n where ${DOS_AUTORES} and n.status in ('aprovada','publicada')) validadas,
      (select coalesce(sum(a.nota), 0)::int from avaliacoes a join noticias n on n.id = a.noticia_id where ${DOS_AUTORES}) estrelas_soma,
      (select count(*)::int from avaliacoes a join noticias n on n.id = a.noticia_id where ${DOS_AUTORES}) estrelas_votos
      from usuarios u left join creditos c on c.usuario_id = u.id
      where u.perfis && array['Creditante','Líder','Professor'] or c.id is not null group by u.id order by saldo desc, u.nome`));
  }
  if (m[0] === 'configuracoes' && m[1] === 'script' && metodo === 'GET') {
    const x = exige(); if (x) return x;
    const cfgPasta = ((await q(`select valor from configuracoes where chave = 'drive_pasta_imagens'`))[0] || {}).valor;
    const pasta = driveId(cfgPasta || env.DRIVE_FOLDER_ID || env.DRIVE_TABELAS_PASTA || '');
    const codigo = validDriveId(pasta) ? APPS_SCRIPT.replace(/const PASTA = '[^']*';/, `const PASTA = '${pasta}';`) : APPS_SCRIPT;
    return json({ codigo });
  }

  if (m[0] === 'configuracoes' && m[1] === 'acesso') {
    const x = exige(); if (x) return x; // só Coordenador
    if (metodo === 'GET') return json({ areas: AREAS.map((a) => ({ id: a.id, menu: a.menu, rotulo: a.rotulo })), perfis: PERFIS.filter((p) => p !== 'Coordenador'), matriz });
    if (metodo === 'PUT') {
      const b = (await corpo()).matriz || {};
      const nova = Object.fromEntries(AREAS.map((a) => [a.id, (Array.isArray(b[a.id]) ? b[a.id] : matriz[a.id]).filter((p) => PERFIS.includes(p) && p !== 'Coordenador')]));
      await q(`insert into configuracoes (chave, valor) values ('matriz_acesso', $1) on conflict (chave) do update set valor = excluded.valor`, [JSON.stringify(nova)]);
      return json({ ok: true });
    }
  }
  if (m[0] === 'configuracoes' && m[1] === 'geral') {
    { const x = exige(); if (x) return x; }
    const estado = async () => {
      const c = (await q(`select valor from configuracoes where chave = 'drive_pasta_imagens'`))[0];
      const mc = (await q(`select valor from configuracoes where chave = 'manutencao'`))[0];
      return {
        manutencao: mc ? mc.valor === '1' : env.MANUTENCAO === '1',
        aviso_noticias: ((await q(`select valor from configuracoes where chave = 'aviso_noticias'`))[0] || { valor: AVISO_PADRAO }).valor,
        ga_id: ((await q(`select valor from configuracoes where chave = 'ga_id'`))[0] || {}).valor || '',
        pasta_imagens: c ? c.valor : '', pasta_padrao: env.DRIVE_FOLDER_ID || env.DRIVE_TABELAS_PASTA || '',
        apps_editor: env.APPS_SCRIPT_EDITOR || '', apps_script: !!(env.GDRIVE_APPS_URL && env.GDRIVE_APPS_TOKEN), google_api_key: !!env.GOOGLE_API_KEY, conta_servico: !!env.GDRIVE_SA_JSON,
      };
    };
    if (metodo === 'GET') return json(await estado());
    if (metodo === 'PUT') {
      const b = await corpo();
      if (typeof b.manutencao === 'boolean') {
        await q(`insert into configuracoes (chave, valor) values ('manutencao', $1) on conflict (chave) do update set valor = excluded.valor`, [b.manutencao ? '1' : '0']);
        return json(await estado());
      }
      if (typeof b.aviso_noticias === 'string') {
        await q(`insert into configuracoes (chave, valor) values ('aviso_noticias', $1) on conflict (chave) do update set valor = excluded.valor`, [b.aviso_noticias.trim().slice(0, 1500)]);
        return json(await estado());
      }
      if (typeof b.ga_id === 'string') {
        const id = b.ga_id.trim().toUpperCase();
        if (id && !/^G-[A-Z0-9]{4,14}$/.test(id)) return json({ erro: 'ID inválido. Use o ID de métricas do GA4, no formato G-XXXXXXXXXX.' }, 400);
        await q(`insert into configuracoes (chave, valor) values ('ga_id', $1) on conflict (chave) do update set valor = excluded.valor`, [id]);
        return json(await estado());
      }
      const pasta = b.pasta_imagens ? driveId(String(b.pasta_imagens)) : '';
      if (pasta && !validDriveId(pasta)) return json({ erro: 'Link ou ID de pasta inválido.' }, 400);
      await q(`insert into configuracoes (chave, valor) values ('drive_pasta_imagens', $1) on conflict (chave) do update set valor = excluded.valor`, [pasta]);
      return json(await estado());
    }
  }

  if (m[0] === 'configuracoes' && m[1] === 'creditos') {
    const x = exige(); if (x) return x;
    if (metodo === 'GET') return json(await valoresCredito(q));
    if (metodo === 'PUT') {
      const b = await corpo();
      const n = (v) => { const x = Number(String(v).replace(',', '.')); return Number.isFinite(x) && x >= 0 && x <= 1000 ? x : null; };
      const a = n(b.autor), l = n(b.lider), mm = n(b.meta_materias ?? 0), mc = n(b.meta_creditos ?? 0);
      if (a === null || l === null || mm === null || mc === null) return json({ erro: 'Informe valores numéricos entre 0 e 1000.' }, 400);
      const pa = PERFIS.filter((p) => Array.isArray(b.perfis_autor) && b.perfis_autor.includes(p));
      const pl = PERFIS.filter((p) => Array.isArray(b.perfis_lider) && b.perfis_lider.includes(p));
      const linhas = [['credito_autor', a], ['credito_lider', l], ['credito_meta_materias', mm], ['credito_meta_creditos', mc], ['credito_perfis_autor', pa.join(',')], ['credito_perfis_lider', pl.join(',')]];
      for (const [k, v] of linhas) await q(`insert into configuracoes (chave, valor) values ($1, $2) on conflict (chave) do update set valor = excluded.valor`, [k, String(v)]);
      return json(await valoresCredito(q));
    }
  }

  // ---------- páginas dinâmicas
  if (m[0] === 'paginas') {
    const x = exigeArea('paginas'); if (x) return x;
    if (metodo === 'GET' && !m[1])
      return json(await q(`select p.id, p.slug, p.titulo, p.status, p.criado_em, p.atualizado_em, u.nome as criado_por from paginas p left join usuarios u on u.id = p.criado_por order by p.id desc limit 500`));
    if (metodo === 'GET' && id) {
      const [p] = await q('select * from paginas where id = $1', [id]);
      return p ? json(p) : json({ erro: 'Não encontrada' }, 404);
    }
    if (metodo === 'DELETE' && id) { await q('delete from paginas where id = $1', [id]); return json({ ok: true }); }
    if ((metodo === 'POST' && !m[1]) || (metodo === 'PUT' && id)) {
      const b = await corpo();
      const titulo = t(b.titulo, 200);
      if (!titulo) return json({ erro: 'Informe o título.' }, 400);
      const status = b.publicado === true ? 'publicada' : 'rascunho';
      const blocos = JSON.stringify(await converterTabelas(limparBlocos(b.blocos), env, 'tabela-pagina'));
      return comUnico(async () => {
        if (metodo === 'POST') {
          const slug = await slugLivre(q, 'paginas', slugify(titulo));
          const [p] = await q('insert into paginas (slug, titulo, blocos, status, criado_por) values ($1,$2,$3::jsonb,$4,$5) returning id, slug', [slug, titulo, blocos, status, u.id]);
          return json(p, 201);
        }
        const novoSlug = typeof b.slug === 'string' && slugOk(b.slug.trim()) ? b.slug.trim() : null;
        const r = await q('update paginas set titulo=$2, blocos=$3::jsonb, status=$4, slug=coalesce($5, slug), atualizado_em=now() where id=$1 returning id, slug', [id, titulo, blocos, status, novoSlug]);
        return r.length ? json(r[0]) : json({ erro: 'Não encontrada' }, 404);
      });
    }
  }

  // ---------- organograma (só Coordenador): quem lidera quem, com função e tema; professores sem função ficam de fora
  // estrutura do banco (tabelas, campos, chaves) + quais telas usam cada tabela e campo (varredura do código: scripts/gerar-mapa-dados.mjs)
  if (m[0] === 'banco' && m[1] === 'estrutura' && metodo === 'GET') {
    const x = exige(); if (x) return x;
    const cols = await q(`select table_name t, column_name c, data_type tipo, is_nullable = 'YES' nulo, column_default padrao from information_schema.columns where table_schema = 'public' order by table_name, ordinal_position`);
    const chaves = await q(`select tc.table_name t, kcu.column_name c, tc.constraint_type k, ccu.table_name ft, ccu.column_name fc
      from information_schema.table_constraints tc
      join information_schema.key_column_usage kcu on kcu.constraint_name = tc.constraint_name and kcu.table_schema = tc.table_schema
      left join information_schema.constraint_column_usage ccu on ccu.constraint_name = tc.constraint_name and tc.constraint_type = 'FOREIGN KEY'
      where tc.table_schema = 'public' and tc.constraint_type in ('PRIMARY KEY', 'FOREIGN KEY')`);
    const nomes = [...new Set(cols.map((c) => c.t))].filter((n) => /^[a-z_][a-z0-9_]*$/.test(n));
    const cont = nomes.length ? await q(nomes.map((n) => `select '${n}' t, count(*)::int n from "${n}"`).join(' union all ')) : [];
    const linhas = Object.fromEntries(cont.map((c) => [c.t, c.n]));
    const tabelas = nomes.map((n) => ({
      nome: n, linhas: linhas[n] ?? null,
      telas: (MAPA_DADOS.tabelas[n] || {}).telas || [],
      colunas: cols.filter((c) => c.t === n).map((c) => {
        const ks = chaves.filter((k) => k.t === n && k.c === c.c);
        return { nome: c.c, tipo: c.tipo, nulo: c.nulo, padrao: c.padrao, pk: ks.some((k) => k.k === 'PRIMARY KEY'),
          fk: (ks.find((k) => k.k === 'FOREIGN KEY') || {}).ft ? ks.find((k) => k.k === 'FOREIGN KEY').ft + '.' + ks.find((k) => k.k === 'FOREIGN KEY').fc : null,
          telas: ((MAPA_DADOS.tabelas[n] || {}).colunas || {})[c.c] || null };
      }),
    }));
    const tam = await q(`select c.relname t, pg_total_relation_size(c.oid)::bigint b from pg_class c join pg_namespace n on n.oid = c.relnamespace where n.nspname = 'public' and c.relkind = 'r'`);
    const bytes = Object.fromEntries(tam.map((r) => [r.t, Number(r.b)]));
    tabelas.forEach((t) => { t.bytes = bytes[t.nome] ?? 0; });
    const ligacoes = [
      ...chaves.filter((k) => k.k === 'FOREIGN KEY' && k.ft).map((k) => ({ de: k.t, para: k.ft, campo: k.c + ' → ' + k.ft + '.' + k.fc, tipo: 'fk' })),
      ...LIGACOES_LOGICAS.map((l) => ({ ...l, tipo: 'logica' })),
    ].filter((l) => nomes.includes(l.de) && nomes.includes(l.para));
    const listados = new Set(GRUPOS_BANCO.flatMap((g) => g.tabelas));
    const grupos = GRUPOS_BANCO.map((g) => ({ ...g, tabelas: g.tabelas.filter((n) => nomes.includes(n)) })).filter((g) => g.tabelas.length);
    const outros = nomes.filter((n) => !listados.has(n)); if (outros.length) grupos.push({ nome: 'Outros', cor: '#6b7280', tabelas: outros });
    return json({ gerado_em: MAPA_DADOS.gerado_em, tabelas, grupos, ligacoes });
  }

  if (m[0] === 'organograma' && metodo === 'GET') {
    const x = exigeArea('organograma'); if (x) return x;
    return json(await q(`select u.id, u.nome, u.perfis, u.ativo, u.lider_id, u.funcao, u.tema, u.ordem_org, u.foto_drive_id,
      coalesce((select array_agg(n.id) from noticias n where n.status = 'publicada' and ${DOS_AUTORES}), '{}') pub,
      (select count(*)::int from noticias n where n.status in ('rascunho', 'enviada', 'aprovada') and ${DOS_AUTORES}) andamento
      from usuarios u where u.funcao is not null or u.perfis <> array['Professor']::text[] order by coalesce(u.ordem_org, 999), u.nome`));
  }

  // ---------- usuários (só Coordenador)
  // ---------- autores disponíveis para a autoria (creditantes e líderes ativos)
  if (m[0] === 'autores' && metodo === 'GET') {
    const x = exigeArea('imagens'); if (x) return x;
    return json(await q(`select id, nome from usuarios where ativo and (perfis && array['Creditante','Líder','Professor']) order by nome`));
  }

  // ---------- acessos: batimento enviado pelo painel enquanto o usuário usa
  if (m[0] === 'ping' && metodo === 'POST') {
    const pagina = String((await corpo()).pagina || '').slice(0, 80);
    const [a] = await q(`select id from acessos where usuario_id = $1 and fim > now() - interval '10 minutes' order by fim desc limit 1`, [u.id]);
    if (a) await q(`update acessos set fim = now(), ultima_pagina = $2 where id = $1`, [a.id, pagina]);
    else await q(`insert into acessos (usuario_id, ultima_pagina) values ($1, $2)`, [u.id, pagina]);
    return json({ ok: true });
  }

  // ---------- sugestões (qualquer usuário logado envia; só o Coordenador gerencia) e melhorias (Evoluir)
  if (m[0] === 'sugestoes') {
    if (metodo === 'POST' && !m[1]) {
      const b = await corpo();
      const texto = String(b.texto || '').trim().slice(0, 2000), pagina = String(b.pagina || '').trim().slice(0, 120);
      if (texto.length < 5) return json({ erro: 'Descreva a sugestão (mínimo de 5 caracteres).' }, 400);
      await q(`insert into sugestoes (usuario_id, usuario_nome, pagina, texto) values ($1, $2, $3, $4)`, [u.id, u.nome, pagina || '—', texto]);
      return json({ ok: true });
    }
    const x = exige(); if (x) return x;
    if (metodo === 'GET') return json({
      sugestoes: await q(`select id, usuario_nome, pagina, texto, status, resposta, criado_em from sugestoes order by (status = 'pendente') desc, criado_em desc limit 500`),
      melhorias: await q(`select id, titulo, descricao, sugestao_id, criado_em from melhorias order by criado_em desc limit 500`),
    });
    if (metodo === 'PUT' && id) {
      const b = await corpo();
      const status = ['pendente', 'feito', 'negado'].includes(b.status) ? b.status : null;
      if (!status) return json({ erro: 'Situação inválida.' }, 400);
      await q(`update sugestoes set status = $2, resposta = $3, atualizado_em = now() where id = $1`, [id, status, String(b.resposta || '').trim().slice(0, 1000) || null]);
      return json({ ok: true });
    }
    if (metodo === 'DELETE' && id) { await q('delete from sugestoes where id = $1', [id]); return json({ ok: true }); }
  }

  if (m[0] === 'usuarios') {
    const x = exige(); if (x) return x; // sem perfis extras: só Coordenador passa
    if (metodo === 'GET' && !m[1]) return json(await q(`select u.id, u.nome, u.email, u.perfis, u.ativo, u.ultimo_acesso, u.meta_materias, u.lider_id, (select l.nome from usuarios l where l.id = u.lider_id) lider_nome,
      u.cra::float8 cra, u.extensao_pendente, u.celular, u.areas_ordem, u.historico_emitido_em, u.pre_inscricao_em,
      (u.foto_drive_id is not null and u.foto_drive_id <> '') as tem_foto, (u.bio is not null and btrim(u.bio) <> '') as tem_bio,
      (select count(*) from acessos a where a.usuario_id = u.id)::int as acessos,
      (select coalesce(sum(extract(epoch from a.fim - a.inicio)), 0)::int from acessos a where a.usuario_id = u.id) as segundos,
      (select max(a.fim) from acessos a where a.usuario_id = u.id) as ultima_atividade
      from usuarios u order by u.id`));
    if (metodo === 'GET' && id) {
      const [r] = await q('select id, nome, email, perfis, ativo, meta_materias, lider_id, bio, foto_drive_id, funcao, tema, ordem_org from usuarios where id = $1', [id]);
      return r ? json(r) : json({ erro: 'Não encontrado' }, 404);
    }
    if (metodo === 'POST' && id && m[2] === 'ativo') {
      const b = await corpo();
      const ativo = b.ativo === true;
      if (!ativo && id === u.id) return json({ erro: 'Você não pode desativar o próprio usuário.' }, 400);
      if (!ativo && !(await haOutroCoordenador(q, id)) && (await q(`select 1 from usuarios where id = $1 and 'Coordenador' = any(perfis) and ativo`, [id])).length) return json({ erro: 'É preciso manter ao menos um Coordenador ativo.' }, 400);
      const r = await q('update usuarios set ativo = $2 where id = $1 returning id, ativo', [id, ativo]);
      if (!r.length) return json({ erro: 'Não encontrado' }, 404);
      if (!ativo) await q('delete from sessoes where usuario_id = $1', [id]);
      return json(r[0]);
    }
    if ((metodo === 'POST' && !m[1]) || (metodo === 'PUT' && id)) {
      const b = await corpo();
      const nome = t(b.nome, 120), email = t(b.email, 200).toLowerCase(), senha = String(b.senha || '');
      const perfis = PERFIS.filter((p) => Array.isArray(b.perfis) && b.perfis.includes(p));
      const ativo = b.ativo !== false;
      const mm = b.meta_materias === '' || b.meta_materias == null ? null : Math.round(Number(b.meta_materias));
      if (mm !== null && !(mm >= 0 && mm <= 1000)) return json({ erro: 'A meta de matérias deve ser um número entre 0 e 1000.' }, 400);
      let liderId = b.lider_id === '' || b.lider_id == null ? null : parseInt(b.lider_id, 10);
      if (liderId !== null) {
        if (!Number.isInteger(liderId) || liderId === id) return json({ erro: 'Líder inválido.' }, 400);
        if (!(await q(`select 1 from usuarios where id = $1 and ('Líder' = any(perfis) or 'Coordenador' = any(perfis) or 'Vice-coordenador' = any(perfis))`, [liderId])).length) return json({ erro: 'O líder escolhido precisa ter o perfil Líder, Vice-coordenador ou Coordenador.' }, 400);
      }
      const funcao = t(b.funcao, 80) || null, tema = t(b.tema, 120) || null;
      const ordem = b.ordem_org === '' || b.ordem_org == null ? null : Math.round(Number(b.ordem_org));
      if (ordem !== null && !(ordem >= 0 && ordem <= 999)) return json({ erro: 'A ordem no organograma deve ser um número entre 0 e 999.' }, 400);
      if (!nome || !emailOk(email)) return json({ erro: 'Informe nome e e-mail válido.' }, 400);
      if (metodo === 'POST' && senha.length < 10) return json({ erro: 'A senha precisa ter 10 caracteres ou mais.' }, 400);
      if (metodo === 'PUT' && senha && senha.length < 10) return json({ erro: 'A senha precisa ter 10 caracteres ou mais.' }, 400);
      return comUnico(async () => {
        if (metodo === 'POST') {
          const [r] = await q('insert into usuarios (nome, email, senha_hash, perfis, ativo, meta_materias, lider_id, funcao, tema, ordem_org) values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10) returning id', [nome, email, await hashSenha(senha), perfis, ativo, mm, liderId, funcao, tema, ordem]);
          return json(r, 201);
        }
        const temCoord = perfis.includes('Coordenador') || perfis.includes('Vice-coordenador');
        if (id === u.id && (!ativo || !temCoord)) return json({ erro: 'Você não pode remover seu próprio acesso de Coordenador nem se desativar.' }, 400);
        const [alvo] = await q('select perfis from usuarios where id = $1', [id]);
        if (alvo && alvo.perfis.includes('Coordenador') && (!ativo || !perfis.includes('Coordenador')) && !(await haOutroCoordenador(q, id))) return json({ erro: 'É preciso manter ao menos um Coordenador ativo.' }, 400);
        const r = await q('update usuarios set nome=$2, email=$3, perfis=$4, ativo=$5, meta_materias=$6, lider_id=$7, funcao=$8, tema=$9, ordem_org=$10 where id=$1 returning id', [id, nome, email, perfis, ativo, mm, liderId, funcao, tema, ordem]);
        if (!r.length) return json({ erro: 'Não encontrado' }, 404);
        if (senha) await q('update usuarios set senha_hash=$2, trocar_senha=$3 where id=$1', [id, await hashSenha(senha), id !== u.id]);
        if (senha || !ativo) await q('delete from sessoes where usuario_id = $1', [id]);
        return json(r[0]);
      });
    }
    if (metodo === 'DELETE' && id) {
      if (id === u.id) return json({ erro: 'Você não pode excluir o próprio usuário.' }, 400);
      if (!(await haOutroCoordenador(q, id)) && (await q(`select 1 from usuarios where id = $1 and 'Coordenador' = any(perfis)`, [id])).length) return json({ erro: 'É preciso manter ao menos um Coordenador.' }, 400);
      await q('delete from usuarios where id = $1', [id]);
      return json({ ok: true });
    }
  }

  // ---------- notificações em pop: o painel pergunta o que houve desde a última vez que o usuário viu
  if (m[0] === 'notificacoes' && metodo === 'GET') {
    const bruto = new Date(url.searchParams.get('desde') || '');
    const agora = new Date();
    const desde = Number.isNaN(bruto.getTime()) || bruto > agora ? new Date(agora.getTime() - 24 * 3600e3) : new Date(Math.max(bruto.getTime(), agora.getTime() - 14 * 24 * 3600e3));
    const gestor = u.perfis.includes('Coordenador') || u.perfis.includes('Vice-coordenador');
    const lider = u.perfis.includes('Líder');
    const itens = [];
    if (gestor) {
      for (const r of await q(`select n.id, n.titulo, n.enviada_em em, coalesce(n.autoria_texto, x.nome) autor from noticias n left join usuarios x on x.id = n.criado_por
        where n.enviada_em > $1 and n.status = 'enviada' and n.criado_por is distinct from $2 order by n.enviada_em desc limit 20`, [desde, u.id]))
        itens.push({ tipo: 'enviada', id: r.id, titulo: r.titulo, autor: r.autor, em: r.em });
      for (const r of await q(`select id, nome, pre_inscricao_em em from usuarios where pre_inscricao_em > $1 and 'Candidato' = any(perfis) order by pre_inscricao_em desc limit 20`, [desde]))
        itens.push({ tipo: 'inscricao', id: r.id, titulo: r.nome, em: r.em });
    }
    if (lider) {
      const lids = (await q('select id from usuarios where lider_id = $1', [u.id])).map((r) => r.id);
      if (lids.length) {
        for (const r of await q(`select n.id, n.titulo, n.criado_em em, x.nome autor from noticias n join usuarios x on x.id = n.criado_por
          where n.criado_por = any($1::int[]) and n.criado_em > $2 and n.status = 'rascunho' order by n.criado_em desc limit 20`, [lids, desde]))
          itens.push({ tipo: 'rascunho', id: r.id, titulo: r.titulo, autor: r.autor, em: r.em });
        if (!gestor)
          for (const r of await q(`select n.id, n.titulo, n.enviada_em em, x.nome autor from noticias n join usuarios x on x.id = n.criado_por
            where n.criado_por = any($1::int[]) and n.enviada_em > $2 and n.status = 'enviada' order by n.enviada_em desc limit 20`, [lids, desde]))
            itens.push({ tipo: 'enviada', id: r.id, titulo: r.titulo, autor: r.autor, em: r.em });
      }
    }
    itens.sort((a, b) => new Date(b.em) - new Date(a.em));
    return json({ agora: agora.toISOString(), itens });
  }

  // ---------- índice XP (professores, creditantes, líderes e coordenadores): matérias publicadas, sugestões aceitas e dias de acesso
  if (m[0] === 'xp') {
    const ELEGIVEIS = [...new Set([...matriz.xp, 'Coordenador'])];
    const cfgs = Object.fromEntries((await q(`select chave, valor from configuracoes where chave like 'xp_%'`)).map((r) => [r.chave, r.valor]));
    const num = (v, pad) => (v !== undefined && v !== '' && Number.isFinite(Number(v)) && Number(v) >= 0 ? Number(v) : pad);
    const pesos = { materia: num(cfgs.xp_materia, 10), sugestao: num(cfgs.xp_sugestao, 5), acesso: num(cfgs.xp_acesso, 1) };
    if (m[1] === 'pesos' && metodo === 'PUT') {
      if (!u.perfis.includes('Coordenador')) return json({ erro: 'Só o Coordenador altera os pesos.' }, 403);
      const b = await corpo();
      for (const k of ['materia', 'sugestao', 'acesso']) {
        const v = Number(b[k]);
        if (!Number.isFinite(v) || v < 0 || v > 1000) return json({ erro: 'Os pesos devem ser números entre 0 e 1000.' }, 400);
        await q(`insert into configuracoes (chave, valor) values ($1, $2) on conflict (chave) do update set valor = excluded.valor`, ['xp_' + k, String(v)]);
      }
      return json({ ok: true });
    }
    if (metodo !== 'GET') return json({ erro: 'Rota não encontrada' }, 404);
    const linhas = await q(`select u.id, u.nome, u.perfis,
        (select count(*) from noticias n where n.status = 'publicada' and ${DOS_AUTORES})::int materias,
        (select count(*) from sugestoes s where s.usuario_id = u.id and s.status = 'feito')::int sugestoes,
        (select count(distinct (a.inicio at time zone 'America/Cuiaba')::date) from acessos a where a.usuario_id = u.id)::int acessos
      from usuarios u where u.ativo and u.perfis && $1::text[] order by u.nome`, [ELEGIVEIS]);
    const lista = linhas.map((r) => ({ ...r, xp: r.materias * pesos.materia + r.sugestoes * pesos.sugestao + r.acessos * pesos.acesso }))
      .sort((x, y) => y.xp - x.xp || x.nome.localeCompare(y.nome));
    const alvoXp = u.perfis.includes('Coordenador') && /^\d+$/.test(url.searchParams.get('usuario') || '') ? parseInt(url.searchParams.get('usuario'), 10) : u.id;
    const eu = lista.find((r) => r.id === alvoXp) || null;
    return json({ pesos, eu, posicao: eu ? lista.indexOf(eu) + 1 : null, total: lista.length, ranking: u.perfis.includes('Coordenador') ? lista : null });
  }

  // ---------- TCC: trabalhos e emissor de documentos (Coordenador vê tudo; Professor vê os que orienta ou em que é membro)
  if (m[0] === 'tcc') {
    const x = exigeArea('tcc', 'tcc_aluno'); if (x) return x;
    const aluno = !podeArea('tcc');
    const MODELOS_ALUNO = ['M001', 'M005', 'M006', 'M007']; // Anexos A, B, D, E
    const meu = normNome(u.nome);
    const mesmoNome = (n) => { const k = normNome(n); return !!k && (k === meu || (meu && k.split(' ')[0] === meu.split(' ')[0] && k.split(' ').pop() === meu.split(' ').pop())); };
    const visivel = (t) => aluno ? String(t.email_aluno || '').toLowerCase() === String(u.email || '').toLowerCase()
      : u.perfis.includes('Coordenador') || [t.orientador, t.membro1, t.membro2, t.coorientador].some(mesmoNome);
    const campos = 'id, fase, status, aluno, orientador, membro1, membro2, coorientador, titulo, inicio, fim, sem_qualificacao, sem_defesa, data_qualificacao, data_banca, horario, sala, etapa, situacao, email_aluno';
    if (m[1] === 'trabalhos' && !m[2] && metodo === 'GET') {
      return json((await q(`select ${campos} from tcc_trabalhos order by fase, aluno`)).filter(visivel));
    }
    if (m[1] === 'pessoas' && metodo === 'GET') {
      if (aluno) return json({ erro: 'Seu perfil não tem acesso a esta área.' }, 403);
      return json(await q(`select nome from usuarios where ativo and perfis && array['Professor','Coordenador','Vice-coordenador']::text[] order by nome`));
    }
    if (m[1] === 'modelos' && metodo === 'GET') return json((await q('select id, nome, tipo, fase from tcc_modelos order by id')).filter((mo) => !aluno || MODELOS_ALUNO.includes(mo.id)));
    if (m[1] === 'parametros') {
      if (aluno) return json({ erro: 'Seu perfil não tem acesso a esta área.' }, 403);
      const CH = ['INSTITUICAO', 'UNIDADE', 'CAMPUS', 'NOME_CURSO', 'COORDENADOR_CURSO', 'CIDADE', 'RESOLUCAO'];
      if (metodo === 'GET') return json(Object.fromEntries((await q('select chave, valor from tcc_parametros')).filter((r) => CH.includes(r.chave)).map((r) => [r.chave, r.valor])));
      if (metodo === 'PUT') {
        const xx = exige('Coordenador'); if (xx) return xx;
        const b = await corpo();
        for (const k of CH) if (b[k] !== undefined) await q('insert into tcc_parametros (chave, valor) values ($1,$2) on conflict (chave) do update set valor = $2', [k, t(b[k], 200)]);
        return json({ ok: true });
      }
    }
    if (m[1] === 'trabalhos' && !aluno && (metodo === 'POST' && !m[2] || metodo === 'PUT' && m[2] && !m[3])) {
      const b = await corpo(), novo = metodo === 'POST';
      let atual = null;
      if (!novo) {
        [atual] = await q('select * from tcc_trabalhos where id = $1', [parseInt(m[2], 10) || 0]);
        if (!atual || !(u.perfis.includes('Coordenador') || mesmoNome(atual.orientador))) return json({ erro: 'Sem permissão para este trabalho.' }, 403);
      } else { const xx = exige('Coordenador'); if (xx) return xx; }
      const C = ['fase', 'status', 'matricula', 'aluno', 'orientador', 'coorientador', 'membro1', 'membro2', 'titulo', 'inicio', 'fim', 'sem_qualificacao', 'sem_defesa', 'data_qualificacao', 'data_banca', 'horario', 'sala', 'etapa', 'situacao'];
      const val = Object.fromEntries(C.filter((k) => b[k] !== undefined).map((k) => [k, t(b[k], k === 'titulo' ? 500 : 200) || null]));
      if (novo && !val.aluno) return json({ erro: 'Informe o nome do acadêmico.' }, 400);
      if (val.fase && !['TCC 1', 'TCC 2'].includes(val.fase)) return json({ erro: 'Fase inválida.' }, 400);
      const ks = Object.keys(val);
      if (novo) {
        const [r] = await q(`insert into tcc_trabalhos (${ks.join(',')}) values (${ks.map((_, i) => '$' + (i + 1)).join(',')}) returning id`, ks.map((k) => val[k]));
        return json({ ok: true, id: r.id });
      }
      if (ks.length) await q(`update tcc_trabalhos set ${ks.map((k, i) => `${k} = $${i + 2}`).join(', ')} where id = $1`, [atual.id, ...ks.map((k) => val[k])]);
      return json({ ok: true });
    }
    if (m[1] === 'trabalhos' && m[2] && m[3] === 'acesso' && metodo === 'POST' && !aluno) {
      const [tr] = await q('select * from tcc_trabalhos where id = $1', [parseInt(m[2], 10) || 0]);
      if (!tr || !(u.perfis.includes('Coordenador') || mesmoNome(tr.orientador))) return json({ erro: 'Sem permissão para este trabalho.' }, 403);
      const email = t((await corpo()).email, 200).toLowerCase();
      if (!emailOk(email)) return json({ erro: 'Informe um e-mail válido do acadêmico.' }, 400);
      const [ex] = await q('select id, perfis from usuarios where lower(email) = $1', [email]);
      let uid;
      if (ex) { uid = ex.id; if (!ex.perfis.includes('Aluno TCC')) await q(`update usuarios set perfis = array_append(perfis, 'Aluno TCC') where id = $1`, [uid]); }
      else { [{ id: uid }] = await q(`insert into usuarios (nome, email, senha_hash, perfis) values ($1,$2,'!pendente',$3) returning id`, [tr.aluno, email, ['Aluno TCC']]); }
      await q('update tcc_trabalhos set email_aluno = $2 where id = $1', [tr.id, email]);
      const token = [...crypto.getRandomValues(new Uint8Array(32))].map((n) => n.toString(16).padStart(2, '0')).join('');
      await q(`insert into redefinicoes (usuario_id, token_hash, expira_em) values ($1, $2, now() + interval '2 days')`, [uid, await sha256hex(token)]);
      let enviado = true;
      try {
        await enviarEmail(env, email, 'Se Liga Contador: acesso aos documentos do TCC',
          `Olá, ${tr.aluno.split(' ')[0]}.\n\nSeu acesso para emitir os documentos do TCC foi liberado. Crie sua senha pelo link abaixo (vale por 2 dias e só pode ser usado uma vez):\n\n${url.origin}/admin/#/redefinir/${token}\n\nDepois, entre em ${url.origin}/admin/ com este e-mail.`);
      } catch (e) { enviado = false; console.error('envio de e-mail falhou', e && e.message); }
      return json({ ok: true, enviado });
    }
    if (m[1] === 'lote' && metodo === 'POST' && !aluno) {
      const b = await corpo(), ids = (Array.isArray(b.ids) ? b.ids : []).map((n) => parseInt(n, 10)).filter(Boolean).slice(0, 300);
      const acao = String(b.acao || '');
      if (!ids.length || !['aprovar', 'desistente', 'promover'].includes(acao)) return json({ erro: 'Selecione trabalhos e uma ação válida.' }, 400);
      const trs = (await q('select * from tcc_trabalhos where id = any($1::int[])', [ids])).filter((tr) => u.perfis.includes('Coordenador') || mesmoNome(tr.orientador));
      let n = 0;
      for (const tr of trs) {
        if (acao === 'aprovar') await q(`update tcc_trabalhos set status = 'Aprovado', situacao = 'Aprovado' where id = $1`, [tr.id]);
        else if (acao === 'desistente') await q(`update tcc_trabalhos set status = 'Desistente', situacao = 'Desistente' where id = $1`, [tr.id]);
        else if (tr.fase === 'TCC 1') await q(`update tcc_trabalhos set fase = 'TCC 2', etapa = 'Aprovado no TCC 1', situacao = 'Em andamento', status = 'Ativo' where id = $1`, [tr.id]);
        else continue;
        n++;
      }
      return json({ ok: true, alterados: n, ignorados: ids.length - n });
    }
    if (m[1] === 'emitir' && metodo === 'POST') {
      const b = await corpo();
      const [tr] = await q('select * from tcc_trabalhos where id = $1', [parseInt(b.trabalho_id, 10) || 0]);
      const [mo] = await q('select * from tcc_modelos where id = $1', [String(b.modelo_id || '')]);
      if (!tr || !mo || !visivel(tr) || (aluno && !MODELOS_ALUNO.includes(mo.id))) return json({ erro: 'Trabalho ou modelo não encontrado.' }, 404);
      const par = Object.fromEntries((await q('select chave, valor from tcc_parametros')).map((r) => [r.chave, r.valor]));
      const MESES = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'];
      const hoje = new Date(Date.now() - 4 * 3600 * 1000);
      const dataExtenso = `${hoje.getUTCDate()} de ${MESES[hoje.getUTCMonth()]} de ${hoje.getUTCFullYear()}`;
      const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
      const v = {
        INSTITUICAO: par.INSTITUICAO, NOME_CURSO: par.NOME_CURSO, COORDENADOR_CURSO: par.COORDENADOR_CURSO, CIDADE: par.CIDADE, RESOLUCAO: par.RESOLUCAO,
        ORIENTADOR: tr.orientador, ALUNO: tr.aluno, MATRICULA: tr.matricula, TITULO: tr.titulo, COORIENTADOR: tr.coorientador || 'não há',
        SEMESTRE: tr.sem_defesa || tr.sem_qualificacao || tr.inicio, MEMBRO1: tr.membro1, MEMBRO2: tr.membro2,
        DATA_DEFESA: tr.data_banca, HORARIO: tr.horario, SALA: tr.sala, DATA_EXTENSO: dataExtenso,
        CAMPUS: par.CAMPUS, UNIDADE: par.UNIDADE, INICIO: tr.inicio, FIM: tr.fim, DISCIPLINA: tr.fase === 'TCC 1' ? 'TCC I' : tr.fase === 'TCC 2' ? 'TCC II' : tr.fase,
        NOVO_ORIENTADOR: t(b.novo_orientador, 120), DECLARANTE: t(b.declarante, 120),
      };
      const faltando = new Set();
      const html = mo.html.replace(/\{\{([A-Z0-9_]+)\}\}/g, (_, k) => { const val = String(v[k] == null ? '' : v[k]).trim(); if (!val) { faltando.add(k); return '________'; } return esc(val); });
      await q('insert into tcc_documentos (trabalho_id, modelo_id, aluno, tipo, usuario_id) values ($1,$2,$3,$4,$5)', [tr.id, mo.id, tr.aluno, mo.tipo, u.id]);
      return json({ html, titulo: `${mo.tipo} - ${tr.aluno}`, faltando: [...faltando] });
    }
    return json({ erro: 'Rota não encontrada' }, 404);
  }

  // ---------- imagens da pasta do Drive
  if (m[0] === 'drive' && metodo === 'GET') {
    const x = exigeArea('imagens'); if (x) return x;
    const cfgPasta = ((await q(`select valor from configuracoes where chave = 'drive_pasta_imagens'`))[0] || {}).valor;
    const pasta = driveId(url.searchParams.get('pasta') || cfgPasta || env.DRIVE_FOLDER_ID || env.DRIVE_TABELAS_PASTA || '');
    if (!validDriveId(pasta)) return json({ erro: 'Informe o link ou ID da pasta do Drive.' }, 400);
    if (env.GDRIVE_APPS_URL && env.GDRIVE_APPS_TOKEN) {
      try { return json(await listarImagens(env, pasta)); } catch (e) { return json({ erro: 'Apps Script: ' + e.message }, 502); }
    }
    if (!env.GOOGLE_API_KEY) return json({ erro: 'Configure GDRIVE_APPS_URL e GDRIVE_APPS_TOKEN (Apps Script) ou GOOGLE_API_KEY; ou cole o link/ID do arquivo do Drive.' }, 501);
    const g = new URL('https://www.googleapis.com/drive/v3/files');
    g.searchParams.set('q', `'${pasta}' in parents and mimeType contains 'image/' and trashed = false`);
    g.searchParams.set('fields', 'files(id,name,createdTime)');
    g.searchParams.set('orderBy', 'createdTime desc');
    g.searchParams.set('pageSize', '100');
    g.searchParams.set('key', env.GOOGLE_API_KEY);
    const r = await fetch(g);
    if (!r.ok) return json({ erro: 'O Drive recusou a consulta (a pasta precisa estar compartilhada por link).' }, 502);
    return json((await r.json()).files || []);
  }

  return json({ erro: 'Rota não encontrada' }, 404);
}
