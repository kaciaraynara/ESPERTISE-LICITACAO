(() => {
  if (window.__expertiseMonitorAtivo) return;
  window.__expertiseMonitorAtivo = true;

  const REGRAS_ALERTA = [
    { categoria: 'CONVOCAÇÃO / ANEXO', nivel: 'critico', re: /convocad[oa]|anexar proposta|proposta readequada|prazo de 2\s*\(duas\)\s*horas|prazo de 2\s*h/i },
    { categoria: 'DILIGÊNCIA / EXEQUIBILIDADE', nivel: 'critico', re: /dilig[êe]ncia|inexequ[íi]vel|exequibilidade|planilha de composi[çc][ãa]o|comprovar custo/i },
    { categoria: 'SUSPENSÃO', nivel: 'alto', re: /sess[ãa]o suspensa|preg[ãa]o suspenso|disputa suspensa|em suspens[ãa]o/i },
    { categoria: 'RECURSO', nivel: 'alto', re: /inten[çc][ãa]o de recurso|prazo recursal|contrarraz[õo]es|manifestar recurso/i },
    { categoria: 'ADJUDICAÇÃO / HOMOLOGAÇÃO', nivel: 'info', re: /adjudicad[oa]|homologad[oa]|declarad[oa] venced/i },
  ];

  function detectarPortal(hostname) {
    const h = String(hostname || '').toLowerCase();
    if (h.includes('comprasnet') || h.includes('compras.gov.br') || h.includes('serpro.gov.br')) {
      return { nome: 'Compras.gov.br', login: 'Conta Gov.br ou Certificado' };
    }
    if (h.includes('portaldecompraspublicas')) {
      return { nome: 'Portal de Compras Públicas', login: 'Login próprio ou Certificado' };
    }
    if (h.includes('bllcompras') || h.includes('bll.org.br')) {
      return { nome: 'BLL Compras', login: 'E-mail e teclado virtual' };
    }
    if (h.includes('bnc.org.br') || h.includes('bnccompras')) {
      return { nome: 'BNC', login: 'Login próprio BNC' };
    }
    if (h.includes('licitardigital')) {
      return { nome: 'Licitar Digital', login: 'Login próprio ou Certificado' };
    }
    if (h.includes('licitanet')) {
      return { nome: 'Licitanet', login: 'Login próprio ou Certificado' };
    }
    if (h.includes('bbmnet')) {
      return { nome: 'BBMNET', login: 'Credencial BBMNET' };
    }
    if (h.includes('licitacoes-e')) {
      return { nome: 'Licitações-e (Banco do Brasil)', login: 'Banco do Brasil / Chave J' };
    }
    if (h.includes('bec.sp.gov.br')) {
      return { nome: 'BEC/SP', login: 'Login próprio BEC' };
    }
    return { nome: h.replace(/^www\./, '') || 'Portal Oficial', login: 'Login próprio do portal' };
  }

  function lerTextoVisivelSeguro() {
    // Nunca lê valores de campos de formulário ou senhas.
    const texto = String(document.body?.innerText || '');
    return texto.slice(0, 20000);
  }

  const chavesVistas = new Set();

  function verificarPagina() {
    if (!window.__expertiseMonitorPermitido) return;
    const portal = detectarPortal(window.location.hostname);
    const texto = lerTextoVisivelSeguro();
    const linhas = texto.split(/\n+/).map((l) => l.trim()).filter((l) => l.length >= 12 && l.length <= 260);

    for (const linha of linhas) {
      for (const regra of REGRAS_ALERTA) {
        if (!regra.re.test(linha)) continue;
        const chave = `${portal.nome}|${regra.categoria}|${linha.slice(0, 90)}`;
        if (chavesVistas.has(chave)) continue;
        chavesVistas.add(chave);
        chrome.runtime.sendMessage({
          type: 'EXPERTISE_PORTAL_EVENT',
          chave,
          portal: portal.nome,
          categoria: regra.categoria,
          nivel: regra.nivel,
          trecho: linha.slice(0, 200),
          url: window.location.href,
          horario: new Date().toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit', second: '2-digit' }),
        }).catch(() => {});
      }
    }
  }

  window.__expertiseMonitorPermitido = true;
  verificarPagina();
  if (!window.__expertiseMonitorInterval) {
    window.__expertiseMonitorInterval = setInterval(verificarPagina, 5000);
  }
})();