import React, { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Building2,
  Plus,
  Trash2,
  Search,
  Loader2,
  Award,
  TrendingUp,
  MapPin,
  Layers,
  DollarSign,
  ShieldCheck,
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
  const [orgaoBusca, setOrgaoBusca] = useState('');
  const [objetoBusca, setObjetoBusca] = useState('');
  const [carregandoMercado, setCarregandoMercado] = useState(false);
  const [mercadoResultado, setMercadoResultado] = useState<any | null>(null);
  const [ultimaConsultaMercado, setUltimaConsultaMercado] = useState<string | null>(null);
  const [avisoEscopoMercado, setAvisoEscopoMercado] = useState<string>('');
  const [contratoMercadoAberto, setContratoMercadoAberto] = useState<number | null>(null);

  useEffect(() => {
    const compAny = selectedCompany as any;
    const cnae = String(compAny?.cnaePrincipal || compAny?.cnae_principal || compAny?.palavrasChave?.[0] || compAny?.nicho?.[0] || '').trim();
    const uf = String(compAny?.estado || compAny?.uf || '').trim();
    if (!cnae) return;

    let active = true;
    (async () => {
      try {
        let res = await concorrentesApi.descoberta({ cnae, uf: uf || undefined });
        let lista = res?.data?.data?.concorrentesCnae || [];
        if ((!Array.isArray(lista) || lista.length === 0) && uf) {
          res = await concorrentesApi.descoberta({ cnae });
          lista = res?.data?.data?.concorrentesCnae || [];
        }
        if (!active) return;
        if (Array.isArray(lista) && lista.length > 0) {
          setSugeridos(lista.slice(0, 12));
          const comVitorias = lista.filter((x: any) => Number(x.totalVitorias || 0) > 0);
          const baseIniciais = comVitorias.length > 0 ? comVitorias : lista;
          const iniciais = baseIniciais.slice(0, 3).map((x: any) => formatCnpjMask(x.cnpj));
          setCnpjs(iniciais);
          await consultarConcorrentes(iniciais, true);
        }
      } catch {
        // Silencioso no auto-carregamento
      }
    })();

    return () => {
      active = false;
    };
  }, [selectedCompany]);

  const atualizarCnpj = (idx: number, valor: string) => {
    const copia = [...cnpjs];
    copia[idx] = formatCnpjMask(valor);
    setCnpjs(copia);
  };

  const adicionarCampoCnpj = () => {
    if (cnpjs.length >= 6) {
      toast.error('Limite de 6 concorrentes por comparativo.');
      return;
    }
    setCnpjs([...cnpjs, '']);
  };

  const removerCampoCnpj = (idx: number) => {
    if (cnpjs.length <= 1) return;
    setCnpjs(cnpjs.filter((_, i) => i !== idx));
  };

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

  const investigarMercadoOrgao = async (orgOverride?: string | unknown, objOverride?: string) => {
    const org = (typeof orgOverride === 'string' ? orgOverride : orgaoBusca).trim();
    const obj = (typeof objOverride === 'string' ? objOverride : objetoBusca).trim();
    if (!org && !obj) {
      toast.error('Informe o nome ou CNPJ do órgão comprador, ou o objeto do edital.');
      return;
    }
    setCarregandoMercado(true);
    try {
      const cnpjLimpo = sanitizeCnpj(org);
      let resp = await concorrentesApi.mercado({
        ...(cnpjLimpo.length === 14 ? { cnpjOrgao: cnpjLimpo } : { orgao: org || undefined }),
        objeto: obj || undefined,
      });
      let dadosMercado = resp.data?.data || null;

      const qtdInicial =
        Number(dadosMercado?.totalContratos ?? 0) +
        (Array.isArray(dadosMercado?.contratosMercado) ? dadosMercado.contratosMercado.length : 0) +
        (Array.isArray(dadosMercado?.rankingDominante) ? dadosMercado.rankingDominante.length : 0);

      if (qtdInicial === 0 && org && obj) {
        // Busca contratos reais do mesmo objeto em outros orgaos do PNCP (sem contaminar com outros ramos da prefeitura)
        const respObj = await concorrentesApi.mercado({ objeto: obj });
        const dObj = respObj?.data?.data;
        const qtdObj = (Array.isArray(dObj?.contratosMercado) ? dObj.contratosMercado.length : 0);
        if (qtdObj > 0) {
          dadosMercado = dObj;
          setAvisoEscopoMercado(
            `O órgão selecionado não registrou compras recentes de "${obj}" no PNCP. Exibindo contratos reais deste mesmo objeto em outros órgãos para sua referência de preço e concorrentes do ramo.`
          );
        } else {
          setAvisoEscopoMercado(
            `Nenhum contrato recente de "${obj}" foi localizado para este filtro no PNCP.`
          );
        }
      } else if (org && obj) {
        setAvisoEscopoMercado(`Exibindo exclusivamente compras relacionadas a "${obj}" no órgão selecionado.`);
      } else {
        setAvisoEscopoMercado(org ? 'Exibindo compras gerais publicadas no PNCP pelo órgão informado.' : `Exibindo compras recentes de "${obj}" no PNCP.`);
      }
      setMercadoResultado(dadosMercado);
      setUltimaConsultaMercado(
        new Date().toLocaleString('pt-BR', { timeZone: 'America/Sao_Paulo' }),
      );

      // Extrai automaticamente CNPJs vencedores retornados pelo PNCP para o comparativo
      const candidatosBrutos: any[] = [
        ...(Array.isArray(dadosMercado?.vencedores) ? dadosMercado.vencedores : []),
        ...(Array.isArray(dadosMercado?.fornecedores) ? dadosMercado.fornecedores : []),
        ...(Array.isArray(dadosMercado?.topFornecedores) ? dadosMercado.topFornecedores : []),
        ...(Array.isArray(dadosMercado?.contratos) ? dadosMercado.contratos : []),
      ];
      const cnpjsEncontrados = Array.from(
        new Set(
          candidatosBrutos
            .map((item) => sanitizeCnpj(String(item?.cnpj || item?.cnpjFornecedor || item?.niFornecedor || '')))
            .filter((cnpj) => isValidCnpj(cnpj, { optional: false })),
        ),
      ).slice(0, 3);

      if (cnpjsEncontrados.length > 0) {
        const mascarados = cnpjsEncontrados.map((x) => formatCnpjMask(x));
        setCnpjs(mascarados);
        void consultarConcorrentes(mascarados, true);
      }

      toast.success('Levantamento real de mercado do órgão concluído (PNCP).');
    } catch (err: any) {
      toast.error(err?.response?.data?.message || 'Não foi possível consultar o mercado deste órgão agora.');
    } finally {
      setCarregandoMercado(false);
    }
  };

  const handleSelecionarEditalConcorrentes = (edital: any) => {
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
      void investigarMercadoOrgao(orgAlvo, objAlvo);
    }
  };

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
      const limpo = /^(demais|me|epp|me\/epp|microempresa)$/i.test(String(mod).trim())
        ? 'Pregão / PNCP 14.133'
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
              Descubra quem vence licitações no seu segmento, para quais órgãos vende e quais valores pratica antes da disputa.
            </p>
          </div>
        </div>
      </div>

      {/* Busca automatica de concorrentes a partir de um edital salvo */}
      <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-sm font-extrabold text-[#081C3A]">
              Puxar Vencedores Automaticamente por Edital (PNCP)
            </h2>
            <p className="text-xs text-slate-500">
              Selecione um edital salvo para buscar automaticamente o histórico de vencedores e atas no órgão e objeto correspondentes, sem precisar digitar CNPJ.
            </p>
          </div>
          {ultimaConsultaMercado && (
            <span className="rounded-full border border-emerald-200 bg-emerald-50 px-2.5 py-1 text-[11px] font-semibold text-emerald-800">
              Consultado no PNCP em {ultimaConsultaMercado}
            </span>
          )}
        </div>
        <EditalSelector
          label="Edital salvo para mapear concorrentes"
          onSelectEdital={handleSelecionarEditalConcorrentes}
        />
      </div>

      {/* Painel de entrada dinamica com + Adicionar CNPJ */}
      <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <span className="text-xs font-bold uppercase tracking-wide text-slate-500">
            CNPJs para Comparativo de Histórico
          </span>
          <button
            type="button"
            onClick={adicionarCampoCnpj}
            className="inline-flex items-center gap-1.5 rounded-xl border border-[#081C3A] px-3 py-1.5 text-xs font-bold text-[#081C3A] hover:bg-slate-50"
          >
            <Plus className="h-3.5 w-3.5" />
            Adicionar CNPJ
          </button>
        </div>

        {sugeridos.length > 0 && (
          <div className="mb-4 w-full rounded-xl border border-blue-200 bg-blue-50/70 p-3 space-y-2">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <p className="text-xs font-semibold text-blue-900">
                Vencedores reais do seu segmento (PNCP / Compras.gov.br) — clique para incluir no comparativo:
              </p>
              <input
                type="text"
                value={buscaSugestao}
                onChange={(e) => setBuscaSugestao(e.target.value)}
                placeholder="Filtrar por nome ou CNPJ..."
                className="rounded-lg border border-blue-200 bg-white px-2.5 py-1 text-xs text-slate-800 outline-none focus:border-[#081C3A]"
              />
            </div>
            <div className="flex flex-wrap gap-2">
              {sugeridos
                .filter((s) => {
                  const q = buscaSugestao.trim().toLowerCase();
                  if (!q) return true;
                  return s.razaoSocial.toLowerCase().includes(q) || s.cnpj.includes(q.replace(/\D/g, ''));
                })
                .slice(0, 8)
                .map((s) => (
                  <button
                    key={s.cnpj}
                    type="button"
                    onClick={() => {
                      const masked = formatCnpjMask(s.cnpj);
                      const next = cnpjs.includes(masked) ? cnpjs : [...cnpjs.filter(Boolean), masked].slice(0, 6);
                      setCnpjs(next);
                      void consultarConcorrentes(next, false);
                    }}
                    className="rounded-lg border border-blue-300 bg-white px-2.5 py-1 text-xs font-medium text-blue-900 hover:bg-blue-100 transition cursor-pointer"
                  >
                    + {s.razaoSocial.slice(0, 32)} {s.uf ? `(${s.uf})` : ''} {Number(s.totalVitorias || 0) > 0 ? `· ${s.totalVitorias} ${s.totalVitorias === 1 ? "vitória" : "vitórias"}` : '· Sem vitórias PNCP'}
                  </button>
                ))}
            </div>
          </div>
        )}
        <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
          {cnpjs.map((val, idx) => (
            <div key={idx} className="flex items-center gap-2">
              <input
                type="text"
                value={val}
                onChange={(e) => atualizarCnpj(idx, e.target.value)}
                placeholder={`CNPJ Concorrente ${idx + 1} — 00.000.000/0000-00`}
                maxLength={18}
                className="w-full rounded-xl border border-slate-300 px-3 py-2.5 text-sm text-slate-800 outline-none focus:border-[#081C3A]"
              />
              {cnpjs.length > 1 && (
                <button
                  type="button"
                  aria-label={`Remover concorrente ${idx + 1}`}
                  onClick={() => removerCampoCnpj(idx)}
                  className="rounded-xl border border-slate-200 p-2.5 text-slate-400 hover:text-rose-600"
                >
                  <Trash2 className="h-4 w-4" />
                </button>
              )}
            </div>
          ))}
        </div>

        <div className="mt-4 flex justify-end">
          <button
            type="button"
            disabled={carregando}
            onClick={consultarConcorrentes}
            className="inline-flex items-center gap-2 rounded-xl bg-[#F97316] px-5 py-2.5 text-sm font-bold text-white shadow-sm hover:bg-orange-600 disabled:opacity-50"
          >
            {carregando ? <Loader2 className="h-4 w-4 animate-spin" /> : <Search className="h-4 w-4" />}
            Consultar Histórico Real
          </button>
        </div>
      </div>

      {/* Investigar por Órgão / Edital */}
      <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div>
            <h2 className="text-sm font-extrabold text-[#081C3A]">
              Investigar por Órgão / Edital
            </h2>
            <p className="text-xs text-slate-500">
              Descubra quem costuma ganhar neste órgão comprador e qual desconto real sobre o valor estimado foi praticado.
            </p>
          </div>
          {mercadoResultado?.descontoMedioMercado != null && (
            <span className="rounded-full bg-emerald-50 border border-emerald-200 px-3 py-1 text-xs font-bold text-emerald-800">
              Desconto médio real no órgão: {Number(mercadoResultado.descontoMedioMercado).toFixed(2)}%
            </span>
          )}
        </div>

        <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
          <input
            type="text"
            value={orgaoBusca}
            onChange={(e) => setOrgaoBusca(e.target.value)}
            autoComplete="off" placeholder="Nome ou CNPJ do órgão comprador (ex: Prefeitura de Fortaleza)"
            className="rounded-xl border border-slate-300 px-3 py-2.5 text-sm text-slate-800 outline-none focus:border-[#081C3A]"
          />
          <input
            type="text"
            value={objetoBusca}
            onChange={(e) => setObjetoBusca(e.target.value)}
            placeholder="Objeto ou item do edital (opcional, ex: uniforme, software)"
            className="rounded-xl border border-slate-300 px-3 py-2.5 text-sm text-slate-800 outline-none focus:border-[#081C3A]"
          />
          <button
            type="button"
            disabled={carregandoMercado}
            onClick={investigarMercadoOrgao}
            className="inline-flex items-center justify-center gap-2 rounded-xl bg-[#081C3A] px-5 py-2.5 text-sm font-bold text-white shadow-sm hover:bg-slate-800 disabled:opacity-50 cursor-pointer"
          >
            {carregandoMercado ? <Loader2 className="h-4 w-4 animate-spin" /> : <Search className="h-4 w-4 text-[#F97316]" />}
            Investigar Mercado Real
          </button>
        </div>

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
                            {c.dataAssinatura ? new Date(c.dataAssinatura).toLocaleDateString('pt-BR') : '—'}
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
                  Nenhum contrato/homologação encontrado no PNCP ou Compras.gov.br para os filtros informados.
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

      {/* Graficos e Tabela */}
      {dossies.length > 0 ? (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
          <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
            <h2 className="mb-4 text-sm font-extrabold text-[#081C3A]">
              Órgãos com Maior Concentração de Contratos
            </h2>
            {dadosGraficoÓrgãos.length > 0 ? (
              <div className="h-64 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={dadosGraficoÓrgãos} layout="vertical" margin={{ left: 10, right: 20 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                    <XAxis type="number" tick={{ fontSize: 11 }} />
                    <YAxis dataKey="nome" type="category" width={130} tick={{ fontSize: 11 }} />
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
            <h2 className="mb-4 text-sm font-extrabold text-[#081C3A]">Principais Modalidades Disputadas</h2>
            {listaModalidades.length > 0 ? (
              <div className="space-y-3">
                {listaModalidades.map((m) => (
                  <div key={m.nome} className="space-y-1">
                    <div className="flex justify-between text-xs font-semibold text-slate-700">
                      <span>{m.nome}</span>
                      <span>{m.qtd} {m.qtd === 1 ? "contrato" : "contratos"}</span>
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

          {/* Tabela Ranking */}
          <div className="overflow-x-auto rounded-2xl border border-slate-200 bg-white p-5 shadow-sm lg:col-span-2">
            <h2 className="mb-4 text-sm font-extrabold text-[#081C3A]">
              Principais Concorrentes da Disputa (Dados Reais)
            </h2>
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-slate-200 text-slate-500">
                  <th className="py-2 pr-3">CNPJ</th>
                  <th className="py-2 pr-3">Potencial</th>
                  <th className="py-2 pr-3">Contratos</th>
                  <th className="py-2 pr-3">Volume Contratado</th>
                  <th className="py-2 pr-3">Maior Contrato</th>
                  <th className="py-2">Órgãos</th>
                </tr>
              </thead>
              <tbody>
                {dossies.map((d) => {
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
                  const mostrarCnpjAbaixo = nomeExibicao !== cnpjFormatado;
                  return (
                    <tr key={d.cnpj} className="border-b border-slate-100">
                      <td className="py-3 pr-3">
                        <div className="font-bold text-[#081C3A]">{nomeExibicao}</div>
                        <div className="text-[11px] text-slate-500">
                          {mostrarCnpjAbaixo ? cnpjFormatado : 'Razão social em atualização'} {(d as any).uf ? `· ${(d as any).municipio || ''}/${(d as any).uf}` : ''} {(d as any).situacao ? `· ${(d as any).situacao}` : ''}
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
                      <td className="py-3 pr-3 font-semibold">{d.estatisticas?.totalContratos || 0}</td>
                      <td className="py-3 pr-3 font-bold text-emerald-700">
                        {formatarMoeda(d.estatisticas?.valorTotalContratado || 0)}
                      </td>
                      <td className="py-3 pr-3">{formatarMoeda(d.estatisticas?.maiorContrato || 0)}</td>
                      <td className="py-3">{d.estatisticas?.orgaosContratantes ?? d.estatisticas?.['órgãosContratantes'] ?? 0}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>

            {abaAtiva === 'potencial' && dossies.some((d) => d.contratos?.length > 0) && (
              <div className="mt-5 space-y-2 border-t border-slate-200 pt-4">
                <h3 className="text-xs font-bold text-[#081C3A]">Contratos Recentes Localizados</h3>
                {dossies.flatMap((d) => d.contratos || []).slice(0, 6).map((c) => (
                  <div key={c.id} className="flex items-center justify-between rounded-xl bg-slate-50 px-3 py-2 text-xs">
                    <span className="truncate pr-4 font-medium text-slate-700">
                      {c.orgao || 'Órgão'} — {c.objeto || 'Objeto não informado'}
                    </span>
                    <div className="flex shrink-0 items-center gap-3">
                      <span className="font-bold text-[#081C3A]">{formatarMoeda(c.valor)}</span>

                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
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
