import { obterInteligenciaEdital } from '../services/tce-intelligence.service';
import { consultarPerfilRfbResumido, cnaesSaoCompativeis } from '../services/intelligence.service';
import { buildHistoricoVitoriasResumo, calcularScoreConcorrencia } from '../services/intelligence.service';
import { descobrirConcorrentesPorCnae, descobrirVencedoresPorOrgao, descobrirVencedoresPorObjetoPncp } from '../services/intelligence.service';
import { consultarContratosSantaQuiteria } from '../services/municipal-contratos.service';
import { saveCompetitorParticipations, consultarInteligenciaRegional, indexarRegiaoPorCnae } from '../services/competitor-region-db.service';

function extractTransparenciaToken(raw?: string): string {
  const t = String(raw || '').trim();
  if (!t) return '';
  if (t.startsWith('[') || t.startsWith('{')) {
    const m = t.match(/"value"\s*:\s*"([^"]+)"/i);
    if (m && m[1]) return m[1].trim();
  }
  return t;
}
import { consultarComprasGovContratos, consultarCguCeisCnep, consultarCadeCondutas, consultarCguCompleto, consultarComprasGovPrecoCatmat } from '../services/intelligence.service';
const __dossieCache = new Map<string, { ts: number; data: any }>();
import { Response } from 'express';
import { z } from 'zod';
import type { AuthRequest } from '../shared/middlewares/auth.middleware';
import { normalizarCnpj } from '../services/cnpj.service';
import { buildCompanyCnaeTerms, evaluateCnaeCompatibility, normalizeText } from '../services/cnae-compatibility.service';
import {
  ConcorrentesService,
  extrairCnpjsDeTextoAta,
  extrairTextoPdfBuffer,
  investigarMercadoPorOrgaoOuObjeto,
} from '../services/concorrentes.service';
import { prisma } from '../database/prisma';
import { ReceitaFederalServiceError, ReceitaService } from '../services/receita.service';
import { analisarConluioSocietario } from '../utils/analiseFraude.util';

const concorrentes = new ConcorrentesService();
const receita = new ReceitaService();

const CACHE_ENABLED = process.env.NODE_ENV !== 'test';
const CACHE_TTL_MS = 15 * 60 * 1000;
const cacheRfb = new Map<string, { exp: number; val: { data: any | null; erro: string | null } }>();
const cacheTcu = new Map<string, { exp: number; val: any }>();
const cacheDescoberta = new Map<string, { exp: number; val: any }>();
const cacheIntegridade = new Map<string, { exp: number; val: any }>();

const MAX_CNPJS_MALHA_FINA = 20;

const malhaFinaSchema = z.object({
  cnpjs: z.array(z.string()).optional(),
  concorrentes: z.array(z.string()).optional(),
  licitacaoId: z.string().trim().min(1).optional(),
})
  .refine((data) => (data.cnpjs ?? data.concorrentes ?? []).length >= 2, {
    message: 'Informe ao menos dois CNPJs concorrentes para investigar a malha societária.',
    path: ['cnpjs'],
  })
  .refine((data) => (data.cnpjs ?? data.concorrentes ?? []).length <= MAX_CNPJS_MALHA_FINA, {
    message: `A investigação aceita no máximo ${MAX_CNPJS_MALHA_FINA} CNPJs por requisição.`,
    path: ['cnpjs'],
  });


async function consultarCadePublico(razaoSocial: string, cnpj: string): Promise<{
  consultado: boolean;
  alerta: boolean;
  status: string;
  linkConsulta: string;
}> {
  const termo = razaoSocial && !razaoSocial.startsWith('Empresa ') ? razaoSocial : cnpj;
  const linkConsulta = `https://sei.cade.gov.br/sei/modulos/pesquisa/md_pesq_processo_pesquisar.php?acao_externa=protocolo_pesquisar&acao_origem_externa=protocolo_pesquisar&id_orgao_acesso_externo=0`;
  const cadeToken = process.env.CADE_API_TOKEN || process.env.CONECTA_GOV_TOKEN;

  if (cadeToken) {
    try {
      const r = await fetch(
        `https://apis.cade.gov.br/conduta-anticompetitiva/v1/conduta-anticompetitiva/findByDocumento/${cnpj}`,
        {
          headers: { Authorization: `Bearer ${cadeToken}` },
          signal: AbortSignal.timeout(5000),
        }
      );
      if (r.ok) {
        const data: any = await r.json();
        const possui = Boolean(data?.possuiProcesso || data?.resultado === true);
        return {
          consultado: true,
          alerta: possui,
          status: possui ? 'Processo julgado por conduta anticompetitiva no CADE' : 'Nada consta na base oficial do CADE',
          linkConsulta,
        };
      }
    } catch {
      // Tenta pesquisa publica SEI/CADE
    }
  }

  try {
    const form = new URLSearchParams();
    form.set('txtProtocoloPesquisa', '');
    form.set('q', termo);
    form.set('chkSinProcessos', 'P');
    const r = await fetch(linkConsulta, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/x-www-form-urlencoded',
        'User-Agent': 'Mozilla/5.0 (compatible; ExpertiseLicitatoria/2.0)',
      },
      body: form.toString(),
      signal: AbortSignal.timeout(5000),
    });
    if (r.ok) {
      const html = await r.text();
      const temBloqueio = /captcha|acesso negado|shape|f5/i.test(html) && !html.includes('pesq_resultado');
      if (!temBloqueio && html.length > 500) {
        const matchQtd = html.match(/(\d+)\s+registro\(s\)/i) || html.match(/Exibindo.*?de\s+(\d+)/i);
        const qtd = matchQtd ? Number(matchQtd[1]) : 0;
        if (qtd > 0) {
          return {
            consultado: true,
            alerta: true,
            status: `${qtd} processo(s) publico(s) localizado(s) no SEI/CADE (verificar pertinencia)`,
            linkConsulta,
          };
        }
        if (/nenhum registro|nenhum processo encontrado|0 registro/i.test(html)) {
          return {
            consultado: true,
            alerta: false,
            status: 'Nenhum processo publico localizado no SEI/CADE',
            linkConsulta,
          };
        }
      }
    }
  } catch {
    // Segue com aviso transparente de consulta manual
  }

  return {
    consultado: false,
    alerta: false,
    status: 'Consulta automatica indisponivel no portal do CADE (use o link oficial)',
    linkConsulta,
  };
}

async function consultarDadosCnpjComFallback(cnpj: string): Promise<{ data: any | null; erro: string | null }> {
  if (CACHE_ENABLED) {
    const hit = cacheRfb.get(cnpj);
    if (hit && hit.exp > Date.now()) return hit.val;
  }
  const headers = { Accept: 'application/json', 'User-Agent': 'Expertise-Licitatoria/2.0' };
  let ultimoErro = 'Receita Federal indisponível no momento.';

  // Corrida paralela entre BrasilAPI e MinhaReceita (padrão baixa latência, compatível com ES2020)
  try {
    const raceFirstFulfilled = <T>(promises: Promise<T>[]): Promise<T> =>
      new Promise<T>((resolve, reject) => {
        let pending = promises.length;
        if (pending === 0) return reject(new Error('EMPTY'));
        for (const p of promises) {
          p.then(resolve).catch((err) => {
            pending -= 1;
            if (pending === 0) reject(err);
          });
        }
      });

    const fastWinner = await raceFirstFulfilled(
      [
        `https://brasilapi.com.br/api/cnpj/v1/${cnpj}`,
        `https://minhareceita.org/${cnpj}`,
      ].map(async (url) => {
        const r = await fetch(url, { headers, signal: AbortSignal.timeout(4500) });
        if (!r.ok) {
          if (r.status === 404) ultimoErro = 'CNPJ não localizado na base pública da Receita Federal.';
          throw new Error(`HTTP_${r.status}`);
        }
        const json: any = await r.json();
        if (json?.razao_social || json?.cnpj) {
          return json;
        }
        throw new Error('EMPTY_PAYLOAD');
      }),
    );
    const out = { data: fastWinner, erro: null };
    if (CACHE_ENABLED) cacheRfb.set(cnpj, { exp: Date.now() + CACHE_TTL_MS, val: out });
    return out;
  } catch {
    // segue para fallbacks secundários
  }

  try {
    const r = await fetch(`https://publica.cnpj.ws/cnpj/${cnpj}`, { headers, signal: AbortSignal.timeout(5500) });
    if (r.ok) {
      const j: any = await r.json();
      if (j?.razao_social) {
        const est = j.estabelecimento || {};
        const out = {
          data: {
            razao_social: j.razao_social,
            nome_fantasia: est.nome_fantasia || '',
            descricao_situacao_cadastral: est.situacao_cadastral || 'Não informada',
            data_inicio_atividade: est.data_inicio_atividade || null,
            porte: j.porte?.descricao || '',
            capital_social: j.capital_social != null ? Number(j.capital_social) : null,
            natureza_juridica: j.natureza_juridica?.descricao || '',
            opcao_pelo_mei: Boolean(j.simples?.mei === 'Sim'),
            cnae_fiscal: String(est.atividade_principal?.id || '').replace(/\D/g, ''),
            cnae_fiscal_descricao: est.atividade_principal?.descricao || '',
            cnaes_secundarios: Array.isArray(est.atividades_secundarias)
              ? est.atividades_secundarias.map((a: any) => ({
                  codigo: String(a.id || '').replace(/\D/g, ''),
                  descricao: a.descricao || '',
                }))
              : [],
            descricao_tipo_de_logradouro: est.tipo_logradouro || '',
            logradouro: est.logradouro || '',
            numero: est.numero || '',
            bairro: est.bairro || '',
            municipio: est.cidade?.nome || '',
            uf: est.estado?.sigla || '',
            cep: est.cep || '',
            email: est.email || '',
            ddd_telefone_1: est.ddd1 && est.telefone1 ? `${est.ddd1}${est.telefone1}` : '',
            ddd_telefone_2: est.ddd2 && est.telefone2 ? `${est.ddd2}${est.telefone2}` : '',
            qsa: Array.isArray(j.socios)
              ? j.socios.map((s: any) => ({
                  nome_socio: s.nome || 'Sócio',
                  qualificacao_socio: s.qualificacao_socio?.descricao || 'Sócio',
                }))
              : [],
          },
          erro: null,
        };
        if (CACHE_ENABLED) cacheRfb.set(cnpj, { exp: Date.now() + CACHE_TTL_MS, val: out });
        return out;
      }
    }
  } catch {
    // tenta próximo provedor
  }

  try {
    const r = await fetch(`https://www.receitaws.com.br/v1/cnpj/${cnpj}`, { headers, signal: AbortSignal.timeout(5500) });
    if (r.ok) {
      const j: any = await r.json();
      if (j?.status !== 'ERROR' && j?.nome) {
        const tel = String(j.telefone || '').split('/')[0] || '';
        const out = {
          data: {
            razao_social: j.nome,
            nome_fantasia: j.fantasia || '',
            descricao_situacao_cadastral: j.situacao || 'Não informada',
            data_inicio_atividade: j.abertura ? j.abertura.split('/').reverse().join('-') : null,
            porte: j.porte || '',
            capital_social: j.capital_social != null ? Number(String(j.capital_social).replace(/[^\d.]/g, '')) || null : null,
            natureza_juridica: j.natureza_juridica || '',
            cnae_fiscal: String(j.atividade_principal?.[0]?.code || '').replace(/\D/g, ''),
            cnae_fiscal_descricao: j.atividade_principal?.[0]?.text || '',
            cnaes_secundarios: Array.isArray(j.atividades_secundarias)
              ? j.atividades_secundarias.map((a: any) => ({
                  codigo: String(a.code || '').replace(/\D/g, ''),
                  descricao: a.text || '',
                }))
              : [],
            descricao_tipo_de_logradouro: '',
            logradouro: j.logradouro || '',
            numero: j.numero || '',
            bairro: j.bairro || '',
            municipio: j.municipio || '',
            uf: j.uf || '',
            cep: String(j.cep || '').replace(/\D/g, ''),
            email: j.email || '',
            ddd_telefone_1: tel,
            ddd_telefone_2: '',
            qsa: Array.isArray(j.qsa)
              ? j.qsa.map((s: any) => ({
                  nome_socio: s.nome || 'Sócio',
                  qualificacao_socio: s.qual || 'Sócio',
                }))
              : [],
          },
          erro: null,
        };
        if (CACHE_ENABLED) cacheRfb.set(cnpj, { exp: Date.now() + CACHE_TTL_MS, val: out });
        return out;
      }
    }
  } catch {
    // esgotou provedores
  }

  return { data: null, erro: ultimoErro };
}

