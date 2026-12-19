(() => {
  if (window.__expertiseCopilotoAtivo) {
    return;
  }
  window.__expertiseCopilotoAtivo = true;

  const REGRAS_ALERTA = [
    {
      tipo: 'CONVOCACAO_ANEXO',
      titulo: 'Convocação de anexo',
      severidade: 'critico',
      regex: /(convocad[ao]|envio de anexo|encaminhar.*proposta|prazo de\s*2\s*h|anexo.*habilita)/i,
    },
    {
      tipo: 'DILIGENCIA',
      titulo: 'Diligência ou exequibilidade',
      severidade: 'critico',
      regex: /(dilig[eê]ncia|exequibilidade|planilha de custos|comprovar.*pre[cç]o)/i,
    },
    {
      tipo: 'SUSPENSAO',
      titulo: 'Sessão suspensa ou retomada',
      severidade: 'alto',
      regex: /(sess[aã]o.*suspens|retomada.*sess[aã]o|reagendad[ao]|aguardem.*retorno)/i,
    },
    {
      tipo: 'RECURSO',
      titulo: 'Prazo de recurso',
      severidade: 'alto',
      regex: /(inten[cç][aã]o de recurso|prazo.*recurso|contrarraz[oõ]es|fase recursal)/i,
    },
    {
      tipo: 'RESULTADO',
      titulo: 'Resultado ou homologação',
      severidade: 'info',
      regex: /(adjudicad[ao]|homologad[ao]|declarad[ao]\s*vencedor|aceit[ao].*proposta)/i,
    },
  ];

  const vistos = new Set();

  function hashCurto(texto) {
    let h = 0;
    for (let i = 0; i < texto.length; i++) {
      h = ((h << 5) - h) + texto.charCodeAt(i);
      h |= 0;
    }
    return String(h);
  }

  function textoEhVisivelSeguro(el) {
    if (!el || el.nodeType !== 1) return false;
    const tag = (el.tagName || '').toUpperCase();
    if (['SCRIPT', 'STYLE', 'NOSCRIPT', 'INPUT', 'TEXTAREA', 'SELECT'].includes(tag)) return false;
    if (el.closest('input[type="password"]')) return false;
    return true;
  }

  function escanearPagina() {
    if (!window.__expertiseMonitorando) return;
    const candidatos = document.querySelectorAll('p, li, td, div[class*="chat"], div[class*="mensag"], div[class*="msg"], span[class*="status"], span[class*="alerta"]');
    let enviados = 0;
    for (const el of candidatos) {
      if (enviados >= 5) break;
      if (!textoEhVisivelSeguro(el)) continue;
      if (el.children && el.children.length > 4) continue;
      const texto = (el.innerText || '').replace(/\s+/g, ' ').trim();
      if (texto.length < 16 || texto.length > 260) continue;

      for (const regra of REGRAS_ALERTA) {
        if (regra.regex.test(texto)) {
          const h = hashCurto(window.location.hostname + '|' + regra.tipo + '|' + texto.slice(0, 120));
          if (vistos.has(h)) continue;
          vistos.add(h);
          enviados += 1;
          chrome.runtime.sendMessage({
            type: 'EXPERTISE_ALERTA',
            alerta: {
              hash: h,
              tipo: regra.tipo,
              titulo: regra.titulo,
              severidade: regra.severidade,
              texto,
              portal: window.location.hostname,
              url: window.location.href,
              horario: new Date().toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' }),
            },
          });
          break;
        }
      }
    }
  }

  chrome.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
    if (!msg || typeof msg !== 'object') return false;

    if (msg.type === 'EXPERTISE_MONITORAR') {
      window.__expertiseMonitorando = Boolean(msg.ativo);
      if (window.__expertiseMonitorando) {
        escanearPagina();
      }
      sendResponse({ ok: true, ativo: window.__expertiseMonitorando });
      return true;
    }

    if (msg.type === 'EXPERTISE_FILL_ACTIVE_INPUT') {
      const el = document.activeElement;
      if (!el || !['INPUT', 'TEXTAREA'].includes(el.tagName)) {
        sendResponse({ ok: false, motivo: 'Clique primeiro em um campo de texto ou valor na página do portal.' });
        return true;
      }
      const inputType = (el.getAttribute('type') || 'text').toLowerCase();
      if (inputType === 'password' || inputType === 'file' || inputType === 'hidden') {
        sendResponse({ ok: false, motivo: 'Por segurança, a extensão nunca preenche senhas ou anexos ocultos.' });
        return true;
      }
      const valor = String(msg.valor ?? '');
      const setter = Object.getOwnPropertyDescriptor(
        el.tagName === 'TEXTAREA' ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype,
        'value',
      )?.set;
      if (setter) setter.call(el, valor);
      else el.value = valor;
      el.dispatchEvent(new Event('input', { bubbles: true }));
      el.dispatchEvent(new Event('change', { bubbles: true }));
      sendResponse({ ok: true });
      return true;
    }

    return false;
  });

  window.__expertiseMonitorando = true;
  escanearPagina();
  setInterval(escanearPagina, 6000);
})();