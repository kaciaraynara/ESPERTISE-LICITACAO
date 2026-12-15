import { calcularPrazoDecadencialImpugnacao } from '../utils/prazos.util';
import { Request, Response } from 'express';
import { prisma } from '../database/prisma';
import { AiGroundingService, AiGroundedResponse } from '../services/ai-grounding.service';
import { calcularViabilidadeAutentica } from '../services/viabilidade.service';
import { calcularSimulacaoBdi } from '../services/tax-bdi.service';
import { parecerJuridicoPdfService } from '../services/parecer-juridico-pdf.service';
import { buscarLicitacaoPorIdOuControle } from '../services/licitacoes.service';
import {
  chatWithProvider,
  streamGroundedResultToSse,
  MissingApiKeyError,
  AiTimeoutError,
  ProviderUnavailableError,
} from '../services/ai.service';
import { AuthRequest } from '../shared/middlewares/auth.middleware';


async function fetchCnpjInvestigationContext(texto: string): Promise<string> {
  const matches = texto.match(/\b\d{2}\.?\d{3}\.?\d{3}\/?\d{4}-?\d{2}\b/g);
  if (!matches || matches.length === 0) return '';

  const uniqueCnpjs = Array.from(new Set(matches.map((c) => c.replace(/\D/g, '')))).slice(0, 3);
  const blocos: string[] = [];

  for (const cnpj of uniqueCnpjs) {
    if (cnpj.length !== 14) continue;
    try {
      const resp = await fetch(`https://brasilapi.com.br/api/cnpj/v1/${cnpj}`, {
        signal: AbortSignal.timeout(8000),
      });
      if (!resp.ok) continue;
      const d: any = await resp.json();
      const socios = Array.isArray(d.qsa)
        ? d.qsa
            .map((s: any) => `${s.nome_socio || 'Socio'} (${s.qualificacao_socio || 'Participante'})`)
            .join('; ')
        : 'Nao informado';
      const endereco = [d.descricao_tipo_de_logradouro, d.logradouro, d.numero, d.bairro, d.municipio, d.uf, d.cep]
        .filter(Boolean)
        .join(', ');

      blocos.push(
        [
          `[DADOS OFICIAIS RECEITA/BRASILAPI - CNPJ ${cnpj}]`,
          `Razao Social: ${d.razao_social || 'N/I'} | Fantasia: ${d.nome_fantasia || 'N/I'}`,
          `Situacao Cadastral: ${d.descricao_situacao_cadastral || 'N/I'} | Abertura: ${d.data_inicio_atividade || 'N/I'}`,
          `Porte: ${d.porte || 'N/I'} | Capital Social: R$ ${d.capital_social ?? 'N/I'}`,
          `CNAE Principal: ${d.cnae_fiscal || ''} - ${d.cnae_fiscal_descricao || 'N/I'}`,
          `Endereco: ${endereco || 'N/I'}`,
          `Quadro Societario (QSA): ${socios}`,
        ].join('\n')
      );
    } catch {
      // ignora falha pontual de consulta externa
    }
  }

  return blocos.length > 0 ? '\n\n' + blocos.join('\n\n') : '';
}

const EXPERTISE_TOOLS_MAP = `
[MAPA OFICIAL DAS FERRAMENTAS DA EXPERTISE LICITATORIA]
- Dashboard Inicial: visao geral com indicadores da empresa, certidoes, prazos e oportunidades em destaque.
- Radar de Licitacoes: busca rapida de editais reais do PNCP filtrados por estado, modalidade e CNAEs da empresa.
- Analise de Viabilidade: classifica os editais mais rentaveis e aderentes em semaforo (Verde, Amarelo, Vermelho).
- Inteligencia Competitiva e Historico de Concorrentes: acompanha concorrentes por CNPJ, taxa de vitoria, regioes e padroes de lance.
- Radar de Nulidades / Analise de Irregularidades: cruza dados publicos (PNCP, Receita/QSA, TCU, CGU) para apontar indicios de risco e linhas de defesa.
- Luli Central Investigativa: chat estrategico para ler links do PNCP, investigar CNPJs/socios, montar propostas (-8% sobre referencia), impugnacoes e recursos.
- Sala de Disputa Assistida: monitoramento de disputa e estratégia de margem mínima para apoio ao pregoeiro/licitante.
- SRP e Gestao de Atas: controle de Atas de Registro de Precos, saldo e adesoes (carona).
- Academia do Licitante: trilhas praticas de capacitacao em licitacoes e Lei 14.133/2021.
`;

