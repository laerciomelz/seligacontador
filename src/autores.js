// Endereço público do autor: usuário do e-mail cadastrado (parte antes do @), sem acentos nem caracteres especiais.
// Quem não tem cadastro usa o próprio nome nessa mesma forma.
const limpar = (s) => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]/g, '');
const chave = (s) => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/\s+/g, ' ').trim();

export const slugDe = limpar;

// Acrescenta `slug` a cada item { nome, ... }.
export async function comSlugs(q, lista) {
  const us = await q(`select nome, email from usuarios where ativo`);
  const porNome = new Map(us.map((u) => [chave(u.nome), limpar(String(u.email || '').split('@')[0])]));
  const usados = new Map();
  return lista.map((a) => {
    let slug = porNome.get(chave(a.nome)) || limpar(a.nome);
    if (usados.has(slug) && usados.get(slug) !== a.nome) slug += limpar(a.nome).slice(0, 4);
    usados.set(slug, a.nome);
    return { ...a, slug };
  });
}