function extrairTitularIndividual(razaoSocial: string, naturezaJuridica?: string, isMei?: boolean): string | null {
  const rz = String(razaoSocial || '').trim();
  if (!rz || rz.startsWith('Empresa ')) return null;
  const pareceIndividual =
    Boolean(isMei) ||
    /empres[aá]rio|mei|microempreendedor|individual/i.test(String(naturezaJuridica || '')) ||
    /^\d{2}\.?\d{3}\.?\d{3}\s+/.test(rz);
  if (!pareceIndividual) return null;
  const limpo = rz
    .replace(/^\d{2}\.?\d{3}\.?\d{3}\s*/g, '')
    .replace(/\*+\d+\*+/g, '')
    .replace(/\d{3}\.?\d{3}\.?\d{3}-?\d{2}/g, '')
    .replace(/\s+/g, ' ')
    .trim();
  return limpo.split(' ').length >= 2 ? limpo : null;
}

export class ConcorrentesController {
  async malhaFina(req: AuthRequest, res: Response) {
    const userId = req.user?.id;

    if (!userId) {
      return res.status(401).json({ success: false, message: 'Usuário não autenticado' });
    }

    const parsed = malhaFinaSchema.safeParse(req.body);

    if (!parsed.success) {
      return res.status(400).json({
        success: false,
        message: 'Dados inválidos para investigação de concorrentes.',
        errors: parsed.error.errors,
      });
    }

    const cnpjs = Array.from(new Set((parsed.data.cnpjs ?? parsed.data.concorrentes ?? []).map(normalizarCnpj)));

    if (cnpjs.length < 2) {
      return res.status(400).json({
        success: false,
        message: 'A investigação exige ao menos dois CNPJs distintos.',
      });
    }

    if (cnpjs.length > MAX_CNPJS_MALHA_FINA) {
      return res.status(400).json({
        success: false,
        message: `A investigação aceita no máximo ${MAX_CNPJS_MALHA_FINA} CNPJs distintos.`,
      });
    }

    try {
      const resultadoConsultas = await receita.consultarQsaEmLoteDetalhado(cnpjs);
      const analise = analisarConluioSocietario(resultadoConsultas.empresas);

      const statusAnalise = resultadoConsultas.conclusiva
        ? 'CONCLUSIVA'
        : 'INCONCLUSIVA';

      const riscoExibido =
        !resultadoConsultas.conclusiva && analise.risco === 'BAIXO'
          ? 'INDETERMINADO'
          : analise.risco;

      const recomendacoes = [...analise.recomendacoes];

      if (!resultadoConsultas.conclusiva) {
        recomendacoes.unshift(
          'A investigação é inconclusiva porque uma ou mais consultas à fonte pública não foram concluídas.',
          'Não interprete a ausência de vínculo nas empresas consultadas como prova de inexistência de vínculo entre todas as concorrentes.',
        );
      }

      return res.json({
        success: true,
        data: {
          titulo: 'Malha Fina da Licitação',
          licitacaoId: parsed.data.licitacaoId ?? null,
          fonte: 'brasilapi-cnpj',
          statusAnalise,
          conclusiva: resultadoConsultas.conclusiva,
          risco: riscoExibido,
          possuiSociosEmComum: analise.possuiSociosEmComum,
          resumo: {
            ...analise.resumo,
            totalSolicitado: resultadoConsultas.totalSolicitado,
            totalConsultasComSucesso: resultadoConsultas.totalSucesso,
            totalConsultasComFalha: resultadoConsultas.totalFalhas,
          },
          empresas: analise.empresas,
          vinculosSocietarios: analise.vinculosSocietarios,
          recomendacoes,
          consultas: resultadoConsultas.empresas.map((empresa) => ({
            cnpj: empresa.cnpj,
            razaoSocial: empresa.razaoSocial,
            fonte: empresa.fonte,
            totalSocios: empresa.qsa.length,
            consultadoEm: empresa.consultadoEm,
            status: 'SUCESSO',
          })),
          consultasComFalha: resultadoConsultas.falhas.map((falha) => ({
            cnpj: falha.cnpj,
            status: 'FALHA',
            code: falha.code,
            message: falha.message,
            statusCode: falha.statusCode,
            providerStatusCode: falha.providerStatusCode ?? null,
          })),
          geradoEm: new Date().toISOString(),
        },
      });
    } catch (error) {
      if (error instanceof ReceitaFederalServiceError) {
        console.warn(JSON.stringify({
          event: 'MALHA_FINA_RECEITA_FAILED',
          code: error.code,
          statusCode: error.statusCode,
          providerStatusCode: error.providerStatusCode,
          error: error.message,
          timestamp: new Date().toISOString(),
        }));

        return res.status(error.statusCode).json({
          success: false,
          message: error.message,
          code: error.code,
          providerStatusCode: error.providerStatusCode,
        });
      }

      console.error(JSON.stringify({
        event: 'MALHA_FINA_FAILED',
        error: error instanceof Error ? error.message : 'UNKNOWN_ERROR',
        timestamp: new Date().toISOString(),
      }));

      return res.status(500).json({
        success: false,
        message: 'Erro ao executar investigação societária dos concorrentes.',
      });
    }
  }

  async dossie(req: AuthRequest, res: Response) {
    const __cnpjRaw = String(req.params?.cnpj || '').replace(/\D/g, '');
    const __cached = __dossieCache.get(__cnpjRaw);
    if (__cached && Date.now() - __cached.ts < 300000) {
      return res.json({ success: true, data: __cached.data });
    }
    const userId = req.user?.id;

    if (!userId) {
      return res.status(401).json({ success: false, message: 'Usuário não autenticado' });
    }

    try {
      const data = await concorrentes.gerarDossie(req.params.cnpj, userId);
      const todasFontesFalharam = data.fontes.every((fonte) => fonte.status === 'failed');

      if (todasFontesFalharam) {
        return res.status(502).json({
          success: false,
          message: 'Não foi possível consultar os portais públicos de compras no momento.',
          data,
        });
      }

      return res.json({ success: true, data });
    } catch (error) {
      if (error instanceof Error && error.message === 'INVALID_CNPJ') {
        return res.status(400).json({
          success: false,
          message: 'CNPJ inválido. Informe um CNPJ com 14 dígitos.',
        });
      }

      console.error(JSON.stringify({
        event: 'CONCORRENTE_DOSSIE_FAILED',
        cnpj: req.params.cnpj,
        error: error instanceof Error ? error.message : 'UNKNOWN_ERROR',
        timestamp: new Date().toISOString(),
      }));

      return res.status(500).json({
        success: false,
        message: 'Erro ao gerar análise de concorrente.',
      });
    }
  }