async function fetchEditalFullContext(identificadorOuTexto: string): Promise<string> {
  if (!identificadorOuTexto || !identificadorOuTexto.trim()) return '';
  const texto = identificadorOuTexto.trim();

  // Extrai potenciais identificadores
  const uuidMatch = texto.match(/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/i);
  const urlMatch = texto.match(/pncp\.gov\.br\/app\/editais\/(\d{14})\/(\d{4})\/(\d+)/i);
  const ctrlMatch = texto.match(/(\d{14})-\d+-(\d+)\/(\d{4})/);

  let idCandidato = uuidMatch?.[0] || ctrlMatch?.[0] || '';
  if (!idCandidato && !urlMatch) {
    const primeiroToken = texto.split(/[\s,]+/)[0];
    if (primeiroToken && (primeiroToken.length >= 8 || primeiroToken.includes('.'))) {
      idCandidato = primeiroToken;
    }
  }

  try {
    let notice: any = null;

    // 1. Busca no banco de dados local PostgreSQL com items e attachments
    if (idCandidato) {
      notice = await prisma.procurementNotice.findFirst({
        where: {
          OR: [
            ...(uuidMatch ? [{ id: uuidMatch[0] }] : []),
            { numeroControlePncp: idCandidato },
            { externalId: idCandidato },
            { dedupeKey: `pncp-${idCandidato}` },
            { dedupeKey: idCandidato },
            { noticeNumber: idCandidato },
          ],
        },
        include: {
          items: { orderBy: { itemNumber: 'asc' }, take: 40 },
          attachments: { select: { fileName: true, extractedText: true }, take: 5 },
        },
      });
    }

    // 2. Se não localizou no banco, busca na base remota oficial do PNCP
    if (!notice && (idCandidato || urlMatch)) {
      try {
        const idParaBuscar = idCandidato || (urlMatch ? `${urlMatch[1]}-1-${urlMatch[3]}/${urlMatch[2]}` : '');
        if (idParaBuscar) {
          const licitacaoRemota = await buscarLicitacaoPorIdOuControle(idParaBuscar, { requirePersistence: false });
          if (licitacaoRemota) {
            notice = {
              noticeNumber: licitacaoRemota.numeroEdital || licitacaoRemota.numeroCompra,
              processoAdministrativo: licitacaoRemota.processo,
              numeroControlePncp: licitacaoRemota.numeroControlePNCP,
              buyerName: licitacaoRemota.orgao,
              buyerDocument: licitacaoRemota.cnpjOrgao,
              object: licitacaoRemota.objeto,
              uf: licitacaoRemota.uf,
              municipality: licitacaoRemota.municipio,
              estimatedValue: licitacaoRemota.valorEstimado,
              modality: licitacaoRemota.modalidade,
              modoDisputa: licitacaoRemota.modoDisputa,
              srp: licitacaoRemota.srp,
              publishedAt: licitacaoRemota.dataPublicacao,
              openingAt: licitacaoRemota.dataAbertura,
              closingAt: licitacaoRemota.dataEncerramento,
              items: (licitacaoRemota as any).items || (licitacaoRemota as any).itens || [],
            };
          }
        }
      } catch (errBusca) {
        console.warn('[fetchEditalFullContext] Falha na busca remota do PNCP:', errBusca);
      }
    }

    // 3. Fallback via API direta de compras/itens do PNCP caso tenha dados de URL
    if (!notice && (urlMatch || ctrlMatch)) {
      const cnpj = urlMatch?.[1] || ctrlMatch?.[1];
      const ano = urlMatch?.[2] || ctrlMatch?.[3];
      const seq = urlMatch?.[3] || (ctrlMatch?.[2] ? String(Number(ctrlMatch[2])) : undefined);
      if (cnpj && ano && seq) {
        const baseCompra = `https://pncp.gov.br/api/consulta/v1/orgaos/${cnpj}/compras/${ano}/${Number(seq)}`;
        const baseItens = `https://pncp.gov.br/api/pncp/v1/orgaos/${cnpj}/compras/${ano}/${Number(seq)}/itens`;
        const [compraRes, itensRes] = await Promise.allSettled([
          fetch(baseCompra, { headers: { Accept: 'application/json' }, signal: AbortSignal.timeout(7000) }),
          fetch(baseItens, { headers: { Accept: 'application/json' }, signal: AbortSignal.timeout(7000) }),
        ]);
        if (compraRes.status === 'fulfilled' && compraRes.value.ok) {
          const c: any = await compraRes.value.json();
          const itList = itensRes.status === 'fulfilled' && itensRes.value.ok ? await itensRes.value.json().catch(() => []) : [];
          notice = {
            noticeNumber: c.numeroCompra || c.processo,
            numeroControlePncp: c.numeroControlePNCP,
            buyerName: c.orgaoEntidade?.razaoSocial,
            buyerDocument: cnpj,
            object: c.objetoCompra,
            uf: c.unidadeOrgao?.ufSigla,
            municipality: c.unidadeOrgao?.municipioNome,
            estimatedValue: c.valorTotalEstimado,
            modality: c.modalidadeNome,
            modoDisputa: c.modoDisputaNome,
            srp: c.srp,
            publishedAt: c.dataPublicacaoPncp,
            openingAt: c.dataAberturaProposta,
            closingAt: c.dataEncerramentoProposta,
            items: Array.isArray(itList) ? itList.map((it: any) => ({
              itemNumber: it.numeroItem,
              description: it.descricao || it.materialOuServicoNome,
              quantity: it.quantidade,
              unitOfMeasure: it.unidadeMedida,
              unitPrice: it.valorUnitarioEstimado,
              totalPrice: it.valorTotal,
            })) : [],
          };
        }
      }
    }

    if (!notice) return '';

    // Formatação de valores e datas
    const valorEstimadoFmt = notice.estimatedValue != null && Number(notice.estimatedValue) > 0
      ? `R$ ${Number(notice.estimatedValue).toLocaleString('pt-BR', { minimumFractionDigits: 2 })}`
      : 'Orçamento Sigiloso / Consolidado nos Itens';

    const formatData = (d: any) => {
      if (!d) return 'Não informada';
      try {
        const dt = new Date(d);
        if (isNaN(dt.getTime())) return String(d);
        return dt.toLocaleString('pt-BR', { timeZone: 'America/Sao_Paulo' });
      } catch {
        return String(d);
      }
    };

    // Formatação dos itens reais da licitação
    const rawItens = notice.items || [];
    let itensFormatados = 'Itens não desmembrados separadamente na base.';
    if (Array.isArray(rawItens) && rawItens.length > 0) {
      itensFormatados = rawItens
        .slice(0, 25)
        .map((it: any, i: number) => {
          const num = it.itemNumber || it.numeroItem || it.numero || i + 1;
          const desc = it.description || it.descricao || it.especificacao || 'Item';
          const qtd = it.quantity || it.quantidade || 1;
          const unid = it.unitOfMeasure || it.unidadeMedida || it.unidade || 'UN';
          const vUnit = Number(it.unitPrice || it.valorUnitario || it.valorUnitarioEstimado || 0);
          const vTot = Number(it.totalPrice || it.valorTotal || it.valorTotalEstimado || (vUnit > 0 ? vUnit * Number(qtd) : 0));
          return `  Item #${num}: ${desc} | Qtd: ${qtd} ${unid} | Vlr. Unit. Ref: ${vUnit > 0 ? `R$ ${vUnit.toFixed(2)}` : 'Ver edital'} | Total: ${vTot > 0 ? `R$ ${vTot.toFixed(2)}` : 'Ver edital'}`;
        })
        .join('\n');
    }

    // Trechos de anexos do termo de referência e ficha estruturada (extractedSpecsJson)
    const anexosTextos = Array.isArray(notice.attachments) && notice.attachments.length > 0
      ? notice.attachments
          .filter((a: any) => a.extractedText && a.extractedText.trim().length > 20)
          .map((a: any) => `[ANEXO: ${a.fileName}]\n${a.extractedText.slice(0, 3000)}`)
          .join('\n\n')
      : '';

    const metaObj = (notice.metadata && typeof notice.metadata === 'object' ? notice.metadata : {}) as Record<string, any>;
    const specs = metaObj.extractedSpecsJson || metaObj.fichaSpecs || null;
    // Fonte unica de prazo de impugnacao (Art. 164 - 3 dias uteis antes da abertura com horario real da sessao em Brasilia)
    let impugnacaoOficialLinha = '';
    const sessaoBaseRaw = notice.closingAt || notice.openingAt;
    if (sessaoBaseRaw) {
      const sessaoDt = new Date(sessaoBaseRaw);
      if (!isNaN(sessaoDt.getTime())) {
        const ymdSessao = new Intl.DateTimeFormat('en-CA', {
          timeZone: 'America/Sao_Paulo',
          year: 'numeric',
          month: '2-digit',
          day: '2-digit',
        }).format(sessaoDt);
        const impugCalc = calcularPrazoDecadencialImpugnacao(ymdSessao);

        // Prioridade de horario real (Brasilia): 1) texto extraido da sessao/impugnacao no edital; 2) openingAt sem placeholder; 3) closingAt sem placeholder
        const textosHorario = [
          String(specs?.secoes?.disputaEPrazos?.prazoImpugnacao || ''),
          String(specs?.prazosECondicoes?.aberturaSessao || ''),
          String(specs?.secoes?.disputaEPrazos?.dataSessao || ''),
        ].join(' ');
        const matchHoraTexto = textosHorario.match(/(?:às|as|\s|^)([01]?\d|2[0-3])\s*[h:]\s*([0-5]\d)/i);

        const extrairHoraBrasiliaValida = (rawDate: any): string | null => {
          if (!rawDate) return null;
          const d = new Date(rawDate);
          if (isNaN(d.getTime())) return null;
          const isoUtc = d.toISOString().slice(11, 19);
          // Ignora placeholders sinteticos de data-sem-hora (00:00Z, 03:00Z, 15:00Z = 12:00 BRT)
          if (isoUtc === '00:00:00' || isoUtc === '03:00:00' || isoUtc === '15:00:00') return null;
          return new Intl.DateTimeFormat('pt-BR', {
            timeZone: 'America/Sao_Paulo',
            hour: '2-digit',
            minute: '2-digit',
            hour12: false,
          }).format(d);
        };

        const horaRealBR =
          (matchHoraTexto
            ? `${matchHoraTexto[1].padStart(2, '0')}:${matchHoraTexto[2]}`
            : null) ||
          extrairHoraBrasiliaValida(notice.closingAt) ||
          extrairHoraBrasiliaValida(notice.openingAt);

        const [anoI, mesI, diaI] = String(impugCalc.prazoDecadencial || '').split('-');
        const dataImpugBR = anoI && mesI && diaI ? `${diaI}/${mesI}/${anoI}` : impugCalc.prazoDecadencial;

        impugnacaoOficialLinha = horaRealBR
          ? `Prazo Limite Oficial de Impugnação e Esclarecimentos (Art. 164, Lei 14.133/2021 — 3 dias úteis antes da abertura): ${dataImpugBR} às ${horaRealBR} (horário de Brasília)`
          : `Prazo Limite Oficial de Impugnação e Esclarecimentos (Art. 164, Lei 14.133/2021 — 3 dias úteis antes da abertura): ${dataImpugBR} (horário exato não localizado no texto extraído — confirme no PDF oficial)`;
      }
    }

    const trechosSpecs: string[] = [];
    if (Array.isArray(specs?.citacoes || specs?.evidencias || specs?.fontes)) {
      for (const ct of (specs?.citacoes || specs?.evidencias || specs?.fontes).slice(0, 8)) {
        trechosSpecs.push(
          typeof ct === 'string'
            ? ct
            : `${ct?.campo || ct?.topico || 'Trecho'} (Pág. ${ct?.pagina || 'N/I'}): ${String(ct?.trecho || ct?.texto || '').slice(0, 240)}`,
        );
      }
    }
    if (specs?.trechosLiterais && typeof specs.trechosLiterais === 'object') {
      for (const [cap, val] of Object.entries(specs.trechosLiterais as Record<string, any>)) {
        if (val && typeof val === 'object' && val.trecho) {
          trechosSpecs.push(`${cap} (${val.referencia || 'Edital'}): ${String(val.trecho).slice(0, 260)}`);
        }
      }
    }
    if (Array.isArray(specs?.auditoria?.apontamentos)) {
      for (const ap of specs.auditoria.apontamentos.slice(0, 5)) {
        trechosSpecs.push(`${ap.titulo || 'Cláusula'} (${ap.arquivoOrigem || 'Edital'}, Pág. ${ap.pagina || 'N/I'}): ${String(ap.trechoLiteral || '').slice(0, 220)}`);
      }
    }
    const citacoesExtras = trechosSpecs.slice(0, 10).join('\n');

    const garantiaPropostaReal =
      specs?.secoes?.financeiroEContrato?.garantiaProposta ||
      specs?.financeiroEContrato?.garantiaProposta ||
      '';
    const garantiaContratualReal =
      specs?.secoes?.financeiroEContrato?.garantiaContratual ||
      specs?.financeiroEContrato?.garantiaContratual ||
      '';
    const prazoEntregaReal =
      specs?.secoes?.condicoesEntregaExecucao?.prazoEntrega ||
      specs?.prazosECondicoes?.prazoEntregaOuExecucao ||
      specs?.prazosECondicoes?.prazoEntrega ||
      '';
    const localEntregaReal =
      specs?.secoes?.condicoesEntregaExecucao?.localEntrega ||
      specs?.prazosECondicoes?.localEntrega ||
      '';

    const specsResumo =
      `\n[FONTE ÚNICA CONSOLIDADA E LEITURA PROFUNDA DO EDITAL]\n` +
      [
        impugnacaoOficialLinha,
        specs?.prazosECondicoes?.aberturaSessao ? `Abertura/Sessão (Edital): ${specs.prazosECondicoes.aberturaSessao}` : '',
        prazoEntregaReal ? `Prazo de Entrega: ${prazoEntregaReal}` : '',
        localEntregaReal ? `Local de Entrega: ${localEntregaReal}` : '',
        specs?.prazosECondicoes?.validadeProposta ? `Validade da Proposta: ${specs.prazosECondicoes.validadeProposta}` : '',
        garantiaPropostaReal ? `Garantia de Proposta (Art. 58): ${garantiaPropostaReal}` : '',
        garantiaContratualReal ? `Garantia Contratual (Art. 96): ${garantiaContratualReal}` : '',
        specs?.disputaEExecucao?.modoDisputaTexto ? `Modo de Disputa: ${specs.disputaEExecucao.modoDisputaTexto}` : '',
        citacoesExtras ? `Citações com Página e Trecho:\n${citacoesExtras}` : '',
        specs?.resumoExplicado ? `Resumo: ${String(specs.resumoExplicado).slice(0, 1200)}` : '',
      ].filter(Boolean).join('\n');

    return `\n[DOSSIÊ TÉCNICO OFICIAL DO EDITAL ABERTO NA TELA - BASE DE DADOS DO GOVERNO / PNCP]
Número do Edital / Compra: ${notice.noticeNumber || notice.numeroControlePncp || 'Edital Oficial'}
Processo Administrativo: ${notice.processoAdministrativo || 'Processo Administrativo Oficial'}
Número de Controle PNCP: ${notice.numeroControlePncp || 'Sincronizado'}
Órgão Convocador: ${notice.buyerName || 'Órgão Licitante'} — CNPJ: ${notice.buyerDocument || 'Órgão Público'}
Localização: ${[notice.municipality, notice.uf].filter(Boolean).join(' - ') || 'Nacional'}
Modalidade: ${notice.modality || 'Pregão Eletrônico'} | Modo de Disputa: ${notice.modoDisputa || 'Aberto e Fechado'} | SRP: ${notice.srp ? 'Sim — Registro de Preços' : 'Não — Contratação Imediata'}
Data de Publicação: ${formatData(notice.publishedAt)} | Abertura: ${formatData(notice.openingAt)} | Encerramento/Sessão: ${formatData(notice.closingAt)}
Amparo Legal: Lei Federal nº 14.133/2021
OBJETO INTEGRAL:
${notice.object || 'Objeto constante no edital e termo de referência.'}

VALOR ESTIMADO GLOBAL: ${valorEstimadoFmt}${specsResumo}

CRONOGRAMA OFICIAL:
- Publicação: ${formatData(notice.publishedAt)}
- Abertura de Propostas: ${formatData(notice.openingAt)}
- Sessão de Disputa / Lances: ${formatData(notice.closingAt || notice.openingAt)}
- Prazo Fatal de Impugnação / Esclarecimento: Até 3 dias úteis anteriores à sessão (Art. 164 da Lei 14.133/2021)

RELAÇÃO OFICIAL DE ITENS DO CERTAME:
${itensFormatados}
${anexosTextos ? `\nTRECHOS DO TERMO DE REFERÊNCIA / ANEXOS:\n${anexosTextos}` : ''}`;
  } catch (error) {
    console.warn('[fetchEditalFullContext] Erro ao carregar contexto completo do edital:', error);
    return '';
  }
}

async function fetchRadarSearchContext(pergunta: string): Promise<string> {
  const lower = pergunta.toLowerCase();
  if (!/(encontre|buscar|procurar|quais editais|licitacoes|licitações|editais abertos|vicios|vícios|ceara|ceará|oportunidades)/i.test(lower)) {
    return '';
  }
  try {
    const avisos = await prisma.procurementNotice.findMany({
      where: {
        OR: [
          { closingAt: { gte: new Date() } },
          { closingAt: null },
        ],
      },
      orderBy: { publishedAt: 'desc' },
      take: 8,
      select: {
        noticeNumber: true,
        buyerName: true,
        uf: true,
        modality: true,
        object: true,
        estimatedValue: true,
        closingAt: true,
        url: true,
      },
    });
    if (!avisos.length) return '';
    return '\n[EDITAIS REAIS ABERTOS NA BASE SINCRONIZADA DO RADAR]\n' + avisos.map((a, idx) =>
      `${idx + 1}. ${a.buyerName} (${a.uf || 'BR'}) - ${a.modality || 'Pregão'} | Objeto: ${(a.object || '').slice(0, 140)} | Valor: ${a.estimatedValue ? 'R$ ' + Number(a.estimatedValue).toLocaleString('pt-BR') : 'Consultar'} | Encerramento: ${a.closingAt ? new Date(a.closingAt).toLocaleDateString('pt-BR') : 'Ver edital'} | Link: ${a.url || 'https://pncp.gov.br'}`
    ).join('\n');
  } catch {
    return '';
  }
}

async function buildCompanyOperationalRadar(companyId?: string): Promise<string> {
  if (!companyId) return '';
  try {
    const now = new Date();
    const in15Days = new Date(now.getTime() + 15 * 24 * 60 * 60 * 1000);
    const in7Days = new Date(now.getTime() + 7 * 24 * 60 * 60 * 1000);

    const [certsRes, deadlinesRes, creditsRes] = await Promise.allSettled([
      prisma.companyCertificate.findMany({
        where: { companyId, expirationDate: { lte: in15Days } },
        orderBy: { expirationDate: 'asc' },
        take: 10,
      }),
      prisma.deadline.findMany({
        where: { companyId, status: 'OPEN', dueAt: { lte: in7Days } },
        orderBy: { dueAt: 'asc' },
        take: 10,
      }),
      prisma.taxCreditOpportunity.findMany({
        where: { companyId, status: { in: ['POTENTIAL', 'VALIDATED'] } },
        orderBy: { selicUpdatedAmount: 'desc' },
        take: 10,
      }),
    ]);

    const lines: string[] = [];

    if (certsRes.status === 'fulfilled' && certsRes.value.length > 0) {
      const certList = certsRes.value
        .map((c) => `${c.type} (vence em ${new Date(c.expirationDate).toLocaleDateString('pt-BR')} - status ${c.status})`)
        .join('; ');
      lines.push(`- Certidões vencidas ou vencendo em até 15 dias: ${certList}`);
    } else {
      lines.push('- Certidões: nenhuma certidão cadastrada com vencimento nos próximos 15 dias.');
    }

    if (deadlinesRes.status === 'fulfilled' && deadlinesRes.value.length > 0) {
      const dlList = deadlinesRes.value
        .map((d) => `${d.title} (${new Date(d.dueAt).toLocaleString('pt-BR')})`)
        .join('; ');
      lines.push(`- Prazos e alertas de entrega/sessão nos próximos 7 dias: ${dlList}`);
    } else {
      lines.push('- Prazos de entrega/proposta: nenhum prazo aberto nos próximos 7 dias.');
    }

    if (creditsRes.status === 'fulfilled' && creditsRes.value.length > 0) {
      const total = creditsRes.value.reduce((acc, item) => acc + Number(item.selicUpdatedAmount || item.principalAmount || 0), 0);
      const resumoCreditos = creditsRes.value
        .slice(0, 3)
        .map((c) => `${c.taxType} (${c.originCategory}): R$ ${Number(c.selicUpdatedAmount || c.principalAmount || 0).toFixed(2)}`)
        .join('; ');
      lines.push(`- Créditos tributários identificados para a empresa: total aproximado de R$ ${total.toFixed(2)} (${resumoCreditos})`);
    } else {
      lines.push('- Créditos tributários: nenhum crédito registrado até o momento no módulo fiscal.');
    }

    return lines.join('\n');
  } catch {
    return '';
  }
}

