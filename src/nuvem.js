// Nuvem de palavras: palavras de conteúdo das matérias publicadas (sem preposições, conjunções, artigos, pronomes etc.).
const PARADAS = `a o as os um uma uns umas de do da dos das dum duma duns dumas em no na nos nas num numa nuns numas por pelo pela pelos pelas per para pra pro com sem sob sobre sobretudo entre ate desde ante apos perante contra durante mediante conforme segundo
e ou mas porem contudo todavia entretanto logo pois porque porquanto que se como quando enquanto embora conquanto nem tambem assim portanto ainda ja so apenas
eu tu ele ela nos vos eles elas me te lhe lhes nos se si mim ti comigo contigo consigo meu minha meus minhas teu tua teus tuas seu sua seus suas nosso nossa nossos nossas vosso vossa
este esta estes estas esse essa esses essas aquele aquela aqueles aquelas isto isso aquilo aqui ali la ca onde aonde donde qual quais quem cujo cuja cujos cujas quanto quanta quantos quantas
ser sou es e somos sao era eram foi foram fui sera serao seja sejam sendo sido ser estar esta estao estava estavam estive esteve estao estando estado ter tem tenho temos tinha tinham teve tiveram tendo tido haver ha havia houve ir vai vao vamos foi fazer faz fazem feito fazendo pode podem poder podemos deve devem dever
mais menos muito muita muitos muitas pouco pouca poucos poucas bem mal mesmo mesma mesmos mesmas outro outra outros outras cada todo toda todos todas qualquer quaisquer algum alguma alguns algumas nenhum nenhuma nada tudo algo ninguem
nao sim tao tanto tanta tantos tantas apos antes depois sempre nunca agora hoje entao so alem
ao aos aa aas pelo nesse nessa nesses nessas neste nesta nestes nestas nisso nisto naquele naquela dele dela deles delas desse dessa desses dessas deste desta destes destas disso disto daquele daquela
sao ser ter sua seu uso exemplo caso forma maneira parte partir vez vezes tipo tipos etc`.split(/\s+/);
const SEM_ACENTO = (s) => s.normalize('NFD').replace(/[̀-ͯ]/g, '');
const PARADA = new Set(PARADAS.map(SEM_ACENTO));

export function nuvemDe(rows, limite = 40) {
  const cont = new Map();
  const somar = (txt, peso = 1) => {
    const limpo = String(txt || '').replace(/!?\[[^\]]*\]\([^)]*\)/g, ' ').replace(/https?:\/\/\S+/g, ' ').replace(/drive:\S+/g, ' ');
    for (const w of limpo.toLowerCase().match(/[a-zà-ÿ]{4,}/g) || []) {
      const k = SEM_ACENTO(w);
      if (PARADA.has(k) || /^(contab|contad)/.test(k)) continue; // contábil, contabilidade, contador…: o site todo é sobre isso
      const e = cont.get(k) || { n: 0, formas: new Map() };
      e.n += peso; e.formas.set(w, (e.formas.get(w) || 0) + 1);
      cont.set(k, e);
    }
  };
  for (const r of rows) {
    somar(r.titulo, 3); somar(r.subtitulo, 2); somar(r.palavras_chave, 3);
    let blocos = r.blocos; if (typeof blocos === 'string') { try { blocos = JSON.parse(blocos); } catch (e) { blocos = []; } }
    for (const b of Array.isArray(blocos) ? blocos : []) if (b && b.tipo === 'texto') somar(b.texto);
  }
  const top = [...cont.entries()].filter(([, e]) => e.n >= 2).sort((a, b) => b[1].n - a[1].n || a[0].localeCompare(b[0])).slice(0, limite);
  if (!top.length) return [];
  const max = top[0][1].n, min = top[top.length - 1][1].n;
  const nivel = (n) => (max === min ? 3 : 1 + Math.round((4 * Math.log(n / min)) / Math.log(max / min)));
  return top
    .map(([, e]) => ({ palavra: [...e.formas.entries()].sort((a, b) => b[1] - a[1])[0][0], n: e.n, nivel: nivel(e.n) }))
    .sort((a, b) => a.palavra.localeCompare(b.palavra, 'pt-BR'));
}
