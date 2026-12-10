import axios from 'axios';
import { createHash } from 'crypto';
import { prisma } from '../database/prisma';
import { parsePncpControlNumber, buscarItensPNCP } from './pncp.service';
import { buscarLicitacaoPorIdOuControle } from './licitacoes.service';

export interface ArquivoOficialPncp {
  titulo: string;
  tipoDocumento: string;
  urlDownloadOficial: string;
  urlDownloadInterno: string;
  sequencial: number;
  tamanhoBytes?: number;
}

export interface ResultadoExtracaoEdital {
  text: string;
  sourceMode: 'PDF_ANEXO_REAL' | 'PDF_ESCANEADO_SEM_TEXTO' | 'APENAS_METADADOS_PNCP';
  arquivosOficiais: ArquivoOficialPncp[];
  chunks: string[];
}

export interface BufferArquivoOficialResultado {
  buffer: Buffer;
  fileName: string;
  mimeType: string;
  tamanhoBytes: number;
}

/**
 * Salva chunks de texto na tabela DocumentChunk vinculados ao edital.
 */
async function saveDocumentChunks(
  sourceId: string,
  tenantId: string | null | undefined,
  text: string,
  metadata: Record<string, any>,
): Promise<void> {
  const chunkSize = 1800;
  const chunkOverlap = 200;
  const chunks: string[] = [];
  for (let i = 0; i < text.length; i += (chunkSize - chunkOverlap)) {
    const part = text.slice(i, i + chunkSize).trim();
    if (part) chunks.push(part);
  }
  if (chunks.length === 0 && text.trim()) {
    chunks.push(text.trim());
  }

  try {
    await prisma.documentChunk.deleteMany({
      where: {
        sourceType: 'procurement_notice',
        sourceId,
      },
    });

    const rows = chunks.map((chunk, index) => {
      const matchPage = chunk.match(/\[Página\s+(\d+)\s+de\s+([^\]]+)\]/i);
      const chunkMeta = {
        ...metadata,
        pageNumber: matchPage ? matchPage[1] : metadata.pageNumber || null,
        fileName: matchPage ? matchPage[2].trim() : metadata.fileName || null,
      };
      return {
        tenantId: tenantId ?? null,
        sourceType: 'procurement_notice',
        sourceId,
        chunkIndex: index,
        contentHash: createHash('sha256').update(chunk).digest('hex'),
        content: chunk,
        tokenCount: Math.ceil(chunk.length / 4),
        metadata: chunkMeta,
      };
    });

    for (let offset = 0; offset < rows.length; offset += 100) {
      await prisma.documentChunk.createMany({
        data: rows.slice(offset, offset + 100),
        skipDuplicates: true,
      });
    }
  } catch (err: any) {
    console.warn('[PNCP Parser] Falha ao salvar chunks na tabela DocumentChunk:', err.message);
  }
}

/**
 * Monta o texto de escopo real estrito para editais sem PDF ou sem texto extraível no PNCP.
 * Proíbe o sistema de presumir ou inventar cláusulas, fixando a auditoria jurídica no registro oficial.
 */
export function buildFallbackNoticeScope(notice: any, rawItens: any[] = []): string {
  const raw = (notice?.rawPayload || {}) as any;
  const objeto = notice?.object || raw?.objetoCompra || raw?.objeto || 'Objeto não especificado no registro do PNCP.';
  const informacaoComplementar =
    raw?.informacaoComplementar ||
    notice?.metadata?.informacaoComplementar ||
    'Nenhuma informação complementar adicional registrada pelo órgão no PNCP.';
  const amparoLegal =
    notice?.amparoLegal ||
    raw?.amparoLegal?.nome ||
    raw?.amparoLegal ||
    'Lei Federal nº 14.133/2021';
  const modoDisputa =
    notice?.modoDisputa ||
    raw?.modoDisputaNome ||
    raw?.modoDisputa ||
    'Conforme edital oficial';
  const criterioJulgamento =
    notice?.judgmentCriterion ||
    raw?.criterioJulgamentoNome ||
    raw?.criterioJulgamento ||
    'Menor Preço / Maior Desconto';

  const itensList =
    Array.isArray(rawItens) && rawItens.length > 0
      ? rawItens
      : Array.isArray(notice?.items) && notice.items.length > 0
        ? notice.items
        : Array.isArray(raw?.itens) && raw.itens.length > 0
          ? raw.itens
          : [];

  const itensFormatados =
    itensList.length > 0
      ? itensList
        .map((it: any, idx: number) => {
          const num = it.itemNumber ?? it.numeroItem ?? idx + 1;
          const desc = it.description ?? it.descricao ?? 'Item da contratação';
          const qtd = Number(it.quantity ?? it.quantidade ?? 1);
          const un = it.unit ?? it.unidadeMedida ?? 'UN';
          const vUnit = Number(it.estimatedUnitValue ?? it.valorUnitarioEstimado) || null;
          const vTot =
            Number(it.estimatedTotalValue ?? it.valorTotal) ||
            (vUnit ? vUnit * qtd : null);
          const vTotStr = vTot != null && vTot > 0 ? ` | Valor Estimado: R$ ${vTot.toFixed(2)}` : '';
          return `• Item ${num}: ${desc} (Qtd: ${qtd} ${un}${vTotStr})`;
        })
        .join('\n')
      : '• Nenhum item individual cadastrado no registro do certame.';

  return [
    '================================================================================',
    'AVISO DE ESCOPO REAL — TEXTO INTEGRAL DO EDITAL NÃO DISPONIBILIZADO EM PDF NO PNCP',
    '================================================================================',
    'O órgão licitante não disponibilizou o arquivo do Edital em PDF com texto pesquisável na API do PNCP (ou o anexo cadastrado é imagem/arquivo comprimido).',
    'A análise jurídica, fundamentação e auditoria devem limitar-se ESTRITAMENTE aos dados oficiais registrados no PNCP abaixo.',
    'É EXPRESSAMENTE PROIBIDO inventar, presumir ou supor cláusulas, penalidades, exigências habilitatórias ou regras que não constem deste registro oficial.',
    '',
    `• Objeto Oficial: ${objeto}`,
    `• Informação Complementar: ${informacaoComplementar}`,
    `• Amparo Legal: ${amparoLegal}`,
    `• Modo de Disputa: ${modoDisputa}`,
    `• Critério de Julgamento: ${criterioJulgamento}`,
    '',
    '• Itens Registrados no PNCP:',
    itensFormatados,
  ].join('\n');
}