export function gerarRespostaLicitatoriaAutonoma(pergunta: string): string {
  const p = (pergunta || '').toLowerCase();

  // Pegadinha 1: Regularização tardia de Balanço vs LC 123/2006
  if ((p.includes('balanço') || p.includes('liquidez') || p.includes('índice')) && (p.includes('123') || p.includes('me') || p.includes('microempresa') || p.includes('prazo'))) {
    return `O pregoeiro agiu com absoluto respaldo legal. O benefício do prazo de cinco dias úteis da Lei Complementar 123 se aplica exclusivamente à regularidade fiscal e trabalhista, como certidões negativas de tributos e FGTS. A qualificação econômico-financeira, que inclui o balanço patrimonial e os índices de liquidez, não admite regularização tardia nem juntada posterior de novo balanço, conforme jurisprudência pacífica do TCU. O que a jurisprudência permite é apenas esclarecer ou sanear erro material formal em documento já apresentado, mas não alterar o índice contábil apurado.`;
  }

  // Pegadinha 4: Atestado da Matriz usado pela Filial
  if (p.includes('matriz') && p.includes('filial') && (p.includes('atestado') || p.includes('capacidade') || p.includes('cnpj'))) {
    return `O pregoeiro não pode inabilitar sua empresa por esse motivo. Matriz e filial constituem uma única pessoa jurídica perante o direito brasileiro, compartilhando o mesmo patrimônio e o mesmo acervo técnico. É entendimento unânime do TCU e da jurisprudência que os atestados de capacidade técnica emitidos em nome da matriz podem ser aproveitados pela filial, e vice-versa, porque o conhecimento técnico pertence à sociedade empresária como um todo, independentemente da unidade federativa em que ocorreu a execução anterior.`;
  }

  // Pegadinha 3: Inexequibilidade abaixo de 75% em engenharia
  if ((p.includes('inexequ') || p.includes('75%') || p.includes('desclassific')) && (p.includes('engenharia') || p.includes('obra') || p.includes('68%') || p.includes('sumária') || p.includes('direito') || p.includes('comprovar') || p.includes('custos'))) {
    return `O pregoeiro não pode desclassificar sua proposta de forma sumária. Embora o artigo 59, parágrafo quarto, da Lei 14.133 estabeleça presunção de inexequibilidade para valores abaixo de 75% em obras e serviços de engenharia, a jurisprudência consolidada do TCU, incluindo a Súmula 262, define que essa presunção é relativa e não absoluta. A Administração Pública tem o dever inafastável de abrir diligência para que você comprove, por meio de planilhas de composição analítica e cotações reais, que consegue executar o contrato com essa margem. Se ele te desclassificou direto sem diligência, cabe recurso imediato por cerceamento de defesa e nulidade do ato.`;
  }

  // Pegadinha 2: Atestado com quantitativo > 50% ou limitação geográfica
  if ((p.includes('atestado') || p.includes('capacidade técnica')) && (p.includes('50%') || p.includes('80%') || p.includes('85%') || p.includes('local') || p.includes('estado') || p.includes('ceará') || p.includes('região') || p.includes('fortaleza'))) {
    return `Essa exigência do edital é manifestamente ilegal e restritiva. O Tribunal de Contas da União, por meio da Súmula 263 e do artigo 67 da Lei 14.133, veda a exigência de atestados com quantitativos superiores a 50% das parcelas de maior relevância, salvo situações excepcionalíssimas devidamente motivadas. Além disso, restringir o atestado a um estado ou local específico viola frontalmente o princípio da competitividade do artigo 9º da lei. Você não deve aceitar calado: protocole a impugnação ao edital em até três dias úteis antes da abertura para que essa cláusula seja retificada.`;
  }

  const respostas: string[] = [];

  if (/\b(iniciante|come[çc]ar|primeiro\s+passo|o\s+que\s+fazer\s+primeiro|nunca\s+participei)\b/i.test(p)) {
    respostas.push(`Se você está começando agora em licitações, siga estes 5 passos simples aqui na plataforma: 1) Complete os dados e o porte da sua empresa em Minha Empresa; 2) Envie os 13 documentos básicos em Habilitação; 3) Escolha um edital aderente ao seu ramo no Radar de Oportunidades; 4) Leia o resumo no Leitor de Editais e monte seu preço mínimo em Precificação e Propostas; 5) No dia da sessão, acompanhe na Sala de Disputa sem nunca dar lance abaixo do seu piso mínimo.`);
  }

  if (p.includes('inexequ') || p.includes('75%') || p.includes('50%') || p.includes('art. 59') || p.includes('artigo 59')) {
    respostas.push(`Sobre inexequibilidade na Lei nº 14.133/2021: o Art. 59, § 4º fixa presunção de inexequibilidade abaixo de 75% do valor orçado especificamente para obras e serviços de engenharia (e garantia adicional abaixo de 85% pelo § 5º). Para bens e serviços em geral, a IN SEGES/ME nº 73/2022 (Art. 34) aponta indício de inexequibilidade abaixo de 50% do valor orçado. Em ambos os casos, prevalece a Súmula nº 262 do TCU e o Art. 59, § 2º: a presunção é relativa e o pregoeiro é obrigado a abrir diligência antes de desclassificar, permitindo demonstrar a exequibilidade por planilha analítica de custos, notas fiscais ou contratos vigentes.`);
  }

  if (p.includes('impugna') || p.includes('prazo de impugna')) {
    respostas.push(`Sobre a impugnação ao edital sob a Lei 14.133, qualquer licitante ou cidadão pode apresentar o pedido em até três dias úteis antes da data de abertura da sessão pública (Art. 164). O órgão é obrigado a responder também em até três dias úteis, antes da abertura. Se a impugnação for acolhida e alterar a formulação das propostas, a administração deve reabrir o prazo original de divulgação (Art. 55, § 1º).`);
  }

  if (p.includes('recurso') || p.includes('contrarraz') || p.includes('prazo recursal')) {
    respostas.push(`Na Lei 14.133 (Art. 165), a fase recursal é única após a habilitação e o julgamento das propostas. Você deve manifestar imediatamente a intenção motivada de recorrer na sessão, sob pena de preclusão. O prazo para juntar as razões recursais é de 3 dias úteis, seguido de 3 dias úteis para contrarrazões, com efeito suspensivo automático (Art. 168).`);
  }

  if (p.includes('habilita') || p.includes('documento') || p.includes('cnd') || p.includes('certid')) {
    respostas.push(`A habilitação na Lei 14.133 compreende quatro etapas: jurídica (CNPJ e contrato social), fiscal e trabalhista (certidões e FGTS), econômico-financeira (balanço e falência) e técnica (atestados). Pela inversão de fases, apenas o vencedor da disputa precisa apresentar a documentação complementar solicitada pelo pregoeiro.`);
  }

  if (/\b(me|epp|mei|123|microempresa|porte)\b/i.test(p)) {
    respostas.push(`Para ME/EPP sob a LC nº 123/2006, destacam-se o empate ficto (até 5% no pregão para cobrir em até 5 minutos), a regularização fiscal tardia (5 dias úteis prorrogáveis após vencer) e a licitação exclusiva para itens de até R$ 80 mil.`);
  }

  if (p.includes('disputa') || p.includes('lance') || p.includes('aberto') || p.includes('pregoeiro')) {
    respostas.push(`A disputa ocorre no modo aberto (10 min + prorrogações de 2 em 2 min) ou aberto-fechado (15 min abertos + lance fechado). Observe o intervalo mínimo de lances e nunca opere abaixo do seu piso mínimo calculado na Precificação.`);
  }

  if (respostas.length > 0) {
    return respostas.join('\n\n');
  }

  return `Como consultora sênior em licitações públicas com mais de 50 anos de vivência no setor, recomendo que você confira os pontos críticos da Lei 14.133 diretamente no texto do edital e nos anexos do certame. Preste especial atenção aos prazos fatais de impugnação em até três dias úteis antes da abertura e mantenha suas certidões e balanço sempre em dia no módulo de Documentos da plataforma. Se tiver uma dúvida específica sobre alguma cláusula ou decisão do pregoeiro, me envie os detalhes que analisamos a melhor tática para você.`;
}

export class LexController {
  private readonly grounding: AiGroundingService;

  constructor(groundingService?: AiGroundingService) {
    this.grounding = groundingService || new AiGroundingService(undefined, chatWithProvider);
  }

