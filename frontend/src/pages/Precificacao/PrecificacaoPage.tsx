import EditalSelector from '@/components/EditalSelector';
import React, { useState, useEffect, useMemo } from 'react';
import { useSearchParams, useNavigate } from 'react-router-dom';
import {
  AlertCircle,
  Calculator,
  Zap,
  Loader2,
  FileText,
  ShieldCheck,
  Sparkles,
  CheckCircle2,
  AlertTriangle,
  SlidersHorizontal,
  Building2,
  MapPin,
  ChevronDown,
  ChevronUp,
  Search,
  Package,
} from 'lucide-react';
import { useQuery } from '@tanstack/react-query';
import toast from 'react-hot-toast';
import { PlanilhaCompletaUniversalCard } from '@/components/PlanilhaCompletaUniversalCard';
import { precificacaoApi, licitacoesApi, propostasApi, catalogoApi } from '@services/api';
import { useCompany } from '@/contexts/CompanyContext';
import { resolverPerfilTributarioEmpresa } from '@/utils/propostaPrecificacao';

type PosturaEstrategica = 'CONSERVADORA' | 'EQUILIBRADA' | 'AGRESSIVA';
type TipoObjeto = 'COMERCIO_PRODUTOS' | 'SERVICOS_GERAIS' | 'SERVICOS_ANEXO_IV' | 'OBRAS_ENGENHARIA';

function limparTermoBusca(texto: string): string {
  return String(texto || '')
    .replace(/[^a-zA-ZÀ-ÿ0-9\s]/g, ' ')
    .split(/\s+/)
    .filter(
      (w) =>
        w.length >= 4 &&
        !/^(para|empresa|contratacao|aquisicao|fornecimento|servicos|destinados|registro|precos|consistentes|conforme|condicoes|quantidades|exigencias)$/i.test(
          w
        )
    )
    .slice(0, 3)
    .join(' ');
}

