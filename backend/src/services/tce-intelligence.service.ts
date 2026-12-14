import axios from 'axios';

// eslint-disable-next-line @typescript-eslint/no-var-requires
const pdfParse = require('pdf-parse');

export interface PregoeiroExtraido {
  nome: string;
  cargo: string;
  origem: 'EDITAL_PDF' | 'ATA_PDF' | 'TCE_ESTADUAL';
  detalhe?: string;
}

export interface ParticipanteEdital {
  cnpj: string | null;
  razaoSocial: string;
  municipio?: string | null;
  uf?: string | null;
  papel: 'VENCEDOR' | 'PARTICIPANTE_ATA' | 'PARTICIPANTE_TCE';
  origem: string;
}

export interface TceCoverageInfo {
  uf: string;
  orgaoTce: string;
  possuiApiAberta: boolean;
  portalUrl: string;
  observacao: string;
}

export interface EditalIntelligenceResult {
  pregoeiros: PregoeiroExtraido[];
  equipeApoio: PregoeiroExtraido[];
  participantes: ParticipanteEdital[];
  fontesConsultadas: string[];
  tce: TceCoverageInfo;
  resumoTransparente: string;
}

export interface EditalIntelligenceParams {
  numeroControlePNCP?: string;
  numeroEdital?: string;
  orgao?: string;
  municipio?: string;
  uf?: string;
  dataAbertura?: string;
}

const TCE_PORTAIS_UF: Record<string, { nome: string; url: string; apiAberta?: boolean }> = {
  AC: { nome: 'TCE-AC', url: 'https://www.tceac.tc.br/' },
  AL: { nome: 'TCE-AL', url: 'https://www.tceal.tc.br/' },
  AM: { nome: 'TCE-AM', url: 'https://www.tce.am.gov.br/' },
  AP: { nome: 'TCE-AP', url: 'https://www.tce.ap.gov.br/' },
  BA: { nome: 'TCE-BA / TCM-BA', url: 'https://www.tce.ba.gov.br/' },
  CE: { nome: 'TCE-CE (SIM Dados Abertos)', url: 'https://api-dados-abertos.tce.ce.gov.br/sim/', apiAberta: true },
  DF: { nome: 'TCDF', url: 'https://www.tc.df.gov.br/' },
  ES: { nome: 'TCE-ES (CidadES)', url: 'https://cidades.tcees.tc.br/' },
  GO: { nome: 'TCM-GO / TCE-GO', url: 'https://www.tce.go.gov.br/' },
  MA: { nome: 'TCE-MA', url: 'https://www.tce.ma.gov.br/' },
  MG: { nome: 'TCE-MG (Fiscalizando com o TCE)', url: 'https://www.tce.mg.gov.br/' },
  MS: { nome: 'TCE-MS', url: 'https://www.tce.ms.gov.br/' },
  MT: { nome: 'TCE-MT', url: 'https://www.tce.mt.gov.br/' },
  PA: { nome: 'TCM-PA / TCE-PA', url: 'https://www.tcepa.tc.br/' },
  PB: { nome: 'TCE-PB (Sagres)', url: 'https://sagresonline.tce.pb.gov.br/' },
  PE: { nome: 'TCE-PE (Tome Conta)', url: 'https://tomeconta.tcepe.tc.br/' },
  PI: { nome: 'TCE-PI', url: 'https://www.tcepi.tc.br/' },
  PR: { nome: 'TCE-PR (PIT)', url: 'https://www.tce.pr.gov.br/' },
  RJ: { nome: 'TCE-RJ', url: 'https://www.tcerj.tc.br/' },
  RN: { nome: 'TCE-RN', url: 'https://www.tce.rn.gov.br/' },
  RO: { nome: 'TCE-RO', url: 'https://www.tce.ro.gov.br/' },
  RR: { nome: 'TCE-RR', url: 'https://www.tce.rr.gov.br/' },
  RS: { nome: 'TCE-RS (LicitaCon)', url: 'https://portal.tce.rs.gov.br/' },
  SC: { nome: 'TCE-SC', url: 'https://www.tcesc.tc.br/' },
  SE: { nome: 'TCE-SE', url: 'https://www.tce.se.gov.br/' },
  SP: { nome: 'TCE-SP (AUDESP)', url: 'https://www.tce.sp.gov.br/' },
  TO: { nome: 'TCE-TO (SICAP-LCO)', url: 'https://www.tceto.tc.br/' },
};

