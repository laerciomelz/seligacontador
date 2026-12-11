// Liga ao usuário a foto colada à mão na pasta de imagens do Drive: arquivo com o nome completo dele (ex.: "Maria Silva.jpg").
import { listarFotos, appsConfigurado } from './drive.js';
import { driveId } from './blocos.js';
import { validDriveId } from './render.js';

export const normNome = (s) => String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();

export async function pastaImagens(env, q) {
  const cfg = ((await q(`select valor from configuracoes where chave = 'drive_pasta_imagens'`))[0] || {}).valor;
  const pasta = driveId(cfg || env.DRIVE_FOLDER_ID || env.DRIVE_TABELAS_PASTA || '');
  return validDriveId(pasta) ? pasta : '';
}

// Para cada usuário ativo (ou só um), usa a imagem mais recente cujo nome (sem extensão) é o nome completo dele.
export async function sincronizarFotos(env, q, usuarioId = null) {
  if (!appsConfigurado(env)) return { atualizadas: 0, total: 0, sem_foto: [], motivo: 'Apps Script não configurado.' };
  const pasta = await pastaImagens(env, q);
  const arquivos = await listarFotos(env, pasta);
  const porNome = new Map();
  for (const a of arquivos) {
    const chave = normNome(String(a.name || '').replace(/\.(jpe?g|png|webp|gif)$/i, ''));
    if (!chave) continue;
    const atual = porNome.get(chave);
    if (!atual || String(a.createdTime) > String(atual.createdTime)) porNome.set(chave, a);
  }
  const usuarios = usuarioId ? await q('select id, nome, foto_drive_id from usuarios where id = $1', [usuarioId]) : await q('select id, nome, foto_drive_id from usuarios where ativo');
  let atualizadas = 0; const sem = [];
  for (const u of usuarios) {
    const f = porNome.get(normNome(u.nome));
    if (!f) { if (!u.foto_drive_id) sem.push(u.nome); continue; }
    if (f.id !== u.foto_drive_id) { await q('update usuarios set foto_drive_id = $2 where id = $1', [u.id, f.id]); atualizadas++; }
  }
  return { atualizadas, total: usuarios.length, sem_foto: sem };
}