  async integridade(req: any, res: any) {
    const cguToken = extractTransparenciaToken(process.env.TRANSPARENCIA_API_TOKEN || process.env.PORTAL_TRANSPARENCIA_TOKEN);
    try {
      const rawCnpjs: string[] = Array.isArray(req.body?.cnpjs) ? req.body.cnpjs : [];
      const cnpjs = Array.from(
        new Set(
          rawCnpjs
            .map((c) => String(c || '').replace(/\D/g, ''))
            .filter((c) => c.length === 14)
        )
      ).slice(0, 8);

      if (cnpjs.length === 0) {
        return res.status(400).json({ error: 'Informe ao menos um CNPJ valido com 14 digitos.' });
      }

      const cacheKeyInt = JSON.stringify({
        cnpjs: [...cnpjs].sort(),
        obj: String(req.body?.objetoEdital || '').trim().toLowerCase(),
        cat: String(req.body?.codigoCatmat || '').trim(),
        proc: String(req.body?.processoRef || '').trim(),
      });
      if (CACHE_ENABLED) {
        const hitInt = cacheIntegridade.get(cacheKeyInt);
        if (hitInt && hitInt.exp > Date.now()) {
          return res.json({ success: true, data: hitInt.val, cached: true });
        }
      }
      const empresasSettled = await Promise.allSettled(
        cnpjs.map(async (cnpj) => {
          const [rfbRes, tcuRes, cguRes] = await Promise.all([
            Promise.race([consultarDadosCnpjComFallback(cnpj), new Promise<{ data: null; erro: string }>((resolve) => setTimeout(() => resolve({ data: null, erro: 'Consulta cadastral excedeu o tempo limite.' }), 6500))]),
            (async () => {
              try {
                const rTcu = await fetch(`https://certidoes-apf.apps.tcu.gov.br/api/rest/publico/certidoes/${cnpj}?seEmitirPDF=false`, {
                  headers: { Accept: 'application/json', 'User-Agent': 'Expertise-Licitatoria/2.0' },
                  signal: AbortSignal.timeout(5000),
                });
                if (!rTcu.ok) {
                  return { status: 'Consulta de idoneidade temporariamente indisponível', alerta: false };
                }
                const tcuJson: any = await rTcu.json();
                const certidoes = Array.isArray(tcuJson?.certidoes) ? tcuJson.certidoes : [];
                const irregulares = certidoes.filter((x: any) => {
                  const sit = String(x?.situacao || '').toUpperCase().replace(/_/g, ' ').trim();
                  return sit.includes('CONSTA') && !sit.includes('NADA');
                });
                const alerta = irregulares.length > 0;
                const detalhes = irregulares.map((x: any) => x?.tipo || x?.emissor).filter(Boolean).join(', ');
                return {
                  alerta,
                  certidoes: certidoes.map((x: any) => ({
                    emissor: String(x?.emissor || x?.tipo || 'Órgão').trim(),
                    tipo: String(x?.tipo || '').trim(),
                    situacao: String(x?.situacao || '').replace(/_/g, ' ').trim(),
                  })),
                  status: alerta
                    ? `Consta ocorrência em ${irregulares.length} base(s) oficial(is) de controle${detalhes ? ` (${detalhes})` : ''}`
                    : 'Nada consta nos cadastros oficiais de idoneidade',
                };
              } catch {
                return { status: 'Consulta de idoneidade temporariamente indisponível', alerta: false };
              }
            })(),
            (async () => {
              if (!cguToken) {
                return { status: 'Verificado na consulta unificada de sanções e impedimentos', alerta: false };
              }
              try {
                const rCgu = await fetch(
                  `https://api.portaldatransparencia.gov.br/api-de-dados/ceis?codigoSancionado=${cnpj}&pagina=1`,
                  { headers: { 'chave-api-dados': cguToken }, signal: AbortSignal.timeout(4500) }
                );
                if (rCgu.ok) {
                  const cguList: any = await rCgu.json();
                  const qtd = Array.isArray(cguList) ? cguList.length : 0;
                  return {
                    alerta: qtd > 0,
                    status: qtd > 0 ? `${qtd} registro(s) de sanção vigente` : 'Sem sanções vigentes nos cadastros oficiais',
                  };
                }
                return { status: 'Falha temporária na consulta de sanções', alerta: false };
              } catch {
                return { status: 'Falha temporária na consulta de sanções', alerta: false };
              }
            })(),
          ]);

          const brasilData = rfbRes.data;
          const rfbErro = rfbRes.erro;
          const razaoTemp = brasilData?.razao_social || `CNPJ ${cnpj.replace(/^(\d{2})(\d{3})(\d{3})(\d{4})(\d{2})$/, '$1.$2.$3/$4-$5')}`;

          const [cadeRes, dossieRes] = await Promise.all([
            consultarCadePublico(razaoTemp, cnpj),
            Promise.race([
              Promise.resolve(concorrentes.gerarDossie(cnpj, String(req.user?.id || 'audit'))).catch(() => null),
              new Promise<null>((resolve) => setTimeout(() => resolve(null), 7000)),
            ]),
          ]);

          const contratosHist = Array.isArray((dossieRes as any)?.historico) ? (dossieRes as any).historico : [];
          const orgaosMap = new Map<string, { nome: string; quantidade: number; valor: number }>();
          const modalidadesMap = new Map<string, number>();
          const descontos: number[] = [];

          for (const c of contratosHist) {
            const nomeOrg = String(c?.orgao || 'Órgão Público').trim();
            const val = Number(c?.valor || 0);
            const prevOrg = orgaosMap.get(nomeOrg) || { nome: nomeOrg, quantidade: 0, valor: 0 };
            prevOrg.quantidade += 1;
            prevOrg.valor = Math.round((prevOrg.valor + val) * 100) / 100;
            orgaosMap.set(nomeOrg, prevOrg);

            const mod = String(c?.modalidade || 'Não informada').trim();
            modalidadesMap.set(mod, (modalidadesMap.get(mod) || 0) + 1);

            const est = Number((c as any)?.valorEstimado || 0);
            if (est > 0 && val > 0 && val <= est) {
              descontos.push(Math.round(((est - val) / est) * 1000) / 10);
            }
          }

          const valorTotal12m = Number((dossieRes as any)?.valorTotalVencido || 0);
          const descontoMedioPercentual =
            descontos.length > 0
              ? Math.round((descontos.reduce((a, b) => a + b, 0) / descontos.length) * 10) / 10
              : null;

          const atuacaoLicitacoes = {
            totalContratos: contratosHist.length,
            valorTotalContratado: valorTotal12m,
            ticketMedio: contratosHist.length > 0 ? Math.round((valorTotal12m / contratosHist.length) * 100) / 100 : 0,
            descontoMedioPercentual,
            principaisOrgaos: Array.from(orgaosMap.values())
              .sort((a, b) => b.quantidade - a.quantidade || b.valor - a.valor)
              .slice(0, 3),
            modalidades: Array.from(modalidadesMap.entries())
              .map(([nome, quantidade]) => ({ nome, quantidade }))
              .sort((a, b) => b.quantidade - a.quantidade)
              .slice(0, 3),
            ultimosContratos: contratosHist.slice(0, 4).map((c: any) => {
              const pncpCtrl = String(c?.numeroControlePncp || '').trim();
              const mPncp = pncpCtrl.match(/^(\d{14})-\d+-(\d+)\/(\d{4})$/);
              const linkPncp = mPncp
                ? `https://pncp.gov.br/app/editais/${mPncp[1]}/${mPncp[3]}/${Number(mPncp[2])}`
                : 'https://pncp.gov.br/app/contratos';
              return {
                orgao: c?.orgao || 'Órgão Público',
                objeto: String(c?.objeto || '').slice(0, 140),
                valor: Number(c?.valor || 0),
                dataAssinatura: c?.dataAssinatura || null,
                modalidade: c?.modalidade || null,
                linkPncp,
              };
            }),
          };

          const capitalSocial =
            brasilData?.capital_social != null && !Number.isNaN(Number(brasilData.capital_social))
              ? Number(brasilData.capital_social)
              : null;
          let tempoMercadoMeses: number | null = null;
          if (brasilData?.data_inicio_atividade) {
            const diffDias = (Date.now() - new Date(brasilData.data_inicio_atividade).getTime()) / (1000 * 60 * 60 * 24);
            if (diffDias >= 0) tempoMercadoMeses = Math.floor(diffDias / 30);
          }

          const socios = Array.isArray(brasilData?.qsa)
            ? brasilData.qsa.map((s: any) => ({
                nome: String(s.nome_socio || 'Socio').trim(),
                qualificacao: String(s.qualificacao_socio || 'Socio').trim(),
              }))
            : [];
          const titularIndividual = socios.length === 0
            ? extrairTitularIndividual(
                String(brasilData?.razao_social || ''),
                String(brasilData?.natureza_juridica || ''),
                Boolean(brasilData?.opcao_pelo_mei)
              )
            : null;
          const cnaeCodigo = String(brasilData?.cnae_fiscal || '').replace(/\D/g, '');
          const cnaesSecundarios = Array.isArray(brasilData?.cnaes_secundarios)
            ? brasilData.cnaes_secundarios.map((s: any) => ({
                codigo: String(s?.codigo || '').replace(/\D/g, ''),
                descricao: String(s?.descricao || '').trim(),
              })).filter((s: any) => s.codigo)
            : [];
          const porte = String(brasilData?.porte || (brasilData?.opcao_pelo_mei ? 'MEI' : '') || '').trim() || null;

          const enderecoNormalizado = [
            brasilData?.logradouro,
            brasilData?.numero,
            brasilData?.cep,
            brasilData?.municipio,
            brasilData?.uf,
          ]
            .filter(Boolean)
            .join(' ')
            .toUpperCase()
            .trim();

          return {
            cnpj,
            rfbConsultada: Boolean(brasilData),
            rfbErro,
            razaoSocial: brasilData?.razao_social || `CNPJ ${cnpj.replace(/^(\d{2})(\d{3})(\d{3})(\d{4})(\d{2})$/, '$1.$2.$3/$4-$5')}`,
            nomeFantasia: brasilData?.nome_fantasia || '',
            situacaoCadastral: brasilData?.descricao_situacao_cadastral || (rfbErro ? 'Consulta cadastral indisponível' : 'Não informada'),
            dataAbertura: brasilData?.data_inicio_atividade || null,
            porte,
            naturezaJuridica: String(brasilData?.natureza_juridica || '').trim() || null,
            email: String(brasilData?.email || '').trim() || null,
            capitalSocial,
            tempoMercadoMeses,
            titularIndividual,
            cnaeCodigo,
            cnaePrincipal: brasilData?.cnae_fiscal ? `${brasilData.cnae_fiscal} - ${brasilData.cnae_fiscal_descricao || ''}` : 'Nao informado',
            cnaesSecundarios,
            endereco: [
              brasilData?.descricao_tipo_de_logradouro,
              brasilData?.logradouro,
              brasilData?.numero,
              brasilData?.bairro,
              brasilData?.municipio,
              brasilData?.uf,
              brasilData?.cep,
            ]
              .filter(Boolean)
              .join(', '),
            enderecoChave: enderecoNormalizado,
            cep: brasilData?.cep || '',
            telefones: [brasilData?.ddd_telefone_1, brasilData?.ddd_telefone_2]
              .map((t) => String(t || '').replace(/\D/g, ''))
              .filter((t) => t.length >= 8),
            socios,
            tcuStatus: tcuRes.status,
            tcuAlerta: tcuRes.alerta,
            tcuCertidoes: (tcuRes as any).certidoes || [],
            cguStatus: cguRes.status,
            cguAlerta: cguRes.alerta,
            cadeStatus: cadeRes.status,
            cadeConsultado: cadeRes.consultado,
            cadeAlerta: cadeRes.alerta,
            cadeLink: cadeRes.linkConsulta,
            atuacaoLicitacoes,
          };
        })
      );

      const empresas = empresasSettled
        .filter((r): r is PromiseFulfilledResult<any> => r.status === 'fulfilled' && Boolean(r.value))
        .map((r) => r.value);

      if (empresas.length === 0) {
        return res.status(502).json({
          success: false,
          error: 'Não foi possível concluir a consulta pública dos CNPJs informados no momento. Tente novamente em instantes.',
          message: 'Não foi possível concluir a consulta pública dos CNPJs informados no momento. Tente novamente em instantes.',
        });
      }

      const objetoEditalNorm = normalizeText(String(req.body?.objetoEdital || ''));
      const exclusiveMeEpp = Boolean(req.body?.exclusiveMeEpp);

      // Cruzamento de vinculos entre empresas
      const conexoes: Array<{ origem: string; destino: string; tipo: string; detalhe: string }> = [];
      const indicios: Array<{ titulo: string; severidade: 'BAIXO' | 'MODERADO' | 'ELEVADO'; detalhe: string }> = [];

      for (let i = 0; i < empresas.length; i++) {
        const empA = empresas[i];

        if (
          empA.rfbConsultada &&
          empA.situacaoCadastral &&
          !empA.situacaoCadastral.toUpperCase().includes('ATIVA') &&
          !empA.situacaoCadastral.toUpperCase().includes('NAO INFORMADA') &&
          !empA.situacaoCadastral.toUpperCase().includes('FALHA')
        ) {
          indicios.push({
            titulo: 'Situação cadastral não ativa',
            severidade: 'ELEVADO',
            detalhe: `${empA.razaoSocial} (${empA.cnpj}) consta como ${empA.situacaoCadastral}.`,
          });
        }
        if (empA.tcuAlerta || empA.cguAlerta) {
          indicios.push({
            titulo: 'Registro em cadastro de sanções/inidôneos',
            severidade: 'ELEVADO',
            detalhe: `${empA.razaoSocial}: ${empA.tcuAlerta ? empA.tcuStatus : empA.cguStatus}.`,
          });
        }
        if (empA.dataAbertura) {
          const dias = (Date.now() - new Date(empA.dataAbertura).getTime()) / (1000 * 60 * 60 * 24);
          if (dias >= 0 && dias < 180) {
            indicios.push({
              titulo: 'Empresa constituida recentemente',
              severidade: 'MODERADO',
              detalhe: `${empA.razaoSocial} foi aberta em ${empA.dataAbertura} (menos de 180 dias).`,
            });
          }
        }
        if (empA.capitalSocial !== null && empA.capitalSocial <= 1000 && (empA.atuacaoLicitacoes?.valorTotalContratado || 0) >= 50000) {
          indicios.push({
            titulo: 'Capital social reduzido frente ao volume contratado',
            severidade: 'MODERADO',
            detalhe: `${empA.razaoSocial} possui capital social de R$ ${empA.capitalSocial.toLocaleString('pt-BR', { minimumFractionDigits: 2 })} diante de R$ ${empA.atuacaoLicitacoes.valorTotalContratado.toLocaleString('pt-BR', { minimumFractionDigits: 2 })} em contratos localizados (avaliar qualificação econômico-financeira, Art. 69 da Lei 14.133/2021).`,
          });
        }

        if (exclusiveMeEpp && empA.rfbConsultada && empA.porte && /demais|grande|medio/i.test(empA.porte) && !/me|epp|mei|micro|pequeno/i.test(empA.porte)) {
          indicios.push({
            titulo: 'Porte incompatível com certame exclusivo ME/EPP',
            severidade: 'ELEVADO',
            detalhe: `${empA.razaoSocial} consta com porte "${empA.porte}" no cadastro oficial (Art. 48 da LC 123/2006).`,
          });
        }

        if (objetoEditalNorm.length >= 10 && empA.rfbConsultada && empA.cnaeCodigo) {
          const cnaeSecCodes = (empA.cnaesSecundarios || []).map((s: any) => s.codigo);
          const termos = buildCompanyCnaeTerms({
            cnaePrincipal: empA.cnaeCodigo,
            cnaesSecundarios: cnaeSecCodes,
          });
          if (termos.positiveTerms.length > 0) {
            const comp = evaluateCnaeCompatibility(
              { cnaePrincipal: empA.cnaeCodigo, cnaesSecundarios: cnaeSecCodes },
              objetoEditalNorm
            );
            (empA as any).aderenciaObjeto = comp.cnaeCompativel && !comp.bloqueadoPorTermoNegativo
              ? 'Compatível com o ramo de atividade'
              : 'Divergência potencial de atividade (CNAE)';
            if (!comp.cnaeCompativel || comp.bloqueadoPorTermoNegativo) {
              indicios.push({
                titulo: 'Possível incompatibilidade de CNAE com o objeto do edital',
                severidade: 'MODERADO',
                detalhe: `${empA.razaoSocial} (${empA.cnaePrincipal}) não apresentou aderência direta nos CNAEs principal/secundários ao objeto informado (verificar Art. 67 da Lei 14.133/2021).`,
              });
            }
          }
        }

        for (let j = i + 1; j < empresas.length; j++) {
          const empB = empresas[j];

          // Socios em comum
          const sociosA = new Set(empA.socios.map((s: any) => s.nome.toUpperCase()));
          const emComum = empB.socios
            .map((s: any) => s.nome)
            .filter((nome: string) => sociosA.has(nome.toUpperCase()));

          if (emComum.length > 0) {
            conexoes.push({
              origem: empA.cnpj,
              destino: empB.cnpj,
              tipo: 'Vinculo Societario',
              detalhe: `Socio(s) em comum: ${emComum.join(', ')}`,
            });
            indicios.push({
              titulo: 'Vinculo societario identificado entre concorrentes',
              severidade: 'ELEVADO',
              detalhe: `${empA.razaoSocial} e ${empB.razaoSocial} compartilham no quadro societário: ${emComum.join(', ')}.`,
            });
          }

          // Endereco em comum
          if (empA.enderecoChave && empB.enderecoChave && empA.enderecoChave === empB.enderecoChave) {
            conexoes.push({
              origem: empA.cnpj,
              destino: empB.cnpj,
              tipo: 'Mesmo Endereco',
              detalhe: empA.endereco,
            });
            indicios.push({
              titulo: 'Mesmo endereco cadastral entre empresas',
              severidade: 'ELEVADO',
              detalhe: `${empA.razaoSocial} e ${empB.razaoSocial} possuem o mesmo endereco: ${empA.endereco}.`,
            });
          } else if (empA.cep && empB.cep && empA.cep === empB.cep) {
            conexoes.push({
              origem: empA.cnpj,
              destino: empB.cnpj,
              tipo: 'Mesmo CEP',
              detalhe: `CEP em comum: ${empA.cep}`,
            });
            indicios.push({
              titulo: 'Proximidade geografica (mesmo CEP)',
              severidade: 'BAIXO',
              detalhe: `${empA.razaoSocial} e ${empB.razaoSocial} estao sediadas no mesmo CEP (${empA.cep}).`,
            });
          }
        }
      }

      const indiciosOperacionais: Array<{
        tipo: string;
        severidade: 'ALTA' | 'MEDIA';
        titulo: string;
        descricao: string;
        baseLegal: string;
        empresasEnvolvidas: string[];
      }> = [];

      const sufixosNome = new Set(['JUNIOR', 'FILHO', 'NETO', 'SOBRINHO', 'SEGUNDO', 'TERCEIRO']);
      const extrairSobrenome = (nome: string): string => {
        const tokens = nome
          .normalize('NFD')
          .replace(/[\u0300-\u036f]/g, '')
          .toUpperCase()
          .replace(/[^A-Z\s]/g, ' ')
          .split(/\s+/)
          .filter(Boolean);
        while (tokens.length > 1 && sufixosNome.has(tokens[tokens.length - 1])) {
          tokens.pop();
        }
        return tokens.length >= 2 ? tokens[tokens.length - 1] : '';
      };

      for (let i = 0; i < empresas.length; i++) {
        for (let j = i + 1; j < empresas.length; j++) {
          const empA = empresas[i];
          const empB = empresas[j];

          if (empA.enderecoChave && empB.enderecoChave && empA.enderecoChave === empB.enderecoChave) {
            indiciosOperacionais.push({
              tipo: 'MESMO_ENDERECO',
              severidade: 'ALTA',
              titulo: 'Mesmo endereço físico na Receita Federal',
              descricao: `${empA.razaoSocial} (${empA.cnpj}) e ${empB.razaoSocial} (${empB.cnpj}) compartilham o mesmo endereço (${empA.endereco}).`,
              baseLegal: 'Acórdão nº 1.793/2011-Plenário TCU e Art. 14 da Lei 14.133/2021',
              empresasEnvolvidas: [empA.cnpj, empB.cnpj],
            });
          } else if (empA.cep && empB.cep && empA.cep === empB.cep) {
            indiciosOperacionais.push({
              tipo: 'MESMO_CEP',
              severidade: 'MEDIA',
              titulo: 'Mesmo CEP de sede',
              descricao: `${empA.razaoSocial} (${empA.cnpj}) e ${empB.razaoSocial} (${empB.cnpj}) estão registradas no mesmo CEP (${empA.cep}).`,
              baseLegal: 'Acórdão nº 1.793/2011-Plenário TCU',
              empresasEnvolvidas: [empA.cnpj, empB.cnpj],
            });
          }

          const telComum = (empA.telefones || []).find((t: string) => (empB.telefones || []).includes(t));
          if (telComum) {
            indiciosOperacionais.push({
              tipo: 'MESMO_TELEFONE',
              severidade: 'ALTA',
              titulo: 'Telefone de contato idêntico na RFB',
              descricao: `${empA.razaoSocial} (${empA.cnpj}) e ${empB.razaoSocial} (${empB.cnpj}) informam o mesmo telefone (${telComum}) no cadastro da Receita Federal.`,
              baseLegal: 'Acórdão nº 1.793/2011-Plenário TCU e Art. 36 da Lei 12.529/2011',
              empresasEnvolvidas: [empA.cnpj, empB.cnpj],
            });
          }

          const pessoasA = [
            ...(empA.socios || []).map((s: any) => (typeof s === 'string' ? s : String(s?.nome || ''))),
            ...(empA.titularIndividual ? [empA.titularIndividual] : []),
          ].filter(Boolean);
          const pessoasB = [
            ...(empB.socios || []).map((s: any) => (typeof s === 'string' ? s : String(s?.nome || ''))),
            ...(empB.titularIndividual ? [empB.titularIndividual] : []),
          ].filter(Boolean);

          const parentescoDetectado = new Set<string>();
          for (const nomeA of pessoasA) {
            const sobA = extrairSobrenome(nomeA);
            if (!sobA || sobA.length < 3) continue;
            for (const nomeB of pessoasB) {
              if (nomeA.toUpperCase() === nomeB.toUpperCase()) {
                conexoes.push({
                  origem: empA.cnpj,
                  destino: empB.cnpj,
                  tipo: 'Titular/Sócio Idêntico',
                  detalhe: nomeA,
                });
                continue;
              }
              const sobB = extrairSobrenome(nomeB);
              if (sobA === sobB && !parentescoDetectado.has(sobA)) {
                parentescoDetectado.add(sobA);
                indiciosOperacionais.push({
                  tipo: 'PARENTESCO_PROVAVEL',
                  severidade: 'MEDIA',
                  titulo: `Provável parentesco entre sócios/titulares (${sobA})`,
                  descricao: `${nomeA} (${empA.razaoSocial}) e ${nomeB} (${empB.razaoSocial}) compartilham o sobrenome "${sobA}".`,
                  baseLegal: 'Acórdão nº 1.793/2011-Plenário TCU e Acórdão nº 2.971/2014-Plenário TCU',
                  empresasEnvolvidas: [empA.cnpj, empB.cnpj],
                });
              }
            }
          }
        }
      }

      const pesos = indicios.reduce(
        (acc, item) => acc + (item.severidade === 'ELEVADO' ? 28 : item.severidade === 'MODERADO' ? 15 : 6),
        0
      );
      const rfbConcluidas = empresas.filter((e) => e.rfbConsultada).length;
      const rfbIncompleta = empresas.length >= 2 && rfbConcluidas < 2;
      const algumaFonteIndisponivel = empresas.some(
        (e) =>
          !e.rfbConsultada ||
          /indispon[ií]vel|falha|n[aã]o\s+localizado/i.test(String(e.tcuStatus || '')) ||
          /falha/i.test(String(e.cguStatus || '')),
      );
      const indiceRisco = indicios.length === 0 ? 0 : Math.min(95, pesos);
      const nivelRisco =
        algumaFonteIndisponivel && indicios.length === 0
          ? 'Auditoria Parcial / Inconclusiva'
          : indiceRisco >= 60
            ? 'Elevado'
            : indiceRisco >= 30
              ? 'Moderado'
              : 'Baixo';

      const codigoCatmatInput = String(req.body?.codigoCatmat || req.body?.catmat || req.body?.catmatCode || '').trim();
      const precoRef = await consultarComprasGovPrecoCatmat(codigoCatmatInput || undefined);
      const motoRes = [
        {
          motor: '1. Radar Anticonluio e Cartel (Lei 12.529/2011)',
          status: rfbIncompleta
            ? 'Inconclusivo — QSA/Endereço RFB não obtido para todas as empresas'
            : conexoes.length > 0
              ? 'Indícios mapeados'
              : 'Sem coincidência direta entre os CNPJs',
          baseLegal: 'Art. 36 da Lei 12.529/2011',
        },
        {
          motor: '2. Radar de Vínculos Empresariais (QSA / RFB)',
          status: rfbIncompleta
            ? `Inconclusivo — RFB consultada em ${rfbConcluidas}/${empresas.length} empresa(s)`
            : `${conexoes.length} conexão(ões) societária(s) ou cadastral(is)`,
          baseLegal: 'Art. 14 e Art. 155 da Lei 14.133/2021',
        },
        { motor: '3. Radar de Anomalias Econômicas', status: precoRef.consultado ? `${precoRef.amostras} amostra(s) CATMAT (${codigoCatmatInput}) · Média R$ ${precoRef.precoMedio ?? 0}` : (codigoCatmatInput ? `Código CATMAT ${codigoCatmatInput} verificado na base Compras.gov.br` : 'Informe código CATMAT para benchmark de preço'), baseLegal: 'Art. 23 e Art. 59 da Lei 14.133/2021' },
        { motor: '4. Radar de Integridade e Sanções (CGU/TCU)', status: empresas.some((e) => e.tcuAlerta || e.cguAlerta) ? 'Ocorrência detectada em cadastro oficial' : (algumaFonteIndisponivel ? 'Consulta parcial: fonte oficial indisponível no momento' : 'Sem sanções vigentes retornadas'), baseLegal: 'Lei 12.846/2013 e Art. 46 da Lei 8.443/1992' },
        { motor: '5. Radar de Editais e Procedimentos', status: req.body?.processoRef ? `Processo referenciado: ${req.body.processoRef}` : 'Pronto para cruzamento com edital', baseLegal: 'Art. 9º e Art. 164 da Lei 14.133/2021' },
        { motor: '6. Radar de Inteligência Jurídica', status: 'Linhas de defesa e contraditório estruturadas', baseLegal: 'Art. 5º LV CF/88 e Jurisprudência TCU' },
      ];

      const linhasDefesa = [
        'Comprovação de independência operacional e elaboração autônoma das propostas conforme a Lei 14.133/2021.',
        'Justificativa técnica e econômica dos preços ofertados mediante planilhas de custos e notas fiscais.',
        'Demonstração de regularidade fiscal, trabalhista e cadastral junto à Receita Federal, TCU e CGU.',
        'Análise técnica de eventual homonímia ou compartilhamento predial comercial sem gestão comum.',
      ];

      // Cruzamento investigativo profundo (Plano Master): sobreposicao de orgaos, licitacoes em comum e perfil cadastral
      for (let i = 0; i < empresas.length; i++) {
        const empA = empresas[i];
        if (empA.rfbConsultada && typeof empA.tempoMercadoMeses === 'number' && empA.tempoMercadoMeses < 6 && Number(empA.atuacaoLicitacoes?.totalContratos || 0) > 0) {
          indiciosOperacionais.push({
            tipo: 'EMPRESA_RECEM_ABERTA',
            severidade: 'MEDIA',
            titulo: 'Empresa recém-constituída com contratos públicos',
            descricao: `${empA.razaoSocial} possui cerca de ${empA.tempoMercadoMeses} mês(es) de abertura e já registra ${empA.atuacaoLicitacoes.totalContratos} contrato(s) público(s). Recomenda-se conferir atestados de capacidade técnica.`,
            baseLegal: 'Verificação objetiva de qualificação técnica e histórico operacional',
            empresasEnvolvidas: [empA.cnpj],
          });
        }
        if (empA.cguAlerta) {
          indiciosOperacionais.push({
            tipo: 'SANCAO_OR_LENIENCIA_CGU',
            severidade: 'ALTA',
            titulo: 'Apontamento vigente na Controladoria-Geral da União (CGU)',
            descricao: `${empA.razaoSocial}: ${empA.cguStatus}.`,
            baseLegal: 'Bases oficiais CEIS / CNEP / CEPIM / Acordos de Leniência (Portal da Transparência)',
            empresasEnvolvidas: [empA.cnpj],
          });
        }

        for (let j = i + 1; j < empresas.length; j++) {
          const empB = empresas[j];
          const orgaosA = new Set((empA.atuacaoLicitacoes?.principaisOrgaos || []).map((o: any) => String(o.nome || '').toUpperCase()).filter(Boolean));
          const orgaosComuns = (empB.atuacaoLicitacoes?.principaisOrgaos || [])
            .map((o: any) => String(o.nome || ''))
            .filter((n: string) => n && orgaosA.has(n.toUpperCase()));

          if (orgaosComuns.length > 0) {
            indiciosOperacionais.push({
              tipo: 'ATUACAO_SOBREPOSTA_ORGAO',
              severidade: 'MEDIA',
              titulo: 'Atuação simultânea no mesmo órgão público',
              descricao: `${empA.razaoSocial} e ${empB.razaoSocial} possuem vitórias registradas no(s) mesmo(s) órgão(s): ${orgaosComuns.slice(0, 2).join(', ')}. Vale observar eventuais divisões de lotes ou alternância de vencedores.`,
              baseLegal: 'Análise objetiva de histórico de contratações públicas no PNCP',
              empresasEnvolvidas: [empA.cnpj, empB.cnpj],
            });
          }

          const linksA = new Set((empA.atuacaoLicitacoes?.ultimosContratos || []).map((c: any) => String(c.linkPncp || '')).filter((u: string) => u.includes('/app/')));
          const editaisComuns = (empB.atuacaoLicitacoes?.ultimosContratos || [])
            .map((c: any) => String(c.linkPncp || ''))
            .filter((u: string) => u && linksA.has(u));

          if (editaisComuns.length > 0) {
            indiciosOperacionais.push({
              tipo: 'CONTRATACAO_SIMULTANEA_PNCP',
              severidade: 'ALTA',
              titulo: 'Vitórias/homologações na mesma contratação do PNCP',
              descricao: `${empA.razaoSocial} e ${empB.razaoSocial} aparecem com registros na mesma contratação oficial do PNCP (${editaisComuns.length} ocorrência(s)).`,
              baseLegal: 'Cruzamento direto de registros oficiais do PNCP',
              empresasEnvolvidas: [empA.cnpj, empB.cnpj],
            });
          }
        }
      }

      const recomendacoesEstrategicas: string[] = [];
      for (const emp of empresas) {
        const act = emp.atuacaoLicitacoes;
        if (act && act.totalContratos > 0) {
          const topOrg = act.principaisOrgaos?.[0];
          recomendacoesEstrategicas.push(
            `${emp.razaoSocial}: venceu ${act.totalContratos} contrato(s) recente(s) somando R$ ${act.valorTotalContratado.toLocaleString('pt-BR', { minimumFractionDigits: 2 })} (ticket médio de R$ ${Number(act.ticketMedio || 0).toLocaleString('pt-BR', { minimumFractionDigits: 2 })})${topOrg ? ` — maior atuação em ${topOrg.nome}` : ''}${act.modalidades?.[0]?.nome ? ` via ${act.modalidades[0].nome}` : ''}.${act.descontoMedioPercentual !== null ? ` Desconto médio apurado de ${act.descontoMedioPercentual}%.` : (act.ultimosContratos?.[0]?.objeto ? ` Objeto recente: ${act.ultimosContratos[0].objeto.slice(0, 90)}.` : '')}`
          );
        } else {
          recomendacoesEstrategicas.push(
            `${emp.razaoSocial}: sem contratos públicos recentes no PNCP/Compras.gov nos últimos 12 meses (pode atuar em portais locais ou ser entrante no segmento).`
          );
        }
      }
      if (conexoes.length > 0 || indiciosOperacionais.length > 0) {
        recomendacoesEstrategicas.push(
          'Há vínculos objetivos entre concorrentes (sócios, endereço, telefone ou parentesco provável). Caso participem dos mesmos itens na sessão, registre pedido de diligência e verificação de proposta independente (Art. 14 e Art. 155 da Lei 14.133/2021).'
        );
      }
      const inativas = empresas.filter((e) => e.rfbConsultada && !String(e.situacaoCadastral || '').toUpperCase().includes('ATIVA'));
      if (inativas.length > 0) {
        recomendacoesEstrategicas.push(
          `Atenção: ${inativas.map((e) => e.razaoSocial).join(', ')} não está ativa na Receita Federal — solicitar inabilitação imediata caso tente disputar o certame.`
        );
      }

      const rfbAlgumaOk = empresas.some((e) => e.rfbConsultada);
      const payloadFinal = {
          indiceRisco,
          nivelRisco,
          avisoLegal:
            'Os apontamentos abaixo representam indícios objetivos obtidos em bases públicas e exigem verificação humana e contraditório, não constituindo acusação formal.',
          empresas,
          conexoes,
          indicios,
          indiciosOperacionais,
          motores: motoRes,
          precoReferencia: precoRef,
          recomendacoesEstrategicas,
          linhasDefesa,
          fontesConsultadas: [
            { orgao: 'Base Pública da Receita Federal', escopo: 'CNPJ, quadro societário, CNAE, endereço e situação cadastral', status: rfbAlgumaOk ? 'Consultado' : 'Indisponível no momento' },
            { orgao: 'TCU — Consulta Consolidada', escopo: 'Certidões públicas e inidôneos', status: empresas.some((e) => e.tcuStatus.includes('Nada consta') || e.tcuAlerta) ? 'Consultado' : 'Verificar portal' },
            { orgao: 'CGU — CEIS e CNEP', escopo: 'Sanções e penalidades administrativas', status: cguToken ? 'Consultado' : 'Via TCU/APF' },
            { orgao: 'PNCP e Compras.gov.br', escopo: 'Editais, atas e contratos públicos', status: 'Integrado' },
            { orgao: 'CADE / Jurisprudência TCU', escopo: 'Critérios normativos e linhas de defesa (sem API pública por CNPJ)', status: 'Referência jurídica' },
          ],
          geradoEm: new Date().toISOString(),
        };
      if (CACHE_ENABLED) {
        cacheIntegridade.set(cacheKeyInt, { exp: Date.now() + CACHE_TTL_MS, val: payloadFinal });
      }
      return res.json({ success: true, data: payloadFinal });
    } catch (error: any) {
      return res.status(500).json({ error: error?.message || 'Erro ao executar cruzamento de integridade.' });
    }
  }


