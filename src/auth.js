// Senhas (PBKDF2-SHA256 via WebCrypto) e sessões (cookie HttpOnly; no banco só o hash do token).

const enc = new TextEncoder();
const ITERACOES = 100000; // limite do Workers para PBKDF2

const b64 = (buf) => btoa(String.fromCharCode(...new Uint8Array(buf)));
const unb64 = (s) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));

async function pbkdf2(senha, salt, it) {
  const k = await crypto.subtle.importKey('raw', enc.encode(senha), 'PBKDF2', false, ['deriveBits']);
  return crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt, iterations: it }, k, 256);
}

export async function hashSenha(senha) {
  const salt = crypto.getRandomValues(new Uint8Array(16));
  return `pbkdf2$${ITERACOES}$${b64(salt)}$${b64(await pbkdf2(senha, salt, ITERACOES))}`;
}

function comparar(a, b) {
  if (crypto.subtle.timingSafeEqual) return crypto.subtle.timingSafeEqual(a, b);
  const x = new Uint8Array(a), y = new Uint8Array(b);
  let d = 0;
  for (let i = 0; i < x.length; i++) d |= x[i] ^ y[i];
  return d === 0;
}

export async function confereSenha(senha, guardado) {
  const [alg, it, salt, hash] = String(guardado || '').split('$');
  if (alg !== 'pbkdf2' || !it || !salt || !hash) return false;
  const h = await pbkdf2(senha, unb64(salt), parseInt(it, 10));
  const esperado = unb64(hash);
  return h.byteLength === esperado.byteLength && comparar(h, esperado);
}

export async function sha256hex(txt) {
  const d = await crypto.subtle.digest('SHA-256', enc.encode(txt));
  return [...new Uint8Array(d)].map((x) => x.toString(16).padStart(2, '0')).join('');
}

export async function iguais(a, b) {
  const [x, y] = await Promise.all([crypto.subtle.digest('SHA-256', enc.encode(String(a))), crypto.subtle.digest('SHA-256', enc.encode(String(b)))]);
  return crypto.subtle.timingSafeEqual(x, y);
}

export function novoToken() {
  return b64(crypto.getRandomValues(new Uint8Array(32))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

const COOKIE = 'sc_sessao';
export const DIAS_SESSAO = 7;

export const cookieSessao = (token, maxAge = DIAS_SESSAO * 86400) =>
  `${COOKIE}=${token}; HttpOnly; Secure; SameSite=Strict; Path=/; Max-Age=${maxAge}`;

export function lerCookie(request) {
  const m = (request.headers.get('cookie') || '').match(new RegExp(`(?:^|; )${COOKIE}=([A-Za-z0-9_-]+)`));
  return m ? m[1] : '';
}

export async function usuarioAtual(request, q) {
  const token = lerCookie(request);
  if (!token) return null;
  const r = await q(
    `select u.id, u.nome, u.email, u.perfis, u.trocar_senha, s.real_usuario_id, (select r.nome from usuarios r where r.id = s.real_usuario_id) as real_nome
     from sessoes s join usuarios u on u.id = s.usuario_id
     where s.token_hash = $1 and s.expira_em > now() and u.ativo`,
    [await sha256hex(token)],
  );
  const u = r[0] || null;
  if (u) { // sessão de "entrar como": guarda quem está olhando (o administrador)
    u.visao_de = u.real_usuario_id ? { id: u.real_usuario_id, nome: u.real_nome } : null;
    delete u.real_usuario_id; delete u.real_nome;
  }
  // Vice-coordenador tem os mesmos poderes do Coordenador: vale como Coordenador em toda verificação de acesso
  if (u && u.perfis.includes('Vice-coordenador') && !u.perfis.includes('Coordenador')) u.perfis = [...u.perfis, 'Coordenador'];
  return u;
}

export async function criarSessao(q, usuarioId, realId = null, horas = DIAS_SESSAO * 24) {
  const token = novoToken();
  await q(`insert into sessoes (token_hash, usuario_id, real_usuario_id, expira_em) values ($1, $2, $3, now() + ($4 || ' hours')::interval)`, [await sha256hex(token), usuarioId, realId, String(horas)]);
  await q('delete from sessoes where expira_em < now()');
  return token;
}

export const temPerfil = (u, ...perfis) => !!u && (u.perfis.includes('Coordenador') || perfis.some((p) => u.perfis.includes(p)));
