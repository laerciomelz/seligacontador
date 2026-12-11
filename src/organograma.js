// Organograma público (somente leitura): quem tem função vira caixa; os demais ativos aparecem na equipe do líder. Sem e-mail, sem contagens.
export async function organogramaPublico(q) {
  return q(`select id, nome, funcao, tema, lider_id, ordem_org from usuarios
    where ativo and (funcao is not null or (lider_id is not null and not (perfis = array['Professor']::text[])))
    order by coalesce(ordem_org, 999), nome`);
}
