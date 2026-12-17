import React, { useState, useEffect, useMemo, useCallback } from 'react';
import {
  Zap,
  Clock,
  Building2,
  DollarSign,
  Search,
  ArrowRight,
  FileSearch,
  FileCheck2,
  Sparkles,
  Loader2,
  Bookmark,
  BookmarkCheck,
} from 'lucide-react';
import { Link } from 'react-router-dom';
import toast from 'react-hot-toast';
import { crmApi, licitacoesApi } from '@/services/api';
import { FORNECEDOR_ROUTES } from '@/routes';
import { useCompany } from '@/contexts/CompanyContext';
import {
  classificarFormatoLicitacao,
  type ClassificacaoFormato,
  type FormatoLicitacao,
} from '@/utils/formatoLicitacao';
import { useInfiniteScroll } from '@/hooks/useInfiniteScroll';

interface DispensaItem {
  id: string;
  numero: string;
  orgao: string;
  objeto: string;
  valor: number;
  modalidade: string;
  formatoInfo: ClassificacaoFormato;
  dataAbertura: string;
  uf: string;
  municipio: string;
  link?: string;
  status: string;
}

const TAMANHO_PAGINA = 40;
// Valores limites atualizados pelo Decreto Federal nº 12.807/2025 (Art. 75, I e II da Lei 14.133/21 — exercício 2026)
const LIMITE_COMPRAS = 65492.11;
const LIMITE_ENGENHARIA = 130984.20;

const STOPWORDS_ATIVIDADE = new Set([
  'comercio', 'varejista', 'atacadista', 'servicos', 'servico', 'atividades',
  'outros', 'outras', 'artigos', 'produtos', 'materiais', 'material',
  'equipamentos', 'equipamento', 'nao', 'especificados', 'anteriormente',
  'exceto', 'para', 'uso', 'pessoal', 'domestico', 'domesticos', 'geral',
  'ltda', 'eireli', 'empresa', 'comercial', 'venda', 'vendas', 'compra',
  'compras', 'fornecimento', 'prestacao', 'manutencao', 'instalacao',
  'mesas', 'mesa', 'suprimentos', 'suprimento', 'mobiliario', 'moveis',
  'confeccao', 'confeccoes', 'roupa', 'roupas',
  'fabricacao', 'producao', 'natural', 'naturais', 'processamento', 'demais',
  'sistema', 'sistemas', 'extracao', 'distribuicao', 'apoio', 'gestao',
]);

function extrairTagsEmpresaAtiva(company: any): { cnaeCodigo: string; tags: string[] } {
  if (!company) return { cnaeCodigo: '', tags: [] };
  const cnaePrincipal = String(company.cnaePrincipal || company.cnae_principal || '').trim();
  const cnaeCodigo = cnaePrincipal.replace(/\D/g, '').slice(0, 7);
  const palavrasSalvas: string[] = Array.isArray(company.palavrasChave)
    ? company.palavrasChave
    : Array.isArray(company.palavras_chave)
      ? company.palavras_chave
      : [];
  const nicho: string[] = Array.isArray(company.nicho) ? company.nicho : [];
  const cnaesSec: string[] = Array.isArray(company.cnaesSecundarios)
    ? company.cnaesSecundarios
    : Array.isArray(company.cnaes_secundarios)
      ? company.cnaes_secundarios
      : [];

  const bruto = [...palavrasSalvas, ...nicho, cnaePrincipal, ...cnaesSec.slice(0, 2)]
    .map((s) => String(s || '').trim())
    .filter(Boolean);

  const tagsSet = new Set<string>();
  const tagsNormMap = new Map<string, string>();
  const addTagUnica = (raw: string) => {
    const clean = String(raw || '').trim();
    if (!clean) return;
    const key = clean.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
    const existente = tagsNormMap.get(key);
    if (!existente || (/[\u00c0-\u017f]/i.test(clean) && !/[\u00c0-\u017f]/i.test(existente))) {
      if (existente) tagsSet.delete(existente);
      tagsNormMap.set(key, clean);
      addTagUnica(clean);
    }
  };
  for (const item of palavrasSalvas.concat(nicho)) {
    const clean = String(item || '').trim();
    const norm = clean
      .toLowerCase()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/[^a-z0-9\s]/g, ' ')
      .trim();
    const palavrasItem = norm.split(/\s+/).filter(Boolean);
    // Nunca enviar frases inteiras do CNAE (ex.: "Comércio atacadista de equipamentos elétricos...")
    if (palavrasItem.length >= 1 && palavrasItem.length <= 2) {
      const temStopwordUnica = palavrasItem.length === 1 && STOPWORDS_ATIVIDADE.has(palavrasItem[0]);
      if (!temStopwordUnica && clean.length >= 3 && tagsSet.size < 6) {
        addTagUnica(clean);
      }
    }
  }
  if (tagsSet.size < 6) {
    const tokens = bruto
      .join(' ')
      .toLowerCase()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/[^a-z0-9\s]/g, ' ')
      .split(/\s+/)
      .filter((w) => w.length >= 4 && !/^\d+$/.test(w) && !STOPWORDS_ATIVIDADE.has(w));
    for (const tk of tokens) {
      if (tagsSet.size >= 6) break;
      addTagUnica(tk);
    }
  }

  return { cnaeCodigo, tags: Array.from(tagsSet) };
}

