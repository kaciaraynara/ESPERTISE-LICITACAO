import React, { useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { Calculator, Download, Upload, Plus, Trash2, AlertTriangle, CheckCircle2, ShieldAlert, Building2, Save, FileText, Gavel } from 'lucide-react';
import toast from 'react-hot-toast';
import { useCompany } from '@/contexts/CompanyContext';
import api from '@/services/api';

type TipoObraBdi = 'EDIFICIOS' | 'RODOVIAS_FERROVIAS' | 'SANEAMENTO_REDES' | 'MANUTENCAO_PREDIAL';

interface ItemPlanilha {
  item: string;
  codigo: string;
  fonte: 'SINAPI' | 'SICRO' | 'ORSE' | 'PROPRIO';
  descricao: string;
  unidade: string;
  quantidade: number;
  custoUnitario: number;
  tipoItem: 'SERVICO_OBRA' | 'FORNECIMENTO_EQUIPAMENTO';
}

export const EngenhariaObrasPage: React.FC = () => {
  const { selectedCompany } = useCompany();
  const [searchParams, setSearchParams] = useSearchParams();
  const editalUrlId = searchParams.get('edital') || searchParams.get('editalId') || searchParams.get('noticeId') || '';
  const [dadosEditalRef, setDadosEditalRef] = useState<{ orgao: string; numeroEdital: string; objeto: string }>({ orgao: '', numeroEdital: '', objeto: '' });
  const [nomeObra, setNomeObra] = useState('Orçamento de Obra / Serviço de Engenharia');
  const [abaAtiva, setAbaAtiva] = useState<'dados' | 'bdi' | 'planilha' | 'acervo' | 'execucao' | 'lances' | 'todas'>('dados');
  const [ufObra, setUfObra] = useState<string>('');
  const [regimeDesoneracao, setRegimeDesoneracao] = useState<'DESONERADO' | 'NAO_DESONERADO'>('NAO_DESONERADO');
  const UFS_BRASIL = ['AC','AL','AP','AM','BA','CE','DF','ES','GO','MA','MT','MS','MG','PA','PB','PR','PE','PI','RJ','RN','RS','RO','RR','SC','SP','SE','TO'];
  const [tipoLicitacao, setTipoLicitacao] = useState<'PUBLICA_14133' | 'PRIVADA'>('PUBLICA_14133');
  const [regimeTributario, setRegimeTributario] = useState<'SIMPLES_NACIONAL' | 'LUCRO_PRESUMIDO' | 'LUCRO_REAL'>('LUCRO_PRESUMIDO');
  const [valorOrcadoOrgao, setValorOrcadoOrgao] = useState<string>('');
  const [valorPropostaSimulada, setValorPropostaSimulada] = useState<string>('');
  const [prazoRecebimentoDias, setPrazoRecebimentoDias] = useState<number>(30);
  const [retencaoContratualPercentual, setRetencaoContratualPercentual] = useState<number>(5);

  const [bdiObra, setBdiObra] = useState({
    tipoObra: 'EDIFICIOS' as TipoObraBdi,
    administracaoCentral: 4.0,
    seguroGarantia: 0.8,
    risco: 1.27,
    despesasFinanceiras: 1.23,
    lucro: 7.4,
    iss: 2.0,
    pis: 0.65,
    cofins: 3.0,
    cprb: 4.5,
    desonerado: false,
  });

  const [itens, setItens] = useState<ItemPlanilha[]>([
    {
      item: '1.1',
      codigo: 'SINAPI-92777',
      fonte: 'SINAPI',
      descricao: 'Execução de estrutura / serviço principal de engenharia',
      unidade: 'm2',
      quantidade: 100,
      custoUnitario: 250,
      tipoItem: 'SERVICO_OBRA',
    },
  ]);

  const [mostrarBdiDif, setMostrarBdiDif] = useState(false);
  const [bdiDiferenciado, setBdiDiferenciado] = useState({
    tipoObra: 'MERO_FORNECIMENTO' as const,
    administracaoCentral: 3.45,
    seguroGarantia: 0.48,
    risco: 0.85,
    despesasFinanceiras: 0.85,
    lucro: 5.11,
    iss: 0,
    pis: 0.65,
    cofins: 3.0,
    cprb: 4.5,
    desonerado: false,
  });
  const [resultado, setResultado] = useState<any>(null);
  const [editaisSalvos, setEditaisSalvos] = useState<Array<{ id: string; label: string }>>([]);
  const [salvandoOrcamento, setSalvandoOrcamento] = useState(false);
  const [salvoEm, setSalvoEm] = useState<string | null>(null);

  useEffect(() => {
    if (!selectedCompany?.id) return;
    api.get('/crm/oportunidades')
      .then((res) => {
        const list = res.data?.data?.oportunidades || res.data?.oportunidades || res.data?.data || [];
        if (Array.isArray(list)) {
          const mapped = list
            .map((op: any) => ({
              id: String(op.noticeId || op.editalId || op.notice?.id || ''),
              label: [op.notice?.noticeNumber || op.noticeNumber || '', op.notice?.buyerName || op.buyerName || op.titulo || 'Edital'].filter(Boolean).join(' — '),
            }))
            .filter((x) => x.id);
          const uniq = Array.from(new Map(mapped.map((m) => [m.id, m])).values());
          setEditaisSalvos(uniq);
        }
      })
      .catch(() => null);
  }, [selectedCompany?.id]);

  useEffect(() => {
    if (!selectedCompany?.id) return;
    const key = editalUrlId || 'AVULSO';
    api.get('/engenharia/orcamentos', { params: { editalId: key, companyId: selectedCompany.id } })
      .then((res) => {
        const row = res.data?.data;
        if (!row?.payload) return;
        const p = row.payload;
        if (p.nomeObra) setNomeObra(p.nomeObra);
        if (p.tipoLicitacao) setTipoLicitacao(p.tipoLicitacao);
        if (p.regimeTributario) setRegimeTributario(p.regimeTributario);
        if (p.valorOrcadoOrgao !== undefined) setValorOrcadoOrgao(String(p.valorOrcadoOrgao));
        if (p.valorPropostaSimulada !== undefined) setValorPropostaSimulada(String(p.valorPropostaSimulada));
        if (typeof p.prazoRecebimentoDias === 'number') setPrazoRecebimentoDias(p.prazoRecebimentoDias);
        if (typeof p.retencaoContratualPercentual === 'number') setRetencaoContratualPercentual(p.retencaoContratualPercentual);
        if (p.bdiObra) setBdiObra(p.bdiObra);
          if (typeof p.ufObra === 'string') setUfObra(p.ufObra);
          if (p.regimeDesoneracao === 'DESONERADO' || p.regimeDesoneracao === 'NAO_DESONERADO') setRegimeDesoneracao(p.regimeDesoneracao);
        if (p.bdiDiferenciado) setBdiDiferenciado(p.bdiDiferenciado);
        if (typeof p.mostrarBdiDif === 'boolean') setMostrarBdiDif(p.mostrarBdiDif);
        if (Array.isArray(p.itens) && p.itens.length > 0) setItens(p.itens);
        if (p.resultado) setResultado(p.resultado);
        if (row.updated_at) {
          setSalvoEm(new Date(row.updated_at).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' }));
        }
      })
      .catch(() => null);
  }, [selectedCompany?.id, editalUrlId]);

  const salvarOrcamentoServidor = async () => {
    if (!selectedCompany?.id) {
      toast.error('Selecione uma empresa para salvar o orçamento.');
      return;
    }
    setSalvandoOrcamento(true);
    try {
      const valorTotal = Number(resultado?.precoTotalComBdi || 0);
      const valOrc = Number(valorOrcadoOrgao || valorTotal || 0);
      const piso75 = valOrc > 0 ? valOrc * 0.75 : 0;
      const garantiaAdicional = Number(resultado?.termometroInexequibilidade?.garantiaAdicional || 0);
      await api.put('/engenharia/orcamentos', {
        companyId: selectedCompany.id,
        noticeId: editalUrlId || null,
        nomeObra,
        valorTotal,
        piso75,
        garantiaAdicional,
        payload: {
          nomeObra,
          tipoLicitacao,
          regimeTributario,
          valorOrcadoOrgao,
          valorPropostaSimulada,
          prazoRecebimentoDias,
          retencaoContratualPercentual,
          bdiObra,
          ufObra,
          regimeDesoneracao,
          bdiDiferenciado,
          mostrarBdiDif,
          itens,
          resultado,
        },
      });
      const hora = new Date().toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });
      setSalvoEm(hora);
      toast.success('Orçamento salvo no servidor!');
    } catch {
      toast.error('Não foi possível salvar o orçamento agora.');
    } finally {
      setSalvandoOrcamento(false);
    }
  };

  useEffect(() => {
    const emp: any = selectedCompany;
    if (!emp) return;
    const reg = emp.regimeTributario || emp.regime_tributario;
    if (reg === 'SIMPLES_NACIONAL' || reg === 'LUCRO_PRESUMIDO' || reg === 'LUCRO_REAL') {
      setRegimeTributario(reg);
    }
    const issEmp = Number(emp.aliquotaIssPadrao ?? emp.aliquota_iss_padrao);
    const desonEmp = Boolean(emp.desoneracaoFolha ?? emp.desoneracao_folha);
    setBdiObra((prev) => ({
      ...prev,
      ...(Number.isFinite(issEmp) && issEmp > 0 ? { iss: issEmp } : {}),
      desonerado: desonEmp,
    }));
  }, [selectedCompany]);
  const [calculando, setCalculando] = useState(false);
  const [exportando, setExportando] = useState(false);
  const [importando, setImportando] = useState(false);
  const [prazoMeses, setPrazoMeses] = useState<number>(6);
  const [perfilCronograma, setPerfilCronograma] = useState<'CURVA_S' | 'LINEAR'>('CURVA_S');
  const [cronograma, setCronograma] = useState<any>(null);
  const [permitirSomatorioAcervo, setPermitirSomatorioAcervo] = useState(true);
  const [acervos, setAcervos] = useState<any[]>([
    { tipo: 'CAO_EMPRESA', numeroRegistro: 'CAO-001', responsavelOuEmpresa: '', servico: 'Estrutura de concreto armado', unidade: 'm3', quantidadeAtestada: 150 },
  ]);
  const [exigenciasAcervo, setExigenciasAcervo] = useState<any[]>([
    { servico: 'Estrutura de concreto armado', unidade: 'm3', quantidadeTotalObra: 300, quantidadeExigida: 150, valorParcelaObra: 120000 },
  ]);
  const [resultadoAcervo, setResultadoAcervo] = useState<any>(null);
  const [tipoIntervencao, setTipoIntervencao] = useState<'OBRA_NOVA' | 'REFORMA'>('OBRA_NOVA');
  const [dataBaseOrcamento, setDataBaseOrcamento] = useState('2026-01-15');
  const [indiceReajuste, setIndiceReajuste] = useState<number>(4.5);
  const [medicoes, setMedicoes] = useState<any[]>([{ numero: 1, dataMedicao: '2026-11-30', valorMedidoBruto: 0, observacao: 'Medição 01' }]);
  const [aditivos, setAditivos] = useState<any[]>([]);
  const [resultadoPosObra, setResultadoPosObra] = useState<any>(null);
  const [modoArredondamento, setModoArredondamento] = useState<'ROUND' | 'TRUNC'>('ROUND');
  const [postosMo, setPostosMo] = useState<any[]>([
    { cargo: 'Servente / Ajudante de Obra', cbo: '7170-20', quantidadeFuncionarios: 4, escala: '44h semanais', salarioBase: 1650, adicionalPericulosidadePct: 0, adicionalInsalubridadePct: 20, valeTransporteDia: 10, valeAlimentacaoDia: 26, uniformesEpisMes: 75, materiaisEquipamentosMes: 120 },
  ]);
  const [resultadoMo, setResultadoMo] = useState<any>(null);

  useEffect(() => {
    if (!editalUrlId) return;
    let cancel = false;
    api.get(`/notices/${encodeURIComponent(editalUrlId)}`)
      .then((resp) => {
        if (cancel) return;
        const n = resp.data?.data || resp.data;
        if (!n) return;
        const orgao = n.buyerName || n.agency || n.orgaoNome || n.orgao || n.agencyName || 'Órgão Licitante';
        const num = n.numeroEdital || n.noticeNumber || '';
        setDadosEditalRef({ orgao, numeroEdital: num, objeto: n.objeto || n.object || '' });
        if (num || orgao) setNomeObra(`${num ? `Edital ${num} — ` : ''}${orgao}`);
        const valEst = Number(n.valorEstimado ?? n.estimatedValue ?? 0);
        if (valEst > 0) setValorOrcadoOrgao(String(valEst));
        const itensTr = Array.isArray(n.items) ? n.items : [];
        if (itensTr.length > 0) {
          const mapeados = itensTr.slice(0, 120).map((it: any, idx: number) => ({
            item: String(it.itemNumber || it.numeroItem || idx + 1),
            codigo: String(it.codigo || it.catmatCatser || 'TR'),
            fonte: 'PROPRIO' as const,
            descricao: String(it.description || it.descricao || 'Item do Termo de Referência'),
            unidade: String(it.unit || it.unidade || 'un'),
            quantidade: Number(it.quantity ?? it.quantidade ?? 1) || 1,
            custoUnitario: Number(it.unitValue ?? it.valorUnitarioEstimado ?? 0) || 0,
            tipoItem: /equipamento|gerador|elevador|transformador|chiller|ar condicionado/i.test(String(it.description || it.descricao || ''))
              ? ('FORNECIMENTO_EQUIPAMENTO' as const)
              : ('SERVICO_OBRA' as const),
          })).filter((x: any) => x.custoUnitario > 0);
          if (mapeados.length > 0) {
            setItens(mapeados);
          } else if (valEst > 0) {
            setItens([{
              item: '1.1',
              codigo: num || 'TR',
              fonte: 'PROPRIO',
              descricao: String(n.objeto || n.object || 'Objeto global conforme Termo de Referência'),
              unidade: 'vb',
              quantidade: 1,
              custoUnitario: Math.round((valEst / 1.2212) * 100) / 100,
              tipoItem: 'SERVICO_OBRA',
            }]);
          }
        }
        toast.success('Dados do Termo de Referência importados automaticamente!');
      })
      .catch(() => {});
    return () => { cancel = true; };
  }, [editalUrlId]);

  const adicionarItem = () => {
    setItens((prev) => [
      ...prev,
      {
        item: `${prev.length + 1}.1`,
        codigo: '',
        fonte: 'SINAPI',
        descricao: '',
        unidade: 'un',
        quantidade: 1,
        custoUnitario: 0,
        tipoItem: 'SERVICO_OBRA',
      },
    ]);
  };

  const removerItem = (idx: number) => {
    if (itens.length <= 1) return;
    setItens((prev) => prev.filter((_, i) => i !== idx));
  };

  const atualizarItem = (idx: number, campo: keyof ItemPlanilha, valor: any) => {
    setItens((prev) => prev.map((it, i) => (i === idx ? { ...it, [campo]: valor } : it)));
  };

  const montarPayload = () => ({
    empresaNome: selectedCompany?.razaoSocial || 'Empresa Proponente',
    empresaCnpj: selectedCompany?.cnpj || '',
    empresaEndereco: [selectedCompany?.municipio, selectedCompany?.uf].filter(Boolean).join('/'),
    orgao: dadosEditalRef.orgao || 'Órgão Licitante',
    numeroEdital: dadosEditalRef.numeroEdital || nomeObra,
    objeto: dadosEditalRef.objeto || nomeObra,
    nomeObra,
    tipoLicitacao,
    regimeTributario,
    valorOrcadoOrgao: valorOrcadoOrgao ? Number(valorOrcadoOrgao) : undefined,
    valorPropostaSimulada: valorPropostaSimulada ? Number(valorPropostaSimulada) : undefined,
    prazoRecebimentoDias,
    retencaoContratualPercentual,
    bdiObra,
    bdiDiferenciado,
    prazoMeses,
    perfilCronograma,
    itens,
  });

  const calcularOrcamento = async () => {
    setCalculando(true);
    try {
      const resp = await api.post('/engenharia/simular', montarPayload());
      const simRes = resp.data?.data || null;
      setResultado(simRes);
      if (simRes) {
        const cronRes = await api.post('/engenharia/cronograma', {
          custoDiretoTotal: simRes.custoDiretoTotal,
          precoTotalComBdi: simRes.precoTotalComBdi,
          prazoMeses,
          perfil: perfilCronograma,
          prazoRecebimentoDias,
          retencaoContratualPercentual: tipoLicitacao === 'PRIVADA' ? retencaoContratualPercentual : 0,
        });
        setCronograma(cronRes.data?.data || null);
      }
      toast.success('Orçamento, BDI TCU e Curva ABC calculados com precisão!');
    } catch (err: any) {
      toast.error(err?.response?.data?.message || 'Erro ao calcular orçamento.');
    } finally {
      setCalculando(false);
    }
  };

  const importarExcel = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setImportando(true);
    try {
      const base64 = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result || ''));
        reader.onerror = () => reject(new Error('Falha ao ler arquivo local.'));
        reader.readAsDataURL(file);
      });
      const resp = await api.post('/engenharia/importar-xlsx', { fileBase64: base64, filename: file.name });
      const dados = resp.data?.data;
      if (Array.isArray(dados?.itens) && dados.itens.length > 0) {
        setItens(dados.itens);
        toast.success(`${dados.itens.length} itens importados da aba "${dados.abaUtilizada}"!`);
        const simResp = await api.post('/engenharia/simular', { ...montarPayload(), itens: dados.itens });
        setResultado(simResp.data?.data || null);
      }
    } catch (err: any) {
      toast.error(err?.response?.data?.message || 'Não foi possível importar a planilha .xlsx.');
    } finally {
      setImportando(false);
    }
  };

  const validarAcervo = async () => {
    try {
      const refVal = Number(valorOrcadoOrgao) || resultado?.precoTotalComBdi || 0;
      const resp = await api.post('/engenharia/validar-acervo', {
        valorEstimadoObra: refVal,
        permitirSomatorio: permitirSomatorioAcervo,
        acervos,
        exigencias: exigenciasAcervo,
      });
      setResultadoAcervo(resp.data?.data || null);
      toast.success('Acervo técnico (CAT/CAO) cruzado com as exigências do edital!');
    } catch {
      toast.error('Erro ao validar acervo técnico.');
    }
  };

  const calcularPosObra = async () => {
    try {
      const contratoVal = resultado?.precoTotalComBdi || Number(valorOrcadoOrgao) || 0;
      const resp = await api.post('/engenharia/medicao-aditivos', {
        valorContratoInicial: contratoVal,
        tipoIntervencao,
        dataBaseOrcamento,
        indiceReajustePercentual: indiceReajuste,
        retencaoContratualPercentual: tipoLicitacao === 'PRIVADA' ? retencaoContratualPercentual : 0,
        medicoes,
        aditivos,
      });
      setResultadoPosObra(resp.data?.data || null);
      toast.success('Boletins de medição, saldo de aditivos e reajuste atualizados!');
    } catch {
      toast.error('Erro ao calcular medições e aditivos.');
    }
  };

  const montarPayloadMo = () => ({
    segmento: 'ENGENHARIA_OBRAS',
    modoArredondamento,
    orgao: dadosEditalRef.orgao || nomeObra,
    numeroEdital: dadosEditalRef.numeroEdital || 'Edital Oficial',
    objeto: dadosEditalRef.objeto || nomeObra,
    empresaNome: selectedCompany?.razaoSocial || 'Empresa Licitante',
    empresaCnpj: selectedCompany?.cnpj || '',
    valorMaximoEdital: Number(valorOrcadoOrgao) || resultado?.precoTotalComBdi || 0,
    prazoMeses,
    postos: postosMo,
    citl: {
      administracaoCentralPct: bdiObra.administracaoCentral,
      lucroDesejadoPct: bdiObra.lucro,
      lucroMinimoPct: 3,
      issPct: bdiObra.iss,
      pisPct: bdiObra.pis,
      cofinsPct: bdiObra.cofins,
      cprbPct: bdiObra.cprb,
      desonerado: bdiObra.desonerado,
    },
  });

  const simularPlanilhaMo = async () => {
    try {
      const resp = await api.post('/engenharia/planilha-completa/simular', montarPayloadMo());
      setResultadoMo(resp.data?.data || null);
      toast.success('Composição completa (Módulos 1–6) e estratégia de lances calculadas!');
    } catch {
      toast.error('Erro ao calcular composição de mão de obra.');
    }
  };

  const baixarPlanilhaMoXlsx = async () => {
    try {
      const resp = await api.post('/engenharia/planilha-completa/exportar-xlsx', montarPayloadMo(), { responseType: 'blob' });
      const url = window.URL.createObjectURL(new Blob([resp.data]));
      const link = document.createElement('a');
      link.href = url;
      link.download = 'Planilha_Completa_Modulos_1a6.xlsx';
      document.body.appendChild(link);
      link.click();
      link.remove();
      window.URL.revokeObjectURL(url);
      toast.success('Planilha Completa (.xlsx) exportada!');
    } catch {
      toast.error('Não foi possível exportar a planilha completa.');
    }
  };

  const exportarExcel = async () => {
    setExportando(true);
    try {
      const resp = await api.post('/engenharia/exportar-xlsx', montarPayload(), { responseType: 'blob' });
      const url = window.URL.createObjectURL(new Blob([resp.data]));
      const link = document.createElement('a');
      link.href = url;
      link.download = `${nomeObra.replace(/[^a-zA-Z0-9_-]+/g, '_')}.xlsx`;
      document.body.appendChild(link);
      link.click();
      link.remove();
      window.URL.revokeObjectURL(url);
      toast.success('Planilha Excel com fórmulas exportada!');
    } catch {
      toast.error('Não foi possível exportar a planilha Excel.');
    } finally {
      setExportando(false);
    }
  };

  const fmt = (v: number) => Number(v || 0).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });

  return (
    <div className="mx-auto max-w-7xl space-y-6 p-6 md:p-8 font-sans">
      <div className="bg-white rounded-3xl border border-slate-200 p-6 shadow-sm flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <span className="p-3 bg-slate-900 text-white rounded-2xl">
            <Building2 size={24} />
          </span>
          <div>
            <h1 className="text-xl md:text-2xl font-bold text-slate-900">Orçamento e Precificação de Obras</h1>
            <p className="text-sm text-slate-600">
              {selectedCompany?.razaoSocial || 'Sua empresa'} • Monte seus custos, veja sua margem real e descubra o valor seguro para disputar
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            onClick={salvarOrcamentoServidor}
            disabled={salvandoOrcamento}
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-emerald-600 text-white font-semibold hover:bg-emerald-700 disabled:opacity-60"
          >
            <Save size={18} />
            {salvandoOrcamento ? 'Salvando...' : salvoEm ? `Salvar (salvo ${salvoEm})` : 'Salvar Orçamento'}
          </button>
          <Link
            to={editalUrlId ? `/fornecedor/propostas/criar?edital=${encodeURIComponent(editalUrlId)}` : '/fornecedor/propostas/criar'}
            className="inline-flex items-center gap-2 px-3.5 py-2.5 rounded-xl border border-slate-300 bg-white text-slate-800 font-semibold hover:bg-slate-50"
          >
            <FileText size={16} />
            Gerar Proposta
          </Link>
          <Link
            to="/fornecedor/robo-lances"
            className="inline-flex items-center gap-2 px-3.5 py-2.5 rounded-xl border border-slate-300 bg-white text-slate-800 font-semibold hover:bg-slate-50"
          >
            <Gavel size={16} />
            Sala de Disputa
          </Link>
          <button
            onClick={calcularOrcamento}
            disabled={calculando}
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-orange-600 text-white font-semibold hover:bg-orange-700 disabled:opacity-60"
          >
            <Calculator size={18} />
            {calculando ? 'Calculando...' : 'Calcular orçamento'}
          </button>
          <button
            onClick={exportarExcel}
            disabled={exportando}
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-slate-900 text-white font-semibold hover:bg-slate-800 disabled:opacity-60"
          >
            <Download size={18} />
            {exportando ? 'Exportando...' : 'Baixar Excel'}
          </button>
        </div>
      </div>

      {/* SELETOR DE EDITAL SALVO (VÍNCULO REAL COM O SERVIDOR) */}
      <div className="rounded-2xl border border-slate-200 bg-white p-4 flex flex-col sm:flex-row sm:items-center gap-3 shadow-sm">
        <label className="text-xs font-bold uppercase tracking-wide text-slate-600 whitespace-nowrap">
          Edital vinculado:
        </label>
        <select
          value={editalUrlId}
          onChange={(e) => {
            const val = e.target.value;
            if (val) setSearchParams({ edital: val });
            else setSearchParams({});
          }}
          className="flex-1 rounded-xl border border-slate-300 bg-slate-50 px-3 py-2 text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-orange-500"
        >
          <option value="">Orçamento avulso (salvo automaticamente por empresa)</option>
          {editaisSalvos.map((ed) => (
            <option key={ed.id} value={ed.id}>{ed.label}</option>
          ))}
        </select>
        {salvoEm && (
          <span className="text-xs font-semibold text-emerald-700 whitespace-nowrap">
            Gravado no banco às {salvoEm}
          </span>
        )}
      </div>

      {/* NAVEGAÇÃO POR 6 ABAS LIMPAS */}
      <div className="flex flex-wrap items-center gap-2 bg-white border border-slate-200 rounded-2xl p-2">
        {[
          { id: 'dados', label: '1. Qual é a obra' },
          { id: 'bdi', label: '2. Impostos e lucro' },
          { id: 'planilha', label: '3. Custos da obra' },
          { id: 'acervo', label: '4. Obras já feitas' },
          { id: 'execucao', label: '5. Depois de ganhar' },
          { id: 'lances', label: '6. Equipe e lances' },
          { id: 'todas', label: 'Ver Tudo' },
        ].map((tab) => (
          <button
            key={tab.id}
            type="button"
            onClick={() => setAbaAtiva(tab.id as any)}
            className={`px-3 py-1.5 rounded-xl text-xs font-bold transition cursor-pointer ${abaAtiva === tab.id ? 'bg-[#081C3A] text-white' : 'bg-slate-100 text-slate-700 hover:bg-slate-200'}`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {/* PARÂMETROS DA OBRA E BDI */}
      <div className={`grid gap-6 ${abaAtiva === 'todas' ? 'grid-cols-1 lg:grid-cols-2' : 'grid-cols-1'}`}>
        <section className={`bg-white rounded-2xl border border-slate-200 p-5 space-y-4 ${abaAtiva === 'dados' || abaAtiva === 'todas' ? '' : 'hidden'}`}>
          <h2 className="text-base font-bold text-slate-900">1. Dados da Obra & Cenário de Disputa</h2>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="sm:col-span-2">
              <label className="text-xs font-semibold text-slate-600">Nome da Obra / Contrato</label>
              <input value={nomeObra} onChange={(e) => setNomeObra(e.target.value)} className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm" />
            </div>
            <div>
              <label className="text-xs font-semibold text-slate-600">Tipo de Contratação</label>
              <select value={tipoLicitacao} onChange={(e) => setTipoLicitacao(e.target.value as any)} className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm">
                <option value="PUBLICA_14133">Licitação Pública (Lei 14.133/2021)</option>
                <option value="PRIVADA">Obra / Concorrência Privada</option>
              </select>
            </div>
            <div>
              <label className="text-xs font-semibold text-slate-600">UF de Referência (SINAPI / SICRO)</label>
              <select value={ufObra} onChange={(e) => setUfObra(e.target.value)} className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm">
                <option value="">Selecione a UF (27 estados/DF)</option>
                {UFS_BRASIL.map((uf) => (
                  <option key={uf} value={uf}>{uf}</option>
                ))}
              </select>
            </div>
            <div>
              <label className="text-xs font-semibold text-slate-600">Regime de Encargos (Folha)</label>
              <select value={regimeDesoneracao} onChange={(e) => setRegimeDesoneracao(e.target.value as any)} className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm">
                <option value="NAO_DESONERADO">Não Desonerado</option>
                <option value="DESONERADO">Desonerado (CPRB)</option>
              </select>
            </div>
            <div>
              <label className="text-xs font-semibold text-slate-600">Regime Tributário</label>
              <select value={regimeTributario} onChange={(e) => setRegimeTributario(e.target.value as any)} className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm">
                <option value="LUCRO_PRESUMIDO">Lucro Presumido</option>
                <option value="LUCRO_REAL">Lucro Real</option>
                <option value="SIMPLES_NACIONAL">Simples Nacional</option>
              </select>
            </div>
            <div>
              <label className="text-xs font-semibold text-slate-600">Orçamento Oficial / Referência (R$)</label>
              <input type="number" placeholder="Ex: 250000" value={valorOrcadoOrgao} onChange={(e) => setValorOrcadoOrgao(e.target.value)} className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm" />
            </div>
            <div>
              <label className="text-xs font-semibold text-slate-600">Lance / Proposta Simulada (R$)</label>
              <input type="number" placeholder="Opcional (usa total calculado)" value={valorPropostaSimulada} onChange={(e) => setValorPropostaSimulada(e.target.value)} className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm" />
            </div>
            <div>
              <label className="text-xs font-semibold text-slate-600">Prazo da Obra (meses)</label>
              <input type="number" min={1} max={60} value={prazoMeses} onChange={(e) => setPrazoMeses(Number(e.target.value) || 6)} className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm" />
            </div>
            <div>
              <label className="text-xs font-semibold text-slate-600">Perfil do Cronograma</label>
              <select value={perfilCronograma} onChange={(e) => setPerfilCronograma(e.target.value as any)} className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm">
                <option value="CURVA_S">Curva S (Engenharia)</option>
                <option value="LINEAR">Linear (Parcelas Iguais)</option>
              </select>
            </div>
            {tipoLicitacao === 'PRIVADA' && (
              <>
                <div>
                  <label className="text-xs font-semibold text-slate-600">Prazo Recebimento (dias)</label>
                  <input type="number" value={prazoRecebimentoDias} onChange={(e) => setPrazoRecebimentoDias(Number(e.target.value))} className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm" />
                </div>
                <div>
                  <label className="text-xs font-semibold text-slate-600">Retenção Contratual (%)</label>
                  <input type="number" step="0.1" value={retencaoContratualPercentual} onChange={(e) => setRetencaoContratualPercentual(Number(e.target.value))} className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm" />
                </div>
              </>
            )}
          </div>
        </section>

        <section className={`bg-white rounded-2xl border border-slate-200 p-4 sm:p-5 space-y-4 ${abaAtiva === 'bdi' || abaAtiva === 'todas' ? '' : 'hidden'}`}>
          <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-2">
            <div className="space-y-1">
              <h2 className="text-base font-bold text-slate-900">2. Impostos e margem de lucro</h2>
              <p className="text-xs text-slate-600">Escolha o que entra em cima do custo da obra para cobrir despesas, impostos e o seu lucro.</p>
              <details className="text-[11px] text-slate-500">
                <summary className="cursor-pointer font-semibold text-slate-600 hover:text-slate-900 select-none">Ver detalhes técnicos</summary>
                <p className="mt-1 rounded-lg bg-slate-50 border border-slate-200 p-2">
                  Este cálculo segue o BDI de referência do Acórdão 2622/2013 do TCU. Quando a folha é desonerada, entra a CPRB de {bdiObra.cprb}%.
                </p>
              </details>
            </div>
            <label className="inline-flex items-center gap-2 text-xs font-semibold text-slate-700 cursor-pointer shrink-0 pt-1">
              <input type="checkbox" checked={bdiObra.desonerado} onChange={(e) => setBdiObra((p) => ({ ...p, desonerado: e.target.checked }))} />
              Folha de pagamento desonerada
            </label>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 text-xs">
            <div className="sm:col-span-2">
              <label className="block font-semibold text-slate-700 mb-1">Tipo de obra</label>
              <select value={bdiObra.tipoObra} onChange={(e) => setBdiObra((p) => ({ ...p, tipoObra: e.target.value as TipoObraBdi }))} className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm bg-white">
                <option value="EDIFICIOS">Construção de Edifícios</option>
                <option value="RODOVIAS_FERROVIAS">Rodovias e Obras Viárias</option>
                <option value="SANEAMENTO_REDES">Saneamento e Redes</option>
                <option value="MANUTENCAO_PREDIAL">Manutenção Predial</option>
              </select>
            </div>
            <div>
              <label className="block font-semibold text-slate-700 mb-1">Gastos do escritório %</label>
              <input type="number" step="0.01" value={bdiObra.administracaoCentral} onChange={(e) => setBdiObra((p) => ({ ...p, administracaoCentral: Number(e.target.value) }))} className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm" />
            </div>
            <div>
              <label className="block font-semibold text-slate-700 mb-1">Seu lucro %</label>
              <input type="number" step="0.01" value={bdiObra.lucro} onChange={(e) => setBdiObra((p) => ({ ...p, lucro: Number(e.target.value) }))} className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm" />
            </div>
            <div>
              <label className="block font-semibold text-slate-700 mb-1">Seguro e garantia %</label>
              <input type="number" step="0.01" value={bdiObra.seguroGarantia} onChange={(e) => setBdiObra((p) => ({ ...p, seguroGarantia: Number(e.target.value) }))} className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm" />
            </div>
            <div>
              <label className="block font-semibold text-slate-700 mb-1">Reserva para imprevistos %</label>
              <input type="number" step="0.01" value={bdiObra.risco} onChange={(e) => setBdiObra((p) => ({ ...p, risco: Number(e.target.value) }))} className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm" />
            </div>
            <div>
              <label className="block font-semibold text-slate-700 mb-1">Custos financeiros %</label>
              <input type="number" step="0.01" value={bdiObra.despesasFinanceiras} onChange={(e) => setBdiObra((p) => ({ ...p, despesasFinanceiras: Number(e.target.value) }))} className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm" />
            </div>
            <div>
              <label className="block font-semibold text-slate-700 mb-1">Imposto municipal ISS %</label>
              <input type="number" step="0.01" value={bdiObra.iss} onChange={(e) => setBdiObra((p) => ({ ...p, iss: Number(e.target.value) }))} className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm" />
            </div>
          </div>
          <div className="pt-2 border-t border-slate-100">
            <button type="button" onClick={() => setMostrarBdiDif((v) => !v)} className="text-xs font-semibold text-orange-600 hover:text-orange-700">
              {mostrarBdiDif ? 'Fechar ajuste de equipamentos' : 'Ajustar margem separada para equipamentos'}
            </button>
            {mostrarBdiDif && (
              <div className="mt-3 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-2.5 text-xs bg-slate-50 p-3 rounded-xl border border-slate-200">
                <div><label className="block font-semibold text-slate-700 mb-1">Escritório %</label><input type="number" step="0.01" value={bdiDiferenciado.administracaoCentral} onChange={(e) => setBdiDiferenciado((p) => ({ ...p, administracaoCentral: Number(e.target.value) }))} className="w-full rounded-lg border border-slate-300 px-2.5 py-2" /></div>
                <div><label className="block font-semibold text-slate-700 mb-1">Seguro %</label><input type="number" step="0.01" value={bdiDiferenciado.seguroGarantia} onChange={(e) => setBdiDiferenciado((p) => ({ ...p, seguroGarantia: Number(e.target.value) }))} className="w-full rounded-lg border border-slate-300 px-2.5 py-2" /></div>
                <div><label className="block font-semibold text-slate-700 mb-1">Imprevistos %</label><input type="number" step="0.01" value={bdiDiferenciado.risco} onChange={(e) => setBdiDiferenciado((p) => ({ ...p, risco: Number(e.target.value) }))} className="w-full rounded-lg border border-slate-300 px-2.5 py-2" /></div>
                <div><label className="block font-semibold text-slate-700 mb-1">Financeiro %</label><input type="number" step="0.01" value={bdiDiferenciado.despesasFinanceiras} onChange={(e) => setBdiDiferenciado((p) => ({ ...p, despesasFinanceiras: Number(e.target.value) }))} className="w-full rounded-lg border border-slate-300 px-2.5 py-2" /></div>
                <div><label className="block font-semibold text-slate-700 mb-1">Lucro %</label><input type="number" step="0.01" value={bdiDiferenciado.lucro} onChange={(e) => setBdiDiferenciado((p) => ({ ...p, lucro: Number(e.target.value) }))} className="w-full rounded-lg border border-slate-300 px-2.5 py-2" /></div>
              </div>
            )}
          </div>
        </section>
      </div>

      {/* PLANILHA DE ITENS */}
      <section className={`bg-white rounded-2xl border border-slate-200 p-5 space-y-4 ${abaAtiva === 'planilha' || abaAtiva === 'todas' ? '' : 'hidden'}`}>
        <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
          <div className="space-y-1">
            <h2 className="text-base font-bold text-slate-900">3. Lista de custos e serviços</h2>
            <p className="text-xs text-slate-600">
              Preencha os itens direto aqui embaixo ou, se preferir, traga sua planilha em Excel — é opcional e o sistema tenta preencher tudo sozinho.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <label className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-orange-50 hover:bg-orange-100 border border-orange-200 text-xs font-bold text-orange-700 cursor-pointer">
              <Upload size={14} />
              {importando ? 'Lendo planilha...' : 'Importar Excel opcional'}
              <input type="file" accept=".xlsx" className="hidden" onChange={importarExcel} disabled={importando} />
            </label>
            <button onClick={adicionarItem} className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-xs font-bold text-slate-800">
              <Plus size={14} /> Adicionar item
            </button>
          </div>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-slate-200 text-left text-xs text-slate-500">
                <th className="py-2 pr-2">Item</th>
                <th className="py-2 pr-2">Código</th>
                <th className="py-2 pr-2">Descrição</th>
                <th className="py-2 pr-2">Tipo</th>
                <th className="py-2 pr-2">Unidade</th>
                <th className="py-2 pr-2">Quantidade</th>
                <th className="py-2 pr-2 min-w-[140px]">Custo por unidade</th>
                <th className="py-2"></th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {itens.map((it, idx) => (
                <tr key={idx}>
                  <td className="py-2 pr-2 w-20"><input value={it.item} onChange={(e) => atualizarItem(idx, 'item', e.target.value)} className="w-full rounded-lg border border-slate-300 px-2 py-1 text-xs" /></td>
                  <td className="py-2 pr-2 w-28"><input value={it.codigo} onChange={(e) => atualizarItem(idx, 'codigo', e.target.value)} className="w-full rounded-lg border border-slate-300 px-2 py-1 text-xs" /></td>
                  <td className="py-2 pr-2 min-w-[220px]"><input value={it.descricao} onChange={(e) => atualizarItem(idx, 'descricao', e.target.value)} className="w-full rounded-lg border border-slate-300 px-2 py-1 text-xs" /></td>
                  <td className="py-2 pr-2 w-40">
                    <select value={it.tipoItem} onChange={(e) => atualizarItem(idx, 'tipoItem', e.target.value)} className="w-full rounded-lg border border-slate-300 px-2 py-1 text-xs">
                      <option value="SERVICO_OBRA">Serviço / Obra</option>
                      <option value="FORNECIMENTO_EQUIPAMENTO">Equipamento (BDI Dif.)</option>
                    </select>
                  </td>
                  <td className="py-2 pr-2 w-16"><input value={it.unidade} onChange={(e) => atualizarItem(idx, 'unidade', e.target.value)} className="w-full rounded-lg border border-slate-300 px-2 py-1 text-xs" /></td>
                  <td className="py-2 pr-2 w-24"><input type="number" step="0.01" value={it.quantidade} onChange={(e) => atualizarItem(idx, 'quantidade', Number(e.target.value))} className="w-full rounded-lg border border-slate-300 px-2 py-1 text-xs" /></td>
                  <td className="py-2 pr-2 w-32"><input type="number" step="0.01" value={it.custoUnitario} onChange={(e) => atualizarItem(idx, 'custoUnitario', Number(e.target.value))} className="w-full rounded-lg border border-slate-300 px-2 py-1 text-xs" /></td>
                  <td className="py-2"><button onClick={() => removerItem(idx)} className="p-1.5 text-slate-400 hover:text-red-600"><Trash2 size={15} /></button></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      {/* RESULTADO */}
      {resultado && (
        <div className="space-y-6">
          <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
            <div className="bg-white rounded-2xl border border-slate-200 p-4">
              <div className="text-xs text-slate-500">Custo Direto Total</div>
              <div className="text-xl font-bold text-slate-900 mt-1">{fmt(resultado.custoDiretoTotal)}</div>
            </div>
            <div className="bg-white rounded-2xl border border-slate-200 p-4">
              <div className="text-xs text-slate-500">Preço Final com BDI</div>
              <div className="text-xl font-bold text-orange-600 mt-1">{fmt(resultado.precoTotalComBdi)}</div>
            </div>
            <div className="bg-white rounded-2xl border border-slate-200 p-4">
              <div className="text-xs text-slate-500">BDI Obra / BDI Diferenciado</div>
              <div className="text-xl font-bold text-slate-900 mt-1">
                {String(resultado.bdiObra.bdiPercentual).replace('.', ',')}% / {String(resultado.bdiDiferenciado.bdiPercentual).replace('.', ',')}%
              </div>
              <div className="text-[11px] text-slate-500 mt-0.5">
                Desonerado: {resultado.comparativoDesoneracao.bdiDesoneradoPercentual}% | Não Deson.: {resultado.comparativoDesoneracao.bdiNaoDesoneradoPercentual}%
              </div>
            </div>
            <div className="bg-white rounded-2xl border border-slate-200 p-4">
              <div className="text-xs text-slate-500">{tipoLicitacao === 'PRIVADA' ? 'Retenção Contratual Estimada' : 'Garantia Adicional (Art. 59 § 5º)'}</div>
              <div className="text-xl font-bold text-slate-900 mt-1">{fmt(tipoLicitacao === 'PRIVADA' ? resultado.termometro.retencaoContratualValor : resultado.termometro.garantiaAdicionalExigida)}</div>
              <div className="text-[11px] text-slate-500 mt-0.5">{tipoLicitacao === 'PRIVADA' ? `Prazo: ${prazoRecebimentoDias} dias | Retenção: ${retencaoContratualPercentual}%` : `Piso 85%: ${fmt(resultado.termometro.limiteSeguro85)} | 75%: ${fmt(resultado.termometro.limiteInexequivel75)}`}</div>
            </div>
          </div>

          <div className={`rounded-2xl border p-4 flex items-start gap-3 ${resultado.termometro.zonaRisco === 'FAIXA_SEGURA' ? 'bg-emerald-50 border-emerald-200 text-emerald-900' : resultado.termometro.zonaRisco === 'INEXEQUIBILIDADE_PRESUMIDA_75' ? 'bg-red-50 border-red-200 text-red-900' : 'bg-amber-50 border-amber-200 text-amber-900'}`}>
            {resultado.termometro.zonaRisco === 'FAIXA_SEGURA' ? <CheckCircle2 size={20} className="shrink-0 mt-0.5" /> : resultado.termometro.zonaRisco === 'INEXEQUIBILIDADE_PRESUMIDA_75' ? <ShieldAlert size={20} className="shrink-0 mt-0.5" /> : <AlertTriangle size={20} className="shrink-0 mt-0.5" />}
            <div className="text-sm space-y-1">
              <div className="font-bold">{resultado.termometro.diagnostico}</div>
              {resultado.alertasTecnicos.map((a: string, i: number) => (
                <div key={i} className="text-xs opacity-90">• {a}</div>
              ))}
            </div>
          </div>

          <section className={`bg-white rounded-2xl border border-slate-200 p-5 ${abaAtiva === 'planilha' || abaAtiva === 'todas' ? '' : 'hidden'}`}>
            <h3 className="text-base font-bold text-slate-900 mb-3">Curva ABC Automática</h3>
            <div className="overflow-x-auto">
              <table className="w-full text-xs">
                <thead>
                  <tr className="border-b border-slate-200 text-left text-slate-500">
                    <th className="py-2">Item</th>
                    <th className="py-2">Descrição</th>
                    <th className="py-2">BDI</th>
                    <th className="py-2">Unit. c/ BDI</th>
                    <th className="py-2">Total c/ BDI</th>
                    <th className="py-2">Peso</th>
                    <th className="py-2">Classe</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {resultado.curvaAbc.map((c: any, idx: number) => (
                    <tr key={idx}>
                      <td className="py-2 font-semibold">{c.item}</td>
                      <td className="py-2">{c.descricao}</td>
                      <td className="py-2">{c.bdiAplicadoPercentual}%</td>
                      <td className="py-2">{fmt(c.precoUnitarioComBdi)}</td>
                      <td className="py-2 font-semibold">{fmt(c.precoTotalComBdi)}</td>
                      <td className="py-2">{c.participacaoPercentual}%</td>
                      <td className="py-2"><span className={`px-2 py-0.5 rounded-full font-bold ${c.classeAbc === 'A' ? 'bg-orange-100 text-orange-800' : c.classeAbc === 'B' ? 'bg-blue-100 text-blue-800' : 'bg-slate-100 text-slate-700'}`}>{c.classeAbc}</span></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>

          {cronograma && (
            <section className={`bg-white rounded-2xl border border-slate-200 p-5 space-y-4 ${abaAtiva === 'planilha' || abaAtiva === 'todas' ? '' : 'hidden'}`}>
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                <div>
                  <h3 className="text-base font-bold text-slate-900">Cronograma Físico-Financeiro & Exposição de Caixa</h3>
                  <p className="text-xs text-slate-500">Distribuição {cronograma.perfil === 'CURVA_S' ? 'Curva S' : 'Linear'} em {cronograma.prazoMeses} meses (também exportada na 4ª aba do Excel)</p>
                </div>
                <div className="px-3 py-2 rounded-xl bg-slate-900 text-white text-xs">
                  Exposição Máxima de Capital de Giro: <strong className="text-orange-400">{fmt(cronograma.exposicaoMaximaCaixa)}</strong>
                </div>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-xs">
                  <thead>
                    <tr className="border-b border-slate-200 text-left text-slate-500">
                      <th className="py-2">Mês</th>
                      <th className="py-2">Avanço (%)</th>
                      <th className="py-2">Acumulado (%)</th>
                      <th className="py-2">Medição / Faturamento</th>
                      <th className="py-2">Desembolso Custo</th>
                      <th className="py-2">Saldo Caixa Acum.</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {cronograma.parcelas.map((p: any) => (
                      <tr key={p.mes}>
                        <td className="py-2 font-semibold">Mês {p.mes}</td>
                        <td className="py-2">{p.percentualMes}%</td>
                        <td className="py-2">{p.percentualAcumulado}%</td>
                        <td className="py-2 font-semibold text-slate-900">{fmt(p.faturamentoPrevistoMes)}</td>
                        <td className="py-2 text-slate-600">{fmt(p.desembolsoCustoMes)}</td>
                        <td className={`py-2 font-semibold ${p.saldoCaixaAcumulado < 0 ? 'text-red-600' : 'text-emerald-700'}`}>{fmt(p.saldoCaixaAcumulado)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </section>
          )}
        </div>
      )}

      {/* SEÇÃO 4: OBRAS JÁ FEITAS (CAT / CAO) */}
      <section className={`bg-white rounded-2xl border border-slate-200 p-4 sm:p-5 space-y-4 ${abaAtiva === 'acervo' || abaAtiva === 'todas' ? '' : 'hidden'}`}>
        <div className="flex flex-col md:flex-row md:items-start justify-between gap-3">
          <div className="space-y-1">
            <h2 className="text-base font-bold text-slate-900">4. Obras que você já fez (e o que o edital pede)</h2>
            <p className="text-xs text-slate-600 leading-relaxed">
              Cadastre aqui os serviços que sua empresa ou seu engenheiro já entregaram. A gente compara com o edital e te avisa na hora se estiverem pedindo experiência demais.
            </p>
            <details className="text-[11px] text-slate-500 pt-0.5">
              <summary className="cursor-pointer font-semibold text-slate-600 hover:text-slate-900 select-none">Ver base legal</summary>
              <p className="mt-1 rounded-lg bg-slate-50 border border-slate-200 p-2">
                Lei 14.133/2021, Art. 67: <strong>CAO</strong> é o acervo da empresa e <strong>CAT</strong> é o do engenheiro/responsável técnico. O edital não pode exigir parcelas abaixo de 4% do valor total nem quantitativo acima de 50%.
              </p>
            </details>
          </div>
          <div className="flex flex-col sm:flex-row sm:items-center gap-2.5 shrink-0">
            <label className="inline-flex items-center gap-2 text-xs font-semibold text-slate-700 cursor-pointer">
              <input type="checkbox" checked={permitirSomatorioAcervo} onChange={(e) => setPermitirSomatorioAcervo(e.target.checked)} />
              Pode somar vários atestados
            </label>
            <button onClick={validarAcervo} className="w-full sm:w-auto px-4 py-2.5 rounded-xl bg-slate-900 text-white text-xs font-bold hover:bg-slate-800">
              Conferir se eu atendo o edital
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          <div className="border border-slate-200 rounded-xl p-3 space-y-3 bg-slate-50/50">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-xs font-bold text-slate-800">Seu acervo (CAT / CAO)</span>
              <button onClick={() => setAcervos((p) => [...p, { tipo: 'CAT_PROFISSIONAL', numeroRegistro: '', responsavelOuEmpresa: '', servico: '', unidade: 'm2', quantidadeAtestada: 0 }])} className="text-xs font-semibold text-orange-600 hover:text-orange-700">+ Adicionar obra feita</button>
            </div>
            {acervos.map((ac, i) => (
              <div key={i} className="grid grid-cols-1 sm:grid-cols-12 gap-2.5 bg-white border border-slate-200 rounded-xl p-3 text-xs">
                <div className="sm:col-span-4">
                  <label className="block text-[11px] font-semibold text-slate-600 mb-1">Tipo</label>
                  <select value={ac.tipo} onChange={(e) => setAcervos((p) => p.map((x, idx) => idx === i ? { ...x, tipo: e.target.value } : x))} className="w-full rounded-lg border border-slate-300 px-2.5 py-2 text-xs bg-white">
                    <option value="CAO_EMPRESA">CAO (Empresa)</option>
                    <option value="CAT_PROFISSIONAL">CAT (Engenheiro)</option>
                  </select>
                </div>
                <div className="sm:col-span-4">
                  <label className="block text-[11px] font-semibold text-slate-600 mb-1">Número do registro</label>
                  <input placeholder="Ex.: 12345/2025" value={ac.numeroRegistro} onChange={(e) => setAcervos((p) => p.map((x, idx) => idx === i ? { ...x, numeroRegistro: e.target.value } : x))} className="w-full rounded-lg border border-slate-300 px-2.5 py-2 text-xs" />
                </div>
                <div className="sm:col-span-4">
                  <label className="block text-[11px] font-semibold text-slate-600 mb-1">Unidade</label>
                  <input placeholder="Ex.: m2, m3, un" value={ac.unidade} onChange={(e) => setAcervos((p) => p.map((x, idx) => idx === i ? { ...x, unidade: e.target.value } : x))} className="w-full rounded-lg border border-slate-300 px-2.5 py-2 text-xs" />
                </div>
                <div className="sm:col-span-8">
                  <label className="block text-[11px] font-semibold text-slate-600 mb-1">O que você já executou</label>
                  <input placeholder="Ex.: Estrutura metálica ou pavimentação" value={ac.servico} onChange={(e) => setAcervos((p) => p.map((x, idx) => idx === i ? { ...x, servico: e.target.value } : x))} className="w-full rounded-lg border border-slate-300 px-2.5 py-2 text-xs" />
                </div>
                <div className="sm:col-span-4">
                  <label className="block text-[11px] font-semibold text-slate-600 mb-1">Quantidade feita</label>
                  <input type="number" placeholder="0" value={ac.quantidadeAtestada} onChange={(e) => setAcervos((p) => p.map((x, idx) => idx === i ? { ...x, quantidadeAtestada: Number(e.target.value) } : x))} className="w-full rounded-lg border border-slate-300 px-2.5 py-2 text-xs" />
                </div>
              </div>
            ))}
          </div>

          <div className="border border-slate-200 rounded-xl p-3 space-y-3 bg-slate-50/50">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-xs font-bold text-slate-800">O que o edital está exigindo</span>
              <button onClick={() => setExigenciasAcervo((p) => [...p, { servico: '', unidade: 'm2', quantidadeTotalObra: 0, quantidadeExigida: 0, valorParcelaObra: 0 }])} className="text-xs font-semibold text-orange-600 hover:text-orange-700">+ Adicionar exigência</button>
            </div>
            {exigenciasAcervo.map((ex, i) => (
              <div key={i} className="grid grid-cols-1 sm:grid-cols-12 gap-2.5 bg-white border border-slate-200 rounded-xl p-3 text-xs">
                <div className="sm:col-span-8">
                  <label className="block text-[11px] font-semibold text-slate-600 mb-1">Serviço pedido no edital</label>
                  <input placeholder="Ex.: Estrutura metálica" value={ex.servico} onChange={(e) => setExigenciasAcervo((p) => p.map((x, idx) => idx === i ? { ...x, servico: e.target.value } : x))} className="w-full rounded-lg border border-slate-300 px-2.5 py-2 text-xs" />
                </div>
                <div className="sm:col-span-4">
                  <label className="block text-[11px] font-semibold text-slate-600 mb-1">Unidade</label>
                  <input placeholder="Ex.: m2, m3, un" value={ex.unidade} onChange={(e) => setExigenciasAcervo((p) => p.map((x, idx) => idx === i ? { ...x, unidade: e.target.value } : x))} className="w-full rounded-lg border border-slate-300 px-2.5 py-2 text-xs" />
                </div>
                <div className="sm:col-span-4">
                  <label className="block text-[11px] font-semibold text-slate-600 mb-1">Total da obra</label>
                  <input type="number" placeholder="0" value={ex.quantidadeTotalObra} onChange={(e) => setExigenciasAcervo((p) => p.map((x, idx) => idx === i ? { ...x, quantidadeTotalObra: Number(e.target.value) } : x))} className="w-full rounded-lg border border-slate-300 px-2.5 py-2 text-xs" />
                </div>
                <div className="sm:col-span-4">
                  <label className="block text-[11px] font-semibold text-slate-600 mb-1">O edital exige</label>
                  <input type="number" placeholder="0" value={ex.quantidadeExigida} onChange={(e) => setExigenciasAcervo((p) => p.map((x, idx) => idx === i ? { ...x, quantidadeExigida: Number(e.target.value) } : x))} className="w-full rounded-lg border border-slate-300 px-2.5 py-2 text-xs" />
                </div>
                <div className="sm:col-span-4">
                  <label className="block text-[11px] font-semibold text-slate-600 mb-1">Valor dessa parte (R$)</label>
                  <input type="number" placeholder="0,00" value={ex.valorParcelaObra} onChange={(e) => setExigenciasAcervo((p) => p.map((x, idx) => idx === i ? { ...x, valorParcelaObra: Number(e.target.value) } : x))} className="w-full rounded-lg border border-slate-300 px-2.5 py-2 text-xs" />
                </div>
              </div>
            ))}
          </div>
        </div>

        {resultadoAcervo && (
          <div className="space-y-2 pt-2">
            {resultadoAcervo.parcelas.map((p: any, idx: number) => (
              <div key={idx} className={`rounded-xl border p-3 text-xs ${p.atende && p.alertasLegais.length === 0 ? 'bg-emerald-50 border-emerald-200 text-emerald-900' : 'bg-amber-50 border-amber-200 text-amber-900'}`}>
                <div className="flex flex-wrap items-center justify-between gap-2 font-bold">
                  <span>{p.servico} ({p.unidade})</span>
                  <span>{p.atende ? `Atende (${p.quantidadeAtendida}/${p.quantidadeExigida})` : `Falta ${p.saldoFaltante} ${p.unidade} (${p.percentualAtendido}%)`}</span>
                </div>
                {p.alertasLegais.map((al: string, j: number) => (
                  <div key={j} className="mt-1 text-red-700 font-semibold">• {al}</div>
                ))}
              </div>
            ))}
          </div>
        )}
      </section>

      {/* SEÇÃO 5: PÓS-OBRA (MEDIÇÕES, ADITIVOS 25%/50% E REAJUSTE) */}
      <section className={`bg-white rounded-2xl border border-slate-200 p-5 space-y-4 ${abaAtiva === 'execucao' || abaAtiva === 'todas' ? '' : 'hidden'}`}>
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-bold text-slate-900">5. Depois de ganhar: medições, extras e reajuste</h2>
            <p className="text-xs text-slate-600 leading-relaxed">Acompanhe quanto você já entregou e recebeu, veja se os acréscimos do contrato estão no limite e calcule o reajuste anual.</p>
            <details className="text-[11px] text-slate-500 pt-0.5">
              <summary className="cursor-pointer font-semibold text-slate-600 hover:text-slate-900 select-none">Ver base legal</summary>
              <p className="mt-1 rounded-lg bg-slate-50 border border-slate-200 p-2">
                Lei 14.133/2021, Art. 125: limite de acréscimos/supressões de até 25% em obra nova/serviço e 50% em reforma, sem compensação entre eles. Reajuste anual por INCC/SINAPI.
              </p>
            </details>
          </div>
          <button onClick={calcularPosObra} className="px-4 py-2 rounded-xl bg-orange-600 text-white text-xs font-bold hover:bg-orange-700">
            Calcular Medições & Aditivos
          </button>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
          <div>
            <label className="font-semibold text-slate-600">Tipo de Intervenção (Art. 125)</label>
            <select value={tipoIntervencao} onChange={(e) => setTipoIntervencao(e.target.value as any)} className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm">
              <option value="OBRA_NOVA">Obra Nova / Serviço (Limite 25%)</option>
              <option value="REFORMA">Reforma (Limite 50%)</option>
            </select>
          </div>
          <div>
            <label className="font-semibold text-slate-600">Data-Base do Orçamento</label>
            <input type="date" value={dataBaseOrcamento} onChange={(e) => setDataBaseOrcamento(e.target.value)} className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm" />
          </div>
          <div>
            <label className="font-semibold text-slate-600">Índice INCC / SINAPI (%)</label>
            <input type="number" step="0.01" value={indiceReajuste} onChange={(e) => setIndiceReajuste(Number(e.target.value))} className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm" />
          </div>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          <div className="border border-slate-200 rounded-xl p-3 space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold text-slate-800">Boletins de Medição</span>
              <button onClick={() => setMedicoes((p) => [...p, { numero: p.length + 1, dataMedicao: new Date().toISOString().slice(0, 10), valorMedidoBruto: 0 }])} className="text-xs font-semibold text-orange-600">+ Nova Medição</button>
            </div>
            {medicoes.map((m, i) => (
              <div key={i} className="grid grid-cols-1 sm:grid-cols-12 gap-2.5 bg-white border border-slate-200 rounded-xl p-2.5 text-xs">
                <span className="sm:col-span-2 sm:py-2 font-semibold text-slate-700">Medição #{m.numero}</span>
                <div className="sm:col-span-5">
                  <label className="block text-[11px] font-semibold text-slate-600 mb-1 sm:hidden">Data</label>
                  <input type="date" value={m.dataMedicao} onChange={(e) => setMedicoes((p) => p.map((x, idx) => idx === i ? { ...x, dataMedicao: e.target.value } : x))} className="w-full rounded-lg border border-slate-300 px-2.5 py-2" />
                </div>
                <div className="sm:col-span-5">
                  <label className="block text-[11px] font-semibold text-slate-600 mb-1 sm:hidden">Valor medido (R$)</label>
                  <input type="number" placeholder="Valor medido (R$)" value={m.valorMedidoBruto} onChange={(e) => setMedicoes((p) => p.map((x, idx) => idx === i ? { ...x, valorMedidoBruto: Number(e.target.value) } : x))} className="w-full rounded-lg border border-slate-300 px-2.5 py-2" />
                </div>
              </div>
            ))}
          </div>

          <div className="border border-slate-200 rounded-xl p-3 space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold text-slate-800">Termos Aditivos / Mudança de Escopo (RDO)</span>
              <button onClick={() => setAditivos((p) => [...p, { descricao: '', tipo: 'ACRESCIMO', valor: 0 }])} className="text-xs font-semibold text-orange-600">+ Adicionar Aditivo</button>
            </div>
            {aditivos.map((ad, i) => (
              <div key={i} className="grid grid-cols-12 gap-1.5 text-xs">
                <select value={ad.tipo} onChange={(e) => setAditivos((p) => p.map((x, idx) => idx === i ? { ...x, tipo: e.target.value } : x))} className="col-span-4 rounded-lg border border-slate-300 px-1.5 py-1">
                  <option value="ACRESCIMO">Acréscimo</option>
                  <option value="SUPRESSAO">Supressão</option>
                </select>
                <input placeholder="Justificativa" value={ad.descricao} onChange={(e) => setAditivos((p) => p.map((x, idx) => idx === i ? { ...x, descricao: e.target.value } : x))} className="col-span-4 rounded-lg border border-slate-300 px-2 py-1" />
                <input type="number" placeholder="Valor (R$)" value={ad.valor} onChange={(e) => setAditivos((p) => p.map((x, idx) => idx === i ? { ...x, valor: Number(e.target.value) } : x))} className="col-span-4 rounded-lg border border-slate-300 px-2 py-1" />
              </div>
            ))}
          </div>
        </div>

        {resultadoPosObra && (
          <div className="space-y-3 pt-2">
            <div className="grid grid-cols-2 md:grid-cols-4 gap-3 text-xs">
              <div className="p-3 rounded-xl bg-slate-50 border border-slate-200">
                <div className="text-slate-500">Contrato Atualizado</div>
                <div className="text-base font-bold text-slate-900 mt-0.5">{fmt(resultadoPosObra.valorContratoAtualizado)}</div>
              </div>
              <div className="p-3 rounded-xl bg-slate-50 border border-slate-200">
                <div className="text-slate-500">Total Medido ({resultadoPosObra.percentualExecucaoFisicaFinanceira}%)</div>
                <div className="text-base font-bold text-emerald-700 mt-0.5">{fmt(resultadoPosObra.totalMedidoBruto)}</div>
              </div>
              <div className="p-3 rounded-xl bg-slate-50 border border-slate-200">
                <div className="text-slate-500">Saldo a Executar</div>
                <div className="text-base font-bold text-slate-900 mt-0.5">{fmt(resultadoPosObra.saldoContratualRestante)}</div>
              </div>
              <div className="p-3 rounded-xl bg-slate-50 border border-slate-200">
                <div className="text-slate-500">Saldo Aditivo (Limite {resultadoPosObra.limiteLegalAditivoPercentual}%)</div>
                <div className={`text-base font-bold mt-0.5 ${resultadoPosObra.excedeLimiteAditivo ? 'text-red-600' : 'text-slate-900'}`}>{fmt(resultadoPosObra.saldoDisponivelAcrescimo)}</div>
              </div>
            </div>
            {resultadoPosObra.alertasPosObra.map((al: string, i: number) => (
              <div key={i} className="rounded-xl border border-amber-200 bg-amber-50 p-3 text-xs font-semibold text-amber-900">• {al}</div>
            ))}
          </div>
        )}
      </section>

      {/* SEÇÃO 6: PLANILHA COMPLETA POR Nº DE FUNCIONÁRIOS (MÓDULOS 1 A 6) & 3 DESCONTOS */}
      <section className={`bg-white rounded-2xl border border-slate-200 p-5 space-y-4 ${abaAtiva === 'lances' || abaAtiva === 'todas' ? '' : 'hidden'}`}>
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-bold text-slate-900">6. Custo da equipe e valores para disputar</h2>
            <p className="text-xs text-slate-600 leading-relaxed">Informe os cargos da sua equipe. O sistema soma salários, benefícios, impostos e materiais e já mostra o lance inicial, o lance alvo e o limite seguro.</p>
            <details className="text-[11px] text-slate-500 pt-0.5">
              <summary className="cursor-pointer font-semibold text-slate-600 hover:text-slate-900 select-none">Ver detalhes técnicos</summary>
              <p className="mt-1 rounded-lg bg-slate-50 border border-slate-200 p-2">
                Contempla remuneração, férias e 13º, encargos INSS/RAT/Sistema S/FGTS, VT/VA, rescisão, substituições e insumos equivalentes aos Módulos 1 a 6.
              </p>
            </details>
          </div>
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <select value={modoArredondamento} onChange={(e) => setModoArredondamento(e.target.value as any)} className="rounded-xl border border-slate-300 px-3 py-2 text-xs font-semibold bg-white">
              <option value="ROUND">Arredondar centavos</option>
              <option value="TRUNC">Cortar centavos extras</option>
            </select>
            <button onClick={simularPlanilhaMo} className="px-4 py-2 rounded-xl bg-orange-600 text-white text-xs font-bold hover:bg-orange-700">
              Calcular equipe e lances
            </button>
            <button onClick={baixarPlanilhaMoXlsx} className="px-4 py-2 rounded-xl bg-slate-900 text-white text-xs font-bold hover:bg-slate-800">
              Baixar Excel da equipe
            </button>
          </div>
        </div>

        <div className="border border-slate-200 rounded-xl p-3 space-y-2">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold text-slate-800">Cargos e Quantidade de Funcionários</span>
            <button onClick={() => setPostosMo((p) => [...p, { cargo: '', cbo: '', quantidadeFuncionarios: 1, escala: '44h semanais', salarioBase: 1650, adicionalPericulosidadePct: 0, adicionalInsalubridadePct: 0, valeTransporteDia: 10, valeAlimentacaoDia: 26, uniformesEpisMes: 60, materiaisEquipamentosMes: 0 }])} className="text-xs font-semibold text-orange-600">+ Adicionar Cargo</button>
          </div>
          {postosMo.map((p, i) => (
            <div key={i} className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-2.5 bg-slate-50/70 border border-slate-200 rounded-xl p-3 text-xs">
              <div className="sm:col-span-2 lg:col-span-2">
                <label className="block text-[11px] font-semibold text-slate-600 mb-1">Cargo ou função</label>
                <input placeholder="Ex.: Servente / Ajudante" value={p.cargo} onChange={(e) => setPostosMo((prev) => prev.map((x, idx) => idx === i ? { ...x, cargo: e.target.value } : x))} className="w-full rounded-lg border border-slate-300 px-2.5 py-2 bg-white" />
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-slate-600 mb-1">Pessoas</label>
                <input type="number" placeholder="1" value={p.quantidadeFuncionarios} onChange={(e) => setPostosMo((prev) => prev.map((x, idx) => idx === i ? { ...x, quantidadeFuncionarios: Number(e.target.value) } : x))} className="w-full rounded-lg border border-slate-300 px-2.5 py-2 bg-white" />
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-slate-600 mb-1">Salário mensal</label>
                <input type="number" placeholder="R$ 0,00" value={p.salarioBase} onChange={(e) => setPostosMo((prev) => prev.map((x, idx) => idx === i ? { ...x, salarioBase: Number(e.target.value) } : x))} className="w-full rounded-lg border border-slate-300 px-2.5 py-2 bg-white" />
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-slate-600 mb-1">Alimentação por dia</label>
                <input type="number" placeholder="R$ 0,00" value={p.valeAlimentacaoDia} onChange={(e) => setPostosMo((prev) => prev.map((x, idx) => idx === i ? { ...x, valeAlimentacaoDia: Number(e.target.value) } : x))} className="w-full rounded-lg border border-slate-300 px-2.5 py-2 bg-white" />
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-slate-600 mb-1">Uniforme e EPI por mês</label>
                <input type="number" placeholder="R$ 0,00" value={p.uniformesEpisMes} onChange={(e) => setPostosMo((prev) => prev.map((x, idx) => idx === i ? { ...x, uniformesEpisMes: Number(e.target.value) } : x))} className="w-full rounded-lg border border-slate-300 px-2.5 py-2 bg-white" />
              </div>
            </div>
          ))}
        </div>

        {resultadoMo && (
          <>
          <div className="grid grid-cols-1 md:grid-cols-4 gap-3 text-xs pt-1">
            <div className="p-3 rounded-xl bg-slate-50 border border-slate-200">
              <div className="text-slate-500">Custo mensal · {resultadoMo.totalFuncionarios} pessoas</div>
              <div className="text-base font-bold text-slate-900 mt-0.5">{fmt(resultadoMo.precoMensalTotal)}</div>
            </div>
            <div className="p-3 rounded-xl bg-slate-50 border border-slate-200">
              <div className="text-slate-500">Lance inicial · {resultadoMo.estrategiaLances.descontoAberturaPct}% desc.</div>
              <div className="text-base font-bold text-slate-900 mt-0.5">{fmt(resultadoMo.estrategiaLances.valorAbertura)}</div>
            </div>
            <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200">
              <div className="text-emerald-700">Lance alvo · {resultadoMo.estrategiaLances.descontoAlvoPct}% desc.</div>
              <div className="text-base font-bold text-emerald-900 mt-0.5">{fmt(resultadoMo.estrategiaLances.valorAlvo)}</div>
            </div>
            <div className="p-3 rounded-xl bg-orange-50 border border-orange-200">
              <div className="text-orange-700">Piso seguro · {String(resultadoMo.estrategiaLances.descontoLimitePct).replace('.', ',')}% desc.</div>
              <div className="text-base font-bold text-orange-900 mt-0.5">{fmt(resultadoMo.estrategiaLances.valorLimiteWalkAway)}</div>
            </div>
          </div>
          {Array.isArray(resultadoMo.cenariosDesconto) && (
            <div className="overflow-x-auto pt-3">
              <table className="w-full text-xs">
                <thead>
                  <tr className="border-b border-slate-200 text-left text-slate-500">
                    <th className="py-2">Desconto</th>
                    <th className="py-2">Valor da proposta</th>
                    <th className="py-2">Sobre a base</th>
                    <th className="py-2">Garantia extra</th>
                    <th className="py-2">Lucro estimado</th>
                    <th className="py-2">Margem líquida</th>
                    <th className="py-2">Avaliação</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {resultadoMo.cenariosDesconto.map((c: any) => (
                    <tr key={c.descontoPct}>
                      <td className="py-1.5 font-semibold">{Number(c.descontoPct).toFixed(2).replace('.', ',')}%</td>
                      <td className="py-1.5 font-semibold text-slate-900">{fmt(c.valorProposta)}</td>
                      <td className="py-1.5">{Number(c.percentualSobreOrcado).toFixed(2).replace('.', ',')}%</td>
                      <td className="py-1.5">{fmt(c.garantiaAdicionalArt59)}</td>
                      <td className={`py-1.5 font-semibold ${c.lucroLiquidoEstimado <= 0 ? 'text-red-600' : 'text-emerald-700'}`}>{fmt(c.lucroLiquidoEstimado)}</td>
                      <td className="py-1.5">{Number(c.margemLiquidaPct).toFixed(2).replace('.', ',')}%</td>
                      <td className="py-1.5">
                        <span className={`px-2 py-0.5 rounded-full font-bold text-[10px] ${c.situacao === 'SEGURA' ? 'bg-emerald-100 text-emerald-800' : c.situacao === 'PREJUIZO' ? 'bg-red-100 text-red-800' : 'bg-amber-100 text-amber-800'}`}>
                          {c.situacao === 'SEGURA' ? 'Segura' : c.situacao === 'PREJUIZO' ? 'Prejuízo' : c.situacao === 'GARANTIA_ADICIONAL' ? 'Pede garantia extra' : 'Valor baixo demais'}
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          </>
        )}
      </section>
    </div>
  );
};