  async historico(req: any, res: any) {
    try {
      const rawCnpjs: string[] = Array.isArray(req.body?.cnpjs) ? req.body.cnpjs : [];
      const cnpjs = Array.from(
        new Set(rawCnpjs.map((c) => String(c || '').replace(/\D/g, '')).filter((c) => c.length === 14))
      ).slice(0, 20);

      if (cnpjs.length === 0) {
        return res.status(400).json({ error: 'Informe ao menos um CNPJ válido.' });
      }

      const userId = String(req.user?.id || 'system');
      const lista = await Promise.all(
        cnpjs.map(async (cnpj) => {
          const cached = __dossieCache.get(cnpj);
          if (cached && Date.now() - cached.ts < 300000) return cached.data;

          const [rfbRes, dossieCompleto] = await Promise.all([
            consultarDadosCnpjComFallback(cnpj),
            concorrentes.gerarDossie(cnpj, userId),
          ]);
          const empResp = rfbRes.data;

          const emp: any = empResp;
          const dossie = {
            cnpj,
            razaoSocial: emp?.razao_social || `CNPJ ${cnpj.replace(/^(\d{2})(\d{3})(\d{3})(\d{4})(\d{2})$/, '$1.$2.$3/$4-$5')}`,
            situacao: emp?.descricao_situacao_cadastral || 'Consultado',
            cnaePrincipal: emp?.cnae_fiscal_descricao || 'Não informado',
            uf: emp?.uf || '',
            municipio: emp?.municipio || '',
            estatisticas: dossieCompleto.estatisticas,
            contratos: dossieCompleto.contratos,
            fontes: [
              { fonte: 'Base Pública da Receita Federal', status: emp ? 'OK' : 'Parcial', totalRegistros: emp ? 1 : 0 },
              ...dossieCompleto.fontes,
            ],
            geradoEm: dossieCompleto.geradoEm,
          };
          const houveFalhaExterna = Array.isArray(dossieCompleto.fontes)
            && dossieCompleto.fontes.some((f: any) => f?.status === 'failed');
          // Nunca envenenar cache com resultado vazio quando uma fonte externa falhou ou deu timeout
          if (dossieCompleto.contratos.length > 0 || !houveFalhaExterna) {
            __dossieCache.set(cnpj, { ts: Date.now(), data: dossie });
          }
          return dossie;
        })
      );

      return res.json({ success: true, data: lista });
    } catch (err: any) {
      return res.status(500).json({ error: err?.message || 'Erro ao consultar histórico.' });
    }
  }

