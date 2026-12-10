# Se Liga Contador

Site de notícias em **Cloudflare Worker** + **Neon** (textos, usuários, sessões) + **Google Drive** (imagens).

- Site público: `/`, `/categoria/:nome`, `/noticia/:slug`, `/p/:slug`, `/rss.xml`, `/sitemap.xml`
- Manutenção: `MANUTENCAO` em `wrangler.jsonc` ("1" liga a página de manutenção no site público; "0" desliga; o painel continua acessível)
- Painel: `/admin` (login por e-mail e senha gravados no Neon; perfis Gestor, Imprensa, Publicações)
- Esquema do banco: `schema.sql`

## Deploy automático
Todo push na `main` roda `.github/workflows/deploy.yml` e publica o Worker.
Secrets do repositório: `CLOUDFLARE_ACCOUNT_ID`, `CLOUDFLARE_API_TOKEN`, `NEON_URL`, `SETUP_TOKEN`, `GOOGLE_API_KEY` (opcional).

## Primeiro acesso
Abra `/admin`, informe o `SETUP_TOKEN` e crie o primeiro usuário (Gestor). Depois a instalação se fecha.

## Imagens
Suba no Drive, compartilhe como "Qualquer pessoa com o link" e cole o link/ID no bloco Imagem.
