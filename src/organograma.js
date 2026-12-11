// Organograma público (somente leitura): quem tem função vira caixa; os demais ativos aparecem na equipe do líder. Sem e-mail, sem contagens.
// Quem tem matéria publicada recebe `slug`, e o nome vira link para a página do autor.
import { comSlugs } from './autores.js';
const chave = (s) => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/\s+/g, ' ').trim();
export async function organogramaPublico(q) {
  const rows = await q(`select id, nome, funcao, tema, lider_id, ordem_org from usuarios
    where ativo and (funcao is not null or (lider_id is not null and not (perfis = array['Professor']::text[])))
    order by coalesce(ordem_org, 999), nome`);
  const autores = await comSlugs(q, await q(`select distinct trim(a) nome from noticias, regexp_split_to_table(autoria_texto, '\\s*;\\s*') a
    where status = 'publicada' and publicada_em <= now() and trim(a) <> ''`));
  const porNome = new Map(autores.map((a) => [chave(a.nome), a.slug]));
  return rows.map((r) => ({ ...r, slug: porNome.get(chave(r.nome)) || null }));
}