/**
 * Lê buffer PDF e extrai texto página por página preservando a identificação exata da página.
 */
async function parsePdfBufferComPaginas(buf: Buffer, fileName: string): Promise<{ text: string; numPages: number; isScanned: boolean }> {
  try {
    let pdfParseModule: any = require('pdf-parse');
    const pdfFn = typeof pdfParseModule === 'function' ? pdfParseModule : pdfParseModule?.default || pdfParseModule;

    // Configura renderizador de página para preservar [Página X de NOME_DO_ARQUIVO]
    const pagerender = (pageData: any) => {
      const renderOptions = {
        normalizeWhitespace: false,
        disableCombineTextItems: false,
      };

      return pageData.getTextContent(renderOptions).then((textContent: any) => {
        let lastY: any;
        let pageText = '';
        for (const item of textContent.items) {
          if (lastY === item.transform[5] || !lastY) {
            pageText += item.str;
          } else {
            pageText += '\n' + item.str;
          }
          lastY = item.transform[5];
        }

        const pageNum = pageData.pageIndex !== undefined ? pageData.pageIndex + 1 : (pageData.pageNumber || 1);
        return `\n\n[Página ${pageNum} de ${fileName}]\n` + pageText.trim();
      });
    };

    const pdfData = await pdfFn(buf, { pagerender });
    const fullText = String(pdfData?.text || '').trim();
    const numPages = Number(pdfData?.numpages || 1);
    const pageBlocks = fullText.split(/\[Página \d+ de [^\]]+\]/g).slice(1);
    const emptyPages = pageBlocks.filter((p) => p.trim().length < 60).length;
    const cleanLen = fullText.replace(/\[Página \d+ de [^\]]+\]/g, '').trim().length;
    const isScanned = numPages > 0 && (cleanLen < 150 || (pageBlocks.length > 0 && emptyPages / pageBlocks.length >= 0.4));

    return {
      text: fullText,
      numPages,
      isScanned,
    };
  } catch (err: any) {
    console.warn(`[PNCP Parser] Falha ao extrair texto com pdf-parse de ${fileName}:`, err.message);
    return { text: '', numPages: 0, isScanned: false };
  }
}

/**
 * Converte PDF escaneado (imagens) em texto legível utilizando leitura visual de IA (Gemini multimodal).
 */
async function parseVisualPdfEscaneadoComIa(buf: Buffer, fileName: string): Promise<string> {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    console.warn(`[PNCP Parser] GEMINI_API_KEY ausente no servidor. Leitura visual de documento digitalizado (${fileName}) indisponível.`);
    return '';
  }

  try {
    const { GoogleGenerativeAI } = require('@google/generative-ai');
    const genAI = new GoogleGenerativeAI(apiKey);
    const modelosOcr = ['gemini-3.6-flash', 'gemini-3.5-flash', 'gemini-3.5-flash-lite', 'gemini-3.1-flash-lite', 'gemini-3.8-flash'];

    // Envia o PDF como inlineData
    // Limita tamanho para no máximo 15MB de buffer para segurança
    if (buf.length > 15 * 1024 * 1024) {
      console.warn(`[PNCP Parser] PDF digitalizado ${fileName} é maior que 15MB, leitura visual limitada.`);
      return '';
    }

    const base64Data = buf.toString('base64');
    const prompt = `Você é um analista jurídico especialista em licitações públicas brasileiras (Lei 14.133/2021).
Leia todas as páginas deste documento PDF digitalizado (${fileName}) e produza um levantamento técnico completo e organizado de seu conteúdo, página por página.
Para cada página, inicie exatamente com:
[Página X de ${fileName}]
E liste em tópicos objetivos e detalhados TODOS os dados encontrados naquela página (sem omitir nenhum número, data, item, percentual, prazo ou regra):
- Número do processo/edital, órgão, datas de publicação, sessão e impugnação;
- Objeto, lote, quantitativos, especificações técnicas e valores;
- Regras de participação (consórcios, cooperativas, ME/EPP, empresas estrangeiras);
- Garantias (garantia de proposta, garantia contratual, percentuais e prazos);
- Prova de Conceito (POC), amostra, catálogo ou vistoria (se presencial/remota, prazos, itens eliminatórios);
- Critérios de aceitabilidade, inexequibilidade, envio de planilhas/notas fiscais e prazos em horas/dias;
- Documentos de habilitação (jurídica, fiscal, trabalhista, econômico-financeira, técnica, atestados, índices, conselhos);
- Prazos de entrega/implantação, vigência, pagamento, reajuste, IMR e penalidades/multas;
- Eventuais contradições, omissões ou cláusulas restritivas identificadas na página, citando o número do item/cláusula.
Se uma página estiver ilegível, escreva "[Página X de ${fileName} - Trecho ilegível no original]".`;

    for (const modelName of modelosOcr) {
      try {
        const model = genAI.getGenerativeModel({ model: modelName });
        const response = await model.generateContent([
          {
            inlineData: {
              data: base64Data,
              mimeType: 'application/pdf',
            },
          },
          prompt,
        ]);

        const visualText = String(response?.response?.text?.() || '').trim();
        if (visualText.length >= 100) {
          return visualText;
        }
      } catch (modelErr: any) {
        const msg = String(modelErr?.message || '');
        if (/401|403|API_KEY_INVALID|invalid api key|permission denied/i.test(msg)) {
          console.error(`[PNCP Parser] Erro de autenticação na GEMINI_API_KEY ao processar ${fileName}:`, msg);
        } else {
          console.warn(`[PNCP Parser] Leitura visual modelo ${modelName} falhou em ${fileName}:`, msg);
        }
      }
    }
    return '';
  } catch (aiErr: any) {
    console.warn(`[PNCP Parser] Falha na leitura visual IA de ${fileName}:`, aiErr.message);
    return '';
  }
}

