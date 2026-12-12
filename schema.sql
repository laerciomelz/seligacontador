-- Se Liga Contador — esquema do banco Neon (já aplicado no projeto seligacontador)
create table if not exists usuarios(
  id serial primary key, nome text not null, email text not null, senha_hash text not null,
  perfis text[] not null default '{}', ativo boolean not null default true,
  criado_em timestamptz not null default now(), ultimo_acesso timestamptz);
create unique index if not exists usuarios_email_uq on usuarios(lower(email));
create table if not exists sessoes(
  token_hash text primary key, usuario_id int not null references usuarios(id) on delete cascade,
  criada_em timestamptz not null default now(), expira_em timestamptz not null);
create table if not exists login_falhas(id bigserial primary key, email text, ip text, em timestamptz not null default now());
create table if not exists categorias(id serial primary key, nome text not null unique);
create table if not exists noticias(
  id bigserial primary key, slug text not null unique, titulo text not null, subtitulo text, palavras_chave text,
  categoria text, autoria_texto text, autoria_fotos text, destaque boolean not null default false,
  status text not null default 'rascunho' check (status in ('rascunho','enviada','aprovada','publicada')), publicada_em timestamptz,
  aprovada_por int references usuarios(id) on delete set null, aprovada_em timestamptz, obs_revisao text,
  blocos jsonb not null default '[]', imagem_drive_id text, imagem_legenda text,
  criado_por int references usuarios(id) on delete set null,
  criado_em timestamptz not null default now(), atualizado_em timestamptz not null default now());
create index if not exists noticias_pub on noticias(status, publicada_em desc);
create table if not exists paginas(
  id serial primary key, slug text not null unique, titulo text not null, blocos jsonb not null default '[]',
  status text not null default 'rascunho' check (status in ('rascunho','publicada')),
  criado_por int references usuarios(id) on delete set null,
  criado_em timestamptz not null default now(), atualizado_em timestamptz not null default now());
create table if not exists visualizacoes(id bigserial primary key, caminho text not null, em timestamptz not null default now());
create index if not exists visualizacoes_em on visualizacoes(em);

-- Perfis: Coordenador (administrador), Imprensa, Publicações, Líder, Creditante.
create table if not exists configuracoes(chave text primary key, valor text not null);
insert into configuracoes(chave, valor) values ('credito_autor','1'),('credito_lider','1') on conflict do nothing;
create table if not exists creditos(
  id bigserial primary key, usuario_id int not null references usuarios(id) on delete cascade,
  noticia_id bigint references noticias(id) on delete set null, noticia_titulo text,
  papel text not null check (papel in ('autor','lider')), valor numeric(8,2) not null, criado_em timestamptz not null default now());
create unique index if not exists creditos_noticia_papel on creditos(noticia_id, papel) where noticia_id is not null;

-- Evoluir (sugestões e melhorias) e acessos
create table if not exists sugestoes(id serial primary key, usuario_id int references usuarios(id) on delete set null, usuario_nome text not null, pagina text not null, texto text not null, status text not null default 'pendente', resposta text, criado_em timestamptz not null default now(), atualizado_em timestamptz);
create table if not exists melhorias(id serial primary key, titulo text not null, descricao text, sugestao_id int references sugestoes(id) on delete set null, criado_em timestamptz not null default now());
create table if not exists acessos(id bigserial primary key, usuario_id int not null references usuarios(id) on delete cascade, inicio timestamptz not null default now(), fim timestamptz not null default now(), ultima_pagina text);
create index if not exists acessos_usuario_fim on acessos(usuario_id, fim desc);
alter table usuarios add column if not exists meta_materias int check (meta_materias is null or (meta_materias >= 0 and meta_materias <= 1000));

-- avaliações dos leitores (1 a 5 estrelas por matéria; 1 voto por visitante, que pode ser alterado)
create table if not exists avaliacoes (id serial primary key, noticia_id int not null references noticias(id) on delete cascade, visitante text not null, nota smallint not null check (nota between 1 and 5), criado_em timestamptz not null default now(), atualizado_em timestamptz not null default now(), unique (noticia_id, visitante));
alter table usuarios add column if not exists lider_id int references usuarios(id) on delete set null; -- líder responsável pela revisão das matérias do creditante

alter table usuarios add column if not exists bio text check (bio is null or char_length(bio) <= 800);
alter table usuarios add column if not exists foto_drive_id text;
alter table sessoes add column if not exists real_usuario_id int references usuarios(id) on delete cascade;
alter table noticias add column if not exists imagens_seq int not null default 0;

alter table usuarios add column if not exists funcao text; -- cargo no organograma (ex.: Líder 1, Assessoria Contábil)
alter table usuarios add column if not exists tema text;   -- tema da equipe ou área
alter table usuarios add column if not exists ordem_org int; -- ordem entre irmãos no organograma

alter table usuarios add column if not exists trocar_senha boolean not null default false; -- senha inicial/definida pelo Coordenador: troca obrigatória no próximo acesso

-- declaração de uso de IA nas matérias
alter table noticias add column if not exists uso_ia jsonb;

-- pré-inscrição de creditantes (dados lidos do histórico escolar; CPF e matrícula identificam o aluno; celular só o Coordenador e o próprio usuário veem)
alter table usuarios add column if not exists cpf text, add column if not exists matricula text, add column if not exists cra numeric(6,4), add column if not exists extensao_pendente int, add column if not exists celular text,
  add column if not exists historico_emitido_em timestamptz, add column if not exists historico_enviado_em timestamptz, add column if not exists pre_inscricao_em timestamptz;
create unique index if not exists usuarios_cpf_uq on usuarios(cpf) where cpf is not null;
create unique index if not exists usuarios_matricula_uq on usuarios(matricula) where matricula is not null;
alter table usuarios add column if not exists interesses text[]; -- seções em que o candidato tem interesse em publicar
alter table usuarios add column if not exists area_preferencial text, add column if not exists area_secundaria text; -- áreas sugeridas pelo candidato
