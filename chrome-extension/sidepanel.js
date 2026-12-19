const PORTAIS = [
  { match: /comprasnet|gov\.br\/compras/i, nome: 'Compras.gov.br', login: 'Entre normalmente usando sua conta Gov.br.' },
  { match: /portaldecompraspublicas/i, nome: 'Portal de Compras Públicas', login: 'Entre com seu e-mail/CPF e senha do portal.' },
  { match: /licitardigital/i, nome: 'Licitar Digital', login: 'Entre com seu usuário e senha cadastrados.' },
  { match: /bllcompras|bll\.org/i, nome: 'BLL Compras', login: 'Entre com seu e-mail e teclado virtual do portal.' },
  { match: /licitacoes-e|bb\.com\.br/i, nome: 'Licitações-e (Banco do Brasil)', login: 'Entre com sua Chave J e senha.' },
  { match: /bnc\.org|bnccompras/i, nome: 'BNC', login: 'Entre com seu usuário e senha da BNC.' },
  { match: /banrisul|pregaoonlinebanrisul/i, nome: 'Pregão Online Banrisul', login: 'Entre com seu login Banrisul.' },
  { match: /compras\.mg\.gov/i, nome: 'Compras MG', login: 'Entre com seu acesso estadual de Minas Gerais.' },
  { match: /bec\.sp\.gov|compras\.rs\.gov/i, nome: 'Portal Estadual (BEC / RS)', login: 'Entre com seu login do portal estadual.' },
];

const portalNameEl = document.getElementById('portalName');
const portalLoginEl = document.getElementById('portalLogin');
const statusBadgeEl = document.getElementById('statusBadge');
const btnPermitir = document.getElementById('btnPermitir');
const btnPausar = document.getElementById('btnPausar');
const btnLimpar = document.getElementById('btnLimpar');
const alertListEl = document.getElementById('alertList');

const tabBtns = document.querySelectorAll('.tab-btn');
tabBtns.forEach((btn) => {
  btn.addEventListener('click', () => {
    const target = btn.getAttribute('data-tab');
    tabBtns.forEach((b) => b.classList.toggle('active', b === btn));
    document.querySelectorAll('.panel').forEach((p) => p.classList.toggle('active', p.id === `tab-${target}`));
  });
});

function showMsg(id, text, tipo) {
  const el = document.getElementById(id);
  el.textContent = text;
  el.className = `msg-box show ${tipo || ''}`;
}

function detectarPortal(url) {
  const encontrado = PORTAIS.find((p) => p.match.test(url || ''));
  return encontrado || { nome: 'Outro site / Portal', login: 'Você pode usar copiar/colar e ativar os alertas se for um portal de licitação.' };
}

async function getAbaAtiva() {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  return tab;
}

async function atualizarAbaAtual() {
  const tab = await getAbaAtiva();
  const info = detectarPortal(tab?.url || '');
  portalNameEl.textContent = info.nome;
  portalLoginEl.textContent = info.login;
}

function setStatusAtivo(ativo) {
  statusBadgeEl.textContent = ativo ? 'Acompanhando esta aba' : 'Pausado nesta aba';
  statusBadgeEl.classList.toggle('on', ativo);
  btnPermitir.style.display = ativo ? 'none' : 'block';
  btnPausar.style.display = ativo ? 'block' : 'none';
}

function renderAlertas(lista) {
  alertListEl.innerHTML = '';
  if (!Array.isArray(lista) || lista.length === 0) {
    alertListEl.innerHTML = '<div class="empty">Nenhum alerta ainda. Ative o acompanhamento na aba do portal.</div>';
    return;
  }
  for (const a of lista) {
    const item = document.createElement('div');
    item.className = `alert-item ${a.severidade || ''}`;
    const top = document.createElement('div');
    top.className = 'alert-top';
    top.innerHTML = `<span>${a.titulo || 'Alerta'}</span><span>${a.horario || ''}</span>`;
    const body = document.createElement('div');
    body.className = 'alert-text';
    body.textContent = a.texto || '';
    item.appendChild(top);
    item.appendChild(body);
    alertListEl.appendChild(item);
  }
}

async function enviarParaCampoAtivo(valor, msgElId) {
  const tab = await getAbaAtiva();
  if (!tab?.id) return showMsg(msgElId, 'Nenhuma aba ativa encontrada.', 'err');
  try {
    await chrome.scripting.executeScript({ target: { tabId: tab.id }, files: ['content-script.js'] });
    const resp = await chrome.tabs.sendMessage(tab.id, { type: 'EXPERTISE_FILL_ACTIVE_INPUT', valor });
    if (resp?.ok) showMsg(msgElId, `Valor ${valor} colado no campo selecionado. Confira antes de enviar.`, 'ok');
    else showMsg(msgElId, resp?.motivo || 'Clique primeiro em um campo da página do portal.', 'err');
  } catch {
    showMsg(msgElId, 'Abra uma página http/https do portal para preencher campos.', 'err');
  }
}

