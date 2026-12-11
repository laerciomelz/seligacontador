// Varre o código (rotas da API e páginas do site) e grava src/mapa-dados.json: quais telas usam cada tabela e cada campo do Neon.
// Uso: node scripts/gerar-mapa-dados.mjs   (depois de mudar o banco, atualize scripts/estrutura-neon.json e rode de novo)
import { readFileSync, writeFileSync } from 'node:fs';

const estrutura = JSON.parse(readFileSync('scripts/estrutura-neon.json', 'utf8'));
const tabelas = Object.keys(estrutura);
const GENERICAS = new Set(['id', 'nome', 'valor', 'chave', 'em', 'fim', 'inicio', 'tipo', 'texto', 'html', 'fase', 'ref', 'etapa', 'email', 'titulo', 'status']);

const ROTAS = {
  setup: 'Painel › Primeira instalação', login: 'Painel › Entrar', logout: 'Painel › Entrar', 'aviso-login': 'Painel › Entrar',
  esqueci: 'Painel › Esqueci minha senha', redefinir: 'Painel › Esqueci minha senha',
  eu: 'Painel › Meu perfil e troca de senha', ping: 'Painel › Tempo de uso (acessos)', visao: 'Painel › Usuários › Ver como',
  dashboard: 'Painel › Dashboard', xp: 'Painel › Dashboard (ranking de XP)', noticias: 'Painel › Notícias, Revisão e editor',
  categorias: 'Painel › Configurações › Categorias', paginas: 'Painel › Páginas Dinâmicas', usuarios: 'Painel › Usuários e Perfil',
  organograma: 'Painel › Organograma', creditos: 'Painel › Créditos', configuracoes: 'Painel › Configurações e Acesso aos menus',
  sugestoes: 'Painel › Evoluir e botão Sugestão', tcc: 'Painel › TCC', drive: 'Painel › Imagens do Drive', autores: 'Painel › Editor de notícias (autoria)',
  banco: 'Painel › Organograma › Banco de dados',
};
const SITE = [
  [/'\/secoes'/, 'Site › Seções'], [/'\/autores'/, 'Site › Autores'], [/\\\/autor\\\//, 'Site › Página do autor'], [/'\/busca'/, 'Site › Busca'],
  [/\\\/avaliar\\\//, 'Site › Avaliação por estrelas'], [/'\/'/, 'Site › Página inicial'], [/\/noticias'|categoria/, 'Site › Lista de matérias e seções'],
  [/\\\/noticia\\\//, 'Site › Matéria'], [/\\\/p\\\//, 'Site › Páginas dinâmicas (/p/id)'], [/rss\.xml|sitemap|robots/, 'Site › RSS, sitemap e robots'],
  [/\\\/img\\\//, 'Site › Imagens'], [/admin-preview/, 'Painel › Prévia de matéria e página'],
];
const ARQUIVOS = {
  'src/render.js': 'Site › Montagem das páginas', 'src/nuvem.js': 'Site › Nuvem de palavras (Início)', 'src/autores.js': 'Site › Autores',
  'src/organograma.js': 'Site › Sobre (organograma)', 'src/blocos.js': 'Painel e Site › Blocos de página', 'src/estatisticas.js': 'Painel › Estatísticas',
  'src/auth.js': 'Painel › Entrada e sessão', 'src/drive.js': 'Painel › Imagens do Drive', 'src/fotos.js': 'Painel › Fotos dos usuários', 'src/tabelas.js': 'Painel › Editor de notícias (tabelas)',
};

const saida = Object.fromEntries(tabelas.map((t) => [t, { telas: new Set(), colunas: Object.fromEntries(estrutura[t].map((c) => [c, new Set()])) }]));

// um "bloco" é um trecho de código atribuído a uma tela; só cadeias de texto com SQL contam
function varrer(texto, tela) {
  const cadeias = texto.match(/`[^`]*`|'(?:[^'\\\n]|\\.)*'|"(?:[^"\\\n]|\\.)*"/g) || [];
  for (const c of cadeias) {
    if (!/\b(select|insert|update|delete|from|join|into)\b/i.test(c)) continue;
    const sql = c.toLowerCase();
    for (const t of tabelas) {
      const re = new RegExp('\\b(from|join|into|update|table)\\s+(only\\s+)?' + t + '\\b', 'i');
      if (!re.test(sql)) continue;
      saida[t].telas.add(tela);
      for (const col of estrutura[t]) {
        if (new RegExp('(^|[^a-z0-9_])' + col + '([^a-z0-9_]|$)').test(sql) && !GENERICAS.has(col)) saida[t].colunas[col].add(tela);
      }
      for (const col of GENERICAS) if (saida[t].colunas[col]) saida[t].colunas[col].add(tela); // genéricas: valem onde a tabela é usada
    }
  }
}
function dividir(texto, marcador, rotular, inicial) {
  const pos = []; let m; const re = new RegExp(marcador, 'g');
  while ((m = re.exec(texto))) pos.push({ i: m.index, t: m[0] });
  const blocos = []; if (!pos.length || pos[0].i > 0) blocos.push([inicial, texto.slice(0, pos.length ? pos[0].i : texto.length)]);
  pos.forEach((p, k) => blocos.push([rotular(p.t), texto.slice(p.i, k + 1 < pos.length ? pos[k + 1].i : texto.length)]));
  return blocos;
}

const api = readFileSync('src/api.js', 'utf8');
for (const [tela, b] of dividir(api, "m\\[0\\] === '[a-z-]+'", (t) => ROTAS[t.match(/'([a-z-]+)'/)[1]] || 'Painel › Outras telas', 'Painel › Todas as telas (sessão e permissões)')) varrer(b, tela);
// em api.js há consultas fora das rotas (preâmbulo, ex.: usuarioAtual); já estão no primeiro bloco
const idx = readFileSync('src/index.js', 'utf8');
for (const [tela, b] of dividir(idx, "pathname === '[^']+'|pathname\\.match\\(/[^\\n]*?/\\)|pathname\\.startsWith\\('[^']+'\\)", (t) => (SITE.find(([r]) => r.test(t)) || [0, 'Site › Outras páginas'])[1], 'Site › Todas as páginas (visitas e manutenção)')) varrer(b, tela);
const avaliar = idx.match(/async function avaliar[\s\S]*?\n}\n/); if (avaliar) varrer(avaliar[0], 'Site › Avaliação por estrelas');
for (const [arq, tela] of Object.entries(ARQUIVOS)) varrer(readFileSync(arq, 'utf8'), tela);

// campos usados só para montar as páginas (sem SQL): procurados no código de renderização
for (const arq of ['src/render.js', 'src/nuvem.js', 'src/blocos.js', 'src/organograma.js']) {
  const txt = readFileSync(arq, 'utf8');
  for (const t of ['noticias', 'paginas', 'usuarios', 'categorias']) {
    for (const col of estrutura[t]) {
      if (GENERICAS.has(col) || col.length < 5) continue;
      if (new RegExp('[.\\s{,(]' + col + '\\b').test(txt)) { saida[t].colunas[col].add(ARQUIVOS[arq]); saida[t].telas.add(ARQUIVOS[arq]); }
    }
  }
}

const final = { gerado_em: new Date().toISOString(), tabelas: Object.fromEntries(tabelas.map((t) => [t, { telas: [...saida[t].telas].sort(), colunas: Object.fromEntries(Object.entries(saida[t].colunas).map(([c, s]) => [c, [...s].sort()])) }])) };
writeFileSync('src/mapa-dados.json', JSON.stringify(final, null, 1));
console.log('gravado src/mapa-dados.json:', tabelas.map((t) => `${t}=${final.tabelas[t].telas.length}`).join(' '));