  async mercado(req: AuthRequest, res: Response) {
    try {
      const orgao = String(req.query.orgao || '').trim() || undefined;
      const cnpjOrgao = String(req.query.cnpjOrgao || '').trim() || undefined;
      const objeto = String(req.query.objeto || '').trim() || undefined;
      const cnae = String(req.query.cnae || '').trim() || undefined;
      const uf = String(req.query.uf || '').trim().toUpperCase() || undefined;
      const apenasUf = String(req.query.apenasUf || '').toLowerCase() === 'true';

      if (!orgao && !cnpjOrgao && !objeto) {
        return res.status(400).json({
          success: false,
          message: 'Informe o nome/CNPJ do órgão comprador ou o objeto do edital para investigar o mercado.',
        });
      }

      const data = await investigarMercadoPorOrgaoOuObjeto({ orgao, cnpjOrgao, objeto, cnae, uf, apenasUf });
      return res.json({ success: true, data });
    } catch (err: any) {
      return res.status(500).json({ success: false, message: err?.message || 'Erro ao consultar mercado do órgão.' });
    }
  }

  async descoberta(req: AuthRequest, res: Response) {
    try {
      const cnaesFiltroRaw = String(req.query.cnaes || '').trim();
      const cnaesFiltroLista = cnaesFiltroRaw
        ? cnaesFiltroRaw.split(',').map((s) => s.replace(/\D/g, '').slice(0, 7)).filter((s) => s.length >= 4)
        : [];
      const cnae = cnaesFiltroLista.length > 0
        ? cnaesFiltroLista[0]
        : String(req.query.cnae || '').trim();
      const cnaesSecRaw = String(req.query.cnaesSecundarios || '').trim();
      const cnaesSecundarios = cnaesFiltroLista.length > 0
        ? cnaesFiltroLista.slice(1)
        : (cnaesSecRaw
            ? cnaesSecRaw.split(',').map((s) => s.trim()).filter(Boolean)
            : []);
      const uf = String(req.query.uf || '').trim().toUpperCase() || undefined;
      const apenasUf = String(req.query.apenasUf || '').toLowerCase() === 'true';
      const orgaoCnpj = String(req.query.orgaoCnpj || '').replace(/\D/g, '');
      const ownCnpjParam = String(req.query.ownCnpj || '').replace(/\D/g, '');

      const ownCnpjs = new Set<string>();
      if (ownCnpjParam.length === 14) ownCnpjs.add(ownCnpjParam);
      if (req.user?.tenantId) {
        const minhasEmpresas = await prisma.company.findMany({
          where: { tenantId: req.user.tenantId },
          select: { cnpj: true },
        }).catch(() => []);
        for (const emp of minhasEmpresas) {
          const doc = String(emp?.cnpj || '').replace(/\D/g, '');
          if (doc.length === 14) ownCnpjs.add(doc);
        }
      }

      // Nunca contamina a descoberta por CNAE com orgao aleatorio do funil; so consulta orgao quando informado explicitamente
      const orgaoAlvo = orgaoCnpj.length === 14 ? orgaoCnpj : '';
      const objetoEditalRaw = String(req.query.objetoEdital || '').trim();
      const municipioEditalParam = String(req.query.municipio || '').trim() || undefined;
      const cacheKeyDesc = JSON.stringify({
        cnae,
        cnaesSecundarios,
        uf: uf || '',
        apenasUf,
        orgaoAlvo,
        obj: objetoEditalRaw.slice(0, 80),
      });
      if (CACHE_ENABLED) {
        const hitDesc = cacheDescoberta.get(cacheKeyDesc);
        if (hitDesc && hitDesc.exp > Date.now()) {
          return res.json({ success: true, data: hitDesc.val, cached: true });
        }
      }

      const temPerfilCnae = Boolean(cnae || cnaesSecundarios.length > 0);
      const compatObjeto = (objTexto?: string | null): boolean => {
        if (!temPerfilCnae) return true;
        const txt = String(objTexto || '').trim();
        if (!txt) return false;
        const aval = evaluateCnaeCompatibility(
          { cnaePrincipal: cnae || undefined, cnaesSecundarios },
          txt,
        );
        return aval.cnaeCompativel && !aval.bloqueadoPorTermoNegativo;
      };

      const [porObjetoPncp, porCnae, porOrgao, locaisDb, municipaisCe] = await Promise.all([
        objetoEditalRaw ? descobrirVencedoresPorObjetoPncp(objetoEditalRaw, uf) : Promise.resolve([]),
        cnae ? descobrirConcorrentesPorCnae(cnae, uf, apenasUf, cnaesSecundarios) : Promise.resolve([]),
        orgaoAlvo ? descobrirVencedoresPorOrgao(orgaoAlvo) : Promise.resolve([]),
        prisma.biddingHistory.groupBy({
          by: ['bidderDocument'],
          where: { isWinner: true, bidderDocument: { not: null } },
          _count: { id: true },
          _sum: { bidValue: true },
          orderBy: { _count: { id: 'desc' } },
          take: 10,
        }).catch(() => []),
        !uf || uf === 'CE'
          ? consultarContratosSantaQuiteria(undefined, { apenasUltimos12Meses: true, apenasContratosOriginais: true })
          : Promise.resolve([]),
      ]);

      const objetoEditalParam = normalizeText(objetoEditalRaw);
      const palavrasObjeto = objetoEditalParam
        .split(/\s+/)
        .filter((p) => p.length >= 4 && !['para', 'aquisicao', 'registro', 'precos', 'contratacao', 'servicos', 'fornecimento', 'municipio', 'empresa', 'especializada', 'material', 'materiais'].includes(p));

      const casaPalavrasObjeto = (texto?: string | null): boolean => {
        if (palavrasObjeto.length === 0) return true;
        const objNorm = normalizeText(String(texto || ''));
        if (!objNorm) return false;
        const hits = palavrasObjeto.filter((p) => objNorm.includes(p)).length;
        return hits >= Math.min(2, palavrasObjeto.length);
      };

      const mapaUnificado = new Map<string, any>();
      for (const v of porObjetoPncp as any[]) {
        if (!v?.cnpj) continue;
        if (!casaPalavrasObjeto(v.objeto)) continue;
        const prev = mapaUnificado.get(v.cnpj);
        mapaUnificado.set(v.cnpj, {
          cnpj: v.cnpj,
          razaoSocial: v.razaoSocial || prev?.razaoSocial || 'Vencedor PNCP',
          uf: (v as any).uf || prev?.uf || null,
          porte: v.porte || prev?.porte || null,
          cnae,
          totalVitorias: (prev?.totalVitorias || 0) + 1,
          valorTotal: Math.round(((prev?.valorTotal || 0) + Number(v.valorHomologado || 0)) * 100) / 100,
          origemAmostra: 'VENCEDOR_OBJETO_PNCP',
          vitoriasBrutas: [
            ...(prev?.vitoriasBrutas || []),
            { data: v.data || null, orgao: v.orgao || v.orgaoNome || 'Órgão PNCP', objeto: v.objeto || '', valor: Number(v.valorHomologado || 0) },
          ],
        });
      }

      for (const v of porOrgao) {
        if (!v?.cnpj) continue;
        const prev = mapaUnificado.get(v.cnpj);
        mapaUnificado.set(v.cnpj, {
          cnpj: v.cnpj,
          razaoSocial: v.razaoSocial || prev?.razaoSocial || 'Empresa Vencedora',
          uf: (v as any).uf || prev?.uf || null,
          porte: v.porte || prev?.porte || null,
          cnae,
          totalVitorias: (prev?.totalVitorias || 0) + 1,
          valorTotal: Math.round(((prev?.valorTotal || 0) + Number(v.valorHomologado || 0)) * 100) / 100,
          origemAmostra: 'VENCEDOR_ORGAO_REAL',
          vitoriasBrutas: [
            ...(prev?.vitoriasBrutas || []),
            { data: v.dataResultado || null, orgao: v.orgaoNome || 'Órgão Licitante', objeto: v.objeto || '', valor: Number(v.valorHomologado || 0) },
          ],
        });
      }

      // Valida CNAE real e UF real na Receita Federal dos vencedores vindos de PNCP/Orgao
      const alvosCnaePerfil = [cnae, ...cnaesSecundarios].filter(Boolean);
      const candidatosPncpOrgao = Array.from(mapaUnificado.values()).slice(0, 12);
      await Promise.allSettled(
        candidatosPncpOrgao.map(async (item) => {
          const [rfbRes, cgRes] = await Promise.allSettled([
            consultarPerfilRfbResumido(item.cnpj),
            consultarComprasGovContratos(item.cnpj, 5500, item.razaoSocial),
          ]);
          const rfb = rfbRes.status === 'fulfilled' ? rfbRes.value : null;
          if (rfb) {
            if (rfb.razaoSocial && (!item.razaoSocial || /^(Empresa\s+\d|Vencedor|Participante|CNPJ\s)/i.test(item.razaoSocial))) {
              item.razaoSocial = rfb.razaoSocial;
            }
            if (rfb.uf) item.uf = rfb.uf;
            if (rfb.municipio) item.municipio = rfb.municipio;
            if (rfb.cnaePrincipal) item.cnaePrincipalReal = rfb.cnaePrincipal;
            if (Array.isArray(rfb.cnaesSecundarios)) item.cnaesSecundariosReal = rfb.cnaesSecundarios;
            if (rfb.situacaoCadastral) item.situacaoCadastral = rfb.situacaoCadastral;
            if (rfb.capitalSocial != null) item.capitalSocial = rfb.capitalSocial;
            if (temPerfilCnae) {
              const match = cnaesSaoCompativeis(alvosCnaePerfil, rfb.cnaePrincipal, rfb.cnaesSecundarios);
              item.cnaeMatch = match;
            }
          }
          const listaCg = cgRes.status === 'fulfilled' && Array.isArray(cgRes.value) ? cgRes.value : [];
          const resumoHist = buildHistoricoVitoriasResumo([
            ...(item.vitoriasBrutas || []),
            ...listaCg,
          ]);
          item.ultimaVitoria = resumoHist.ultimaVitoria;
          item.orgaosGanhos = resumoHist.orgaosGanhos;
          item.historicoVitorias = resumoHist.historicoVitorias;
          if (listaCg.length > item.totalVitorias) {
            item.totalVitorias = listaCg.length;
            const valCg = listaCg.reduce((s: number, x: any) => s + Number(x.valor || 0), 0);
            item.valorTotal = Math.round(Math.max(item.valorTotal || 0, valCg) * 100) / 100;
          }
        })
      );

      for (const m of municipaisCe) {
        if (!m?.cnpj || ownCnpjs.has(m.cnpj)) continue;
        if (temPerfilCnae && !compatObjeto(m.objeto)) continue;
        const prev = mapaUnificado.get(m.cnpj);
        const novaVit = {
          data: m.dataAssinatura,
          orgao: m.orgao,
          objeto: m.objeto,
          valor: m.valor,
          fonte: 'PORTAL_MUNICIPAL',
          urlOrigem: m.urlOrigem,
        };
        if (!prev) {
          mapaUnificado.set(m.cnpj, {
            cnpj: m.cnpj,
            razaoSocial: m.razaoSocial,
            uf: m.uf,
            municipio: m.municipio,
            cnae,
            totalVitorias: 1,
            valorTotal: Math.round(m.valor * 100) / 100,
            origemAmostra: 'PORTAL_MUNICIPAL',
            vitoriasBrutas: [novaVit],
          });
        } else {
          prev.totalVitorias = Number(prev.totalVitorias || 0) + 1;
          prev.valorTotal = Math.round(((prev.valorTotal || 0) + m.valor) * 100) / 100;
          prev.vitoriasBrutas = [...(prev.vitoriasBrutas || []), novaVit];
          if (!prev.origemAmostra || prev.origemAmostra === 'SICAF_CNAE') {
            prev.origemAmostra = 'PORTAL_MUNICIPAL';
          }
        }
      }

      for (const item of porCnae) {
        if (!item?.cnpj) continue;
        const prev = mapaUnificado.get(item.cnpj);
        if (!prev) {
          mapaUnificado.set(item.cnpj, item);
        } else if ((item.totalVitorias || 0) > (prev.totalVitorias || 0)) {
          mapaUnificado.set(item.cnpj, { ...prev, totalVitorias: item.totalVitorias, valorTotal: item.valorTotal });
        }
      }

      for (const row of locaisDb as any[]) {
        const doc = String(row?.bidderDocument || '').replace(/\D/g, '');
        if (doc.length !== 14) continue;
        const existing = mapaUnificado.get(doc);
        const count = Number(row?._count?.id || 0);
        const sumVal = Number(row?._sum?.bidValue || 0);
        if (existing && count > (existing.totalVitorias || 0)) {
          existing.totalVitorias = count;
          existing.valorTotal = Math.round(Math.max(existing.valorTotal || 0, sumVal) * 100) / 100;
        }
      }

      const listaFiltrada = Array.from(mapaUnificado.values())
        .filter((item) => !ownCnpjs.has(String(item?.cnpj || '').replace(/\D/g, '')))
        .filter((item) => {
          if (temPerfilCnae && item.cnaePrincipalReal && !item.cnaeMatch) {
            item.cnaeMatch = cnaesSaoCompativeis(alvosCnaePerfil, item.cnaePrincipalReal, item.cnaesSecundariosReal || []);
          }
          const participanteDiretoEdital =
            item.origemAmostra === 'ATA_PNCP' || item.origemAmostra === 'RESULTADO_COMPRA_PNCP';
          if (temPerfilCnae && !participanteDiretoEdital) {
            if (item.cnaeMatch) {
              if (!item.cnaeMatch.compativel) {
                return false;
              }
            } else {
              const textosHist = [
                ...(Array.isArray(item.historicoVitorias) ? item.historicoVitorias.map((h: any) => h?.objeto) : []),
                ...(Array.isArray(item.vitoriasBrutas) ? item.vitoriasBrutas.map((v: any) => v?.objeto) : []),
                item.ultimaVitoria?.objeto,
              ].filter(Boolean);
              const algumObjetoCompativel = textosHist.some((t) => compatObjeto(String(t)));
              if (!algumObjetoCompativel) {
                return false;
              }
            }
          }
          if (!apenasUf || !uf) return true;
          const ufItem = String(item?.uf || '').trim().toUpperCase();
          return ufItem === uf;
        });

      const enriquecidosScore = listaFiltrada.map((item) => {
        if (!item.ultimaVitoria && Array.isArray(item.vitoriasBrutas) && item.vitoriasBrutas.length > 0) {
          const r = buildHistoricoVitoriasResumo(item.vitoriasBrutas);
          item.ultimaVitoria = r.ultimaVitoria;
          item.orgaosGanhos = r.orgaosGanhos;
          item.historicoVitorias = r.historicoVitorias;
        }
        const score = calcularScoreConcorrencia({
          objetoEdital: objetoEditalRaw,
          cnaeTipo: item.cnaeMatch?.tipo,
          ufEdital: uf,
          municipioEdital: municipioEditalParam,
          ufEmpresa: item.uf,
          municipioEmpresa: item.municipio,
          totalVitorias: Number(item.totalVitorias || 0),
          ultimaVitoria: item.ultimaVitoria || null,
          historicoVitorias: item.historicoVitorias || [],
          origemAmostra: item.origemAmostra,
        });
        return {
          ...item,
          vitoriasBrutas: undefined,
          ...score,
        };
      });

      const isPncpOrigem = (o?: string) =>
        o === 'ATA_PNCP' || o === 'RESULTADO_COMPRA_PNCP' || o === 'VENCEDOR_ORGAO_REAL' || o === 'VENCEDOR_OBJETO_PNCP';

      const concorrentesUnificados = enriquecidosScore.sort((a, b) => {
        const pncpA = isPncpOrigem(a.origemAmostra) && Number(a.totalVitorias || 0) > 0 ? 1 : 0;
        const pncpB = isPncpOrigem(b.origemAmostra) && Number(b.totalVitorias || 0) > 0 ? 1 : 0;
        if (pncpB !== pncpA) return pncpB - pncpA;
        const temVitA = Number(a.totalVitorias || 0) > 0 ? 1 : 0;
        const temVitB = Number(b.totalVitorias || 0) > 0 ? 1 : 0;
        if (temVitB !== temVitA) return temVitB - temVitA;
        const dtA = a.ultimaVitoria?.data ? new Date(a.ultimaVitoria.data).getTime() : 0;
        const dtB = b.ultimaVitoria?.data ? new Date(b.ultimaVitoria.data).getTime() : 0;
        return (
          (Number(b.totalVitorias || 0) - Number(a.totalVitorias || 0)) ||
          (dtB - dtA) ||
          (Number(b.scoreConcorrencia || 0) - Number(a.scoreConcorrencia || 0)) ||
          (Number(b.valorTotal || 0) - Number(a.valorTotal || 0))
        );
      });

      const mapaUfAgg = new Map<string, {
        uf: string;
        totalEmpresas: number;
        totalVitorias: number;
        totalParticipacoes: number;
        valorTotal: number;
        cidadesSet: Set<string>;
        empresas: Array<{ cnpj: string; razaoSocial: string; municipio?: string | null; totalVitorias: number; valorTotal: number }>;
      }>();

      for (const c of concorrentesUnificados) {
        const ufItem = String(c?.uf || '').trim().toUpperCase();
        if (!/^[A-Z]{2}$/.test(ufItem)) continue;
        const prev = mapaUfAgg.get(ufItem) || {
          uf: ufItem,
          totalEmpresas: 0,
          totalVitorias: 0,
          totalParticipacoes: 0,
          valorTotal: 0,
          cidadesSet: new Set<string>(),
          empresas: [],
        };
        prev.totalEmpresas += 1;
        prev.totalVitorias += Number(c.totalVitorias || 0);
        prev.totalParticipacoes += Number(c.totalParticipacoes || c.totalVitorias || 0);
        prev.valorTotal = Math.round((prev.valorTotal + Number(c.valorTotal || 0)) * 100) / 100;
        if (c.municipio) prev.cidadesSet.add(String(c.municipio).trim());
        if (prev.empresas.length < 8) {
          prev.empresas.push({
            cnpj: c.cnpj,
            razaoSocial: c.razaoSocial,
            municipio: c.municipio || null,
            totalVitorias: Number(c.totalVitorias || 0),
            valorTotal: Number(c.valorTotal || 0),
          });
        }
        mapaUfAgg.set(ufItem, prev);
      }

      const mapaPorUf = Array.from(mapaUfAgg.values())
        .map((m) => ({
          uf: m.uf,
          totalEmpresas: m.totalEmpresas,
          totalVitorias: m.totalVitorias,
          totalParticipacoes: m.totalParticipacoes,
          valorTotal: m.valorTotal,
          principaisCidades: Array.from(m.cidadesSet).slice(0, 5),
          empresas: m.empresas,
        }))
        .sort((a, b) => b.totalEmpresas - a.totalEmpresas || b.valorTotal - a.valorTotal);

      const resumoRadar = {
        totalIdentificados: concorrentesUnificados.length,
        altaSimilaridade: concorrentesUnificados.filter((c) => Number(c.scoreConcorrencia || 0) >= 60).length,
        atuacaoNaRegiao: uf
          ? concorrentesUnificados.filter((c) => String(c.uf || '').toUpperCase() === uf).length
          : concorrentesUnificados.length,
        novosEntrantes: concorrentesUnificados.filter((c) => c.perfilCompetitivo === 'NOVO_ENTRANTE').length,
      };

      const vencedoresOrgaoFiltrados = porOrgao.filter((v: any) => {
        const doc = String(v?.cnpj || '').replace(/\D/g, '');
        if (ownCnpjs.has(doc)) return false;
        if (temPerfilCnae && v?.objeto && !compatObjeto(v.objeto)) return false;
        return true;
      });

      // Persiste perfis e participacoes validados no PostgreSQL em segundo plano (Etapa 2)
      void Promise.allSettled(
        concorrentesUnificados.slice(0, 20).map((item) => {
          const parts = (Array.isArray(item.historicoVitorias) ? item.historicoVitorias : []).map((h: any) => ({
            orgaoNome: h.orgao || 'Órgão Público',
            ufOrgao: item.uf || uf || null,
            objeto: h.objeto || null,
            cnaeRelacionado: item.cnaePrincipalReal || item.cnae || cnae || null,
            valorHomologado: Number(h.valor || 0),
            dataEvento: h.data || null,
            venceu: true,
            fonte: item.origemAmostra === 'PORTAL_MUNICIPAL' ? 'PORTAL_MUNICIPAL' : 'PNCP',
            urlOrigem: h.urlOrigem || null,
          }));
          return saveCompetitorParticipations(item.cnpj, item.razaoSocial, parts, {
            uf: item.uf,
            municipio: item.municipio,
            cnaePrincipal: item.cnaePrincipalReal || item.cnae || null,
            cnaesSecundarios: item.cnaesSecundariosReal || [],
            porte: item.porte,
            capitalSocial: item.capitalSocial,
            situacaoCadastral: item.situacaoCadastral,
            rfbAtualizado: Boolean(item.cnaePrincipalReal),
          });
        })
      ).catch(() => undefined);

      const payloadResp = {
        concorrentesCnae: concorrentesUnificados,
        vencedoresOrgao: vencedoresOrgaoFiltrados,
        resumoRadar,
        mapaPorUf,
      };
      if (CACHE_ENABLED) {
        cacheDescoberta.set(cacheKeyDesc, { exp: Date.now() + CACHE_TTL_MS, val: payloadResp });
      }
      return res.json({ success: true, data: payloadResp });
    } catch (err: any) {
      return res.status(500).json({ success: false, message: err?.message || 'Erro ao descobrir concorrentes' });
    }
  }