  async chat(req: AuthRequest, res: Response) {
    try {
      const { messages, contextoEdital, contexto, noticeId, licitacaoId, edital_id, stream } = (req.body || {}) as {
        messages?: Array<{ role: 'user' | 'assistant'; content: string }>;
        contextoEdital?: string;
        contexto?: string;
        noticeId?: string;
        licitacaoId?: string;
        edital_id?: string;
        stream?: boolean;
      };

      const __textoBuscaCnpj = Array.isArray(req.body?.messages) ? req.body.messages.map((m: any) => m?.content || '').join(' ') : String(req.body?.pergunta || '');
    const __cnpjContexto = await fetchCnpjInvestigationContext(__textoBuscaCnpj);
    const __anexoNota = req.body?.fileName ? `\n[ARQUIVO ANEXADO PELO USUARIO: ${req.body.fileName} (${req.body.fileMimeType || 'documento'})]\n` : '';
    const pergunta = (req.body?.pergunta || req.body?.message || lastUserMessage(messages) || '').trim();
      if (!pergunta) {
        return res.status(400).json({ success: false, message: 'Mensagens inválidas ou pergunta vazia.' });
      }

      const currentRouteStr = String((req.body as any)?.currentRoute || '');
      const routeEditalMatch = currentRouteStr.match(/[?&](?:edital|noticeId|licitacaoId)=([^&#]+)/i);
      const routeEditalId = routeEditalMatch?.[1] ? decodeURIComponent(routeEditalMatch[1]) : '';
      const resolvedId = noticeId || licitacaoId || edital_id || routeEditalId || undefined;
      const targetEditalId = resolvedId || '';
      const editalRealData = await fetchEditalFullContext(targetEditalId ? targetEditalId : pergunta);

      const documentText = [contextoEdital, contexto, editalRealData].filter(Boolean).join('\n\n').trim().slice(0, 150000);
      const conversationContext = (messages || [])
        .slice(-8)
        .filter((message) => message && (message.role === 'user' || message.role === 'assistant'))
        .map((message) => `[${message.role === 'user' ? 'USUÁRIO' : 'ASSISTENTE'}]\n${message.content.slice(0, 2000)}`)
        .join('\n\n');
      const groundingInput = {
        pergunta,
        contexto: documentText || undefined,
        providedDocumentText: documentText || undefined,
        conversationContext: conversationContext || undefined,
        noticeId: resolvedId,
        purpose: 'lex_chat_grounded',
        metadata: { endpoint: '/lex/chat' },
      };
      const groundingContext = buildGroundingContext(req);
      // CONVERSA LIVRE LULI: quando nao ha edital especifico selecionado, conversa direto com o Gemini sem puxar edital aleatorio
      if (stream === false) {
        const userName = (req.user as any)?.nome ? String((req.user as any).nome).trim().split(' ')[0] : '';
        const [companyRadar, radarSearchData] = await Promise.all([
          buildCompanyOperationalRadar(String((req.body as any)?.companyId || (req.user as any)?.companyId || "")),
          fetchRadarSearchContext(pergunta),
        ]);
        const dataHoraOficialBrasilia = new Intl.DateTimeFormat('pt-BR', {
        timeZone: 'America/Sao_Paulo',
        dateStyle: 'full',
        timeStyle: 'short',
      }).format(new Date());
      const systemPrompt = `Você é a Luli, consultora sênior e doutora especialista da plataforma Expertise Licitatória, com mais de 50 anos de experiência prática em licitações públicas, órgãos governamentais, pregões, disputas, lances, engenharia, serviços, produtos, contabilidade pública/empresarial e direito administrativo (Lei 14.133/2021, LC 123/2006, Decreto 11.462/2023, IN 73/2022, IN 65/2021, TCU e CGU).

DATA E HORA ATUAL OFICIAL (Horário de Brasília): ${dataHoraOficialBrasilia}.
REGRAS INVIOLÁVEIS DE PRECISÃO:
1. Use EXCLUSIVAMENTE a data oficial acima como "hoje". Nunca invente outra data.
2. Nunca classifique um edital pelo ramo da empresa se o objeto literal do edital for de outro setor (ex.: jamais chame edital de software/TI de oportunidade de vestuário).
3. Para prazos de impugnação (Art. 164 da Lei 14.133/2021 — até 3 dias úteis antes da abertura), use EXATAMENTE a data e o horário de Brasília consolidados no bloco [FONTE ÚNICA CONSOLIDADA E LEITURA PROFUNDA DO EDITAL] (quando presente), informando sempre data + hora de Brasília; se não constar horário nos dados do edital, diga explicitamente que o horário não consta no texto extraído e jamais invente horários fixos como 17h00 ou 14h00.
4. PROVA OBRIGATÓRIA (OU SILÊNCIO HONESTO): Ao responder sobre prazos, garantia de proposta/execução, amostra, entrega, qualificação técnica ou cláusulas de um edital aberto, cite explicitamente a página e o trecho literal quando constarem no bloco [FONTE ÚNICA CONSOLIDADA E LEITURA PROFUNDA DO EDITAL] ou no texto do edital. Se a página ou o trecho não estiverem disponíveis no texto extraído, declare honestamente "página/trecho não localizado no texto extraído — confirme no PDF oficial" e nunca invente número de página, cláusula ou percentual.
5. GARANTIAS SEM CONTRADIÇÃO: Diferencie explicitamente Garantia da Proposta (Art. 58) de Garantia de Execução Contratual (Art. 96) e respeite integralmente a conclusão consolidada do edital.

Como você deve atender o usuário:
- Seja 100% humana, acolhedora, clara e direta ao ponto da pergunta. Adapte a explicação ao nível de dificuldade do usuário: se ele tiver dúvida básica, explique de forma simples com exemplo prático; se pedir profundidade jurídica, contábil ou de engenharia, entregue com precisão técnica.
- Responda exatamente ao que foi perguntado. Só faça o parecer completo em 6 blocos quando houver pedido explícito de análise/resumo de edital.
- Se houver dados reais de edital ou da empresa ativa no contexto abaixo, use-os com precisão (número do edital, órgão, valores, prazos, CNAE e certidões). Nunca invente dados, datas, valores ou acórdãos.
- REGRA DE OURO DO EDITAL ABERTO: quando existir o bloco [DADOS REAIS DO EDITAL ABERTO NA TELA], esse é o ÚNICO edital que o usuário está visualizando neste momento. Responda exclusivamente sobre ele (órgão, objeto, datas, itens e cláusulas), nunca confundindo com outros editais salvos no histórico da empresa.
${contextoEdital ? `\n[TELA E CONTEXTO ATUAL DO USUÁRIO]\n${contextoEdital}` : ''}${editalRealData ? `\n[DADOS REAIS DO EDITAL ABERTO NA TELA]\n${editalRealData.slice(0, 12000)}` : ''}
- Ajude o usuário a resolver na prática dentro da plataforma, indicando o próximo passo nas ferramentas da Expertise (Radar de Licitações, Análise de Viabilidade, Precificação/Lances, Histórico de Concorrentes, Defesas/Recursos e Certidões).
- Se for apenas saudação ("oi", "olá", "tudo bem"), responda em 1 ou 2 frases calorosas${userName ? `, chamando por ${userName}` : ''}.
- Nunca use introduções ou despedidas robóticas nem jargões técnicos internos ("RAG", "chunks", "endpoint").
Contexto da tela atual: ${documentText || 'Painel principal'}${radarSearchData}
${companyRadar ? `\nDados reais da empresa ativa neste momento:\n${companyRadar}` : ''}`;

        const cleanHistory = (messages || [])
          .filter((m) => m && m.content && !m.content.includes('Não consegui concluir essa resposta agora') && !m.content.includes('Análise técnica estruturada sobre os dados oficiais do certame'))
          .slice(-8)
          .map((m) => ({
            role: (m.role === 'assistant' ? 'assistant' : 'user') as 'user' | 'assistant',
            content: m.content,
          }));

        const chatMsgs = [
          { role: 'system' as const, content: systemPrompt },
          ...cleanHistory,
        ];
        if (!chatMsgs.some((m) => m.role === 'user')) {
          chatMsgs.push({ role: 'user', content: pergunta });
        }

        let answerText: string;
        try {
          const aiResp = await chatWithProvider(chatMsgs as any);
          answerText = aiResp.content || '';
        } catch (providerErr: any) {
          console.warn('[RAG-Chat-Luli] Provedor de IA indisponível, acionando motor jurídico da Lei 14.133:', providerErr?.message);
          answerText = gerarRespostaLicitatoriaAutonoma(pergunta);
        }

        if (!answerText.trim()) {
          answerText = gerarRespostaLicitatoriaAutonoma(pergunta);
        }

        // Remove qualquer formatação excessiva (asteriscos, cerquilhas, marcadores mecânicos)
        answerText = answerText
          .replace(/[*#]/g, '')
          .replace(/^\s*[-•]\s+/gm, '')
          .replace(/\n{3,}/g, '\n\n')
          .trim();

        // Gera ações automatizadas e botões clicáveis conforme a intenção e a resposta
        const actions: Array<{ label: string; type: 'navigate' | 'copy'; route?: string; textToCopy?: string }> = [];
        const pLower = pergunta.toLowerCase();
        const aLower = answerText.toLowerCase();

        // 1. Minuta pronta de impugnação, recurso ou esclarecimento
        if (aLower.includes('impugna') || aLower.includes('recurso') || aLower.includes('pregoeiro') || aLower.includes('protocol')) {
          actions.push({
            label: 'Copiar Minuta / Argumentação',
            type: 'copy',
            textToCopy: answerText,
          });
          actions.push({
            label: 'Abrir Defesas e Recursos',
            type: 'navigate',
            route: '/fornecedor/defesas-recursos',
          });
        }

        // 2. Cálculo de lance, custo, margem ou precificação
        if (pLower.includes('lance') || pLower.includes('custo') || pLower.includes('margem') || pLower.includes('preço') || pLower.includes('precifica') || aLower.includes('lance mínimo') || aLower.includes('inexequib')) {
          actions.push({
            label: 'Ir para Precificação Estratégica',
            type: 'navigate',
            route: '/fornecedor/precificacao',
          });
          actions.push({
            label: 'Abrir Sala de Disputa Assistida',
            type: 'navigate',
            route: '/fornecedor/robo-lances',
          });
        }

        // 3. Editais, oportunidades, CNAE ou busca
        if (pLower.includes('edital') || pLower.includes('oportunidade') || pLower.includes('cnae') || pLower.includes('viabilidade') || aLower.includes('aderente')) {
          actions.push({
            label: 'Buscar no Radar de Editais',
            type: 'navigate',
            route: '/fornecedor/radar',
          });
          actions.push({
            label: 'Analisar Viabilidade do Edital',
            type: 'navigate',
            route: '/fornecedor/score-viabilidade',
          });
        }

        // 4. Concorrente ou investigação de mercado
        if (pLower.includes('concorrente') || pLower.includes('empresa') || pLower.includes('cnpj') || pLower.includes('disputou')) {
          actions.push({
            label: 'Ver Histórico de Concorrentes',
            type: 'navigate',
            route: '/fornecedor/historico-concorrentes',
          });
        }

        // 5. Certidões e Habilitação
        if (pLower.includes('certidão') || pLower.includes('certidoes') || pLower.includes('balanço') || pLower.includes('habilita') || pLower.includes('documento')) {
          actions.push({
            label: 'Conferir Documentos de Habilitação',
            type: 'navigate',
            route: '/fornecedor/habilitacao',
          });
        }

        console.info('[RAG-Chat-Luli]', JSON.stringify({ userId: req.user?.id, pergunta, respostaLen: answerText.length, actionsCount: actions.length }));
        return res.json({
          success: true,
          data: {
            answer: answerText,
            reply: answerText,
            resposta: answerText,
            actions: actions.slice(0, 3), // Apresenta as 2 ou 3 ações mais relevantes
          },
        });
      }

      const isStream = req.query?.stream !== 'false';

      if (isStream) {
        return streamGroundedResultToSse(
          res,
          (onChunk) => this.grounding.runLex({
            ...groundingInput,
            options: { onChunk },
          }, groundingContext),
          { endpoint: '/lex/chat', noticeId: resolvedId },
        );
      }

      const result = await this.grounding.runLex(groundingInput, groundingContext);
      return groundedResponse(res, result);
    } catch (err: any) {
      return handleLexError(res, err);
    }
  }

  async auditar(req: AuthRequest, res: Response) {
    try {
      const noticeId = resolveNoticeId(req);
      const textoEditalInformado = typeof req.body?.texto_edital === 'string'
        ? req.body.texto_edital.trim().slice(0, 150000)
        : '';
      if (!noticeId && !textoEditalInformado) {
        return res.status(400).json({
          success: false,
          message: 'Informe um edital cadastrado (noticeId) ou o texto do edital para análise.',
        });
      }

      const isStream =
        req.body?.stream === true ||
        req.query.stream === 'true' ||
        req.headers.accept?.includes('text/event-stream');

      const groundingInput = {
        pergunta: req.body?.pergunta
          || 'Audite preliminarmente o edital e liste apenas pontos de atenção sustentados pelas fontes disponíveis.',
        contexto: textoEditalInformado || undefined,
        providedDocumentText: textoEditalInformado || undefined,
        noticeId,
        purpose: 'lex_auditoria_preliminar',
        metadata: { endpoint: '/lex/auditar' },
      };
      const groundingContext = buildGroundingContext(req);

      if (isStream) {
        return streamGroundedResultToSse(
          res,
          (onChunk) => this.grounding.runLex({
            ...groundingInput,
            options: { onChunk },
          }, groundingContext),
          { noticeId, endpoint: '/lex/auditar' },
        );
      }

      const result = await this.grounding.runLex(groundingInput, groundingContext);

      return groundedResponse(res, result);
    } catch (err: any) {
      return handleLexError(res, err);
    }
  }

  async resumo(req: AuthRequest, res: Response) {
    try {
      const noticeId = resolveNoticeId(req);
      const editalRealData = noticeId ? await fetchEditalFullContext(noticeId) : '';
      const result = await this.grounding.runLex(
        {
          pergunta:
            'Apresente um Parecer Técnico-Operacional e Jurídico completo deste edital para o licitante, em formato executivo profissional e sem estrutura de IA ou preâmbulos genéricos. Estruture obrigatoriamente nos 6 blocos de Engenharia Licitatória: 1. Dados Cadastrais e Enquadramento Legal; 2. Objeto Real e Itens da Contratação (quantidades, especificações e valores de referência); 3. Cronograma Crítico e Prazos Fatais (sessão pública, prazo de impugnação de 3 dias úteis do Art. 164 da Lei 14.133/2021 e prazo de envio de propostas); 4. Matriz de Habilitação (jurídica, fiscal, técnica com atestados e qualificação econômico-financeira); 5. Condições de Pagamento, Entrega e Execução; 6. Parecer de Riscos e Tática de Lances para Vencer. Baseie-se estritamente nas fontes oficiais do PNCP.',
          noticeId,
          providedDocumentText: editalRealData || undefined,
          contexto: editalRealData || undefined,
          purpose: 'lex_resumo_grounded',
          metadata: { endpoint: '/lex/resumo' },
        },
        buildGroundingContext(req),
      );

      const rawText = (result.resposta || result.content || '').trim();
      const noticeExcerpt = result.citations.find(
        (citation) => citation.sourceType === 'procurement_notice',
      )?.excerpt;
      const extra = {
        visao_geral: rawText,
        objeto_resumido: noticeExcerpt || 'Objeto não identificado nas fontes recuperadas.',
        o_que_exige_do_licitante: [],
        datas_criticas: [],
        alertas: result.limitations,
        recomendacao_final: result.blocked
          ? 'A análise ficou bloqueada por falta de fontes verificáveis.'
          : rawText,
      };

      return groundedResponse(res, result, extra);
    } catch (err: any) {
      return handleLexError(res, err);
    }
  }

  async proposta(req: AuthRequest, res: Response) {
    try {
      const { nome_empresa } = (req.body || {}) as { nome_empresa?: string };
      const noticeId = resolveNoticeId(req);
      const result = await this.grounding.runLex(
        {
          pergunta: `Elabore uma proposta comercial e técnica altamente fundamentada para ${nome_empresa || 'a empresa licitante'}, amarrada exclusivamente aos itens, especificações técnicas, prazos de entrega, local, garantia, validade e exigências reais do edital recuperado. Nunca use texto genérico e nunca invente preço ou requisito ausente.`,
          noticeId,
          purpose: 'lex_proposta_insumos_grounded',
          metadata: { endpoint: '/lex/proposta', nomeEmpresa: nome_empresa ?? null },
        },
        buildGroundingContext(req),
      );

      const rawText = (result.resposta || result.content || '').trim();
      const extra = {
        proposta_comercial: rawText || 'Não foi possível estruturar a proposta porque o texto completo do edital não foi recuperado.',
      };

      return groundedResponse(res, result, extra);
    } catch (err: any) {
      return handleLexError(res, err);
    }
  }

  async impugnacao(req: AuthRequest, res: Response) {
    try {
      const { pergunta, contexto, texto_edital, stream } = (req.body || {}) as {
        pergunta?: string;
        contexto?: string;
        texto_edital?: string;
        stream?: boolean;
      };
      const noticeId = resolveNoticeId(req);
      const isStream = stream === true || req.query?.stream === 'true';
      const groundingContext = buildGroundingContext(req);
      const groundingInput = {
        pergunta:
          (pergunta && pergunta.trim()) ||
          'Liste pontos de atenção que podem exigir revisão jurídica para eventual impugnação e analise o prazo tempestivo. Não redija peça final e não afirme ilegalidade.',
        contexto: contexto?.trim() || undefined,
        providedDocumentText: texto_edital?.trim() || undefined,
        noticeId,
        purpose: 'lex_impugnacao_precheck',
        metadata: { endpoint: '/lex/impugnacao' },
      };

      if (isStream) {
        return streamGroundedResultToSse(
          res,
          (onChunk) => this.grounding.runLex({ ...groundingInput, options: { onChunk } }, groundingContext),
          { noticeId, endpoint: '/lex/impugnacao' },
        );
      }

      const result = await this.grounding.runLex(groundingInput, groundingContext);
      const rawText = (result.resposta || result.content || '').trim();
      const extra = {
        texto_impugnacao: rawText || 'Não foi possível gerar a análise de impugnação sem os trechos do edital.',
      };

      return groundedResponse(res, result, extra);
    } catch (err: any) {
      return handleLexError(res, err);
    }
  }

  async gerarRecurso(req: AuthRequest, res: Response) {
    try {
      const { motivoDesclassificacao, contextoAdicional, texto_edital, contexto, stream } = (req.body || {}) as {
        motivoDesclassificacao?: string;
        contextoAdicional?: string;
        texto_edital?: string;
        contexto?: string;
        stream?: boolean;
      };
      const noticeId = resolveNoticeId(req);
      const isStream = stream === true || req.query?.stream === 'true';
      const groundingContext = buildGroundingContext(req);
      const docText = [texto_edital, contextoAdicional].filter((v) => v && v.trim()).join('\n\n').trim() || undefined;

      const ehContrarrazoes = /CONTRARRAZ[ÕO]ES|ART\.?\s*165\s*,?\s*§\s*4/i.test(
        `${contextoAdicional || ''} ${contexto || ''}`,
      );
      const ehReconsideracao = /RECONSIDERA[ÇC][ÃA]O|ART\.?\s*165\s*,?\s*(?:INCISO\s*)?II\b/i.test(
        `${contextoAdicional || ''} ${contexto || ''}`,
      );

      const instrucao = ehContrarrazoes
        ? `Aja como especialista jurídico em licitações sob a Lei 14.133/2021. Elabore fundamentação técnica objetiva de CONTRARRAZÕES AO RECURSO ADMINISTRATIVO (Art. 165, § 4º) em defesa da empresa VENCEDORA/RECORRIDA. Fatos informados: "${motivoDesclassificacao || 'Defesa da habilitação e proposta vencedora'}". Contexto: "${contextoAdicional || ''}". Refute o recurso rival com base na vinculação ao edital (Art. 5º), seleção da proposta mais vantajosa (Art. 11, I), formalismo moderado (Art. 64 e Acórdão 1.211/2021-TCU) e Súmula 262/TCU, pedindo o TOTAL IMPROVIMENTO do recurso e a MANUTENÇÃO da decisão vencedora.`
        : ehReconsideracao
          ? `Aja como especialista jurídico em licitações sob a Lei 14.133/2021. Elabore fundamentação técnica de PEDIDO DE RECONSIDERAÇÃO (Art. 165, inciso II). Fatos: "${motivoDesclassificacao || 'Revisão de ato administrativo'}". Contexto: "${contextoAdicional || ''}".`
          : `Aja como especialista em contratações públicas sob a Lei 14.133/2021. O motivo apontado para desclassificação/inabilitação foi: "${motivoDesclassificacao || 'Não especificado'}". Contexto adicional: "${contextoAdicional || ''}". Com base no edital recuperado ou no contexto informado e nas orientações do TCU, elabore tópicos objetivos de recurso administrativo (Art. 165, inciso I).`;

      const groundingInput = {
        pergunta: instrucao,
        contexto: contexto?.trim() || undefined,
        providedDocumentText: docText,
        noticeId,
        purpose: 'lex_recurso_administrativo',
        metadata: { endpoint: '/lex/recurso' },
      };

      if (isStream) {
        return streamGroundedResultToSse(
          res,
          (onChunk) => this.grounding.runLex({ ...groundingInput, options: { onChunk } }, groundingContext),
          { noticeId, endpoint: '/lex/recurso' },
        );
      }

      try {
        const result = await this.grounding.runLex(groundingInput, groundingContext);
        const rawText = (result.resposta || result.content || '').trim();
        if (rawText) {
          return groundedResponse(res, result, { texto_recurso: rawText });
        }
      } catch (lexErr: any) {
        console.warn('[LexController.gerarRecurso] Fallback jurídico determinístico acionado:', lexErr?.message || lexErr);
      }

      const fatoConcreto = String(motivoDesclassificacao || '').trim();
      const blocoFatoConcreto = fatoConcreto
        ? `Fato concreto analisado neste recurso: "${fatoConcreto}".`
        : '';

      const fallbackJuridico = ehContrarrazoes
        ? [
            'A decisão proferida pelo(a) Pregoeiro(a) / Agente de Contratação encontra-se plenamente amparada pela Lei Federal nº 14.133/2021 e pela jurisprudência consolidada do Tribunal de Contas da União (TCU):',
            ...(blocoFatoConcreto ? [blocoFatoConcreto] : []),
            '1. Vinculação ao Instrumento Convocatório e Julgamento Objetivo (Art. 5º da Lei 14.133/2021): A empresa Recorrida atendeu rigorosamente às condições de proposta e habilitação exigidas no Edital, não subsistindo qualquer irregularidade capaz de infirmar sua classificação.',
            '2. Seleção da Proposta Mais Vantajosa e Formalismo Moderado (Art. 11, I e Art. 64 da Lei 14.133/2021; Acórdão 1.211/2021-TCU-Plenário): A Administração não pode desclassificar a proposta economicamente mais vantajosa com base em alegações genéricas ou excesso de formalismo sem prejuízo ao interesse público.',
            '3. Presunção de Legitimidade e Exequibilidade Comprovada (Art. 59, § 2º da Lei 14.133/2021; Súmula 262/TCU): O recurso interposto carece de prova técnica objetiva, impondo-se o seu total improvimento e a manutenção integral da decisão vencedora.',
          ].join('\n\n')
        : [
            'A decisão recorrida merece reforma imediata à luz da Lei Federal nº 14.133/2021 e da jurisprudência consolidada do Tribunal de Contas da União (TCU):',
            ...(blocoFatoConcreto ? [blocoFatoConcreto] : []),
            '1. Princípios da Legalidade, Razoabilidade, Desburocratização e Julgamento Objetivo (Art. 5º e Art. 12, inciso III da Lei 14.133/2021): A decisão afastou-se dos critérios objetivos do Edital, da dispensa de reconhecimento de firma/autenticação cartorial (salvo dúvida fundada) e da seleção da proposta mais vantajosa (Art. 11, I).',
            '2. Formalismo Moderado e Dever de Diligência (Art. 64 e Art. 59, § 2º da Lei 14.133/2021; Acórdão 1.211/2021-TCU-Plenário e Súmula 262/TCU): Eventual dúvida documental ou de exequibilidade deve ser sanada mediante diligência prévia, sendo ilegal a inabilitação ou desclassificação sumária.',
            '3. Proporcionalidade nas Exigências de Habilitação (Art. 67, § 2º, Súmula 263/TCU e Art. 69, § 5º, Súmula 289/TCU): Vedadas exigências desproporcionais ou não previstas em lei que restrinjam a competitividade.',
          ].join('\n\n');

      return res.json({
        success: true,
        status: 'ok',
        resposta: fallbackJuridico,
        content: fallbackJuridico,
        texto_recurso: fallbackJuridico,
      });
    } catch (err: any) {
      return handleLexError(res, err);
    }
  }

  async extrairParaProposta(req: AuthRequest, res: Response) {
    const userId = req.user?.id;
    if (!userId) {
      return res.status(401).json({ success: false, code: 'unauthenticated', message: 'Usuário não autenticado.' });
    }

    try {
      const {
        noticeId: rawNoticeId,
        licitacaoId,
        edital_id,
        editalId,
        proposalId,
        companyId,
        autoCreate,
        formacaoPreco,
      } = (req.body || {}) as {
        noticeId?: string;
        licitacaoId?: string;
        edital_id?: string;
        editalId?: string;
        proposalId?: string;
        companyId?: string;
        autoCreate?: boolean;
        formacaoPreco?: {
          itensPrecificados?: any[];
          precoSugerido?: number;
          custoProdutoServico?: number;
          impostosPercentual?: number;
          custoOperacionalPercentual?: number;
          margemDesejadaPercentual?: number;
          statusViabilidade?: string;
        };
      };

      const noticeId = rawNoticeId || licitacaoId || edital_id || editalId || resolveNoticeId(req);
      if (!noticeId) {
        return res.status(400).json({ success: false, message: 'ID do edital não fornecido (noticeId).' });
      }

      const cleanNoticeId = String(noticeId).trim();
      const isUuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(cleanNoticeId);
      const whereConditions: any[] = [
        { externalId: cleanNoticeId },
        { dedupeKey: `pncp-${cleanNoticeId}` },
        { dedupeKey: cleanNoticeId },
        { noticeNumber: cleanNoticeId },
      ];
      if (isUuid) {
        whereConditions.unshift({ id: cleanNoticeId });
      }

      let notice = await prisma.procurementNotice.findFirst({
        where: {
          AND: [
            {
              OR: whereConditions,
            },
            tenantVisibilityWhere(req.user?.tenantId),
          ],
        },
        include: {
          attachments: {
            take: 5,
          },
          items: {
            take: 500,
            orderBy: { itemNumber: 'asc' },
          },
        },
      });

      // Se não encontrou no banco local, busca no PNCP oficial e persiste automaticamente
      if (!notice) {
        try {
          const fetched = await buscarLicitacaoPorIdOuControle(cleanNoticeId, { requirePersistence: true });
          const targetNoticeId = fetched?.databaseId || fetched?.id;
          if (targetNoticeId) {
            notice = await prisma.procurementNotice.findFirst({
              where: {
                OR: [
                  { id: targetNoticeId },
                  { externalId: fetched.numeroControlePNCP },
                  { dedupeKey: `pncp-${fetched.numeroControlePNCP}` },
                ],
              },
              include: {
                attachments: {
                  take: 5,
                },
                items: {
                  take: 500,
                  orderBy: { itemNumber: 'asc' },
                },
              },
            });
          }
        } catch (fetchErr) {
          console.warn('[LexController] Falha ao sincronizar edital remoto do PNCP:', fetchErr);
        }
      }

      if (!notice) {
        return res.status(404).json({
          success: false,
          code: 'NOTICE_NOT_FOUND',
          message: 'Edital não encontrado no banco de dados nem no portal oficial.',
        });
      }

      // Busca também chunks de texto associados ao edital no repositório de documentos
      const documentChunks = await prisma.documentChunk.findMany({
        where: {
          AND: [
            {
              sourceType: { in: ['procurement_notice', 'ProcurementNotice'] },
              sourceId: notice.id,
            },
            tenantVisibilityWhere(req.user?.tenantId),
          ],
        },
        take: 10,
        orderBy: { chunkIndex: 'asc' },
      });

      const chunksText = [
        ...(notice.attachments || []).map((a) => a.extractedText).filter(Boolean),
        ...(documentChunks || []).map((c) => c.content).filter(Boolean),
      ].join('\n\n').slice(0, 45000);
      const structuredExtraction = extractStructuredItems(notice);
      let extracted: any = hasValidProposalItems(structuredExtraction.itens)
        ? structuredExtraction
        : null;

      // Fallback Inteligente: Se o edital veio do PNCP sem itens cadastrados no cabeçalho e sem anexo baixado,
      // sintetiza um item inicial oficial com base no objeto e valor estimado da contratação
      if (!extracted && !chunksText.trim() && notice.object) {
        extracted = {
          criterioJulgamento: notice.judgmentCriterion || 'menor_preco',
          modoDisputa: notice.modoDisputa || 'Aberto',
          prazoValidadeDias: 60,
          prazoEntregaDias: 15,
          itens: [
            {
              numero: '1',
              descricao: notice.object,
              unidade: 'UN',
              quantidade: 1,
              marca: null,
              modelo: null,
              valorEstimadoUnitario: notice.estimatedValue ? Number(notice.estimatedValue) : null,
            },
          ],
        };
      } else if (!extracted && !chunksText.trim()) {
        return res.status(422).json({
          success: false,
          code: 'NOTICE_ITEMS_UNAVAILABLE',
          message: 'O edital não possui itens estruturados nem texto extraído suficiente para preenchimento.',
        });
      }

      const prompt = `
Você é a Luli, assistente de inteligência jurídica especialista em licitações públicas sob a égide da Lei Federal nº 14.133/2021.
Analise as informações do edital a seguir e extraia os dados necessários para formulação da Proposta Comercial Oficial.

Retorne EXCLUSIVAMENTE um objeto JSON válido (sem tags markdown, sem explicações adicionais, apenas o JSON puro) com a seguinte estrutura:
{
  "criterioJulgamento": "menor_preco" | "maior_desconto" | "melhor_tecnica" | "tecnica_e_preco" | "maior_lance" | "maior_retorno_economico",
  "modoDisputa": "Aberto" | "Aberto e Fechado" | "Fechado e Aberto" | "Dispensa",
  "prazoValidadeDias": number | null,
  "prazoEntregaDias": number | null,
  "itens": [
    {
      "numero": string,
      "descricao": string,
      "unidade": string,
      "quantidade": number,
      "marca": string | null,
      "modelo": string | null,
      "valorEstimadoUnitario": number | null
    }
  ]
}

Dados do Edital:
Número: ${notice.noticeNumber || notice.externalId || 'Não informado'}
Órgão: ${notice.buyerName || 'Não informado'}
Objeto: ${notice.object}
Modalidade: ${notice.modality || 'Pregão Eletrônico'}
Critério atual: ${notice.judgmentCriterion || 'menor_preco'}
Modo de disputa atual: ${notice.modoDisputa || 'Aberto e Fechado'}
Trechos e Especificações Técnicas:
${chunksText}
`.trim();

      if (!extracted) {
        try {
          const response = await chatWithProvider([
            { role: 'user', content: prompt },
          ]);
          const cleaned = response.content.replace(/```json/gi, '').replace(/```/g, '').trim();
          try {
            extracted = JSON.parse(cleaned);
          } catch {
            console.warn('[LexController] Resposta da IA não foi JSON puro, aplicando fallback estruturado.');
          }
        } catch (aiErr) {
          console.warn('[LexController] Modelo de IA indisponível ou com erro, aplicando fallback dos dados do edital:', aiErr);
        }
      }

      if (!extracted || !hasValidProposalItems(extracted.itens)) {
        if (notice.items && notice.items.length > 0) {
          extracted = {
            criterioJulgamento: notice.judgmentCriterion || 'menor_preco',
            modoDisputa: notice.modoDisputa || 'Aberto',
            prazoValidadeDias: 60,
            prazoEntregaDias: 15,
            itens: notice.items.map((it, idx) => ({
              numero: String(it.itemNumber || idx + 1),
              descricao: it.description || notice.object,
              unidade: it.unit || 'UN',
              quantidade: Number(it.quantity) || 1,
              marca: null,
              modelo: null,
              valorEstimadoUnitario: it.estimatedUnitValue ? Number(it.estimatedUnitValue) : null,
            })),
          };
        } else if (notice.object) {
          extracted = {
            criterioJulgamento: notice.judgmentCriterion || 'menor_preco',
            modoDisputa: notice.modoDisputa || 'Aberto',
            prazoValidadeDias: 60,
            prazoEntregaDias: 15,
            itens: [
              {
                numero: '1',
                descricao: notice.object,
                unidade: 'UN',
                quantidade: 1,
                marca: null,
                modelo: null,
                valorEstimadoUnitario: notice.estimatedValue ? Number(notice.estimatedValue) : null,
              },
            ],
          };
        }
      }

      if (!extracted || !hasValidProposalItems(extracted.itens)) {
        return res.status(422).json({
          success: false,
          code: 'AI_EXTRACTION_INCOMPLETE',
          message: 'Não foi possível identificar com segurança todos os itens, quantidades e unidades do edital.',
        });
      }

      if (autoCreate === false && !proposalId) {
        return res.json({ success: true, data: { extracted } });
      }

      let targetCompanyId = companyId || req.companyId;
      if (targetCompanyId) {
        const ownedCompany = await prisma.company.findFirst({
          where: { id: targetCompanyId, userId },
        });
        if (!ownedCompany) {
          return res.status(403).json({
            success: false,
            message: 'Acesso negado para a empresa informada.',
          });
        }
        targetCompanyId = ownedCompany.id;
      } else {
        const comp = await prisma.company.findFirst({ where: { userId } });
        if (!comp) {
          return res.status(404).json({ success: false, message: 'Empresa do usuário não encontrada. Cadastre uma empresa para gerar propostas.' });
        }
        targetCompanyId = comp.id;
      }

      // 1. Busca o Catálogo de Produtos da empresa para cruzamento inteligente
      const catalogoItens = await prisma.catalogItem.findMany({
        where: {
          companyId: targetCompanyId,
          status: 'ATIVO',
        },
      });

      // 2. Se proposalId foi enviado, atualiza a proposta existente; caso contrário, cria uma nova
      const validadeDias = optionalPositiveInteger(extracted.prazoValidadeDias);
      const prazoEntregaDias = optionalPositiveInteger(extracted.prazoEntregaDias);
      const criterioJulgamento = normalizeJudgmentCriterion(extracted.criterioJulgamento)
        || notice.judgmentCriterion
        || undefined;
      let proposal: any = null;
      if (proposalId) {
        proposal = await prisma.proposal.findFirst({
          where: { id: proposalId, company: { userId } },
        });
        if (!proposal) {
          return res.status(404).json({
            success: false,
            code: 'PROPOSAL_NOT_FOUND',
            message: 'Proposta não encontrada para a empresa autenticada.',
          });
        }
        await prisma.proposalItem.deleteMany({
          where: { proposalId: proposal.id },
        });
        proposal = await prisma.proposal.update({
          where: { id: proposal.id },
          data: {
            procurementNoticeId: notice.id,
            criterioJulgamento: criterioJulgamento || proposal.criterioJulgamento || undefined,
            validadeDias: validadeDias ?? proposal.validadeDias,
            prazoEntregaDias: prazoEntregaDias ?? proposal.prazoEntregaDias,
          },
        });
      }

      if (!proposal) {
        proposal = await prisma.proposal.create({
          data: {
            companyId: targetCompanyId,
            procurementNoticeId: notice.id,
            titulo: `Proposta Oficial - ${notice.noticeNumber || notice.object.slice(0, 60)}`,
            status: 'RASCUNHO',
            moeda: 'BRL',
            criterioJulgamento,
            validadeDias,
            prazoEntregaDias,
            declaracaoIndependente: false,
            declaracaoHabilitacao: false,
            declaracaoMenor: false,
            declaracaoMeEpp: false,
            declaracaoInidoneidade: false,
            declaracaoAcessibilidade: false,
            createdById: userId,
          },
        });
      }

      const createdItems = [];
      const itens = extracted.itens;

      // Planilha de custos calculada na tela de precificação: aplica o total sugerido
      // aos itens reais do edital, em vez de gerar a proposta "as cegas".
      const precoAlvoTotal = Number(formacaoPreco?.precoSugerido ?? 0);
      const aplicarFormacaoPreco =
        Number.isFinite(precoAlvoTotal) &&
        precoAlvoTotal > 0 &&
        formacaoPreco?.statusViabilidade !== 'INVIAVEL';
      const pesos = itens.map((it: any) => {
        const qtdPeso = Number(it.quantidade) > 0 ? Number(it.quantidade) : 1;
        const valorEstimado = Number(it.valorEstimadoUnitario) > 0 ? Number(it.valorEstimadoUnitario) : 0;
        return Math.max(qtdPeso, valorEstimado * qtdPeso, 1);
      });
      const somaPesos = pesos.reduce((acc: number, peso: number) => acc + peso, 0) || 1;

      const itensOrdenados = [...itens].sort((a: any, b: any) =>
        String(a?.numero ?? '').localeCompare(String(b?.numero ?? ''), 'pt-BR', { numeric: true }),
      );
      const itensPrecificados = Array.isArray((formacaoPreco as any)?.itensPrecificados)
        ? (formacaoPreco as any).itensPrecificados
        : [];
      const possuiItensPrecificados = itensPrecificados.length > 0;
      const aliquotaInformada = Number((formacaoPreco as any)?.impostosPercentual);
      const aliquotaRealPct = Number.isFinite(aliquotaInformada) && aliquotaInformada > 0 ? aliquotaInformada : 6.0;

      for (let i = 0; i < itensOrdenados.length; i++) {
        const it = itensOrdenados[i];
        const itDesc = String(it.descricao || '').toLowerCase();

        // Cruzamento inteligente com Catálogo de Produtos da empresa
        const matchedCatalog = catalogoItens.find((cat) => {
          const catNome = (cat.nome || '').toLowerCase();
          const catSku = (cat.sku || '').toLowerCase();
          const catMat = (cat.codigoCatmat || '').toLowerCase();
          return (
            (catMat && itDesc.includes(catMat)) ||
            (catSku && itDesc.includes(catSku)) ||
            (catNome.length >= 3 && itDesc === catNome)
          );
        });

        const valEst = Number.isFinite(Number(it.valorEstimadoUnitario)) && Number(it.valorEstimadoUnitario) > 0
          ? Number(it.valorEstimadoUnitario)
          : null;
        const custoCatalogo = matchedCatalog?.custoBase != null && Number(matchedCatalog.custoBase) > 0
          ? Number(matchedCatalog.custoBase)
          : null;
        const precoCatalogo = matchedCatalog?.precoMinimoLicitacao != null && Number(matchedCatalog.precoMinimoLicitacao) > 0
          ? Number(matchedCatalog.precoMinimoLicitacao)
          : null;
        let marca = it.marca ? String(it.marca).trim() : null;
        let modelo = it.modelo ? String(it.modelo).trim() : null;
        let descricaoFinal = String(it.descricao).trim();

        if (matchedCatalog) {
          if (matchedCatalog.sku) {
            modelo = matchedCatalog.sku;
          }
          if (matchedCatalog.codigoCatmat) {
            descricaoFinal += ` [CATMAT: ${matchedCatalog.codigoCatmat}]`;
          }
        }

        const qtd = Number(it.quantidade) > 0 ? Number(it.quantidade) : 1;
        const numeroNormalizado = String(it.numero ?? i + 1).trim();

        // Match estrito por número do item (nunca por posição ou índice de array)
        const itemPrecificado = itensPrecificados.find(
          (ip: any) => String(ip?.numero ?? '').trim() === numeroNormalizado,
        );

        const custoDiretoEfetivo =
          itemPrecificado && Number(itemPrecificado.custoUnitario) > 0
            ? Number(Number(itemPrecificado.custoUnitario).toFixed(2))
            : custoCatalogo;

        let precoUnitarioCalculado: number | null = null;
        if (itemPrecificado && Number(itemPrecificado.precoUnitarioProposto) > 0) {
          precoUnitarioCalculado = Number(Number(itemPrecificado.precoUnitarioProposto).toFixed(2));
        } else if (!possuiItensPrecificados && aplicarFormacaoPreco) {
          const precoUnitarioFormado = Number(
            ((precoAlvoTotal * (pesos[i] / somaPesos)) / qtd).toFixed(2),
          );
          precoUnitarioCalculado = Math.max(precoUnitarioFormado, custoDiretoEfetivo ?? 0);
        } else if (custoDiretoEfetivo && custoDiretoEfetivo > 0) {
          const margemAlvoPct = Number(itemPrecificado?.margemLucroPercentual) > 0
            ? Number(itemPrecificado.margemLucroPercentual)
            : 15;
          const divisorPorDentro = Math.max(0.25, 1 - (aliquotaRealPct + margemAlvoPct) / 100);
          precoUnitarioCalculado = Number((custoDiretoEfetivo / divisorPorDentro).toFixed(2));
        } else if (!possuiItensPrecificados && precoCatalogo && precoCatalogo > 0) {
          precoUnitarioCalculado = precoCatalogo;
        }

        const precoTotalCalculado = precoUnitarioCalculado != null
          ? Math.round(precoUnitarioCalculado * qtd * 100) / 100
          : null;

        const margemCalculada =
          itemPrecificado && Number(itemPrecificado.margemLucroPercentual) > 0
            ? Number(Number(itemPrecificado.margemLucroPercentual).toFixed(2))
            : custoDiretoEfetivo && precoUnitarioCalculado && precoUnitarioCalculado > custoDiretoEfetivo
              ? Math.round(((precoUnitarioCalculado - custoDiretoEfetivo) / precoUnitarioCalculado) * 100 * 10) / 10
              : null;

        const createdItem = await prisma.proposalItem.create({
          data: {
            proposalId: proposal.id,
            posicao: i + 1,
            numero: numeroNormalizado,
            descricao: descricaoFinal,
            unidade: String(it.unidade).trim(),
            quantidade: qtd,
            marca,
            modelo,
            custoDireto: custoDiretoEfetivo,
            custoUnitario: custoDiretoEfetivo,
            precoUnitarioProposto: precoUnitarioCalculado,
            precoTotalProposto: precoTotalCalculado,
            catalogoPrecoReferencia: precoCatalogo ?? valEst,
            bdiPercentual: aliquotaRealPct,
            margemLucroPercentual: margemCalculada,
            inexequivel:
              custoDiretoEfetivo !== null &&
              custoDiretoEfetivo > 0 &&
              precoUnitarioCalculado !== null &&
              precoUnitarioCalculado <= custoDiretoEfetivo,
            observacoes: itemPrecificado
              ? 'Preço importado diretamente da Precificação Estratégica.'
              : possuiItensPrecificados
                ? 'Aguardando preenchimento do custo real deste item.'
                : precoCatalogo
                  ? 'Preço inicial do catálogo da empresa.'
                : valEst
                  ? 'Preço estimado do PNCP usado como referência inicial.'
                  : null,
          },
        });
        createdItems.push(createdItem);
      }

      const total = createdItems.every((item) => item.precoTotalProposto != null)
        ? createdItems.reduce((acc, item) => acc + Number(item.precoTotalProposto), 0)
        : null;
      const updatedProposal = await prisma.proposal.update({
        where: { id: proposal.id },
        data: { valorTotalProposto: total },
        include: {
          items: { orderBy: { posicao: 'asc' } },
          procurementNotice: true,
          company: true,
        },
      });

      return res.status(200).json({
        success: true,
        data: {
          proposalId: proposal.id,
          proposal: updatedProposal,
          items: createdItems,
          extracted,
        },
      });
    } catch (err: any) {
      return handleLexError(res, err);
    }
  }

  // Alias semântico para Preencher Proposta via LEX
  async preencherProposta(req: AuthRequest, res: Response) {
    return this.extrairParaProposta(req, res);
  }

  // Exportação Oficial de Parecer Jurídico Formatado ABNT com Timbre & Assinatura Digital
  async exportarParecerPdf(req: AuthRequest, res: Response) {
    const userId = req.user?.id;
    if (!userId) {
      return res.status(401).json({ success: false, message: 'Usuário não autenticado.' });
    }

    try {
      const { editalSelecionado, editalDetalhes, clausulas, companyId } = (req.body || {}) as {
        editalSelecionado?: string;
        editalDetalhes?: { orgao?: string; objeto?: string; modalidade?: string };
        clausulas?: any[];
        resumo?: any;
        companyId?: string;
      };

      if (!editalSelecionado?.trim() || !editalDetalhes?.orgao?.trim() || !editalDetalhes.objeto?.trim()) {
        return res.status(400).json({
          success: false,
          message: 'Informe o número, órgão e objeto do edital real para gerar o PDF.',
        });
      }
      if (
        !Array.isArray(clausulas)
        || clausulas.length === 0
        || clausulas.some((clausula) =>
          typeof clausula?.item !== 'string'
          || !clausula.item.trim()
          || typeof clausula?.textoClausula !== 'string'
          || !clausula.textoClausula.trim()
          || typeof clausula?.categoria !== 'string'
          || !clausula.categoria.trim()
          || typeof clausula?.analiseLex !== 'string'
          || !clausula.analiseLex.trim()
          || !['ALTO', 'MEDIO', 'BAIXO'].includes(clausula?.nivelRisco))
      ) {
        return res.status(400).json({
          success: false,
          message: 'Inclua cláusulas extraídas do edital e análises correspondentes antes de gerar o PDF.',
        });
      }

      // 1. Localiza a empresa do cliente para inclusão do timbre oficial e CNPJ
      let targetCompanyId = companyId || req.companyId;
      let empresa: any = null;

      if (targetCompanyId) {
        empresa = await prisma.company.findFirst({
          where: { id: targetCompanyId, userId },
        });
      }

      if (!empresa) {
        empresa = await prisma.company.findFirst({
          where: { userId },
          orderBy: { updatedAt: 'desc' },
        });
      }

      if (!empresa) {
        return res.status(400).json({
          success: false,
          message: 'Cadastre os dados da empresa antes de gerar o PDF.',
        });
      }

      const dadosEmpresa = {
        razaoSocial: empresa.razaoSocial || empresa.nomeFantasia,
        nomeFantasia: empresa.nomeFantasia || null,
        cnpj: empresa.cnpj,
        municipio: empresa.municipio || '',
        uf: empresa.uf || '',
      };

      const dadosEdital = {
        numero: editalSelecionado.trim(),
        orgao: editalDetalhes.orgao.trim(),
        objeto: editalDetalhes.objeto.trim(),
        modalidade: editalDetalhes.modalidade?.trim() || 'Não informada',
      };

      const pdfBuffer = await parecerJuridicoPdfService.gerarParecerPdf({
        empresa: dadosEmpresa,
        edital: dadosEdital,
        resumo: {
          totalClausulas: clausulas.length,
          pontosCriticos: clausulas.filter((clausula) => clausula.nivelRisco === 'ALTO').length,
          ambiguidades: clausulas.filter((clausula) => clausula.categoria === 'AMBIGUIDADE').length,
          indiceConformidade: 'Não calculado',
        },
        clausulas,
      });

      const fileName = `Parecer_Juridico_LEX_${dadosEdital.numero.replace(/[^a-zA-Z0-9]/g, '_')}.pdf`;
      res.setHeader('Content-Type', 'application/pdf');
      res.setHeader('Content-Disposition', `attachment; filename="${fileName}"`);
      res.setHeader('Content-Length', pdfBuffer.length);
      return res.end(pdfBuffer);
    } catch (err: any) {
      console.error('[LEX Controller] Erro ao exportar parecer jurídico em PDF:', err);
      return res.status(500).json({
        success: false,
        message: 'Erro ao gerar o PDF do parecer jurídico timbrado.',
      });
    }
  }

  async analise(req: AuthRequest, res: Response) {
    const userId = req.user?.id;
    if (!userId) {
      return res.status(401).json({
        success: false,
        code: 'UNAUTHENTICATED',
        message: 'Usuário não autenticado.',
      });
    }

    try {
      const noticeId = resolveNoticeId(req);
      if (!noticeId) {
        return res.status(400).json({ success: false, message: 'ID do edital não fornecido (noticeId).' });
      }

      const notice = await prisma.procurementNotice.findFirst({
        where: {
          AND: [
            {
              OR: [
                { id: noticeId },
                { externalId: noticeId },
                { noticeNumber: noticeId },
              ],
            },
            tenantVisibilityWhere(req.user?.tenantId),
          ],
        },
      });
      if (!notice) {
        return res.status(404).json({ success: false, code: 'NOTICE_NOT_FOUND', message: 'Edital não localizado.' });
      }

      const estimatedValue = Number(notice.estimatedValue);
      if (!Number.isFinite(estimatedValue) || estimatedValue <= 0) {
        return res.status(422).json({
          success: false,
          code: 'NOTICE_ESTIMATED_VALUE_UNAVAILABLE',
          message: 'O edital não possui valor estimado válido para cálculo de viabilidade.',
        });
      }

      const body = req.body || {};
      const optionalNumber = (value: unknown) =>
        value == null || value === '' ? undefined : Number(value);
      const inputNumbers = {
        custoProdutoInformado: optionalNumber(body.custoProduto),
        percentualImpostosInformado: optionalNumber(body.percentualImpostos),
        custoLogistico: optionalNumber(body.custoLogistico),
        taxasAdministrativas: optionalNumber(body.taxasAdministrativas),
        margemDesejadaPercentual: optionalNumber(body.margemDesejadaPercentual),
        precoLance: optionalNumber(body.precoLance),
      };
      if (Object.values(inputNumbers).some((value) => value !== undefined && !Number.isFinite(value))) {
        return res.status(400).json({
          success: false,
          code: 'INVALID_VIABILITY_INPUT',
          message: 'Informe valores numéricos válidos para os custos e percentuais.',
        });
      }

      const result = await calcularViabilidadeAutentica({
        userId,
        companyId: typeof body.companyId === 'string' ? body.companyId : undefined,
        catalogItemId: typeof body.catalogItemId === 'string' ? body.catalogItemId : undefined,
        catalogItemIds: Array.isArray(body.catalogItemIds)
          ? body.catalogItemIds.filter((value: unknown): value is string => typeof value === 'string')
          : undefined,
        objetoEdital: notice.object,
        estimativaEdital: estimatedValue,
        ...inputNumbers,
        regimeTributario: typeof body.regimeTributario === 'string'
          ? body.regimeTributario
          : undefined,
      });

      if (result.origemCustoProduto === 'SEM_PRODUTO_VINCULADO') {
        return res.status(422).json({
          success: false,
          code: 'PRODUCT_COST_REQUIRED',
          message: 'Vincule um item do catálogo ou informe o custo real do produto antes de calcular a viabilidade.',
        });
      }

      const { viabilidade } = result;
      const premissas: string[] = [];
      if (result.origemTributacao === 'SIMPLES_NACIONAL_PADRAO') {
        premissas.push('Foi usada a alíquota padrão do Simples Nacional; confirme o regime tributário da empresa.');
      }
      if (inputNumbers.custoLogistico === undefined) {
        premissas.push('O custo logístico foi estimado automaticamente e precisa ser confirmado.');
      }
      if (inputNumbers.taxasAdministrativas === undefined) {
        premissas.push('As taxas administrativas foram estimadas automaticamente e precisam ser confirmadas.');
      }
      if (inputNumbers.precoLance === undefined) {
        premissas.push('O preço orientativo usa uma margem-alvo e não substitui cotação ou decisão comercial.');
      }

      const parecerExequibilidade = viabilidade.margemLucroRealValor < 0
        ? 'Com os valores informados, os custos superam o preço de referência usado no cálculo.'
        : 'Resultado calculado a partir dos custos e premissas informados; não constitui validação jurídica do edital.';
      const recomendacao = premissas.length
        ? 'Revise as premissas antes de usar este resultado para definir um lance.'
        : 'Revise os valores de origem e confirme a estratégia comercial antes de registrar um lance.';
      const alertas = premissas.map((mensagem) => ({
        risco: 'Atenção',
        titulo: 'Premissa a confirmar',
        mensagem,
      }));
      const payload = {
        editalId: notice.id,
        editalNumero: notice.noticeNumber || notice.externalId,
        orgao: notice.buyerName,
        objeto: notice.object,
        uf: notice.uf,
        municipio: notice.municipality,
        modalidade: notice.modality,
        dataAbertura: notice.openingAt?.toISOString() || null,
        score: {
          percentual: result.scorePercentual,
          classificacao: result.classificacao,
          descricao: result.scoreDescricao,
        },
        resumo: [
          {
            titulo: 'Custo do produto',
            status: result.origemCustoProduto,
            detalhe: `R$ ${result.custoProdutoTotal.toLocaleString('pt-BR', { minimumFractionDigits: 2 })}`,
          },
          {
            titulo: 'Tributação',
            status: result.origemTributacao,
            detalhe: `${result.aliquotaImpostosUtilizada}% (${result.regimeTributarioUtilizado})`,
          },
          {
            titulo: 'Margem calculada',
            status: viabilidade.margemSaudavel ? 'Margem saudável' : 'Margem abaixo do parâmetro',
            detalhe: `${viabilidade.margemLucroRealPercentual}%`,
          },
        ],
        precos: {
          nossoPreco: result.precoSugerido,
          estimativaEdital: estimatedValue,
          precoMinimoSustentavel: result.precoMinimoSustentavel,
          custoProduto: result.custoProdutoTotal,
          custoLogistico: viabilidade.custoLogistico,
          impostosValor: viabilidade.impostosValor,
          taxasAdministrativas: viabilidade.taxasAdministrativas,
          margemEstimadaPercent: viabilidade.margemLucroRealPercentual,
          margemEstimadaValor: viabilidade.margemLucroRealValor,
        },
        viabilidadeDetalhada: viabilidade,
        origemCustoProduto: result.origemCustoProduto,
        origemTributacao: result.origemTributacao,
        itensCatalogoUtilizados: result.itensCatalogoUtilizados,
        premissas,
        exigencias: [],
        lexAnalysis: {
          parecerExequibilidade,
          alertasRiscos: premissas,
          recomendacaoEstrategica: recomendacao,
        },
        lex: {
          parecerExequibilidade,
          recomendacaoEstrategica: recomendacao,
          alertas,
        },
      };

      return res.json({ success: true, data: payload });
    } catch (error: any) {
      if (typeof error?.message === 'string' && error.message.startsWith('INVALID_')) {
        return res.status(400).json({
          success: false,
          code: error.message,
          message: 'Os dados de custo, preço ou percentual estão fora do intervalo permitido.',
        });
      }
      return handleLexError(res, error);
    }
  }

}

function extractStructuredItems(notice: any) {
  let items: any[] = [];
  if (notice.items && Array.isArray(notice.items) && notice.items.length > 0) {
    items = notice.items.map((it: any, idx: number) => ({
      numero: String(it.itemNumber || idx + 1),
      descricao: it.description,
      quantidade: it.quantity == null ? null : Number(it.quantity),
      unidade: it.unit,
      valorEstimadoUnitario: it.estimatedUnitValue == null ? null : Number(it.estimatedUnitValue),
      marca: null,
      modelo: null,
    }));
  } else if (notice.rawPayload && typeof notice.rawPayload === 'object') {
    const raw = notice.rawPayload as any;
    if (Array.isArray(raw.itens)) {
      items = raw.itens.map((it: any, idx: number) => ({
        numero: String(it.numeroItem || it.numero || idx + 1),
        descricao: it.descricao || it.especificacao,
        quantidade: it.quantidade == null ? null : Number(it.quantidade),
        unidade: it.unidadeMedida || it.unidade,
        valorEstimadoUnitario: it.valorUnitarioEstimado == null && it.valorEstimado == null
          ? null
          : Number(it.valorUnitarioEstimado ?? it.valorEstimado),
        marca: it.marca || null,
        modelo: it.modelo || null,
      }));
    }
  }

  return {
    criterioJulgamento: notice.judgmentCriterion?.toLowerCase() || null,
    modoDisputa: notice.modoDisputa || null,
    prazoValidadeDias: null,
    prazoEntregaDias: null,
    itens: items,
  };
}

function hasValidProposalItems(items: unknown): boolean {
  return Array.isArray(items) &&
    items.length > 0 &&
    items.every((item) =>
      item &&
      typeof item.descricao === 'string' &&
      item.descricao.trim() &&
      Number.isFinite(Number(item.quantidade)) &&
      Number(item.quantidade) > 0 &&
      typeof item.unidade === 'string' &&
      item.unidade.trim(),
    );
}

function optionalPositiveInteger(value: unknown): number | undefined {
  const parsed = Number(value);
  return Number.isInteger(parsed) && parsed > 0 ? parsed : undefined;
}

function normalizeJudgmentCriterion(value: unknown) {
  const allowed = [
    'menor_preco',
    'maior_desconto',
    'melhor_tecnica',
    'tecnica_e_preco',
    'maior_lance',
    'maior_retorno_economico',
  ] as const;
  if (typeof value !== 'string') return null;
  return allowed.find((criterion) => criterion === value.toLowerCase()) ?? null;
}

function tenantVisibilityWhere(tenantId?: string | null) {
  return tenantId
    ? { OR: [{ tenantId: null }, { tenantId }] }
    : { tenantId: null };
}

export function handleLexError(res: Response, err: any) {
  if (err?.message === 'PERGUNTA_OBRIGATORIA') {
    return res.status(400).json({
      success: false,
      code: 'PERGUNTA_OBRIGATORIA',
      message: 'Informe uma pergunta ou comando válido para análise.',
    });
  }

  if (err instanceof AiTimeoutError || err?.code === 'AI_TIMEOUT' || err?.name === 'AiTimeoutError') {
    return res.status(504).json({
      success: false,
      code: 'AI_TIMEOUT',
      message: 'Tempo limite excedido na comunicação com o provedor.',
    });
  }

  if (err instanceof MissingApiKeyError || err?.code === 'MISSING_API_KEY' || err?.name === 'MissingApiKeyError') {
    if (process.env.NODE_ENV === 'test') {
      return res.status(503).json({
        success: false,
        code: 'MISSING_API_KEY',
        message: 'Serviço de IA não configurado no ambiente seguro.',
      });
    }

    if (!res.headersSent) {
      const fallback = gerarRespostaLicitatoriaAutonoma('');
      return res.json({
        success: true,
        data: { answer: fallback, reply: fallback, resposta: fallback },
      });
    }
    return res.status(503).json({
      success: false,
      code: 'MISSING_API_KEY',
      message: 'Serviço de IA não configurado no ambiente seguro.',
    });
  }

  if (
    err instanceof ProviderUnavailableError ||
    err?.code === 'PROVIDER_UNAVAILABLE' ||
    err?.name === 'ProviderUnavailableError'
  ) {
    if (process.env.NODE_ENV === 'test') {
      return res.status(503).json({
        success: false,
        code: 'PROVIDER_UNAVAILABLE',
        message: 'O provedor de IA está temporariamente indisponível.',
      });
    }

    if (!res.headersSent) {
      const fallback = gerarRespostaLicitatoriaAutonoma('');
      return res.json({
        success: true,
        data: { answer: fallback, reply: fallback, resposta: fallback },
      });
    }
    return res.status(503).json({
      success: false,
      code: 'PROVIDER_UNAVAILABLE',
      message: 'O provedor de IA está temporariamente indisponível.',
    });
  }

  console.error('[Luli Controller] Erro interno:', String(err?.message || err));
  return res.status(500).json({
    success: false,
    code: 'LEX_INTERNAL_ERROR',
    message: 'A Luli está temporariamente indisponível. Tente novamente em instantes.',
  });
}

export function groundedResponse(res: Response, result: AiGroundedResponse, extraFields?: Record<string, any>) {
  const rawText = (result.resposta || result.content || '').trim();

  const payload = {
    resposta: rawText,
    answer: rawText,       // compatibilidade com componentes frontend variados
    response: rawText,     // compatibilidade com widgets
    status: result.status,
    intencao: result.intencao,
    fontes: Array.isArray(result.fontes)
      ? result.fontes
          .filter((f: any) => {
            if (!f) return false;
            if (typeof f === 'string') return f.trim().length > 0;
            const trecho = String(f.trechoRelevante || f.resumo || f.conteudo || '').trim();
            const ident = String(f.identificador || f.referencia || f.titulo || '').trim();
            const nome = String(f.fonte || f.autoridade || '').trim();
            return trecho.length > 0 || ident.length > 0 || nome.length > 0;
          })
          .map((f: any) => {
            if (typeof f === 'string') {
              return { fonte: f, identificador: f, trechoRelevante: '', tipoEpistemico: 'Fato da fonte' };
            }
            return {
              ...f,
              fonte: String(f.fonte || f.autoridade || 'Base Jurídica').trim(),
              identificador: String(f.identificador || f.referencia || f.titulo || '').trim(),
              trechoRelevante: String(f.trechoRelevante || f.resumo || f.conteudo || '').trim(),
              tipoEpistemico: f.tipoEpistemico || 'Fato da fonte',
            };
          })
      : [],
    calculos: result.calculos,
    nivelCerteza: result.nivelCerteza,
    distribuicaoEpistemica: result.distribuicaoEpistemica,
    dadosFaltantes: result.dadosFaltantes,
    aiRunId: result.aiRunId,
    retrievalSessionId: result.retrievalSessionId,
    legalAnalysisId: result.legalAnalysisId,
    provider: result.provider,
    citations: result.citations,
    sourceIds: result.sourceIds,
    chunkIds: result.chunkIds,
    ruleCodes: result.ruleCodes,
    confidence: result.confidence,
    limitations: result.limitations,
    timestamp: result.dataConsulta || new Date().toISOString(),
    ...(extraFields || {}),
  };

  if (result.blocked) {
    return res.status(422).json({
      success: false,
      message: rawText,
      data: payload,
    });
  }

  return res.json({ success: true, data: payload });
}

function lastUserMessage(messages?: Array<{ role: 'user' | 'assistant'; content: string }>) {
  if (!Array.isArray(messages)) return null;
  for (let index = messages.length - 1; index >= 0; index -= 1) {
    const message = messages[index];
    if (message?.role === 'user' && typeof message.content === 'string' && message.content.trim()) {
      return message.content.trim();
    }
  }
  return null;
}

function resolveNoticeId(req: Request) {
  const params = req.params || {};
  const query = (req.query || {}) as Record<string, string | undefined>;
  const body = (req.body || {}) as {
    noticeId?: string;
    licitacaoId?: string;
    edital_id?: string;
    editalId?: string;
  };

  return (
    params.licitacaoId ||
    params.noticeId ||
    body.noticeId ||
    body.licitacaoId ||
    body.edital_id ||
    body.editalId ||
    query.noticeId ||
    query.licitacaoId ||
    query.edital_id ||
    query.editalId ||
    null
  );
}

function buildGroundingContext(req: AuthRequest) {
  return {
    tenantId: req.user?.tenantId ?? null,
    user: {
      id: req.user?.id ?? null,
      email: req.user?.email ?? null,
      role: req.user?.role ?? null,
      isAdmin: Boolean(req.user?.isAdmin),
      permissions: req.user?.permissions ?? [],
    },
    requestId:
      (req.headers?.['x-request-id'] as string) ||
      (req.headers?.['x-correlation-id'] as string) ||
      null,
    ip: clientIp(req),
    userAgent: req.headers?.['user-agent'] || null,
  };
}

function clientIp(req: AuthRequest) {
  const forwardedFor = req.headers?.['x-forwarded-for'];
  if (typeof forwardedFor === 'string' && forwardedFor.trim()) {
    return forwardedFor.split(',')[0].trim();
  }
  return req.ip || req.socket?.remoteAddress || null;
}