// Preload isolado para a webview do portal oficial.
// Nunca lê, intercepta ou armazena senhas, tokens ou certificados digitais.
const { ipcRenderer } = require('electron');

function detectarContextoBasico() {
  const url = String(window.location.href || '');
  const host = String(window.location.hostname || '').toLowerCase();
  const title = String(document.title || '');
  const bodyText = String(document.body?.innerText || '').slice(0, 6000).toLowerCase();

  const emTelaLogin =
    /login|entrar|acesso|autentic|gov\.br|sso/i.test(url) ||
    /faça login|entre com gov\.br|informe seu cpf|usuário e senha/i.test(bodyText);

  const alertaSuspensao =
    /sessão suspensa|pregão suspenso|disputa suspensa|em suspensão|chat do pregoeiro/i.test(bodyText);

  const possivelSalaDisputa =
    /disputa|sala|lances|pregão|sessão pública|concorrência/i.test(url + ' ' + title) &&
    !emTelaLogin;

  let portalName = host.replace(/^www\./, '') || 'Portal Oficial';
  if (host.includes('comprasnet') || host.includes('compras.gov.br') || host.includes('serpro.gov.br')) portalName = 'Compras.gov.br';
  else if (host.includes('portaldecompraspublicas')) portalName = 'Portal de Compras Públicas';
  else if (host.includes('bllcompras') || host.includes('bll.org.br')) portalName = 'BLL Compras';
  else if (host.includes('bnc.org.br') || host.includes('bnccompras')) portalName = 'BNC';
  else if (host.includes('licitardigital')) portalName = 'Licitar Digital';
  else if (host.includes('licitanet')) portalName = 'Licitanet';
  else if (host.includes('bbmnet')) portalName = 'BBMNET';
  else if (host.includes('licitacoes-e')) portalName = 'Licitações-e (Banco do Brasil)';
  else if (host.includes('bec.sp.gov.br')) portalName = 'BEC/SP';

  return {
    type: 'PORTAL_CONTEXT_UPDATE',
    portalName,
    host,
    url,
    emTelaLogin,
    possivelSalaDisputa,
    alertaSuspensao,
    modoAdaptador: 'ASSISTIDO',
  };
}

let ultimoResumo = '';
function reportarContexto() {
  try {
    const info = detectarContextoBasico();
    const chave = `${info.host}|${info.emTelaLogin}|${info.possivelSalaDisputa}|${info.alertaSuspensao}`;
    if (chave !== ultimoResumo) {
      ultimoResumo = chave;
      ipcRenderer.send('portal-sync-update', info);
    }
  } catch {
    // Silencioso para não interferir na navegação do portal
  }
}

window.addEventListener('DOMContentLoaded', () => {
  reportarContexto();
  setInterval(reportarContexto, 4000);
});