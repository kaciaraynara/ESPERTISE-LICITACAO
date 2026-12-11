import { Response } from 'express';
import { ZodError } from 'zod';
import { LegalPrecheckService } from '../services/legal-precheck.service';
import { NoticesSearchService } from '../services/notices-search.service';
import { NoticesErrorRadarService } from '../services/notices-error-radar.service';
import { NoticesOpportunityScoreService } from '../services/notices-opportunity-score.service';
import { NoticesProposalStrategyService } from '../services/notices-proposal-strategy.service';
import { NoticesPricingStrategyService } from '../services/notices-pricing-strategy.service';
import { documentGenerationService } from '../services/document-generation.service';
import { AuthRequest } from '../shared/middlewares/auth.middleware';
import { prisma } from '../database/prisma';
import { gerarEsqueletoImpugnacao } from '../services/impugnacao.service';
import { preencherTextoEditalAutomaticamente, obterTextoEAnexosOficiais, obterBufferArquivoOficial, ResultadoExtracaoEdital } from '../services/pncp-parser.service';
import { EditalDeepAnalyzerService } from '../services/edital-deep-analyzer.service';
import { cruzarEditalComEmpresa } from '../services/edital-company-matcher.service';
import { planGuardService, PlanLimitError } from '../services/plans/plan-guard.service';

const inFlightDeepReads = new Set<string>();
const MAX_RSS_BYTES_FOR_BACKGROUND_OCR = 360 * 1024 * 1024;

export class NoticesController {
  constructor(
    private readonly service = new NoticesSearchService(),
    private readonly legalPrecheck = new LegalPrecheckService(),
    private readonly errorRadar = new NoticesErrorRadarService(),
    private readonly opportunityScore = new NoticesOpportunityScoreService(),
    private readonly proposalStrategy = new NoticesProposalStrategyService(),
    private readonly pricingStrategy = new NoticesPricingStrategyService(),
  ) { }

  async search(req: AuthRequest, res: Response) {
    try {
      const result = await this.service.search(req.query, buildContext(req));
      return res.json({ success: true, ...result });
    } catch (error) {
      if (error instanceof ZodError) return validationError(res, error);
      throw error;
    }
  }

  async getById(req: AuthRequest, res: Response) {
    try {
      const result = await this.service.getNoticeById(req.params.id, req.query, buildContext(req));
      if (!result) {
        return res.status(404).json({ success: false, message: 'Edital não encontrado' });
      }
      return res.json({ success: true, data: result });
    } catch (error) {
      if (error instanceof ZodError) return validationError(res, error);
      throw error;
    }
  }

  async chunks(req: AuthRequest, res: Response) {
    try {
      const noticeId = req.params.id;

      // 1. Obtém dados com fonte real e lista de arquivos oficiais do PNCP
      let extraInfo: ResultadoExtracaoEdital = {
        sourceMode: 'APENAS_METADADOS_PNCP',
        arquivosOficiais: [],
        text: '',
        chunks: [],
      };
      try {
        extraInfo = await obterTextoEAnexosOficiais(noticeId);
      } catch (parserErr) {
        console.warn('[NoticesController] Aviso ao extrair fonte e anexos oficiais:', parserErr);
      }

      // 2. Obtém auditoria determinística do edital
      let auditoriaSpecs: any = null;
      try {
        auditoriaSpecs = await EditalDeepAnalyzerService.processarEditalPorId(noticeId);
      } catch (deepErr) {
        console.warn('[NoticesController] Aviso ao processar auditoria profunda:', deepErr);
      }

      // 3. Obtém chunks paginados
      const result = await this.service.listChunks(noticeId, req.query, buildContext(req));
      if (!result) {
        return res.status(404).json({ success: false, message: 'Edital não encontrado' });
      }

      // 4. Cruzamento Automático com a Empresa Ativa ("Tudo de mão beijada")
      let cruzamentoEmpresa = null;
      try {
        const companyIdParam = String(req.query.companyId || (req.user as any)?.companyId || '');
        const userIdParam = (req.user as any)?.id || (req.user as any)?.sub || null;
        const noticeRow = await prisma.procurementNotice.findFirst({
          where: {
            OR: [
              { id: noticeId.match(/^[0-9a-fA-F-]{36}$/) ? noticeId : undefined },
              { externalId: noticeId },
              { numeroControlePncp: noticeId },
            ].filter(Boolean) as any,
          },
          select: { id: true, object: true, uf: true, municipality: true, estimatedValue: true, metadata: true },
        });

        cruzamentoEmpresa = await cruzarEditalComEmpresa(
          noticeRow || { id: noticeId },
          auditoriaSpecs,
          companyIdParam || null,
          userIdParam,
          extraInfo.sourceMode,
        );
      } catch (matchErr) {
        console.warn('[NoticesController] Aviso ao cruzar edital com empresa ativa:', matchErr);
      }

      const temPdfReal = extraInfo.sourceMode === 'PDF_ANEXO_REAL';
      return res.json({
        success: true,
        sourceMode: extraInfo.sourceMode,
        arquivosOficiais: extraInfo.arquivosOficiais,
        cruzamentoEmpresa,
        auditoriaDeterministica: auditoriaSpecs?.auditoria || (auditoriaSpecs ? {
          status: auditoriaSpecs.pontosDeAtencaoERiscos?.length > 0 ? 'IRREGULARIDADE_DETECTADA' : 'CONFORME',
          mensagem: auditoriaSpecs.pontosDeAtencaoERiscos?.length > 0
            ? `Detectados ${auditoriaSpecs.pontosDeAtencaoERiscos.length} ponto(s) de atenção.`
            : temPdfReal
              ? 'Nenhuma cláusula restritiva encontrada nos arquivos analisados.'
              : 'Auditoria de cláusulas pendente: apenas os dados básicos do portal foram publicados. Anexe o PDF do edital para checar exigências e riscos antes de disputar.',
          totalVicios: auditoriaSpecs.pontosDeAtencaoERiscos?.length || 0,
          apontamentos: auditoriaSpecs.pontosDeAtencaoERiscos || [],
        } : null),
        fichaSpecs: auditoriaSpecs,
        ...result,
      });
    } catch (error) {
      if (error instanceof ZodError) return validationError(res, error);
      throw error;
    }
  }

