// Envio de arquivos para a pasta pública do Drive usando uma conta de serviço do Google.
// Segredo (Cloudflare): GDRIVE_SA_JSON = chave JSON da conta de serviço. Variável: DRIVE_TABELAS_PASTA = ID da pasta.
// A conta de serviço precisa ser Editor dessa pasta (ou do Drive compartilhado).

const ESCOPO = 'https://www.googleapis.com/auth/drive';
let cache = { token: null, exp: 0 };

const b64url = (buf) => {
  const bytes = buf instanceof ArrayBuffer ? new Uint8Array(buf) : buf;
  let s = '';
  for (const b of bytes) s += String.fromCharCode(b);
  return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
};
const txt = (s) => new TextEncoder().encode(s);

// Dois modos: (1) conta de serviço (GDRIVE_SA_JSON + DRIVE_TABELAS_PASTA) ou
// (2) Apps Script publicado como aplicativo da web (GDRIVE_APPS_URL + GDRIVE_APPS_TOKEN), que grava com a conta de quem o publicou.
const modoApps = (env) => !!(env.GDRIVE_APPS_URL && env.GDRIVE_APPS_TOKEN);

export function driveConfigurado(env) {
  return modoApps(env) || !!(env.GDRIVE_SA_JSON && env.DRIVE_TABELAS_PASTA);
}

async function chave(pem) {
  const corpo = pem.replace(/-----(BEGIN|END) PRIVATE KEY-----/g, '').replace(/\s+/g, '');
  const der = Uint8Array.from(atob(corpo), (c) => c.charCodeAt(0));
  return crypto.subtle.importKey('pkcs8', der, { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' }, false, ['sign']);
}

export async function tokenDrive(env) {
  const agora = Math.floor(Date.now() / 1000);
  if (cache.token && cache.exp - 60 > agora) return cache.token;
  const sa = JSON.parse(env.GDRIVE_SA_JSON);
  const cab = b64url(txt(JSON.stringify({ alg: 'RS256', typ: 'JWT' })));
  const pay = b64url(txt(JSON.stringify({ iss: sa.client_email, scope: ESCOPO, aud: 'https://oauth2.googleapis.com/token', iat: agora, exp: agora + 3600 })));
  const assinatura = await crypto.subtle.sign('RSASSA-PKCS1-v1_5', await chave(sa.private_key), txt(`${cab}.${pay}`));
  const r = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'content-type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer', assertion: `${cab}.${pay}.${b64url(assinatura)}` }),
  });
  const j = await r.json().catch(() => ({}));
  if (!r.ok || !j.access_token) throw new Error(`Drive: falha ao autenticar (${r.status})`);
  cache = { token: j.access_token, exp: agora + (j.expires_in || 3600) };
  return cache.token;
}

// Envia um arquivo de texto (ex.: SVG) para a pasta. Devolve o ID do arquivo no Drive.
export async function enviarArquivo(env, { nome, mime, conteudo }) {
  if (modoApps(env)) {
    const r = await fetch(env.GDRIVE_APPS_URL, { method: 'POST', redirect: 'follow', headers: { 'content-type': 'text/plain;charset=utf-8' }, body: JSON.stringify({ token: env.GDRIVE_APPS_TOKEN, nome, mime, conteudo }) });
    const j = await r.json().catch(() => ({}));
    if (!r.ok || !j.id) throw new Error(`Drive (Apps Script): falha ao enviar arquivo (${r.status}${j.erro ? ' ' + j.erro : ''})`);
    return j.id;
  }
  const token = await tokenDrive(env);
  const limite = `sc${crypto.randomUUID().replace(/-/g, '')}`;
  const meta = JSON.stringify({ name: nome, mimeType: mime, parents: [env.DRIVE_TABELAS_PASTA] });
  const corpo = `--${limite}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n${meta}\r\n--${limite}\r\nContent-Type: ${mime}\r\n\r\n${conteudo}\r\n--${limite}--`;
  const r = await fetch('https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart&supportsAllDrives=true&fields=id', {
    method: 'POST',
    headers: { authorization: `Bearer ${token}`, 'content-type': `multipart/related; boundary=${limite}` },
    body: corpo,
  });
  const j = await r.json().catch(() => ({}));
  if (!r.ok || !j.id) throw new Error(`Drive: falha ao enviar arquivo (${r.status})`);
  return j.id;
}