function onlyDigits(v: string): string {
  return String(v || '').replace(/\D/g, '');
}

function normText(v: string): string {
  return String(v || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .trim();
}

function normLicNum(v: string): string {
  return normText(v).toUpperCase().replace(/[^A-Z0-9]/g, '');
}

function cleanPersonName(raw: string): string {
  return String(raw || '')
    .replace(/\s+/g, ' ')
    .replace(/^[:\-–\s]+/, '')
    .replace(/\s*(?:CPF|MATR[IÍ]CULA|PORTARIA|DECRETO|PREGOEIR[OA]|AGENTE|EQUIPE|MEMBRO|COMISS[ÃA]O).*$/i, '')
    .replace(/[.,;:\-\s]+$/, '')
    .trim();
}

function isPlausiblePersonName(name: string): boolean {
  if (!name || name.length < 6 || name.length > 80) return false;
  if (/\d/.test(name)) return false;
  const words = name.split(/\s+/).filter(Boolean);
  if (words.length < 2 || words.length > 8) return false;
  if (/^(pregao|edital|licitacao|municipio|prefeitura|secretaria|estado|brasil|objeto|data|hora|local)$/i.test(words[0])) {
    return false;
  }
  return true;
}

/**
 * Extrai Pregoeiro, Agente de Contratacao e Equipe de Apoio de texto de Edital ou Ata oficial.
 * Nunca inventa nomes: retorna apenas correspondencias explicitas do documento.
 */
export function extrairPregoeiroDeTextoPdf(
  texto: string,
  origem: 'EDITAL_PDF' | 'ATA_PDF'
): { pregoeiros: PregoeiroExtraido[]; equipeApoio: PregoeiroExtraido[] } {
  const pregoeiros: PregoeiroExtraido[] = [];
  const equipeApoio: PregoeiroExtraido[] = [];
  const seenPregoeiro = new Set<string>();
  const seenEquipe = new Set<string>();

  const normalized = String(texto || '').replace(/\r/g, '\n');
  if (!normalized.trim()) return { pregoeiros, equipeApoio };

  const patternsPregoeiro: Array<{ regex: RegExp; cargo: string }> = [
    {
      regex: /(?:Pregoeiro(?:\(a\))?|Agente\s+de\s+Contrata[çc][ãa]o)\s*(?:Oficial|Respons[áa]vel|Designad[oa])?\s*[:\-–]\s*([A-ZÁÉÍÓÚÂÊÔÃÕÇ][A-Za-zÁÉÍÓÚÂÊÔÃÕÇáéíóúâêôãõç \t]{4,75})/gi,
      cargo: 'Pregoeiro / Agente de Contratação',
    },
    {
      regex: /([A-ZÁÉÍÓÚÂÊÔÃÕÇ][A-ZÁÉÍÓÚÂÊÔÃÕÇ \t]{6,70})\s*[\n\r]+\s*(?:Pregoeiro(?:\(a\))?|Agente\s+de\s+Contrata[çc][ãa]o)/g,
      cargo: 'Pregoeiro / Agente de Contratação',
    },
    {
      regex: /Presidente\s+da\s+Comiss[ãa]o(?:\s+de\s+Contrata[çc][ãa]o|\s+de\s+Licita[çc][ãa]o)?\s*[:\-–]\s*([A-ZÁÉÍÓÚÂÊÔÃÕÇ][A-Za-zÁÉÍÓÚÂÊÔÃÕÇáéíóúâêôãõç \t]{4,75})/gi,
      cargo: 'Presidente da Comissão de Contratação',
    },
  ];

  for (const { regex, cargo } of patternsPregoeiro) {
    let m: RegExpExecArray | null;
    while ((m = regex.exec(normalized)) !== null) {
      const candidate = cleanPersonName(m[1] || '');
      if (!isPlausiblePersonName(candidate)) continue;
      const key = normText(candidate).toUpperCase();
      if (seenPregoeiro.has(key)) continue;
      seenPregoeiro.add(key);
      pregoeiros.push({ nome: candidate, cargo, origem });
      if (pregoeiros.length >= 4) break;
    }
  }

  const equipeRegex = /(?:Equipe\s+de\s+Apoio|Membros?\s+da\s+Comiss[ãa]o)\s*[:\-–]\s*([^\n]{6,220})/gi;
  let em: RegExpExecArray | null;
  while ((em = equipeRegex.exec(normalized)) !== null) {
    const chunk = String(em[1] || '');
    const parts = chunk.split(/[,;]|\s+e\s+/i);
    for (const part of parts) {
      const candidate = cleanPersonName(part);
      if (!isPlausiblePersonName(candidate)) continue;
      const key = normText(candidate).toUpperCase();
      if (seenPregoeiro.has(key) || seenEquipe.has(key)) continue;
      seenEquipe.add(key);
      equipeApoio.push({ nome: candidate, cargo: 'Equipe de Apoio / Comissão', origem });
      if (equipeApoio.length >= 6) break;
    }
  }

  return { pregoeiros, equipeApoio };
}

export function extrairParticipantesDeTextoPdf(texto: string): ParticipanteEdital[] {
  const out: ParticipanteEdital[] = [];
  const seen = new Set<string>();
  const matches = String(texto || '').matchAll(
    /(\d{2}\.\d{3}\.\d{3}\/\d{4}-\d{2})\s*[-–:|]?\s*([A-Z0-9ÁÉÍÓÚÂÊÔÃÕÇ][^\r\n\d]{4,90})/gi
  );
  for (const m of matches) {
    const cnpj = onlyDigits(m[1]);
    if (cnpj.length !== 14 || seen.has(cnpj)) continue;
    const razao = String(m[2] || '').replace(/\s+/g, ' ').trim();
    if (!razao || razao.length < 4) continue;
    seen.add(cnpj);
    out.push({
      cnpj,
      razaoSocial: razao.slice(0, 100),
      papel: 'PARTICIPANTE_ATA',
      origem: 'ATA_PDF',
    });
    if (out.length >= 30) break;
  }
  return out;
}

// Cache leve em memoria para municipios e consultas TCE-CE (15 min)
const tceCeCache = new Map<string, { expiresAt: number; data: any }>();

function getCached<T>(key: string): T | null {
  const hit = tceCeCache.get(key);
  if (!hit || hit.expiresAt < Date.now()) {
    if (hit) tceCeCache.delete(key);
    return null;
  }
  return hit.data as T;
}

function setCached(key: string, data: any, ttlMs = 15 * 60 * 1000): void {
  tceCeCache.set(key, { expiresAt: Date.now() + ttlMs, data });
}

function formatYmdCompact(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}${m}${day}`;
}

function formatYmdIso(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

function mapTipoMembroTceCe(codigo: string | number | null | undefined): string {
  const c = String(codigo ?? '').trim();
  if (c === '1') return 'Presidente da Comissão / Agente de Contratação';
  if (c === '2') return 'Pregoeiro / Membro Titular';
  if (c === '3') return 'Secretário(a) da Comissão';
  if (c === '4') return 'Membro de Comissão / Equipe de Contratação';
  return 'Responsável pela Contratação (TCE-CE)';
}

export async function consultarTceCe(params: {
  municipio?: string;
  numeroEdital?: string;
  dataAbertura?: string;
}): Promise<{
  pregoeiros: PregoeiroExtraido[];
  equipeApoio: PregoeiroExtraido[];
  participantes: ParticipanteEdital[];
  consultado: boolean;
}> {
  const municipioRaw = normText(params.municipio || '').toUpperCase();
  if (!municipioRaw) {
    return { pregoeiros: [], equipeApoio: [], participantes: [], consultado: false };
  }

  const base = 'https://api-dados-abertos.tce.ce.gov.br/sim';
  const cacheKeyMun = `tcece:mun:${municipioRaw}`;
  let codigoMunicipio = getCached<string>(cacheKeyMun);

  if (!codigoMunicipio) {
    try {
      const munResp = await axios.get(`${base}/municipios`, {
        params: { nome_municipio: municipioRaw },
        timeout: 4500,
      });
      const els = Array.isArray(munResp.data?.elements) ? munResp.data.elements : [];
      const exact =
        els.find((e: any) => normText(e?.nome_municipio || '').toUpperCase() === municipioRaw) ||
        els[0];
      if (exact?.codigo_municipio) {
        codigoMunicipio = String(exact.codigo_municipio).trim();
        setCached(cacheKeyMun, codigoMunicipio, 24 * 60 * 60 * 1000);
      }
    } catch {
      return { pregoeiros: [], equipeApoio: [], participantes: [], consultado: false };
    }
  }

  if (!codigoMunicipio) {
    return { pregoeiros: [], equipeApoio: [], participantes: [], consultado: false };
  }

  const refDate = params.dataAbertura && !Number.isNaN(new Date(params.dataAbertura).getTime())
    ? new Date(params.dataAbertura)
    : new Date();
  const anoRef = refDate.getFullYear();
  const inicioCompact = `${anoRef}0101`;
  const fimCompact = `${anoRef}1231`;
  const inicioIso = `${anoRef}-01-01`;
  const fimIso = `${anoRef}-12-31`;

  const cacheKeyData = `tcece:data:${codigoMunicipio}:${anoRef}`;
  let cachedPayload = getCached<{ respEls: any[]; licEls: any[] }>(cacheKeyData);

  if (!cachedPayload) {
    const [respRes, licRes] = await Promise.allSettled([
      axios.get(`${base}/identificacao_responsaveis_contratacao`, {
        params: {
          codigo_municipio: codigoMunicipio,
          data_inicio: inicioCompact,
          data_fim: fimCompact,
          $count: 200,
        },
        timeout: 5500,
      }),
      axios.get(`${base}/licitantes_fornecedores_bens_servicos`, {
        params: {
          codigo_municipio: codigoMunicipio,
          data_inicio: inicioIso,
          data_fim: fimIso,
          $count: 250,
        },
        timeout: 5500,
      }),
    ]);

    const respEls =
      respRes.status === 'fulfilled' && Array.isArray(respRes.value.data?.elements)
        ? respRes.value.data.elements
        : [];
    const licEls =
      licRes.status === 'fulfilled' && Array.isArray(licRes.value.data?.elements)
        ? licRes.value.data.elements
        : [];

    // Fallback para ano anterior se ano atual ainda nao tiver registros publicados
    let finalResp = respEls;
    let finalLic = licEls;
    if (finalResp.length === 0 && anoRef >= 2025) {
      const prevYear = anoRef - 1;
      try {
        const prevR = await axios.get(`${base}/identificacao_responsaveis_contratacao`, {
          params: {
            codigo_municipio: codigoMunicipio,
            data_inicio: `${prevYear}0101`,
            data_fim: `${prevYear}1231`,
            $count: 200,
          },
          timeout: 4500,
        });
        if (Array.isArray(prevR.data?.elements)) finalResp = prevR.data.elements;
      } catch {
        // silencioso
      }
    }

    cachedPayload = { respEls: finalResp, licEls: finalLic };
    setCached(cacheKeyData, cachedPayload);
  }

  const pregoeiros: PregoeiroExtraido[] = [];
  const equipeApoio: PregoeiroExtraido[] = [];
  const seenNomes = new Set<string>();

  const ativos = cachedPayload.respEls.filter((r: any) => !r?.data_saida_membro);
  const baseResp = ativos.length > 0 ? ativos : cachedPayload.respEls;

  for (const r of baseResp) {
    const nome = String(r?.nome_membro || '').replace(/\s+/g, ' ').trim();
    if (!nome || nome.length < 4) continue;
    const key = normText(nome).toUpperCase();
    if (seenNomes.has(key)) continue;
    seenNomes.add(key);

    const cargo = mapTipoMembroTceCe(r?.tipo_membro);
    const comissao = r?.numero_comissao_licitacao ? `Comissão ${r.numero_comissao_licitacao}` : undefined;
    const item: PregoeiroExtraido = {
      nome,
      cargo,
      origem: 'TCE_ESTADUAL',
      detalhe: comissao ? `TCE-CE · ${comissao}` : 'TCE-CE (SIM)',
    };

    if (String(r?.tipo_membro || '') === '1' || String(r?.tipo_membro || '') === '2') {
      pregoeiros.push(item);
    } else {
      equipeApoio.push(item);
    }
  }

  // Participantes: prioriza os do mesmo numero de licitacao, senao os mais recentes do municipio
  const alvoNum = normLicNum(params.numeroEdital || '');
  const licitantesMatched = alvoNum
    ? cachedPayload.licEls.filter((l: any) => {
        const nl = normLicNum(l?.numero_licitacao || '');
        return nl && (nl === alvoNum || nl.includes(alvoNum) || alvoNum.includes(nl));
      })
    : [];

  const fonteLic = licitantesMatched.length > 0 ? licitantesMatched : cachedPayload.licEls;
  const participantes: ParticipanteEdital[] = [];
  const seenCnpj = new Set<string>();

  for (const l of fonteLic) {
    const doc = onlyDigits(l?.numero_documento_negociante || '');
    const nome = String(l?.nome_negociante || '').replace(/\s+/g, ' ').trim();
    if (!nome || (doc && seenCnpj.has(doc))) continue;
    if (doc) seenCnpj.add(doc);
    participantes.push({
      cnpj: doc.length === 14 ? doc : null,
      razaoSocial: nome,
      municipio: l?.nome_municipio_negociante ? String(l.nome_municipio_negociante).trim() : null,
      uf: l?.codigo_uf ? String(l.codigo_uf).trim().toUpperCase() : null,
      papel: 'PARTICIPANTE_TCE',
      origem: licitantesMatched.length > 0 ? 'TCE-CE (Edital)' : 'TCE-CE (Município)',
    });
    if (participantes.length >= 25) break;
  }

  return {
    pregoeiros: pregoeiros.slice(0, 6),
    equipeApoio: equipeApoio.slice(0, 10),
    participantes,
    consultado: true,
  };
}

export function getTceCoverageInfo(ufRaw?: string): TceCoverageInfo {
  const uf = String(ufRaw || '').trim().toUpperCase().slice(0, 2);
  const info = TCE_PORTAIS_UF[uf];
  if (!info) {
    return {
      uf: uf || 'BR',
      orgaoTce: 'Tribunal de Contas Estadual',
      possuiApiAberta: false,
      portalUrl: 'https://www.gov.br/pncp/pt-br',
      observacao: 'Consulta realizada na base nacional do PNCP e documentos oficiais do edital.',
    };
  }
  return {
    uf,
    orgaoTce: info.nome,
    possuiApiAberta: Boolean(info.apiAberta),
    portalUrl: info.url,
    observacao: info.apiAberta
      ? `Integração ativa com dados abertos do ${info.nome} combinada com documentos oficiais do PNCP.`
      : `Leitura nacional via PNCP e PDFs oficiais do edital. Consulta complementar disponível no portal do ${info.nome}.`,
  };
}

async function consultarCamadaNacionalPncp(numeroControlePNCP?: string): Promise<{
  pregoeiros: PregoeiroExtraido[];
  equipeApoio: PregoeiroExtraido[];
  participantes: ParticipanteEdital[];
  usouPncp: boolean;
}> {
  const m = String(numeroControlePNCP || '').trim().match(/^(\d{14})-\d+-(\d+)\/(\d{4})$/);
  if (!m) {
    return { pregoeiros: [], equipeApoio: [], participantes: [], usouPncp: false };
  }

  const [, cnpjOrgao, seqRaw, ano] = m;
  const seq = Number(seqRaw);
  const base = `https://pncp.gov.br/api/pncp/v1/orgaos/${cnpjOrgao}/compras/${ano}/${seq}`;
  const headers = { Accept: 'application/json', 'User-Agent': 'Expertise-Licitatoria/2.0' };

  const [arquivosResp, itensResp] = await Promise.all([
    fetch(`${base}/arquivos`, { headers, signal: AbortSignal.timeout(4500) })
      .then((r) => (r.ok ? r.json() : []))
      .catch(() => []),
    fetch(`${base}/itens?pagina=1&tamanhoPagina=12`, { headers, signal: AbortSignal.timeout(4500) })
      .then((r) => (r.ok ? r.json() : []))
      .catch(() => []),
  ]);

  const arquivos = Array.isArray(arquivosResp)
    ? arquivosResp
    : Array.isArray((arquivosResp as any)?.data)
      ? (arquivosResp as any).data
      : [];
  const itens = Array.isArray(itensResp)
    ? itensResp
    : Array.isArray((itensResp as any)?.data)
      ? (itensResp as any).data
      : [];

  const pregoeiros: PregoeiroExtraido[] = [];
  const equipeApoio: PregoeiroExtraido[] = [];
  const participantes: ParticipanteEdital[] = [];
  const seenPart = new Set<string>();

  // Resultados homologados de ate 10 itens
  const resultados = await Promise.all(
    itens.slice(0, 10).map(async (it: any) => {
      if (!it?.numeroItem) return [];
      try {
        const r = await fetch(`${base}/itens/${it.numeroItem}/resultados`, {
          headers,
          signal: AbortSignal.timeout(3000),
        });
        if (!r.ok) return [];
        const d = await r.json();
        return Array.isArray(d) ? d : [];
      } catch {
        return [];
      }
    })
  );

  for (const lista of resultados) {
    for (const r of lista) {
      const doc = onlyDigits(r?.niFornecedor || '');
      const nome = String(r?.nomeRazaoSocialFornecedor || '').trim();
      if (doc.length !== 14 || !nome || seenPart.has(doc)) continue;
      seenPart.add(doc);
      participantes.push({
        cnpj: doc,
        razaoSocial: nome,
        papel: 'VENCEDOR',
        origem: 'PNCP (Resultado Oficial)',
      });
    }
  }

  // Prioriza 1 Ata/Homologacao + 1 Edital
  const ataDoc = arquivos.find((a: any) => /ata|homolog|julgamento|resultado/i.test(String(a?.titulo || a?.tipoDocumentoNome || '')));
  const editalDoc = arquivos.find((a: any) => /edital|aviso/i.test(String(a?.titulo || a?.tipoDocumentoNome || '')));
  const pdfTargets: Array<{ doc: any; origem: 'ATA_PDF' | 'EDITAL_PDF' }> = [];
  if (ataDoc) pdfTargets.push({ doc: ataDoc, origem: 'ATA_PDF' });
  if (editalDoc && editalDoc !== ataDoc) pdfTargets.push({ doc: editalDoc, origem: 'EDITAL_PDF' });

  await Promise.allSettled(
    pdfTargets.map(async ({ doc, origem }) => {
      const urlDoc = String(doc?.url || doc?.uri || '').trim();
      if (!urlDoc) return;
      const rPdf = await fetch(urlDoc, { signal: AbortSignal.timeout(5000) });
      const ctype = String(rPdf.headers.get('content-type') || '');
      if (!rPdf.ok || (!ctype.includes('pdf') && !urlDoc.toLowerCase().endsWith('.pdf'))) return;
      const buf = Buffer.from(await rPdf.arrayBuffer());
      const parsed = await pdfParse(buf);
      const text = String(parsed?.text || '');
      const ext = extrairPregoeiroDeTextoPdf(text, origem);
      pregoeiros.push(...ext.pregoeiros);
      equipeApoio.push(...ext.equipeApoio);
      if (origem === 'ATA_PDF') {
        for (const p of extrairParticipantesDeTextoPdf(text)) {
          if (p.cnpj && !seenPart.has(p.cnpj)) {
            seenPart.add(p.cnpj);
            participantes.push(p);
          }
        }
      }
    })
  );

  return {
    pregoeiros,
    equipeApoio,
    participantes,
    usouPncp: arquivos.length > 0 || itens.length > 0,
  };
}

