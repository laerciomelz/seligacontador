// Tabelas em Markdown nos textos viram imagem (SVG) guardada no Drive; o banco fica só com o ID.
import { parseTabela, tabelaArquivoSvg, descricaoTabela } from './render.js';
import { driveConfigurado, enviarArquivo } from './drive.js';

async function hash8(s) {
  const d = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s));
  return [...new Uint8Array(d)].slice(0, 4).map((b) => b.toString(16).padStart(2, '0')).join('');
}

// Percorre os blocos de texto, envia cada tabela ao Drive e troca o bloco por ![descrição](drive:ID).
// Se o Drive não estiver configurado, ou o envio falhar, a tabela continua como texto (o site a desenha na hora).
export async function converterTabelas(blocos, env, prefixo = 'tabela') {
  if (!driveConfigurado(env)) return blocos;
  const vistos = new Map();
  const saida = [];
  for (const b of blocos) {
    if (b.tipo !== 'texto') { saida.push(b); continue; }
    const partes = b.texto.replace(/\r\n?/g, '\n').split(/\n{2,}/);
    for (let i = 0; i < partes.length; i++) {
      const bloco = partes[i].trim();
      if (!bloco.startsWith('|')) continue;
      const t = parseTabela(bloco);
      if (!t) continue;
      try {
        const svg = tabelaArquivoSvg(t);
        const h = await hash8(svg);
        if (!vistos.has(h)) vistos.set(h, await enviarArquivo(env, { nome: `${prefixo}-${h}.svg`, mime: 'image/svg+xml', conteudo: svg }));
        partes[i] = `![${descricaoTabela(t.linhas)}](drive:${vistos.get(h)})`;
      } catch (e) {
        console.error('tabela não enviada ao Drive:', e.message);
      }
    }
    saida.push({ ...b, texto: partes.join('\n\n') });
  }
  return saida;
}