/**
 * Extrai conteúdo de buffers com suporte a PDF, DOCX, XLSX e descompactação recursiva de ZIP.
 */
async function extrairBufferRecursivo(
  buf: Buffer,
  nome: string,
  depth = 0,
  skipVisualOcr = false,
): Promise<string> {
  if (depth > 2) return '';
  const lower = nome.toLowerCase();

  // 1. PDF
  const isPdf = buf.slice(0, 4).toString() === '%PDF' || lower.endsWith('.pdf');
  if (isPdf) {
    const parsedPdf = await parsePdfBufferComPaginas(buf, nome);
    const cleanUsefulText = (t: string) =>
      t.replace(/\[P[áa]gina\s+\d+\s+de\s+[^\]]+\]/gi, '').replace(/\s+/g, ' ').trim();

    const usefulLen = cleanUsefulText(parsedPdf.text).length;
    if (usefulLen >= 150 && !parsedPdf.isScanned) {
      return parsedPdf.text;
    }

    // Se for digitalizado ou tiver menos de 150 chars uteis (sem contar marcadores), aciona leitura visual
    if (!skipVisualOcr && (parsedPdf.isScanned || (usefulLen < 150 && parsedPdf.numPages > 0))) {
      console.log(`[PNCP Parser] PDF digitalizado detectado em ${nome} (${parsedPdf.numPages} páginas, ${usefulLen} chars úteis). Acionando leitura visual...`);
      const textoVisual = await parseVisualPdfEscaneadoComIa(buf, nome);
      if (textoVisual && cleanUsefulText(textoVisual).length >= 150) {
        return textoVisual;
      }
    }

    // Nunca retornar apenas marcadores [Pagina X de Y] vazios como texto valido
    if (usefulLen >= 120) {
      return parsedPdf.text;
    }
    return '';
  }

  // 2. ZIP ou DOCX
  const isZipLike = buf.slice(0, 2).toString() === 'PK' || lower.endsWith('.docx') || lower.endsWith('.zip');
  if (isZipLike) {
    try {
      const PizZip = require('pizzip');
      const zip = new PizZip(buf);

      // Se for DOCX
      if (zip.files['word/document.xml']) {
        const xml = zip.files['word/document.xml'].asText();
        const docxText = xml
          .replace(/<w:p[^>]*>/g, '\n')
          .replace(/<[^>]+>/g, ' ')
          .replace(/\s+/g, ' ')
          .trim();
        return `\n[Documento Word: ${nome}]\n${docxText}`;
      }

      // Se for arquivo ZIP com vários documentos internos (limites rígidos anti-ZIP Bomb / OOM)
      const MAX_ZIP_ENTRIES = 50;
      const MAX_ENTRY_BYTES = 20 * 1024 * 1024;
      const MAX_TOTAL_BYTES = 50 * 1024 * 1024;
      let totalDescomprimido = 0;
      let processados = 0;

      const parts: string[] = [];
      const entries = Object.keys(zip.files).sort();

      for (const entryName of entries) {
        if (processados >= MAX_ZIP_ENTRIES || totalDescomprimido >= MAX_TOTAL_BYTES) break;
        const entry = zip.files[entryName];
        if (entry.dir) continue;

        const entryLower = entryName.toLowerCase();
        if (/\.(pdf|docx|txt|csv|xlsx)$/i.test(entryLower)) {
          processados += 1;
          const innerBuf = entry.asNodeBuffer();
          if (innerBuf.length > MAX_ENTRY_BYTES) continue;
          totalDescomprimido += innerBuf.length;
          if (totalDescomprimido > MAX_TOTAL_BYTES) break;
          const innerTxt = await extrairBufferRecursivo(innerBuf, entryName, depth + 1);
          if (innerTxt && innerTxt.length >= 30) {
            parts.push(`=== ARQUIVO INTERNO DO PACOTE: ${entryName} ===\n${innerTxt}`);
          }
        }
      }

      if (parts.length > 0) {
        return parts.join('\n\n');
      }
    } catch (zipErr: any) {
      console.warn(`[PNCP Parser] Falha ao descompactar pacote ${nome}:`, zipErr.message);
    }
  }

  // 3. Texto simples ou CSV
  if (lower.endsWith('.txt') || lower.endsWith('.csv')) {
    try {
      return `\n[Arquivo: ${nome}]\n` + buf.toString('utf-8');
    } catch {
      return '';
    }
  }

  return '';
}

/**
 * Extrai { cnpj, ano, sequencial } dos identificadores do edital
 */
function extrairParametrosPncp(notice: any, cleanId: string): { cnpj: string; ano: string; sequencial: string } | null {
  const rawExternalId = notice?.externalId || (notice?.rawPayload as any)?.numeroControlePNCP || cleanId;
  const parsed =
    parsePncpControlNumber(notice?.externalId) ||
    parsePncpControlNumber(rawExternalId) ||
    parsePncpControlNumber(cleanId);

  let cnpj = parsed?.cnpj || '';
  let ano = parsed?.ano ? String(parsed.ano) : '';
  let sequencial = parsed?.sequencial ? String(parsed.sequencial) : '';

  if (!cnpj && notice?.rawPayload) {
    const raw = notice.rawPayload as any;
    cnpj = (raw.orgaoEntidade?.cnpj || notice.buyerDocument || '').replace(/\D/g, '');
    ano = String(raw.anoCompra || '');
    sequencial = String(Number(raw.sequencialCompra || ''));
  }

  if (cnpj && ano && sequencial && sequencial !== 'NaN') {
    return { cnpj, ano, sequencial };
  }
  return null;
}