  async listarArquivosOficiais(req: AuthRequest, res: Response) {
    try {
      const noticeId = req.params.id;
      const extraInfo = await obterTextoEAnexosOficiais(noticeId);
      return res.json({
        success: true,
        sourceMode: extraInfo.sourceMode,
        arquivosOficiais: extraInfo.arquivosOficiais,
      });
    } catch (error: any) {
      console.error('[NoticesController] Erro em listarArquivosOficiais:', error);
      return res.status(500).json({ success: false, message: 'Falha ao consultar arquivos oficiais' });
    }
  }

  async baixarArquivoOficial(req: AuthRequest, res: Response) {
    try {
      const noticeId = req.params.id;
      const sequencial = req.params.sequencial;
      const arquivo = await obterBufferArquivoOficial(noticeId, sequencial);

      if (!arquivo) {
        return res.status(404).json({ success: false, message: 'Arquivo oficial não encontrado para este edital.' });
      }

      const wantsPdfPreview = String(req.query?.previewPdf || '') === '1';
      const isZipBuffer =
        (arquivo.buffer && arquivo.buffer.length >= 2 && arquivo.buffer.slice(0, 2).toString() === 'PK') ||
        /\.zip$/i.test(String(arquivo.fileName || ''));

      if (wantsPdfPreview && isZipBuffer) {
        try {
          // eslint-disable-next-line @typescript-eslint/no-var-requires
          const PizZip = require('pizzip');
          const zip = new PizZip(arquivo.buffer);
          const pdfEntries = Object.keys(zip.files)
            .filter((name) => !zip.files[name].dir && /\.pdf$/i.test(name) && !/^__MACOSX/i.test(name))
            .sort((a, b) => {
              const score = (n: string) => (/edital/i.test(n) ? 0 : /termo|tr\b/i.test(n) ? 1 : 2);
              return score(a) - score(b);
            });
          if (pdfEntries.length > 0) {
            const pdfBuf = zip.files[pdfEntries[0]].asNodeBuffer();
            const pdfName = pdfEntries[0].split('/').pop() || 'edital-oficial.pdf';
            res.setHeader('Content-Type', 'application/pdf');
            res.setHeader('Content-Disposition', `inline; filename="${encodeURIComponent(pdfName)}"`);
            res.setHeader('Content-Length', pdfBuf.length);
            return res.send(pdfBuf);
          }
        } catch {
          // Segue entregando o arquivo original caso o .zip nao contenha PDF legivel
        }
      }

      const isPdfBuffer =
        (arquivo.buffer && arquivo.buffer.length >= 4 && arquivo.buffer.slice(0, 4).toString('latin1') === '%PDF') ||
        /\.pdf$/i.test(String(arquivo.fileName || ''));
      const resolvedMimeType = isPdfBuffer
        ? 'application/pdf'
        : (arquivo.mimeType && arquivo.mimeType !== 'application/octet-stream' ? arquivo.mimeType : 'application/octet-stream');

      res.setHeader('Content-Type', resolvedMimeType);
      res.setHeader('Content-Disposition', `${wantsPdfPreview ? 'inline' : 'attachment'}; filename="${encodeURIComponent(arquivo.fileName)}"`);
      res.setHeader('Content-Length', arquivo.tamanhoBytes);
      return res.send(arquivo.buffer);
    } catch (error: any) {
      console.error('[NoticesController] Erro ao baixar arquivo oficial:', error);
      return res.status(500).json({ success: false, message: 'Erro ao transferir arquivo oficial' });
    }
  }