export async function obterInteligenciaEdital(
  params: EditalIntelligenceParams
): Promise<EditalIntelligenceResult> {
  const uf = String(params.uf || '').trim().toUpperCase().slice(0, 2);
  const tce = getTceCoverageInfo(uf);

  const [nacional, tceCe] = await Promise.all([
    consultarCamadaNacionalPncp(params.numeroControlePNCP),
    uf === 'CE'
      ? consultarTceCe({
          municipio: params.municipio,
          numeroEdital: params.numeroEdital,
          dataAbertura: params.dataAbertura,
        })
      : Promise.resolve({ pregoeiros: [], equipeApoio: [], participantes: [], consultado: false }),
  ]);

  const seenPreg = new Set<string>();
  const pregoeiros: PregoeiroExtraido[] = [];
  for (const p of [...nacional.pregoeiros, ...tceCe.pregoeiros]) {
    const k = normText(p.nome).toUpperCase();
    if (!seenPreg.has(k)) {
      seenPreg.add(k);
      pregoeiros.push(p);
    }
  }

  const seenEq = new Set<string>();
  const equipeApoio: PregoeiroExtraido[] = [];
  for (const e of [...nacional.equipeApoio, ...tceCe.equipeApoio]) {
    const k = normText(e.nome).toUpperCase();
    if (!seenPreg.has(k) && !seenEq.has(k)) {
      seenEq.add(k);
      equipeApoio.push(e);
    }
  }

  const seenPart = new Set<string>();
  const participantes: ParticipanteEdital[] = [];
  for (const part of [...nacional.participantes, ...tceCe.participantes]) {
    const k = part.cnpj || normText(part.razaoSocial).toUpperCase();
    if (!seenPart.has(k)) {
      seenPart.add(k);
      participantes.push(part);
    }
  }

  const fontesConsultadas: string[] = [];
  if (nacional.usouPncp) fontesConsultadas.push('PNCP (Documentos e Resultados Oficiais)');
  if (tceCe.consultado) fontesConsultadas.push('TCE-CE (SIM Dados Abertos)');

  const resumoTransparente =
    pregoeiros.length === 0 && participantes.length === 0
      ? 'Nenhum pregoeiro ou participante foi publicado nos documentos digitais consultados até o momento.'
      : `Identificados ${pregoeiros.length} responsável(is) pela condução e ${participantes.length} participante(s)/fornecedor(es) em fontes oficiais.`;

  return {
    pregoeiros,
    equipeApoio,
    participantes: participantes.slice(0, 30),
    fontesConsultadas,
    tce,
    resumoTransparente,
  };
}
