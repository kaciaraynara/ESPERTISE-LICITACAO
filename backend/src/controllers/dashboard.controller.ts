import { sanitizeProfileKeywordsForCnae } from '../services/cnae-compatibility.service';
import { Response } from 'express';
import { AuthRequest, resolveAuthorizedCompany } from '../shared/middlewares/auth.middleware';
import { prisma } from '../database/prisma';
import { scaleSingleflight } from '../services/scale-cache.service';
import { expandirTermosCnae } from '../services/cnae-dictionary.service';
import { keywordsForCnae } from '../services/cnae-to-keywords.service';
import { habilitacaoService } from '../services/habilitacao.service';

export interface PortalDisputaInfo {
  nome: string;
  link: string;
  isOficial: boolean;
}

/**
 * Identifica o portal oficial de disputa do edital com base em links e metadados
 */
export function detectarPortalDisputa(notice: any): PortalDisputaInfo {
  const url = String(notice.url || '').toLowerCase();
  const raw = (notice.rawPayload || {}) as any;
  const meta = (notice.metadata || {}) as any;
  const linkSistemaOrigem = String(raw.linkSistemaOrigem || meta.linkSistemaOrigem || raw.linkOrigem || meta.linkOrigem || '').toLowerCase();
  const sistemaOrigemNome = String(raw.sistemaOrigem || meta.sistemaOrigem || raw.nomeSistema || meta.nomeSistema || '').toLowerCase();
  const source = String(notice.source || '').toLowerCase();

  const allText = `${url} ${linkSistemaOrigem} ${sistemaOrigemNome} ${source}`;

  if (allText.includes('compras.gov') || allText.includes('comprasnet') || allText.includes('uasg')) {
    return {
      nome: 'Compras.gov.br',
      link: raw.linkSistemaOrigem || notice.url || 'https://www.gov.br/compras/pt-br',
      isOficial: true,
    };
  }
  if (allText.includes('bll') || allText.includes('bllcompras')) {
    return {
      nome: 'BLL Compras',
      link: raw.linkSistemaOrigem || notice.url || 'https://bllcompras.com',
      isOficial: true,
    };
  }
  if (allText.includes('bnc') || allText.includes('bnccompras')) {
    return {
      nome: 'BNC Compras',
      link: raw.linkSistemaOrigem || notice.url || 'https://bnc.org.br',
      isOficial: true,
    };
  }
  if (allText.includes('licitanet')) {
    return {
      nome: 'Licitanet',
      link: raw.linkSistemaOrigem || notice.url || 'https://licitanet.com.br',
      isOficial: true,
    };
  }
  if (allText.includes('portaldecompraspublicas') || allText.includes('compras publicas') || allText.includes('compraspublicas')) {
    return {
      nome: 'Portal de Compras Públicas',
      link: raw.linkSistemaOrigem || notice.url || 'https://www.portaldecompraspublicas.com.br',
      isOficial: true,
    };
  }
  if (allText.includes('licitacoes-e') || allText.includes('licitacoes_e') || allText.includes('banco do brasil')) {
    return {
      nome: 'Licitações-e (BB)',
      link: raw.linkSistemaOrigem || notice.url || 'https://www.licitacoes-e.com.br',
      isOficial: true,
    };
  }
  if (allText.includes('queridodiario') || allText.includes('diario oficial') || allText.includes('imprensa nacional') || allText.includes('dou')) {
    return {
      nome: 'Diário Oficial',
      link: raw.linkSistemaOrigem || notice.url || 'https://queridodiario.ok.org.br',
      isOficial: true,
    };
  }

  const buildPncpUrl = (rawId?: string | null): string | null => {
    if (!rawId) return null;
    const s = String(rawId).trim();
    const m = s.match(/(\d{14})-\d+-(\d+)\/(\d{4})/);
    if (m) {
      return `https://pncp.gov.br/app/editais/${m[1]}/${m[3]}/${Number(m[2])}`;
    }
    if (/^https?:\/\/pncp\.gov\.br\/app\/editais\/\d{14}\/\d{4}\/\d+/i.test(s)) {
      return s;
    }
    return null;
  };

  const pncpUrl =
    buildPncpUrl(notice.numeroControlePncp) ||
    buildPncpUrl(notice.externalId) ||
    buildPncpUrl(notice.url) ||
    (notice.url && /^https?:\/\//i.test(String(notice.url)) ? String(notice.url) : 'https://pncp.gov.br/app/editais');

  const linkFinal = raw.linkSistemaOrigem || pncpUrl;
  const linkFinalLower = String(linkFinal || '').toLowerCase();
  const nomePortal =
    linkFinalLower.includes('licitardigital')
      ? 'Licitar Digital'
      : linkFinalLower.includes('bnc.org') || linkFinalLower.includes('bnccompras')
        ? 'BNC Compras'
        : linkFinalLower.includes('bll.org') || linkFinalLower.includes('bllcompras')
          ? 'BLL Compras'
          : linkFinalLower.includes('licitanet')
            ? 'LicitaNet'
            : linkFinalLower.includes('portaldecompraspublicas')
              ? 'Portal de Compras Públicas'
              : linkFinalLower.includes('pncp.gov.br')
                ? 'PNCP Oficial'
                : 'Portal Oficial';

  return {
    nome: nomePortal,
    link: linkFinal,
    isOficial: true,
  };
}

export class DashboardController {
  async getMetrics(req: AuthRequest, res: Response) {
    const userId = req.user?.id;
    if (!userId) {
      return res.status(401).json({ success: false, message: 'Usuário não autenticado.' });
    }

    try {
      const company = await resolveAuthorizedCompany(userId, req.companyId);

      // Se a empresa ainda não tiver sido criada para este usuário
      if (!company) {
        return res.json({
          success: true,
          data: {
            isContaNova: true,
            companyName: 'Sua Empresa',
            kpis: {
              oportunidadesAbertasCount: 0,
              oportunidadesAbertasValor: 0,
              encerram5DiasCount: 0,
              documentosTotal: 0,
              documentosValidos: 0,
              documentosPendentes: 0,
              documentosResumo: 'Nenhum documento cadastrado',
              propostasAtivasCount: 0,
              disputasAtivasCount: 0,
              totalAtivas: 0,
            },
            oportunidadesDestaque: [],
            proximosPrazos: [],
            documentosAtencao: [],
          },
        });
      }

      const metricsData = await scaleSingleflight(
        `dashboard:metrics:${userId}:${company.id}`,
        15,
        async () => {
          const now = new Date();
          const in5Days = new Date(now.getTime() + 5 * 24 * 60 * 60 * 1000);
          const in15Days = new Date(now.getTime() + 15 * 24 * 60 * 60 * 1000);

          // 1. Termos de aderência estrita por CNAE e palavras-chave da empresa (sem stopwords genéricas e com variantes acentuadas)
          const stopDashboard = new Set([
            'para', 'como', 'mais', 'pelo', 'pela', 'comercio', 'servicos', 'servico',
            'varejista', 'atacadista', 'fabricacao', 'manutencao', 'geral', 'outros',
            'outras', 'atividade', 'atividades', 'especificadas', 'especificado',
            'anteriormente', 'multiplos', 'carteira', 'comercial', 'gerais', 'nacional',
            'sistema', 'sistemas', 'artigo', 'artigos', 'acessorio', 'acessorios',
            'confeccao', 'confecção', 'material', 'materiais', 'produto', 'produtos',
            'equipamento', 'equipamentos', 'solucao', 'solução', 'aquisicao', 'aquisição',
            'contratacao', 'contratação', 'fornecimento', 'registro', 'precos', 'preços',
            'publico', 'publica', 'municipal', 'estadual', 'federal', 'apoio', 'gestao',
          ]);
          const cnaeAlvo = company.cnaePrincipal;
          const palavrasEmpresa = sanitizeProfileKeywordsForCnae(
            cnaeAlvo,
            Array.isArray(company.nicho) ? company.nicho : null,
            Array.isArray(company.palavrasChave) ? company.palavrasChave : [],
          );
          const termosCnae = cnaeAlvo ? expandirTermosCnae(cnaeAlvo) : [];
          const termosKws = cnaeAlvo ? keywordsForCnae(cnaeAlvo) : [];
          const termosPrioritarios = Array.from(new Set([...termosCnae, ...termosKws]))
            .map((t) => String(t).trim())
            .filter((t) => t.length >= 4 && !stopDashboard.has(t.toLowerCase()));
          const termosBusca: string[] = (termosPrioritarios.length > 0 ? termosPrioritarios : palavrasEmpresa)
            .map((t: any) => String(t).trim())
            .filter((t: string) => t.length >= 4 && !stopDashboard.has(t.toLowerCase()));

          // Condição rigorosa de data futura e status ativo (ZERO EDITAL VENCIDO OU ENCERRADO)
          const excluirStatusEncerrados = [
            { status: { contains: 'encerrad', mode: 'insensitive' as const } },
            { status: { contains: 'suspens', mode: 'insensitive' as const } },
            { status: { contains: 'revogad', mode: 'insensitive' as const } },
            { status: { contains: 'anulad', mode: 'insensitive' as const } },
            { status: { contains: 'cancelad', mode: 'insensitive' as const } },
            { status: { contains: 'homologad', mode: 'insensitive' as const } },
            { status: { contains: 'adjudicad', mode: 'insensitive' as const } },
            { status: { contains: 'fracassad', mode: 'insensitive' as const } },
            { status: { contains: 'desert', mode: 'insensitive' as const } },
            { status: { contains: 'fechad', mode: 'insensitive' as const } },
            { status: { contains: 'concluid', mode: 'insensitive' as const } },
          ];
          const whereAbertosSegmento: any = {
            publishedAt: { lte: now },
            NOT: excluirStatusEncerrados,
            AND: [
              {
                OR: [
                  { closingAt: { gte: now } },
                  {
                    AND: [
                      { closingAt: null },
                      { openingAt: { gte: now } },
                    ],
                  },
                ],
              },
            ],
          };

          if (termosBusca.length > 0) {
            whereAbertosSegmento.AND.push({
              OR: termosBusca.slice(0, 14).map((termo: string) => ({
                object: { contains: termo, mode: 'insensitive' },
              })),
            });
          } else {
            whereAbertosSegmento.AND.push({ id: '__sem_cnae_configurado__' });
          }

          // Execução paralela de consultas dedicadas para a empresa ativa
          const [
            oportunidadesAbertasCount,
            oportunidadesAbertasAggr,
            encerram5DiasCount,
            editaisDestaqueRaw,
            habStatus,
            propostasAtivasCount,
            editaisMonitoradosCount,
            deadlinesList,
            monitoredNoticesList,
          ] = await Promise.all([
            // KPI 1: Quantidade de editais abertos no segmento
            prisma.procurementNotice.count({ where: whereAbertosSegmento }),
            // KPI 1 (Valor): Soma em R$ dos editais abertos no segmento (filtra valores absurdos/outliers > 500M)
            prisma.procurementNotice.aggregate({
              where: {
                ...whereAbertosSegmento,
                AND: [
                  ...whereAbertosSegmento.AND,
                  { estimatedValue: { gt: 0, lte: 500000000 } },
                ],
              },
              _sum: { estimatedValue: true },
            }),
            // KPI 2: Encerram nos próximos 5 dias
            prisma.procurementNotice.count({
              where: {
                ...whereAbertosSegmento,
                AND: [
                  ...whereAbertosSegmento.AND,
                  {
                    OR: [
                      { closingAt: { gte: now, lte: in5Days } },
                      {
                        AND: [
                          { closingAt: null },
                          { openingAt: { gte: now, lte: in5Days } },
                        ],
                      },
                    ],
                  },
                ],
              },
            }),
            // Tabela: Oportunidades abertas em destaque do segmento (Top 12)
            prisma.procurementNotice.findMany({
              where: whereAbertosSegmento,
              take: 24,
              orderBy: [
                { closingAt: { sort: 'asc', nulls: 'last' } },
                { openingAt: { sort: 'asc', nulls: 'last' } },
                { publishedAt: { sort: 'desc', nulls: 'last' } },
              ],
              select: {
                id: true,
                buyerName: true,
                buyerDocument: true,
                uf: true,
                municipality: true,
                object: true,
                estimatedValue: true,
                modality: true,
                publishedAt: true,
                openingAt: true,
                closingAt: true,
                url: true,
                numeroControlePncp: true,
                externalId: true,
                rawPayload: true,
                metadata: true,
                source: true,
              },
            }),
            // KPI 3 & Painel Lateral B: Os 13 documentos reais da tela de Habilitação
            habilitacaoService.obterStatusDocumentos(userId, company.id).catch(() => null),
            // KPI 4: Propostas comerciais ativas
            prisma.proposal.count({
              where: {
                companyId: company.id,
                status: { not: 'CANCELADA' },
              },
            }),
            // KPI 4: Editais monitorados / em disputa (considera Monitorados + Quadro de Etapas)
            Promise.all([
              prisma.companyMonitoredNotice.count({ where: { companyId: company.id } }),
              prisma.biddingPipeline.count({ where: { userId } }),
            ]).then(([monCount, pipeCount]) => Math.max(monCount, pipeCount)),
            // Painel Lateral A: Deadlines cadastradas
            prisma.deadline.findMany({
              where: {
                companyId: company.id,
                status: { notIn: ['DONE', 'CONCLUIDO'] },
                dueAt: { gte: now },
              },
              orderBy: { dueAt: 'asc' },
              take: 5,
              include: {
                procurementNotice: { select: { id: true, noticeNumber: true, object: true, openingAt: true, closingAt: true } },
              },
            }),
            // Painel Lateral A: Próximas sessões de editais monitorados (somente editais ativos e com sessão futura)
            prisma.companyMonitoredNotice.findMany({
              where: {
                companyId: company.id,
                procurementNotice: {
                  NOT: excluirStatusEncerrados,
                  OR: [
                    { openingAt: { gte: now } },
                    { closingAt: { gte: now } },
                  ],
                },
              },
              take: 5,
              include: {
                procurementNotice: {
                  select: {
                    id: true,
                    noticeNumber: true,
                    buyerName: true,
                    object: true,
                    openingAt: true,
                    closingAt: true,
                  },
                },
              },
            }),
          ]);

          // Formatação e deduplicação multi-portal dos editais em destaque
          const seenDestaque = new Set<string>();
          const oportunidadesDestaque = editaisDestaqueRaw
            .filter((ed: any) => {
              const pncpKey = ed.numeroControlePncp ? `pncp:${ed.numeroControlePncp}` : '';
              const compositeKey = `${String(ed.buyerDocument || ed.buyerName || '').trim().toLowerCase()}::${String(ed.object || '').trim().slice(0, 60).toLowerCase()}`;
              const key = pncpKey || compositeKey;
              if (seenDestaque.has(key) || seenDestaque.has(compositeKey)) return false;
              if (pncpKey) seenDestaque.add(pncpKey);
              seenDestaque.add(compositeKey);
              return true;
            })
            .slice(0, 8)
            .map((ed: any) => {
              const closeDate = ed.closingAt ? new Date(ed.closingAt) : null;
              const openDate = ed.openingAt ? new Date(ed.openingAt) : null;
              const dataSessao = closeDate && closeDate >= now
                ? ed.closingAt
                : (openDate && openDate >= now ? ed.openingAt : null);

              let diasRestantes: number | null = null;
              let prazoLabel = 'Data a consultar';

              if (dataSessao) {
                const sessaoDate = new Date(dataSessao);
                const fmtDiaBr = (d: Date) =>
                  new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo' }).format(d);
                const hojeBr = fmtDiaBr(now);
                const sessaoBr = fmtDiaBr(sessaoDate);

                if (sessaoBr <= hojeBr) {
                  diasRestantes = 0;
                  prazoLabel = 'Encerra hoje';
                } else {
                  const diffDays = Math.round(
                    (new Date(`${sessaoBr}T00:00:00Z`).getTime() - new Date(`${hojeBr}T00:00:00Z`).getTime()) /
                    (1000 * 60 * 60 * 24),
                  );
                  diasRestantes = Math.max(1, diffDays);
                  if (diasRestantes === 1) {
                    prazoLabel = 'Encerra amanhã';
                  } else {
                    prazoLabel = `Encerra em ${diasRestantes} dias`;
                  }
                }
              }

              const portal = detectarPortalDisputa(ed);

              return {
                id: ed.id,
                orgao: ed.buyerName || 'Órgão Licitante Oficial',
                localizacao: `${ed.municipality ? `${ed.municipality} - ` : ''}${ed.uf || 'Nacional'}`,
                uf: ed.uf || 'BR',
                objeto: ed.object,
                valorEstimado: ed.estimatedValue && Number(ed.estimatedValue) <= 500000000 ? Number(ed.estimatedValue) : null,
                modalidade: ed.modality || 'Pregão Eletrônico',
                dataSessao,
                diasRestantes,
                prazoLabel,
                portalDisputa: portal,
              };
            });

          // Consolidação real dos 13 documentos da Habilitação
          const itensHab = Array.isArray(habStatus?.itens) ? habStatus.itens : [];
          const totalDocumentos = itensHab.length > 0 ? itensHab.length : 13;
          const documentosValidos = itensHab.filter(
            (it: any) => it.situacao === 'PRONTO' || it.situacao === 'VENCE_EM_BREVE',
          ).length;

          const documentosAtencao = itensHab
            .filter((it: any) => it.situacao !== 'PRONTO')
            .slice(0, 6)
            .map((doc: any) => {
              let diasRestantes: number | null = null;
              let statusLabel = doc.situacao === 'VENCIDO' ? 'Vencido' : 'Pendente';

              if (doc.validade) {
                const diffMs = new Date(doc.validade).getTime() - now.getTime();
                diasRestantes = Math.ceil(diffMs / (1000 * 60 * 60 * 24));
                if (diasRestantes <= 0) {
                  statusLabel = 'Vencido';
                } else if (diasRestantes <= 15) {
                  statusLabel = `Vence em ${diasRestantes} dias`;
                }
              }

              return {
                id: doc.documentoId || String(doc.codigo),
                nome: doc.nome || 'Documento de Habilitação',
                tipo: doc.etapaNome || 'Habilitação',
                validade: doc.validade || null,
                diasRestantes,
                statusLabel,
              };
            });

          // Consolidação dos próximos prazos e sessões da empresa
          const proximosPrazosMap = new Map<string, any>();

          const prazosVencidosCount = await prisma.deadline.count({
            where: {
              companyId: company.id,
              status: { notIn: ['DONE', 'CONCLUIDO'] },
              dueAt: { lt: now },
            },
          });

          for (const d of deadlinesList) {
            let dueAtFinal = d.dueAt;
            const tipoUpper = String((d as any).type || '').toUpperCase();
            if ((tipoUpper === 'IMPUGNACAO' || tipoUpper === 'IMPUGNATION') && dueAtFinal && d.procurementNotice) {
              const dueIso = new Date(dueAtFinal).toISOString();
              const sessaoRaw = (d.procurementNotice as any).openingAt || (d.procurementNotice as any).closingAt;
              if (dueIso.endsWith('T17:00:00.000Z') && sessaoRaw) {
                const sessaoObj = new Date(sessaoRaw);
                if (!isNaN(sessaoObj.getTime())) {
                  const horaSessaoUtc = sessaoObj.toISOString().slice(11);
                  if (horaSessaoUtc !== '00:00:00.000Z' && horaSessaoUtc !== '03:00:00.000Z') {
                    const reconciliado = new Date(`${dueIso.slice(0, 10)}T${horaSessaoUtc}`);
                    if (!isNaN(reconciliado.getTime())) {
                      dueAtFinal = reconciliado;
                      void prisma.deadline
                        .update({
                          where: { id: d.id },
                          data: { dueAt: reconciliado, date: reconciliado } as any,
                        })
                        .catch(() => {});
                    }
                  }
                }
              }
            }
            proximosPrazosMap.set(`deadline-${d.id}`, {
              id: d.id,
              titulo: d.title,
              data: dueAtFinal,
              tipo: 'Prazo Legal',
              edital: d.procurementNotice?.noticeNumber || 'Certame',
              link: `/fornecedor/leitor-editais?edital=${d.procurementNotice?.id || ''}`,
            });
          }

          for (const m of monitoredNoticesList) {
            const ed = m.procurementNotice;
            if (ed && (ed.openingAt || ed.closingAt)) {
              const openDt = ed.openingAt ? new Date(ed.openingAt) : null;
              const closeDt = ed.closingAt ? new Date(ed.closingAt) : null;
              const dataRef =
                openDt && openDt >= now
                  ? ed.openingAt
                  : closeDt && closeDt >= now
                    ? ed.closingAt
                    : null;
              if (!dataRef) continue;
              proximosPrazosMap.set(`session-${ed.id}`, {
                id: ed.id,
                titulo: `Sessão Pública — ${ed.buyerName || 'Órgão'}`,
                data: dataRef,
                tipo: 'Sessão de Lances',
                edital: ed.noticeNumber || ed.id.slice(0, 8),
                link: `/fornecedor/leitor-editais?edital=${ed.id}`,
              });
            }
          }

          const proximosPrazos = Array.from(proximosPrazosMap.values())
            .sort((a, b) => new Date(a.data).getTime() - new Date(b.data).getTime())
            .slice(0, 6);

          const documentosPendentes = totalDocumentos - documentosValidos;
          const documentosResumo = documentosPendentes > 0
            ? `${documentosValidos} de ${totalDocumentos} documentos prontos — ${documentosPendentes} pendentes`
            : `${documentosValidos} de ${totalDocumentos} documentos em dia — 100% regular`;

          return {
            isContaNova: oportunidadesAbertasCount === 0 && propostasAtivasCount === 0 && totalDocumentos === 0,
            companyId: company.id,
            companyName: company.razaoSocial,
            cnaePrincipal: company.cnaePrincipal,
            kpis: {
              oportunidadesAbertasCount,
              oportunidadesAbertasValor: oportunidadesAbertasAggr._sum?.estimatedValue
                ? Number(oportunidadesAbertasAggr._sum.estimatedValue)
                : 0,
              encerram5DiasCount,
              documentosTotal: totalDocumentos,
              documentosValidos,
              documentosPendentes,
              documentosResumo,
              propostasAtivasCount,
              disputasAtivasCount: editaisMonitoradosCount,
              totalAtivas: propostasAtivasCount + editaisMonitoradosCount,
            },
            oportunidadesDestaque: oportunidadesDestaque
              .map((ed: any) => {
                const objLower = String(ed.object || ed.objeto || '').toLowerCase();
                const matches = termosBusca.filter((t: string) => objLower.includes(t.toLowerCase())).length;
                const score = Math.min(98, 72 + matches * 8);
                return { ...ed, compatibilidadePercentual: score, _matches: matches };
              })
              .sort((a: any, b: any) => b._matches - a._matches)
              .slice(0, 4),
            proximosPrazos,
            prazosVencidosCount,
            documentosAtencao,
          };
        },
      );

      return res.json({
        success: true,
        data: metricsData,
      });
    } catch (error) {
      console.error('[DashboardController] Erro ao carregar métricas:', error);
      return res.status(500).json({ success: false, message: 'Erro interno no servidor.' });
    }
  }
}
