chrome.runtime.onInstalled.addListener(() => {
  if (chrome.sidePanel && chrome.sidePanel.setPanelBehavior) {
    chrome.sidePanel.setPanelBehavior({ openPanelOnActionClick: true }).catch(() => {});
  }
});

chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
  if (msg?.type === 'EXPERTISE_PORTAL_EVENT' && sender?.tab?.id) {
    chrome.storage.local.get(['expertiseAlertas'], (res) => {
      const lista = Array.isArray(res.expertiseAlertas) ? res.expertiseAlertas : [];
      const jaExiste = lista.some((a) => a.chave === msg.chave);
      if (!jaExiste) {
        const atualizada = [msg, ...lista].slice(0, 40);
        chrome.storage.local.set({ expertiseAlertas: atualizada });
      }
      sendResponse({ ok: true });
    });
    return true;
  }
  return false;
});