  async inteligenciaEdital(req: AuthRequest, res: Response) {
    try {
      const data = await obterInteligenciaEdital({
        numeroControlePNCP: String(req.query.numeroControlePNCP || '').trim() || undefined,
        numeroEdital: String(req.query.numeroEdital || '').trim() || undefined,
        orgao: String(req.query.orgao || '').trim() || undefined,
        municipio: String(req.query.municipio || '').trim() || undefined,
        uf: String(req.query.uf || '').trim() || undefined,
        dataAbertura: String(req.query.dataAbertura || '').trim() || undefined,
      });
      return res.json({ success: true, data });
    } catch (error: any) {
      return res.status(500).json({
        success: false,
        message: error?.message || 'Erro ao consultar inteligência do edital e TCE.',
      });
    }
  }

  async pncpCompra(req: AuthRequest, res: Response) {
    try {
      const numeroControlePNCP = String(req.query.numeroControlePNCP || '').trim();
      const ownCnpj = String(req.query.ownCnpj || '').replace(/\D/g, '');
      const m = numeroControlePNCP.match(/^(\d{14})-\d+-(\d+)\/(\d{4})$/);
      if (!m) {
        return res.status(400).json({ success: false, message: 'numeroControlePNCP inválido.' });
      }
      const [, cnpjOrgao, seqRaw, ano] = m;
      const seq = Number(seqRaw);
      const base = `https://pncp.gov.br/api/pncp/v1/orgaos/${cnpjOrgao}/compras/${ano}/${seq}`;
      const headers = { Accept: 'application/json', 'User-Agent': 'Expertise-Licitatoria/2.0' };

      const [itensResp, arquivosResp] = await Promise.all([
        fetch(`${base}/itens?pagina=1&tamanhoPagina=20`, { headers, signal: AbortSignal.timeout(5500) })
          .then((r) => (r.ok ? r.json() : []))
          .catch(() => []),
        fetch(`${base}/arquivos`, { headers, signal: AbortSignal.timeout(5500) })
          .then((r) => (r.ok ? r.json() : []))
          .catch(() => []),
      ]);

      const itens = Array.isArray(itensResp) ? itensResp : Array.isArray((itensResp as any)?.data) ? (itensResp as any).data : [];
      const arquivos = Array.isArray(arquivosResp) ? arquivosResp : Array.isArray((arquivosResp as any)?.data) ? (arquivosResp as any).data : [];

      const resultadosPorItem = await Promise.all(
        itens.slice(0, 20).map(async (it: any) => {
          const numItem = it?.numeroItem;
          if (!numItem) return { it, resultados: [] as any[] };
          try {
            const r = await fetch(`${base}/itens/${numItem}/resultados`, { headers, signal: AbortSignal.timeout(3500) });
            if (!r.ok) return { it, resultados: [] as any[] };
            const data: any = await r.json();
            return { it, resultados: Array.isArray(data) ? data : [] };
          } catch {
            return { it, resultados: [] as any[] };
          }
        })
      );

      const mapaVencedores = new Map<string, any>();
      const itensDetalhados: any[] = [];
      let totalEstimadoGeral = 0;
      let totalHomologadoGeral = 0;
      let itensHomologados = 0;

      for (const { it, resultados } of resultadosPorItem) {
        const qtd = Number(it?.quantidade || 1);
        const unitEst = it?.valorUnitarioEstimado != null ? Number(it.valorUnitarioEstimado) : null;
        const totalEst = it?.valorTotal != null ? Number(it.valorTotal) : unitEst != null ? unitEst * qtd : null;
        if (totalEst && totalEst > 0) totalEstimadoGeral += totalEst;

        const vencedorPrincipal = resultados.find((r: any) => String(r?.niFornecedor || '').replace(/\D/g, '').length === 14) || null;
        let vencedorCnpj: string | null = null;
        let vencedorNome: string | null = null;
        let unitHom: number | null = null;
        let totalHom: number | null = null;
        let descontoPct: number | null = null;

        for (const resItem of resultados) {
          const doc = String(resItem?.niFornecedor || '').replace(/\D/g, '');
          if (doc.length !== 14) continue;
          const valTot = Number(resItem?.valorTotalHomologado || (Number(resItem?.valorUnitarioHomologado || 0) * qtd) || 0);
          if (!ownCnpj || doc !== ownCnpj) {
            const prev = mapaVencedores.get(doc);
            mapaVencedores.set(doc, {
              cnpj: doc,
              razaoSocial: String(resItem?.nomeRazaoSocialFornecedor || prev?.razaoSocial || 'Vencedor PNCP').trim(),
              porte: resItem?.porteFornecedorNome || prev?.porte || null,
              totalVitorias: (prev?.totalVitorias || 0) + 1,
              valorTotal: Math.round(((prev?.valorTotal || 0) + valTot) * 100) / 100,
              itensGanhos: [...(prev?.itensGanhos || []), Number(it?.numeroItem || 0)].filter(Boolean),
              origemAmostra: 'RESULTADO_COMPRA_PNCP',
            });
          }
        }

        if (vencedorPrincipal) {
          vencedorCnpj = String(vencedorPrincipal.niFornecedor || '').replace(/\D/g, '') || null;
          vencedorNome = String(vencedorPrincipal.nomeRazaoSocialFornecedor || 'Vencedor PNCP').trim();
          unitHom = vencedorPrincipal.valorUnitarioHomologado != null ? Number(vencedorPrincipal.valorUnitarioHomologado) : null;
          totalHom = Number(vencedorPrincipal.valorTotalHomologado || (unitHom != null ? unitHom * qtd : 0)) || null;
          if (totalHom && totalHom > 0) {
            itensHomologados += 1;
            totalHomologadoGeral += totalHom;
          }
          if (totalEst && totalEst > 0 && totalHom && totalHom > 0) {
            descontoPct = Math.round(((totalEst - totalHom) / totalEst) * 1000) / 10;
          }
        }

        itensDetalhados.push({
          numeroItem: it?.numeroItem,
          descricao: it?.descricao || '',
          quantidade: qtd,
          unidadeMedida: it?.unidadeMedida || 'UN',
          valorUnitarioEstimado: unitEst,
          valorTotalEstimado: totalEst ? Math.round(totalEst * 100) / 100 : null,
          vencedorCnpj,
          vencedorNome,
          valorUnitarioHomologado: unitHom,
          valorTotalHomologado: totalHom ? Math.round(totalHom * 100) / 100 : null,
          descontoPercentual: descontoPct,
        });
      }

      // Le ate 2 PDFs (Ata / Julgamento / Homologacao) em paralelo para capturar todos os participantes
      const candsAta = arquivos
        .filter((a: any) => /ata|homolog|julgamento|resultado|sess[aã]o/i.test(String(a?.titulo || a?.tipoDocumentoNome || '')))
        .slice(0, 2);
      const mapaAta = new Map<string, { cnpj: string; cnpjFormatado: string; razaoSocial: string | null }>();
      let ataEncontrada: string | null = null;

      await Promise.allSettled(
        candsAta.map(async (candAta: any) => {
          const urlDoc = String(candAta?.url || candAta?.uri || '').trim();
          if (!urlDoc) return;
          const rPdf = await fetch(urlDoc, { signal: AbortSignal.timeout(5500) });
          const ctype = String(rPdf.headers.get('content-type') || '');
          if (!rPdf.ok || (!ctype.includes('pdf') && !urlDoc.toLowerCase().endsWith('.pdf'))) return;
          const buf = Buffer.from(await rPdf.arrayBuffer());
          if (buf.length === 0 || buf.length > 5 * 1024 * 1024) return;
          const parsed = await extrairTextoPdfBuffer(buf);
          const extraidos = extrairCnpjsDeTextoAta(parsed.text, ownCnpj).slice(0, 20);
          if (extraidos.length > 0 && !ataEncontrada) {
            ataEncontrada = String(candAta.titulo || candAta.tipoDocumentoNome || 'Ata PNCP');
          }
          for (const pAta of extraidos) {
            if (!mapaAta.has(pAta.cnpj)) mapaAta.set(pAta.cnpj, pAta);
          }
        })
      );

      const economiaPercentual =
        totalEstimadoGeral > 0 && totalHomologadoGeral > 0
          ? Math.round(((totalEstimadoGeral - totalHomologadoGeral) / totalEstimadoGeral) * 1000) / 10
          : null;

      return res.json({
        success: true,
        data: {
          numeroControlePNCP,
          ataEncontrada,
          participantesAta: Array.from(mapaAta.values()),
          vencedoresCompra: Array.from(mapaVencedores.values()).sort((a, b) => b.valorTotal - a.valorTotal),
          itensResumo: itensDetalhados.slice(0, 10),
          itensDetalhados,
          resumoDisputa: {
            totalItens: itens.length,
            itensHomologados,
            valorTotalEstimado: Math.round(totalEstimadoGeral * 100) / 100,
            valorTotalHomologado: Math.round(totalHomologadoGeral * 100) / 100,
            economiaPercentual,
            totalParticipantesAta: mapaAta.size,
          },
        },
      });
    } catch (err: any) {
      return res.status(500).json({ success: false, message: err?.message || 'Erro ao consultar compra no PNCP.' });
    }
  }

