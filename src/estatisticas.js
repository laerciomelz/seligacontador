// Estatísticas do projeto por semestre (Jan–Jun e Jul–Dez, fuso de Cuiabá), comparando com o semestre anterior.
export async function estatisticas(q) {
  const ref = `(select date_trunc('year', now() at time zone 'America/Cuiaba') + case when extract(month from now() at time zone 'America/Cuiaba') >= 7 then interval '6 months' else interval '0' end) `;
  const [r] = await q(`
    with p as (select ${ref} as ini), lim as (
      select (ini at time zone 'America/Cuiaba') as a, ((ini - interval '6 months') at time zone 'America/Cuiaba') as b, ini from p),
    env as (select coalesce(enviada_em, aprovada_em, publicada_em, atualizado_em) d, criado_por from noticias where status <> 'rascunho'),
    pub as (select publicada_em d from noticias where status = 'publicada' and publicada_em is not null)
    select
      (select count(*) from env)::int env_t, (select count(*) from env, lim where d >= a)::int env_a, (select count(*) from env, lim where d >= b and d < a)::int env_p,
      (select count(*) from pub)::int pub_t, (select count(*) from pub, lim where d >= a)::int pub_a, (select count(*) from pub, lim where d >= b and d < a)::int pub_p,
      (select count(distinct criado_por) from env)::int aut_t, (select count(distinct criado_por) from env, lim where d >= a)::int aut_a, (select count(distinct criado_por) from env, lim where d >= b and d < a)::int aut_p,
      (select coalesce(sum(valor),0) from creditos)::float h_t, (select coalesce(sum(valor),0) from creditos, lim where criado_em >= a)::float h_a, (select coalesce(sum(valor),0) from creditos, lim where criado_em >= b and criado_em < a)::float h_p,
      (select count(*) from usuarios)::int usu_t, (select count(*) from usuarios, lim where criado_em >= a)::int usu_a, (select count(*) from usuarios, lim where criado_em >= b and criado_em < a)::int usu_p,
      (select extract(year from ini)::int from lim) ano, (select (extract(month from ini) >= 7)::bool from lim) seg`);
  const sem = (seg, ano) => (seg ? `2º/${ano}` : `1º/${ano}`);
  const ant = r.seg ? sem(false, r.ano) : sem(true, r.ano - 1);
  const itens = [
    ['Notícias enviadas', 'env'], ['Notícias publicadas', 'pub'], ['Autores', 'aut'], ['Horas de extensão creditadas', 'h'], ['Usuários cadastrados', 'usu'],
  ].map(([rotulo, k]) => ({ rotulo, total: r[k + '_t'], atual: r[k + '_a'], anterior: r[k + '_p'] }));
  return { semestre: sem(r.seg, r.ano), anterior: ant, itens };
}
