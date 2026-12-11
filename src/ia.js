// Declaração de uso de IA nas matérias: itens e ferramentas que o autor pode marcar.
export const ITENS_IA = [
  { id: 'pesquisa', rotulo: 'Pesquisa de fontes e dados', ias: ['ChatGPT', 'Gemini', 'Claude', 'Copilot', 'Perplexity', 'SciSpace', 'Elicit'] },
  { id: 'resumo', rotulo: 'Resumo ou explicação de textos e documentos', ias: ['ChatGPT', 'Gemini', 'Claude', 'Copilot', 'NotebookLM', 'SciSpace'] },
  { id: 'escrita', rotulo: 'Escrita ou reescrita de trechos do texto', ias: ['ChatGPT', 'Gemini', 'Claude', 'Copilot', 'Meta AI'] },
  { id: 'revisao', rotulo: 'Revisão ortográfica e gramatical', ias: ['Grammarly', 'LanguageTool', 'ChatGPT', 'Gemini', 'Claude', 'Copilot'] },
  { id: 'traducao', rotulo: 'Tradução', ias: ['DeepL', 'Google Tradutor', 'ChatGPT', 'Gemini', 'Claude', 'Copilot'] },
  { id: 'titulo', rotulo: 'Sugestão de título, subtítulo e palavras-chave', ias: ['ChatGPT', 'Gemini', 'Claude', 'Copilot'] },
  { id: 'dados', rotulo: 'Análise de dados, tabelas e gráficos', ias: ['ChatGPT', 'Gemini', 'Claude', 'Copilot'] },
  { id: 'imagem', rotulo: 'Criação ou edição de imagens', ias: ['ChatGPT (imagens)', 'Gemini (imagens)', 'Midjourney', 'Adobe Firefly', 'Canva (IA)', 'Copilot Designer'] },
];
const s = (v, n) => (typeof v === 'string' ? v.trim().slice(0, n) : '');
// Valida o que veio do navegador; devolve null se não houver declaração.
export function limparUsoIA(x) {
  if (!x || typeof x !== 'object' || typeof x.usou !== 'boolean') return null;
  if (!x.usou) return { usou: false, itens: [], outro: '' };
  const itens = [];
  for (const i of Array.isArray(x.itens) ? x.itens : []) {
    const base = ITENS_IA.find((b) => b.id === i?.id);
    if (!base || itens.some((y) => y.id === base.id)) continue;
    itens.push({ id: base.id, ias: (Array.isArray(i.ias) ? i.ias : []).filter((a) => base.ias.includes(a)), outra: s(i.outra, 80) });
  }
  return { usou: true, itens, outro: s(x.outro, 300) };
}
export const declarou = (u) => !!u && (u.usou === false || u.itens.length > 0 || !!u.outro);
// Texto exibido no fim da matéria publicada.
export function textoUsoIA(u) {
  if (!u || typeof u !== 'object') return null;
  if (u.usou === false) return 'O autor declarou que não usou inteligência artificial na produção deste texto.';
  const partes = (u.itens || []).map((i) => {
    const b = ITENS_IA.find((y) => y.id === i.id);
    if (!b) return null;
    const ias = [...(i.ias || []), ...(i.outra ? [i.outra] : [])];
    return b.rotulo.toLowerCase() + (ias.length ? ` (${ias.join(', ')})` : '');
  }).filter(Boolean);
  if (u.outro) partes.push(u.outro);
  return partes.length ? 'O autor declarou ter usado inteligência artificial em: ' + partes.join('; ') + '.' : null;
}
