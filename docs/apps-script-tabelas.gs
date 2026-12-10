// Se Liga Contador - recebe a imagem da tabela enviada pelo painel e grava na pasta pública do Drive.
// Publicar como: Implantar > Nova implantação > Aplicativo da Web
//   Executar como: Eu | Quem pode acessar: Qualquer pessoa
// Propriedade do script (Configurações do projeto > Propriedades do script): TOKEN = um texto longo e secreto.
const PASTA = '1oddrBerkiNddN1VAdMHvSL8g7R9c4quJ';

function doPost(e) {
  try {
    const d = JSON.parse(e.postData.contents);
    const token = PropertiesService.getScriptProperties().getProperty('TOKEN');
    if (!token || d.token !== token) return resp({ erro: 'não autorizado' });
    if (!/^[\w.-]{1,120}\.svg$/.test(d.nome || '')) return resp({ erro: 'nome inválido' });
    if (typeof d.conteudo !== 'string' || d.conteudo.length > 500000) return resp({ erro: 'conteúdo inválido' });
    const arq = DriveApp.getFolderById(PASTA).createFile(d.nome, d.conteudo, 'image/svg+xml');
    return resp({ id: arq.getId() });
  } catch (err) {
    return resp({ erro: String(err) });
  }
}

function resp(o) {
  return ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON);
}
