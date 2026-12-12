import React, { useCallback, useEffect, useState } from 'react';
import { CalendarClock, Compass, ExternalLink, BellPlus, CheckCircle2, Search, Loader2, Target } from 'lucide-react';
import toast from 'react-hot-toast';
import { useQueryClient } from '@tanstack/react-query';
import { licitacoesApi, prazosApi } from '@/services/api';
import { useCompany } from '@/contexts/CompanyContext';
import { useInfiniteScroll } from '@/hooks/useInfiniteScroll';

function getPcaAlertKey(item: any): string {
  if (item?.id) return `pca:${String(item.id)}`;
  const baseId = String(item?.idPcaPncp || item?.anoPca || 'item').trim();
  const num =
    item?.itemNumber !== undefined && item?.itemNumber !== null
      ? String(item.itemNumber)
      : String(item?.descricaoItem || '').trim().toLowerCase().slice(0, 60);
  return `pca:${baseId}:${num}`;
}

const UFS_BRASIL = [
  { sigla: '', nome: 'Todas as UFs' },
  { sigla: 'AC', nome: 'Acre (AC)' },
  { sigla: 'AL', nome: 'Alagoas (AL)' },
  { sigla: 'AP', nome: 'Amapá (AP)' },
  { sigla: 'AM', nome: 'Amazonas (AM)' },
  { sigla: 'BA', nome: 'Bahia (BA)' },
  { sigla: 'CE', nome: 'Ceará (CE)' },
  { sigla: 'DF', nome: 'Distrito Federal (DF)' },
  { sigla: 'ES', nome: 'Espírito Santo (ES)' },
  { sigla: 'GO', nome: 'Goiás (GO)' },
  { sigla: 'MA', nome: 'Maranhão (MA)' },
  { sigla: 'MT', nome: 'Mato Grosso (MT)' },
  { sigla: 'MS', nome: 'Mato Grosso do Sul (MS)' },
  { sigla: 'MG', nome: 'Minas Gerais (MG)' },
  { sigla: 'PA', nome: 'Pará (PA)' },
  { sigla: 'PB', nome: 'Paraíba (PB)' },
  { sigla: 'PR', nome: 'Paraná (PR)' },
  { sigla: 'PE', nome: 'Pernambuco (PE)' },
  { sigla: 'PI', nome: 'Piauí (PI)' },
  { sigla: 'RJ', nome: 'Rio de Janeiro (RJ)' },
  { sigla: 'RN', nome: 'Rio Grande do Norte (RN)' },
  { sigla: 'RS', nome: 'Rio Grande do Sul (RS)' },
  { sigla: 'RO', nome: 'Rondônia (RO)' },
  { sigla: 'RR', nome: 'Roraima (RR)' },
  { sigla: 'SC', nome: 'Santa Catarina (SC)' },
  { sigla: 'SP', nome: 'São Paulo (SP)' },
  { sigla: 'SE', nome: 'Sergipe (SE)' },
  { sigla: 'TO', nome: 'Tocantins (TO)' },
] as const;