function normalizarDispensa(item: Record<string, unknown>): DispensaItem {
  return {
    id: String(item.id ?? item.numeroControlePNCP ?? ''),
    numero: String(item.numero ?? item.processo ?? item.numeroCompra ?? ''),
    orgao: String(item.orgao ?? ''),
    objeto: String(item.objeto ?? ''),
    valor: Number(item.valor ?? item.valorEstimado ?? item.valor_estimado ?? 0),
    modalidade: String(item.modalidade ?? 'Dispensa'),
    formatoInfo: classificarFormatoLicitacao(item),
    dataAbertura: String(
      item.closingAt ??
      item.dataEncerramento ??
      item.dataEncerramentoProposta ??
      item.dataAbertura ??
      item.data_abertura ??
      '',
    ),
    uf: String(item.uf ?? ''),
    municipio: String(item.municipio ?? ''),
    link: typeof item.link === 'string' ? item.link : undefined,
    status: String(item.status ?? item.situacao ?? ''),
  };
}

export const DispensaEletronicaPage: React.FC = () => {
  const { selectedCompany } = useCompany();
  const perfilEmpresa = useMemo(() => extrairTagsEmpresaAtiva(selectedCompany), [selectedCompany]);
  const temPerfilEmpresa = Boolean(perfilEmpresa.cnaeCodigo || perfilEmpresa.tags.length > 0);

  const [loading, setLoading] = useState(true);
  const [carregandoMais, setCarregandoMais] = useState(false);
  const [dispensas, setDispensas] = useState<DispensaItem[]>([]);
  const [paginaAtual, setPaginaAtual] = useState(1);
  const [totalRegistros, setTotalRegistros] = useState(0);
  const [totalPaginas, setTotalPaginas] = useState(1);

  const [busca, setBusca] = useState('');
  const [ufSelecionada, setUfSelecionada] = useState('TODOS');
  const [limiteValor, setLimiteValor] = useState<'TODOS' | 'COMPRAS' | 'ENGENHARIA'>('TODOS');
  const [formatoFiltro, setFormatoFiltro] = useState<'TODOS' | FormatoLicitacao>('TODOS');
  const [somenteCompativeis, setSomenteCompativeis] = useState<boolean>(true);
  const [salvosIds, setSalvosIds] = useState<Record<string, boolean>>({});
  const [salvandoId, setSalvandoId] = useState<string | null>(null);

  const handleSalvarDispensa = async (disp: DispensaItem) => {
    if (salvosIds[disp.id] || salvandoId === disp.id) return;
    setSalvandoId(disp.id);
    try {
      await crmApi.createOportunidade({ noticeId: disp.id, stage: 'ANALISE' });
      try {
        const dAny = disp as any;
        const cacheAtual = JSON.parse(localStorage.getItem('expertise_editais_salvos_detalhes') || '[]');
        const lista = Array.isArray(cacheAtual) ? cacheAtual : [];
        if (!lista.some((x: any) => x?.id === disp.id || (dAny.numeroControlePNCP && x?.numeroControlePNCP === dAny.numeroControlePNCP))) {
          lista.unshift({
            id: disp.id,
            numeroEdital: dAny.numeroEdital || dAny.numeroControlePNCP || `Dispensa #${String(disp.id).slice(0, 8)}`,
            numeroControlePNCP: dAny.numeroControlePNCP,
            orgao: dAny.orgao || 'Órgão Licitante',
            cnpjOrgao: dAny.cnpjOrgao,
            modalidade: dAny.modalidade || 'Dispensa Eletrônica',
            dataAbertura: dAny.dataAbertura,
            objeto: dAny.objeto,
            valorEstimado: dAny.valorEstimado != null ? Number(dAny.valorEstimado) : undefined,
            urlOficialPncp: dAny.urlOficialPncp,
          });
          localStorage.setItem('expertise_editais_salvos_detalhes', JSON.stringify(lista.slice(0, 60)));
        }
      } catch {
        // Nao bloqueia o salvamento principal
      }
      setSalvosIds((prev) => ({ ...prev, [disp.id]: true }));
      toast.success('Dispensa salva no Quadro de Etapas e disponível no Seletor de Editais!');
    } catch (err: any) {
      toast.error(err?.response?.data?.message || 'Não foi possível salvar esta dispensa agora.');
    } finally {
      setSalvandoId(null);
    }
  };

  const carregarDispensas = useCallback(
    async (opts?: { pagina?: number; append?: boolean; sync?: boolean; termoOverride?: string }) => {
      const targetPage = opts?.pagina ?? 1;
      const isAppend = Boolean(opts?.append);
      const termoAtual = (opts?.termoOverride !== undefined ? opts.termoOverride : busca).trim();

      if (isAppend) {
        setCarregandoMais(true);
      } else {
        setLoading(true);
      }

      try {
        if (opts?.sync) {
          try {
            await licitacoesApi.sincronizar({
              palavraChave: termoAtual || undefined,
              modalidade: 8,
              uf: ufSelecionada !== 'TODOS' ? ufSelecionada : undefined,
              pagina: 1,
              tamanhoPagina: 50,
            });
          } catch (syncError: any) {
            toast.error(
              syncError?.response?.data?.message ||
              'Não foi possível atualizar agora os dados oficiais do PNCP. Exibindo os resultados salvos.',
            );
          }
        }

        const params: Record<string, unknown> = {
          modalidade: 'Dispensa Eletrônica',
          apenasAbertos: true,
          pagina: targetPage,
          tamanhoPagina: TAMANHO_PAGINA,
          companyId: selectedCompany?.id && selectedCompany.id !== 'default' ? selectedCompany.id : undefined,
        };

        if (termoAtual) params.termo = termoAtual;
        if (ufSelecionada !== 'TODOS') params.uf = ufSelecionada;
        if (limiteValor === 'COMPRAS') {
          params.valorMax = LIMITE_COMPRAS;
        } else if (limiteValor === 'ENGENHARIA') {
          params.valorMin = LIMITE_COMPRAS;
          params.valorMax = LIMITE_ENGENHARIA;
        }
        if (formatoFiltro === 'REMOTO') {
          params.modoRemoto = 'remoto';
        }

        // Filtro real pela atividade/CNAE da empresa ativa (quando ativado e sem busca manual específica)
        if (somenteCompativeis && temPerfilEmpresa && !termoAtual) {
          if (perfilEmpresa.cnaeCodigo) {
            params.cnae = perfilEmpresa.cnaeCodigo;
          } else if (perfilEmpresa.tags.length > 0) {
            params.palavras = perfilEmpresa.tags.slice(0, 6).join(',');
          }
        }

        const res = await licitacoesApi.listar(params as any);
        const listaRaw = res.data?.data || res.data || [];
        const cnaeDigits = String(perfilEmpresa?.cnaeCodigo || (selectedCompany as any)?.cnaePrincipal || '').replace(/\D/g, '');
        const tagsStr = (perfilEmpresa?.tags || []).join(' ').toLowerCase();
        const ehVestuario =
          cnaeDigits.startsWith('14') ||
          cnaeDigits.startsWith('4781') ||
          cnaeDigits.startsWith('4642') ||
          /vestu|roupa|confecc|uniforme/.test(tagsStr);
        const reFalsoPositivoVestuario = /\b(moagem\s+uniforme|caf[eé]|poltronas?|cadeira\s+girat[óo]ria|mobili[áa]rio|m[óo]veis|m[aá]quina\s+de\s+lavar|lavadora\s+de\s+roupas?|utens[ií]lios?\s+de\s+cozinha|eletrodom[ée]stic|software|licen[cç]a\s+de\s+uso|sistema\s+informatizado|colete\s+bal[ií]stico)\b/i;

        const vistos = new Set<string>();
        const normalizados: DispensaItem[] = Array.isArray(listaRaw)
          ? listaRaw
              .map((item: Record<string, unknown>) => normalizarDispensa(item))
              .filter((item: DispensaItem) => {
                const chave = String((item as any).numeroControlePNCP || item.id || '').trim();
                if (chave && vistos.has(chave)) return false;
                if (chave) vistos.add(chave);
                if (somenteCompativeis && !termoAtual && ehVestuario) {
                  const textoObj = String((item as any).objeto || '');
                  if (reFalsoPositivoVestuario.test(textoObj)) return false;
                }
                return true;
              })
          : [];

        const metaTotal = Number(res.data?.meta?.totalRegistros ?? res.data?.total ?? normalizados.length);
        const metaPaginas = Number(
          res.data?.meta?.totalPaginas ?? Math.max(1, Math.ceil(metaTotal / TAMANHO_PAGINA)),
        );

        setTotalRegistros(metaTotal);
        setTotalPaginas(metaPaginas);
        setPaginaAtual(targetPage);

        if (isAppend) {
          setDispensas((prev) => {
            const seen = new Set(prev.map((p) => p.id));
            const novos = normalizados.filter((n) => !seen.has(n.id));
            return [...prev, ...novos];
          });
        } else {
          setDispensas(normalizados);
        }
      } catch (error: any) {
        toast.error(error?.response?.data?.message || 'Erro ao carregar as dispensas eletrônicas.');
      } finally {
        setLoading(false);
        setCarregandoMais(false);
      }
    },
    [
      busca,
      ufSelecionada,
      limiteValor,
      formatoFiltro,
      somenteCompativeis,
      temPerfilEmpresa,
      perfilEmpresa.cnaeCodigo,
      perfilEmpresa.tags,
      selectedCompany?.id,
    ],
  );

  // Recarrega sempre que trocar empresa ativa, UF, faixa de valor, formato ou toggle de compatibilidade
  useEffect(() => {
    void carregarDispensas({ pagina: 1, append: false });
  }, [ufSelecionada, limiteValor, formatoFiltro, somenteCompativeis, selectedCompany?.id]);

  const formatarDataBR = (val?: string | null) => {
    if (!val) return 'Em aberto';
    const d = new Date(val);
    if (Number.isNaN(d.getTime())) return String(val);
    return d.toLocaleString('pt-BR', {
      timeZone: 'America/Sao_Paulo',
      day: '2-digit',
      month: '2-digit',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    });
  };

  const formatarMoeda = (val: number | null | undefined) =>
    new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(Number(val) || 0);

  const dispensasFiltradas = useMemo(() => {
    const parseTime = (val?: string | null) => {
      if (!val) return Number.POSITIVE_INFINITY;
      const t = new Date(val).getTime();
      return Number.isNaN(t) ? Number.POSITIVE_INFINITY : t;
    };
    return dispensas
      .filter((d) => {
        if (formatoFiltro !== 'TODOS' && d.formatoInfo.tipo !== formatoFiltro) return false;
        return true;
      })
      .sort((a, b) => {
        const getEnd = (item: any) =>
          item.dataEncerramento ?? item.dataEncerramentoProposta ?? item.dataLimite ?? item.dataSessao ?? item.dataAbertura ?? null;
        return parseTime(getEnd(a)) - parseTime(getEnd(b));
      });
  }, [dispensas, formatoFiltro]);

  const temMaisDispensas = paginaAtual < totalPaginas && dispensas.length < totalRegistros;
  const dispensaSentinelRef = useInfiniteScroll({
    hasMore: temMaisDispensas,
    isLoading: loading || carregandoMais,
    onLoadMore: () => {
      if (!carregandoMais && temMaisDispensas) {
        void carregarDispensas({ pagina: paginaAtual + 1, append: true });
      }
    },
  });

  return (
    <div className="min-h-screen bg-slate-50 text-slate-800 p-6 md:p-8 font-sans">
      <div className="max-w-7xl mx-auto space-y-6">
        {/* CABEÇALHO */}
        <header className="flex flex-col md:flex-row md:items-center md:justify-between gap-4">
          <div>
            <div className="flex items-center gap-3">
              <span className="p-2.5 bg-[#EA580C] text-white rounded-xl shadow-md">
                <Zap size={24} />
              </span>
              <div>
                <h1 className="text-2xl font-black text-slate-900 tracking-tight">
                  Dispensa Eletrônica
                </h1>
                <p className="text-xs text-slate-500 font-medium">
                  Contratações diretas rápidas de menor valor, com menos concorrência e resultado ágil.
                </p>
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <Link
              to="/fornecedor/propostas/criar"
              className="px-4 py-2.5 rounded-xl bg-[#0A2540] hover:bg-slate-800 text-white font-bold text-xs flex items-center gap-2 shadow-md transition-all"
            >
              Criar Proposta Inteligente
              <ArrowRight size={14} />
            </Link>
          </div>
        </header>

        {/* FAIXA INTERATIVA DE COMPATIBILIDADE COM A EMPRESA ATIVA */}
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-3 rounded-2xl border border-blue-200/80 bg-blue-50/70 px-4 py-3.5">
          <div className="flex flex-wrap items-center gap-2">
            <Sparkles className="w-4 h-4 text-[#0070C0] shrink-0" />
            <span className="text-xs font-extrabold text-[#0A2540]">
              {selectedCompany?.razaoSocial || 'Empresa ativa'}:
            </span>
            {perfilEmpresa.tags.length > 0 ? (
              perfilEmpresa.tags.map((tag) => (
                <button
                  key={tag}
                  type="button"
                  onClick={() => {
                    setBusca(tag);
                    void carregarDispensas({ pagina: 1, append: false, termoOverride: tag });
                  }}
                  title={`Clique para buscar dispensas de ${tag}`}
                  className={`rounded-lg border px-2.5 py-1 text-[11px] font-bold transition cursor-pointer ${busca.toLowerCase() === tag.toLowerCase()
                    ? 'border-[#0A2540] bg-[#0A2540] text-white'
                    : 'border-blue-200 bg-white text-slate-700 hover:border-[#EA580C] hover:text-[#EA580C]'
                    }`}
                >
                  {tag}
                </button>
              ))
            ) : (
              <span className="text-xs text-slate-600">
                Cadastre sua atividade principal em Dados da Empresa para filtrar automaticamente.
              </span>
            )}
          </div>

          {temPerfilEmpresa && (
            <button
              type="button"
              onClick={() => {
                setBusca('');
                setSomenteCompativeis((prev) => !prev);
              }}
              className={`inline-flex items-center gap-2 rounded-xl px-3.5 py-2 text-xs font-extrabold transition cursor-pointer shrink-0 ${somenteCompativeis
                ? 'bg-[#0A2540] text-white shadow-xs'
                : 'bg-white border border-slate-300 text-slate-700 hover:border-[#0A2540]'
                }`}
            >
              <span>
                {somenteCompativeis ? '✓ Somente compatíveis com minha atividade' : 'Ver todas as atividades do Brasil'}
              </span>
            </button>
          )}
        </div>

        {/* CARDS DE LIMITES LEGAIS */}
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          <div className="bg-white p-5 rounded-2xl border border-slate-200/80 shadow-sm flex items-center justify-between">
            <div>
              <p className="text-[10px] font-black uppercase text-slate-400 tracking-wider">
                Compras & Serviços
              </p>
              <p className="text-xl font-black text-[#0A2540]">{formatarMoeda(LIMITE_COMPRAS)}</p>
              <p className="text-[11px] text-emerald-600 font-bold">Limite anual vigente</p>
            </div>
            <div className="p-3 bg-blue-50 text-[#0A2540] rounded-xl">
              <DollarSign size={24} />
            </div>
          </div>

          <div className="bg-white p-5 rounded-2xl border border-slate-200/80 shadow-sm flex items-center justify-between">
            <div>
              <p className="text-[10px] font-black uppercase text-slate-400 tracking-wider">
                Obras & Engenharia
              </p>
              <p className="text-xl font-black text-[#EA580C]">{formatarMoeda(LIMITE_ENGENHARIA)}</p>
              <p className="text-[11px] text-amber-600 font-bold">Limite anual vigente</p>
            </div>
            <div className="p-3 bg-orange-50 text-[#EA580C] rounded-xl">
              <Building2 size={24} />
            </div>
          </div>

          <div className="bg-white p-5 rounded-2xl border border-slate-200/80 shadow-sm flex items-center justify-between">
            <div>
              <p className="text-[10px] font-black uppercase text-slate-400 tracking-wider">
                Dispensas Encontradas
              </p>
              {loading ? (
                <div className="my-1 h-6 w-28 animate-pulse rounded-lg bg-slate-200" />
              ) : (
                <p className="text-xl font-black text-slate-900">
                  {(formatoFiltro !== 'TODOS' ? dispensasFiltradas.length : totalRegistros).toLocaleString('pt-BR')} abertas
                </p>
              )}
              <p className="text-[11px] text-slate-500 font-bold">
                {somenteCompativeis && temPerfilEmpresa && !busca ? 'Filtradas pela sua atividade' : 'Base nacional atualizada'}
              </p>
            </div>
            <div className="p-3 bg-slate-100 text-slate-700 rounded-xl">
              <Clock size={24} />
            </div>
          </div>
        </div>

        {/* BARRA DE FILTROS E BUSCA */}
        <form
          onSubmit={(e) => {
            e.preventDefault();
            void carregarDispensas({ pagina: 1, append: false });
          }}
          className="bg-white rounded-2xl border border-slate-200/80 p-4 shadow-sm flex flex-col md:flex-row items-center justify-between gap-3"
        >
          <div className="relative w-full md:w-96">
            <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400" size={16} />
            <input
              type="text"
              value={busca}
              onChange={(e) => setBusca(e.target.value)}
              placeholder="Buscar por produto, serviço, órgão ou número..."
              className="w-full pl-10 pr-4 py-2.5 text-xs bg-slate-50 border border-slate-200 rounded-xl focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#EA580C]"
            />
          </div>

          <div className="flex flex-wrap items-center gap-2 w-full md:w-auto">
            <div className="flex items-center gap-1 bg-slate-100 p-1 rounded-xl text-xs font-bold text-slate-600">
              <button
                type="button"
                onClick={() => setLimiteValor('TODOS')}
                className={`px-3 py-1.5 rounded-lg transition-all cursor-pointer ${limiteValor === 'TODOS' ? 'bg-white text-slate-900 shadow-xs' : 'hover:text-slate-900'
                  }`}
              >
                Todos
              </button>
              <button
                type="button"
                onClick={() => setLimiteValor('COMPRAS')}
                className={`px-3 py-1.5 rounded-lg transition-all cursor-pointer ${limiteValor === 'COMPRAS' ? 'bg-white text-slate-900 shadow-xs' : 'hover:text-slate-900'
                  }`}
              >
                Compras até R$ 65,4 mil
              </button>
              <button
                type="button"
                onClick={() => setLimiteValor('ENGENHARIA')}
                className={`px-3 py-1.5 rounded-lg transition-all cursor-pointer ${limiteValor === 'ENGENHARIA' ? 'bg-white text-slate-900 shadow-xs' : 'hover:text-slate-900'
                  }`}
              >
                Obras até R$ 130,9 mil
              </button>
            </div>

            <select
              value={ufSelecionada}
              onChange={(e) => setUfSelecionada(e.target.value)}
              className="py-2.5 px-3 bg-slate-50 border border-slate-200 rounded-xl text-xs font-bold text-slate-700 focus:outline-none"
            >
              <option value="TODOS">Todo o Brasil</option>
              <option value="AC">Acre · AC</option>
              <option value="AL">Alagoas · AL</option>
              <option value="AP">Amapá · AP</option>
              <option value="AM">Amazonas · AM</option>
              <option value="BA">Bahia · BA</option>
              <option value="CE">Ceará · CE</option>
              <option value="DF">Distrito Federal · DF</option>
              <option value="ES">Espírito Santo · ES</option>
              <option value="GO">Goiás · GO</option>
              <option value="MA">Maranhão · MA</option>
              <option value="MT">Mato Grosso · MT</option>
              <option value="MS">Mato Grosso do Sul · MS</option>
              <option value="MG">Minas Gerais · MG</option>
              <option value="PA">Pará · PA</option>
              <option value="PB">Paraíba · PB</option>
              <option value="PR">Paraná · PR</option>
              <option value="PE">Pernambuco · PE</option>
              <option value="PI">Piauí · PI</option>
              <option value="RJ">Rio de Janeiro · RJ</option>
              <option value="RN">Rio Grande do Norte · RN</option>
              <option value="RS">Rio Grande do Sul · RS</option>
              <option value="RO">Rondônia · RO</option>
              <option value="RR">Roraima · RR</option>
              <option value="SC">Santa Catarina · SC</option>
              <option value="SP">São Paulo · SP</option>
              <option value="SE">Sergipe · SE</option>
              <option value="TO">Tocantins · TO</option>
            </select>

            <select
              value={formatoFiltro}
              onChange={(e) => setFormatoFiltro(e.target.value as any)}
              aria-label="Filtrar por Formato de Disputa"
              className="py-2.5 px-3 bg-slate-50 border border-slate-200 rounded-xl text-xs font-bold text-slate-700 focus:outline-none"
            >
              <option value="TODOS">Todos os Formatos</option>
              <option value="REMOTO">Remoto · Online</option>
              <option value="HIBRIDO">Híbrido · Online + Local</option>
              <option value="PRESENCIAL">Presencial</option>
            </select>

            <button
              type="submit"
              disabled={loading}
              className="rounded-xl bg-[#0A2540] px-4 py-2.5 text-xs font-black text-white transition hover:bg-slate-800 disabled:cursor-not-allowed disabled:opacity-60 cursor-pointer"
            >
              Buscar Dispensas
            </button>
          </div>
        </form>

        {/* LISTAGEM DE DISPENSAS ELETRÔNICAS */}
        <div className="space-y-4">
          {loading ? (
            <div className="bg-white rounded-2xl border border-slate-200/80 p-12 text-center shadow-sm">
              <div className="h-8 w-8 border-3 border-[#0A2540] border-t-[#EA580C] rounded-full animate-spin mx-auto mb-3" />
              <p className="text-sm font-bold text-slate-700">Buscando dispensas abertas para sua empresa...</p>
            </div>
          ) : dispensasFiltradas.length === 0 ? (
            <div className="flex flex-col items-center justify-center py-14 px-6 gap-4 text-center max-w-lg mx-auto bg-white rounded-3xl border-2 border-dashed border-slate-200 shadow-sm">
              <h3 className="text-lg font-black text-slate-900 tracking-tight">
                Nenhuma dispensa encontrada com este filtro.
              </h3>
              <p className="text-xs text-slate-500 leading-relaxed max-w-md">
                {somenteCompativeis && temPerfilEmpresa
                  ? 'Não encontramos dispensas abertas exatamente com esse filtro da sua atividade neste estado. Você pode ver todas as dispensas abertas do Brasil ou mudar o estado.'
                  : 'Ajuste o termo de busca, o estado ou a faixa de valor e pesquise novamente.'}
              </p>
              <div className="flex flex-wrap items-center gap-2 justify-center pt-1">
                {somenteCompativeis && (
                  <button
                    type="button"
                    onClick={() => setSomenteCompativeis(false)}
                    className="px-4 py-2.5 bg-[#0A2540] hover:bg-slate-800 text-white text-xs font-bold rounded-xl transition cursor-pointer"
                  >
                    Ver todas as dispensas abertas
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => {
                    setBusca('');
                    setUfSelecionada('TODOS');
                    setLimiteValor('TODOS');
                    setFormatoFiltro('TODOS');
                    void carregarDispensas({ pagina: 1, append: false, termoOverride: '' });
                  }}
                  className="px-4 py-2.5 bg-white border border-slate-300 hover:bg-slate-100 text-slate-700 text-xs font-bold rounded-xl transition cursor-pointer"
                >
                  Limpar filtros
                </button>
              </div>
            </div>
          ) : (
            <>
              {dispensasFiltradas.map((disp) => (
                <div
                  key={disp.id}
                  className="bg-white rounded-2xl border border-slate-200/80 p-5 shadow-sm hover:border-[#EA580C]/40 transition-all flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4"
                >
                  <div className="space-y-2 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="px-2.5 py-0.5 rounded-md bg-[#EA580C]/10 text-[#EA580C] text-[11px] font-black uppercase">
                        {disp.numero || 'Dispensa Eletrônica'}
                      </span>
                      <span className="px-2.5 py-0.5 rounded-md bg-slate-100 text-slate-600 text-[11px] font-bold">
                        {disp.uf || 'BR'} · {disp.municipio || 'Nacional'}
                      </span>
                      <span className="px-2.5 py-0.5 rounded-md bg-amber-50 text-amber-700 border border-amber-200 text-[11px] font-bold flex items-center gap-1">
                        <Clock size={12} /> {formatarDataBR(disp.dataAbertura)}
                      </span>
                      <span
                        title={disp.formatoInfo.detalhe}
                        className={`px-2.5 py-0.5 rounded-md text-[11px] font-bold ${disp.formatoInfo.badgeClass}`}
                      >
                        {disp.formatoInfo.label}
                      </span>
                    </div>

                    <h3 className="text-sm font-black text-slate-900 leading-snug">{disp.objeto}</h3>
                    <p className="text-xs text-slate-500 font-medium flex items-center gap-1">
                      <Building2 size={13} /> {disp.orgao}
                    </p>
                  </div>

                  <div className="flex flex-col sm:flex-row lg:flex-col items-end justify-between gap-3 lg:border-l lg:border-slate-100 lg:pl-6 shrink-0">
                    <div className="text-left sm:text-right lg:text-right">
                      <p className="text-[10px] font-bold text-slate-400 uppercase tracking-wider">Valor Estimado</p>
                      <p className="text-lg font-black text-[#0A2540]">
                        {disp.valor ? formatarMoeda(disp.valor) : 'Sob consulta'}
                    {disp.valor > LIMITE_COMPRAS && (
                      <span
                        className="mt-1 inline-block rounded-md border border-amber-300 bg-amber-50 px-2 py-0.5 text-[10px] font-semibold text-amber-900"
                        title="Valor superior ao limite padrão de compras e serviços comuns (Art. 75, II da Lei 14.133/2021). Verifique o enquadramento legal no edital."
                      >
                        {disp.valor <= LIMITE_ENGENHARIA
                          ? 'Acima de R$ 65.492,11 (Art. 75, II) · conferir se é Art. 75, I ou outra hipótese legal'
                          : 'Acima do limite por valor (Art. 75, I/II) · conferir hipótese legal (incisos III–XVIII)'}
                      </span>
                    )}
                      </p>
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        onClick={() => void handleSalvarDispensa(disp)}
                        disabled={salvandoId === disp.id}
                        className={`px-3 py-2 rounded-xl border font-bold text-xs flex items-center gap-1.5 transition-all cursor-pointer ${
                          salvosIds[disp.id]
                            ? 'border-emerald-300 bg-emerald-50 text-emerald-800'
                            : 'border-slate-200 bg-white hover:border-[#0070C0] hover:bg-blue-50/50 text-slate-700'
                        }`}
                        title="Salvar dispensa no seu Quadro de Etapas"
                      >
                        {salvosIds[disp.id] ? (
                          <>
                            <BookmarkCheck size={14} className="text-emerald-700" /> Salvo
                          </>
                        ) : (
                          <>
                            <Bookmark size={14} className="text-[#0070C0]" /> Salvar Edital
                          </>
                        )}
                      </button>
                      <Link
                        to={`${FORNECEDOR_ROUTES.leitor_editais}?edital=${disp.id}`}
                        className="px-3 py-2 rounded-xl border border-slate-200 hover:bg-slate-100 text-slate-700 font-bold text-xs flex items-center gap-1.5 transition-all"
                        title="Abrir o Leitor Inteligente para conferir o edital, anexos, formato e exigências"
                      >
                        <FileSearch size={14} className="text-[#0A2540]" /> Ler Edital
                      </Link>
                      <Link
                        to={`/fornecedor/propostas/criar?edital=${disp.id}`}
                        className="px-4 py-2 rounded-xl bg-[#C2410C] hover:bg-[#9A3412] text-white font-bold text-xs flex items-center gap-1.5 shadow-md transition-all"
                      >
                        <FileCheck2 size={14} /> Elaborar Proposta
                      </Link>
                    </div>
                  </div>
                </div>
              ))}

              <div
                ref={dispensaSentinelRef}
                className="py-5 flex flex-col items-center justify-center gap-2 text-xs font-semibold text-slate-500"
              >
                <span>
                  Exibindo {dispensasFiltradas.length.toLocaleString('pt-BR')} de{' '}
                  {(formatoFiltro !== 'TODOS' ? dispensasFiltradas.length : Math.max(totalRegistros, dispensasFiltradas.length)).toLocaleString('pt-BR')} dispensas abertas
                </span>
                {carregandoMais && (
                  <span className="inline-flex items-center gap-1.5 text-[#EA580C] font-bold">
                    <Loader2 className="w-3.5 h-3.5 animate-spin" /> Carregando mais dispensas...
                  </span>
                )}
                {temMaisDispensas && !carregandoMais && (
                  <span className="text-[11px] text-[#EA580C]">Role para carregar mais oportunidades...</span>
                )}
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
};

export default DispensaEletronicaPage;
