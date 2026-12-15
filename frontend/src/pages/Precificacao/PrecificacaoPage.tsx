import EditalSelector from '@/components/EditalSelector';
import React, { useState, useEffect, useMemo } from 'react';
import { useSearchParams, useNavigate } from 'react-router-dom';
import {
  Calculator,
  Zap,
  Loader2,
  FileText,
  ShieldCheck,
  CheckCircle2,
  AlertTriangle,
  SlidersHorizontal,
  Building2,
  Search,
  Package,
  Wand2,
} from 'lucide-react';
import { useQuery } from '@tanstack/react-query';
import toast from 'react-hot-toast';
import { PlanilhaCompletaUniversalCard } from '@/components/PlanilhaCompletaUniversalCard';
import { precificacaoApi, licitacoesApi, propostasApi, catalogoApi } from '@services/api';
import { useCompany } from '@/contexts/CompanyContext';
import { resolverPerfilTributarioEmpresa } from '@/utils/propostaPrecificacao';

type PosturaEstrategica = 'CONSERVADORA' | 'EQUILIBRADA' | 'AGRESSIVA';
type TipoObjeto = 'COMERCIO_PRODUTOS' | 'SERVICOS_GERAIS' | 'SERVICOS_ANEXO_IV' | 'OBRAS_ENGENHARIA';

interface ItemPlanilha {
  idx: number;
  numero: string;
  descricao: string;
  unidade: string;
  quantidade: number;
  tetoUnitario: number;
  custoUnitario: number;
  origem: 'MANUAL' | 'ESTIMADO' | 'EDITAL';
}

function round2(v: number): number {
  return Math.round((v + Number.EPSILON) * 100) / 100;
}

