import EditalSelector from '@/components/EditalSelector';
import React, { useState, useEffect, useMemo } from 'react';
import { useSearchParams, useNavigate } from 'react-router-dom';
import {
  AlertCircle,
  Calculator,
  Zap,
  Percent,
  Loader2,
  FileText,
  ShieldCheck,
  Sparkles,
  CheckCircle2,
  AlertTriangle,
  SlidersHorizontal,
  Building2,
  MapPin,
} from 'lucide-react';
import { useQuery } from '@tanstack/react-query';
import toast from 'react-hot-toast';
import { PlanilhaCompletaUniversalCard } from '@/components/PlanilhaCompletaUniversalCard';
import { precificacaoApi, licitacoesApi, propostasApi, catalogoApi } from '@services/api';
import { useCompany } from '@/contexts/CompanyContext';
import { resolverPerfilTributarioEmpresa } from '@/utils/propostaPrecificacao';

type PosturaEstrategica = 'CONSERVADORA' | 'EQUILIBRADA' | 'AGRESSIVA';
type TipoObjeto = 'COMERCIO_PRODUTOS' | 'SERVICOS_GERAIS' | 'SERVICOS_ANEXO_IV' | 'OBRAS_ENGENHARIA';

export const PrecificacaoPage: React.FC = () => {
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();
  const { selectedCompany } = useCompany();

  const [modoAutomatico, setModoAutomatico] = useState<boolean>(true);
  const [postura, setPostura] = useState<PosturaEstrategica>('EQUILIBRADA');
  const [tipoContratacao, setTipoContratacao] = useState<TipoObjeto>('COMERCIO_PRODUTOS');
  const [isSrp, setIsSrp] = useState<boolean>(false);
  const [ufDestino, setUfDestino] = useState<string>('');
  const [origemCusto, setOrigemCusto] = useState<'MANUAL' | 'MERCADO' | 'EDITAL'>('MANUAL');

  // Rateio inteligente da estrutura fixa mensal (evita jogar folha inteira em um unico item)
  const [despesaFixaMensal, setDespesaFixaMensal] = useState<number>(0);
  const [faturamentoMensalAlvo, setFaturamentoMensalAlvo] = useState<number>(0);

  const [custos, setCustos] = useState({
    custoProdutoServico: 0,
    impostosPercentual: 6.0,
    custoOperacionalPercentual: 5.0,
    margemDesejadaPercentual: 12.0,
  });

  const [custosDetalhados, setCustosDetalhados] = useState({
    prolabore: 0,
    dinheiroEmpresa: 0,
    funcionarios: 0,
    viagemEstadias: 0,
    fabricacao: 0,
    manutencaoSoftware: 0,
    despesasAdministrativas: 0,
  });

  const rotulosCustosDetalhados: Array<{ chave: keyof typeof custosDetalhados; rotulo: string; ajuda: string }> = [
    { chave: 'viagemEstadias', rotulo: 'Frete específico / viagem / entrega', ajuda: 'Deslocamento ou entrega exclusiva deste contrato.' },
    { chave: 'funcionarios', rotulo: 'Mão de obra alocada no contrato', ajuda: 'Custo direto de equipe exclusiva para este edital.' },
    { chave: 'fabricacao', rotulo: 'Embalagem / produção / insumos extras', ajuda: 'Custos adicionais de preparo ou execução.' },
    { chave: 'dinheiroEmpresa', rotulo: 'Reserva de variação (SRP / garantia)', ajuda: 'Colchão de segurança para atas de 12 meses.' },
  ];

  const [valorMaximoEdital, setValorMaximoEdital] = useState<number>(0);
  const [gerandoProposta, setGerandoProposta] = useState(false);
  const [termoRef, setTermoRef] = useState(() => searchParams.get('refNome') || '');
  const [codigoRef, setCodigoRef] = useState(() => searchParams.get('refCodigo') || '');
  const [tipoRef, setTipoRef] = useState<'TODOS' | 'MATERIAL' | 'SERVICO'>('TODOS');
  const [buscandoRef, setBuscandoRef] = useState(false);
  const [refMercado, setRefMercado] = useState<any>(null);

  const noticeId =
    searchParams.get('noticeId') ||
    searchParams.get('edital') ||
    searchParams.get('editalId') ||
    searchParams.get('licitacaoId') ||
    searchParams.get('id') ||
    '';

  const perfilEmpresa = useMemo(() => resolverPerfilTributarioEmpresa(selectedCompany), [selectedCompany]);
  const ufOrigem = String(selectedCompany?.uf || '').toUpperCase();
  const isMeEpp = useMemo(() => {
    const porte = String((selectedCompany as any)?.porte || '').toUpperCase();
    const reg = String((selectedCompany as any)?.regimeTributario || '').toUpperCase();
    return porte.includes('ME') || porte.includes('EPP') || reg === 'SIMPLES_NACIONAL' || reg === 'MEI';
  }, [selectedCompany]);

  // Atualiza aliquota automatica ao trocar de empresa ou ativar modo automatico
  useEffect(() => {
    if (!selectedCompany || !modoAutomatico) return;
    setCustos((prev) => ({
      ...prev,
      impostosPercentual: perfilEmpresa.aliquotaPercentual,
    }));
    if (!ufDestino && selectedCompany.uf) {
      setUfDestino(String(selectedCompany.uf).toUpperCase());
    }
  }, [selectedCompany?.id, perfilEmpresa.aliquotaPercentual, modoAutomatico]);

  // Rateio automatico quando usuario informa despesa fixa mensal e faturamento alvo
  useEffect(() => {
    if (despesaFixaMensal > 0 && faturamentoMensalAlvo > 0) {
      const pctRateio = Math.min(40, Math.round((despesaFixaMensal / faturamentoMensalAlvo) * 10000) / 100);
      setCustos((prev) => ({ ...prev, custoOperacionalPercentual: pctRateio }));
    }
  }, [despesaFixaMensal, faturamentoMensalAlvo]);

  // Aplica postura estrategica automaticamente
  const aplicarPostura = (nova: PosturaEstrategica) => {
    setPostura(nova);
    const margem = nova === 'CONSERVADORA' ? 18 : nova === 'EQUILIBRADA' ? 12 : 7;
    setCustos((prev) => ({ ...prev, margemDesejadaPercentual: margem }));
  };

  useEffect(() => {
    const refValor = Number(searchParams.get('refValor') || 0);
    if (Number.isFinite(refValor) && refValor > 0) {
      setValorMaximoEdital((prev) => (prev > 0 ? prev : refValor));
    }
  }, [searchParams]);

  const buscarReferenciaMercado = async (termoOverride?: string) => {
    const termoUso = (termoOverride ?? termoRef).trim();
    if (termoUso.length < 2 && !codigoRef.replace(/\D/g, '')) {
      toast.error('Digite ao menos 2 letras ou um código CATMAT/CATSER.');
      return;
    }
    setBuscandoRef(true);
    try {
      const r = await catalogoApi.referenciaMercado(termoUso || codigoRef.trim(), {
        codigo: codigoRef.replace(/\D/g, '') || undefined,
        tipo: tipoRef,
      });
      setRefMercado(r.data?.data || null);
    } catch {
      toast.error('Falha ao consultar referências CATMAT/CATSER e PNCP.');
    } finally {
      setBuscandoRef(false);
    }
  };

  const { data: editalData } = useQuery({
    queryKey: ['precificacao-edital', noticeId],
    queryFn: async () => {
      if (!noticeId) return null;
      try {
        const [resNotice, resItens] = await Promise.all([
          licitacoesApi.buscarPorId(noticeId).catch(() => null),
          licitacoesApi.obterItens(noticeId).catch(() => null),
        ]);

        const notice = resNotice?.data?.data || null;
        const itens = (resItens?.data?.data || []) as any[];

        const somaItens = itens.reduce((acc: number, it: any) => {
          const vTot =
            Number(it.valorTotal ?? it.estimatedTotalValue) ||
            (Number(it.quantidade ?? it.quantity) || 1) *
              (Number(it.valorUnitarioEstimado ?? it.estimatedUnitValue) || 0);
          return acc + vTot;
        }, 0);

        const rawVal = Number(notice?.valor_estimado ?? notice?.valorEstimado ?? notice?.estimatedValue) || 0;
        const valorFinal = rawVal > 0 ? rawVal : somaItens;

        return {
          notice,
          itens,
          somaItens,
          valorFinal,
          isSigiloso: rawVal <= 0 && somaItens > 0,
        };
      } catch (err) {
        console.warn('[PrecificacaoPage] Erro ao carregar dados do edital:', err);
        return null;
      }
    },
    enabled: Boolean(noticeId),
  });

  // Leitura inteligente do edital carregado (tipo de objeto, UF, SRP, termo CATMAT)
  useEffect(() => {
    if (!editalData?.notice) return;
    const n: any = editalData.notice;
    const objTxt = String(n.objeto || n.object || '');
    const modTxt = String(n.modalidade || n.modality || '');
    const ufEd = String(n.uf || n.state || '').toUpperCase();

    if (editalData.valorFinal && editalData.valorFinal > 0) {
      setValorMaximoEdital(editalData.valorFinal);
    }
    if (ufEd && modoAutomatico) {
      setUfDestino(ufEd);
    }
    if (modoAutomatico) {
      const srpDetectado = /registro de pre[çc]os|\bsrp\b/i.test(`${objTxt} ${modTxt}`);
      setIsSrp(srpDetectado);

      const objType = String(n.objectType || '').toUpperCase();
      if (objType === 'OBRAS' || /obra|engenharia|reforma|pavimenta|constru[çc][ãa]o/i.test(objTxt)) {
        setTipoContratacao('OBRAS_ENGENHARIA');
      } else if (/limpeza|vigil[âa]ncia|conserva[çc][ãa]o|terceiriza|dedica[çc][ãa]o exclusiva|portaria/i.test(objTxt)) {
        setTipoContratacao('SERVICOS_ANEXO_IV');
      } else if (objType === 'SERVICOS' || /servi[çc]o|manuten[çc][ãa]o|loca[çc][ãa]o|consultoria/i.test(objTxt)) {
        setTipoContratacao('SERVICOS_GERAIS');
      } else {
        setTipoContratacao('COMERCIO_PRODUTOS');
      }

      if (!termoRef && objTxt.length >= 4) {
        const palavras = objTxt
          .replace(/[^a-zA-ZÀ-ÿ0-9\s]/g, ' ')
          .split(/\s+/)
          .filter((w) => w.length >= 4 && !/^(para|empresa|contratacao|aquisicao|fornecimento|servicos|destinados|registro|precos)$/i.test(w))
          .slice(0, 3)
          .join(' ');
        if (palavras.length >= 3) {
          setTermoRef(palavras);
        }
      }
    }

    const custoItens = editalData.itens.reduce((acc: number, it: any) => {
      const custo = Number(it.custoBase ?? it.unitCost) || 0;
      const qtd = Number(it.quantidade ?? it.quantity) || 1;
      return acc + custo * qtd;
    }, 0);
    if (custoItens > 0) {
      setOrigemCusto('EDITAL');
      setCustos((prev) => (prev.custoProdutoServico > 0 ? prev : { ...prev, custoProdutoServico: custoItens }));
    }
  }, [editalData, modoAutomatico]);

  // Motor 1: Viabilidade / DRE (mantem compatibilidade com proposta e assistente)
  const { data: resp, isLoading, isError, error, refetch } = useQuery({
    queryKey: ['precificacao', custos, custosDetalhados],
    queryFn: async () => {
      if (custos.custoProdutoServico <= 0) {
        return {
          data: {
            precoSugerido: 0,
            precoBreakeven: 0,
            lucroProjetado: 0,
            impostoProjetado: 0,
            custoOperacionalVal: 0,
            custosIndiretosFixos: 0,
            custosIndiretosValor: 0,
            custoBase: 0,
          },
        };
      }
      const res = await precificacaoApi.calcularViabilidade({
        ...custos,
        custosIndiretosDetalhados: custosDetalhados,
      });
      return res.data;
    },
  });

  // Motor 2: Motor Tributario & Juridico Deterministico (Lei 14.133, IN RFB 1.234/12, BDI TCU)
  const { data: respTributario } = useQuery({
    queryKey: [
      'precificacao-motor-tributario',
      selectedCompany?.id,
      custos,
      custosDetalhados,
      tipoContratacao,
      ufOrigem,
      ufDestino,
      valorMaximoEdital,
    ],
    queryFn: async () => {
      if (custos.custoProdutoServico <= 0) return null;
      const custosExtras = Object.values(custosDetalhados).reduce((acc, v) => acc + (Number(v) || 0), 0);
      const res = await precificacaoApi.calcularMotorTributario({
        companyId: selectedCompany?.id && selectedCompany.id !== 'default' ? selectedCompany.id : undefined,
        tipoContratacao,
        regimeTributario: (selectedCompany as any)?.regimeTributario || 'SIMPLES_NACIONAL',
        anexoSimples: (selectedCompany as any)?.anexoSimples || 'ANEXO_I_COMERCIO',
        aliquotaEfetivaSimples: custos.impostosPercentual,
        custoItemBase: custos.custoProdutoServico,
        custoLogisticoFrete: Math.round(custos.custoProdutoServico * (custos.custoOperacionalPercentual / 100) * 100) / 100,
        outrosCustosDiretos: custosExtras,
        ufOrigem: ufOrigem || 'SP',
        ufDestinoOrgao: ufDestino || ufOrigem || 'SP',
        margemLucroDesejadaPct: custos.margemDesejadaPercentual,
        margemMinimaSegurancaPct: postura === 'AGRESSIVA' ? 3 : 5,
        valorOrcamentoEdital: valorMaximoEdital > 0 ? valorMaximoEdital : undefined,
      });
      return res.data?.data || null;
    },
    enabled: custos.custoProdutoServico > 0,
  });

  const calculo = resp?.data || {
    precoSugerido: 0,
    precoBreakeven: 0,
    lucroProjetado: 0,
    impostoProjetado: 0,
    custoOperacionalVal: 0,
    custosIndiretosFixos: 0,
    custosIndiretosValor: 0,
    custoBase: 0,
  };

  const custoOperacionalVal = Number(calculo.custoOperacionalVal ?? 0);
  const custosIndiretosFixos = Number(calculo.custosIndiretosFixos ?? 0);
  const custoTotalPlanilha = Number(calculo.custoBase ?? 0);

  const calculoValido = Boolean(
    resp?.data &&
      !isError &&
      Number.isFinite(calculo.precoSugerido) &&
      calculo.precoSugerido > 0 &&
      calculo.statusViabilidade !== 'INVIAVEL'
  );

  const tetoReferenciaUnitario = (() => {
    if (!valorMaximoEdital || valorMaximoEdital <= 0) return 0;
    const itensEd = Array.isArray(editalData?.itens) ? editalData.itens : [];
    const qtdTotalEdital = itensEd.reduce((acc: number, it: any) => acc + (Number(it.quantidade) || 0), 0);
    if (calculoValido && calculo.precoSugerido > 0 && valorMaximoEdital > calculo.precoSugerido * 10) {
      if (qtdTotalEdital > 1) return valorMaximoEdital / qtdTotalEdital;
      return 0;
    }
    return valorMaximoEdital;
  })();

  const descontoFrenteEdital =
    tetoReferenciaUnitario > 0 && calculoValido
      ? ((tetoReferenciaUnitario - calculo.precoSugerido) / tetoReferenciaUnitario) * 100
      : 0;

  // Alertas juridicos e estrategicos em tempo real
  const operacaoInterestadual = Boolean(ufOrigem && ufDestino && ufOrigem !== ufDestino);
  const acimaDoTeto = Boolean(tetoReferenciaUnitario > 0 && calculoValido && calculo.precoSugerido > tetoReferenciaUnitario);
  const limiteInexequibilidade =
    tetoReferenciaUnitario > 0
      ? tetoReferenciaUnitario * (tipoContratacao === 'OBRAS_ENGENHARIA' ? 0.75 : 0.5)
      : 0;
  const riscoInexequibilidade = Boolean(
    limiteInexequibilidade > 0 && calculoValido && calculo.precoSugerido < limiteInexequibilidade
  );
  const tetoEmpateFictoMeEpp =
    tetoReferenciaUnitario > 0 && isMeEpp && calculoValido ? Math.min(tetoReferenciaUnitario, calculo.precoSugerido * 1.05) : 0;

  const validarEntradas = (): boolean => {
    const valores = [
      custos.custoProdutoServico,
      custos.impostosPercentual,
      custos.custoOperacionalPercentual,
      custos.margemDesejadaPercentual,
      valorMaximoEdital,
      ...Object.values(custosDetalhados),
    ];
    if (valores.some((valor) => !Number.isFinite(valor) || valor < 0)) {
      toast.error('Revise a planilha: informe valores numéricos não negativos.');
      return false;
    }
    if (custos.impostosPercentual + custos.margemDesejadaPercentual >= 100) {
      toast.error('Impostos + margem não podem somar 100% ou mais.');
      return false;
    }
    if (!calculoValido) {
      toast.error('Informe um custo direto válido antes de gerar a proposta.');
      return false;
    }
    return true;
  };

  const handleGerarProposta = async () => {
    if (!noticeId) {
      toast.error('Selecione um edital salvo acima para gerar a proposta comercial automaticamente.');
      return;
    }
    if (!validarEntradas()) return;

    setGerandoProposta(true);
    try {
      const targetCompanyId =
        selectedCompany?.id && selectedCompany.id !== 'default' ? selectedCompany.id : undefined;
      const res = await propostasApi.preencherPropostaViaLex({
        noticeId,
        companyId: targetCompanyId,
        autoCreate: true,
        formacaoPreco: {
          ...custos,
          custosIndiretosDetalhados: custosDetalhados,
          custosIndiretosFixos,
          custosIndiretosValor: Number(calculo.custosIndiretosValor ?? 0),
          custoBase: custoTotalPlanilha,
          precoSugerido: calculo.precoSugerido,
          statusViabilidade: calculo.statusViabilidade,
        },
      });

      const proposalId = res.data?.data?.proposalId || res.data?.data?.proposal?.id;
      toast.success('Proposta criada automaticamente com os preços formados!');
      if (proposalId) {
        navigate(`/fornecedor/propostas/${proposalId}`);
      } else {
        navigate('/fornecedor/propostas');
      }
    } catch (err: any) {
      console.error('[PrecificacaoPage] Erro ao gerar proposta comercial:', err);
      toast.error(err?.response?.data?.message || 'Falha ao gerar proposta comercial a partir dos itens.');
    } finally {
      setGerandoProposta(false);
    }
  };

  const formatarMoeda = (val: number) =>
    new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(val || 0);

  return (
    <div className="min-h-screen bg-slate-100 font-sans text-slate-800 p-4 sm:p-8 space-y-6">
      {/* CABEÇALHO DA PÁGINA */}
      <header className="flex flex-col xl:flex-row xl:items-center xl:justify-between gap-4">
        <div>
          <div className="flex flex-wrap items-center gap-2.5">
            <span className="p-2 bg-orange-500 text-white rounded-lg shadow-md">
              <Calculator size={20} />
            </span>
            <h1 className="text-2xl font-black text-slate-900 tracking-tight">
              Precificação Estratégica & Formação de Lances
            </h1>
            <button
              type="button"
              onClick={() => setModoAutomatico((v) => !v)}
              className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-[11px] font-bold border transition cursor-pointer ${
                modoAutomatico
                  ? 'bg-emerald-50 border-emerald-300 text-emerald-800'
                  : 'bg-slate-200 border-slate-300 text-slate-700'
              }`}
            >
              {modoAutomatico ? <Sparkles size={13} /> : <SlidersHorizontal size={13} />}
              {modoAutomatico ? 'Modo Especialista Automático (Editável)' : 'Modo 100% Manual'}
            </button>
          </div>
          <p className="text-xs text-slate-500 mt-1">
            Cálculo contábil por dentro, regime tributário real da empresa, retenções na fonte (IN RFB 1.234/12) e trava jurídica da Lei nº 14.133/2021.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <div className="bg-white border border-slate-200 px-4 py-2 rounded-xl shadow-sm text-right">
            <span className="text-[10px] font-bold text-slate-400 block uppercase">Preço Mínimo sem Prejuízo</span>
            <span className="text-sm font-black text-rose-600">
              {isLoading ? <Loader2 size={16} className="animate-spin inline text-rose-600" /> : calculoValido ? formatarMoeda(calculo.precoBreakeven) : '—'}
            </span>
          </div>

          {noticeId && (
            <button
              type="button"
              id="btn-gerar-proposta-precificacao"
              onClick={handleGerarProposta}
              disabled={gerandoProposta || !calculoValido}
              className="inline-flex items-center justify-center gap-2 rounded-xl border border-emerald-600 bg-emerald-600 hover:bg-emerald-700 px-4 py-2.5 text-xs font-bold text-white transition active:scale-95 disabled:opacity-50 shadow-sm cursor-pointer"
            >
              {gerandoProposta ? (
                <>
                  <Loader2 size={14} className="animate-spin" />
                  Gerando Proposta...
                </>
              ) : (
                <>
                  <FileText size={14} />
                  Incluir Preços na Proposta
                </>
              )}
            </button>
          )}
        </div>
      </header>

      {isError && (
        <div role="alert" className="flex items-start gap-3 rounded-2xl border border-rose-300 bg-rose-50 p-4 text-rose-900">
          <AlertCircle size={18} className="mt-0.5 shrink-0" />
          <div className="flex-1 text-xs">
            <p className="font-bold">Não foi possível calcular a planilha de custos.</p>
            <p className="mt-1 text-rose-700">
              {(error as any)?.response?.data?.message || 'Verifique os valores informados e tente novamente.'}
            </p>
          </div>
          <button type="button" onClick={() => refetch()} className="rounded-lg border border-rose-400 px-3 py-1.5 font-bold hover:bg-rose-100">
            Tentar novamente
          </button>
        </div>
      )}

      {/* SELETOR DE EDITAL + RESUMO FISCAL DA EMPRESA ATIVA */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        <div className="lg:col-span-8 rounded-2xl border border-slate-200 bg-white p-4 shadow-xs">
          <EditalSelector
            label="1. Vincular edital salvo (puxa automaticamente objeto, teto do PNCP, UF e itens)"
            onSelectEdital={(ed: any) => {
              if (ed?.valorEstimado && Number(ed.valorEstimado) > 0) {
                setValorMaximoEdital(Number(Number(ed.valorEstimado).toFixed(2)));
              }
              if (ed?.id) navigate(`/fornecedor/precificacao?edital=${ed.id}`);
            }}
          />
        </div>
        <div className="lg:col-span-4 rounded-2xl border border-slate-200 bg-white p-4 shadow-xs flex flex-col justify-center">
          <div className="flex items-center gap-2 text-[11px] font-bold text-slate-500 uppercase">
            <Building2 size={14} className="text-[#081C3A]" /> Perfil Fiscal Detectado
          </div>
          <div className="mt-1 text-xs font-extrabold text-[#081C3A] truncate">
            {selectedCompany?.razaoSocial || 'Nenhuma empresa selecionada'}
          </div>
          <div className="mt-1 flex flex-wrap gap-1.5 text-[10px] font-bold">
            <span className="rounded-md bg-blue-50 text-blue-800 px-2 py-0.5">{perfilEmpresa.regimeLabel}</span>
            <span className="rounded-md bg-slate-100 text-slate-700 px-2 py-0.5">Alíquota: {perfilEmpresa.aliquotaPercentual}%</span>
            {isMeEpp && <span className="rounded-md bg-emerald-50 text-emerald-700 px-2 py-0.5">ME/EPP · Empate +5%</span>}
          </div>
        </div>
      </div>

      {/* BANNER DO EDITAL CONECTADO */}
      {editalData && (
        <div className="rounded-2xl border border-blue-200 bg-blue-50/70 p-4 shadow-xs flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <span className="rounded-lg bg-blue-600 px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-wider text-white">
                Edital Conectado
              </span>
              {isSrp && (
                <span className="rounded-lg bg-purple-100 border border-purple-300 px-2 py-0.5 text-[10px] font-bold text-purple-800">
                  Ata SRP (12 meses)
                </span>
              )}
              {editalData.isSigiloso && (
                <span className="rounded-lg bg-amber-100 border border-amber-300 px-2 py-0.5 text-[10px] font-bold text-amber-800">
                  Orçamento Sigiloso — Teto pelos Itens
                </span>
              )}
            </div>
            <h3 className="text-sm font-bold text-slate-900 mt-1 line-clamp-1">
              {editalData.notice?.objeto || editalData.notice?.object || 'Contratação Pública'}
            </h3>
            <p className="text-xs text-slate-600 mt-0.5">
              {editalData.notice?.orgao || editalData.notice?.buyerName || 'Órgão Licitante'} • {editalData.itens.length} {editalData.itens.length === 1 ? 'item' : 'itens'}
            </p>
          </div>
          <div className="text-right shrink-0">
            <span className="text-[11px] font-bold text-slate-500 uppercase block">Teto Oficial Máximo</span>
            <span className="text-lg font-black text-[#081C3A]">{formatarMoeda(editalData.valorFinal)}</span>
          </div>
        </div>
      )}

      {/* REFERÊNCIA DE PREÇOS REAIS NO GOVERNO (CATMAT / CATSER + PNCP) */}
      <div className="bg-white p-4 sm:p-5 rounded-2xl border border-slate-200 shadow-sm space-y-3">
        <div className="flex flex-col lg:flex-row lg:items-end gap-3">
          <div className="flex-1">
            <h3 className="text-sm font-bold text-slate-900">2. Referência de Mercado Real (CATMAT / CATSER & PNCP)</h3>
            <p className="text-xs text-slate-500">Consulte preços reais homologados para usar como referência de teto ou base de cotação.</p>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:flex items-center gap-2 w-full lg:w-auto">
            <input
              type="text"
              value={termoRef}
              onChange={(e) => setTermoRef(e.target.value)}
              placeholder="Termo (ex: avental, limpeza, notebook)..."
              className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-medium text-slate-800 sm:w-52"
            />
            <input
              type="text"
              value={codigoRef}
              onChange={(e) => setCodigoRef(e.target.value)}
              placeholder="Cód. CATMAT/SER"
              className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-medium text-slate-800 sm:w-32"
            />
            <select
              value={tipoRef}
              onChange={(e) => setTipoRef(e.target.value as any)}
              className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-bold text-slate-800"
            >
              <option value="TODOS">Todos</option>
              <option value="MATERIAL">CATMAT</option>
              <option value="SERVICO">CATSER</option>
            </select>
            <button
              type="button"
              onClick={() => buscarReferenciaMercado()}
              disabled={buscandoRef}
              className="rounded-lg bg-[#081C3A] px-4 py-2 text-xs font-bold text-white hover:bg-slate-800 cursor-pointer disabled:opacity-50 whitespace-nowrap"
            >
              {buscandoRef ? 'Buscando...' : 'Consultar Preços'}
            </button>
          </div>
        </div>
        {refMercado && (
          <div className="pt-3 border-t border-slate-100 space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-wrap gap-3 sm:gap-4 text-xs">
                <span><strong>Amostras:</strong> {refMercado.totalAmostras}</span>
                <span><strong>Mínimo:</strong> {formatarMoeda(refMercado.estatisticas?.minimo || 0)}</span>
                <span className="text-emerald-700"><strong>Mediana:</strong> {formatarMoeda(refMercado.estatisticas?.mediana || 0)}</span>
                <span><strong>Média:</strong> {formatarMoeda(refMercado.estatisticas?.media || 0)}</span>
                <span><strong>Máximo:</strong> {formatarMoeda(refMercado.estatisticas?.maximo || 0)}</span>
              </div>
              <div className="flex flex-wrap gap-2">
                {Number(refMercado.estatisticas?.mediana) > 0 && (
                  <button
                    type="button"
                    onClick={() => {
                      setValorMaximoEdital(Number(refMercado.estatisticas.mediana));
                      toast.success('Mediana aplicada como referência máxima do certame!');
                    }}
                    className="rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white px-3 py-1.5 text-[11px] font-bold cursor-pointer"
                  >
                    Aplicar Mediana como Teto
                  </button>
                )}
                {Number(refMercado.estatisticas?.minimo) > 0 && (
                  <button
                    type="button"
                    onClick={() => {
                      const estCusto = Number((Number(refMercado.estatisticas.minimo) * 0.72).toFixed(2));
                      setOrigemCusto('MERCADO');
                      setCustos((prev) => ({ ...prev, custoProdutoServico: estCusto }));
                      toast.success('Custo base estimado a partir do piso de mercado. Confirme com seu fornecedor!');
                    }}
                    className="rounded-lg bg-blue-600 hover:bg-blue-700 text-white px-3 py-1.5 text-[11px] font-bold cursor-pointer"
                  >
                    Usar Referência como Base de Custo
                  </button>
                )}
              </div>
            </div>
          </div>
        )}
      </div>

      {/* GRID PRINCIPAL */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* COLUNA ESQUERDA: PERGUNTAS ESTRATÉGICAS + PLANILHA */}
        <div className="lg:col-span-5 bg-white p-6 rounded-2xl border border-slate-200 shadow-sm space-y-5">
          <div className="flex items-center justify-between border-b border-slate-100 pb-3">
            <h3 className="font-bold text-slate-900 text-sm flex items-center gap-2">
              <Percent size={16} className="text-orange-500" />
              3. Perguntas Estratégicas & Custos
            </h3>
            <span className="text-xs font-extrabold text-slate-900 bg-slate-100 px-2.5 py-1 rounded-md">
              Base: {formatarMoeda(custos.custoProdutoServico)}
            </span>
          </div>

          {/* Pergunta 1: Tipo de Objeto e Postura */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-[11px] font-bold text-slate-700 mb-1">Natureza da Licitação</label>
              <select
                value={tipoContratacao}
                onChange={(e) => setTipoContratacao(e.target.value as TipoObjeto)}
                className="w-full bg-slate-50 border border-slate-200 rounded-lg px-2.5 py-2 text-xs font-bold text-slate-800"
              >
                <option value="COMERCIO_PRODUTOS">Comércio / Bens / Materiais</option>
                <option value="SERVICOS_GERAIS">Serviços Comuns (sem dedicação)</option>
                <option value="SERVICOS_ANEXO_IV">Mão de Obra Dedicada / Anexo IV</option>
                <option value="OBRAS_ENGENHARIA">Obras & Engenharia (BDI TCU)</option>
              </select>
            </div>
            <div>
              <label className="block text-[11px] font-bold text-slate-700 mb-1">UF do Órgão Licitante</label>
              <div className="flex items-center gap-1.5">
                <MapPin size={14} className="text-slate-400 shrink-0" />
                <input
                  type="text"
                  maxLength={2}
                  value={ufDestino}
                  onChange={(e) => setUfDestino(e.target.value.toUpperCase())}
                  placeholder={ufOrigem || 'SP'}
                  className="w-full bg-slate-50 border border-slate-200 rounded-lg px-2.5 py-2 text-xs font-bold text-slate-900 uppercase"
                />
              </div>
            </div>
          </div>

          {/* Postura Estrategica */}
          <div>
            <label className="block text-[11px] font-bold text-slate-700 mb-1.5">Postura Estratégica na Disputa</label>
            <div className="grid grid-cols-3 gap-2">
              {([
                { id: 'CONSERVADORA', label: 'Conservadora', sub: '18% lucro' },
                { id: 'EQUILIBRADA', label: 'Equilibrada', sub: '12% lucro' },
                { id: 'AGRESSIVA', label: 'Agressiva', sub: '7% lucro' },
              ] as const).map((p) => (
                <button
                  key={p.id}
                  type="button"
                  onClick={() => aplicarPostura(p.id)}
                  className={`rounded-xl border px-2 py-2 text-center transition cursor-pointer ${
                    postura === p.id
                      ? 'border-orange-500 bg-orange-50 text-orange-900 shadow-xs'
                      : 'border-slate-200 bg-slate-50 text-slate-600 hover:bg-slate-100'
                  }`}
                >
                  <div className="text-[11px] font-extrabold">{p.label}</div>
                  <div className="text-[10px] opacity-80">{p.sub}</div>
                </button>
              ))}
            </div>
          </div>

          {/* Custo direto do produto/serviço */}
          <div>
            <div className="flex items-center justify-between mb-1">
              <label className="block text-xs font-bold text-slate-700">Custo direto do produto/serviço (R$)</label>
              {origemCusto === 'MERCADO' && (
                <span className="text-[10px] font-bold text-amber-700 bg-amber-50 px-2 py-0.5 rounded">
                  Referência de Mercado — confirme fornecedor
                </span>
              )}
            </div>
            <input
              type="number"
              min={0}
              step="0.01"
              value={custos.custoProdutoServico}
              onChange={(e) => {
                setOrigemCusto('MANUAL');
                setCustos({ ...custos, custoProdutoServico: e.target.value === '' ? 0 : Number(e.target.value) || 0 });
              }}
              className="w-full bg-slate-50 border border-slate-200 rounded-lg px-3 py-2 text-sm font-bold text-slate-900 focus:outline-none focus:ring-2 focus:ring-orange-500"
            />
            <p className="mt-0.5 text-[10px] text-slate-400">
              Custo unitário ou total de compra/execução com seu fornecedor (sem impostos e sem margem).
            </p>
          </div>

          {/* Regime tributário + Alíquota + Margem */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className="block text-[11px] font-bold text-slate-700 mb-1">Impostos (%)</label>
              <input
                type="number"
                min={0}
                max={99}
                step="0.01"
                value={Math.round((Number(custos.impostosPercentual) || 0) * 100) / 100}
                onChange={(e) =>
                  setCustos({
                    ...custos,
                    impostosPercentual: e.target.value === '' ? 0 : Math.round((Number(e.target.value) || 0) * 100) / 100,
                  })
                }
                className="w-full bg-slate-50 border border-slate-200 rounded-lg px-3 py-2 text-sm font-bold text-slate-900"
              />
            </div>
            <div>
              <label className="block text-[11px] font-bold text-slate-700 mb-1">Logística / Rateio (%)</label>
              <input
                type="number"
                min={0}
                max={80}
                step="0.01"
                value={custos.custoOperacionalPercentual}
                onChange={(e) =>
                  setCustos({ ...custos, custoOperacionalPercentual: e.target.value === '' ? 0 : Number(e.target.value) || 0 })
                }
                className="w-full bg-slate-50 border border-slate-200 rounded-lg px-3 py-2 text-sm font-bold text-slate-900"
              />
            </div>
            <div>
              <label className="block text-[11px] font-bold text-slate-700 mb-1">Margem Alvo (%)</label>
              <input
                type="number"
                min={0}
                max={99}
                step="0.1"
                value={custos.margemDesejadaPercentual}
                onChange={(e) =>
                  setCustos({ ...custos, margemDesejadaPercentual: e.target.value === '' ? 0 : Number(e.target.value) || 0 })
                }
                className="w-full bg-slate-50 border border-slate-200 rounded-lg px-3 py-2 text-sm font-bold text-slate-900"
              />
            </div>
          </div>

          {/* Rateio Inteligente de Despesas Fixas Mensais */}
          <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3.5 space-y-2.5">
            <div>
              <p className="text-xs font-black text-slate-800">Rateio Inteligente da Estrutura Fixa (Opcional)</p>
              <p className="text-[10px] text-slate-500">
                Informe sua despesa fixa mensal e seu faturamento médio para calcular automaticamente o % justo de rateio neste contrato.
              </p>
            </div>
            <div className="grid grid-cols-2 gap-2.5">
              <div>
                <label className="block text-[10px] font-bold text-slate-600 mb-0.5">Despesa Fixa Mensal (R$)</label>
                <input
                  type="number"
                  min={0}
                  value={despesaFixaMensal || ''}
                  placeholder="Ex: 10000"
                  onChange={(e) => setDespesaFixaMensal(Number(e.target.value) || 0)}
                  className="w-full bg-white border border-slate-200 rounded-lg px-2.5 py-1.5 text-xs font-bold"
                />
              </div>
              <div>
                <label className="block text-[10px] font-bold text-slate-600 mb-0.5">Faturamento Alvo/Mês (R$)</label>
                <input
                  type="number"
                  min={0}
                  value={faturamentoMensalAlvo || ''}
                  placeholder="Ex: 100000"
                  onChange={(e) => setFaturamentoMensalAlvo(Number(e.target.value) || 0)}
                  className="w-full bg-white border border-slate-200 rounded-lg px-2.5 py-1.5 text-xs font-bold"
                />
              </div>
            </div>
          </div>

          {/* Custos extras específicos desta proposta */}
          <div className="rounded-xl border border-slate-200 bg-slate-50/60 p-3 space-y-2.5">
            <p className="text-xs font-black text-slate-800">Custos Extras Exclusivos Desta Proposta (R$)</p>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              {rotulosCustosDetalhados.map((item) => (
                <div key={item.chave}>
                  <label className="block text-[10px] font-bold text-slate-700 mb-0.5">{item.rotulo}</label>
                  <input
                    type="number"
                    min={0}
                    step="0.01"
                    value={custosDetalhados[item.chave]}
                    onChange={(e) =>
                      setCustosDetalhados({
                        ...custosDetalhados,
                        [item.chave]: e.target.value === '' ? 0 : Number(e.target.value) || 0,
                      })
                    }
                    className="w-full bg-white border border-slate-200 rounded-lg px-2.5 py-1.5 text-xs font-bold text-slate-900"
                  />
                </div>
              ))}
            </div>
          </div>

          <div className="pt-2 border-t border-slate-100">
            <label className="block text-xs font-bold text-slate-700 mb-1">Valor Máximo / Referência do Edital (R$)</label>
            <input
              type="number"
              value={valorMaximoEdital}
              onChange={(e) => setValorMaximoEdital(parseFloat(e.target.value) || 0)}
              className="w-full bg-blue-50 border border-blue-200 text-blue-900 rounded-lg px-3 py-2 text-sm font-bold focus:outline-none focus:ring-2 focus:ring-blue-500"
            />
          </div>
        </div>

        {/* COLUNA DIREITA: RESULTADO DE ESPECIALISTA, DRE E ALERTAS JURÍDICOS */}
        <div className="lg:col-span-7 space-y-5">
          {/* 3 NÚMEROS MESTRES */}
          <div className="bg-gradient-to-br from-[#0B1736] to-slate-900 text-white p-6 rounded-2xl shadow-xl grid grid-cols-1 md:grid-cols-3 gap-4 items-center relative overflow-hidden">
            {isLoading && (
              <div className="absolute inset-0 bg-slate-900/50 backdrop-blur-sm flex items-center justify-center z-10">
                <Loader2 size={32} className="animate-spin text-orange-500" />
              </div>
            )}
            <div>
              <span className="text-[10px] text-rose-300 font-bold uppercase tracking-wider block">
                1. Piso (Mínimo sem Prejuízo)
              </span>
              <div className="text-2xl font-black mt-1 text-white">
                {calculoValido ? formatarMoeda(calculo.precoBreakeven) : '—'}
              </div>
              <span className="text-[10px] text-slate-400">Limite na sala de lances</span>
            </div>

            <div className="md:border-x md:border-white/10 md:px-4">
              <span className="text-[10px] text-orange-400 font-bold uppercase tracking-wider block">
                2. Preço Inicial Estratégico
              </span>
              <div className="text-3xl font-black mt-1 text-white">
                {calculoValido ? formatarMoeda(calculo.precoSugerido) : '—'}
              </div>
              <span className="text-[10px] text-emerald-400 font-semibold">
                Margem líquida alvo: {custos.margemDesejadaPercentual}%
              </span>
            </div>

            <div className="bg-white/10 backdrop-blur-md p-3.5 rounded-xl border border-white/10 text-center">
              <span className="text-[10px] text-slate-300 font-bold uppercase block">Desconto vs. Edital</span>
              <span className={`text-xl font-extrabold ${acimaDoTeto ? 'text-rose-400' : 'text-emerald-400'}`}>
                {descontoFrenteEdital.toFixed(2)}%
              </span>
              <span className="block text-[10px] text-slate-300 mt-0.5">
                {tetoReferenciaUnitario > 0 ? (acimaDoTeto ? 'Acima do teto!' : 'Dentro do teto') : 'Sem teto informado'}
              </span>
            </div>
          </div>

          {/* ALERTAS JURÍDICOS E TRIBUTÁRIOS AUTOMÁTICOS */}
          <div className="space-y-2.5">
            {acimaDoTeto && (
              <div className="rounded-xl border border-rose-300 bg-rose-50 px-4 py-3 text-xs text-rose-900 flex items-start gap-2.5">
                <AlertTriangle size={16} className="text-rose-600 shrink-0 mt-0.5" />
                <div>
                  <strong>Risco de Desclassificação — Acima do Teto:</strong> Seu preço inicial está acima do valor máximo aceito ({formatarMoeda(tetoReferenciaUnitario)}). Reduza custo de fornecedor ou mude a postura para <em>Agressiva</em>.
                </div>
              </div>
            )}
            {riscoInexequibilidade && (
              <div className="rounded-xl border border-amber-300 bg-amber-50 px-4 py-3 text-xs text-amber-900 flex items-start gap-2.5">
                <AlertTriangle size={16} className="text-amber-600 shrink-0 mt-0.5" />
                <div>
                  <strong>Alerta de Inexequibilidade (Lei 14.133/2021, Art. 59):</strong> Preço abaixo de{' '}
                  {tipoContratacao === 'OBRAS_ENGENHARIA' ? '75%' : '50%'} do orçamento estimado ({formatarMoeda(limiteInexequibilidade)}). Tenha notas fiscais e orçamentos prontos para comprovar viabilidade na diligência do pregoeiro.
                </div>
              </div>
            )}
            {operacaoInterestadual && (
              <div className="rounded-xl border border-blue-200 bg-blue-50 px-4 py-3 text-xs text-blue-900 flex items-start gap-2.5">
                <ShieldCheck size={16} className="text-blue-600 shrink-0 mt-0.5" />
                <div>
                  <strong>Operação Interestadual ({ufOrigem} → {ufDestino}):</strong> Considere frete interestadual e eventual <strong>DIFAL</strong> no custo direto ou na alíquota antes de fechar o lance.
                </div>
              </div>
            )}
            {tetoEmpateFictoMeEpp > 0 && !acimaDoTeto && (
              <div className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-xs text-emerald-900 flex items-start gap-2.5">
                <CheckCircle2 size={16} className="text-emerald-600 shrink-0 mt-0.5" />
                <div>
                  <strong>Vantagem ME/EPP (LC 123/2006):</strong> Mesmo ficando até <strong>5% acima</strong> de uma grande empresa (até {formatarMoeda(tetoEmpateFictoMeEpp)}), você tem direito ao desempate automático no Pregão.
                </div>
              </div>
            )}
          </div>

          {/* DRE COMPLETO + MOTOR TRIBUTÁRIO & RETENÇÕES NA FONTE */}
          <div className="bg-white p-6 rounded-2xl border border-slate-200 shadow-sm space-y-4">
            <h3 className="font-bold text-slate-900 text-sm border-b border-slate-100 pb-2">
              Demonstrativo de Resultado & Fluxo Líquido na Conta (DRE)
            </h3>

            <div className="space-y-2 text-xs">
              <div className="flex justify-between py-1 border-b border-slate-50">
                <span className="text-slate-600 font-medium">Receita Bruta (Preço da Proposta)</span>
                <span className="font-bold text-slate-900">{calculoValido ? formatarMoeda(calculo.precoSugerido) : '—'}</span>
              </div>
              <div className="flex justify-between py-1 border-b border-slate-50 text-rose-600">
                <span>(-) Impostos Totais ({custos.impostosPercentual}%)</span>
                <span className="font-bold">-{calculoValido ? formatarMoeda(calculo.impostoProjetado) : '—'}</span>
              </div>
              <div className="flex justify-between py-1 border-b border-slate-50 text-slate-600">
                <span>(-) Custo Direto (Fornecedor / Execução)</span>
                <span className="font-bold">-{formatarMoeda(custos.custoProdutoServico)}</span>
              </div>
              <div className="flex justify-between py-1 border-b border-slate-50 text-slate-600">
                <span>(-) Logística / Rateio Fixo ({custos.custoOperacionalPercentual}%)</span>
                <span className="font-bold">-{formatarMoeda(custoOperacionalVal)}</span>
              </div>
              {custosIndiretosFixos > 0 && (
                <div className="flex justify-between py-1 border-b border-slate-50 text-slate-600">
                  <span>(-) Custos Extras da Proposta</span>
                  <span className="font-bold">-{formatarMoeda(custosIndiretosFixos)}</span>
                </div>
              )}
              <div className="flex justify-between py-1 border-b border-slate-50 text-slate-700 bg-slate-50 px-2 rounded-md">
                <span className="font-bold">(=) Custo Total da Planilha</span>
                <span className="font-black">{formatarMoeda(custoTotalPlanilha)}</span>
              </div>
              <div className="flex justify-between py-2 font-extrabold text-sm text-emerald-700 bg-emerald-50/70 px-2.5 rounded-lg">
                <span>(=) Lucro Líquido Real Projetado</span>
                <span>{calculoValido ? formatarMoeda(calculo.lucroProjetado) : '—'}</span>
              </div>
            </div>

            {respTributario?.retencaoNotaFiscal && (
              <div className="rounded-xl border border-slate-200 bg-slate-50 p-3.5 text-xs space-y-1.5">
                <div className="flex items-center justify-between font-bold text-[#081C3A]">
                  <span>Previsão de Retenção na Fonte (IN RFB 1.234/2012)</span>
                  <span>
                    {respTributario.retencaoNotaFiscal.dispensadoSimplesNacional
                      ? 'Dispensado (Simples/MEI)'
                      : `-${formatarMoeda(respTributario.retencaoNotaFiscal.totalRetidoFonte)}`}
                  </span>
                </div>
                <p className="text-[11px] text-slate-600">{respTributario.retencaoNotaFiscal.fundamentacaoLegal}</p>
                {respTributario.bdiCalculadoPct !== undefined && (
                  <div className="text-[11px] font-bold text-blue-800 pt-1">
                    BDI TCU Referencial (Acórdão 2622/2013): {respTributario.bdiCalculadoPct}%
                  </div>
                )}
              </div>
            )}
          </div>

          {/* AÇÕES INTEGRADAS: ASSISTENTE DE LANCES E PROPOSTA AUTOMÁTICA */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="bg-amber-50 border border-amber-200 p-4 rounded-2xl flex flex-col justify-between gap-3">
              <div className="flex items-start gap-2.5 text-xs">
                <Zap className="text-amber-600 shrink-0 mt-0.5" size={18} />
                <div>
                  <h4 className="font-bold text-amber-900">Assistente de Lances</h4>
                  <p className="text-amber-800 mt-0.5">
                    Piso seguro: <strong>{calculoValido ? formatarMoeda(calculo.precoBreakeven) : '—'}</strong>
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => {
                  try {
                    localStorage.setItem(
                      '@Expertise:piso_precificacao',
                      JSON.stringify({ breakeven: calculo.precoBreakeven, noticeId, salvoEm: new Date().toISOString() })
                    );
                  } catch {}
                  if (!calculo.precoBreakeven || calculo.precoBreakeven <= 0 || custos.custoProdutoServico <= 0) {
                    toast.error('Informe o custo direto antes de salvar o piso.');
                    return;
                  }
                  toast.success(`Piso mínimo de ${formatarMoeda(calculo.precoBreakeven)} salvo para o Assistente de Lances.`);
                }}
                className="w-full rounded-xl bg-[#0B192C] hover:bg-slate-800 text-white py-2 text-xs font-bold cursor-pointer"
              >
                Salvar Piso no Assistente
              </button>
            </div>

            <div className="bg-emerald-50 border border-emerald-200 p-4 rounded-2xl flex flex-col justify-between gap-3">
              <div className="flex items-start gap-2.5 text-xs">
                <FileText className="text-emerald-600 shrink-0 mt-0.5" size={18} />
                <div>
                  <h4 className="font-bold text-emerald-950">Proposta Oficial</h4>
                  <p className="text-emerald-800 mt-0.5">
                    Envia os valores calculados direto para sua proposta comercial.
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={handleGerarProposta}
                disabled={gerandoProposta || !calculoValido}
                className="w-full rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white py-2 text-xs font-bold cursor-pointer disabled:opacity-50"
              >
                {gerandoProposta ? 'Gerando Proposta...' : 'Incluir Preços na Proposta'}
              </button>
            </div>
          </div>
        </div>

        {/* PLANILHA IN 05/2017 EM LARGURA TOTAL (CORRIGE O CARD ESMAGADO) */}
        <div className="lg:col-span-12">
          <PlanilhaCompletaUniversalCard
            segmento={tipoContratacao === 'OBRAS_ENGENHARIA' ? 'ENGENHARIA_OBRAS' : tipoContratacao === 'COMERCIO_PRODUTOS' ? 'COMERCIO_PRODUTOS' : 'SERVICOS_MAO_DE_OBRA'}
            orgao={String((editalData as any)?.notice?.buyerName || (editalData as any)?.notice?.orgao || 'Órgão Licitante')}
            numeroEdital={String((editalData as any)?.notice?.noticeNumber || (editalData as any)?.notice?.numeroEdital || 'Edital Oficial')}
            objeto={String((editalData as any)?.notice?.object || (editalData as any)?.notice?.objeto || 'Objeto conforme Termo de Referência')}
            empresaNome={selectedCompany?.razaoSocial || 'Empresa Licitante'}
            empresaCnpj={selectedCompany?.cnpj || ''}
            valorMaximoEdital={Number((editalData as any)?.valorFinal || valorMaximoEdital || 0)}
            regimeTributario={(selectedCompany as any)?.regimeTributario}
          />
        </div>
      </div>
    </div>
  );
};
