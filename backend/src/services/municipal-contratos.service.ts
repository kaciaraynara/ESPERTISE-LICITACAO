import axios from 'axios';

export interface ContratoMunicipalItem {
  id: string;
  fonte: 'PORTAL_MUNICIPAL';
  numeroContrato: string;
  modalidade: string;
  ehAditivo: boolean;
  cnpj: string;
  razaoSocial: string;
  orgao: string;
  objeto: string;
  dataAssinatura: string | null;
  valor: number;
  urlOrigem: string;
  municipio: string;
  uf: string;
}

const municipalCache = new Map<string, { exp: number; items: ContratoMunicipalItem[] }>();
const CACHE_TTL_MS = 5 * 60 * 1000;

function stripTags(html: string): string {
  return String(html || '')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;/gi, "'")
    .replace(/\s+/g, ' ')
    .trim();
}

function parseBrDateIso(raw?: string | null): string | null {
  const m = String(raw || '').match(/(\d{2})\/(\d{2})\/(\d{4})/);
  if (!m) return null;
  return `${m[3]}-${m[2]}-${m[1]}`;
}

function parseBrMoney(raw?: string | null): number {
  const cleaned = String(raw || '')
    .replace(/[^0-9,.-]/g, '')
    .replace(/\./g, '')
    .replace(',', '.');
  const num = Number(cleaned);
  return Number.isFinite(num) ? num : 0;
}

function isWithinLast12Months(isoDate: string | null): boolean {
  if (!isoDate) return false;
  const dt = new Date(`${isoDate}T12:00:00Z`);
  if (Number.isNaN(dt.getTime())) return false;
  const now = new Date();
  const oneYearAgo = new Date(now);
  oneYearAgo.setFullYear(now.getFullYear() - 1);
  oneYearAgo.setHours(0, 0, 0, 0);
  return dt >= oneYearAgo && dt <= new Date(now.getTime() + 86400000);
}