export const PrecificacaoPage: React.FC = () => {
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();
  const { selectedCompany } = useCompany();

  const [modoEspecialista, setModoEspecialista] = useState<boolean>(false);
  const [mostrarPlanilhaPostos, setMostrarPlanilhaPostos] = useState<boolean>(false);
  const [postura, setPostura] = useState<PosturaEstrategica>('EQUILIBRADA');
  const [tipoContratacao, setTipoContratacao] = useState<TipoObjeto>('COMERCIO_PRODUTOS');
  const [isSrp, setIsSrp] = useState<boolean>(false);
  const [ufDestino, setUfDestino] = useState<string>('');
  const [origemCusto, setOrigemCusto] = useState<'MANUAL' | 'MERCADO' | 'EDITAL'>('MANUAL');
  const [itemSelecionadoIdx, setItemSelecionadoIdx] = useState<number>(-1);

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

  const rotulosCustosDetalhados: Array<{ chave: keyof typeof custosDetalhados; rotulo: string }> = [
    { chave: 'viagemEstadias', rotulo: 'Frete específico / entrega (R$)' },
    { chave: 'funcionarios', rotulo: 'Mão de obra exclusiva (R$)' },
    { chave: 'fabricacao', rotulo: 'Embalagem / produção extra (R$)' },
    { chave: 'dinheiroEmpresa', rotulo: 'Reserva de variação SRP (R$)' },
  ];

  const [valorMaximoEdital, setValorMaximoEdital] = useState<number>(0);
  const [gerandoProposta, setGerandoProposta] = useState(false);
  const [termoRef, setTermoRef] = useState(() => searchParams.get('refNome') || '');
  const codigoRef = searchParams.get('refCodigo') || '';
  const tipoRef: 'TODOS' | 'MATERIAL' | 'SERVICO' = 'TODOS';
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

  // Atualiza perfil fiscal e natureza padrao pelo CNAE da empresa
  useEffect(() => {
    if (!selectedCompany) return;
    setCustos((prev) => ({
      ...prev,
      impostosPercentual: perfilEmpresa.aliquotaPercentual,
    }));
    if (!ufDestino && selectedCompany.uf) {
      setUfDestino(String(selectedCompany.uf).toUpperCase());
    }
    if (!noticeId && selectedCompany.cnaePrincipal) {
      const div = Number(String(selectedCompany.cnaePrincipal).replace(/\D/g, '').slice(0, 2));
      if (div >= 41 && div <= 43) setTipoContratacao('OBRAS_ENGENHARIA');
      else if (div === 80 || div === 81) setTipoContratacao('SERVICOS_ANEXO_IV');
      else if ((div >= 1 && div <= 33) || (div >= 45 && div <= 47)) setTipoContratacao('COMERCIO_PRODUTOS');
      else setTipoContratacao('SERVICOS_GERAIS');
    }
  }, [selectedCompany?.id, perfilEmpresa.aliquotaPercentual, noticeId]);

  useEffect(() => {
    if (despesaFixaMensal > 0 && faturamentoMensalAlvo > 0) {
      const pctRateio = Math.min(40, Math.round((despesaFixaMensal / faturamentoMensalAlvo) * 10000) / 100);
      setCustos((prev) => ({ ...prev, custoOperacionalPercentual: pctRateio }));
    }
  }, [despesaFixaMensal, faturamentoMensalAlvo]);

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
      toast.error('Digite ao menos 2 letras do produto/serviço para consultar.');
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
      } catch {
        return null;
      }
    },
    enabled: Boolean(noticeId),
  });

  // Ao trocar de edital: limpa busca antiga e configura automaticamente itens, tipo e termo
  useEffect(() => {
    setRefMercado(null);
    setItemSelecionadoIdx(-1);
    if (!editalData?.notice) return;

    const n: any = editalData.notice;
    const objTxt = String(n.objeto || n.object || '');
    const modTxt = String(n.modalidade || n.modality || '');
    const ufEd = String(n.uf || n.state || '').toUpperCase();

    if (ufEd) setUfDestino(ufEd);
    setIsSrp(/registro de pre[çc]os|\bsrp\b/i.test(`${objTxt} ${modTxt}`));

    const objType = String(n.objectType || '').toUpperCase();
    let tipoDetectado: TipoObjeto = 'COMERCIO_PRODUTOS';
    if (objType === 'OBRAS' || /obra|engenharia|reforma|pavimenta|constru[çc][ãa]o/i.test(objTxt)) {
      tipoDetectado = 'OBRAS_ENGENHARIA';
      setMostrarPlanilhaPostos(true);
    } else if (/limpeza|vigil[âa]ncia|conserva[çc][ãa]o|terceiriza|dedica[çc][ãa]o exclusiva|portaria/i.test(objTxt)) {
      tipoDetectado = 'SERVICOS_ANEXO_IV';
      setMostrarPlanilhaPostos(true);
    } else if (objType === 'SERVICOS' || /servi[çc]o|manuten[çc][ãa]o|loca[çc][ãa]o|consultoria/i.test(objTxt)) {
      tipoDetectado = 'SERVICOS_GERAIS';
      setMostrarPlanilhaPostos(false);
    } else {
      tipoDetectado = 'COMERCIO_PRODUTOS';
      setMostrarPlanilhaPostos(false);
    }
    setTipoContratacao(tipoDetectado);

    // Se houver itens reais do PNCP, seleciona automaticamente o Item 1 para evitar confusao entre unitario e total
    if (Array.isArray(editalData.itens) && editalData.itens.length > 0) {
      const primeiro = editalData.itens[0];
      setItemSelecionadoIdx(0);
      const vUnit = Number(primeiro.valorUnitarioEstimado ?? primeiro.estimatedUnitValue ?? 0);
      const vTot = Number(primeiro.valorTotal ?? primeiro.estimatedTotalValue ?? 0);
      const qtd = Number(primeiro.quantidade ?? primeiro.quantity ?? 1) || 1;
      const tetoItem = vUnit > 0 ? vUnit : vTot > 0 ? Number((vTot / qtd).toFixed(2)) : editalData.valorFinal || 0;
      setValorMaximoEdital(tetoItem);
      const descPrimeiro = String(primeiro.descricao || primeiro.description || objTxt);
      setTermoRef(limparTermoBusca(descPrimeiro));
      const custoUnit = Number(primeiro.custoBase ?? primeiro.unitCost ?? 0);
      if (custoUnit > 0) {
        setOrigemCusto('EDITAL');
        setCustos((prev) => ({ ...prev, custoProdutoServico: custoUnit }));
      }
    } else {
      if (editalData.valorFinal > 0) setValorMaximoEdital(editalData.valorFinal);
      setTermoRef(limparTermoBusca(objTxt));
    }
  }, [editalData]);

  const itemAtual = useMemo(() => {
    if (!editalData?.itens || itemSelecionadoIdx < 0 || itemSelecionadoIdx >= editalData.itens.length) return null;
    const it = editalData.itens[itemSelecionadoIdx];
    const qtd = Number(it.quantidade ?? it.quantity ?? 1) || 1;
    const vUnit = Number(it.valorUnitarioEstimado ?? it.estimatedUnitValue ?? 0);
    const vTot = Number(it.valorTotal ?? it.estimatedTotalValue ?? 0);
    const tetoUnit = vUnit > 0 ? vUnit : vTot > 0 ? Number((vTot / qtd).toFixed(2)) : 0;
    return {
      numero: it.numeroItem ?? it.itemNumber ?? itemSelecionadoIdx + 1,
      descricao: String(it.descricao || it.description || 'Item do Edital'),
      unidade: String(it.unidade || it.unit || 'UN'),
      quantidade: qtd,
      tetoUnitario: tetoUnit,
      tetoTotal: vTot > 0 ? vTot : Number((tetoUnit * qtd).toFixed(2)),
    };
  }, [editalData, itemSelecionadoIdx]);

  const selecionarItem = (idx: number) => {
    setItemSelecionadoIdx(idx);
    setRefMercado(null);
    if (idx < 0 || !editalData?.itens?.[idx]) {
      setValorMaximoEdital(editalData?.valorFinal || 0);
      setTermoRef(limparTermoBusca(String(editalData?.notice?.objeto || editalData?.notice?.object || '')));
      return;
    }
    const it = editalData.itens[idx];
    const qtd = Number(it.quantidade ?? it.quantity ?? 1) || 1;
    const vUnit = Number(it.valorUnitarioEstimado ?? it.estimatedUnitValue ?? 0);
    const vTot = Number(it.valorTotal ?? it.estimatedTotalValue ?? 0);
    const tetoUnit = vUnit > 0 ? vUnit : vTot > 0 ? Number((vTot / qtd).toFixed(2)) : 0;
    if (tetoUnit > 0) setValorMaximoEdital(tetoUnit);
    setTermoRef(limparTermoBusca(String(it.descricao || it.description || '')));
  };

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

  const tetoReferenciaUnitario = valorMaximoEdital > 0 ? valorMaximoEdital : 0;
  const qtdMultiplicador = itemAtual ? itemAtual.quantidade : 1;
  const totalPropostaItem = calculoValido ? Number((calculo.precoSugerido * qtdMultiplicador).toFixed(2)) : 0;
  const totalLucroItem = calculoValido ? Number((calculo.lucroProjetado * qtdMultiplicador).toFixed(2)) : 0;

  const descontoFrenteEdital =
    tetoReferenciaUnitario > 0 && calculoValido
      ? ((tetoReferenciaUnitario - calculo.precoSugerido) / tetoReferenciaUnitario) * 100
      : 0;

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

  const handleGerarProposta = async () => {
    if (!noticeId) {
      toast.error('Selecione um edital salvo acima para enviar os preços para a proposta.');
      return;
    }
    if (!calculoValido) {
      toast.error('Informe quanto custa o produto/serviço antes de gerar a proposta.');
      return;
    }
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
      toast.success('Proposta criada automaticamente com seus preços!');
      navigate(proposalId ? `/fornecedor/propostas/${proposalId}` : '/fornecedor/propostas');
    } catch (err: any) {
      toast.error(err?.response?.data?.message || 'Falha ao gerar proposta comercial.');
    } finally {
      setGerandoProposta(false);
    }
  };

  const formatarMoeda = (val: number) =>
    new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(val || 0);

  return (
    <div className="min-h-screen bg-slate-100 font-sans text-slate-800 p-4 sm:p-6 lg:p-8 space-y-5">
      {/* CABEÇALHO SIMPLES E OBJETIVO */}
      <header className="flex flex-col md:flex-row md:items-center md:justify-between gap-4">
        <div>
          <div className="flex flex-wrap items-center gap-2.5">
            <span className="p-2 bg-orange-500 text-white rounded-lg shadow-md">
              <Calculator size={20} />
            </span>
            <h1 className="text-xl sm:text-2xl font-black text-slate-900 tracking-tight">
              Precificação Inteligente
            </h1>
            <button
              type="button"
              onClick={() => setModoEspecialista((v) => !v)}
              className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-[11px] font-bold border transition cursor-pointer ${
                modoEspecialista
                  ? 'bg-[#081C3A] border-[#081C3A] text-white'
                  : 'bg-white border-slate-300 text-slate-700 hover:bg-slate-50'
              }`}
            >
              <SlidersHorizontal size={13} />
              {modoEspecialista ? 'Modo Especialista Ativo (Contábil/Jurídico)' : 'Ativar Modo Especialista (DRE e Impostos)'}
            </button>
          </div>
          <p className="text-xs text-slate-500 mt-1">
            Descubra em 3 passos simples quanto cobrar na proposta, qual seu limite mínimo na disputa e quanto sobra livre no bolso.
          </p>
        </div>

        {noticeId && (
          <button
            type="button"
            onClick={handleGerarProposta}
            disabled={gerandoProposta || !calculoValido}
            className="inline-flex items-center justify-center gap-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 px-5 py-2.5 text-xs font-bold text-white transition disabled:opacity-50 shadow-sm cursor-pointer shrink-0"
          >
            {gerandoProposta ? <Loader2 size={14} className="animate-spin" /> : <FileText size={14} />}
            {gerandoProposta ? 'Gerando Proposta...' : 'Incluir Preços na Proposta'}
          </button>
        )}
      </header>

      {isError && (
        <div role="alert" className="flex items-center justify-between gap-3 rounded-2xl border border-rose-300 bg-rose-50 p-4 text-xs text-rose-900">
          <div className="flex items-center gap-2">
            <AlertCircle size={16} className="shrink-0" />
            <span>{(error as any)?.response?.data?.message || 'Não foi possível calcular. Verifique o valor informado.'}</span>
          </div>
          <button type="button" onClick={() => refetch()} className="rounded-lg border border-rose-400 px-3 py-1 font-bold">
            Tentar novamente
          </button>
        </div>
      )}

      {/* PASSO 1: ESCOLHER EDITAL + ITEM + PERFIL FISCAL */}
      <section className="rounded-2xl border border-slate-200 bg-white p-4 sm:p-5 shadow-xs space-y-4">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-center">
          <div className="lg:col-span-8">
            <EditalSelector
              label="Passo 1 — Escolha o edital para carregar os itens e o limite oficial do órgão"
              onSelectEdital={(ed: any) => {
                if (ed?.id) navigate(`/fornecedor/precificacao?edital=${ed.id}`);
              }}
            />
          </div>
          <div className="lg:col-span-4 rounded-xl border border-slate-200 bg-slate-50 p-3">
            <div className="flex items-center gap-1.5 text-[10px] font-bold text-slate-500 uppercase">
              <Building2 size={13} /> Sua Empresa (Automático)
            </div>
            <div className="text-xs font-extrabold text-[#081C3A] truncate mt-0.5">
              {selectedCompany?.razaoSocial || 'Selecione uma empresa'}
            </div>
            <div className="mt-1 flex flex-wrap gap-1.5 text-[10px] font-bold">
              <span className="rounded bg-blue-100 text-blue-800 px-2 py-0.5">{perfilEmpresa.regimeLabel}</span>
              <span className="rounded bg-slate-200 text-slate-700 px-2 py-0.5">Imposto: {custos.impostosPercentual}%</span>
              {isMeEpp && <span className="rounded bg-emerald-100 text-emerald-800 px-2 py-0.5">ME/EPP</span>}
            </div>
          </div>
        </div>

        {/* Seletor de Item Real do Edital */}
        {editalData && (
          <div className="rounded-xl border border-blue-200 bg-blue-50/60 p-3.5 space-y-3">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <span className="rounded bg-blue-600 px-2 py-0.5 text-[10px] font-bold text-white uppercase">
                    {tipoContratacao === 'COMERCIO_PRODUTOS'
                      ? 'Venda de Produtos'
                      : tipoContratacao === 'OBRAS_ENGENHARIA'
                        ? 'Obra / Engenharia'
                        : tipoContratacao === 'SERVICOS_ANEXO_IV'
                          ? 'Mão de Obra Dedicada'
                          : 'Prestação de Serviços'}
                  </span>
                  {isSrp && <span className="rounded bg-purple-100 px-2 py-0.5 text-[10px] font-bold text-purple-800">Ata SRP 12 meses</span>}
                </div>
                <p className="text-xs font-bold text-slate-900 mt-1 line-clamp-1">
                  {editalData.notice?.objeto || editalData.notice?.object}
                </p>
              </div>
              <div className="text-right shrink-0">
                <span className="text-[10px] font-bold text-slate-500 uppercase block">Teto Global do Edital</span>
                <span className="text-base font-black text-[#081C3A]">{formatarMoeda(editalData.valorFinal)}</span>
              </div>
            </div>

            {editalData.itens.length > 0 && (
              <div className="pt-2 border-t border-blue-200/70">
                <label className="flex items-center gap-1.5 text-[11px] font-bold text-blue-950 mb-1.5">
                  <Package size={13} /> Qual item do edital você está precificando agora? ({editalData.itens.length} itens carregados)
                </label>
                <select
                  value={itemSelecionadoIdx}
                  onChange={(e) => selecionarItem(Number(e.target.value))}
                  className="w-full rounded-lg border border-blue-300 bg-white px-3 py-2 text-xs font-bold text-slate-800"
                >
                  {editalData.itens.map((it: any, idx: number) => {
                    const qtd = Number(it.quantidade ?? it.quantity ?? 1) || 1;
                    const vUnit = Number(it.valorUnitarioEstimado ?? it.estimatedUnitValue ?? 0);
                    const desc = String(it.descricao || it.description || `Item ${idx + 1}`).slice(0, 90);
                    return (
                      <option key={idx} value={idx}>
                        Item {it.numeroItem ?? idx + 1}: {desc} — Qtd: {qtd} {it.unidade || 'UN'} {vUnit > 0 ? `(Teto: ${formatarMoeda(vUnit)}/un)` : ''}
                      </option>
                    );
                  })}
                  <option value={-1}>Calcular sobre o Valor Global do Edital ({formatarMoeda(editalData.valorFinal)})</option>
                </select>
              </div>
            )}
          </div>
        )}
      </section>

      {/* PASSO 2 e PASSO 3: CUSTO SIMPLES + RESULTADO CLARO */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* PASSO 2: QUANTO CUSTA PARA VOCE? */}
        <div className="lg:col-span-5 bg-white p-5 sm:p-6 rounded-2xl border border-slate-200 shadow-sm space-y-5">
          <div className="border-b border-slate-100 pb-3">
            <h2 className="text-sm font-black text-[#081C3A]">
              Passo 2 — Quanto custa para você {itemAtual ? `cada ${itemAtual.unidade}` : 'entregar'}?
            </h2>
            <p className="text-[11px] text-slate-500 mt-0.5">
              Informe quanto você paga ao fornecedor ou o custo direto de execução. O restante a Expertise calcula sozinha.
            </p>
          </div>

          {/* Custo direto + consulta de mercado integrada */}
          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <label className="text-xs font-bold text-slate-700">
                Seu Custo {itemAtual ? `por ${itemAtual.unidade}` : 'Direto'} (R$)
              </label>
              {origemCusto === 'MERCADO' && (
                <span className="text-[10px] font-bold text-amber-700 bg-amber-50 px-2 py-0.5 rounded">
                  Estimativa de mercado — confirme com fornecedor
                </span>
              )}
            </div>
            <input
              type="number"
              min={0}
              step="0.01"
              value={custos.custoProdutoServico || ''}
              placeholder="Ex: 28,50"
              onChange={(e) => {
                setOrigemCusto('MANUAL');
                setCustos({ ...custos, custoProdutoServico: e.target.value === '' ? 0 : Number(e.target.value) || 0 });
              }}
              className="w-full bg-slate-50 border-2 border-slate-200 rounded-xl px-3.5 py-2.5 text-base font-black text-slate-900 focus:outline-none focus:border-orange-500"
            />

            {/* Pesquisa rapida no governo dentro do proprio passo */}
            <div className="rounded-xl border border-slate-200 bg-slate-50 p-3 space-y-2">
              <div className="text-[11px] font-bold text-slate-700">Não tem orçamento ainda? Consulte preços reais pagos pelo governo:</div>
              <div className="flex gap-2">
                <input
                  type="text"
                  value={termoRef}
                  onChange={(e) => setTermoRef(e.target.value)}
                  placeholder="Ex: camisa polo, limpeza, notebook..."
                  className="flex-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium"
                />
                <button
                  type="button"
                  onClick={() => buscarReferenciaMercado()}
                  disabled={buscandoRef}
                  className="inline-flex items-center gap-1 rounded-lg bg-[#081C3A] px-3 py-1.5 text-xs font-bold text-white hover:bg-slate-800 cursor-pointer disabled:opacity-50"
                >
                  <Search size={12} /> {buscandoRef ? '...' : 'Buscar'}
                </button>
              </div>
              {refMercado && (
                <div className="pt-2 border-t border-slate-200 flex flex-wrap items-center justify-between gap-2 text-[11px]">
                  <span>
                    Média no governo: <strong className="text-emerald-700">{formatarMoeda(refMercado.estatisticas?.mediana || 0)}</strong> ({refMercado.totalAmostras} amostras)
                  </span>
                  {Number(refMercado.estatisticas?.minimo) > 0 && (
                    <button
                      type="button"
                      onClick={() => {
                        setOrigemCusto('MERCADO');
                        setCustos((prev) => ({
                          ...prev,
                          custoProdutoServico: Number((Number(refMercado.estatisticas.minimo) * 0.72).toFixed(2)),
                        }));
                        toast.success('Base de custo preenchida pela referência pública. Confirme com seu fornecedor!');
                      }}
                      className="rounded-lg bg-blue-600 text-white px-2.5 py-1 font-bold cursor-pointer hover:bg-blue-700"
                    >
                      Usar como base de custo
                    </button>
                  )}
                </div>
              )}
            </div>
          </div>

          {/* Objetivo na disputa (linguagem humana) */}
          <div>
            <label className="block text-xs font-bold text-slate-700 mb-1.5">Qual sua estratégia para esta licitação?</label>
            <div className="grid grid-cols-3 gap-2">
              {([
                { id: 'CONSERVADORA', label: 'Mais Lucro', sub: 'Margem 18%' },
                { id: 'EQUILIBRADA', label: 'Equilibrada', sub: 'Margem 12%' },
                { id: 'AGRESSIVA', label: 'Mais Chance', sub: 'Margem 7%' },
              ] as const).map((p) => (
                <button
                  key={p.id}
                  type="button"
                  onClick={() => aplicarPostura(p.id)}
                  className={`rounded-xl border px-2 py-2.5 text-center transition cursor-pointer ${
                    postura === p.id
                      ? 'border-orange-500 bg-orange-50 text-orange-900 shadow-xs'
                      : 'border-slate-200 bg-slate-50 text-slate-600 hover:bg-slate-100'
                  }`}
                >
                  <div className="text-xs font-extrabold">{p.label}</div>
                  <div className="text-[10px] opacity-80">{p.sub}</div>
                </button>
              ))}
            </div>
          </div>

          {/* Resumo automatico para leigo */}
          {!modoEspecialista && (
            <div className="rounded-xl bg-slate-50 border border-slate-200 p-3 text-[11px] text-slate-600 space-y-1">
              <div className="font-bold text-slate-800 flex items-center gap-1.5">
                <Sparkles size={13} className="text-emerald-600" /> Cálculo Automático Aplicado:
              </div>
              <p>
                • Impostos do seu regime: <strong>{custos.impostosPercentual}%</strong> ({perfilEmpresa.regimeLabel})
              </p>
              <p>
                • Entrega / estrutura da empresa: <strong>{custos.custoOperacionalPercentual}%</strong>
              </p>
              <button
                type="button"
                onClick={() => setModoEspecialista(true)}
                className="text-[#0070C0] font-bold hover:underline cursor-pointer pt-1"
              >
                Quer ajustar alíquotas, frete exato ou rateio? Abrir Modo Especialista →
              </button>
            </div>
          )}

          {/* CONTROLES AVANCADOS (MODO ESPECIALISTA) */}
          {modoEspecialista && (
            <div className="space-y-4 pt-3 border-t border-slate-200">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-[11px] font-bold text-slate-700 mb-1">Natureza da Contratação</label>
                  <select
                    value={tipoContratacao}
                    onChange={(e) => setTipoContratacao(e.target.value as TipoObjeto)}
                    className="w-full bg-slate-50 border border-slate-200 rounded-lg px-2.5 py-2 text-xs font-bold"
                  >
                    <option value="COMERCIO_PRODUTOS">Comércio / Indústria / Bens</option>
                    <option value="SERVICOS_GERAIS">Serviços Comuns</option>
                    <option value="SERVICOS_ANEXO_IV">Mão de Obra / Anexo IV</option>
                    <option value="OBRAS_ENGENHARIA">Obras & Engenharia (BDI)</option>
                  </select>
                </div>
                <div>
                  <label className="block text-[11px] font-bold text-slate-700 mb-1">UF do Órgão</label>
                  <div className="flex items-center gap-1.5">
                    <MapPin size={14} className="text-slate-400" />
                    <input
                      type="text"
                      maxLength={2}
                      value={ufDestino}
                      onChange={(e) => setUfDestino(e.target.value.toUpperCase())}
                      placeholder={ufOrigem || 'SP'}
                      className="w-full bg-slate-50 border border-slate-200 rounded-lg px-2.5 py-2 text-xs font-bold uppercase"
                    />
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-3 gap-2.5">
                <div>
                  <label className="block text-[10px] font-bold text-slate-700 mb-1">Impostos (%)</label>
                  <input
                    type="number"
                    min={0}
                    max={99}
                    step="0.01"
                    value={Math.round((Number(custos.impostosPercentual) || 0) * 100) / 100}
                    onChange={(e) => setCustos({ ...custos, impostosPercentual: Number(e.target.value) || 0 })}
                    className="w-full bg-slate-50 border border-slate-200 rounded-lg px-2.5 py-1.5 text-xs font-bold"
                  />
                </div>
                <div>
                  <label className="block text-[10px] font-bold text-slate-700 mb-1">Logística/Fixo (%)</label>
                  <input
                    type="number"
                    min={0}
                    max={80}
                    step="0.01"
                    value={custos.custoOperacionalPercentual}
                    onChange={(e) => setCustos({ ...custos, custoOperacionalPercentual: Number(e.target.value) || 0 })}
                    className="w-full bg-slate-50 border border-slate-200 rounded-lg px-2.5 py-1.5 text-xs font-bold"
                  />
                </div>
                <div>
                  <label className="block text-[10px] font-bold text-slate-700 mb-1">Margem (%)</label>
                  <input
                    type="number"
                    min={0}
                    max={99}
                    step="0.1"
                    value={custos.margemDesejadaPercentual}
                    onChange={(e) => setCustos({ ...custos, margemDesejadaPercentual: Number(e.target.value) || 0 })}
                    className="w-full bg-slate-50 border border-slate-200 rounded-lg px-2.5 py-1.5 text-xs font-bold"
                  />
                </div>
              </div>

              <div className="rounded-xl border border-slate-200 bg-slate-50 p-3 space-y-2">
                <p className="text-[11px] font-bold text-slate-800">Rateio de Estrutura Fixa Mensal (Opcional)</p>
                <div className="grid grid-cols-2 gap-2">
                  <input
                    type="number"
                    min={0}
                    value={despesaFixaMensal || ''}
                    placeholder="Despesa Fixa/Mês (R$)"
                    onChange={(e) => setDespesaFixaMensal(Number(e.target.value) || 0)}
                    className="w-full bg-white border border-slate-200 rounded-lg px-2.5 py-1.5 text-xs font-bold"
                  />
                  <input
                    type="number"
                    min={0}
                    value={faturamentoMensalAlvo || ''}
                    placeholder="Faturamento/Mês (R$)"
                    onChange={(e) => setFaturamentoMensalAlvo(Number(e.target.value) || 0)}
                    className="w-full bg-white border border-slate-200 rounded-lg px-2.5 py-1.5 text-xs font-bold"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-2">
                {rotulosCustosDetalhados.map((item) => (
                  <div key={item.chave}>
                    <label className="block text-[10px] font-bold text-slate-600 mb-0.5">{item.rotulo}</label>
                    <input
                      type="number"
                      min={0}
                      step="0.01"
                      value={custosDetalhados[item.chave]}
                      onChange={(e) => setCustosDetalhados({ ...custosDetalhados, [item.chave]: Number(e.target.value) || 0 })}
                      className="w-full bg-slate-50 border border-slate-200 rounded-lg px-2.5 py-1.5 text-xs font-bold"
                    />
                  </div>
                ))}
              </div>

              <div>
                <label className="block text-[11px] font-bold text-slate-700 mb-1">
                  Teto Máximo {itemAtual ? 'Unitário do Item' : 'do Edital'} (R$)
                </label>
                <input
                  type="number"
                  value={valorMaximoEdital}
                  onChange={(e) => setValorMaximoEdital(parseFloat(e.target.value) || 0)}
                  className="w-full bg-blue-50 border border-blue-200 text-blue-900 rounded-lg px-3 py-1.5 text-xs font-bold"
                />
              </div>
            </div>
          )}
        </div>

        {/* PASSO 3: SEU PREÇO PRONTO E LUCRO NO BOLSO */}
        <div className="lg:col-span-7 space-y-5">
          <div className="bg-gradient-to-br from-[#0B1736] to-slate-900 text-white p-6 rounded-2xl shadow-xl space-y-5 relative overflow-hidden">
            {isLoading && (
              <div className="absolute inset-0 bg-slate-900/50 backdrop-blur-sm flex items-center justify-center z-10">
                <Loader2 size={32} className="animate-spin text-orange-500" />
              </div>
            )}

            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-xs font-black uppercase tracking-wider text-orange-400">
                Passo 3 — Seu Preço Pronto {itemAtual ? `(Item ${itemAtual.numero} · ${itemAtual.quantidade} ${itemAtual.unidade})` : ''}
              </span>
              {tetoReferenciaUnitario > 0 && calculoValido && (
                <span className={`rounded-full px-3 py-0.5 text-[11px] font-bold ${acimaDoTeto ? 'bg-rose-500/20 text-rose-300' : 'bg-emerald-500/20 text-emerald-300'}`}>
                  {acimaDoTeto ? 'Acima do limite do órgão' : `${descontoFrenteEdital.toFixed(1)}% abaixo do teto`}
                </span>
              )}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              <div className="rounded-xl bg-white/10 p-4 border border-white/10">
                <span className="text-[10px] font-bold text-orange-300 uppercase block">Coloque na Proposta</span>
                <div className="text-2xl sm:text-3xl font-black text-white mt-1">
                  {calculoValido ? formatarMoeda(calculo.precoSugerido) : '—'}
                </div>
                <span className="text-[11px] text-slate-300 block mt-1">
                  {itemAtual && calculoValido ? `Total (${qtdMultiplicador} ${itemAtual.unidade}): ${formatarMoeda(totalPropostaItem)}` : 'Preço unitário inicial'}
                </span>
              </div>

              <div className="rounded-xl bg-white/5 p-4 border border-white/10">
                <span className="text-[10px] font-bold text-rose-300 uppercase block">Não Baixe Disso na Disputa</span>
                <div className="text-2xl font-black text-white mt-1">
                  {calculoValido ? formatarMoeda(calculo.precoBreakeven) : '—'}
                </div>
                <span className="text-[11px] text-slate-400 block mt-1">Abaixo disso dá prejuízo</span>
              </div>

              <div className="rounded-xl bg-emerald-500/15 p-4 border border-emerald-400/30">
                <span className="text-[10px] font-bold text-emerald-300 uppercase block">Sobra Livre no Bolso</span>
                <div className="text-2xl font-black text-emerald-300 mt-1">
                  {calculoValido ? formatarMoeda(calculo.lucroProjetado) : '—'}
                </div>
                <span className="text-[11px] text-emerald-200 block mt-1">
                  {itemAtual && calculoValido ? `Lucro no lote: ${formatarMoeda(totalLucroItem)}` : 'Já descontando impostos'}
                </span>
              </div>
            </div>
          </div>

          {/* ALERTAS EM PORTUGUÊS CLARO */}
          <div className="space-y-2.5">
            {acimaDoTeto && (
              <div className="rounded-xl border border-rose-300 bg-rose-50 px-4 py-3 text-xs text-rose-900 flex items-start gap-2.5">
                <AlertTriangle size={16} className="text-rose-600 shrink-0 mt-0.5" />
                <div>
                  <strong>Atenção — Passou do limite do edital ({formatarMoeda(tetoReferenciaUnitario)}):</strong>{' '}
                  Reduza o custo do fornecedor ou escolha a estratégia <em>Mais Chance</em> para não ser desclassificado.
                </div>
              </div>
            )}
            {riscoInexequibilidade && (
              <div className="rounded-xl border border-amber-300 bg-amber-50 px-4 py-3 text-xs text-amber-900 flex items-start gap-2.5">
                <AlertTriangle size={16} className="text-amber-600 shrink-0 mt-0.5" />
                <div>
                  <strong>Preço muito baixo (Lei 14.133/2021):</strong> Ficou abaixo de {tipoContratacao === 'OBRAS_ENGENHARIA' ? '75%' : '50%'} do estimado ({formatarMoeda(limiteInexequibilidade)}). O pregoeiro pode pedir nota fiscal ou orçamento para provar que você consegue entregar.
                </div>
              </div>
            )}
            {operacaoInterestadual && (
              <div className="rounded-xl border border-blue-200 bg-blue-50 px-4 py-3 text-xs text-blue-900 flex items-start gap-2.5">
                <ShieldCheck size={16} className="text-blue-600 shrink-0 mt-0.5" />
                <div>
                  <strong>Entrega fora do seu estado ({ufOrigem} → {ufDestino}):</strong> Lembre-se de incluir o frete interestadual e eventual diferença de ICMS (DIFAL) no custo.
                </div>
              </div>
            )}
            {tetoEmpateFictoMeEpp > 0 && !acimaDoTeto && (
              <div className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-xs text-emerald-900 flex items-start gap-2.5">
                <CheckCircle2 size={16} className="text-emerald-600 shrink-0 mt-0.5" />
                <div>
                  <strong>Sua vantagem de ME/EPP:</strong> Se empatar até <strong>5% acima</strong> de uma empresa grande (até {formatarMoeda(tetoEmpateFictoMeEpp)}), você tem direito de cobrir o lance e vencer.
                </div>
              </div>
            )}
          </div>

          {/* DRE COMPLETO (SEMPRE VISIVEL NO MODO ESPECIALISTA OU EXPANSIVEL NO PRATICO) */}
          {modoEspecialista && (
            <div className="bg-white p-5 rounded-2xl border border-slate-200 shadow-sm space-y-3 text-xs">
              <h3 className="font-bold text-slate-900 text-sm border-b border-slate-100 pb-2">
                Demonstrativo Contábil (DRE) & Retenções na Fonte
              </h3>
              <div className="flex justify-between py-1 border-b border-slate-50">
                <span>Receita Bruta (Proposta)</span>
                <span className="font-bold">{calculoValido ? formatarMoeda(calculo.precoSugerido) : '—'}</span>
              </div>
              <div className="flex justify-between py-1 border-b border-slate-50 text-rose-600">
                <span>(-) Impostos ({custos.impostosPercentual}%)</span>
                <span className="font-bold">-{calculoValido ? formatarMoeda(calculo.impostoProjetado) : '—'}</span>
              </div>
              <div className="flex justify-between py-1 border-b border-slate-50">
                <span>(-) Custo Direto</span>
                <span className="font-bold">-{formatarMoeda(custos.custoProdutoServico)}</span>
              </div>
              <div className="flex justify-between py-1 border-b border-slate-50">
                <span>(-) Logística / Estrutura ({custos.custoOperacionalPercentual}%)</span>
                <span className="font-bold">-{formatarMoeda(custoOperacionalVal)}</span>
              </div>
              {custosIndiretosFixos > 0 && (
                <div className="flex justify-between py-1 border-b border-slate-50">
                  <span>(-) Custos Extras</span>
                  <span className="font-bold">-{formatarMoeda(custosIndiretosFixos)}</span>
                </div>
              )}
              <div className="flex justify-between py-2 font-extrabold text-sm text-emerald-700 bg-emerald-50 px-2.5 rounded-lg">
                <span>(=) Lucro Líquido Real</span>
                <span>{calculoValido ? formatarMoeda(calculo.lucroProjetado) : '—'}</span>
              </div>
              {respTributario?.retencaoNotaFiscal && (
                <div className="rounded-xl bg-slate-50 border border-slate-200 p-3 space-y-1">
                  <div className="flex justify-between font-bold text-[#081C3A]">
                    <span>Retenção na Fonte (IN RFB 1.234/2012)</span>
                    <span>
                      {respTributario.retencaoNotaFiscal.dispensadoSimplesNacional
                        ? 'Dispensado (Simples/MEI)'
                        : `-${formatarMoeda(respTributario.retencaoNotaFiscal.totalRetidoFonte)}`}
                    </span>
                  </div>
                  <p className="text-[11px] text-slate-600">{respTributario.retencaoNotaFiscal.fundamentacaoLegal}</p>
                </div>
              )}
            </div>
          )}

          {/* BOTOES DE ACAO */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <button
              type="button"
              onClick={() => {
                if (!calculo.precoBreakeven || calculo.precoBreakeven <= 0 || custos.custoProdutoServico <= 0) {
                  toast.error('Informe seu custo primeiro antes de salvar o limite mínimo.');
                  return;
                }
                try {
                  localStorage.setItem(
                    '@Expertise:piso_precificacao',
                    JSON.stringify({ breakeven: calculo.precoBreakeven, noticeId, salvoEm: new Date().toISOString() })
                  );
                } catch {}
                toast.success(`Limite mínimo de ${formatarMoeda(calculo.precoBreakeven)} salvo na Sala de Disputa!`);
              }}
              className="flex items-center justify-center gap-2 rounded-2xl bg-[#081C3A] hover:bg-slate-800 text-white py-3.5 px-4 text-xs font-bold cursor-pointer shadow-sm"
            >
              <Zap size={16} className="text-amber-400" />
              Salvar Limite Mínimo na Sala de Disputa
            </button>

            <button
              type="button"
              onClick={handleGerarProposta}
              disabled={gerandoProposta || !calculoValido || !noticeId}
              className="flex items-center justify-center gap-2 rounded-2xl bg-emerald-600 hover:bg-emerald-700 text-white py-3.5 px-4 text-xs font-bold cursor-pointer disabled:opacity-50 shadow-sm"
            >
              {gerandoProposta ? <Loader2 size={16} className="animate-spin" /> : <FileText size={16} />}
              {gerandoProposta ? 'Gerando Proposta...' : 'Incluir Preços na Proposta Oficial'}
            </button>
          </div>
        </div>

        {/* PLANILHA DE MÃO DE OBRA / BDI CONTEXTUAL (RECOLHIDA PARA COMÉRCIO) */}
        <div className="lg:col-span-12 space-y-3">
          <button
            type="button"
            onClick={() => setMostrarPlanilhaPostos((v) => !v)}
            className="w-full flex items-center justify-between rounded-2xl border border-slate-200 bg-white px-5 py-3.5 text-xs font-bold text-[#081C3A] hover:bg-slate-50 cursor-pointer shadow-xs"
          >
            <span>
              Planilha Avançada por Posto de Trabalho / BDI (IN 05/2017 e TCU) —{' '}
              <span className="font-normal text-slate-500">
                {tipoContratacao === 'COMERCIO_PRODUTOS' ? 'Opcional para venda de produtos' : 'Recomendada para este tipo de licitação'}
              </span>
            </span>
            {mostrarPlanilhaPostos ? <ChevronUp size={16} /> : <ChevronDown size={16} />}
          </button>

          {mostrarPlanilhaPostos && (
            <PlanilhaCompletaUniversalCard
              segmento={
                tipoContratacao === 'OBRAS_ENGENHARIA'
                  ? 'ENGENHARIA_OBRAS'
                  : tipoContratacao === 'COMERCIO_PRODUTOS'
                    ? 'COMERCIO_PRODUTOS'
                    : 'SERVICOS_MAO_DE_OBRA'
              }
              orgao={String((editalData as any)?.notice?.buyerName || (editalData as any)?.notice?.orgao || 'Órgão Licitante')}
              numeroEdital={String((editalData as any)?.notice?.noticeNumber || (editalData as any)?.notice?.numeroEdital || 'Edital Oficial')}
              objeto={String((editalData as any)?.notice?.object || (editalData as any)?.notice?.objeto || 'Objeto conforme Termo de Referência')}
              empresaNome={selectedCompany?.razaoSocial || 'Empresa Licitante'}
              empresaCnpj={selectedCompany?.cnpj || ''}
              valorMaximoEdital={Number((editalData as any)?.valorFinal || valorMaximoEdital || 0)}
              regimeTributario={(selectedCompany as any)?.regimeTributario}
            />
          )}
        </div>
      </div>
    </div>
  );
};