/**
 * Obtém o buffer binário de um arquivo oficial publicado no PNCP para download direto dentro da Expertise.
 */
export async function obterBufferArquivoOficial(
  edital_id: string,
  sequencialArquivoAlvo?: number | string,
): Promise<BufferArquivoOficialResultado | null> {
  let cleanId = String(edital_id || '').trim();
  try { cleanId = decodeURIComponent(cleanId); } catch {}
  const PNCP_BASE = process.env.PNCP_FILES_BASE_URL || 'https://pncp.gov.br/api/pncp/v1';

  let notice = await prisma.procurementNotice.findFirst({
    where: {
      OR: [
        { id: cleanId.match(/^[0-9a-fA-F-]{36}$/) ? cleanId : undefined },
        { externalId: cleanId },
        { dedupeKey: `pncp-${cleanId}` },
        { dedupeKey: cleanId },
        { noticeNumber: cleanId },
      ].filter(Boolean) as any,
    },
  });

  if (!notice) {
    const fetched = await buscarLicitacaoPorIdOuControle(cleanId, { requirePersistence: true });
    if (fetched?.databaseId) {
      notice = await prisma.procurementNotice.findUnique({ where: { id: fetched.databaseId } });
    }
  }

  const browserHeaders = {
    Accept: 'application/json, application/pdf, */*',
    'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36',
  };

  const tentarUrlDireta = async (rawUrl?: string | null): Promise<BufferArquivoOficialResultado | null> => {
    const u = String(rawUrl || '').trim();
    if (!/^https?:\/\//i.test(u)) return null;
    try {
      const { isSafeExternalUrl } = await import('../shared/ssrf-guard');
      if (!(await isSafeExternalUrl(u))) {
        return null;
      }
      const r = await axios.get(u, {
        responseType: 'arraybuffer',
        timeout: 20000,
        maxRedirects: 2,
        maxContentLength: 25 * 1024 * 1024,
        maxBodyLength: 25 * 1024 * 1024,
        headers: browserHeaders,
      });
      const buf = Buffer.from(r.data);
      const head = buf.slice(0, 16).toString('latin1');
      if (head.startsWith('%PDF-') || head.startsWith('PK')) {
        const isZip = head.startsWith('PK');
        return {
          buffer: buf,
          fileName: isZip ? 'edital.zip' : 'edital.pdf',
          mimeType: isZip ? 'application/zip' : 'application/pdf',
          tamanhoBytes: buf.length,
        };
      }
    } catch {
      // Ignora se a URL externa for pagina HTML ou exigir sessao
    }
    return null;
  };

  const params = extrairParametrosPncp(notice, cleanId);
  if (!params) {
    const raw = (notice?.rawPayload as any) || {};
    return (await tentarUrlDireta(notice?.url)) || (await tentarUrlDireta(raw?.linkSistemaOrigem));
  }

  const { cnpj, ano, sequencial } = params;

  // Consulta lista de arquivos oficiais (endpoint primario + espelho pncp-api)
  const urlsLista = [
    `${PNCP_BASE}/orgaos/${cnpj}/compras/${ano}/${sequencial}/arquivos`,
    `https://pncp.gov.br/pncp-api/v1/orgaos/${cnpj}/compras/${ano}/${sequencial}/arquivos`,
  ];
  let arquivos: any[] = [];
  for (const urlLista of urlsLista) {
    try {
      const res = await axios.get(urlLista, { headers: browserHeaders, timeout: 15000 });
      if (Array.isArray(res.data) && res.data.length > 0) {
        arquivos = res.data;
        break;
      }
    } catch (err: any) {
      console.warn(`[PNCP Parser] Falha ao consultar arquivos (${urlLista}):`, err.message);
    }
  }

  if (arquivos.length === 0) {
    const raw = (notice?.rawPayload as any) || {};
    return (await tentarUrlDireta(notice?.url)) || (await tentarUrlDireta(raw?.linkSistemaOrigem));
  }

  let arquivoAlvo = arquivos[0];

  const getSeqDocumento = (a: any): number =>
    Number(a?.sequencialDocumento ?? a?.sequencialArquivo ?? a?.sequencial ?? 0);

  if (sequencialArquivoAlvo && sequencialArquivoAlvo !== 'principal' && sequencialArquivoAlvo !== 'edital') {
    const seqNum = Number(sequencialArquivoAlvo);
    const encontrado = arquivos.find((a: any) => getSeqDocumento(a) === seqNum);
    if (encontrado) {
      arquivoAlvo = encontrado;
    } else if (Number.isFinite(seqNum) && seqNum > 0) {
      // Fallback direto para o sequencial solicitado na API oficial do PNCP
      arquivoAlvo = {
        sequencialDocumento: seqNum,
        titulo: `anexo_${seqNum}.pdf`,
      };
    }
  } else {
    // Seleciona o principal (Edital ou Termo de Referência)
    const scoreArquivo = (a: any) => {
      const txt = `${a.tipoDocumentoNome || a.tipo_documento_nome || ''} ${a.titulo || a.nome || ''}`.toLowerCase();
      if (txt.includes('edital')) return 4;
      if (txt.includes('termo de refer') || txt.includes('projeto b')) return 3;
      if (txt.includes('estudo t') || txt.includes('etp')) return 2;
      return 1;
    };
    arquivos.sort((a, b) => scoreArquivo(b) - scoreArquivo(a));
    arquivoAlvo = arquivos[0];
  }

  const candidatos = (!sequencialArquivoAlvo || sequencialArquivoAlvo === 'principal' || sequencialArquivoAlvo === 'edital')
    ? arquivos
    : [arquivoAlvo];

  for (const cand of candidatos) {
    const seqArq = getSeqDocumento(cand) || 1;
    const urlsTentativa = [
      `${PNCP_BASE}/orgaos/${cnpj}/compras/${ano}/${sequencial}/arquivos/${seqArq}`,
      typeof cand?.uri === 'string' && /^https?:\/\//i.test(cand.uri) ? cand.uri : null,
      typeof cand?.url === 'string' && /^https?:\/\//i.test(cand.url) ? cand.url : null,
    ].filter(Boolean) as string[];

    for (const urlDownload of urlsTentativa) {
      try {
        const responseFile = await axios.get(urlDownload, {
          responseType: 'arraybuffer',
          timeout: 30000,
          maxContentLength: 25 * 1024 * 1024,
          maxBodyLength: 25 * 1024 * 1024,
        });

        const buffer = Buffer.from(responseFile.data);
        const headText = buffer.slice(0, 64).toString('utf8').trim().toLowerCase();
        if (buffer.length === 0 || headText.startsWith('<!doctype') || headText.startsWith('<html')) {
          continue;
        }

        let fileName = String(cand.titulo || cand.nome || 'edital.pdf').trim();
        if (!/\.[a-zA-Z0-9]+$/.test(fileName)) {
          fileName += '.pdf';
        }
        const mimeType = String(responseFile.headers['content-type'] || 'application/pdf');

        return {
          buffer,
          fileName,
          mimeType,
          tamanhoBytes: buffer.length,
        };
      } catch (downloadErr: any) {
        console.warn(`[PNCP Parser] Falha ao baixar ${urlDownload}:`, downloadErr.message);
      }
    }
  }
  return null;
}

/**
 * Faz a extração do texto do PDF/ZIP do Edital usando a API do PNCP para baixar todos os anexos.
 * Salva no banco de dados e aciona a ficha técnica profunda.
 */
export interface PreencherEditalOptions {
  fastOnly?: boolean;
  skipVisualOcr?: boolean;
  maxWaitMs?: number;
}

export async function preencherTextoEditalAutomaticamente(
  edital_id: string,
  options: PreencherEditalOptions = {},
): Promise<string> {
  const fastOnly = Boolean(options.fastOnly);
  const skipVisualOcr = Boolean(options.skipVisualOcr ?? fastOnly);
  const maxWaitMs = Number(options.maxWaitMs || (fastOnly ? 6500 : 0));
  const startedAt = Date.now();
  let cleanId = String(edital_id || '').trim();
  try { cleanId = decodeURIComponent(cleanId); } catch {}
  if (!cleanId) return '';

  try {
    const isUuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(cleanId);
    let notice: any = null;

    if (isUuid) {
      notice = await prisma.procurementNotice.findUnique({
        where: { id: cleanId },
        include: { items: { orderBy: { itemNumber: 'asc' } } },
      });
    }

    if (!notice) {
      notice = await prisma.procurementNotice.findFirst({
        where: {
          OR: [
            { externalId: cleanId },
            { dedupeKey: `pncp-${cleanId}` },
            { dedupeKey: cleanId },
            { noticeNumber: cleanId },
          ],
        },
        include: { items: { orderBy: { itemNumber: 'asc' } } },
      });
    }

    if (!notice) {
      try {
        const fetched = await buscarLicitacaoPorIdOuControle(cleanId, { requirePersistence: true });
        const targetId = fetched?.databaseId || fetched?.id;
        if (targetId) {
          notice = await prisma.procurementNotice.findFirst({
            where: {
              OR: [
                ...(/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(targetId) ? [{ id: targetId }] : []),
                { externalId: fetched.numeroControlePNCP },
                { dedupeKey: `pncp-${fetched.numeroControlePNCP}` },
              ],
            },
            include: { items: { orderBy: { itemNumber: 'asc' } } },
          });
        }
      } catch (fetchErr) {
        console.warn('[pncp-parser] Falha ao sincronizar edital remoto:', fetchErr);
      }
    }

    const targetNoticeId = notice?.id || cleanId;
    const lookupIds = [targetNoticeId];
    if (cleanId !== targetNoticeId) lookupIds.push(cleanId);
    if (notice?.externalId && !lookupIds.includes(notice.externalId)) lookupIds.push(notice.externalId);

    // Se já existem chunks de PDF real salvos, retorna o texto concatenado
    const existingChunks = await prisma.documentChunk.findMany({
      where: {
        sourceType: 'procurement_notice',
        sourceId: { in: lookupIds },
      },
      orderBy: { chunkIndex: 'asc' },
      select: { content: true, metadata: true },
    });

    const hasRealPdfChunk = existingChunks.some((c: any) => !c?.metadata?.structuredFallback);
    const existingMeta = (typeof notice?.metadata === 'object' && notice?.metadata ? notice.metadata : {}) as Record<string, any>;
    const needsParserUpgrade = Number(existingMeta.parserVersion || 0) < 6;
    if (!fastOnly && existingChunks.length > 0 && hasRealPdfChunk && !needsParserUpgrade && existingMeta.deepReadStatus === 'DONE') {
      return existingChunks.map((c) => c.content).join('\n\n');
    }

    const params = extrairParametrosPncp(notice, cleanId);

    // Função interna para gerar fallback estruturado
    const buildAndPersistFallback = async (): Promise<string> => {
      let itensParaEscopo = notice?.items || [];
      if ((!itensParaEscopo || itensParaEscopo.length === 0) && params) {
        try {
          const pncpItens = await buscarItensPNCP(params.cnpj, Number(params.ano), Number(params.sequencial));
          if (pncpItens && pncpItens.length > 0) {
            itensParaEscopo = pncpItens;
          }
        } catch (itemErr: any) {
          console.warn('[PNCP Parser] Falha ao consultar itens para escopo estruturado:', itemErr.message);
        }
      }

      const fallbackText = buildFallbackNoticeScope(notice, itensParaEscopo);
      await saveDocumentChunks(targetNoticeId, notice?.tenantId, fallbackText, {
        structuredFallback: true,
        fallbackReason: 'NO_SEARCHABLE_PDF',
        cnpj: params?.cnpj,
        ano: params?.ano,
        sequencial: params?.sequencial,
      });

      return fallbackText;
    };

    if (!params) {
      console.warn('[PNCP Parser] Não foi possível extrair parâmetros PNCP para:', cleanId);
      return await buildAndPersistFallback();
    }

    const { cnpj, ano, sequencial } = params;
    const PNCP_BASE = process.env.PNCP_FILES_BASE_URL || 'https://pncp.gov.br/api/pncp/v1';

    // Consulta lista completa de arquivos oficiais no PNCP
    const urlArquivos = `${PNCP_BASE}/orgaos/${cnpj}/compras/${ano}/${sequencial}/arquivos`;
    let arquivos: any[] = [];
    try {
      const responseLista = await axios.get(urlArquivos, {
        headers: { Accept: 'application/json' },
        timeout: 20000,
      });
      arquivos = Array.isArray(responseLista.data) ? responseLista.data : [];
    } catch (listErr: any) {
      console.warn('[PNCP Parser] Falha ao consultar lista de arquivos no PNCP:', listErr.message);
      return await buildAndPersistFallback();
    }

    if (arquivos.length === 0) {
      console.warn('[PNCP Parser] Nenhum arquivo disponível no PNCP para a compra:', cleanId);
      return await buildAndPersistFallback();
    }

    // Ordena por prioridade e processa TODOS os anexos ativos publicados pelo orgao (sem limite fixo)
    const scoreArquivo = (a: any) => {
      const txt = `${a.tipoDocumentoNome || a.tipo_documento_nome || ''} ${a.titulo || a.nome || ''}`.toLowerCase();
      if (txt.includes('edital')) return 6;
      if (txt.includes('termo de refer') || txt.includes('projeto b')) return 5;
      if (txt.includes('estudo t') || txt.includes('etp') || txt.includes('matriz')) return 4;
      if (txt.includes('prova de conceito') || txt.includes('poc') || txt.includes('planilha') || txt.includes('custo')) return 3;
      if (txt.includes('minuta') || txt.includes('contrato')) return 2;
      if (txt.includes('anexo')) return 1;
      return 0;
    };

    const candidatos = [...arquivos]
      .filter((a: any) => a.statusAtivo !== false)
      .sort((a: any, b: any) => scoreArquivo(b) - scoreArquivo(a));
    if (candidatos.length === 0 && arquivos[0]) candidatos.push(arquivos[0]);

    const editalArquivo = candidatos[0];
    const seqArquivo = Number(editalArquivo?.sequencialDocumento || editalArquivo?.sequencialArquivo || editalArquivo?.sequencial || 1);
    const urlArquivoPDF = `${PNCP_BASE}/orgaos/${cnpj}/compras/${ano}/${sequencial}/arquivos/${seqArquivo}`;

    const textosAnexos: string[] = [];
    const arquivosInventario: Array<{
      nome: string;
      tipo: string;
      sequencial: number;
      status: 'EXTRAIDO' | 'SEM_TEXTO' | 'ERRO';
      caracteres: number;
      observacao?: string;
    }> = [];

    const hashesProcessados = new Map<string, string>();
    for (const arq of candidatos) {
      const seq = Number(arq.sequencialDocumento || arq.sequencialArquivo || arq.sequencial || 1);
      const urlArq = `${PNCP_BASE}/orgaos/${cnpj}/compras/${ano}/${sequencial}/arquivos/${seq}`;
      const nomeArq = String(arq.titulo || arq.nome || 'anexo.pdf');
      const tipoArq = String(arq.tipoDocumentoNome || arq.tipo_documento_nome || 'Documento');

      if (maxWaitMs > 0 && Date.now() - startedAt >= maxWaitMs && textosAnexos.length > 0) {
        arquivosInventario.push({
          nome: nomeArq,
          tipo: tipoArq,
          sequencial: seq,
          status: 'SEM_TEXTO',
          caracteres: 0,
          observacao: 'Anexo oficial em processamento complementar.',
        });
        continue;
      }

      try {
        const remainingBudget = maxWaitMs > 0 ? Math.max(4500, maxWaitMs - (Date.now() - startedAt)) : 45000;
        const reqTimeout = fastOnly ? Math.min(11500, remainingBudget) : 45000;
        const docRes = await axios.get(urlArq, {
          responseType: 'arraybuffer',
          timeout: reqTimeout,
          maxContentLength: 25 * 1024 * 1024,
          maxBodyLength: 25 * 1024 * 1024,
        });
        let buf: Buffer | null = Buffer.from(docRes.data);
        const tamanhoBytes = buf.length;
        const fileHash = createHash('sha256').update(buf).digest('hex');
        if (hashesProcessados.has(fileHash)) {
          const originalNome = hashesProcessados.get(fileHash);
          buf = null;
          arquivosInventario.push({
            nome: nomeArq,
            tipo: tipoArq,
            sequencial: seq,
            status: 'EXTRAIDO',
            caracteres: 0,
            observacao: `Conteúdo idêntico ao arquivo ${originalNome} publicado pelo órgão.`,
          });
          continue;
        }
        const txt = await extrairBufferRecursivo(buf, nomeArq, 0, skipVisualOcr);
        buf = null; // libera referencia do buffer da memoria apos extrair
        if (txt && txt.length >= 50) {
          hashesProcessados.set(fileHash, nomeArq);
        }

        if (txt && txt.length >= 50) {
          textosAnexos.push(`=== ANEXO: ${nomeArq} ===\n${txt}`);
          arquivosInventario.push({ nome: nomeArq, tipo: tipoArq, sequencial: seq, status: 'EXTRAIDO', caracteres: txt.length });
        } else {
          const obs = tamanhoBytes > 15 * 1024 * 1024
            ? 'Documento digitalizado de grande porte; disponível para consulta direta no anexo oficial.'
            : 'Documento digitalizado em processamento; anexo oficial disponível para consulta.';
          arquivosInventario.push({ nome: nomeArq, tipo: tipoArq, sequencial: seq, status: 'SEM_TEXTO', caracteres: 0, observacao: obs });
        }
      } catch (downErr: any) {
        arquivosInventario.push({ nome: nomeArq, tipo: tipoArq, sequencial: seq, status: 'ERRO', caracteres: 0, observacao: 'Anexo oficial disponível para consulta direta no portal.' });
        console.warn(`[PNCP Parser] Falha ao baixar anexo ${nomeArq}:`, downErr.message);
      }
    }

    // Segunda tentativa automatica via link externo direto (quando PNCP nao entrega texto)
    if (textosAnexos.length === 0 && notice) {
      const raw = (notice.rawPayload || {}) as Record<string, any>;
      const urlsExtras = [notice.url, raw.linkSistemaOrigem, raw.linkProcessoEletronico]
        .filter((u): u is string => typeof u === 'string' && (u.startsWith('http://') || u.startsWith('https://')));
      for (const uExtra of urlsExtras) {
        try {
          const headOrGet = await axios.get(uExtra, {
            responseType: 'arraybuffer',
            timeout: 30000,
            maxRedirects: 4,
            maxContentLength: 25 * 1024 * 1024,
            maxBodyLength: 25 * 1024 * 1024,
          });
          const cType = String(headOrGet.headers['content-type'] || '').toLowerCase();
          if (cType.includes('pdf') || cType.includes('zip') || new RegExp('\\.(pdf|zip|docx?)(\\?|$)', 'i').test(uExtra)) {
            const nomeExtra = uExtra.split('/').pop()?.split('?')[0] || 'edital-origem.pdf';
            const txtExtra = await extrairBufferRecursivo(Buffer.from(headOrGet.data), nomeExtra);
            if (txtExtra && txtExtra.length >= 50) {
              textosAnexos.push(`=== ANEXO ORIGEM: ${nomeExtra} ===\n${txtExtra}`);
              arquivosInventario.push({ nome: nomeExtra, tipo: 'Link Origem', sequencial: 99, status: 'EXTRAIDO', caracteres: txtExtra.length });
              break;
            }
          }
        } catch {
          // Segue para proxima tentativa
        }
      }
    }

    if (notice?.id) {
      const nomesExtraidos = arquivosInventario
        .filter((a) => a.status === 'EXTRAIDO')
        .map((a) => `${a.tipo} ${a.nome}`.toLowerCase());
      const temEdital = nomesExtraidos.some((n) => n.includes('edital'));
      const temTr = nomesExtraidos.some((n) => n.includes('termo de refer') || n.includes('projeto b'));
      const currentMeta = (typeof notice.metadata === 'object' && notice.metadata ? notice.metadata : {}) as Record<string, any>;
      await prisma.procurementNotice.update({
        where: { id: notice.id },
        data: {
          metadata: {
            ...currentMeta,
            parserVersion: fastOnly ? 0 : 6,
            arquivosInventario,
            totalAnexosDisponiveis: arquivos.length,
            totalAnexosLidos: arquivosInventario.filter((a) => a.status === 'EXTRAIDO').length,
            faltamAnexosTecnicos: temEdital && !temTr,
          } as any,
        },
      });
    }

    // Mantem todo o texto extraido integralmente sem truncar paginas finais
    const extractedText = textosAnexos.join('\n\n');
    if (!extractedText || extractedText.length < 50) {
      console.warn('[PNCP Parser] Anexos sem texto extraível legível. Aplicando escopo estruturado.');
      return await buildAndPersistFallback();
    }

    // Salva chunks reais com identificação de arquivo e páginas
    await saveDocumentChunks(targetNoticeId, notice?.tenantId, extractedText, {
      sourceMode: 'PDF_ANEXO_REAL',
      fileName: editalArquivo.titulo || 'Edital.pdf',
      fileUrl: urlArquivoPDF,
      cnpj,
      ano,
      sequencial,
      sequencialArquivo: seqArquivo,
    });

    // Salva registro em ProcurementAttachment
    if (notice?.id) {
      await prisma.procurementAttachment.upsert({
        where: {
          procurementNoticeId_fileUrl: {
            procurementNoticeId: notice.id,
            fileUrl: urlArquivoPDF,
          },
        },
        create: {
          procurementNoticeId: notice.id,
          tenantId: notice.tenantId ?? null,
          source: 'pncp',
          externalId: String(seqArquivo),
          attachmentType: 'edital',
          fileName: editalArquivo.titulo || 'Edital.pdf',
          fileUrl: urlArquivoPDF,
          mimeType: 'application/pdf',
          extractedText: extractedText,
          contentHash: createHash('sha256').update(extractedText).digest('hex'),
        },
        update: {
          extractedText: extractedText,
          contentHash: createHash('sha256').update(extractedText).digest('hex'),
        },
      });
    }

    // Atualiza a ficha técnica profunda apenas fora do modo rápido (o controller coordena o retorno rápido)
    if (!fastOnly) {
      try {
        const { EditalDeepAnalyzerService } = require('./edital-deep-analyzer.service');
        await EditalDeepAnalyzerService.processarEditalPorId(targetNoticeId, true);
      } catch (deepErr: any) {
        console.warn('[PNCP Parser] Falha ao atualizar ficha profunda do edital:', deepErr.message);
      }
    }

    return extractedText;
  } catch (err: any) {
    console.error('[PNCP Parser] Falha na extração de texto do edital:', err.message);
    return '';
  }
}

/**
 * Retorna o texto extraído, modo de fonte real e a lista completa de arquivos oficiais
 * com links seguros para download direto dentro da plataforma Expertise.
 */
export async function obterTextoEAnexosOficiais(edital_id: string): Promise<ResultadoExtracaoEdital> {
  let cleanId = String(edital_id || '').trim();
  try { cleanId = decodeURIComponent(cleanId); } catch {}
  const PNCP_BASE = process.env.PNCP_FILES_BASE_URL || 'https://pncp.gov.br/api/pncp/v1';

  let notice: any = null;
  const isUuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(cleanId);
  if (isUuid) {
    notice = await prisma.procurementNotice.findUnique({
      where: { id: cleanId },
      include: { items: { orderBy: { itemNumber: 'asc' } } },
    });
  }

  if (!notice) {
    notice = await prisma.procurementNotice.findFirst({
      where: {
        OR: [
          { externalId: cleanId },
          { dedupeKey: `pncp-${cleanId}` },
          { dedupeKey: cleanId },
          { noticeNumber: cleanId },
        ],
      },
      include: { items: { orderBy: { itemNumber: 'asc' } } },
    });
  }

  const targetNoticeId = notice?.id || cleanId;
  const lookupIds = [targetNoticeId];
  if (cleanId !== targetNoticeId) lookupIds.push(cleanId);
  if (notice?.externalId && !lookupIds.includes(notice.externalId)) lookupIds.push(notice.externalId);

  const params = extrairParametrosPncp(notice, cleanId);
  let arquivosOficiais: ArquivoOficialPncp[] = [];

  if (params) {
    const { cnpj, ano, sequencial } = params;
    try {
      const urlArquivos = `${PNCP_BASE}/orgaos/${cnpj}/compras/${ano}/${sequencial}/arquivos`;
      const resLista = await axios.get(urlArquivos, {
        headers: { Accept: 'application/json' },
        timeout: 15000,
      });
      const rawArquivos = Array.isArray(resLista.data) ? resLista.data : [];
      arquivosOficiais = rawArquivos
        .filter((a: any) => a.statusAtivo !== false)
        .map((a: any) => {
          const seq = a.sequencialDocumento || a.sequencialArquivo || a.sequencial || 1;
          return {
            titulo: String(a.titulo || a.nome || 'Anexo do Edital').trim(),
            tipoDocumento: String(a.tipoDocumentoNome || a.tipo_documento_nome || 'Documento Oficial').trim(),
            urlDownloadOficial: `${PNCP_BASE}/orgaos/${cnpj}/compras/${ano}/${sequencial}/arquivos/${seq}`,
            urlDownloadInterno: `/notices/${encodeURIComponent(targetNoticeId)}/download-arquivo/${seq}`,
            sequencial: seq,
            tamanhoBytes: a.tamanhoBytes || a.tamanho || undefined,
          };
        });
    } catch (err: any) {
      console.warn('[PNCP Parser] Aviso ao consultar lista de anexos no PNCP:', err.message);
    }
  }

  // Consulta chunks existentes (sem limite fixo de 80 chunks)
  let existingChunks = await prisma.documentChunk.findMany({
    where: {
      sourceType: 'procurement_notice',
      sourceId: { in: lookupIds },
    },
    orderBy: { chunkIndex: 'asc' },
    select: { content: true, metadata: true },
  });

  const hasRealPdfChunk = existingChunks.some((c: any) => !c?.metadata?.structuredFallback);
  const existingMeta = (typeof notice?.metadata === 'object' && notice?.metadata ? notice.metadata : {}) as Record<string, any>;
  const needsParserUpgrade = Number(existingMeta.parserVersion || 0) < 3;

  // Se não tem chunks, só tinha fallback antigo, ou está em versão antiga do parser, dispara extração real integral
  if (existingChunks.length === 0 || (!hasRealPdfChunk && arquivosOficiais.length > 0) || (needsParserUpgrade && arquivosOficiais.length > 0)) {
    await preencherTextoEditalAutomaticamente(cleanId);
    existingChunks = await prisma.documentChunk.findMany({
      where: {
        sourceType: 'procurement_notice',
        sourceId: { in: lookupIds },
      },
      orderBy: { chunkIndex: 'asc' },
      select: { content: true, metadata: true },
    });
  }

  const fullText = existingChunks.map((c) => c.content).join('\n\n');
  const isFallbackText = fullText.includes('AVISO DE ESCOPO REAL — TEXTO INTEGRAL DO EDITAL NÃO DISPONIBILIZADO EM PDF');

  let sourceMode: ResultadoExtracaoEdital['sourceMode'] = 'APENAS_METADADOS_PNCP';
  if (!isFallbackText && fullText.trim().length >= 100) {
    sourceMode = 'PDF_ANEXO_REAL';
  } else if (arquivosOficiais.length > 0) {
    sourceMode = 'PDF_ESCANEADO_SEM_TEXTO';
  } else {
    sourceMode = 'APENAS_METADADOS_PNCP';
  }

  const cleanChunkTexts = existingChunks
    .map((c) => c.content)
    .filter((c) => !c.includes('AVISO DE ESCOPO REAL — TEXTO INTEGRAL DO EDITAL NÃO DISPONIBILIZADO EM PDF'));

  return {
    text: fullText,
    sourceMode,
    arquivosOficiais,
    chunks: cleanChunkTexts.length > 0 ? cleanChunkTexts : existingChunks.map((c) => c.content),
  };
}