function parseContratosSantaQuiteriaHtml(html: string): ContratoMunicipalItem[] {
  const rows: ContratoMunicipalItem[] = [];
  const seenKeys = new Set<string>();
  const trRegex = /<tr\b[^>]*>([\s\S]*?)<\/tr>/gi;
  let match: RegExpExecArray | null;

  while ((match = trRegex.exec(html)) !== null) {
    const tr = match[1];
    if (!tr.includes('contractID') || !tr.includes('contractorName')) continue;

    const hrefMatch = tr.match(/href=['"](contratos\.php\?id=\d+)['"]/i);
    const urlOrigem = hrefMatch
      ? `https://www.santaquiteria.ce.gov.br/${hrefMatch[1]}`
      : 'https://www.santaquiteria.ce.gov.br/contratos.php';

    const numMatch = tr.match(/itemprop=['"]contractID['"][^>]*>([\s\S]*?)<\/a>/i);
    const numeroContrato = stripTags(numMatch?.[1] || '') || 'S/N';

    const tdNumMatch = tr.match(/data-title=['"]N[uú]mero['"][^>]*>([\s\S]*?)<\/td>/i);
    const tdNumText = stripTags(tdNumMatch?.[1] || '');
    const ehAditivo = /aditivo|retifica[cç][aã]o/i.test(tdNumText);
    const modalidadeMatch = tdNumText.match(/(CONTRATO ORIGINAL|ADITIVO DE ACR[EÉ]SCIMO|ADITIVO DE REDU[CÇ][AÃ]O|TERMO DE RETIFICA[CÇ][AÃ]O)/i);
    const modalidade = modalidadeMatch ? modalidadeMatch[1].toUpperCase() : (ehAditivo ? 'ADITIVO' : 'CONTRATO ORIGINAL');

    const nomeMatch = tr.match(/itemprop=['"]contractorName['"][^>]*>([\s\S]*?)<\/strong>/i);
    const razaoSocial = stripTags(nomeMatch?.[1] || '');

    const cnpjCellMatch = tr.match(/data-title=['"]Credor['"][^>]*>([\s\S]*?)<\/td>/i);
    const cnpjDigitsMatch = String(cnpjCellMatch?.[1] || '').match(/(\d{2}\.\d{3}\.\d{3}\/\d{4}-\d{2})/);
    const cnpj = (cnpjDigitsMatch?.[1] || '').replace(/\D/g, '');
    if (cnpj.length !== 14) continue;

    const secMatch = tr.match(/itemprop=['"]managementUnitName['"][^>]*>([\s\S]*?)<\/strong>/i);
    const secretaria = stripTags(secMatch?.[1] || 'Prefeitura Municipal de Santa Quitéria');
    const orgao = secretaria.toLowerCase().includes('santa quit')
      ? `${secretaria} (CE)`
      : `${secretaria} - Pref. Santa Quitéria/CE`;

    const objMatch = tr.match(/class=['"]texto-limitado[^'"]*['"][^>]*>([\s\S]*?)<\/div>/i);
    const objeto = stripTags(objMatch?.[1] || 'Objeto publicado no Portal Municipal');

    const pubDateMatch = tr.match(/itemprop=['"]publicationDate['"][^>]*>([\s\S]*?)<\/strong>/i);
    const valDateMatch = tr.match(/itemprop=['"]validityDate['"][^>]*>([\s\S]*?)<\/strong>/i);
    const dataAssinatura = parseBrDateIso(pubDateMatch?.[1]) || parseBrDateIso(valDateMatch?.[1]);

    const valCellMatch = tr.match(/data-title=['"]Data e Valor['"][^>]*>([\s\S]*?)<\/td>/i);
    const moneyMatch = String(valCellMatch?.[1] || '').match(/R\$\s*([0-9.,]+)/i);
    const valor = parseBrMoney(moneyMatch?.[1] || '0');

    const ano = (dataAssinatura || '').slice(0, 4) || '0000';
    const dedupKey = `${cnpj}|${numeroContrato.toUpperCase()}|${ano}|${modalidade}`;
    if (seenKeys.has(dedupKey)) continue;
    seenKeys.add(dedupKey);

    rows.push({
      id: `sq:${numeroContrato}:${cnpj}:${ehAditivo ? 'aditivo' : 'orig'}`,
      fonte: 'PORTAL_MUNICIPAL',
      numeroContrato,
      modalidade,
      ehAditivo,
      cnpj,
      razaoSocial: razaoSocial || `Fornecedor CNPJ ${cnpj}`,
      orgao,
      objeto,
      dataAssinatura,
      valor,
      urlOrigem,
      municipio: 'Santa Quitéria',
      uf: 'CE',
    });
  }

  return rows;
}

export async function consultarContratosSantaQuiteria(
  cnpj?: string,
  opcoes?: { apenasUltimos12Meses?: boolean; apenasContratosOriginais?: boolean }
): Promise<ContratoMunicipalItem[]> {
  const cnpjLimpo = String(cnpj || '').replace(/\D/g, '');
  const cacheKey = cnpjLimpo.length === 14 ? `sq:cnpj:${cnpjLimpo}` : 'sq:recentes';
  const hit = municipalCache.get(cacheKey);
  let items: ContratoMunicipalItem[] = [];

  if (hit && hit.exp > Date.now()) {
    items = hit.items;
  } else {
    try {
      const cnpjFormatado =
        cnpjLimpo.length === 14
          ? cnpjLimpo.replace(/^(\d{2})(\d{3})(\d{3})(\d{4})(\d{2})$/, '$1.$2.$3/$4-$5')
          : '';
      const url = cnpjFormatado
        ? `https://www.santaquiteria.ce.gov.br/contratos.php?cnpj=${encodeURIComponent(cnpjFormatado)}`
        : 'https://www.santaquiteria.ce.gov.br/contratos.php';

      const { data: html } = await axios.get<string>(url, {
        timeout: 8000,
        responseType: 'text',
        headers: { 'User-Agent': 'EXPERTISE-SaaS/1.0' },
      });

      items = parseContratosSantaQuiteriaHtml(String(html || ''));
      if (cnpjLimpo.length === 14) {
        items = items.filter((it) => it.cnpj === cnpjLimpo);
      }
      municipalCache.set(cacheKey, { exp: Date.now() + CACHE_TTL_MS, items });
    } catch {
      return [];
    }
  }

  return items.filter((it) => {
    if (opcoes?.apenasContratosOriginais && it.ehAditivo) return false;
    if (opcoes?.apenasUltimos12Meses && !isWithinLast12Months(it.dataAssinatura)) return false;
    return true;
  });
}