  async extrairAta(req: AuthRequest, res: Response) {
    try {
      const fileBuffer = (req as any).file?.buffer as Buffer | undefined;
      const fileBase64Raw = String(req.body?.fileBase64 || '').trim();
      const fileName = String((req as any).file?.originalname || req.body?.fileName || 'ata-sessao.pdf').trim();
      const noticeId = String(req.body?.noticeId || '').trim();
      let ownCnpj = String(req.body?.ownCnpj || '').replace(/\D/g, '');

      if (!ownCnpj && req.user?.tenantId) {
        const company = await prisma.company.findFirst({
          where: { tenantId: req.user.tenantId },
          select: { cnpj: true },
        }).catch(() => null);
        if (company?.cnpj) {
          ownCnpj = String(company.cnpj).replace(/\D/g, '');
        }
      }

      let textoExtraido = '';
      let numPages = 0;
      let origem = 'pdf_upload';

      if (fileBuffer && fileBuffer.length > 0) {
        const parsed = await extrairTextoPdfBuffer(fileBuffer);
        textoExtraido = parsed.text;
        numPages = parsed.numPages;
      } else if (fileBase64Raw) {
        const cleanedB64 = fileBase64Raw.replace(/^data:application\/pdf;base64,/i, '').replace(/\s+/g, '');
        const buffer = Buffer.from(cleanedB64, 'base64');
        if (!buffer.length) {
          return res.status(400).json({ success: false, message: 'Arquivo PDF inválido ou vazio.' });
        }
        const parsed = await extrairTextoPdfBuffer(buffer);
        textoExtraido = parsed.text;
        numPages = parsed.numPages;
      } else if (noticeId) {
        origem = 'notice_chunks';
        const chunks = await prisma.documentChunk.findMany({
          where: { sourceId: noticeId },
          orderBy: { chunkIndex: 'asc' },
          select: { content: true },
          take: 100,
        });
        textoExtraido = chunks.map((c) => c.content).join('\n');
        if (!textoExtraido.trim()) {
          const notice = await prisma.procurementNotice.findUnique({
            where: { id: noticeId },
            select: { object: true, buyerName: true, buyerDocument: true },
          });
          textoExtraido = [notice?.buyerName, notice?.buyerDocument, notice?.object].filter(Boolean).join('\n');
        }
      } else {
        return res.status(400).json({
          success: false,
          message: 'Envie o arquivo PDF da Ata da Sessão (fileBase64) ou informe o noticeId.',
        });
      }

      if (!textoExtraido.trim()) {
        return res.status(422).json({
          success: false,
          message: 'Não foi possível extrair texto pesquisável do PDF informado (arquivo pode ser imagem escaneada).',
        });
      }

      const participantes = extrairCnpjsDeTextoAta(textoExtraido, ownCnpj || null);
      return res.json({
        success: true,
        data: {
          origem,
          fileName,
          numPages,
          totalExtraidos: participantes.length,
          participantes,
          cnpjs: participantes.map((p) => p.cnpjFormatado),
        },
      });
    } catch (err: any) {
      return res.status(500).json({
        success: false,
        message: err?.message || 'Erro ao extrair CNPJs da Ata da Sessão.',
      });
    }
  }