export const PcaPage: React.FC = () => {
  const { selectedCompany } = useCompany();
  const queryClient = useQueryClient();
  const activeCompanyId =
    selectedCompany?.id && selectedCompany.id !== 'default' ? selectedCompany.id : undefined;
  const [termo, setTermo] = useState('');
  const [uf, setUf] = useState('');
  const [ano, setAno] = useState<string>('');
  const [pagina, setPagina] = useState(1);
  const [total, setTotal] = useState(0);
  const [totalPaginas, setTotalPaginas] = useState(1);
  const [resumoGlobal, setResumoGlobal] = useState<{
    imediatos: number;
    estrategicos: number;
    valorTotal: number;
    totalPlanos?: number;
    totalOficialPncp?: number;
    ultimaSincronizacaoAt?: string | null;
  } | null>(null);
  const [cnaeFiltroAtivo, setCnaeFiltroAtivo] = useState('');

  useEffect(() => {
    document.title = 'Planos de Contratações Anuais | Expertise Licitatória';
  }, []);

  useEffect(() => {
    setCnaeFiltroAtivo('');
  }, [selectedCompany?.id, selectedCompany?.cnaePrincipal]);
  const [carregando, setCarregando] = useState(false);
  const [carregandoMais, setCarregandoMais] = useState(false);
  const [erroBusca, setErroBusca] = useState<string | null>(null);
  const [pcas, setPcas] = useState<any[]>([]);
  const [criandoAlertaId, setCriandoAlertaId] = useState<string | null>(null);
  const [activeAlertsMap, setActiveAlertsMap] = useState<Record<string, { id: string; pcaKey: string }>>({});

  const carregarAlertasAtivos = useCallback(async () => {
    try {
      const res = await prazosApi.listarAlertasPca(activeCompanyId);
      const list = Array.isArray(res?.data?.data) ? res.data.data : [];
      const nextMap: Record<string, { id: string; pcaKey: string }> = {};
      for (const item of list) {
        const key = String(item?.pcaKey || '');
        if (key && item?.active !== false) {
          nextMap[key] = { id: String(item.id), pcaKey: key };
        }
      }
      setActiveAlertsMap(nextMap);
    } catch {
      setActiveAlertsMap({});
    }
  }, [activeCompanyId]);

  useEffect(() => {
    void carregarAlertasAtivos();
  }, [carregarAlertasAtivos]);

  const buscarPcas = async (
    termoOverride?: string,
    cnaeOverride?: string,
    paginaAlvo = 1,
    forceRefresh = false,
    overrides?: { uf?: string; ano?: string },
    append = false,
  ) => {
    if (append) {
      setCarregandoMais(true);
    } else {
      setCarregando(true);
      setErroBusca(null);
    }
    setPagina(paginaAlvo);
    try {
      const qVal = (termoOverride !== undefined ? termoOverride : termo).trim();
      const cnaeVal = cnaeOverride !== undefined ? cnaeOverride : cnaeFiltroAtivo;
      const ufVal = (overrides?.uf !== undefined ? overrides.uf : uf).trim().toUpperCase();
      const anoVal = overrides?.ano !== undefined ? overrides.ano : ano;

      const resp = await licitacoesApi.listarPca({
        q: qVal || undefined,
        cnae: cnaeVal || undefined,
        uf: ufVal || undefined,
        ano: anoVal ? Number(anoVal) : undefined,
        pagina: paginaAlvo,
        tamanhoPagina: 20,
        refresh: forceRefresh || undefined,
      });
      const lista = resp.data?.data || resp.data?.items || [];
      const arr = Array.isArray(lista) ? lista : [];
      const dedup = (source: any[]) =>
        source.filter(
          (it: any, i: number, a: any[]) =>
            a.findIndex(
              (x: any) =>
                (x.id && it.id && x.id === it.id) ||
                ((x.orgao || x.orgaoNome) === (it.orgao || it.orgaoNome) &&
                  (x.objeto || x.descricao || x.descricaoItem) === (it.objeto || it.descricao || it.descricaoItem) &&
                  Number(x.valorEstimado || x.valorTotalEstimado || 0) === Number(it.valorEstimado || it.valorTotalEstimado || 0)),
            ) === i,
        );
      setPcas((prev) => (append ? dedup([...prev, ...arr]) : dedup(arr)));
      setTotal(Number(resp.data?.total ?? arr.length));
      setTotalPaginas(Math.max(1, Number(resp.data?.totalPaginas || 1)));
      setResumoGlobal(resp.data?.resumo || null);
    } catch {
      if (!append) {
        const msg = 'Não foi possível consultar os PCAs do PNCP agora. Tente atualizar em instantes.';
        setErroBusca(msg);
        toast.error(msg);
        setPcas([]);
        setTotal(0);
        setTotalPaginas(1);
      }
    } finally {
      setCarregando(false);
      setCarregandoMais(false);
    }
  };

  const pcaSentinelRef = useInfiniteScroll({
    hasMore: pagina < totalPaginas,
    isLoading: carregando || carregandoMais,
    onLoadMore: () => {
      if (pagina < totalPaginas && !carregando && !carregandoMais) {
        void buscarPcas(undefined, undefined, pagina + 1, false, undefined, true);
      }
    },
  });

  useEffect(() => {
    void buscarPcas('', '', 1);
  }, []);

  const extrairPalavraRealCnae = (raw?: string | null) => {
    if (!raw) return '';
    const semCodigo = String(raw)
      .replace(/^\s*\d[\d./\-\s]*/, '')
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/[^a-zA-Z\s]/g, ' ')
      .trim();
    const stop = new Set(['comercio', 'varejista', 'atacadista', 'servicos', 'artigos', 'outros', 'produtos', 'geral', 'ltda', 'para', 'atividades']);
    const palavra = semCodigo.split(/\s+/).find((w) => w.length > 3 && !stop.has(w.toLowerCase()));
    return palavra ? palavra.toLowerCase() : '';
  };

  const filtrarPorCnae = () => {
    const emp = selectedCompany as any;
    const rawCnae = String(emp?.cnaePrincipal || emp?.cnaeDescricao || emp?.nicho || '');
    const palavra = extrairPalavraRealCnae(rawCnae);
    setCnaeFiltroAtivo(rawCnae);
    setTermo(palavra);
    void buscarPcas(palavra, rawCnae, 1);
  };

  const limparFiltros = () => {
    setTermo('');
    setUf('');
    setAno('');
    setCnaeFiltroAtivo('');
    void buscarPcas('', '', 1, false, { uf: '', ano: '' });
  };

  const toggleAlertaPca = async (item: any) => {
    const pcaKey = getPcaAlertKey(item);
    const alertaExistente = activeAlertsMap[pcaKey];
    setCriandoAlertaId(pcaKey);

    try {
      if (alertaExistente) {
        await prazosApi.desativarAlertaPca({
          pcaKey,
          id: alertaExistente.id,
          companyId: activeCompanyId ?? null,
        });
        setActiveAlertsMap((prev) => {
          const next = { ...prev };
          delete next[pcaKey];
          return next;
        });
        void queryClient.invalidateQueries({ queryKey: ['prazos_items'] });
        void queryClient.invalidateQueries({ queryKey: ['dashboard', 'metrics'] });
        toast.success('Alerta do PCA desativado.');
        return;
      }

      const dataDesejadaMs = item.dataDesejada ? new Date(item.dataDesejada).getTime() : NaN;
      const futureFallback = new Date(Date.now() + 30 * 86400000).toISOString();
      const dataAlvo = Number.isFinite(dataDesejadaMs) && dataDesejadaMs > Date.now()
        ? new Date(dataDesejadaMs).toISOString()
        : futureFallback;
      const cleanCompanyId = activeCompanyId && activeCompanyId !== 'default' ? activeCompanyId : null;
      const res = await prazosApi.ativarAlertaPca({
        pcaKey: String(pcaKey).slice(0, 250),
        idPcaPncp: String(item.idPcaPncp || pcaKey).slice(0, 195),
        itemNumber: item.itemNumber ?? null,
        title: `PCA ${item.anoPca || ''} — ${item.orgaoNome || 'Órgão Público'}`.trim().slice(0, 290),
        description: `Previsão de contratação conforme Art. 12, VII da Lei 14.133/2021: ${item.descricaoItem || ''}`.slice(0, 3800),
        date: dataAlvo,
        dueAt: dataAlvo,
        companyId: cleanCompanyId,
        anoPca: item.anoPca ?? null,
        orgaoNome: item.orgaoNome ? String(item.orgaoNome).slice(0, 290) : null,
        uf: item.uf ? String(item.uf).slice(0, 10) : null,
        categoria: item.categoria ? String(item.categoria).slice(0, 190) : null,
        valorEstimado: item.valorTotalEstimado ?? null,
      });

      const saved = res?.data?.data;
      setActiveAlertsMap((prev) => ({
        ...prev,
        [pcaKey]: {
          id: String(saved?.id || pcaKey),
          pcaKey: String(saved?.pcaKey || pcaKey),
        },
      }));
      void queryClient.invalidateQueries({ queryKey: ['prazos_items'] });
      void queryClient.invalidateQueries({ queryKey: ['dashboard', 'metrics'] });
      toast.success('Alerta do PCA ativado e salvo em Prazos e Alertas!');
    } catch (err: any) {
      const serverMsg = err?.response?.data?.message || err?.message;
      toast.error(serverMsg || 'Erro ao atualizar alerta do PCA. Tente novamente.');
    } finally {
      setCriandoAlertaId(null);
    }
  };

  const formatarMoeda = (v: number) =>
    v > 0 ? new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(v) : 'A definir no TR';

  const imediatos = resumoGlobal?.imediatos ?? pcas.filter((p) => p.janelaTatica === 'IMEDIATA').length;
  const estrategicos = resumoGlobal?.estrategicos ?? pcas.filter((p) => p.janelaTatica === 'ESTRATEGICA').length;
  const valorTotal = resumoGlobal?.valorTotal ?? pcas.reduce((s, p) => s + Number(p.valorTotalEstimado || 0), 0);

  const renderBadgeJanela = (janela?: string) => {
    if (janela === 'IMEDIATA') {
      return (
        <span className="rounded-full bg-rose-100 px-3 py-1 text-[11px] font-bold text-rose-800">
          Antecipação Imediata (&le;30d)
        </span>
      );
    }
    if (janela === 'ESTRATEGICA') {
      return (
        <span className="rounded-full bg-amber-100 px-3 py-1 text-[11px] font-bold text-amber-800">
          Janela Estratégica (31–90d)
        </span>
      );
    }
    if (janela === 'PREVISTA_ANTERIOR') {
      return (
        <span className="rounded-full bg-slate-200 px-3 py-1 text-[11px] font-bold text-slate-700">
          Data Prevista Atingida — Ver no Radar
        </span>
      );
    }
    return (
      <span className="rounded-full bg-blue-100 px-3 py-1 text-[11px] font-bold text-blue-800">
        Planejamento Futuro
      </span>
    );
  };

  return (
    <div className="mx-auto max-w-7xl space-y-5 p-3 sm:p-4 md:p-6 overflow-x-hidden">
      <div className="rounded-2xl border border-slate-200 bg-white p-4 sm:p-6 shadow-sm">
        <div className="flex flex-col gap-4 md:flex-row md:items-center md:justify-between">
          <div className="flex items-start gap-3">
            <div className="flex h-11 w-11 sm:h-12 sm:w-12 shrink-0 items-center justify-center rounded-2xl bg-[#081C3A] text-[#F97316]">
              <Compass className="h-6 w-6" />
            </div>
            <div className="min-w-0">
              <h1 className="text-lg sm:text-xl font-extrabold text-[#081C3A]">
                Planos de Contratações Anuais (PCA 2026 / 2027)
              </h1>
              <p className="mt-1 text-xs text-slate-600 max-w-3xl leading-relaxed">
                Previsto no <strong>Art. 12, VII da Lei 14.133/2021</strong>, o PCA revela o que os órgãos públicos planejam licitar nos próximos meses <strong>antes mesmo de o edital ser publicado</strong> — permitindo cotar fornecedores e preparar atestados antes da concorrência.
              </p>
            </div>
          </div>
          {selectedCompany?.cnaePrincipal && (
            <button
              type="button"
              onClick={filtrarPorCnae}
              className="inline-flex w-full md:w-auto shrink-0 items-center justify-center gap-1.5 rounded-xl bg-emerald-600 px-4 py-2.5 text-xs font-bold text-white hover:bg-emerald-700 cursor-pointer"
            >
              <Target className="h-4 w-4" />
              Filtrar pelo meu CNAE
            </button>
          )}
        </div>
      </div>

      <form
        onSubmit={(e) => {
          e.preventDefault();
          setCnaeFiltroAtivo('');
          void buscarPcas(termo, '', 1);
        }}
        className="grid grid-cols-1 gap-3 rounded-2xl border border-slate-200 bg-white p-4 sm:p-5 shadow-sm sm:grid-cols-2 lg:grid-cols-6"
      >
        <input
          type="text"
          value={termo}
          onChange={(e) => {
            setTermo(e.target.value);
            if (!e.target.value) setCnaeFiltroAtivo('');
          }}
          placeholder="Objeto ou item previsto (ex: software, uniforme, limpeza)..."
          className="rounded-xl border border-slate-300 px-3 py-2.5 text-sm outline-none focus:border-[#081C3A] sm:col-span-2"
        />
        <select
          value={ano}
          onChange={(e) => {
            const novoAno = e.target.value;
            setAno(novoAno);
            void buscarPcas(undefined, undefined, 1, false, { ano: novoAno });
          }}
          aria-label="Ano do PCA"
          className="rounded-xl border border-slate-300 bg-white px-3 py-2.5 text-sm outline-none focus:border-[#081C3A]"
        >
          <option value="">Todos os anos</option>
          <option value="2026">PCA 2026</option>
          <option value="2027">PCA 2027</option>
          <option value="2025">PCA 2025 (Histórico)</option>
        </select>
        <select
          value={uf}
          onChange={(e) => {
            const novaUf = e.target.value;
            setUf(novaUf);
            void buscarPcas(undefined, undefined, 1, false, { uf: novaUf });
          }}
          aria-label="Filtrar por UF"
          className="rounded-xl border border-slate-300 bg-white px-3 py-2.5 text-sm outline-none focus:border-[#081C3A]"
        >
          {UFS_BRASIL.map((item) => (
            <option key={item.sigla || 'ALL'} value={item.sigla}>
              {item.nome}
            </option>
          ))}
        </select>
        <button
          type="submit"
          disabled={carregando}
          className="inline-flex items-center justify-center gap-2 rounded-xl bg-[#0070C0] px-4 py-2.5 text-sm font-bold text-white hover:bg-blue-700 cursor-pointer disabled:opacity-50"
        >
          {carregando ? <Loader2 className="h-4 w-4 animate-spin" /> : <Search className="h-4 w-4" />}
          Pesquisar PCAs
        </button>
        <button
          type="button"
          disabled={carregando}
          onClick={() => void buscarPcas(undefined, undefined, 1, true)}
          className="inline-flex items-center justify-center gap-2 rounded-xl border border-slate-300 bg-white px-4 py-2.5 text-xs font-bold text-[#081C3A] hover:bg-slate-50 cursor-pointer disabled:opacity-50"
        >
          Atualizar PNCP
        </button>
      </form>

      <div className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4">
        <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
          <span className="text-xs font-semibold text-slate-500">Planos (PCAs) &amp; Itens Vigentes</span>
          <div className="mt-1 text-xl sm:text-2xl font-extrabold text-[#081C3A]">
            {total.toLocaleString('pt-BR')} <span className="text-xs font-bold text-slate-400">itens</span>
          </div>
          {resumoGlobal?.totalPlanos ? (
            <p className="mt-1 text-[11px] font-semibold text-emerald-700">
              {resumoGlobal.totalPlanos.toLocaleString('pt-BR')} planos mapeados
              {resumoGlobal.totalOficialPncp && resumoGlobal.totalOficialPncp > resumoGlobal.totalPlanos
                ? ` · base PNCP ${resumoGlobal.totalOficialPncp.toLocaleString('pt-BR')} (sincronização contínua)`
                : ' · sincronizado em tempo real'}
            </p>
          ) : null}
        </div>
        <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
          <span className="text-xs font-semibold text-slate-500">Janela Imediata (&le;30 dias)</span>
          <div className="mt-1 text-xl sm:text-2xl font-extrabold text-rose-600 tabular-nums">{imediatos.toLocaleString('pt-BR')}</div>
        </div>
        <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
          <span className="text-xs font-semibold text-slate-500">Preparação (31–90 dias)</span>
          <div className="mt-1 text-xl sm:text-2xl font-extrabold text-amber-600 tabular-nums">{estrategicos.toLocaleString('pt-BR')}</div>
        </div>
        <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
          <span className="text-xs font-semibold text-slate-500">Demanda Futura Estimada</span>
          <div className="mt-1 text-sm sm:text-base lg:text-lg font-extrabold text-emerald-700 whitespace-nowrap tabular-nums overflow-x-auto">{formatarMoeda(valorTotal)}</div>
        </div>
      </div>

      <div className="space-y-4">
        {carregando && pcas.length === 0 ? (
          <div className="space-y-3">
            {[1, 2, 3].map((i) => (
              <div key={i} className="h-36 animate-pulse rounded-2xl border border-slate-200 bg-white p-5" />
            ))}
          </div>
        ) : pcas.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-8 sm:p-10 text-center space-y-3">
            <p className="text-sm font-bold text-[#081C3A]">
              {erroBusca || 'Nenhum item de PCA encontrado para os filtros informados.'}
            </p>
            <p className="text-xs text-slate-500">
              Tente limpar os filtros de UF/palavra-chave ou atualizar diretamente os dados mais recentes do PNCP.
            </p>
            <button
              type="button"
              onClick={limparFiltros}
              className="inline-flex items-center gap-2 rounded-xl border border-slate-300 bg-white px-4 py-2 text-xs font-bold text-[#081C3A] hover:bg-slate-50 cursor-pointer"
            >
              Limpar filtros e exibir todos
            </button>
          </div>
        ) : (
          pcas.map((item, idx) => (
            <div key={`${item.idPcaPncp}-${idx}`} className="rounded-2xl border border-slate-200 bg-white p-4 sm:p-5 shadow-sm space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="rounded-full bg-[#081C3A] px-3 py-1 text-[11px] font-bold text-white">
                    PCA {item.anoPca}
                  </span>
                  {renderBadgeJanela(item.janelaTatica)}
                  {item.uf && (
                    <span className="text-xs font-bold text-slate-500">
                      {item.municipio ? `${item.municipio} - ${item.uf}` : item.uf}
                    </span>
                  )}
                </div>
                <span className="text-sm font-extrabold text-emerald-700">{formatarMoeda(item.valorTotalEstimado)}</span>
              </div>

              <div>
                <h3 className="text-sm font-extrabold text-[#081C3A] break-words line-clamp-3">
                  {String(item.descricaoItem || '')
                    .replace(/<[^>]*>/g, ' ')
                    .replace(/&nbsp;/gi, ' ')
                    .replace(/\s+/g, ' ')
                    .trim()}
                </h3>
                <p className="text-xs font-semibold text-slate-600 mt-0.5 break-words">
                  {item.orgaoNome} • Categoria: {item.categoria || 'Geral'}
                  {item.dataAtualizacao && ` • Atualizado em ${new Date(item.dataAtualizacao).toLocaleDateString('pt-BR')}`}
                </p>
              </div>

              {(() => {
                const valorPrev = Number(item.valorTotalEstimado || 0);
                const textoObj = `${item.descricaoItem || ''} ${item.categoria || ''}`.toLowerCase();
                const ehObra = /obra|engenharia|reforma|pavimenta|constru[cç][aã]o|drenagem/.test(textoObj);
                const ehSaude = /medicamento|hospitalar|cir[uú]rg|odonto|sa[uú]de|alimento|merenda/.test(textoObj);
                const ehTi = /software|sistema|licen[cç]a|nuvem|inform[aá]tica|ti\b|servidor/.test(textoObj);
                const modalidadeProvavel = ehObra
                  ? valorPrev > 0 && valorPrev <= 130984.20
                    ? 'Provável Dispensa Eletrônica (Art. 75, I · até R$ 130,9 mil)'
                    : 'Provável Concorrência Eletrônica (Obras/Engenharia)'
                  : valorPrev > 0 && valorPrev <= 65492.11
                    ? 'Provável Dispensa Eletrônica (Art. 75, II · até R$ 65,4 mil)'
                    : 'Provável Pregão Eletrônico (Lei 14.133/2021)';
                const exclusivoMeEpp = valorPrev > 0 && valorPrev <= 80000;
                const exigenciaTecnicaProvavel = ehObra
                  ? 'Registro no CREA/CAU + CAT/CAO de até 50% das parcelas de maior relevância (Art. 67, § 2º) e composição de BDI TCU.'
                  : ehSaude
                    ? 'Alvará Sanitário vigente, AFE/ANVISA (quando aplicável) e Atestado de Capacidade Técnica compatível.'
                    : ehTi
                      ? 'Atestado de Capacidade Técnica compatível, documentação de SLA/suporte e possível Prova de Conceito.'
                      : 'Atestado de Capacidade Técnica compatível + cotação antecipada com fabricantes/distribuidores.';
                const plEstimado = valorPrev > 80000 ? valorPrev * 0.1 : 0;

                return (
                  <div className="rounded-xl bg-slate-50 border border-slate-200 p-3.5 text-xs text-slate-700 space-y-2">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="rounded-md bg-blue-50 border border-blue-200 px-2 py-0.5 text-[11px] font-bold text-[#0070C0]">
                        {modalidadeProvavel}
                      </span>
                      {exclusivoMeEpp && (
                        <span className="rounded-md bg-emerald-50 border border-emerald-200 px-2 py-0.5 text-[11px] font-bold text-emerald-700">
                          Provável Exclusivo ME/EPP (LC 123/06 · até R$ 80 mil)
                        </span>
                      )}
                    </div>
                    <p>
                      <strong className="text-[#081C3A]">Como se preparar antes do edital sair:</strong> {exigenciaTecnicaProvavel}
                    </p>
                    <p className="text-slate-600">
                      <strong className="text-[#081C3A]">Documentação base:</strong> mantenha as 13 Certidões em dia no módulo de Habilitação
                      {plEstimado > 0
                        ? ` e confira Balanço Patrimonial (LG/SG/LC ≥ 1,0) + Patrimônio Líquido estimado em até ${formatarMoeda(plEstimado)} (limite de 10% — Art. 69, § 4º).`
                        : '.'}
                    </p>
                    {item.dataDesejada && (
                      <span className="block text-slate-600">
                        <CalendarClock className="inline h-3.5 w-3.5 mr-1" />
                        Previsão informada pelo órgão: <strong>{new Date(item.dataDesejada).toLocaleDateString('pt-BR')}</strong>
                      </span>
                    )}
                  </div>
                );
              })()}

              <div className="flex flex-col sm:flex-row flex-wrap items-stretch sm:items-center gap-2 pt-1">
                {(() => {
                  const pcaKey = getPcaAlertKey(item);
                  const isAtivo = Boolean(activeAlertsMap[pcaKey]);
                  const isProcessando = criandoAlertaId === pcaKey;
                  return (
                    <button
                      type="button"
                      disabled={isProcessando}
                      onClick={() => toggleAlertaPca(item)}
                      aria-pressed={isAtivo}
                      className={`inline-flex items-center justify-center gap-1.5 rounded-xl px-3.5 py-2.5 sm:py-2 text-xs font-bold transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0070C0] cursor-pointer disabled:opacity-60 ${
                        isAtivo
                          ? 'bg-emerald-50 text-emerald-800 border border-emerald-300 hover:bg-rose-50 hover:text-rose-700 hover:border-rose-300'
                          : 'bg-[#C2410C] text-white hover:bg-[#9A3412]'
                      }`}
                    >
                      {isProcessando ? (
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      ) : isAtivo ? (
                        <CheckCircle2 className="h-3.5 w-3.5" />
                      ) : (
                        <BellPlus className="h-3.5 w-3.5" />
                      )}
                      {isProcessando
                        ? isAtivo
                          ? 'Desativando...'
                          : 'Ativando alerta...'
                        : isAtivo
                          ? 'Alerta Ativo — Desativar'
                          : 'Ativar Alerta do PCA'}
                    </button>
                  );
                })()}
                <a
                  href={item.linkPcaPncp}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 sm:py-2 text-xs font-bold text-[#081C3A] hover:border-[#0070C0]"
                >
                  Ver no PNCP <ExternalLink className="h-3.5 w-3.5" />
                </a>
              </div>
            </div>
          ))
        )}

        <div ref={pcaSentinelRef} className="flex flex-col items-center justify-center gap-2 py-6 text-xs font-semibold text-slate-500">
          {carregandoMais ? (
            <span className="inline-flex items-center gap-2 text-[#081C3A]">
              <Loader2 className="h-4 w-4 animate-spin text-[#F97316]" />
              Carregando mais itens do PCA...
            </span>
          ) : pcas.length > 0 ? (
            <span>
              Exibindo <strong className="text-[#081C3A]">{pcas.length.toLocaleString('pt-BR')}</strong> de{' '}
              <strong className="text-[#081C3A]">{total.toLocaleString('pt-BR')}</strong> itens vigentes
              {pagina < totalPaginas ? ' · role para carregar mais' : ' · todos carregados'}
            </span>
          ) : null}
        </div>
      </div>
    </div>
  );
};

export default PcaPage;
