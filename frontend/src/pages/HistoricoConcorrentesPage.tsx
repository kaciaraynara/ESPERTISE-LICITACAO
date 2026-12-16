import React, { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { formatDateBrSafe } from '@/utils/formatDateBr';
import {
  Building2,
  Trash2,
  Search,
  Loader2,
  Award,
  TrendingUp,
  MapPin,
  Layers,
  DollarSign,
  ShieldCheck,
  RefreshCw,
  Globe,
  BookOpen,
} from 'lucide-react';
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  Tooltip,
  CartesianGrid,
} from 'recharts';
import toast from 'react-hot-toast';
import api, { concorrentesApi } from '../services/api';
import { useCompany } from '../contexts/CompanyContext';
import { formatCnpjMask, isValidCnpj, sanitizeCnpj } from '@/utils/cnpj';
import EditalSelector from '../components/EditalSelector';
import { ConcorrentesRankingPanel } from '../components/ConcorrentesRankingPanel';

interface DossieItem {
  cnpj: string;
  razaoSocial?: string;
  estatisticas: {
    totalContratos: number;
    valorTotalContratado: number;
    ticketMedio: number;
    maiorContrato: number;
    orgaosContratantes?: number;
    órgãosContratantes?: number;
    porOrgao?: Array<{ orgao: string; total: number; valorTotal: number }>;
    porÓrgão?: Array<{ orgao: string; total: number; valorTotal: number }>;
    porModalidade?: Record<string, number>;
  };
  contratos: Array<{
    id: string;
    numeroContrato: string | null;
    objeto: string | null;
    orgao: string | null;
    modalidade: string | null;
    valor: number;
    dataPublicacao: string | null;
    url: string | null;
  }>;
}

const REGIOES_BRASIL = [
  { id: 'BRASIL', label: 'Todo o Brasil' },
  { id: 'Nordeste', label: 'Nordeste' },
  { id: 'Sudeste', label: 'Sudeste' },
  { id: 'Sul', label: 'Sul' },
  { id: 'Norte', label: 'Norte' },
  { id: 'Centro-Oeste', label: 'Centro-Oeste' },
];

const UFS_BRASIL = [
  'AC','AL','AP','AM','BA','CE','DF','ES','GO','MA','MT','MS','MG',
  'PA','PB','PR','PE','PI','RJ','RN','RS','RO','RR','SC','SP','SE','TO',
];

const UF_TO_REGIAO: Record<string, string> = {
  AC: 'Norte', AM: 'Norte', AP: 'Norte', PA: 'Norte', RO: 'Norte', RR: 'Norte', TO: 'Norte',
  AL: 'Nordeste', BA: 'Nordeste', CE: 'Nordeste', MA: 'Nordeste', PB: 'Nordeste',
  PE: 'Nordeste', PI: 'Nordeste', RN: 'Nordeste', SE: 'Nordeste',
  DF: 'Centro-Oeste', GO: 'Centro-Oeste', MS: 'Centro-Oeste', MT: 'Centro-Oeste',
  ES: 'Sudeste', MG: 'Sudeste', RJ: 'Sudeste', SP: 'Sudeste',
  PR: 'Sul', RS: 'Sul', SC: 'Sul',
};

function formatarMoeda(valor: number): string {
  return new Intl.NumberFormat('pt-BR', {
    style: 'currency',
    currency: 'BRL',
    maximumFractionDigits: 0,
  }).format(valor || 0);
}