function calcularItemPorDentro(custoUnit: number, impostosPct: number, estruturaPct: number, margemPct: number) {
  if (!Number.isFinite(custoUnit) || custoUnit <= 0) {
    return { precoUnit: 0, pisoUnit: 0, lucroUnit: 0, impostoUnit: 0 };
  }
  const custoComEstrutura = custoUnit * (1 + Math.max(0, estruturaPct) / 100);
  const divProposta = Math.max(0.15, 1 - (Math.max(0, impostosPct) + Math.max(0, margemPct)) / 100);
  const divPiso = Math.max(0.15, 1 - Math.max(0, impostosPct) / 100);
  const precoUnit = round2(custoComEstrutura / divProposta);
  const pisoUnit = round2(custoComEstrutura / divPiso);
  const impostoUnit = round2(precoUnit * (impostosPct / 100));
  const lucroUnit = round2(precoUnit - impostoUnit - custoComEstrutura);
  return { precoUnit, pisoUnit, lucroUnit, impostoUnit };
}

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

  const [despesaFixaMensal, setDespesaFixaMensal] = useState<number>(0);
  const [faturamentoMensalAlvo, setFaturamentoMensalAlvo] = useState<number>(0);

  const [custos, setCustos] = useState({
    custoProdutoServico: 0,
    impostosPercentual: 6.0,
    custoOperacionalPercentual: 5.0,
    margemDesejadaPercentual: 12.0,
  });

  const [itensPlanilha, setItensPlanilha] = useState<ItemPlanilha[]>([]);
  const [itemFocoIdx, setItemFocoIdx] = useState<number>(0);

  const [valorMaximoEdital, setValorMaximoEdital] = useState<number>(0);
  const [gerandoProposta, setGerandoProposta] = useState(false);
  const [termoRef, setTermoRef] = useState(() => searchParams.get('refNome') || '');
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
    const razao = String(selectedCompany?.razaoSocial || '').toUpperCase();
    if (/(?:^|[\s,])S\.?\/?A\.?(?:$|[\s,.])|SOCIEDADE\s+AN[OÔ]NIMA/.test(razao)) {
      return false;
    }
    const porte = String((selectedCompany as any)?.porte || '').toUpperCase();
    if (/DEMAIS|GRANDE|MEDIO|MÉDIO/.test(porte)) {
      return false;
    }
    const reg = String((selectedCompany as any)?.regimeTributario || '').toUpperCase();
    return porte.includes('ME') || porte.includes('EPP') || reg === 'SIMPLES_NACIONAL' || reg === 'MEI';
  }, [selectedCompany]);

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
      const pctRateio = Math.min(40, round2((despesaFixaMensal / faturamentoMensalAlvo) * 100));
      setCustos((prev) => ({ ...prev, custoOperacionalPercentual: pctRateio }));
    }
  }, [despesaFixaMensal, faturamentoMensalAlvo]);

  const aplicarPostura = (nova: PosturaEstrategica) => {
    setPostura(nova);
    const margem = nova === 'CONSERVADORA' ? 18 : nova === 'EQUILIBRADA' ? 12 : 7;
    setCustos((prev) => ({ ...prev, margemDesejadaPercentual: margem }));
  };

  const buscarReferenciaMercado = async (termoOverride?: string) => {
    const termoUso = (termoOverride ?? termoRef).trim();
    if (termoUso.length < 2) {
      toast.error('Digite ao menos 2 letras do produto ou serviço.');
      return;
    }
    setBuscandoRef(true);
    try {
      const r = await catalogoApi.referenciaMercado(termoUso, { tipo: 'TODOS' });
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
        return { notice, itens, somaItens, valorFinal };
      } catch {
        return null;
      }
    },
    enabled: Boolean(noticeId),
  });

  useEffect(() => {
    setRefMercado(null);
    setItemFocoIdx(0);
    if (!editalData?.notice) {
      setItensPlanilha([]);
      return;
    }

    const n: any = editalData.notice;
    const objTxt = String(n.objeto || n.object || '');
    const modTxt = String(n.modalidade || n.modality || '');
    const ufEd = String(n.uf || n.state || '').toUpperCase();

    if (ufEd) setUfDestino(ufEd);
    setIsSrp(/registro de pre[çc]os|\bsrp\b/i.test(`${objTxt} ${modTxt}`));
    setValorMaximoEdital(round2(editalData.valorFinal || 0));

    const objType = String(n.objectType || '').toUpperCase();
    const ehCompraProdutos =
      /aquisi[çc][ãa]o|fornecimento|compra|uniforme|vestu[áa]rio|fardamento|camisa|cal[çc]a|jaleco|blusa|equipamento|mobili[áa]rio|material|medicamento|alimento/i.test(objTxt) &&
      !/loca[çc][ãa]o de m[ãa]o de obra|terceiriza[çc][ãa]o|dedica[çc][ãa]o exclusiva|postos? de trabalho/i.test(objTxt);

    if (!ehCompraProdutos && (objType === 'OBRAS' || /\bobra\b|engenharia|reforma|pavimenta|constru[çc][ãa]o/i.test(objTxt))) {
      setTipoContratacao('OBRAS_ENGENHARIA');
      setMostrarPlanilhaPostos(true);
    } else if (!ehCompraProdutos && /limpeza|vigil[âa]ncia|conserva[çc][ãa]o|terceiriza|dedica[çc][ãa]o exclusiva|portaria/i.test(objTxt)) {
      setTipoContratacao('SERVICOS_ANEXO_IV');
      setMostrarPlanilhaPostos(true);
    } else if (!ehCompraProdutos && (objType === 'SERVICOS' || /servi[çc]o|manuten[çc][ãa]o|loca[çc][ãa]o|consultoria/i.test(objTxt))) {
      setTipoContratacao('SERVICOS_GERAIS');
      setMostrarPlanilhaPostos(false);
    } else {
      setTipoContratacao('COMERCIO_PRODUTOS');
      setMostrarPlanilhaPostos(false);
    }

    if (Array.isArray(editalData.itens) && editalData.itens.length > 0) {
      const mapeados: ItemPlanilha[] = editalData.itens.map((it: any, idx: number) => {
        const qtd = Number(it.quantidade ?? it.quantity ?? 1) || 1;
        const vUnit = Number(it.valorUnitarioEstimado ?? it.estimatedUnitValue ?? 0);
        const vTot = Number(it.valorTotal ?? it.estimatedTotalValue ?? 0);
        const tetoUnit = vUnit > 0 ? round2(vUnit) : vTot > 0 ? round2(vTot / qtd) : 0;
        const custoExistente = Number(it.custoBase ?? it.unitCost ?? 0);
        return {
          idx,
          numero: String(it.numeroItem ?? it.itemNumber ?? idx + 1),
          descricao: String(it.descricao || it.description || `Item ${idx + 1}`),
          unidade: String(it.unidade || it.unit || 'UN'),
          quantidade: qtd,
          tetoUnitario: tetoUnit,
          custoUnitario: custoExistente > 0 ? round2(custoExistente) : 0,
          origem: custoExistente > 0 ? 'EDITAL' : 'MANUAL',
        };
      });
      mapeados.sort((a, b) => a.numero.localeCompare(b.numero, 'pt-BR', { numeric: true }));
      mapeados.forEach((item, i) => { item.idx = i; });
      setItensPlanilha(mapeados);
      setTermoRef(limparTermoBusca(mapeados[0].descricao || objTxt));
    } else {
      setItensPlanilha([]);
      setTermoRef(limparTermoBusca(objTxt));
    }
  }, [editalData]);

  const preencherCustosAutomaticos = () => {
    if (itensPlanilha.length === 0) {
      if (valorMaximoEdital > 0) {
        setCustos((prev) => ({ ...prev, custoProdutoServico: round2(valorMaximoEdital * 0.65) }));
        toast.success('Custo base estimado a partir do teto. Confirme com seu fornecedor!');
      }
      return;
    }
    setItensPlanilha((prev) =>
      prev.map((it) =>
        it.custoUnitario > 0 || it.tetoUnitario <= 0
          ? it
          : { ...it, custoUnitario: round2(it.tetoUnitario * 0.65), origem: 'ESTIMADO' }
      )
    );
    toast.success('Custos estimados preenchidos! Revise cada item com o orçamento real do seu fornecedor.');
  };

  const itensCalculados = useMemo(() => {
    return itensPlanilha.map((it) => {
      const calc = calcularItemPorDentro(
        it.custoUnitario,
        custos.impostosPercentual,
        custos.custoOperacionalPercentual,
        custos.margemDesejadaPercentual
      );
      const totalItem = round2(calc.precoUnit * it.quantidade);
      const pisoTotal = round2(calc.pisoUnit * it.quantidade);
      const lucroTotal = round2(calc.lucroUnit * it.quantidade);
      const impostoTotal = round2(calc.impostoUnit * it.quantidade);
      const tetoTotal = round2(it.tetoUnitario * it.quantidade);
      const acimaTeto = it.tetoUnitario > 0 && calc.precoUnit > it.tetoUnitario;
      const limiteInex = it.tetoUnitario > 0 ? it.tetoUnitario * (tipoContratacao === 'OBRAS_ENGENHARIA' ? 0.75 : 0.5) : 0;
      const riscoInex = limiteInex > 0 && calc.precoUnit > 0 && calc.precoUnit < limiteInex;
      return {
        ...it,
        ...calc,
        totalItem,
        pisoTotal,
        lucroTotal,
        impostoTotal,
        tetoTotal,
        acimaTeto,
        riscoInex,
      };
    });
  }, [itensPlanilha, custos.impostosPercentual, custos.custoOperacionalPercentual, custos.margemDesejadaPercentual, tipoContratacao]);

  const consolidado = useMemo(() => {
    if (itensCalculados.length > 0) {
      const precificados = itensCalculados.filter((i) => i.precoUnit > 0);
      const totalProposta = round2(precificados.reduce((s, i) => s + i.totalItem, 0));
      const totalPiso = round2(precificados.reduce((s, i) => s + i.pisoTotal, 0));
      const totalLucro = round2(precificados.reduce((s, i) => s + i.lucroTotal, 0));
      const totalImpostos = round2(precificados.reduce((s, i) => s + i.impostoTotal, 0));
      const totalCusto = round2(precificados.reduce((s, i) => s + i.custoUnitario * i.quantidade, 0));
      const tetoComparavel = round2(precificados.reduce((s, i) => s + i.tetoTotal, 0));
      const descontoPct = tetoComparavel > 0 && totalProposta > 0 ? ((tetoComparavel - totalProposta) / tetoComparavel) * 100 : 0;
      return {
        modoMulti: true,
        qtdPrecificados: precificados.length,
        qtdTotal: itensCalculados.length,
        totalProposta,
        totalPiso,
        totalLucro,
        totalImpostos,
        totalCusto,
        tetoComparavel,
        descontoPct,
        temAcimaTeto: precificados.some((i) => i.acimaTeto),
        temInexequivel: precificados.some((i) => i.riscoInex),
      };
    }

    const avulso = calcularItemPorDentro(
      custos.custoProdutoServico,
      custos.impostosPercentual,
      custos.custoOperacionalPercentual,
      custos.margemDesejadaPercentual
    );
    const descontoPct = valorMaximoEdital > 0 && avulso.precoUnit > 0 ? ((valorMaximoEdital - avulso.precoUnit) / valorMaximoEdital) * 100 : 0;
    const limiteInex = valorMaximoEdital > 0 ? valorMaximoEdital * (tipoContratacao === 'OBRAS_ENGENHARIA' ? 0.75 : 0.5) : 0;
    return {
      modoMulti: false,
      qtdPrecificados: avulso.precoUnit > 0 ? 1 : 0,
      qtdTotal: 1,
      totalProposta: avulso.precoUnit,
      totalPiso: avulso.pisoUnit,
      totalLucro: avulso.lucroUnit,
      totalImpostos: avulso.impostoUnit,
      totalCusto: round2(custos.custoProdutoServico),
      tetoComparavel: valorMaximoEdital,
      descontoPct,
      temAcimaTeto: valorMaximoEdital > 0 && avulso.precoUnit > valorMaximoEdital,
      temInexequivel: limiteInex > 0 && avulso.precoUnit > 0 && avulso.precoUnit < limiteInex,
    };
  }, [itensCalculados, custos, valorMaximoEdital, tipoContratacao]);

  const { data: respTributario } = useQuery({
    queryKey: [
      'precificacao-motor-tributario',
      selectedCompany?.id,
      consolidado.totalCusto,
      custos,
      tipoContratacao,
      ufOrigem,
      ufDestino,
    ],
    queryFn: async () => {
      if (consolidado.totalCusto <= 0) return null;
      const res = await precificacaoApi.calcularMotorTributario({
        companyId: selectedCompany?.id && selectedCompany.id !== 'default' ? selectedCompany.id : undefined,
        tipoContratacao,
        regimeTributario: (selectedCompany as any)?.regimeTributario || 'SIMPLES_NACIONAL',
        anexoSimples: (selectedCompany as any)?.anexoSimples || 'ANEXO_I_COMERCIO',
        aliquotaEfetivaSimples: custos.impostosPercentual,
        custoItemBase: consolidado.totalCusto,
        custoLogisticoFrete: round2(consolidado.totalCusto * (custos.custoOperacionalPercentual / 100)),
        ufOrigem: ufOrigem || 'SP',
        ufDestinoOrgao: ufDestino || ufOrigem || 'SP',
        margemLucroDesejadaPct: custos.margemDesejadaPercentual,
        margemMinimaSegurancaPct: postura === 'AGRESSIVA' ? 3 : 5,
        valorOrcamentoEdital: consolidado.tetoComparavel > 0 ? consolidado.tetoComparavel : undefined,
      });
      return res.data?.data || null;
    },
    enabled: consolidado.totalCusto > 0,
  });

  const handleGerarProposta = async () => {
    if (!noticeId) {
      toast.error('Selecione um edital salvo acima para gerar a proposta.');
      return;
    }
    if (consolidado.totalProposta <= 0) {
      toast.error('Informe o custo de pelo menos um item (ou use o preenchimento automático) antes de gerar a proposta.');
      return;
    }
    setGerandoProposta(true);
    try {
      const targetCompanyId = selectedCompany?.id && selectedCompany.id !== 'default' ? selectedCompany.id : undefined;
      const itensParaEnviar = itensCalculados
        .filter((i) => i.precoUnit > 0)
        .map((i) => ({
          numero: i.numero,
          posicao: i.idx + 1,
          custoUnitario: i.custoUnitario,
          precoUnitarioProposto: i.precoUnit,
          precoMinimo: i.pisoUnit,
          margemLucroPercentual: custos.margemDesejadaPercentual,
        }));

      try {
        localStorage.setItem(
          '@Expertise:piso_precificacao_itens',
          JSON.stringify({
            noticeId,
            updatedAt: new Date().toISOString(),
            itens: itensParaEnviar.map((it) => ({
              numero: String(it.numero),
              pisoUnitario: it.precoMinimo,
              precoProposto: it.precoUnitarioProposto,
              custoUnitario: it.custoUnitario,
            })),
          }),
        );
      } catch {
        // ignore storage quota errors
      }

      const res = await propostasApi.preencherPropostaViaLex({
        noticeId,
        companyId: targetCompanyId,
        autoCreate: true,
        formacaoPreco: {
          itensPrecificados: itensParaEnviar,
          custoProdutoServico: consolidado.totalCusto,
          impostosPercentual: custos.impostosPercentual,
          custoOperacionalPercentual: custos.custoOperacionalPercentual,
          margemDesejadaPercentual: custos.margemDesejadaPercentual,
          precoSugerido: consolidado.totalProposta,
          statusViabilidade: consolidado.temAcimaTeto ? 'ALERTA' : 'VIAVEL',
        },
      });
      const proposalId = res.data?.data?.proposalId || res.data?.data?.proposal?.id;
      toast.success('Proposta criada com os preços exatos de cada item!');
      navigate(proposalId ? `/fornecedor/propostas/${proposalId}` : '/fornecedor/propostas');
    } catch (err: any) {
      toast.error(err?.response?.data?.message || 'Falha ao enviar preços para a proposta.');
    } finally {
      setGerandoProposta(false);
    }
  };

  const formatarMoeda = (val: number) =>
    new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(val || 0);

  const operacaoInterestadual = Boolean(ufOrigem && ufDestino && ufOrigem !== ufDestino);
  const tetoEmpateFictoMeEpp =
    consolidado.tetoComparavel > 0 && isMeEpp && consolidado.totalProposta > 0
      ? Math.min(consolidado.tetoComparavel, round2(consolidado.totalProposta * 1.05))
      : 0;

  return (
    <div className="min-h-screen bg-slate-100 font-sans text-slate-800 p-4 sm:p-6 lg:p-8 space-y-5">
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
              {modoEspecialista ? 'Voltar para Visão Simples' : 'Modo Especialista (Detalhes Fiscais)'}
            </button>
          </div>
          <p className="text-xs text-slate-500 mt-1">
            Formação exata de preços item a item com cálculo contábil por dentro, regime fiscal da sua empresa e envio automático para a proposta.
          </p>
        </div>

        {noticeId && (
          <button
            type="button"
            onClick={handleGerarProposta}
            disabled={gerandoProposta || consolidado.totalProposta <= 0}
            className="inline-flex items-center justify-center gap-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 px-5 py-2.5 text-xs font-bold text-white transition disabled:opacity-50 shadow-sm cursor-pointer shrink-0"
          >
            {gerandoProposta ? <Loader2 size={14} className="animate-spin" /> : <FileText size={14} />}
            {gerandoProposta ? 'Gerando Proposta...' : 'Incluir Preços na Proposta Oficial'}
          </button>
        )}
      </header>

      <section className="rounded-2xl border border-slate-200 bg-white p-4 sm:p-5 shadow-xs space-y-4">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-center">
          <div className="lg:col-span-8">
            <EditalSelector
              label="Passo 1 — Selecione o edital (carrega todos os itens, quantidades e tetos do PNCP)"
              onSelectEdital={(ed: any) => {
                if (ed?.id) navigate(`/fornecedor/precificacao?edital=${ed.id}`);
              }}
            />
          </div>
          <div className="lg:col-span-4 rounded-xl border border-slate-200 bg-slate-50 p-3">
            <div className="flex items-center gap-1.5 text-[10px] font-bold text-slate-500 uppercase">
              <Building2 size={13} /> Perfil Fiscal Automático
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

        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-3 border-t border-slate-100">
          <div className="flex flex-wrap items-center gap-2 text-xs">
            <span className="font-bold text-slate-700">Estratégia da Disputa:</span>
            {([
              { id: 'CONSERVADORA', label: 'Mais Lucro (18%)' },
              { id: 'EQUILIBRADA', label: 'Equilibrada (12%)' },
              { id: 'AGRESSIVA', label: 'Mais Chance (7%)' },
            ] as const).map((p) => (
              <button
                key={p.id}
                type="button"
                onClick={() => aplicarPostura(p.id)}
                className={`rounded-lg border px-3 py-1.5 text-xs font-bold transition cursor-pointer ${
                  postura === p.id
                    ? 'border-orange-500 bg-orange-50 text-orange-900'
                    : 'border-slate-200 bg-slate-50 text-slate-600 hover:bg-slate-100'
                }`}
              >
                {p.label}
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={preencherCustosAutomaticos}
            className="inline-flex items-center gap-1.5 rounded-lg bg-[#081C3A] hover:bg-slate-800 px-3.5 py-2 text-xs font-bold text-white cursor-pointer"
          >
            <Wand2 size={14} className="text-orange-400" />
            Estimar Custos Automaticamente (para simular agora)
          </button>
        </div>

        {modoEspecialista && (
          <div className="rounded-xl border border-slate-200 bg-slate-50 p-4 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-3">
            <div>
              <label className="block text-[11px] font-bold text-slate-700 mb-1">Natureza</label>
              <select
                value={tipoContratacao}
                onChange={(e) => setTipoContratacao(e.target.value as TipoObjeto)}
                className="w-full bg-white border border-slate-200 rounded-lg px-2.5 py-1.5 text-xs font-bold"
              >
                <option value="COMERCIO_PRODUTOS">Comércio / Bens</option>
                <option value="SERVICOS_GERAIS">Serviços Comuns</option>
                <option value="SERVICOS_ANEXO_IV">Mão de Obra / Anexo IV</option>
                <option value="OBRAS_ENGENHARIA">Obras & Engenharia</option>
              </select>
            </div>
            <div>
              <label className="block text-[11px] font-bold text-slate-700 mb-1">UF do Órgão</label>
              <input
                type="text"
                maxLength={2}
                value={ufDestino}
                onChange={(e) => setUfDestino(e.target.value.toUpperCase())}
                className="w-full bg-white border border-slate-200 rounded-lg px-2.5 py-1.5 text-xs font-bold uppercase"
              />
            </div>
            <div>
              <label className="block text-[11px] font-bold text-slate-700 mb-1">Impostos (%)</label>
              <input
                type="number"
                min={0}
                max={99}
                step="0.01"
                value={round2(custos.impostosPercentual)}
                onChange={(e) => setCustos({ ...custos, impostosPercentual: Number(e.target.value) || 0 })}
                className="w-full bg-white border border-slate-200 rounded-lg px-2.5 py-1.5 text-xs font-bold"
              />
            </div>
            <div>
              <label className="block text-[11px] font-bold text-slate-700 mb-1">Logística / Fixo (%)</label>
              <input
                type="number"
                min={0}
                max={80}
                step="0.01"
                value={custos.custoOperacionalPercentual}
                onChange={(e) => setCustos({ ...custos, custoOperacionalPercentual: Number(e.target.value) || 0 })}
                className="w-full bg-white border border-slate-200 rounded-lg px-2.5 py-1.5 text-xs font-bold"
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
                onChange={(e) => setCustos({ ...custos, margemDesejadaPercentual: Number(e.target.value) || 0 })}
                className="w-full bg-white border border-slate-200 rounded-lg px-2.5 py-1.5 text-xs font-bold"
              />
            </div>
            <div>
              <label className="block text-[11px] font-bold text-slate-700 mb-1">Despesa Fixa / Fat. Mês</label>
              <div className="flex gap-1">
                <input
                  type="number"
                  min={0}
                  value={despesaFixaMensal || ''}
                  placeholder="Fixa R$"
                  onChange={(e) => setDespesaFixaMensal(Number(e.target.value) || 0)}
                  className="w-1/2 bg-white border border-slate-200 rounded-lg px-2 py-1.5 text-[11px] font-bold"
                />
                <input
                  type="number"
                  min={0}
                  value={faturamentoMensalAlvo || ''}
                  placeholder="Fat. R$"
                  onChange={(e) => setFaturamentoMensalAlvo(Number(e.target.value) || 0)}
                  className="w-1/2 bg-white border border-slate-200 rounded-lg px-2 py-1.5 text-[11px] font-bold"
                />
              </div>
            </div>
          </div>
        )}
      </section>

      <section className="rounded-2xl border border-slate-200 bg-white p-4 sm:p-5 shadow-sm space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div>
            <h2 className="text-sm font-black text-[#081C3A] flex items-center gap-2">
              <Package size={16} className="text-orange-500" />
              Passo 2 — {itensCalculados.length > 0 ? `Planilha de Itens do Edital (${itensCalculados.length} itens)` : 'Simulador Avulso de Preço'}
            </h2>
            <p className="text-[11px] text-slate-500">
              {itensCalculados.length > 0
                ? 'Informe seu custo unitário em cada item (ou clique em Estimar Custos acima). Os valores de proposta, piso mínimo e lucro atualizam na hora.'
                : 'Informe o custo unitário ou total do seu produto/serviço para simular agora mesmo.'}
            </p>
          </div>
          {isSrp && (
            <span className="rounded-lg bg-purple-100 px-2.5 py-1 text-[10px] font-bold text-purple-800">
              Ata SRP (12 meses) — considere variação de custo
            </span>
          )}
        </div>

        {itensCalculados.length > 0 ? (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-slate-200 text-slate-500 bg-slate-50">
                  <th className="py-2.5 px-2.5">Item</th>
                  <th className="py-2.5 px-2.5">Qtd</th>
                  <th className="py-2.5 px-2.5">Teto Edital</th>
                  <th className="py-2.5 px-2.5 w-36">Seu Custo Unit. (R$)</th>
                  <th className="py-2.5 px-2.5">Preço Proposto</th>
                  <th className="py-2.5 px-2.5">Total do Item</th>
                  <th className="py-2.5 px-2.5">Piso Mínimo</th>
                  <th className="py-2.5 px-2.5">Lucro Livre</th>
                  <th className="py-2.5 px-2.5 text-center">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {itensCalculados.map((item) => (
                  <tr
                    key={item.idx}
                    onClick={() => {
                      setItemFocoIdx(item.idx);
                      setTermoRef(limparTermoBusca(item.descricao));
                    }}
                    className={`hover:bg-blue-50/40 cursor-pointer ${itemFocoIdx === item.idx ? 'bg-blue-50/30' : ''}`}
                  >
                    <td className="py-2.5 px-2.5 max-w-xs">
                      <div className="font-bold text-[#081C3A]">Item {item.numero}</div>
                      <div className="text-[11px] text-slate-600 line-clamp-2">{item.descricao}</div>
                    </td>
                    <td className="py-2.5 px-2.5 whitespace-nowrap font-semibold">
                      {item.quantidade} {item.unidade}
                    </td>
                    <td className="py-2.5 px-2.5 whitespace-nowrap font-bold text-slate-700">
                      {item.tetoUnitario > 0 ? formatarMoeda(item.tetoUnitario) : 'Sigiloso'}
                    </td>
                    <td className="py-2.5 px-2.5" onClick={(e) => e.stopPropagation()}>
                      <input
                        type="number"
                        min={0}
                        step="0.01"
                        value={item.custoUnitario || ''}
                        placeholder="0,00"
                        onChange={(e) => {
                          const val = e.target.value === '' ? 0 : Number(e.target.value) || 0;
                          setItensPlanilha((prev) =>
                            prev.map((p) => (p.idx === item.idx ? { ...p, custoUnitario: val, origem: 'MANUAL' } : p))
                          );
                        }}
                        className="w-28 rounded-lg border-2 border-slate-200 bg-white px-2.5 py-1.5 text-xs font-black text-slate-900 focus:border-orange-500 focus:outline-none"
                      />
                      {item.origem === 'ESTIMADO' && item.custoUnitario > 0 && (
                        <span className="block text-[9px] font-bold text-amber-700 mt-0.5">Estimado (confirme)</span>
                      )}
                    </td>
                    <td className="py-2.5 px-2.5 whitespace-nowrap font-black text-[#081C3A]">
                      {item.precoUnit > 0 ? formatarMoeda(item.precoUnit) : '—'}
                    </td>
                    <td className="py-2.5 px-2.5 whitespace-nowrap font-bold text-slate-800">
                      {item.totalItem > 0 ? formatarMoeda(item.totalItem) : '—'}
                    </td>
                    <td className="py-2.5 px-2.5 whitespace-nowrap font-semibold text-rose-700">
                      {item.pisoUnit > 0 ? formatarMoeda(item.pisoUnit) : '—'}
                    </td>
                    <td className="py-2.5 px-2.5 whitespace-nowrap font-bold text-emerald-700">
                      {item.lucroTotal > 0 ? formatarMoeda(item.lucroTotal) : '—'}
                    </td>
                    <td className="py-2.5 px-2.5 text-center whitespace-nowrap">
                      {item.precoUnit <= 0 ? (
                        <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[10px] font-bold text-slate-500">Aguardando custo</span>
                      ) : item.acimaTeto ? (
                        <span className="rounded-full bg-rose-100 px-2 py-0.5 text-[10px] font-bold text-rose-700">Acima do teto</span>
                      ) : item.riscoInex ? (
                        <span className="rounded-full bg-amber-100 px-2 py-0.5 text-[10px] font-bold text-amber-800">Risco inexequível</span>
                      ) : (
                        <span className="rounded-full bg-emerald-100 px-2 py-0.5 text-[10px] font-bold text-emerald-700">Seguro</span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">Seu Custo Direto (R$)</label>
              <input
                type="number"
                min={0}
                step="0.01"
                value={custos.custoProdutoServico || ''}
                placeholder="Ex: 50,00"
                onChange={(e) => setCustos({ ...custos, custoProdutoServico: Number(e.target.value) || 0 })}
                className="w-full bg-slate-50 border-2 border-slate-200 rounded-xl px-3.5 py-2.5 text-base font-black text-slate-900 focus:outline-none focus:border-orange-500"
              />
            </div>
            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">Teto do Edital / Referência (R$)</label>
              <input
                type="number"
                min={0}
                step="0.01"
                value={valorMaximoEdital || ''}
                placeholder="Opcional"
                onChange={(e) => setValorMaximoEdital(Number(e.target.value) || 0)}
                className="w-full bg-blue-50 border border-blue-200 rounded-xl px-3.5 py-2.5 text-base font-bold text-blue-900"
              />
            </div>
          </div>
        )}

        <div className="rounded-xl border border-slate-200 bg-slate-50 p-3 flex flex-col md:flex-row md:items-center justify-between gap-3">
          <div className="flex flex-1 items-center gap-2">
            <Search size={15} className="text-slate-500 shrink-0" />
            <input
              type="text"
              value={termoRef}
              onChange={(e) => setTermoRef(e.target.value)}
              placeholder="Pesquisar preço médio pago pelo governo no PNCP/CATMAT..."
              className="flex-1 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium"
            />
            <button
              type="button"
              onClick={() => buscarReferenciaMercado()}
              disabled={buscandoRef}
              className="rounded-lg bg-[#081C3A] px-3.5 py-1.5 text-xs font-bold text-white hover:bg-slate-800 cursor-pointer disabled:opacity-50"
            >
              {buscandoRef ? 'Buscando...' : 'Consultar Governo'}
            </button>
          </div>
          {refMercado && (
            <div className="text-xs flex flex-wrap items-center gap-3">
              <span>
                Mediana PNCP: <strong className="text-emerald-700">{formatarMoeda(refMercado.estatisticas?.mediana || 0)}</strong> ({refMercado.totalAmostras} amostras)
              </span>
            </div>
          )}
        </div>
      </section>

      <section className="bg-gradient-to-br from-[#0B1736] to-slate-900 text-white p-6 rounded-2xl shadow-xl space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="text-xs font-black uppercase tracking-wider text-orange-400">
            Passo 3 — Resumo Pronto {consolidado.modoMulti ? `(${consolidado.qtdPrecificados} de ${consolidado.qtdTotal} itens precificados)` : ''}
          </span>
          {consolidado.tetoComparavel > 0 && consolidado.totalProposta > 0 && (
            <span className={`rounded-full px-3 py-0.5 text-[11px] font-bold ${consolidado.temAcimaTeto ? 'bg-rose-500/20 text-rose-300' : 'bg-emerald-500/20 text-emerald-300'}`}>
              {consolidado.temAcimaTeto ? 'Há item acima do teto' : `Desconto médio de ${consolidado.descontoPct.toFixed(1)}% vs. edital`}
            </span>
          )}
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          <div className="rounded-xl bg-white/10 p-4 border border-white/10">
            <span className="text-[10px] font-bold text-orange-300 uppercase block">Total para Colocar na Proposta</span>
            <div className="text-2xl sm:text-3xl font-black text-white mt-1">
              {consolidado.totalProposta > 0 ? formatarMoeda(consolidado.totalProposta) : '—'}
            </div>
            <span className="text-[11px] text-slate-300 block mt-1">Soma exata dos itens precificados</span>
          </div>

          <div className="rounded-xl bg-white/5 p-4 border border-white/10">
            <span className="text-[10px] font-bold text-rose-300 uppercase block">Limite Mínimo Total (Sem Prejuízo)</span>
            <div className="text-2xl font-black text-white mt-1">
              {consolidado.totalPiso > 0 ? formatarMoeda(consolidado.totalPiso) : '—'}
            </div>
            <span className="text-[11px] text-slate-400 block mt-1">Piso seguro na sala de lances</span>
          </div>

          <div className="rounded-xl bg-emerald-500/15 p-4 border border-emerald-400/30">
            <span className="text-[10px] font-bold text-emerald-300 uppercase block">Lucro Líquido Total no Bolso</span>
            <div className="text-2xl font-black text-emerald-300 mt-1">
              {consolidado.totalLucro > 0 ? formatarMoeda(consolidado.totalLucro) : '—'}
            </div>
            <span className="text-[11px] text-emerald-200 block mt-1">Já descontando {custos.impostosPercentual}% de impostos</span>
          </div>
        </div>

        {consolidado.totalProposta > 0 && (
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 pt-3 border-t border-white/10 text-[11px]">
            <div className="rounded-lg bg-white/5 px-3 py-2">
              <span className="text-slate-400 block">Custo dos Produtos / Fornecedor</span>
              <strong className="text-white">{formatarMoeda(consolidado.totalCusto)}</strong>
            </div>
            <div className="rounded-lg bg-white/5 px-3 py-2">
              <span className="text-slate-400 block">Impostos ({custos.impostosPercentual}%)</span>
              <strong className="text-rose-300">{formatarMoeda(consolidado.totalImpostos)}</strong>
            </div>
            <div className="rounded-lg bg-white/5 px-3 py-2">
              <span className="text-slate-400 block">Estrutura e Entrega ({custos.custoOperacionalPercentual}%)</span>
              <strong className="text-slate-200">
                {formatarMoeda(Math.max(0, consolidado.totalProposta - consolidado.totalCusto - consolidado.totalImpostos - consolidado.totalLucro))}
              </strong>
            </div>
            <div className="rounded-lg bg-emerald-500/10 px-3 py-2 border border-emerald-400/20">
              <span className="text-emerald-200 block">Lucro Líquido ({custos.margemDesejadaPercentual}%)</span>
              <strong className="text-emerald-300">{formatarMoeda(consolidado.totalLucro)}</strong>
            </div>
          </div>
        )}
      </section>

      <div className="space-y-2.5">
        {consolidado.temAcimaTeto && (
          <div className="rounded-xl border border-rose-300 bg-rose-50 px-4 py-3 text-xs text-rose-900 flex items-start gap-2.5">
            <AlertTriangle size={16} className="text-rose-600 shrink-0 mt-0.5" />
            <div><strong>Atenção:</strong> Um ou mais itens ficaram acima do teto do órgão. Ajuste o custo ou escolha a estratégia <em>Mais Chance (7%)</em>.</div>
          </div>
        )}
        {consolidado.temInexequivel && (
          <div className="rounded-xl border border-amber-300 bg-amber-50 px-4 py-3 text-xs text-amber-900 flex items-start gap-2.5">
            <AlertTriangle size={16} className="text-amber-600 shrink-0 mt-0.5" />
            <div><strong>Atenção ao preço muito baixo:</strong> Há item bem abaixo do valor do edital. Guarde orçamentos do fornecedor para comprovar que você consegue entregar caso o órgão solicite.</div>
          </div>
        )}
        {operacaoInterestadual && (
          <div className="rounded-xl border border-blue-200 bg-blue-50 px-4 py-3 text-xs text-blue-900 flex items-start gap-2.5">
            <ShieldCheck size={16} className="text-blue-600 shrink-0 mt-0.5" />
            <div><strong>Entrega para outro estado ({ufOrigem} → {ufDestino}):</strong> Lembre-se de incluir o frete entre estados e eventual diferença de imposto estadual no custo.</div>
          </div>
        )}
        {tetoEmpateFictoMeEpp > 0 && !consolidado.temAcimaTeto && (
          <div className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-xs text-emerald-900 flex items-start gap-2.5">
            <CheckCircle2 size={16} className="text-emerald-600 shrink-0 mt-0.5" />
            <div><strong>Vantagem de Pequena Empresa:</strong> Se uma empresa grande ficar em 1º lugar, você ainda pode vencer cobrindo o lance mesmo estando até 5% acima (até {formatarMoeda(tetoEmpateFictoMeEpp)}).</div>
          </div>
        )}
      </div>

      {modoEspecialista && consolidado.totalProposta > 0 && (
        <div className="bg-white p-5 rounded-2xl border border-slate-200 shadow-sm space-y-2.5 text-xs">
          <h3 className="font-bold text-slate-900 text-sm border-b border-slate-100 pb-2">
            Demonstrativo Financeiro Detalhado & Retenções na Nota Fiscal
          </h3>
          <div className="flex justify-between py-1"><span>Receita Bruta Total</span><span className="font-bold">{formatarMoeda(consolidado.totalProposta)}</span></div>
          <div className="flex justify-between py-1 text-rose-600"><span>(-) Impostos ({custos.impostosPercentual}%)</span><span className="font-bold">-{formatarMoeda(consolidado.totalImpostos)}</span></div>
          <div className="flex justify-between py-1"><span>(-) Custo Direto Total</span><span className="font-bold">-{formatarMoeda(consolidado.totalCusto)}</span></div>
          <div className="flex justify-between py-2 font-extrabold text-sm text-emerald-700 bg-emerald-50 px-2.5 rounded-lg">
            <span>(=) Lucro Líquido Real</span><span>{formatarMoeda(consolidado.totalLucro)}</span>
          </div>
          {respTributario?.retencaoNotaFiscal && (
            <p className="text-[11px] text-slate-600 pt-1">{respTributario.retencaoNotaFiscal.fundamentacaoLegal}</p>
          )}
        </div>
      )}

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        <button
          type="button"
          onClick={() => {
            if (consolidado.totalPiso <= 0) {
              toast.error('Precifique pelo menos um item antes de salvar o piso.');
              return;
            }
            try {
              localStorage.setItem(
                '@Expertise:piso_precificacao',
                JSON.stringify({ breakeven: consolidado.totalPiso, noticeId, salvoEm: new Date().toISOString() })
              );
            } catch {}
            toast.success(`Limite mínimo de ${formatarMoeda(consolidado.totalPiso)} salvo na Sala de Disputa!`);
          }}
          className="flex items-center justify-center gap-2 rounded-2xl bg-[#081C3A] hover:bg-slate-800 text-white py-3.5 px-4 text-xs font-bold cursor-pointer shadow-sm"
        >
          <Zap size={16} className="text-amber-400" />
          Salvar Limite Mínimo na Sala de Disputa
        </button>

        <button
          type="button"
          onClick={handleGerarProposta}
          disabled={gerandoProposta || consolidado.totalProposta <= 0 || !noticeId}
          className="flex items-center justify-center gap-2 rounded-2xl bg-emerald-600 hover:bg-emerald-700 text-white py-3.5 px-4 text-xs font-bold cursor-pointer disabled:opacity-50 shadow-sm"
        >
          {gerandoProposta ? <Loader2 size={16} className="animate-spin" /> : <FileText size={16} />}
          {gerandoProposta ? 'Gerando Proposta...' : 'Incluir Preços na Proposta Oficial'}
        </button>
      </div>

      {(tipoContratacao === 'SERVICOS_ANEXO_IV' || tipoContratacao === 'OBRAS_ENGENHARIA' || mostrarPlanilhaPostos) && (
        <PlanilhaCompletaUniversalCard
          segmento={tipoContratacao === 'OBRAS_ENGENHARIA' ? 'ENGENHARIA_OBRAS' : 'SERVICOS_MAO_DE_OBRA'}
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
  );
};
