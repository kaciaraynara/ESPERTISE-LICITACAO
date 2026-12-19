chrome.runtime.onInstalled.addListener(() => {
  chrome.sidePanel.setPanelBehavior({ openPanelOnActionClick: true }).catch(() => {});
});

chrome.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
  if (!msg || typeof msg !== 'object') return false;

  if (msg.type === 'EXPERTISE_ALERTA' && msg.alerta) {
    chrome.storage.local.get(['expertiseAlertas'], (res) => {
      const lista = Array.isArray(res.expertiseAlertas) ? res.expertiseAlertas : [];
      const jaExiste = lista.some((a) => a.hash && a.hash === msg.alerta.hash);
      if (!jaExiste) {
        const atualizada = [msg.alerta, ...lista].slice(0, 60);
        chrome.storage.local.set({ expertiseAlertas: atualizada });
      }
      sendResponse({ ok: true });
    });
    return true;
  }

  return false;
});