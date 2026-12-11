// Organograma público (somente leitura): quem tem função vira caixa; os demais ativos aparecem na equipe do líder. Sem e-mail, sem contagens.
// Todo nome recebe `slug` e vira link para a página da pessoa (sem matérias, a página mostra só o perfil).
import { comSlugs } from './autores.js';
const chave = (s) => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/\s+/g, ' ').trim();
export async function organogramaPublico(q) {
  const rows = await q(`select id, nome, funcao, tema, lider_id, ordem_org from usuarios
    where ativo and (funcao is not null or (lider_id is not null and not (perfis = array['Professor']::text[])))
    order by coalesce(ordem_org, 999), nome`);
  // todos os nomes do organograma levam à página da pessoa (com ou sem matéria publicada)
  const comSlug = await comSlugs(q, rows.map((r) => ({ nome: r.nome })));
  return rows.map((r, i) => ({ ...r, slug: comSlug[i].slug || null }));
}
