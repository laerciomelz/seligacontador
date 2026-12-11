// Se Liga Contador - recebe a imagem da tabela enviada pelo painel e grava na pasta pública do Drive.
// Publicar como: Implantar > Nova implantação > Aplicativo da Web
//   Executar como: Eu | Quem pode acessar: Qualquer pessoa
// Também recebe fotos de usuários (acao 'foto') e lista as imagens da pasta (usado pelo seletor de imagens do painel).
// Propriedade do script (Configurações do projeto > Propriedades do script): TOKEN = um texto longo e secreto.
const PASTA = '1oddrBerkiNddN1VAdMHvSL8g7R9c4quJ';

function doPost(e) {
  try {
    const d = JSON.parse(e.postData.contents);
    const token = PropertiesService.getScriptProperties().getProperty('TOKEN');
    if (!token || d.token !== token) return resp({ erro: 'não autorizado' });
    if (d.acao === 'listar') {
      const pasta = /^[\w-]{10,80}$/.test(d.pasta || '') ? d.pasta : PASTA;
      const it = DriveApp.getFolderById(pasta).getFiles();
      const out = [];
      while (it.hasNext() && out.length < 300) {
        const f = it.next();
        if (String(f.getMimeType()).indexOf('image/') === 0 && !f.isTrashed()) out.push({ id: f.getId(), name: f.getName(), createdTime: f.getDateCreated().toISOString() });
      }
      out.sort(function (a, b) { return a.createdTime < b.createdTime ? 1 : -1; });
      return resp({ arquivos: out.slice(0, 100) });
    }
    if (d.acao === 'foto') { // foto do usuário: JPEG em base64, gravada com o nome completo; a anterior de mesmo nome vai para a lixeira
      const pastaF = /^[\w-]{10,80}$/.test(d.pasta || '') ? d.pasta : PASTA;
      if (!/^[^\\\/:*?"<>|]{1,100}\.jpg$/.test(d.nome || '')) return resp({ erro: 'nome inválido' });
      if (typeof d.base64 !== 'string' || d.base64.length < 100 || d.base64.length > 600000) return resp({ erro: 'foto inválida' });
      const pf = DriveApp.getFolderById(pastaF);
      const antigos = pf.getFilesByName(d.nome);
      while (antigos.hasNext()) antigos.next().setTrashed(true);
      const arqF = pf.createFile(Utilities.newBlob(Utilities.base64Decode(d.base64), 'image/jpeg', d.nome));
      return resp({ id: arqF.getId() });
    }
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