  async baixarArquivoPrincipal(req: AuthRequest, res: Response) {
    try {
      let noticeId = String(req.params.id || '');
      try { noticeId = decodeURIComponent(noticeId); } catch {}
      const arquivo = await obterBufferArquivoOficial(noticeId, 'principal');

      if (!arquivo) {
        const noticeFallback: any = await prisma.procurementNotice.findFirst({
          where: {
            OR: [
              { id: /^[0-9a-fA-F-]{36}$/.test(noticeId) ? noticeId : undefined },
              { externalId: noticeId },
              { dedupeKey: `pncp-${noticeId}` },
              { dedupeKey: noticeId },
            ].filter(Boolean) as any,
          },
          include: {
            items: { orderBy: { itemNumber: 'asc' }, take: 80 },
          },
        }).catch(() => null);

        if (!noticeFallback) {
          return res.status(404).json({
            success: false,
            message: 'Edital não localizado na base.',
          });
        }

        const PDFDocument = require('pdfkit');
        const doc = new PDFDocument({ margin: 45, size: 'A4' });
        const pdfChunks: Buffer[] = [];
        doc.on('data', (chunk: Buffer) => pdfChunks.push(chunk));
        const pdfBuffer: Buffer = await new Promise((resolve, reject) => {
          doc.on('end', () => resolve(Buffer.concat(pdfChunks)));
          doc.on('error', reject);

          const raw = (noticeFallback.rawPayload as any) || {};
          const portalLink = noticeFallback.url || raw?.linkSistemaOrigem || raw?.urlOrigem || 'Não informado';
          const numEdital = noticeFallback.noticeNumber || noticeFallback.externalId || noticeId;
          const cidade = raw?.unidadeOrgao?.municipioNome || noticeFallback.municipio || noticeFallback.cidade || '';

          doc.fontSize(15).fillColor('#0B192C').text('EXPERTISE LICITATÓRIA — EXTRATO OFICIAL DO EDITAL', { align: 'left' });
          doc.moveDown(0.3);
          doc.fontSize(9).fillColor('#475569').text(
            'Nota de transparência: o portal de origem não disponibilizou o arquivo PDF completo para download direto automático. Abaixo estão os dados oficiais sincronizados, itens registrados e o link direto do certame.'
          );
          doc.moveDown(0.8);

          doc.fontSize(10).fillColor('#0B192C');
          doc.text(`Órgão: ${noticeFallback.buyerName || 'Órgão Licitante'}`);
          doc.text(`CNPJ do Órgão: ${noticeFallback.buyerDocument || 'Não informado'}`);
          doc.text(`Edital / Controle PNCP: ${numEdital}`);
          doc.text(`Modalidade: ${noticeFallback.modality || 'Não informada'} | Portal: ${noticeFallback.source || 'PNCP'}`);
          doc.text(`Localidade: ${[cidade, noticeFallback.uf].filter(Boolean).join(' / ') || 'Não informada'}`);
          if (noticeFallback.estimatedValue) {
            doc.text(`Valor Estimado: R$ ${Number(noticeFallback.estimatedValue).toLocaleString('pt-BR', { minimumFractionDigits: 2 })}`);
          }
          if (noticeFallback.closingAt || noticeFallback.openingAt) {
            const dt = new Date(noticeFallback.closingAt || noticeFallback.openingAt || '');
            if (!Number.isNaN(dt.getTime())) {
              doc.text(`Sessão / Encerramento: ${dt.toLocaleString('pt-BR', { timeZone: 'America/Sao_Paulo' })}`);
            }
          }
          doc.text(`Link Oficial no Portal: ${portalLink}`);
          doc.moveDown(0.6);

          doc.fontSize(11).fillColor('#0B192C').text('OBJETO DA CONTRATAÇÃO', { underline: true });
          doc.moveDown(0.2);
          doc.fontSize(9.5).fillColor('#1E293B').text(noticeFallback.object || 'Não informado');
          doc.moveDown(0.8);

          if (Array.isArray(noticeFallback.items) && noticeFallback.items.length > 0) {
            doc.fontSize(11).fillColor('#0B192C').text(`ITENS OFICIAIS REGISTRADOS (${noticeFallback.items.length})`, { underline: true });
            doc.moveDown(0.3);
            noticeFallback.items.forEach((it: any, idx: number) => {
              const desc = String(it.description || '').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
              const vTotal = it.estimatedTotalValue ? `R$ ${Number(it.estimatedTotalValue).toLocaleString('pt-BR', { minimumFractionDigits: 2 })}` : 'S/V';
              doc.fontSize(9).fillColor('#0F172A').text(
                `#${it.itemNumber || idx + 1} | ${it.quantity || 1} ${it.unit || 'UN'} | ${vTotal} — ${desc.slice(0, 280)}`
              );
              doc.moveDown(0.2);
            });
          }

          doc.end();
        });

        const safeFileName = `Extrato_Edital_${String(noticeFallback.noticeNumber || noticeId).replace(/[^a-zA-Z0-9_-]/g, '_')}.pdf`;
        res.setHeader('Content-Type', 'application/pdf');
        res.setHeader('Content-Disposition', `attachment; filename="${encodeURIComponent(safeFileName)}"`);
        res.setHeader('Content-Length', pdfBuffer.length);
        return res.send(pdfBuffer);
      }

      const isPdfPrincipal =
        (arquivo.buffer && arquivo.buffer.length >= 4 && arquivo.buffer.slice(0, 4).toString('latin1') === '%PDF') ||
        /\.pdf$/i.test(String(arquivo.fileName || ''));
      res.setHeader('Content-Type', isPdfPrincipal ? 'application/pdf' : (arquivo.mimeType || 'application/pdf'));
      res.setHeader('Content-Disposition', `attachment; filename="${encodeURIComponent(arquivo.fileName)}"`);
      res.setHeader('Content-Length', arquivo.tamanhoBytes);
      return res.send(arquivo.buffer);
    } catch (error: any) {
      console.error('[NoticesController] Erro ao baixar edital principal:', error);
      return res.status(500).json({ success: false, message: 'Erro ao transferir edital original' });
    }
  }