// Proposta
document.getElementById('btnSalvarProposta').addEventListener('click', () => {
  const dados = {
    edital: document.getElementById('propEdital').value.trim(),
    url: document.getElementById('propUrl').value.trim(),
    objeto: document.getElementById('propObjeto').value.trim(),
    valor: document.getElementById('propValor').value.trim(),
    validade: document.getElementById('propValidade').value.trim(),
  };
  chrome.storage.local.set({ expertiseProposta: dados }, () => {
    showMsg('msgProposta', 'Dados da proposta salvos no seu navegador.', 'ok');
  });
});

document.getElementById('btnAbrirPortal').addEventListener('click', () => {
  const url = document.getElementById('propUrl').value.trim();
  if (!/^https?:\/\//i.test(url)) {
    return showMsg('msgProposta', 'Informe o link oficial começando com https://', 'err');
  }
  chrome.tabs.create({ url });
});

document.getElementById('btnCopiarProposta').addEventListener('click', async () => {
  const edital = document.getElementById('propEdital').value.trim();
  const objeto = document.getElementById('propObjeto').value.trim();
  const valor = document.getElementById('propValor').value.trim();
  const validade = document.getElementById('propValidade').value.trim() || '60';
  const resumo = `Edital: ${edital}\nObjeto: ${objeto}\nValor total: R$ ${valor}\nValidade da proposta: ${validade} dias`;
  await navigator.clipboard.writeText(resumo);
  showMsg('msgProposta', 'Resumo copiado. Agora é só colar no portal.', 'ok');
});

document.getElementById('btnPreencherValorProposta').addEventListener('click', () => {
  const valor = document.getElementById('propValor').value.trim();
  if (!valor) return showMsg('msgProposta', 'Informe o valor total antes de colar.', 'err');
  enviarParaCampoAtivo(valor, 'msgProposta');
});

// Disputa
document.getElementById('btnSalvarDisputa').addEventListener('click', () => {
  const dados = {
    piso: document.getElementById('dispPiso').value.trim(),
    alvo: document.getElementById('dispAlvo').value.trim(),
  };
  chrome.storage.local.set({ expertiseDisputa: dados }, () => {
    showMsg('msgDisputa', 'Piso mínimo e lance alvo salvos.', 'ok');
  });
});

document.getElementById('btnValidarLance').addEventListener('click', () => {
  const piso = Number(document.getElementById('dispPiso').value);
  const lance = Number(document.getElementById('dispLance').value);
  if (!Number.isFinite(lance) || lance <= 0) {
    return showMsg('msgDisputa', 'Digite um valor de lance válido.', 'err');
  }
  if (Number.isFinite(piso) && piso > 0 && lance < piso) {
    return showMsg('msgDisputa', `BLOQUEADO: R$ ${lance.toFixed(2)} está abaixo do seu piso mínimo (R$ ${piso.toFixed(2)}).`, 'err');
  }
  enviarParaCampoAtivo(lance.toFixed(2), 'msgDisputa');
});

// Acompanhar
btnPermitir.addEventListener('click', async () => {
  const tab = await getAbaAtiva();
  if (!tab?.id) return;
  try {
    await chrome.scripting.executeScript({ target: { tabId: tab.id }, files: ['content-script.js'] });
    await chrome.tabs.sendMessage(tab.id, { type: 'EXPERTISE_MONITORAR', ativo: true });
    setStatusAtivo(true);
  } catch {
    portalLoginEl.textContent = 'Não foi possível monitorar esta aba. Abra um portal http/https.';
  }
});

btnPausar.addEventListener('click', async () => {
  const tab = await getAbaAtiva();
  if (tab?.id) {
    chrome.tabs.sendMessage(tab.id, { type: 'EXPERTISE_MONITORAR', ativo: false }).catch(() => {});
  }
  setStatusAtivo(false);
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

chrome.storage.local.get(['expertiseAlertas', 'expertiseProposta', 'expertiseDisputa'], (res) => {
  renderAlertas(res.expertiseAlertas || []);
  if (res.expertiseProposta) {
    document.getElementById('propEdital').value = res.expertiseProposta.edital || '';
    document.getElementById('propUrl').value = res.expertiseProposta.url || '';
    document.getElementById('propObjeto').value = res.expertiseProposta.objeto || '';
    document.getElementById('propValor').value = res.expertiseProposta.valor || '';
    document.getElementById('propValidade').value = res.expertiseProposta.validade || '';
  }
  if (res.expertiseDisputa) {
    document.getElementById('dispPiso').value = res.expertiseDisputa.piso || '';
    document.getElementById('dispAlvo').value = res.expertiseDisputa.alvo || '';
  }
});

atualizarAbaAtual();
chrome.tabs.onActivated.addListener(atualizarAbaAtual);
chrome.tabs.onUpdated.addListener((_id, info) => {
  if (info.url) atualizarAbaAtual();
});