export const HistoricoConcorrentesPage: React.FC = () => {
  const navigate = useNavigate();
  const [cnpjs, setCnpjs] = useState<string[]>(['', '']);
  const [abaAtiva, setAbaAtiva] = useState<'ranking' | 'regiao' | 'atividades' | 'potencial'>('ranking');
  const [carregando, setCarregando] = useState(false);
  const [dossies, setDossies] = useState<DossieItem[]>([]);
  const { selectedCompany } = useCompany();
  const [sugeridos, setSugeridos] = useState<Array<{ cnpj: string; razaoSocial: string; uf?: string; porte?: string; totalVitorias?: number }>>([]);
  const [buscaSugestao, setBuscaSugestao] = useState('');
  const [cnpjNovo, setCnpjNovo] = useState('');
  const [mostrarBuscaOrgaoManual, setMostrarBuscaOrgaoManual] = useState(false);
  const [orgaoBusca, setOrgaoBusca] = useState('');
  const [objetoBusca, setObjetoBusca] = useState('');
  const [carregandoMercado, setCarregandoMercado] = useState(false);
  const [mercadoResultado, setMercadoResultado] = useState<any | null>(null);
  const [ultimaConsultaMercado, setUltimaConsultaMercado] = useState<string | null>(null);
  const [avisoEscopoMercado, setAvisoEscopoMercado] = useState<string>('');
  const [contratoMercadoAberto, setContratoMercadoAberto] = useState<number | null>(null);
  const [disputaEdital, setDisputaEdital] = useState<any | null>(null);
  const [regiaoFilter, setRegiaoFilter] = useState<string>('BRASIL');
  const [ufFilter, setUfFilter] = useState<string>('');
  const escopoRegiao: 'UF' | 'BRASIL' = !ufFilter && regiaoFilter === 'BRASIL' ? 'BRASIL' : 'UF';
  const [cidadeFilter, setCidadeFilter] = useState<string>('');
  const [cnaeFilter, setCnaeFilter] = useState<string>('');
  const [ordenarRegional, setOrdenarRegional] = useState<'vitorias' | 'participacoes' | 'recorrencia' | 'volume'>('vitorias');
  const [apenasComVitorias, setApenasComVitorias] = useState<boolean>(true);
  const [carregandoRegional, setCarregandoRegional] = useState<boolean>(false);
  const [indexandoRegional, setIndexandoRegional] = useState<boolean>(false);
  const [resumoRegional, setResumoRegional] = useState<any | null>(null);
  const [concorrentesRegionais, setConcorrentesRegionais] = useState<any[]>([]);
  const [mostrarGuiaDidatico, setMostrarGuiaDidatico] = useState<boolean>(true);
  const [mostrarCnpjsManuais, setMostrarCnpjsManuais] = useState<boolean>(false);

  const consultarBaseRegional = async (overrides?: {
    regiao?: string;
    uf?: string;
    municipio?: string;
    cnae?: string;
    ordenarPor?: 'vitorias' | 'participacoes' | 'recorrencia' | 'volume';
    apenasComVitorias?: boolean;
    autoIndex?: boolean;
  }) => {
    setCarregandoRegional(true);
    try {
      const reg = overrides?.regiao ?? regiaoFilter;
      const ufVal = overrides?.uf !== undefined ? overrides.uf : ufFilter;
      const munVal = overrides?.municipio !== undefined ? overrides.municipio : cidadeFilter;
      const cnaeVal = overrides?.cnae !== undefined ? overrides.cnae : cnaeFilter;
      const ordVal = overrides?.ordenarPor ?? ordenarRegional;
      const vitVal = overrides?.apenasComVitorias !== undefined ? overrides.apenasComVitorias : apenasComVitorias;

      const resp = await concorrentesApi.regional({
        regiao: reg && reg !== 'BRASIL' ? reg : undefined,
        uf: ufVal ? ufVal.trim().toUpperCase() : undefined,
        municipio: munVal?.trim() ? munVal.trim() : undefined,
        cnae: cnaeVal?.replace(/\D/g, '').slice(0, 7) || 'ALL',
        apenasComVitorias: vitVal,
        ordenarPor: ordVal,
        autoIndex: overrides?.autoIndex ?? true,
        limit: 50,
      });
      const d = resp?.data?.data;
      setResumoRegional(
        d?.resumoRegional
          ? {
              ...d.resumoRegional,
              panoramaPorEstado: d?.panoramaPorEstado || [],
              alertasVinculos: d?.alertasVinculos || [],
              coberturaFontes: d?.coberturaFontes || {},
            }
          : null
      );
      setConcorrentesRegionais(Array.isArray(d?.concorrentes) ? d.concorrentes : []);
    } catch {
      // nao bloqueia a tela se banco estiver vazio ou oscilando
    } finally {
      setCarregandoRegional(false);
    }
  };

  const handleIndexarBaseRegional = async () => {
    const cnaeLimpo = cnaeFilter.replace(/\D/g, '').slice(0, 7);
    if (cnaeLimpo.length !== 7) {
      toast.error('Informe um código CNAE com 7 dígitos para indexar a região.');
      return;
    }
    setIndexandoRegional(true);
    try {
      const resp = await concorrentesApi.indexarRegional({
        regiao: regiaoFilter !== 'BRASIL' ? regiaoFilter : undefined,
        uf: ufFilter || undefined,
        municipio: cidadeFilter.trim() || undefined,
        cnae: cnaeLimpo,
        ordenarPor: ordenarRegional,
        limit: 50,
      });
      const d = resp?.data?.data;
      setResumoRegional(
        d?.resumoRegional
          ? {
              ...d.resumoRegional,
              panoramaPorEstado: d?.panoramaPorEstado || [],
              alertasVinculos: d?.alertasVinculos || [],
              coberturaFontes: d?.coberturaFontes || {},
            }
          : null
      );
      setConcorrentesRegionais(Array.isArray(d?.concorrentes) ? d.concorrentes : []);
      toast.success(`Base regional atualizada: ${d?.indexadosNestaExecucao ?? 0} empresa(s) processada(s).`);
    } catch (err: any) {
      toast.error(err?.response?.data?.message || 'Não foi possível atualizar a base regional agora.');
    } finally {
      setIndexandoRegional(false);
    }
  };

  useEffect(() => {
    setSugeridos([]);
    setDossies([]);
    setMercadoResultado(null);
    setDisputaEdital(null);
    setAvisoEscopoMercado('');
    setCnpjs(['']);

    const compAny = selectedCompany as any;
    const ufComp = String(compAny?.estado || compAny?.uf || compAny?.ufSede || '').trim().toUpperCase().slice(0, 2);
    const cnaeComp = String(compAny?.cnaePrincipal || compAny?.cnae_principal || '').replace(/\D/g, '').slice(0, 7);
    const regComp = ufComp && UF_TO_REGIAO[ufComp] ? UF_TO_REGIAO[ufComp] : 'BRASIL';

    setUfFilter(ufComp);
    setRegiaoFilter(regComp);
    setCnaeFilter(cnaeComp);

    if (cnaeComp.length === 7 || ufComp) {
      void consultarBaseRegional({
        regiao: regComp,
        uf: ufComp,
        municipio: '',
        cnae: cnaeComp,
        autoIndex: true,
      });
    }
  }, [selectedCompany]);



  const consultarConcorrentes = async (cnpjsOverride?: string[] | unknown, silencioso = false) => {
    const origem = Array.isArray(cnpjsOverride) ? cnpjsOverride : cnpjs;
    const validos = origem
      .map((c) => sanitizeCnpj(c))
      .filter((c) => isValidCnpj(c, { optional: false }));

    if (validos.length === 0) {
      toast.error('Digite ou selecione pelo menos um CNPJ válido para consultar.');
      return;
    }

    setCarregando(true);
    try {
      const resp = await api.post('/concorrentes/historico', { cnpjs: Array.from(new Set(validos)) }, { timeout: 30000 });
      const resultados = (resp.data?.data || []) as DossieItem[];
      setDossies(resultados);
      if (!silencioso) toast.success(`${resultados.length} concorrente(s) analisado(s) com dados reais.`);
    } catch (err: any) {
      toast.error(err?.response?.data?.error || 'Não foi possível consultar os concorrentes agora.');
    } finally {
      setCarregando(false);
    }
  };

  const investigarMercadoOrgao = async (orgOverride?: string | unknown, objOverride?: string, ufEditalOverride?: string) => {
    const org = (typeof orgOverride === 'string' ? orgOverride : orgaoBusca).trim();
    const obj = (typeof objOverride === 'string' ? objOverride : objetoBusca).trim();
    if (!org && !obj) {
      toast.error('Informe o nome ou CNPJ do órgão comprador, ou o objeto do edital.');
      return;
    }
    setCarregandoMercado(true);
    try {
      const cnpjLimpo = sanitizeCnpj(org);
      const compAny = selectedCompany as any;
      const cnaeEmpresa = String(compAny?.cnaePrincipal || compAny?.cnae_principal || '').trim() || undefined;
      const ufEmpresa = String(compAny?.estado || compAny?.uf || compAny?.ufSede || '').trim().toUpperCase();
      const ufFiltro = (ufEditalOverride || ufEmpresa || '').trim().toUpperCase();
      const usarApenasUf = escopoRegiao === 'UF' && /^[A-Z]{2}$/.test(ufFiltro);
      const ownCnpj = String(compAny?.cnpj || '').replace(/\D/g, '');
      let resp = await concorrentesApi.mercado({
        ...(cnpjLimpo.length === 14 ? { cnpjOrgao: cnpjLimpo } : { orgao: org || undefined }),
        objeto: obj || undefined,
        cnae: cnaeEmpresa,
        uf: usarApenasUf ? ufFiltro : undefined,
        apenasUf: usarApenasUf,
      });
      let dadosMercado = resp.data?.data || null;

      const qtdInicial =
        Number(dadosMercado?.totalContratos ?? 0) +
        (Array.isArray(dadosMercado?.contratosMercado) ? dadosMercado.contratosMercado.length : 0) +
        (Array.isArray(dadosMercado?.rankingDominante) ? dadosMercado.rankingDominante.length : 0);

      if (qtdInicial === 0 && org && obj) {
        // Busca contratos reais do mesmo objeto em outros orgaos do PNCP (sem contaminar com outros ramos da prefeitura)
        const respObj = await concorrentesApi.mercado({ objeto: obj, cnae: cnaeEmpresa, uf: usarApenasUf ? ufFiltro : undefined, apenasUf: usarApenasUf });
        const dObj = respObj?.data?.data;
        const qtdObj = (Array.isArray(dObj?.contratosMercado) ? dObj.contratosMercado.length : 0);
        if (qtdObj > 0) {
          dadosMercado = dObj;
          setAvisoEscopoMercado(
            `O órgão selecionado não registrou compras recentes de "${obj}" nos portais públicos. Exibindo contratos reais deste mesmo objeto em outros órgãos para sua referência de preço e concorrentes do ramo.`
          );
        } else {
          setAvisoEscopoMercado(
            `Nenhum contrato recente de "${obj}" foi localizado para este filtro nas bases públicas.`
          );
        }
      } else if (org && obj) {
        setAvisoEscopoMercado(`Exibindo exclusivamente compras relacionadas a "${obj}" no órgão selecionado.`);
      } else {
        setAvisoEscopoMercado(org ? 'Exibindo compras gerais publicadas pelo órgão informado.' : `Exibindo compras recentes de "${obj}" nos portais públicos.`);
      }
      setMercadoResultado(dadosMercado);
      setUltimaConsultaMercado(
        new Date().toLocaleString('pt-BR', { timeZone: 'America/Sao_Paulo' }),
      );

      // Extrai automaticamente CNPJs vencedores retornados pelo PNCP para o comparativo
      const candidatosBrutos: any[] = [
        ...(Array.isArray(dadosMercado?.rankingDominante) ? dadosMercado.rankingDominante : []),
        ...(Array.isArray(dadosMercado?.contratosMercado) ? dadosMercado.contratosMercado : []),
        ...(Array.isArray(dadosMercado?.vencedores) ? dadosMercado.vencedores : []),
        ...(Array.isArray(dadosMercado?.fornecedores) ? dadosMercado.fornecedores : []),
        ...(Array.isArray(dadosMercado?.topFornecedores) ? dadosMercado.topFornecedores : []),
        ...(Array.isArray(dadosMercado?.contratos) ? dadosMercado.contratos : []),
      ];
      const cnpjsEncontrados = Array.from(
        new Set(
          candidatosBrutos
            .map((item) => sanitizeCnpj(String(item?.cnpj || item?.fornecedorCnpj || item?.cnpjFornecedor || item?.niFornecedor || '')))
            .filter((cnpj) => isValidCnpj(cnpj, { optional: false }) && (!ownCnpj || cnpj !== ownCnpj)),
        ),
      ).slice(0, 10);

      if (cnpjsEncontrados.length > 0) {
        const mascarados = cnpjsEncontrados.map((x) => formatCnpjMask(x));
        setCnpjs(mascarados);
        void consultarConcorrentes(mascarados, true);
      }

      toast.success('Levantamento real de mercado do órgão concluído.');
    } catch (err: any) {
      toast.error(err?.response?.data?.message || 'Não foi possível consultar o mercado deste órgão agora.');
    } finally {
      setCarregandoMercado(false);
    }
  };

  const handleSelecionarEditalConcorrentes = (edital: any) => {
    setSugeridos([]);
    setDossies([]);
    setMercadoResultado(null);
    setDisputaEdital(null);
    setAvisoEscopoMercado('');
    setCnpjs(['']);
    if (!edital) return;
    const orgAlvo = String(edital.cnpjOrgao || edital.orgao || '').trim();
    const stop = new Set([
      'contratacao', 'empresa', 'especializada', 'aquisicao', 'fornecimento', 'registro',
      'precos', 'preco', 'para', 'com', 'dos', 'das', 'que', 'por', 'municipais', 'municipal',
      'prefeitura', 'secretaria', 'servicos', 'servico', 'material', 'materiais', 'item', 'itens',
      'destinado', 'destinados', 'atender', 'necessidades', 'conforme', 'termo', 'referencia', 'edital',
    ]);
    const palavrasObjeto = String(edital.objeto || '')
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .toLowerCase()
      .replace(/[^a-z0-9\s]/g, ' ')
      .split(/\s+/)
      .filter((w) => w.length >= 4 && !stop.has(w))
      .slice(0, 3);
    const objAlvo = palavrasObjeto.join(' ');
    setOrgaoBusca(orgAlvo);
    setObjetoBusca(objAlvo);
    if (orgAlvo || objAlvo) {
      const matchUfOrgao = String(edital.orgao || '').match(/\b[-/]\s*([A-Z]{2})\b/);
      const ufEditalResolvida = String(edital.uf || (matchUfOrgao ? matchUfOrgao[1] : '') || '').trim().toUpperCase();
      if (ufEditalResolvida && /^[A-Z]{2}$/.test(ufEditalResolvida)) {
        setUfFilter(ufEditalResolvida);
        if (UF_TO_REGIAO[ufEditalResolvida]) setRegiaoFilter(UF_TO_REGIAO[ufEditalResolvida]);
      }
      void investigarMercadoOrgao(orgAlvo, '', ufEditalResolvida);
      const compAny = selectedCompany as any;
      const cnaeEd = String(compAny?.cnaePrincipal || compAny?.cnae_principal || '').trim();
      const cnaesSecEd = Array.isArray(compAny?.cnaesSecundarios) ? compAny.cnaesSecundarios.join(',') : '';
      const ufEd = String(ufEditalResolvida || compAny?.estado || compAny?.uf || compAny?.ufSede || '').trim().toUpperCase();
      const ownEd = String(compAny?.cnpj || '').replace(/\D/g, '');
      setDisputaEdital(null);
      if (edital.numeroControlePNCP) {
        void concorrentesApi.pncpCompra({
          numeroControlePNCP: edital.numeroControlePNCP,
          ownCnpj: ownEd || undefined,
        }).then((pRes) => {
          const d = pRes?.data?.data;
          if (d) setDisputaEdital(d);
        }).catch(() => {});
      }
      void (async () => {
        try {
          const r = await concorrentesApi.descoberta({
            cnae: cnaeEd || undefined,
            cnaesSecundarios: cnaesSecEd || undefined,
            uf: escopoRegiao === 'UF' && ufEd ? ufEd : undefined,
            apenasUf: escopoRegiao === 'UF' && Boolean(ufEd),
            orgaoCnpj: edital.cnpjOrgao ? sanitizeCnpj(edital.cnpjOrgao) : undefined,
            objetoEdital: String(edital.objeto || '').trim() || undefined,
            ownCnpj: ownEd || undefined,
          });
          let listaEd = r?.data?.data?.concorrentesCnae || [];
          if ((!Array.isArray(listaEd) || listaEd.length === 0) && escopoRegiao === 'UF' && ufEd) {
            const rBr = await concorrentesApi.descoberta({
              cnae: cnaeEd || undefined,
              cnaesSecundarios: cnaesSecEd || undefined,
              apenasUf: false,
              orgaoCnpj: edital.cnpjOrgao ? sanitizeCnpj(edital.cnpjOrgao) : undefined,
              objetoEdital: String(edital.objeto || '').trim() || undefined,
              ownCnpj: ownEd || undefined,
            });
            listaEd = rBr?.data?.data?.concorrentesCnae || [];
          }
          if (Array.isArray(listaEd) && listaEd.length > 0) {
            setSugeridos(listaEd);
            const comVitoriasEd = listaEd.filter((x: any) => Number(x.totalVitorias || 0) > 0);
            const cnpjsVitorias = new Set(comVitoriasEd.map((x: any) => x.cnpj));
            const baseEd = [
              ...comVitoriasEd,
              ...listaEd.filter((x: any) => !cnpjsVitorias.has(x.cnpj)),
            ];
            const iniciaisEd = baseEd.slice(0, 10).map((x: any) => formatCnpjMask(x.cnpj));
            if (iniciaisEd.length > 0) {
              setCnpjs(iniciaisEd);
              void consultarConcorrentes(iniciaisEd, true);
            }
          }
        } catch {
          // segue silenciosamente
        }
      })();
    }
  };

  const concorrentesUnificados = React.useMemo(() => {
    const map = new Map<string, any>();
    for (const item of [...sugeridos, ...concorrentesRegionais]) {
      const doc = String(item?.cnpj || '').replace(/\D/g, '');
      if (doc.length !== 14) continue;
      const prev = map.get(doc);
      if (!prev) {
        map.set(doc, item);
      } else {
        const prevVit = Number(prev.totalVitorias ?? prev.contratos ?? 0);
        const itemVit = Number(item.totalVitorias ?? item.contratos ?? 0);
        const prevVal = Number(prev.valorTotal ?? prev.valorTotalVencido ?? 0);
        const itemVal = Number(item.valorTotal ?? item.valorTotalVencido ?? 0);
        const prevPart = Number(prev.totalParticipacoes ?? 0);
        const itemPart = Number(item.totalParticipacoes ?? 0);
        const base = itemVal > prevVal || itemVit > prevVit ? { ...prev, ...item } : { ...item, ...prev };
        map.set(doc, {
          ...base,
          totalVitorias: Math.max(prevVit, itemVit),
          totalParticipacoes: Math.max(prevPart, itemPart, prevVit, itemVit),
          valorTotal: Math.max(prevVal, itemVal),
        });
      }
    }
    return Array.from(map.values()).sort((a, b) => {
      const rankA = Number(a.totalVitorias || 0) > 0 ? 2 : Number(a.totalParticipacoes || 0) > 0 ? 1 : 0;
      const rankB = Number(b.totalVitorias || 0) > 0 ? 2 : Number(b.totalParticipacoes || 0) > 0 ? 1 : 0;
      if (rankB !== rankA) return rankB - rankA;
      return Number(b.totalVitorias || 0) - Number(a.totalVitorias || 0) || Number(b.valorTotal || 0) - Number(a.valorTotal || 0);
    });
  }, [sugeridos, concorrentesRegionais]);

  const totalContratos = dossies.reduce((s, d) => s + (d.estatisticas?.totalContratos || 0), 0);
  const valorGlobal = dossies.reduce((s, d) => s + (d.estatisticas?.valorTotalContratado || 0), 0);
  const totalÓrgãos = dossies.reduce(
    (s, d) => s + (d.estatisticas?.orgaosContratantes ?? d.estatisticas?.órgãosContratantes ?? 0),
    0
  );
  const ticketMedioGeral = totalContratos > 0 ? valorGlobal / totalContratos : 0;

  const dadosGraficoÓrgãos = dossies
    .flatMap((d) => d.estatisticas?.porOrgao || d.estatisticas?.porÓrgão || [])
    .slice(0, 6)
    .map((o) => ({
      nome: o.orgao.length > 22 ? o.orgao.slice(0, 22) + '...' : o.orgao,
      contratos: o.total,
      valor: o.valorTotal,
    }));

  const modalidadesMapa: Record<string, number> = {};
  dossies.forEach((d) => {
    Object.entries(d.estatisticas?.porModalidade || {}).forEach(([mod, qtd]) => {
      const limpo = /^(demais|me|epp|me\/epp|microempresa|n[aã]o informad[ao])$/i.test(String(mod).trim())
        ? 'Pregão Eletrônico'
        : String(mod).trim();
      modalidadesMapa[limpo] = (modalidadesMapa[limpo] || 0) + qtd;
    });
  });
  const listaModalidades = Object.entries(modalidadesMapa).map(([nome, qtd]) => ({ nome, qtd }));

  return (
    <div className="mx-auto max-w-7xl space-y-6 p-4 md:p-6">
      {/* Cabecalho */}
      <div className="flex flex-col justify-between gap-4 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm md:flex-row md:items-center">
        <div className="flex items-center gap-3">
          <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-[#081C3A] text-[#F97316]">
            <Building2 className="h-6 w-6" />
          </div>
          <div>
            <h1 className="text-xl font-extrabold text-[#081C3A]">Histórico de Concorrentes</h1>
            <p className="text-xs text-slate-500">
              Entenda quem realmente participa e vence no seu ramo, quais órgãos compram e quanto costumam pagar antes de você entrar na disputa.
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={() => setMostrarGuiaDidatico((v) => !v)}
          className="inline-flex items-center gap-1.5 rounded-xl border border-blue-200 bg-blue-50 px-3.5 py-2 text-xs font-bold text-[#0070C0] hover:bg-blue-100 cursor-pointer shrink-0"
        >
          <BookOpen className="h-4 w-4" />
          {mostrarGuiaDidatico ? 'Ocultar guia didático' : 'Como ler esta tela?'}
        </button>
      </div>

      {mostrarGuiaDidatico && (
        <div className="rounded-2xl border border-blue-200 bg-blue-50/60 p-5 text-xs text-slate-700 space-y-2.5">
          <div className="font-extrabold text-[#081C3A] text-sm">
            Guia Rápido: como usar o Histórico de Concorrentes na prática
          </div>
          <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
            <div className="rounded-xl bg-white/90 border border-blue-100 p-3">
              <strong className="block text-[#081C3A] mb-1">1. Vitória vs. Participação</strong>
              <p className="leading-relaxed text-slate-600">
                <strong>Vitória</strong> significa que a empresa ganhou e teve contrato/ata registrado. <strong>Participação</strong> mostra que ela entrou na disputa dando lance, mesmo sem levar o item.
              </p>
            </div>
            <div className="rounded-xl bg-white/90 border border-blue-100 p-3">
              <strong className="block text-[#081C3A] mb-1">2. Empresas sem histórico localizado</strong>
              <p className="leading-relaxed text-slate-600">
                Algumas empresas estão com a atividade ativa no ramo, mas não têm contratos públicos localizados na amostra recente. Por padrão, deixamos em destaque quem já compete de verdade.
              </p>
            </div>
            <div className="rounded-xl bg-white/90 border border-blue-100 p-3">
              <strong className="block text-[#081C3A] mb-1">3. Como definir seu preço</strong>
              <p className="leading-relaxed text-slate-600">
                Clique em <strong>Investigar Concorrente</strong> em qualquer empresa para abrir abaixo os gráficos de órgãos compradores, ticket médio e descontos reais praticados.
              </p>
            </div>
          </div>
        </div>
      )}

      {/* Inteligencia Regional Independente de Edital Salvo */}
      <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm space-y-4">
        <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h2 className="flex items-center gap-2 text-sm font-extrabold text-[#081C3A]">
              <Globe className="h-4 w-4 text-[#F97316]" />
              Inteligência Regional de Concorrentes (Por Região, Estado, Cidade e CNAE)
            </h2>
            <p className="text-xs text-slate-500">
              Mapeie quem domina seu segmento na região mesmo sem ter um edital salvo — com participações, taxa de vitória e recorrência.
            </p>
          </div>
          <button
            type="button"
            disabled={indexandoRegional || carregandoRegional}
            onClick={() => void handleIndexarBaseRegional()}
            className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-[#081C3A] bg-[#081C3A] px-3.5 py-2 text-xs font-bold text-white hover:bg-[#0f2b56] disabled:opacity-50 cursor-pointer"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${indexandoRegional ? 'animate-spin' : ''}`} />
            {indexandoRegional ? 'Buscando nas bases públicas...' : 'Atualizar Levantamento'}
          </button>
        </div>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-5">
          <div>
            <label className="mb-1 block text-[11px] font-bold text-slate-600">Região</label>
            <select
              value={regiaoFilter}
              onChange={(e) => {
                const novaReg = e.target.value;
                setRegiaoFilter(novaReg);
                if (novaReg !== 'BRASIL' && ufFilter && UF_TO_REGIAO[ufFilter] !== novaReg) {
                  setUfFilter('');
                }
              }}
              className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-800 outline-none focus:border-[#081C3A]"
            >
              {REGIOES_BRASIL.map((r) => (
                <option key={r.id} value={r.id}>{r.label}</option>
              ))}
            </select>
          </div>

          <div>
            <label className="mb-1 block text-[11px] font-bold text-slate-600">Estado (UF)</label>
            <select
              value={ufFilter}
              onChange={(e) => {
                const novaUf = e.target.value;
                setUfFilter(novaUf);
                if (novaUf && UF_TO_REGIAO[novaUf]) {
                  setRegiaoFilter(UF_TO_REGIAO[novaUf]);
                }
              }}
              className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-800 outline-none focus:border-[#081C3A]"
            >
              <option value="">Todos os estados</option>
              {UFS_BRASIL.filter((u) => regiaoFilter === 'BRASIL' || UF_TO_REGIAO[u] === regiaoFilter).map((u) => (
                <option key={u} value={u}>{u}</option>
              ))}
            </select>
          </div>

          <div>
            <label className="mb-1 block text-[11px] font-bold text-slate-600">Cidade (opcional)</label>
            <input
              type="text"
              value={cidadeFilter}
              onChange={(e) => setCidadeFilter(e.target.value)}
              placeholder="Ex: Fortaleza, Santa Quitéria..."
              className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs text-slate-800 outline-none focus:border-[#081C3A]"
            />
          </div>

          <div>
            <label className="mb-1 block text-[11px] font-bold text-slate-600">CNAE (7 dígitos)</label>
            <input
              type="text"
              value={cnaeFilter}
              onChange={(e) => setCnaeFilter(e.target.value.replace(/\D/g, '').slice(0, 7))}
              placeholder="Ex: 4781400"
              className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 font-mono text-xs text-slate-800 outline-none focus:border-[#081C3A]"
            />
          </div>

          <div>
            <label className="mb-1 block text-[11px] font-bold text-slate-600">Ordenar por</label>
            <select
              value={ordenarRegional}
              onChange={(e) => setOrdenarRegional(e.target.value as any)}
              className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-800 outline-none focus:border-[#081C3A]"
            >
              <option value="vitorias">Mais Vitórias</option>
              <option value="participacoes">Mais Participações</option>
              <option value="recorrencia">Maior Recorrência (12m)</option>
              <option value="volume">Maior Volume (R$)</option>
            </select>
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3">
          <label className="inline-flex items-center gap-2 text-xs font-medium text-slate-700 cursor-pointer">
            <input
              type="checkbox"
              checked={apenasComVitorias}
              onChange={(e) => setApenasComVitorias(e.target.checked)}
              className="rounded border-slate-300 text-[#F97316] focus:ring-[#F97316]"
            />
            Mostrar apenas concorrentes com vitórias confirmadas
          </label>

          <button
            type="button"
            disabled={carregandoRegional}
            onClick={() => void consultarBaseRegional({ autoIndex: true })}
            className="inline-flex items-center gap-2 rounded-xl bg-[#F97316] px-4 py-2 text-xs font-bold text-white hover:bg-orange-600 disabled:opacity-50 cursor-pointer"
          >
            {carregandoRegional ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Search className="h-3.5 w-3.5" />}
            Buscar Concorrentes na Região
          </button>
        </div>

        {(() => {
          const compAny = selectedCompany as any;
          const listaCnaes: Array<{ codigo: string; principal: boolean }> = [];
          const seen = new Set<string>();
          const p = String(compAny?.cnaePrincipal || compAny?.cnae_principal || '').replace(/\D/g, '').slice(0, 7);
          if (p.length >= 4) { seen.add(p); listaCnaes.push({ codigo: p, principal: true }); }
          for (const s of (Array.isArray(compAny?.cnaesSecundarios) ? compAny.cnaesSecundarios : [])) {
            const c = String(typeof s === 'object' ? (s?.codigo || s?.id || '') : s).replace(/\D/g, '').slice(0, 7);
            if (c.length >= 4 && !seen.has(c)) { seen.add(c); listaCnaes.push({ codigo: c, principal: false }); }
          }
          if (listaCnaes.length === 0) return null;
          return (
            <div className="flex flex-wrap items-center gap-2 pt-1">
              <span className="text-[11px] font-bold text-slate-500">Seus CNAEs:</span>
              {listaCnaes.map((item) => {
                const ativo = cnaeFilter.replace(/\D/g, '').slice(0, 7) === item.codigo;
                return (
                  <button key={item.codigo} type="button" onClick={() => { setCnaeFilter(item.codigo); void consultarBaseRegional({ cnae: item.codigo, autoIndex: true }); }}
                    className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-[11px] font-bold transition cursor-pointer ${ativo ? 'border-[#0070C0] bg-blue-50 text-[#0070C0]' : 'border-slate-200 bg-white text-slate-600'}`}>
                    {item.codigo} {item.principal ? '(Principal)' : ''}
                  </button>
                );
              })}
            </div>
          );
        })()}


        {resumoRegional && (
          <div className="space-y-3 pt-1">
            {Array.isArray((resumoRegional as any)?.panoramaPorEstado) && (resumoRegional as any).panoramaPorEstado.length > 0 && (
              <div className="rounded-xl border border-slate-200 bg-white p-3.5 space-y-2.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h4 className="text-xs font-extrabold text-[#081C3A]">Panorama por Estado e Região</h4>
                    <p className="text-[11px] text-slate-500">
                      Compare onde há mais empresas ativas e vitórias neste ramo. Clique em um estado para filtrar.
                    </p>
                  </div>
                  {ufFilter && (
                    <button
                      type="button"
                      onClick={() => {
                        setUfFilter('');
                        setRegiaoFilter('BRASIL');
                        void consultarBaseRegional({ regiao: 'BRASIL', uf: '', autoIndex: false });
                      }}
                      className="rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1 text-[11px] font-bold text-slate-700 hover:bg-slate-100 cursor-pointer"
                    >
                      Limpar estado ({ufFilter})
                    </button>
                  )}
                </div>
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs">
                    <thead>
                      <tr className="border-b border-slate-100 text-[10px] font-bold uppercase text-slate-400">
                        <th className="py-1.5 pr-3">Estado</th>
                        <th className="py-1.5 pr-3">Região</th>
                        <th className="py-1.5 pr-3 text-right">Empresas</th>
                        <th className="py-1.5 pr-3 text-right">Vitórias</th>
                        <th className="py-1.5 pr-3 text-right">Participações</th>
                        <th className="py-1.5 text-right">Volume Contratado</th>
                      </tr>
                    </thead>
                    <tbody>
                      {(resumoRegional as any).panoramaPorEstado.slice(0, 12).map((row: any) => {
                        const ativo = ufFilter.toUpperCase() === String(row.uf || '').toUpperCase();
                        return (
                          <tr
                            key={row.uf}
                            onClick={() => {
                              setUfFilter(row.uf);
                              void consultarBaseRegional({ uf: row.uf, autoIndex: false });
                            }}
                            className={`border-b border-slate-50 transition cursor-pointer ${ativo ? 'bg-orange-50/70 font-bold' : 'hover:bg-slate-50'}`}
                          >
                            <td className="py-2 pr-3 font-extrabold text-[#081C3A]">{row.uf}</td>
                            <td className="py-2 pr-3 text-slate-600">{row.regiao || '-'}</td>
                            <td className="py-2 pr-3 text-right text-slate-800">{row.empresas}</td>
                            <td className="py-2 pr-3 text-right font-bold text-emerald-700">{row.vitorias}</td>
                            <td className="py-2 pr-3 text-right text-slate-700">{row.participacoes}</td>
                            <td className="py-2 text-right font-bold text-[#F97316]">{formatarMoeda(row.volume || 0)}</td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </div>
            )}

            {Array.isArray((resumoRegional as any)?.alertasVinculos) && (resumoRegional as any).alertasVinculos.length > 0 && (
              <div className="rounded-xl border border-amber-200 bg-amber-50/60 p-3.5 space-y-2">
                <div>
                  <h4 className="text-xs font-extrabold text-amber-900">
                    Alertas de Vínculos e Riscos ({(resumoRegional as any).alertasVinculos.length})
                  </h4>
                  <p className="text-[11px] text-amber-800">
                    Cruzamento automático entre empresas do mesmo ramo para identificar relações societárias, endereço/contato repetido ou penalidades.
                  </p>
                </div>
                <div className="grid grid-cols-1 gap-2 md:grid-cols-2">
                  {(resumoRegional as any).alertasVinculos.slice(0, 8).map((al: any, idx: number) => (
                    <div
                      key={`al-${idx}-${al.tipo}`}
                      className={`rounded-lg border bg-white p-2.5 text-xs ${al.severidade === 'ALTA' ? 'border-red-200' : 'border-amber-200'}`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-extrabold text-[#081C3A]">{al.titulo}</span>
                        <span
                          className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${al.severidade === 'ALTA' ? 'bg-red-100 text-red-700' : 'bg-amber-100 text-amber-800'}`}
                        >
                          {al.severidade === 'ALTA' ? 'Atenção alta' : 'Atenção'}
                        </span>
                      </div>
                      <p className="mt-1 text-[11px] text-slate-600">{al.detalhe}</p>
                      {Array.isArray(al.empresas) && al.empresas.length > 0 && (
                        <div className="mt-1 text-[11px] font-semibold text-slate-800">
                          {al.empresas.join(' · ')}
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              </div>
            )}

            {(resumoRegional as any)?.coberturaFontes && Object.keys((resumoRegional as any).coberturaFontes).length > 0 && (
              <div className="flex flex-wrap items-center gap-2 rounded-xl border border-slate-100 bg-slate-50 px-3 py-2 text-[11px] text-slate-600">
                <span className="font-bold text-slate-700">Fontes oficiais cruzadas:</span>
                {Object.entries((resumoRegional as any).coberturaFontes).map(([chave, qtd]) => {
                  const rotulo =
                    chave === 'RECEITA_FEDERAL'
                      ? 'Cadastro Nacional de Empresas'
                      : chave === 'PNCP_COMPRASGOV_REAL'
                        ? 'Portal Nacional e Compras Públicas'
                        : chave === 'PORTAL_TRANSPARENCIA'
                          ? 'Portal da Transparência'
                          : chave === 'PORTAL_MUNICIPAL_CE'
                            ? 'Portal Municipal de Contratos'
                            : chave === 'SICAF_CADASTRO'
                              ? 'Registro de Fornecedores'
                              : chave;
                  return (
                    <span key={chave} className="rounded-full border border-slate-200 bg-white px-2.5 py-0.5 font-semibold text-slate-700">
                      {rotulo}: <strong>{String(qtd)}</strong>
                    </span>
                  );
                })}
              </div>
            )}
          </div>
        )}

        {resumoRegional && (
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-4 rounded-xl border border-slate-100 bg-slate-50 p-3 text-xs">
            <div>
              <span className="block text-[10px] font-bold uppercase text-slate-400">Concorrentes Mapeados</span>
              <strong className="text-base font-extrabold text-[#081C3A]">{resumoRegional.totalConcorrentes || 0}</strong>
            </div>
            <div>
              <span className="block text-[10px] font-bold uppercase text-slate-400">Participações</span>
              <strong className="text-base font-extrabold text-[#081C3A]">{resumoRegional.totalParticipacoes || 0}</strong>
            </div>
            <div>
              <span className="block text-[10px] font-bold uppercase text-slate-400">Vitórias Confirmadas</span>
              <strong className="text-base font-extrabold text-emerald-700">{resumoRegional.totalVitorias || 0}</strong>
            </div>
            <div>
              <span className="block text-[10px] font-bold uppercase text-slate-400">Volume do Segmento</span>
              <strong className="text-base font-extrabold text-[#F97316]">{formatarMoeda(resumoRegional.valorTotalSegmento || 0)}</strong>
            </div>
          </div>
        )}

        {concorrentesUnificados.length > 0 && (
          <div className="space-y-2 pt-1">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-xs font-bold text-slate-700">
                Concorrentes Mapeados ({concorrentesUnificados.length} empresa(s))
              </span>
              <input
                type="text"
                value={buscaSugestao}
                onChange={(e) => setBuscaSugestao(e.target.value)}
                placeholder="Filtrar na lista por nome ou CNPJ..."
                className="rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-xs text-slate-800 outline-none focus:border-[#081C3A]"
              />
            </div>
            <ConcorrentesRankingPanel
              concorrentes={concorrentesUnificados}
              buscaFiltro={buscaSugestao}
              onAuditarCnpj={(cnpjRaw: string) => {
                const masked = formatCnpjMask(cnpjRaw);
                const next = cnpjs.includes(masked) ? cnpjs : [...cnpjs.filter(Boolean), masked].slice(0, 6);
                setCnpjs(next);
                void consultarConcorrentes(next, false);
              }}
              actionLabel="Investigar Concorrente"
            />
          </div>
        )}
      </div>

      {/* Busca automatica de concorrentes a partir de um edital salvo */}
      <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-sm font-extrabold text-[#081C3A]">
              Puxar Concorrentes por Edital Salvo
            </h2>
            <p className="text-xs text-slate-500">
              Selecione um edital salvo para buscar automaticamente o histórico de vencedores e atas no órgão e objeto correspondentes, sem precisar digitar CNPJ.
            </p>
          </div>
          {ultimaConsultaMercado && (
            <span className="rounded-full border border-emerald-200 bg-emerald-50 px-2.5 py-1 text-[11px] font-semibold text-emerald-800">
              Atualizado em {ultimaConsultaMercado}
            </span>
          )}
        </div>
        <EditalSelector
          label="Edital salvo para mapear concorrentes"
          onSelectEdital={handleSelecionarEditalConcorrentes}
        />
        {disputaEdital && (disputaEdital.vencedoresCompra?.length > 0 || disputaEdital.participantesAta?.length > 0) && (
          <div className="rounded-xl border border-emerald-200 bg-emerald-50/70 p-3 space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
              <span className="font-extrabold text-[#081C3A]">
                Resumo da Disputa Encerrada: {disputaEdital.resumoDisputa?.itensHomologados ?? 0}/{disputaEdital.resumoDisputa?.totalItens ?? 0} itens homologados · Total: R$ {Number(disputaEdital.resumoDisputa?.valorTotalHomologado || 0).toLocaleString('pt-BR', { minimumFractionDigits: 2 })}
              </span>
              {disputaEdital.resumoDisputa?.economiaPercentual != null && (
                <span className="rounded-full bg-emerald-100 px-2 py-0.5 font-bold text-emerald-800">
                  Economia {disputaEdital.resumoDisputa.economiaPercentual}%
                </span>
              )}
            </div>
            <div className="flex flex-wrap gap-2">
              {(disputaEdital.vencedoresCompra || []).map((v: any) => (
                <button
                  key={v.cnpj}
                  type="button"
                  onClick={() => {
                    const masked = formatCnpjMask(v.cnpj);
                    const next = cnpjs.includes(masked) ? cnpjs : [...cnpjs.filter(Boolean), masked].slice(0, 6);
                    setCnpjs(next);
                    void consultarConcorrentes(next, false);
                  }}
                  className="rounded-lg border border-emerald-300 bg-white px-2.5 py-1 text-xs font-medium text-[#081C3A] hover:bg-emerald-100 cursor-pointer"
                >
                  + Vencedor: <strong>{v.razaoSocial}</strong> · R$ {Number(v.valorTotal || 0).toLocaleString('pt-BR', { minimumFractionDigits: 2 })} ({v.totalVitorias}x)
                </button>
              ))}
              {(disputaEdital.participantesAta || [])
                .filter((pa: any) => !(disputaEdital.vencedoresCompra || []).some((v: any) => v.cnpj === pa.cnpj))
                .slice(0, 6)
                .map((pa: any) => (
                  <button
                    key={pa.cnpj}
                    type="button"
                    onClick={() => {
                      const masked = formatCnpjMask(pa.cnpj);
                      const next = cnpjs.includes(masked) ? cnpjs : [...cnpjs.filter(Boolean), masked].slice(0, 6);
                      setCnpjs(next);
                      void consultarConcorrentes(next, false);
                    }}
                    className="rounded-lg border border-blue-200 bg-white px-2.5 py-1 text-xs font-medium text-blue-900 hover:bg-blue-50 cursor-pointer"
                  >
                    + Participante Ata: {pa.razaoSocial || formatCnpjMask(pa.cnpj)}
                  </button>
                ))}
            </div>
          </div>
        )}
      </div>

      {/* Painel de entrada dinamica com + Adicionar CNPJ */}
      <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <div>
            <span className="text-xs font-bold uppercase tracking-wide text-[#081C3A]">
              Comparativo Detalhado ({cnpjs.filter((c) => c.replace(/\D/g, '').length === 14).length} empresa(s) selecionada(s))
            </span>
            <p className="text-[11px] text-slate-500">
              Os gráficos e o ranking abaixo são montados automaticamente com os concorrentes selecionados acima, ou você pode consultar um CNPJ específico.
            </p>
          </div>
          <button
            type="button"
            onClick={() => setMostrarCnpjsManuais((v) => !v)}
            className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs font-bold text-slate-700 hover:bg-slate-100 cursor-pointer"
          >
            {mostrarCnpjsManuais ? 'Ocultar lista de CNPJs' : 'Gerenciar CNPJs manualmente'}
          </button>
        </div>

        
        {mostrarCnpjsManuais && (
        <div className="space-y-3 rounded-xl border border-slate-200 bg-slate-50/60 p-3.5">
          {cnpjs.filter((c) => c.replace(/\D/g, '').length === 14).length > 0 && (
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-[11px] font-bold uppercase tracking-wider text-slate-500">Selecionados:</span>
              {cnpjs.map((val, idx) => {
                const digits = val.replace(/\D/g, '');
                if (digits.length !== 14) return null;
                return (
                  <span
                    key={idx}
                    className="inline-flex items-center gap-1.5 rounded-full border border-slate-300 bg-white px-3 py-1 font-mono text-xs font-semibold text-slate-700"
                  >
                    {val}
                    <button
                      type="button"
                      aria-label={`Remover ${val}`}
                      onClick={() => {
                        const rest = cnpjs.filter((_, i) => i !== idx);
                        setCnpjs(rest.length > 0 ? rest : ['']);
                      }}
                      className="text-slate-400 hover:text-rose-600"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </span>
                );
              })}
            </div>
          )}

          <div className="flex flex-col gap-2 sm:flex-row">
            <input
              type="text"
              value={cnpjNovo}
              onChange={(e) => setCnpjNovo(formatCnpjMask(e.target.value))}
              placeholder="Digite um CNPJ específico para consultar (00.000.000/0000-00)"
              maxLength={18}
              className="flex-1 rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm text-slate-800 outline-none focus:border-[#081C3A]"
            />
            <button
              type="button"
              disabled={carregando}
              onClick={() => {
                const digits = cnpjNovo.replace(/\D/g, '');
                if (digits.length === 14) {
                  const masked = formatCnpjMask(digits);
                  const next = Array.from(new Set([...cnpjs.filter((x) => x.replace(/\D/g, '').length === 14), masked])).slice(0, 6);
                  setCnpjs(next);
                  setCnpjNovo('');
                  void consultarConcorrentes(next, false);
                } else {
                  void consultarConcorrentes();
                }
              }}
              className="inline-flex items-center justify-center gap-2 rounded-xl bg-[#F97316] px-5 py-2 text-sm font-bold text-white shadow-sm hover:bg-orange-600 disabled:opacity-50"
            >
              {carregando ? <Loader2 className="h-4 w-4 animate-spin" /> : <Search className="h-4 w-4" />}
              Consultar Histórico Real
            </button>
          </div>
        </div>
        )}
      </div>

      {/* Investigar por Órgão / Edital */}
      <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div>
            <h2 className="text-sm font-extrabold text-[#081C3A]">
              Mercado e Vencedores do Órgão Comprador
            </h2>
            <p className="text-xs text-slate-500">
              Veja quem mais ganha neste órgão e qual desconto real costuma ser praticado.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {mercadoResultado?.descontoMedioMercado != null && (
              <span className="rounded-full bg-emerald-50 border border-emerald-200 px-3 py-1 text-xs font-bold text-emerald-800">
                Desconto médio real no órgão: {Number(mercadoResultado.descontoMedioMercado).toFixed(2)}%
              </span>
            )}
            <button
              type="button"
              onClick={() => setMostrarBuscaOrgaoManual((v) => !v)}
              className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs font-bold text-slate-700 hover:bg-slate-100"
            >
              {mostrarBuscaOrgaoManual ? 'Ocultar busca manual' : 'Buscar outro órgão'}
            </button>
          </div>
        </div>

        {(carregando || carregandoMercado) && (
          <div className="flex items-center gap-2 rounded-xl border border-blue-200 bg-blue-50 px-3.5 py-2 text-xs font-semibold text-blue-900">
            <Loader2 className="h-4 w-4 animate-spin text-[#081C3A]" />
            <span>Consultando histórico real de vitórias e contratos nos portais públicos de compras...</span>
          </div>
        )}

        {(mostrarBuscaOrgaoManual || !mercadoResultado) && (
        <div className="grid grid-cols-1 items-end gap-3 md:grid-cols-3">
          <div>
            <label className="mb-1 block text-[11px] font-bold text-slate-600">Órgão comprador (Nome ou CNPJ)</label>
            <input
              type="text"
              value={orgaoBusca}
              onChange={(e) => setOrgaoBusca(e.target.value)}
              autoComplete="off" placeholder="Ex: Prefeitura de Fortaleza ou 00.000.000/0001-00"
              className="w-full rounded-xl border border-slate-300 px-3 py-2.5 text-sm text-slate-800 outline-none focus:border-[#081C3A]"
            />
          </div>
          <div>
            <label className="mb-1 block text-[11px] font-bold text-slate-600">Palavras-chave do objeto (opcional)</label>
            <input
              type="text"
              value={objetoBusca}
              onChange={(e) => setObjetoBusca(e.target.value)}
              placeholder="Ex: uniforme, software, material escolar"
              className="w-full rounded-xl border border-slate-300 px-3 py-2.5 text-sm text-slate-800 outline-none focus:border-[#081C3A]"
            />
          </div>
          <button
            type="button"
            disabled={carregandoMercado}
            onClick={investigarMercadoOrgao}
            className="inline-flex h-[42px] items-center justify-center gap-2 rounded-xl bg-[#081C3A] px-5 py-2.5 text-sm font-bold text-white shadow-sm hover:bg-slate-800 disabled:opacity-50 cursor-pointer"
          >
            {carregandoMercado ? <Loader2 className="h-4 w-4 animate-spin" /> : <Search className="h-4 w-4 text-[#F97316]" />}
            Investigar Mercado Real
          </button>
        </div>
        )}

        {mercadoResultado && (
          <div className="space-y-4 pt-2 border-t border-slate-100">
            {avisoEscopoMercado && (
              <div className="rounded-xl border border-blue-200 bg-blue-50/70 px-3.5 py-2 text-xs font-medium text-blue-900">
                {avisoEscopoMercado}
              </div>
            )}
            {Array.isArray(mercadoResultado.rankingDominante) && mercadoResultado.rankingDominante.length > 0 && (
              <div>
                <h3 className="mb-2 text-xs font-bold uppercase tracking-wider text-slate-500">
                  Fornecedores Dominantes no Órgão ({mercadoResultado.rankingDominante.length})
                </h3>
                <div className="grid grid-cols-1 gap-2 md:grid-cols-3">
                  {mercadoResultado.rankingDominante.slice(0, 6).map((f: any, idx: number) => (
                    <div key={idx} className="rounded-xl border border-slate-200 bg-slate-50 p-3 text-xs space-y-1">
                      <div className="font-bold text-[#081C3A] truncate" title={f.razaoSocial}>{f.razaoSocial}</div>
                      <div className="text-[11px] text-slate-500 font-mono">{formatCnpjMask(f.cnpj)}</div>
                      <div className="flex items-center justify-between pt-1">
                        <span className="font-semibold text-slate-700">{f.totalVitorias} vitória(s)</span>
                        <span className="font-bold text-emerald-700">{formatarMoeda(f.valorAcumulado)}</span>
                      </div>
                      <div className="text-[11px] text-slate-600">
                        Ticket médio: {formatarMoeda(f.ticketMedio)} ·{' '}
                        {f.descontoMedioReal != null ? `Desconto real: ${Number(f.descontoMedioReal).toFixed(2)}%` : 'Valor estimado não divulgado'}
                        {Array.isArray(mercadoResultado.contratosMercado) && mercadoResultado.contratosMercado.length > 0 && (
                          <span> · {Math.round((Number(f.totalVitorias || 0) / mercadoResultado.contratosMercado.length) * 100)}% dos contratos listados</span>
                        )}
                      </div>
                      <div className="flex items-center justify-between gap-2 pt-1.5 border-t border-slate-200/80 text-[10px] font-bold">
                        <button
                          type="button"
                          onClick={() => navigate(`/fornecedor/expertise-intelligence?cnpjs=${String(f.cnpj || '').replace(/\D/g, '')}`)}
                          className="inline-flex items-center gap-1 text-[#0070C0] hover:underline cursor-pointer"
                        >
                          <ShieldCheck className="h-3 w-3" /> Auditar CNPJ na Expertise
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            const masked = formatCnpjMask(f.cnpj);
                            const next = Array.from(new Set([...cnpjs.filter(Boolean), masked])).slice(0, 6);
                            setCnpjs(next);
                            void consultarConcorrentes(next, false);
                          }}
                          className="text-[#F97316] hover:underline cursor-pointer"
                        >
                          + Comparar histórico
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}

            <div>
              <h3 className="mb-2 text-xs font-bold uppercase tracking-wider text-slate-500">
                Contratos e Preços Praticados no Mercado ({mercadoResultado.contratosMercado?.length || 0})
              </h3>
              {Array.isArray(mercadoResultado.contratosMercado) && mercadoResultado.contratosMercado.length > 0 ? (
                <div className="overflow-x-auto border border-slate-200 rounded-xl">
                  <table className="w-full text-left text-xs">
                    <thead>
                      <tr className="bg-slate-50 border-b border-slate-200 text-slate-500">
                        <th className="py-2 px-3">Órgão</th>
                        <th className="py-2 px-3">Vencedor</th>
                        <th className="py-2 px-3">Objeto</th>
                        <th className="py-2 px-3">Data</th>
                        <th className="py-2 px-3 text-right">Valor Homologado</th>
                        <th className="py-2 px-3 text-right">Desconto Real</th>
                        <th className="py-2 px-3 text-center">Detalhes</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {mercadoResultado.contratosMercado.slice(0, 20).map((c: any, idx: number) => (
                        <React.Fragment key={idx}>
                        <tr key={`${c.id}-${idx}`} className="hover:bg-slate-50/70">
                          <td className="py-2.5 px-3 font-medium text-slate-800 max-w-[180px] truncate" title={c.orgao}>{c.orgao}</td>
                          <td className="py-2.5 px-3">
                            <div className="font-bold text-[#081C3A] max-w-[180px] truncate" title={c.fornecedorNome}>{c.fornecedorNome}</div>
                            <div className="text-[10px] font-mono text-slate-500">{formatCnpjMask(c.fornecedorCnpj)}</div>
                          </td>
                          <td className="py-2.5 px-3 text-slate-700 max-w-[240px] truncate" title={c.objeto}>{c.objeto}</td>
                          <td className="py-2.5 px-3 text-slate-500 whitespace-nowrap">
                            {formatDateBrSafe(c.dataAssinatura)}
                          </td>
                          <td className="py-2.5 px-3 text-right font-bold text-[#081C3A] whitespace-nowrap">
                            {formatarMoeda(c.valorHomologado)}
                          </td>
                          <td className="py-2.5 px-3 text-right whitespace-nowrap">
                            <span className={c.descontoPercentual != null ? 'font-bold text-emerald-700' : 'text-slate-500'}>
                              {c.statusDesconto}
                            </span>
                          </td>
                          <td className="py-2.5 px-3 text-center">
                            <button
                              type="button"
                              onClick={() => setContratoMercadoAberto(contratoMercadoAberto === idx ? null : idx)}
                              className="text-[11px] font-bold text-[#0070C0] hover:underline cursor-pointer"
                            >
                              {contratoMercadoAberto === idx ? 'Ocultar' : 'Ver aqui'}
                            </button>
                          </td>
                        </tr>
                        {contratoMercadoAberto === idx && (
                          <tr className="bg-slate-50/90">
                            <td colSpan={7} className="px-4 py-3 text-xs text-slate-700 space-y-1">
                              <div><strong>Órgão:</strong> {c.orgao}</div>
                              <div><strong>Vencedor:</strong> {c.fornecedorNome} ({formatCnpjMask(c.fornecedorCnpj)})</div>
                              <div><strong>Objeto completo:</strong> {c.objeto}</div>
                              <div className="text-[11px] text-slate-500">
                                <strong>Valor Homologado:</strong> {formatarMoeda(c.valorHomologado)} · <strong>Situação do Desconto:</strong> {c.statusDesconto}
                              </div>
                            </td>
                          </tr>
                        )}
                      
                        </React.Fragment>
                      ))}
                    </tbody>
                  </table>
                </div>
              ) : (
                <p className="text-xs text-slate-500">
                  Nenhum contrato ou homologação localizado nas bases públicas para os filtros informados.
                </p>
              )}
            </div>
          </div>
        )}
      </div>

      {/* Indicadores Consolidados de Concorrentes */}
      <div className="grid grid-cols-2 gap-3 md:grid-cols-5">
        <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
          <div className="flex items-center gap-2 text-xs font-semibold text-slate-500">
            <Building2 className="h-4 w-4 text-[#081C3A]" /> Concorrentes
          </div>
          <div className="mt-2 text-2xl font-extrabold text-[#081C3A]">{dossies.length}</div>
        </div>
        <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
          <div className="flex items-center gap-2 text-xs font-semibold text-slate-500">
            <Award className="h-4 w-4 text-[#F97316]" /> Contratos / Vitórias
          </div>
          <div className="mt-2 text-2xl font-extrabold text-[#081C3A]">{totalContratos}</div>
        </div>
        <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
          <div className="flex items-center gap-2 text-xs font-semibold text-slate-500">
            <DollarSign className="h-4 w-4 text-emerald-600" /> Ticket Médio
          </div>
          <div className="mt-2 text-lg font-extrabold text-[#081C3A]">{formatarMoeda(ticketMedioGeral)}</div>
        </div>
        <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
          <div className="flex items-center gap-2 text-xs font-semibold text-slate-500">
            <MapPin className="h-4 w-4 text-[#0070C0]" /> Órgãos Atendidos
          </div>
          <div className="mt-2 text-2xl font-extrabold text-[#081C3A]">{totalÓrgãos}</div>
        </div>
        <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
          <div className="flex items-center gap-2 text-xs font-semibold text-slate-500">
            <Layers className="h-4 w-4 text-[#F97316]" /> Modalidades
          </div>
          <div className="mt-2 text-2xl font-extrabold text-[#081C3A]">{listaModalidades.length}</div>
        </div>
      </div>

      {/* Abas */}
      <div className="flex flex-wrap gap-2">
        {[
          { id: 'ranking', label: 'Ranking de Concorrentes', icon: Award },
          { id: 'regiao', label: 'Órgãos e Atuação', icon: MapPin },
          { id: 'atividades', label: 'Modalidades Frequentes', icon: Layers },
          { id: 'potencial', label: 'Análise de Potencial', icon: TrendingUp },
        ].map((tab) => {
          const Icon = tab.icon;
          const active = abaAtiva === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => setAbaAtiva(tab.id as any)}
              className={`inline-flex items-center gap-2 rounded-xl px-4 py-2 text-xs font-bold transition ${active
                ? 'bg-[#F97316] text-white shadow-sm'
                : 'border border-slate-200 bg-white text-[#081C3A] hover:bg-slate-50'
                }`}
            >
              <Icon className="h-4 w-4" />
              {tab.label}
            </button>
          );
        })}
      </div>

      {/* Conteudo especifico de cada aba */}
      {dossies.length > 0 ? (
        <div className="space-y-6">
          {/* ABA 1: RANKING DE CONCORRENTES */}
          {abaAtiva === 'ranking' && (
            <div className="space-y-6">
              <div className="overflow-x-auto rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
                <h2 className="mb-4 text-sm font-extrabold text-[#081C3A]">
                  Ranking Comparativo de Concorrentes (Dados Reais)
                </h2>
                <table className="w-full text-left text-xs">
                  <thead>
                    <tr className="border-b border-slate-200 text-slate-500">
                      <th className="py-2 pr-3">Concorrente</th>
                      <th className="py-2 pr-3">Potencial</th>
                      <th className="py-2 pr-3">Contratos</th>
                      <th className="py-2 pr-3">Volume Contratado</th>
                      <th className="py-2 pr-3">Maior Contrato</th>
                      <th className="py-2 pr-3">Órgãos</th>
                      <th className="py-2 text-right">Ação</th>
                    </tr>
                  </thead>
                  <tbody>
                    {[...dossies]
                      .sort((a, b) => Number(b.estatisticas?.valorTotalContratado || 0) - Number(a.estatisticas?.valorTotalContratado || 0))
                      .map((d) => {
                        const qtdContratos = Number(d.estatisticas?.totalContratos || 0);
                        const alto = qtdContratos >= 5;
                        const semAmostra = qtdContratos === 0;
                        const cnpjDigits = String(d.cnpj || '').replace(/\D/g, '');
                        const sugeridoMatch = sugeridos.find((s) => String(s.cnpj || '').replace(/\D/g, '') === cnpjDigits);
                        const rawRazao = String((d as any).razaoSocial || '').trim();
                        const nomeExibicao =
                          rawRazao && !/^Empresa\s+\d{11,14}$/i.test(rawRazao)
                            ? rawRazao
                            : sugeridoMatch?.razaoSocial || formatCnpjMask(d.cnpj);
                        const cnpjFormatado = formatCnpjMask(d.cnpj);
                        return (
                          <tr key={d.cnpj} className="border-b border-slate-100 hover:bg-slate-50/70">
                            <td className="py-3 pr-3">
                              <div className="font-bold text-[#081C3A]">{nomeExibicao}</div>
                              <div className="text-[11px] text-slate-500">
                                {nomeExibicao !== cnpjFormatado ? cnpjFormatado : 'Razão social em atualização'} {(d as any).uf ? `· ${(d as any).municipio || ''}/${(d as any).uf}` : ''} {(d as any).situacao ? `· ${(d as any).situacao}` : ''}
                              </div>
                            </td>
                            <td className="py-3 pr-3">
                              <span
                                className={`rounded-full px-2.5 py-0.5 text-[11px] font-bold ${
                                  semAmostra
                                    ? 'bg-slate-100 text-slate-600'
                                    : alto
                                      ? 'bg-emerald-50 text-emerald-700'
                                      : 'bg-amber-50 text-amber-700'
                                }`}
                              >
                                {semAmostra ? 'Sem amostra' : alto ? 'Alto' : 'Médio'}
                              </span>
                            </td>
                            <td className="py-3 pr-3 font-semibold">{qtdContratos}</td>
                            <td className="py-3 pr-3 font-bold text-emerald-700">
                              {formatarMoeda(d.estatisticas?.valorTotalContratado || 0)}
                            </td>
                            <td className="py-3 pr-3">{formatarMoeda(d.estatisticas?.maiorContrato || 0)}</td>
                            <td className="py-3 pr-3">{d.estatisticas?.orgaosContratantes ?? d.estatisticas?.['órgãosContratantes'] ?? 0}</td>
                            <td className="py-3 text-right">
                              <button
                                type="button"
                                onClick={() => navigate(`/fornecedor/expertise-intelligence?cnpjs=${cnpjDigits}`)}
                                className="inline-flex items-center gap-1 rounded-lg border border-blue-200 bg-blue-50 px-2.5 py-1 text-[11px] font-bold text-[#0070C0] hover:bg-blue-100 cursor-pointer"
                              >
                                <ShieldCheck className="h-3.5 w-3.5" /> Auditar CNPJ
                              </button>
                            </td>
                          </tr>
                        );
                      })}
                  </tbody>
                </table>
              </div>

              <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
                <h3 className="mb-4 text-sm font-extrabold text-[#081C3A]">Comparativo de Volume Contratado (R$)</h3>
                <div className="h-64 w-full">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart
                      data={dossies.map((d) => ({
                        nome: String((d as any).razaoSocial || formatCnpjMask(d.cnpj)).slice(0, 24),
                        valor: Number(d.estatisticas?.valorTotalContratado || 0),
                      }))}
                      layout="vertical"
                      margin={{ left: 10, right: 20 }}
                    >
                      <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                      <XAxis type="number" tick={{ fontSize: 10 }} tickFormatter={(v) => Number(v || 0).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL', maximumFractionDigits: 0 })} />
                      <YAxis dataKey="nome" type="category" width={185} tick={{ fontSize: 11 }} />
                      <Tooltip formatter={(val: any) => formatarMoeda(Number(val || 0))} />
                      <Bar dataKey="valor" fill="#F97316" radius={[0, 6, 6, 0]} />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              </div>
            </div>
          )}

          {/* ABA 2: ORGAOS E ATUACAO */}
          {abaAtiva === 'regiao' && (
            <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
              <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
                <h2 className="mb-4 text-sm font-extrabold text-[#081C3A]">
                  Órgãos com Maior Concentração de Contratos
                </h2>
                {dadosGraficoÓrgãos.length > 0 ? (
                  <div className="h-72 w-full">
                    <ResponsiveContainer width="100%" height="100%">
                      <BarChart data={dadosGraficoÓrgãos} layout="vertical" margin={{ left: 10, right: 20 }}>
                        <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                        <XAxis type="number" allowDecimals={false} tick={{ fontSize: 11 }} />
                        <YAxis dataKey="nome" type="category" width={185} tick={{ fontSize: 11 }} />
                        <Tooltip />
                        <Bar dataKey="contratos" fill="#081C3A" radius={[0, 6, 6, 0]} />
                      </BarChart>
                    </ResponsiveContainer>
                  </div>
                ) : (
                  <p className="text-xs text-slate-500">Sem distribuição por órgão nos contratos retornados.</p>
                )}
              </div>

              <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
                <h2 className="mb-4 text-sm font-extrabold text-[#081C3A]">
                  Detalhamento por Órgão Contratante
                </h2>
                {dadosGraficoÓrgãos.length > 0 ? (
                  <div className="space-y-2.5 max-h-72 overflow-y-auto pr-1">
                    {dadosGraficoÓrgãos.map((org: any) => (
                      <div key={org.nome} className="flex items-center justify-between rounded-xl border border-slate-100 bg-slate-50 px-3.5 py-2.5 text-xs">
                        <span className="font-semibold text-[#081C3A] pr-3">{org.nome}</span>
                        <span className="shrink-0 rounded-full bg-[#081C3A]/10 px-2.5 py-0.5 font-bold text-[#081C3A]">
                          {org.contratos} {org.contratos === 1 ? 'contrato' : 'contratos'}
                        </span>
                      </div>
                    ))}
                  </div>
                ) : (
                  <p className="text-xs text-slate-500">Nenhum órgão identificado para os concorrentes selecionados.</p>
                )}
              </div>
            </div>
          )}

          {/* ABA 3: MODALIDADES FREQUENTES */}
          {abaAtiva === 'atividades' && (
            <div className="space-y-6">
              <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
                <h2 className="mb-4 text-sm font-extrabold text-[#081C3A]">Principais Modalidades Disputadas</h2>
                {listaModalidades.length > 0 ? (
                  <div className="space-y-3">
                    {listaModalidades.map((m) => (
                      <div key={m.nome} className="space-y-1">
                        <div className="flex justify-between text-xs font-semibold text-slate-700">
                          <span>{m.nome}</span>
                          <span>{m.qtd} {m.qtd === 1 ? "contrato" : "contratos"} ({Math.round((m.qtd / Math.max(1, totalContratos)) * 100)}%)</span>
                        </div>
                        <div className="h-2.5 w-full overflow-hidden rounded-full bg-slate-100">
                          <div
                            className="h-full rounded-full bg-[#F97316]"
                            style={{ width: `${Math.min(100, (m.qtd / Math.max(1, totalContratos)) * 100)}%` }}
                          />
                        </div>
                      </div>
                    ))}
                  </div>
                ) : (
                  <p className="text-xs text-slate-500">Nenhuma modalidade registrada neste período.</p>
                )}
              </div>

              <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
                <h3 className="mb-4 text-sm font-extrabold text-[#081C3A]">Objetos e Modalidades nos Contratos Vencidos</h3>
                <div className="space-y-2 max-h-80 overflow-y-auto">
                  {dossies.flatMap((d) => (d.contratos || []).map((c) => ({ ...c, concorrente: (d as any).razaoSocial || formatCnpjMask(d.cnpj) }))).slice(0, 15).map((c) => (
                    <div key={c.id} className="rounded-xl border border-slate-100 bg-slate-50 p-3 text-xs space-y-1">
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-bold text-[#081C3A]">{c.orgao || 'Órgão'}</span>
                        <span className="rounded-full bg-orange-50 px-2 py-0.5 text-[10px] font-bold text-[#F97316]">
                          {c.modalidade || 'Contratação Pública'}
                        </span>
                      </div>
                      <div className="text-slate-600">{c.objeto || 'Objeto não detalhado no portal de origem'}</div>
                      <div className="flex justify-between text-[11px] text-slate-500 pt-0.5">
                        <span>Vencedor: {c.concorrente}</span>
                        <span className="font-bold text-emerald-700">{formatarMoeda(c.valor)}</span>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          )}

          {/* ABA 4: ANALISE DE POTENCIAL */}
          {abaAtiva === 'potencial' && (
            <div className="space-y-6">
              <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
                {dossies.map((d) => {
                  const qtd = Number(d.estatisticas?.totalContratos || 0);
                  const volume = Number(d.estatisticas?.valorTotalContratado || 0);
                  const ticket = qtd > 0 ? volume / qtd : 0;
                  const maior = Number(d.estatisticas?.maiorContrato || 0);
                  const orgaos = d.estatisticas?.orgaosContratantes ?? d.estatisticas?.['órgãosContratantes'] ?? 0;
                  const cnpjDigits = String(d.cnpj || '').replace(/\D/g, '');
                  const nivel = qtd >= 5 ? 'Potencial Alto' : qtd > 0 ? 'Potencial Médio' : 'Sem Histórico Localizado';
                  return (
                    <div key={d.cnpj} className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm space-y-3">
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <div className="text-sm font-extrabold text-[#081C3A]">
                            {String((d as any).razaoSocial || formatCnpjMask(d.cnpj))}
                          </div>
                          <div className="text-[11px] text-slate-500">{formatCnpjMask(d.cnpj)}</div>
                        </div>
                        <span className={`rounded-full px-2.5 py-0.5 text-[10px] font-bold ${qtd >= 5 ? 'bg-emerald-50 text-emerald-700' : qtd > 0 ? 'bg-amber-50 text-amber-700' : 'bg-slate-100 text-slate-600'}`}>
                          {nivel}
                        </span>
                      </div>
                      <div className="grid grid-cols-2 gap-2 text-xs">
                        <div className="rounded-xl bg-slate-50 p-2.5">
                          <div className="text-[10px] text-slate-500">Ticket Médio</div>
                          <div className="font-bold text-[#081C3A]">{formatarMoeda(ticket)}</div>
                        </div>
                        <div className="rounded-xl bg-slate-50 p-2.5">
                          <div className="text-[10px] text-slate-500">Maior Contrato</div>
                          <div className="font-bold text-emerald-700">{formatarMoeda(maior)}</div>
                        </div>
                        <div className="rounded-xl bg-slate-50 p-2.5">
                          <div className="text-[10px] text-slate-500">Contratos</div>
                          <div className="font-bold text-[#081C3A]">{qtd}</div>
                        </div>
                        <div className="rounded-xl bg-slate-50 p-2.5">
                          <div className="text-[10px] text-slate-500">Órgãos Atendidos</div>
                          <div className="font-bold text-[#081C3A]">{orgaos}</div>
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => navigate(`/fornecedor/expertise-intelligence?cnpjs=${cnpjDigits}`)}
                        className="w-full inline-flex items-center justify-center gap-1.5 rounded-xl border border-blue-200 bg-blue-50 py-2 text-xs font-bold text-[#0070C0] hover:bg-blue-100 cursor-pointer"
                      >
                        <ShieldCheck className="h-3.5 w-3.5" /> Auditar Integridade na Expertise
                      </button>
                    </div>
                  );
                })}
              </div>

              {dossies.some((d) => d.contratos?.length > 0) && (
                <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm space-y-2.5">
                  <h3 className="text-sm font-extrabold text-[#081C3A]">Contratos Recentes Localizados</h3>
                  {dossies.flatMap((d) => (d.contratos || []).map((c) => ({ ...c, _vencedor: (d as any).razaoSocial || (d as any).empresa?.razaoSocial }))).slice(0, 20).map((c: any) => (
                    <div key={c.id} className="flex items-center justify-between gap-4 rounded-xl bg-slate-50 px-3.5 py-2.5 text-xs">
                      <div className="min-w-0">
                        <div className="font-bold text-[#081C3A] truncate">{c.orgao || 'Órgão não informado'}</div>
                        <div className="text-slate-600 truncate">{c.objeto || 'Objeto não informado'}</div>
                        <div className="mt-0.5 flex flex-wrap items-center gap-2 text-[10px] text-slate-500">
                          {c._vencedor && <span>Vencedora: <strong className="text-slate-700">{c._vencedor}</strong></span>}
                          {(c.dataAssinatura || c.dataPublicacao) && (
                            <span>· {formatDateBrSafe(c.dataAssinatura || c.dataPublicacao)}</span>
                          )}
                          {c.url && (
                            <a href={c.url} target="_blank" rel="noreferrer" className="text-blue-600 hover:underline font-semibold">
                              · Ver documento oficial
                            </a>
                          )}
                        </div>
                      </div>
                      <div className="shrink-0 text-right">
                        <div className="font-bold text-emerald-700">{formatarMoeda(c.valor)}</div>
                        <div className="text-[10px] text-slate-500">{c.modalidade || 'Licitação Pública'}</div>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>
      ) : (
        <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-10 text-center text-sm text-slate-500">
          Adicione um ou mais CNPJs acima e clique em <strong>Consultar Histórico Real</strong> para montar os gráficos e o ranking.
        </div>
      )}
    </div>
  );
};

export default HistoricoConcorrentesPage;
