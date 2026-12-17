const portalNomeEl = document.getElementById('portalNome');
const portalLoginEl = document.getElementById('portalLogin');
const statusBadgeEl = document.getElementById('statusBadge');
const btnPermitir = document.getElementById('btnPermitir');
const btnPausar = document.getElementById('btnPausar');
const btnLimpar = document.getElementById('btnLimpar');
const alertListEl = document.getElementById('alertList');

function identificarPortal(urlStr) {
  try {
    const h = new URL(urlStr).hostname.toLowerCase();
    if (h.includes('comprasnet') || h.includes('compras.gov.br') || h.includes('serpro.gov.br')) return { nome: 'Compras.gov.br', login: 'Conta Gov.br ou Certificado' };
    if (h.includes('portaldecompraspublicas')) return { nome: 'Portal de Compras Públicas', login: 'Login próprio ou Certificado' };
    if (h.includes('bllcompras') || h.includes('bll.org.br')) return { nome: 'BLL Compras', login: 'E-mail e teclado virtual' };
    if (h.includes('bnc.org.br') || h.includes('bnccompras')) return { nome: 'BNC', login: 'Login próprio BNC' };
    if (h.includes('licitardigital')) return { nome: 'Licitar Digital', login: 'Login próprio ou Certificado' };
    if (h.includes('licitanet')) return { nome: 'Licitanet', login: 'Login próprio ou Certificado' };
    if (h.includes('bbmnet')) return { nome: 'BBMNET', login: 'Credencial BBMNET' };
    if (h.includes('licitacoes-e')) return { nome: 'Licitações-e (Banco do Brasil)', login: 'Banco do Brasil / Chave J' };
    if (h.includes('bec.sp.gov.br')) return { nome: 'BEC/SP', login: 'Login próprio BEC' };
    return { nome: h.replace(/^www\./, '') || 'Página aberta', login: 'Login próprio do site' };
  } catch {
    return { nome: 'Aba do navegador', login: '' };
  }
}

function escapeHtml(txt) {
  return String(txt || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

function renderAlertas(lista) {
  if (!Array.isArray(lista) || lista.length === 0) {
    alertListEl.innerHTML = '<div class="empty">Nenhum alerta capturado ainda. Clique em <strong>Permitir nesta aba</strong> dentro do portal em disputa.</div>';
    return;
  }
  alertListEl.innerHTML = lista.map((a) => `
    <div class="alert-item ${escapeHtml(a.nivel)}">
      <div class="alert-top">
        <span>${escapeHtml(a.categoria)} · ${escapeHtml(a.portal)}</span>
        <span>${escapeHtml(a.horario)}</span>
      </div>
      <div class="alert-text">${escapeHtml(a.trecho)}</div>
    </div>
  `).join('');
}

async function atualizarAbaAtual() {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  if (!tab?.url) return;
  const info = identificarPortal(tab.url);
  portalNomeEl.textContent = info.nome;
  portalLoginEl.textContent = info.login;
}

btnPermitir.addEventListener('click', async () => {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  if (!tab?.id || !tab?.url || !/^https?:\/\//i.test(tab.url)) {
    statusBadgeEl.textContent = 'Abra uma página http/https de um portal primeiro';
    return;
  }
  await chrome.scripting.executeScript({
    target: { tabId: tab.id },
    files: ['content-script.js'],
  });
  statusBadgeEl.textContent = 'Monitorando alertas nesta aba (Modo Assistido)';
  statusBadgeEl.classList.add('on');
  btnPermitir.style.display = 'none';
  btnPausar.style.display = 'block';
});

btnPausar.addEventListener('click', async () => {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  if (tab?.id) {
    await chrome.scripting.executeScript({
      target: { tabId: tab.id },
      func: () => { window.__expertiseMonitorPermitido = false; },
    }).catch(() => {});
  }
  statusBadgeEl.textContent = 'Pausado nesta aba';
  statusBadgeEl.classList.remove('on');
  btnPausar.style.display = 'none';
  btnPermitir.style.display = 'block';
});

btnLimpar.addEventListener('click', () => {
  chrome.storage.local.set({ expertiseAlertas: [] });
  renderAlertas([]);
});

chrome.storage.onChanged.addListener((changes, area) => {
  if (area === 'local' && changes.expertiseAlertas) {
    renderAlertas(changes.expertiseAlertas.newValue || []);
  }
});

chrome.storage.local.get(['expertiseAlertas'], (res) => {
  renderAlertas(res.expertiseAlertas || []);
});

atualizarAbaAtual();
chrome.tabs.onActivated.addListener(atualizarAbaAtual);
chrome.tabs.onUpdated.addListener((_id, info) => {
  if (info.url) atualizarAbaAtual();
});