  async analisarPdf(req: AuthRequest, res: Response) {
    try {
      const noticeId = req.params.id;
      const { text, pdfBase64, fileName } = (req.body || {}) as { text?: string; pdfBase64?: string; fileName?: string };

      let textoParaAnalisar = text || '';

      if (!textoParaAnalisar && pdfBase64) {
        try {
          const buf = Buffer.from(pdfBase64, 'base64');
          let pdfParseModule: any = require('pdf-parse');
          const pdfFn = typeof pdfParseModule === 'function' ? pdfParseModule : pdfParseModule?.default || pdfParseModule;
          const pdfData = await pdfFn(buf);
          textoParaAnalisar = String(pdfData?.text || '').trim();
        } catch (parseErr: any) {
          return res.status(400).json({ success: false, message: 'Falha ao processar arquivo PDF: ' + parseErr.message });
        }
      }

      let sourceModePdf: 'PDF_ANEXO_REAL' | 'PDF_ANEXO_OCR_GEMINI' = 'PDF_ANEXO_REAL';

      // Fallback OCR/Visao nativa via Gemini para PDFs escaneados (imagem pura sem camada de texto)
      if ((!textoParaAnalisar || textoParaAnalisar.length < 30) && pdfBase64) {
        const geminiKey = process.env.GEMINI_API_KEY || process.env.GOOGLE_AI_API_KEY || '';
        const cleanBase64 = String(pdfBase64).replace(new RegExp('^data:application/pdf;base64,', 'i'), '').trim();
        // Limite seguro de 18 MB em base64 (~13.5 MB binario)
        if (geminiKey && cleanBase64.length > 100 && cleanBase64.length <= 24_000_000) {
          const modelos = ['gemini-2.5-flash', 'gemini-2.0-flash'];
          for (const modelo of modelos) {
            try {
              const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${modelo}:generateContent?key=${encodeURIComponent(geminiKey)}`;
              const resp = await fetch(endpoint, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                  contents: [
                    {
                      parts: [
                        {
                          inlineData: {
                            mimeType: 'application/pdf',
                            data: cleanBase64,
                          },
                        },
                        {
                          text: 'Você é um leitor OCR jurídico especializado em licitações públicas brasileiras (Lei 14.133/2021). Transcreva fielmente em texto puro TODO o conteúdo legível deste PDF escaneado, preservando: órgão, número do edital/dispensa, modalidade, objeto completo, datas e horários de abertura/sessão/impugnação, tabela de itens com quantidades, unidades e valores estimados, exigências de habilitação, garantias, prazo de entrega, amostras e penalidades. Não invente dados ausentes.',
                        },
                      ],
                    },
                  ],
                  generationConfig: {
                    temperature: 0,
                    maxOutputTokens: 8192,
                  },
                }),
              });
              if (resp.ok) {
                const json: any = await resp.json();
                const ocrText = (json?.candidates?.[0]?.content?.parts || [])
                  .map((p: any) => (typeof p?.text === 'string' ? p.text : ''))
                  .join('\n')
                  .trim();
                if (ocrText.length >= 30) {
                  textoParaAnalisar = ocrText;
                  sourceModePdf = 'PDF_ANEXO_OCR_GEMINI';
                  break;
                }
              }
            } catch (ocrErr) {
              console.warn(`[NoticesController] Fallback OCR Gemini (${modelo}) falhou:`, ocrErr);
            }
          }
        }
      }

      if (!textoParaAnalisar || textoParaAnalisar.length < 30) {
        return res.status(400).json({
          success: false,
          message: 'Não foi possível extrair texto deste PDF (arquivo corrompido, protegido por senha ou imagem ilegível). Tente enviar o PDF original do portal.',
        });
      }

      let notice = null;
      if (noticeId && noticeId !== 'manual') {
        notice = await prisma.procurementNotice.findFirst({
          where: {
            OR: [{ id: noticeId }, { externalId: noticeId }, { dedupeKey: `pncp-${noticeId}` }],
          },
          include: { items: true },
        });
      }

      const ficha = EditalDeepAnalyzerService.analisarTextoIntegral(notice || {}, [textoParaAnalisar], notice?.items || []);

      return res.json({
        success: true,
        sourceMode: sourceModePdf,
        text: textoParaAnalisar,
        fileName: fileName || 'edital-manual.pdf',
        auditoria: ficha.auditoria,
        fichaSpecs: ficha,
      });
    } catch (error: any) {
      console.error('[NoticesController] Erro em analisarPdf:', error);
      return res.status(500).json({ success: false, message: error?.message || 'Erro ao analisar PDF enviado' });
    }
  }

  async basicSummary(req: AuthRequest, res: Response) {
    try {
      const result = await this.service.getNoticeBasicSummary(req.params.id, buildContext(req));

      if (!result) {
        return res.status(404).json({
          success: false,
          message: 'Edital não encontrado',
        });
      }

      return res.json({
        success: true,
        data: result,
      });
    } catch (error) {
      if (error instanceof ZodError) return validationError(res, error);
      throw error;
    }
  }

  async summary(req: AuthRequest, res: Response) {
    try {
      const result = await this.service.getNoticeSummary(req.params.id, buildContext(req));
      if (!result) {
        return res.status(404).json({ success: false, message: 'Edital não encontrado' });
      }
      return res.json({ success: true, data: result });
    } catch (error) {
      if (error instanceof ZodError) return validationError(res, error);
      throw error;
    }
  }

  async legalPrecheckReport(req: AuthRequest, res: Response) {
    try {
      const result = await this.legalPrecheck.analyzeNotice(req.params.id, buildContext(req));
      if (!result) {
        return res.status(404).json({ success: false, message: 'Edital não encontrado' });
      }
      return res.json({ success: true, data: result });
    } catch (error) {
      if (error instanceof ZodError) return validationError(res, error);
      throw error;
    }
  }

  async errorRadarReport(req: AuthRequest, res: Response) {
    try {
      const result = await this.errorRadar.analyzeNotice(req.params.id, buildContext(req));
      if (!result) {
        return res.status(404).json({ success: false, message: 'Edital não encontrado' });
      }
      return res.json({ success: true, data: result });
    } catch (error) {
      if (error instanceof ZodError) return validationError(res, error);
      throw error;
    }
  }

  async opportunityScoreReport(req: AuthRequest, res: Response) {
    try {
      const result = await this.opportunityScore.scoreNotice(req.params.id, req.query, buildContext(req));
      if (!result) {
        return res.status(404).json({ success: false, message: 'Edital não encontrado' });
      }
      return res.json({ success: true, data: result });
    } catch (error) {
      if (error instanceof ZodError) return validationError(res, error);
      throw error;
    }
  }

  async batchOpportunityScore(req: AuthRequest, res: Response) {
    try {
      const body = (req.body || {}) as { noticeIds?: string[]; ids?: string[] };
      const rawIds = Array.isArray(body.noticeIds) ? body.noticeIds : Array.isArray(body.ids) ? body.ids : [];
      const targetIds = rawIds.filter((id): id is string => typeof id === 'string' && id.trim().length > 0);

      if (!targetIds.length) {
        return res.status(400).json({
          success: false,
          code: 'INVALID_INPUT',
          message: 'Informe uma lista de IDs de editais (noticeIds).',
        });
      }

      // Limita lote para proteger memória e concorrência
      const limitedIds = targetIds.slice(0, 30);
      const context = buildContext(req);

      const scorePromises = limitedIds.map(async (id) => {
        try {
          const score = await this.opportunityScore.scoreNotice(id, req.query, context);
          return { noticeId: id, success: Boolean(score), data: score };
        } catch (err: any) {
          return { noticeId: id, success: false, data: null, error: err?.message || 'Falha ao calcular score' };
        }
      });

      const results = await Promise.all(scorePromises);

      return res.json({
        success: true,
        data: results,
        total: results.length,
      });
    } catch (error) {
      if (error instanceof ZodError) return validationError(res, error);
      throw error;
    }
  }

  async proposalStrategyReport(req: AuthRequest, res: Response) {
    try {
      const input = { ...(req.query ?? {}), ...(req.body ?? {}) };
      const result = await this.proposalStrategy.buildStrategy(req.params.id, input, buildContext(req));
      if (!result) {
        return res.status(404).json({ success: false, message: 'Edital não encontrado' });
      }
      return res.json({ success: true, data: result });
    } catch (error) {
      if (error instanceof ZodError) return validationError(res, error);
      throw error;
    }
  }

  async pricingStrategyReport(req: AuthRequest, res: Response) {
    try {
      const input = { ...(req.query ?? {}), ...(req.body ?? {}) };
      const result = await this.pricingStrategy.buildPricingStrategy(req.params.id, input, buildContext(req));
      if (!result) {
        return res.status(404).json({ success: false, message: 'Edital não encontrado' });
      }
      return res.json({ success: true, data: result });
    } catch (error) {
      if (error instanceof ZodError) return validationError(res, error);

      if (error instanceof Error && error.message.startsWith('INVALID_')) {
        return res.status(400).json({
          success: false,
          message: 'Dados inválidos para precificação estratégica',
          code: error.message,
        });
      }

      throw error;
    }
  }

  async generateProposalDocument(req: AuthRequest, res: Response) {
    try {
      const template = await prisma.documentTemplate.findFirst({
        where: { templateType: 'proposta', active: true },
        orderBy: { createdAt: 'desc' }
      });

      if (!template) {
        return res.status(404).json({ success: false, message: 'Template de proposta não encontrado.' });
      }

      const input = { ...(req.query ?? {}), ...(req.body ?? {}) };
      const strategy = await this.proposalStrategy.buildStrategy(req.params.id, input, buildContext(req));
      const notice = await this.service.getNoticeById(req.params.id, {}, buildContext(req));

      if (!strategy || !notice) {
        return res.status(404).json({ success: false, message: 'Edital não encontrado para gerar proposta.' });
      }

      const doc = await documentGenerationService.generateDocument({
        templateId: template.id,
        format: 'docx',
        mergeData: {
          ORGAO_LICITANTE: String(notice.buyerName || 'Órgão Não Informado'),
          NUMERO_EDITAL: String(notice.noticeNumber || notice.id),
          RAZAO_SOCIAL: String((input as any).razaoSocial || 'EMPRESA PADRÃO LTDA'),
          CNPJ: String((input as any).cnpj || '00.000.000/0001-00'),
          ENDERECO_COMPLETO: String((input as any).endereco || 'Rua Padrão, 123'),
          TABELA_ITENS_PROPOSTA: 'Item 1 - Conforme Edital\nItem 2 - Conforme Edital',
          VALOR_TOTAL_GLOBAL: String((input as any).valorGlobal || '0,00'),
          VALOR_GLOBAL_EXTENSO: 'Zero reais',
          PRAZO_VALIDADE_DIAS: '60',
          CIDADE: 'Brasília/DF',
          DATA_ATUAL: new Date().toLocaleDateString('pt-BR'),
          REPRESENTANTE_LEGAL: String((input as any).representante || 'Representante Legal')
        },
        tenantId: req.user?.tenantId ?? undefined
      });

      res.setHeader('Content-Type', doc.mimeType);
      res.setHeader('Content-Disposition', `attachment; filename="${doc.filename}"`);
      return res.send(doc.buffer);
    } catch (error) {
      if (error instanceof ZodError) return validationError(res, error);
      return res.status(500).json({ success: false, message: error instanceof Error ? error.message : 'Erro interno.' });
    }
  }

  async minutaImpugnacaoReport(req: AuthRequest, res: Response) {
    try {
      const noticeId = decodeURIComponent(String(req.params.id || '')).trim();
      const isUuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(noticeId);
      const orClauses: any[] = [{ externalId: noticeId }, { numeroControlePncp: noticeId }, { dedupeKey: `pncp-${noticeId}` }];
      if (isUuid) orClauses.unshift({ id: noticeId });
      const notice = await prisma.procurementNotice.findFirst({
        where: { OR: orClauses },
      });

      if (!notice) {
        return res.status(404).json({ success: false, message: 'Edital não encontrado para geração da minuta' });
      }

      const radar = await this.errorRadar.analyzeNotice(notice.id, buildContext(req));
      const company = req.user?.id ? await prisma.company.findFirst({ where: { userId: req.user.id } }) : null;

      const pontosImpugnacao = radar?.issues?.length
        ? radar.issues.map((issue) => `${issue.title}. ${issue.description} Recomendação: ${issue.recommendation}`)
        : ['Exigência editalícia com potencial restrição à ampla competitividade (Art. 9º, I, Lei 14.133/2021)'];

      const dataCertame = notice.openingAt
        ? new Date(notice.openingAt).toISOString().split('T')[0]
        : new Date(Date.now() + 15 * 86400000).toISOString().split('T')[0];

      const peca = gerarEsqueletoImpugnacao({
        orgao: notice.buyerName || 'Órgão Licitante Convocador',
        setorResponsavel: 'Comissão de Contratação / Agente de Contratação / Pregoeiro',
        modalidade: notice.modality || 'Pregão Eletrônico',
        numeroEdital: notice.noticeNumber || notice.externalId || 'S/N',
        processoAdministrativo: notice.processoAdministrativo || 'Processo Administrativo Oficial',
        objeto: notice.object,
        criterioJulgamento: notice.judgmentCriterion || 'Menor Preço / Maior Desconto',
        plataforma: notice.url || 'Portal Oficial de Compras',
        dataCertame,
        nomeEmpresa: company?.razaoSocial || req.user?.nome || 'EMPRESA LICITANTE INTERESSADA',
        cnpjEmpresa: company?.cnpj || '00.000.000/0001-00',
        representanteLegal: req.user?.nome || 'Representante Legal',
        pontosImpugnacao,
        formato: 'markdown',
      });

      return res.json({
        success: true,
        data: {
          conteudo: peca.conteudo,
          prazo: peca.prazo,
          edital: notice.noticeNumber || notice.externalId || notice.object.substring(0, 50),
          orgao: notice.buyerName,
          dataCertame,
          irregularidades: radar?.issues || [],
        },
      });
    } catch (error) {
      console.error('[NoticesController] Erro ao gerar minuta:', error);
      return res.status(500).json({ success: false, message: 'Erro ao gerar minuta de impugnação' });
    }
  }

  async deepRead(req: AuthRequest, res: Response) {
    try {
      const noticeId = decodeURIComponent(String(req.params.id || '')).trim();
      const isUuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(noticeId);
      const orClauses: any[] = [{ externalId: noticeId }, { numeroControlePncp: noticeId }, { dedupeKey: `pncp-${noticeId}` }];
      if (isUuid) orClauses.unshift({ id: noticeId });
      const notice = await prisma.procurementNotice.findFirst({
        where: { OR: orClauses },
      });

      if (!notice) {
        return res.status(404).json({ success: false, message: 'Edital não encontrado para leitura dos documentos oficiais.' });
      }

      const force = req.query.force === 'true' || req.body?.force === true;
      const companyIdParam = String(req.query.companyId || req.body?.companyId || '').trim() || req.user?.companyId || null;
      const userIdParam = req.user?.id || null;

      // Controle rigoroso de cota mensal por plano (Avançado = 4 editais distintos/mês; Master/Trial = ilimitado)
      let noticeReadUsage: Awaited<ReturnType<typeof planGuardService.assertAndRecordNoticeRead>> | null = null;
      if (userIdParam) {
        const userRole = String((req.user as any)?.role || '').toLowerCase();
        const userEmail = String((req.user as any)?.email || '').toLowerCase();
        const isSuperAdmin = userRole === 'super_admin' || userEmail === 'kaciaraynara@gmail.com';
        try {
          noticeReadUsage = await planGuardService.assertAndRecordNoticeRead(userIdParam, notice.id, {
            isSuperAdmin,
          });
        } catch (quotaErr) {
          if (quotaErr instanceof PlanLimitError) {
            return res.status(quotaErr.statusCode).json({
              success: false,
              code: quotaErr.code,
              message: quotaErr.message,
              details: quotaErr.details,
            });
          }
          throw quotaErr;
        }
      }
      const meta = (notice.metadata as Record<string, any>) || {};
      const cacheTemPlaceholder = meta.extractedSpecsJson
        ? /Em an[aá]lise nos documentos oficiais|Analisando os documentos oficiais/i.test(
            JSON.stringify(meta.extractedSpecsJson),
          )
        : false;
      if (!force && !cacheTemPlaceholder && meta.extractedSpecsJson?.explicacaoProfessor && Number(meta.fichaVersion || 0) >= 9 && Number(meta.parserVersion || 0) >= 6 && (meta.deepReadStatus === 'DONE' || meta.deepReadStatus === 'COMPLETO')) {
        const cruzamentoEmpresa = await Promise.race([
          cruzarEditalComEmpresa(
            notice,
            meta.extractedSpecsJson,
            companyIdParam,
            userIdParam,
            meta.extractedSpecsJson?.possuiArquivosReaisLidos ? 'PDF_ANEXO_REAL' : 'APENAS_METADADOS_PNCP',
          ).catch(() => null),
          new Promise<null>((resolve) => setTimeout(() => resolve(null), 2500)),
        ]);

        const specsDone = meta.extractedSpecsJson;
        const temPdfReal = Boolean(specsDone?.possuiArquivosReaisLidos);
        const auditoriaDone = specsDone?.auditoria || {
          status: (specsDone?.pontosDeAtencaoERiscos?.length || 0) > 0 ? 'IRREGULARIDADE_DETECTADA' : 'CONFORME',
          mensagem: (specsDone?.pontosDeAtencaoERiscos?.length || 0) > 0
            ? `Detectados ${specsDone.pontosDeAtencaoERiscos.length} ponto(s) de atenção.`
            : temPdfReal
              ? 'Nenhuma cláusula restritiva encontrada nos arquivos analisados.'
              : 'Auditoria de cláusulas pendente: apenas os dados básicos do portal foram publicados.',
          totalVicios: specsDone?.pontosDeAtencaoERiscos?.length || 0,
          apontamentos: specsDone?.pontosDeAtencaoERiscos || [],
        };

        return res.json({
          success: true,
          data: {
            noticeId: notice.id,
            status: 'COMPLETO',
            statusAprofundamento: 'CONCLUIDO',
            sourceMode: temPdfReal ? 'PDF_ANEXO_REAL' : 'APENAS_METADADOS_PNCP',
            mensagemUsuario: 'Leitura integral de todos os documentos oficiais concluída.',
            arquivosInventario: meta.arquivosInventario || [],
            cruzamentoEmpresa,
            auditoriaDeterministica: auditoriaDone,
            specs: specsDone,
            noticeReadUsage,
          },
        });
      }

      const procStartedAt = meta.deepReadStartedAt ? new Date(meta.deepReadStartedAt).getTime() : 0;
      const procStillFresh = procStartedAt > 0 && (Date.now() - procStartedAt) < 45000;
      if (!force && meta.deepReadStatus === 'PROCESSING' && procStillFresh && meta.extractedSpecsJson) {
        const cruzamentoEmpresa = await cruzarEditalComEmpresa(
          notice,
          meta.extractedSpecsJson,
          companyIdParam,
          userIdParam,
          meta.extractedSpecsJson?.possuiArquivosReaisLidos ? 'PDF_ANEXO_REAL' : 'APENAS_METADADOS_PNCP',
        ).catch(() => null);

        return res.json({
          success: true,
          data: {
            noticeId: notice.id,
            status: 'EM_ANDAMENTO',
            statusAprofundamento: 'EM_ANDAMENTO',
            sourceMode: meta.extractedSpecsJson?.possuiArquivosReaisLidos ? 'PDF_ANEXO_REAL' : 'APENAS_METADADOS_PNCP',
            mensagemUsuario: 'Concluindo a leitura completa de todos os anexos e preparando a análise estratégica para sua empresa...',
            arquivosInventario: meta.arquivosInventario || [],
            cruzamentoEmpresa,
            auditoriaDeterministica: meta.extractedSpecsJson?.auditoria || null,
            specs: meta.extractedSpecsJson,
          },
        });
      }

      // 1. Verifica se o texto REAL dos anexos (não apenas fallback estruturado) já existe no banco
      const chunkSourceIds = [notice.id, notice.externalId, notice.numeroControlePncp].filter(Boolean) as string[];
      const contarChunksReais = async (): Promise<number> => {
        if (typeof prisma.documentChunk?.findMany !== 'function') return 0;
        const rows = await prisma.documentChunk
          .findMany({
            where: { sourceType: 'procurement_notice', sourceId: { in: chunkSourceIds } },
            select: { metadata: true },
            take: 50,
          })
          .catch(() => []);
        return rows.filter((r: any) => !r?.metadata?.structuredFallback).length;
      };

      let chunksReaisDisponiveis = await contarChunksReais();

      if (chunksReaisDisponiveis === 0 || force) {
        // Etapa Rápida (síncrona, até ~14s): baixa e extrai Edital + TR + anexos digitais já na 1ª abertura
        await preencherTextoEditalAutomaticamente(notice.id, {
          fastOnly: true,
          skipVisualOcr: true,
          maxWaitMs: 14000,
        });

        chunksReaisDisponiveis = await contarChunksReais();
      }

      const currentRss = process.memoryUsage().rss;
      const permitirOcrVisual = currentRss <= MAX_RSS_BYTES_FOR_BACKGROUND_OCR;
      const MAX_CONCURRENT_DEEP_READS = Number(process.env.MAX_CONCURRENT_DEEP_READS || 4);
      const podeAgendarSegundoPlano =
        !inFlightDeepReads.has(notice.id) && inFlightDeepReads.size < MAX_CONCURRENT_DEEP_READS;
      const vaiRodarSegundoPlano = podeAgendarSegundoPlano;

      const temTextoPronto = chunksReaisDisponiveis > 0;
      const fichaRapida = await EditalDeepAnalyzerService.processarEditalPorId(notice.id, true, {
        skipAi: true,
        emAndamento: !temTextoPronto && vaiRodarSegundoPlano,
      });

      const noticeAtualizado = await Promise.resolve(
        prisma.procurementNotice.findUnique({
          where: { id: notice.id },
          include: { items: true },
        }),
      ).catch(() => notice);
      const metaAtualizada = (noticeAtualizado?.metadata as Record<string, any>) || meta;
      const cruzamentoEmpresa = await cruzarEditalComEmpresa(
        noticeAtualizado || notice,
        fichaRapida,
        companyIdParam,
        userIdParam,
        fichaRapida?.possuiArquivosReaisLidos ? 'PDF_ANEXO_REAL' : 'APENAS_METADADOS_PNCP',
      ).catch(() => null);

      // Registra horario de inicio para evitar PROCESSING preso (nunca marca DONE sem texto real)
      await prisma.procurementNotice.update({
        where: { id: notice.id },
        data: {
          metadata: {
            ...metaAtualizada,
            deepReadStartedAt: new Date().toISOString(),
            deepReadStatus: vaiRodarSegundoPlano ? 'PROCESSING' : (temTextoPronto ? 'DONE' : 'PENDING'),
          } as any,
        },
      }).catch(() => null);

      // 2. Etapa Profunda (assíncrona em segundo plano): leitura integral de 100% dos anexos + auditoria definitiva
      // Protegida por semáforo global MAX_CONCURRENT_DEEP_READS para evitar OOM sob pico de acessos
      if (podeAgendarSegundoPlano) {
        if (!permitirOcrVisual) {
          console.warn(`[NoticesController] RSS elevado (${Math.round(currentRss / 1024 / 1024)}MB); executando leitura integral em modo texto leve (sem OCR visual) para ${notice.id}.`);
        }
        inFlightDeepReads.add(notice.id);
        void (async () => {
          try {
            await preencherTextoEditalAutomaticamente(notice.id, {
              fastOnly: false,
              skipVisualOcr: !permitirOcrVisual,
            });
            await EditalDeepAnalyzerService.processarEditalPorId(notice.id, true, {
              skipAi: false,
              emAndamento: false,
            });
          } catch (bgErr: any) {
            console.error('[NoticesController] Erro na leitura profunda em segundo plano:', bgErr?.message || bgErr);
            await EditalDeepAnalyzerService.processarEditalPorId(notice.id, true, {
              skipAi: true,
              emAndamento: false,
            }).catch(() => null);
          } finally {
            inFlightDeepReads.delete(notice.id);
          }
        })();
      }

      const jaProntoParaUsuario = Boolean(temTextoPronto && fichaRapida?.possuiArquivosReaisLidos);
      return res.json({
        success: true,
        data: {
          noticeId: notice.id,
          status: jaProntoParaUsuario ? 'COMPLETO' : 'EM_ANDAMENTO',
          statusAprofundamento: jaProntoParaUsuario ? 'CONCLUIDO' : 'EM_ANDAMENTO',
          sourceMode: fichaRapida?.possuiArquivosReaisLidos ? 'PDF_ANEXO_REAL' : 'APENAS_METADADOS_PNCP',
          mensagemUsuario: jaProntoParaUsuario
            ? 'Leitura integral concluída com base nos documentos oficiais disponíveis.'
            : 'Concluindo a leitura completa de todos os anexos e preparando a análise estratégica para sua empresa...',
          arquivosInventario: metaAtualizada.arquivosInventario || [],
          cruzamentoEmpresa,
          auditoriaDeterministica: fichaRapida?.auditoria || null,
          specs: fichaRapida,
        },
      });
    } catch (error: any) {
      console.error('[NoticesController] Erro na leitura profunda do edital:', error);
      return res.status(500).json({
        success: false,
        message: 'Não foi possível concluir a leitura dos documentos oficiais neste momento. Tente novamente em instantes.',
      });
    }
  }
}

function buildContext(req: AuthRequest) {
  return {
    tenantId: req.user?.tenantId ?? null,
    user: {
      id: req.user?.id ?? null,
      email: req.user?.email ?? null,
      role: req.user?.role ?? null,
      isAdmin: Boolean(req.user?.isAdmin),
      permissions: req.user?.permissions ?? [],
    },
    requestId: req.headers['x-request-id'] || req.headers['x-correlation-id'],
    ip: clientIp(req),
    userAgent: req.headers['user-agent'],
  };
}

function clientIp(req: AuthRequest) {
  const forwardedFor = req.headers['x-forwarded-for'];
  if (typeof forwardedFor === 'string' && forwardedFor.trim()) {
    return forwardedFor.split(',')[0].trim();
  }
  return req.ip || req.socket?.remoteAddress || null;
}

function validationError(res: Response, error: ZodError) {
  return res.status(400).json({
    success: false,
    message: 'Parametros de busca invalidos',
    errors: error.issues.map((issue) => ({
      path: issue.path.join('.'),
      message: issue.message,
    })),
  });
}