// Baixa um arquivo da conta de serviço (usado para exibir SVG, que a miniatura do Drive nem sempre gera).
export async function baixarArquivo(env, id) {
  if (modoApps(env)) return fetch(`https://drive.usercontent.google.com/download?id=${encodeURIComponent(id)}&export=download`, { redirect: 'follow' });
  const token = await tokenDrive(env);
  return fetch(`https://www.googleapis.com/drive/v3/files/${encodeURIComponent(id)}?alt=media&supportsAllDrives=true`, { headers: { authorization: `Bearer ${token}` } });
}

// Lista as imagens de uma pasta pelo Apps Script (sem GOOGLE_API_KEY). Devolve [{id,name,createdTime}].
export async function listarImagens(env, pasta) {
  const r = await fetch(env.GDRIVE_APPS_URL, { method: 'POST', redirect: 'follow', headers: { 'content-type': 'text/plain;charset=utf-8' }, body: JSON.stringify({ token: env.GDRIVE_APPS_TOKEN, acao: 'listar', pasta }) });
  const j = await r.json().catch(() => ({}));
  if (!r.ok || !Array.isArray(j.arquivos)) throw new Error(j.erro || 'Apps Script não respondeu.');
  return j.arquivos;
}

// Envia a foto (JPEG em base64) de um usuário. O Apps Script apaga a foto anterior de mesmo nome. Devolve o ID do arquivo.
export async function enviarFoto(env, { nome, base64, pasta }) {
  if (modoApps(env)) {
    const r = await fetch(env.GDRIVE_APPS_URL, { method: 'POST', redirect: 'follow', headers: { 'content-type': 'text/plain;charset=utf-8' }, body: JSON.stringify({ token: env.GDRIVE_APPS_TOKEN, acao: 'foto', nome, base64, pasta }) });
    const j = await r.json().catch(() => ({}));
    if (!r.ok || !j.id) throw new Error(j.erro === 'nome inválido' ? 'O Apps Script do Drive precisa ser atualizado para aceitar fotos (copie o novo Code.gs e publique uma nova versão).' : `Drive (Apps Script): falha ao enviar a foto (${r.status}${j.erro ? ' ' + j.erro : ''})`);
    return j.id;
  }
  const token = await tokenDrive(env);
  const limite = `sc${crypto.randomUUID().replace(/-/g, '')}`;
  const meta = JSON.stringify({ name: nome, mimeType: 'image/jpeg', parents: [pasta || env.DRIVE_TABELAS_PASTA] });
  const corpo = `--${limite}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n${meta}\r\n--${limite}\r\nContent-Type: image/jpeg\r\nContent-Transfer-Encoding: base64\r\n\r\n${base64}\r\n--${limite}--`;
  const r = await fetch('https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart&supportsAllDrives=true&fields=id', { method: 'POST', headers: { authorization: `Bearer ${token}`, 'content-type': `multipart/related; boundary=${limite}` }, body: corpo });
  const j = await r.json().catch(() => ({}));
  if (!r.ok || !j.id) throw new Error(`Drive: falha ao enviar a foto (${r.status})`);
  return j.id;
}

// Lista todas as imagens da pasta (até 3000). Se o Apps Script ainda for o antigo, cai para a lista das 100 mais recentes.
export async function listarFotos(env, pasta) {
  const r = await fetch(env.GDRIVE_APPS_URL, { method: 'POST', redirect: 'follow', headers: { 'content-type': 'text/plain;charset=utf-8' }, body: JSON.stringify({ token: env.GDRIVE_APPS_TOKEN, acao: 'fotos', pasta }) });
  const j = await r.json().catch(() => ({}));
  if (r.ok && Array.isArray(j.arquivos)) return j.arquivos;
  return listarImagens(env, pasta);
}
export const appsConfigurado = modoApps;

// E-mail simples pelo Apps Script (MailApp), usado na redefinição de senha.
export async function enviarEmail(env, para, assunto, texto) {
  if (!modoApps(env)) throw new Error('Apps Script não configurado');
  const r = await fetch(env.GDRIVE_APPS_URL, { method: 'POST', redirect: 'follow', headers: { 'content-type': 'text/plain;charset=utf-8' }, body: JSON.stringify({ token: env.GDRIVE_APPS_TOKEN, acao: 'email', para, assunto, texto }) });
  const j = await r.json().catch(() => ({}));
  if (!r.ok || j.erro) throw new Error(j.erro || 'falha ao enviar');
}