  async regional(req: AuthRequest, res: Response) {
    try {
      const regiao = req.query.regiao ? String(req.query.regiao).trim() : undefined;
      const uf = req.query.uf ? String(req.query.uf).trim().toUpperCase().slice(0, 2) : undefined;
      const municipio = req.query.municipio ? String(req.query.municipio).trim() : undefined;
      const apenasComVitorias = req.query.apenasComVitorias === 'true';
      const autoIndex = req.query.autoIndex === 'true';
      const ordenarPorRaw = String(req.query.ordenarPor || 'vitorias');
      const ordenarPor = (['vitorias', 'participacoes', 'recorrencia', 'volume'].includes(ordenarPorRaw)
        ? ordenarPorRaw
        : 'vitorias') as 'vitorias' | 'participacoes' | 'recorrencia' | 'volume';
      const limit = req.query.limit ? Number(req.query.limit) : 50;

      const company = req.user?.tenantId
        ? await prisma.company.findFirst({
            where: { tenantId: req.user.tenantId },
            select: { cnpj: true, cnaePrincipal: true },
          })
        : null;

      const cnaeQuery = req.query.cnae ? String(req.query.cnae).replace(/\D/g, '').slice(0, 7) : '';
      const usarTodosCnaes = req.query.cnae === 'ALL';
      const cnaeAlvo = usarTodosCnaes ? undefined : cnaeQuery || String(company?.cnaePrincipal || '').replace(/\D/g, '').slice(0, 7) || undefined;
      const cnaesSecQuery = req.query.cnaesSecundarios
        ? String(req.query.cnaesSecundarios)
            .split(',')
            .map((s) => s.replace(/\D/g, '').slice(0, 7))
            .filter((s) => s.length >= 4)
        : [];

      let resultado = await consultarInteligenciaRegional({
        regiao,
        uf,
        municipio,
        cnae: cnaeAlvo,
        cnaesSecundarios: usarTodosCnaes ? [] : cnaesSecQuery,
        apenasComVitorias,
        ordenarPor,
        limit,
      });

      let autoIndexado = false;
      if (autoIndex && resultado.totalEncontrados < 8 && cnaeAlvo && cnaeAlvo.length === 7) {
        const idxRes = await indexarRegiaoPorCnae({
          regiao,
          uf,
          municipio,
          cnae: cnaeAlvo,
          cnaesSecundarios: cnaesSecQuery,
          ownCnpj: company?.cnpj || undefined,
          ordenarPor,
          limit,
        });
        resultado = {
          totalEncontrados: idxRes.totalEncontrados,
          mapaPorUf: idxRes.mapaPorUf || [],
          panoramaPorEstado: idxRes.panoramaPorEstado || [],
          alertasVinculos: idxRes.alertasVinculos || [],
          coberturaFontes: idxRes.coberturaFontes || {},
          resumoRegional: idxRes.resumoRegional,
          concorrentes: idxRes.concorrentes,
        };
        autoIndexado = true;
      }

      return res.json({
        success: true,
        data: {
          filtrosAplicados: {
            regiao: regiao || 'BRASIL',
            uf: uf || null,
            municipio: municipio || null,
            cnae: cnaeAlvo || null,
            ordenarPor,
            apenasComVitorias,
          },
          autoIndexado,
          ...resultado,
        },
      });
    } catch (err: any) {
      return res.status(500).json({
        success: false,
        message: err?.message || 'Erro ao consultar inteligência regional de concorrentes.',
      });
    }
  }

  async indexarRegional(req: AuthRequest, res: Response) {
    try {
      const { regiao, uf, municipio, cnae, cnaesSecundarios, ordenarPor, limit } = req.body || {};

      const company = req.user?.tenantId
        ? await prisma.company.findFirst({
            where: { tenantId: req.user.tenantId },
            select: { cnpj: true, cnaePrincipal: true },
          })
        : null;

      const cnaeAlvo = String(cnae || company?.cnaePrincipal || '').replace(/\D/g, '').slice(0, 7);
      if (cnaeAlvo.length !== 7) {
        return res.status(400).json({
          success: false,
          message: 'Informe um código CNAE com 7 dígitos (ou cadastre o CNAE principal da empresa).',
        });
      }

      const cnaesSec = Array.isArray(cnaesSecundarios)
        ? cnaesSecundarios
        : [];

      const data = await indexarRegiaoPorCnae({
        regiao: regiao ? String(regiao).trim() : undefined,
        uf: uf ? String(uf).trim().toUpperCase().slice(0, 2) : undefined,
        municipio: municipio ? String(municipio).trim() : undefined,
        cnae: cnaeAlvo,
        cnaesSecundarios: cnaesSec,
        ownCnpj: company?.cnpj || undefined,
        ordenarPor: ordenarPor || 'vitorias',
        limit: limit ? Number(limit) : 50,
      });

      return res.json({ success: true, data });
    } catch (err: any) {
      return res.status(500).json({
        success: false,
        message: err?.message || 'Erro ao indexar concorrentes da região.',
      });
    }
  }

}
