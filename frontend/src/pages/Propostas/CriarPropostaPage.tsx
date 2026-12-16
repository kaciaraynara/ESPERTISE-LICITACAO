import React, { useState, useEffect, useMemo } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import {
  FileText,
  FileCheck,
  Edit3,
  Plus,
  Trash2,
  ArrowLeft,
  CheckCircle2,
  Building2,
  Loader2,
  ExternalLink,
  Calculator,
  AlertCircle,
  Store,
  Copy,
  HelpCircle,
} from 'lucide-react';
import toast from 'react-hot-toast';
import api, { licitacoesApi, noticesApi, propostasApi, crmApi } from '@/services/api';
import { useCompany } from '@/contexts/CompanyContext';
import { buildOfficialPncpPortalUrl } from '@/utils/pncp';
import { InfoTooltip } from '@/components/common/InfoTooltip';
import {
  ordenarItensPorNumero,
  resolverPerfilTributarioEmpresa,
  estimarFreteAutomatico,
  calcularPrecificacaoPorDentro,
} from '@/utils/propostaPrecificacao';
import { montarGuiaFornecedoresParaItem } from '@/utils/fornecedoresRevendaHub';
import { EntrevistaPropostaInteligente } from '@/components/propostas/EntrevistaPropostaInteligente';

export interface SavedEditalItem {
  id?: string;
  numeroItem: number;
  descricao: string;
  unidadeMedida: string;
  quantidade: number;
  custoDiretoUnitario?: number;
  valorUnitarioEstimado: number;
  valorUnitarioProposto: number;
  marcaModelo?: string;
}

export interface ResultadoPrecificacao {
  custoBase: number;
  precoMinimo: number;
  precoCompetitivo: number;
  precoTeto: number;
  statusExequibilidade: 'Exequível (Sinal Verde)' | 'Risco de Inexequibilidade (Sinal Vermelho)';
  valorCustoFornecedor?: number;
  valorFrete?: number;
  valorImpostos?: number;
  lucroLiquidoReais?: number;
  margemLiquidaPercentual?: number;
}

export function calcularPrecificacaoProposta(input: {
  custoDireto: number;
  fretePercentual?: number;
  tributosPercentual: number;
  valorReferenciaEdital: number;
  precoOfertado?: number;
}): ResultadoPrecificacao {
  return calcularPrecificacaoPorDentro(input);
}

export interface SavedEditalRecord {
  id: string;
  numeroControlePNCP: string;
  numeroEdital: string;
  orgao: string;
  cnpjOrgao?: string | null;
  modalidade: string;
  objeto: string;
  valorEstimado?: number | null;
  dataLimite?: string | null;
  urlOficialPncp?: string;
  itens: SavedEditalItem[];
}

export const CriarPropostaPage: React.FC = () => {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const initialEditalId = searchParams.get('edital') || searchParams.get('noticeId') || '';

  const { selectedCompany, companies } = useCompany();

  const [modoPreenchimento, setModoPreenchimento] = useState<'automatico' | 'manual'>('automatico');
  const [editaisSalvos, setEditaisSalvos] = useState<SavedEditalRecord[]>([]);
  const [loadingSalvos, setLoadingSalvos] = useState(true);
  const [loadingItens, setLoadingItens] = useState(false);
  const [selectedEditalId, setSelectedEditalId] = useState<string>(initialEditalId);

  // Campos de Cabeçalho da Proposta
  const [companyId, setCompanyId] = useState<string>(selectedCompany?.id || '');
  const [tituloProposta, setTituloProposta] = useState<string>('Proposta Comercial Oficial');
  const [orgaoLicitante, setOrgaoLicitante] = useState<string>('');
  const [cnpjOrgao, setCnpjOrgao] = useState<string>('');
  const [numeroCertame, setNumeroCertame] = useState<string>('');
  const [modalidade, setModalidade] = useState<string>('Pregão Eletrônico');
  const [objetoContratacao, setObjetoContratacao] = useState<string>('');
  const [, setUrlOficialPncp] = useState<string>('');
  const inferirModalidadeProposta = (rawMod?: string | null, numero?: string | null, objeto?: string | null): string => {
    const raw = String(rawMod || '').trim();
    const texto = `${raw} ${numero || ''} ${objeto || ''}`
      .toLowerCase()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '');
    if (texto.includes('dispensa') || /\bdl[-\s]?\d+/i.test(texto)) return 'Dispensa Eletrônica';
    if (texto.includes('inexigibilidade')) return 'Inexigibilidade';
    if (texto.includes('concorrencia')) return 'Concorrência Eletrônica';
    if (texto.includes('dialogo competitivo')) return 'Diálogo Competitivo';
    if (texto.includes('leilao')) return 'Leilão';
    if (raw) return raw;
    return 'Pregão Eletrônico';
  };
  const [validadeDias, setValidadeDias] = useState<number>(60);
  const [prazoEntregaDias, setPrazoEntregaDias] = useState<number>(0);
  const [criterioJulgamento] = useState<string>('menor_preco');

  // Parâmetros de Precificação Automatizada e Formação de Custos (Único por Empresa)
  const perfilTributario = useMemo(
    () => resolverPerfilTributarioEmpresa(selectedCompany, objetoContratacao),
    [selectedCompany, objetoContratacao]
  );
  const [tributosPercentual, setTributosPercentual] = useState<number>(8.5);
  const [fretePercentual, setFretePercentual] = useState<number>(0);
  const [freteEditadoManualmente, setFreteEditadoManualmente] = useState<boolean>(false);
  const [condicoesEntrevista, setCondicoesEntrevista] = useState<string[]>([]);
  const [resumoTrExtraido, setResumoTrExtraido] = useState<{
    prazoEntregaTexto?: string;
    localEntregaTexto?: string;
    validadeTexto?: string;
    garantiaPropostaTexto?: string;
    vigenciaTexto?: string;
    exigePocOuAmostra?: boolean;
    alertaGarantia1Pct?: number;
  } | null>(null);

  useEffect(() => {
    setTributosPercentual(perfilTributario.aliquotaPercentual);
  }, [perfilTributario.aliquotaPercentual]);

  const [margemAplicada, setMargemAplicada] = useState<'minimo' | 'competitivo' | 'teto' | null>(null);
  const [itemFornecedorAberto, setItemFornecedorAberto] = useState<SavedEditalItem | null>(null);

  // Tabela Oficial de Itens
  const [itensTabela, setItensTabela] = useState<SavedEditalItem[]>([
    {
      numeroItem: 1,
      descricao: '',
      unidadeMedida: 'UN',
      quantidade: 1,
      custoDiretoUnitario: 0,
      valorUnitarioEstimado: 0,
      valorUnitarioProposto: 0,
      marcaModelo: '',
    },
  ]);

  const [salvando, setSalvando] = useState(false);
  const [exportandoFormato, setExportandoFormato] = useState<'docx' | 'pdf' | null>(null);
  const [erroIa, setErroIa] = useState<string | null>(null);
  const ITENS_POR_PAGINA = 25;
  const [paginaItens, setPaginaItens] = useState(1);
  const totalPaginasItens = Math.max(1, Math.ceil(itensTabela.length / ITENS_POR_PAGINA));
  const paginaItensSegura = Math.min(paginaItens, totalPaginasItens);
  const inicioPaginaItens = (paginaItensSegura - 1) * ITENS_POR_PAGINA;
  const itensTabelaPaginados = itensTabela.slice(inicioPaginaItens, inicioPaginaItens + ITENS_POR_PAGINA);

  const handleExportarArquivoOficial = async (formato: 'docx' | 'pdf') => {
    setExportandoFormato(formato);
    try {
      const payloadExportacao = {
        companyId: companyId || undefined,
        titulo: tituloProposta,
        orgaoLicitante,
        cnpjOrgao,
        numeroEdital: numeroCertame,
        modalidade,
        objeto: objetoContratacao,
        validadeDias,
        prazoEntregaDias,
        itens: itensTabela,
      };
      const targetId = selectedEditalId || 'preview';
      const res =
        formato === 'docx'
          ? await propostasApi.exportarDocx(targetId, payloadExportacao)
          : await propostasApi.exportarPdf(targetId, payloadExportacao);

      const mime =
        formato === 'docx'
          ? 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'
          : 'application/pdf';
      const blob = new Blob([res.data], { type: mime });
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = `Proposta_Comercial_${(numeroCertame || 'Oficial').replace(/[^a-zA-Z0-9_-]/g, '_')}.${formato}`;
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      URL.revokeObjectURL(url);
      toast.success(
        formato === 'docx'
          ? 'Proposta oficial em Word (.docx) baixada com sucesso!'
          : 'Proposta oficial em PDF baixada com sucesso!'
      );
    } catch (err: any) {
      toast.error(
        err?.response?.data?.message ||
        `Não foi possível exportar a proposta em ${formato.toUpperCase()}.`
      );
    } finally {
      setExportandoFormato(null);
    }
  };

  useEffect(() => {
    if (selectedCompany?.id) {
      setCompanyId(selectedCompany.id);
    } else if (Array.isArray(companies) && companies.length > 0 && !companyId) {
      setCompanyId(companies[0].id);
    }
  }, [selectedCompany, companies, companyId]);

  // Verifica se o usuário veio do Catálogo / Banco de Fornecedores clicando em [Usar na Proposta]
  useEffect(() => {
    try {
      const rawInsumo = sessionStorage.getItem('expertise_insumo_proposta');
      if (rawInsumo) {
        const insumo = JSON.parse(rawInsumo);
        sessionStorage.removeItem('expertise_insumo_proposta');
        if (insumo && insumo.nome) {
          const precoBase = Number(insumo.precoAtacado ?? insumo.precoMinimoLicitacao ?? insumo.custoBase ?? 0);
          setItensTabela((prev) => {
            const filtrados = prev.filter((i) => i.descricao.trim() !== '');
            return [
              ...filtrados,
              {
                numeroItem: filtrados.length + 1,
                descricao: insumo.nome,
                unidadeMedida: insumo.unidadeMedida || 'UN',
                quantidade: 1,
                custoDiretoUnitario: precoBase,
                valorUnitarioEstimado: precoBase > 0 ? Number((precoBase * 1.35).toFixed(2)) : 0,
                valorUnitarioProposto: precoBase > 0 ? Number((precoBase * (1 + tributosPercentual / 100) * 1.10).toFixed(2)) : 0,
                marcaModelo: insumo.razaoSocial || insumo.sku || '',
              },
            ];
          });
          toast.success(`Insumo "${insumo.nome}" importado do Catálogo para a proposta!`);
        }
      }
    } catch {
      // ignora erro de parse
    }
  }, []);

  // Ao montar a tela, dispara GET /api/licitacoes/salvos automaticamente
  useEffect(() => {
    let active = true;
    setLoadingSalvos(true);

    const carregarEditaisSalvos = async () => {
      const registros: SavedEditalRecord[] = [];

      // 1. Consulta oficial GET /api/licitacoes/salvos
      try {
        const res = await licitacoesApi.listarSalvos();
        const data = res.data?.data || [];
        if (Array.isArray(data)) {
          for (const item of data) {
            if (item && item.id && !registros.some((r) => r.id === item.id)) {
              const mappedItens: SavedEditalItem[] = Array.isArray(item.itens)
                ? ordenarItensPorNumero(
                  item.itens.map((it: any, idx: number) => {
                    const est = Number((Number(it.valorUnitarioEstimado ?? it.estimatedUnitPrice ?? 0) || 0).toFixed(2));
                    const custoDir = Number((Number(it.custoDiretoUnitario ?? 0) || 0).toFixed(2));
                    return {
                      id: it.id,
                      numeroItem: Number(it.numeroItem ?? it.itemNumber ?? idx + 1),
                      descricao: String(it.descricao || it.description || `Item ${idx + 1}`),
                      unidadeMedida: String(it.unidadeMedida || it.unit || 'UN'),
                      quantidade: Number(it.quantidade ?? it.quantity ?? 1),
                      custoDiretoUnitario: custoDir,
                      valorUnitarioEstimado: est,
                      valorUnitarioProposto: 0,
                      marcaModelo: '',
                    };
                  })
                )
                : [];

              registros.push({
                id: item.id,
                numeroControlePNCP: item.numeroControlePNCP || item.id,
                numeroEdital: item.numeroEdital || item.numeroControlePNCP || `Edital #${String(item.id).slice(0, 8)}`,
                orgao: item.orgao || 'Órgão Licitante',
                cnpjOrgao: item.cnpjOrgao,
                modalidade: inferirModalidadeProposta(item.modalidade, item.numeroEdital || item.numeroControlePNCP, item.objeto),
                objeto: item.objeto || '',
                valorEstimado: item.valorEstimado != null ? Number(item.valorEstimado) : null,
                dataLimite: item.dataLimite || item.dataAbertura || null,
                urlOficialPncp: item.urlOficialPncp || buildOfficialPncpPortalUrl(item),
                itens: mappedItens,
              });
            }
          }
        }
      } catch {
        // Fallback silencioso para CRM e localStorage
      }

      // 2. Complementa com Pipeline CRM
      try {
        const resCrm = await crmApi.getOportunidades();
        const crmList = resCrm.data?.data || [];
        if (Array.isArray(crmList)) {
          for (const row of crmList) {
            const ed = row.notice || row.edital || row.procurementNotice;
            if (ed && ed.id && !registros.some((r) => r.id === ed.id)) {
              registros.push({
                id: ed.id,
                numeroControlePNCP: ed.externalId || ed.noticeNumber || ed.id,
                numeroEdital: ed.noticeNumber || ed.numeroProcesso || `Edital #${String(ed.id).slice(0, 8)}`,
                orgao: ed.buyerName || ed.orgao || 'Órgão Licitante',
                cnpjOrgao: ed.buyerDocument || ed.cnpjOrgao,
                modalidade: inferirModalidadeProposta(ed.modality || ed.modalidade, ed.noticeNumber || ed.numeroProcesso, ed.object || ed.objeto),
                objeto: ed.object || ed.objeto || '',
                valorEstimado: ed.estimatedValue != null ? Number(ed.estimatedValue) : null,
                dataLimite: ed.closingAt || ed.openingAt || null,
                urlOficialPncp: buildOfficialPncpPortalUrl(ed),
                itens: [],
              });
            }
          }
        }
      } catch {
        // ignora erro secundário
      }

      // 3. Complementa com cache local imediato (expertise_editais_salvos_detalhes)
      try {
        const cached = JSON.parse(localStorage.getItem('expertise_editais_salvos_detalhes') || '[]');
        if (Array.isArray(cached)) {
          for (const ed of cached) {
            if (ed && ed.id && !registros.some((r) => r.id === ed.id)) {
              registros.push({
                id: ed.id,
                numeroControlePNCP: ed.numeroControlePNCP || ed.id,
                numeroEdital: ed.numeroEdital || `Edital #${String(ed.id).slice(0, 8)}`,
                orgao: ed.orgao || 'Órgão Licitante',
                cnpjOrgao: ed.cnpjOrgao,
                modalidade: inferirModalidadeProposta(ed.modalidade, ed.numeroEdital || ed.numeroControlePNCP, ed.objeto),
                objeto: ed.objeto || '',
                valorEstimado: ed.valorEstimado != null ? Number(ed.valorEstimado) : null,
                dataLimite: ed.dataCertame || null,
                urlOficialPncp: ed.urlOficialPncp || buildOfficialPncpPortalUrl(ed),
                itens: Array.isArray(ed.itens) ? ed.itens : [],
              });
            }
          }
        }
      } catch {
        // ignora erro de storage
      }

      if (!active) return;
      if (initialEditalId && !registros.some((r) => r.id === initialEditalId || r.numeroControlePNCP === initialEditalId)) {
        try {
          const nRes = await api.get(`/notices/${encodeURIComponent(initialEditalId)}`);
          const n = nRes.data?.data || nRes.data;
          if (n && n.id) {
            const itensN: SavedEditalItem[] = Array.isArray(n.items)
              ? n.items.map((it: any, idx: number) => {
                const est = Number((Number(it.unitValue ?? it.valorUnitarioEstimado ?? 0) || 0).toFixed(2));
                const custoDir = 0;
                return {
                  id: it.id,
                  numeroItem: Number(it.itemNumber ?? it.numeroItem ?? idx + 1),
                  descricao: String(it.description || it.descricao || `Item ${idx + 1}`),
                  unidadeMedida: String(it.unit || it.unidade || 'UN'),
                  quantidade: Number(it.quantity ?? it.quantidade ?? 1),
                  custoDiretoUnitario: custoDir,
                  valorUnitarioEstimado: est,
                  valorUnitarioProposto: 0,
                  marcaModelo: '',
                };
              })
              : [];
            registros.unshift({
              id: n.id,
              numeroControlePNCP: n.numeroControlePncp || n.externalId || n.id,
              numeroEdital: n.noticeNumber || n.numeroEdital || n.numeroControlePncp || 'Edital Oficial',
              orgao: n.buyerName || n.agency || n.orgao || 'Órgão Licitante',
              cnpjOrgao: n.agencyCnpj,
              objeto: n.object || n.objeto || 'Objeto conforme Termo de Referência',
              valorEstimado: n.estimatedValue ? Number(n.estimatedValue) : undefined,
              modalidade: inferirModalidadeProposta(n.modality, n.noticeNumber || n.numeroEdital, n.object || n.objeto),
              itens: itensN,
            } as any);
          }
        } catch {
          // segue sem bloquear
        }
      }
      setEditaisSalvos(registros);
      setLoadingSalvos(false);

      // Seleciona automaticamente o edital da URL ou o primeiro salvo se estiver em Puxar do Edital
      const targetId = initialEditalId || (registros.length > 0 ? registros[0].id : '');
      if (targetId) {
        const found = registros.find((r) => r.id === targetId || r.numeroControlePNCP === targetId);
        if (found) {
          void aplicarEditalSelecionado(found);
        }
      }
    };

    void carregarEditaisSalvos();

    return () => {
      active = false;
    };
  }, [initialEditalId]);

  const aplicarEditalSelecionado = async (edital: SavedEditalRecord) => {
    setSelectedEditalId(edital.id);
    setOrgaoLicitante(edital.orgao || '');
    setCnpjOrgao(edital.cnpjOrgao || '');
    setNumeroCertame(edital.numeroEdital || edital.numeroControlePNCP || '');
    setModalidade(inferirModalidadeProposta(edital.modalidade, edital.numeroEdital || edital.numeroControlePNCP, edital.objeto));
    setObjetoContratacao(edital.objeto || '');
    setUrlOficialPncp(edital.urlOficialPncp || buildOfficialPncpPortalUrl(edital));
    setTituloProposta(`Proposta Comercial — ${edital.numeroEdital || edital.orgao}`);
    setValidadeDias(60);
    setPrazoEntregaDias(0);
    setErroIa(null);
    setResumoTrExtraido(null);

    // Ponte automática Leitor/TR → Proposta: puxa prazo de entrega, validade, local, garantia e alertas do Termo de Referência
    void noticesApi
      .deepRead(edital.id, false, companyId || undefined)
      .then((deepRes) => {
        const dd = deepRes?.data?.data || deepRes?.data;
        const secoes = dd?.specs?.secoes;
        if (!secoes) return;

        const prazoEntregaTxt = String(secoes?.condicoesEntregaExecucao?.prazoEntrega || '').trim();
        const localEntregaTxt = String(secoes?.condicoesEntregaExecucao?.localEntrega || '').trim();
        const validadeTxt = String(secoes?.regrasDisputaProposta?.validadeProposta || '').trim();
        const garantiaPropTxt = String((secoes?.financeiroEContrato as any)?.garantiaProposta || '').trim();
        const vigenciaTxt = String(secoes?.financeiroEContrato?.vigenciaContrato || '').trim();
        const amostraTxt = String(secoes?.condicoesEntregaExecucao?.detalhesAmostra || '').trim();

        const matchEntrega = prazoEntregaTxt.match(/(\d{1,3})\s*(?:\([^)]+\)\s*)?dias/i);
        if (matchEntrega) {
          const diasTr = Number(matchEntrega[1]);
          if (diasTr >= 1 && diasTr <= 365) {
            setPrazoEntregaDias(diasTr);
          }
        }

        const matchValidade = validadeTxt.match(/(\d{1,3})\s*(?:\([^)]+\)\s*)?dias/i);
        if (matchValidade) {
          const valTr = Number(matchValidade[1]);
          if (valTr >= 1 && valTr <= 365) {
            if (valTr > 0) setValidadeDias(valTr);
          }
        }

        const exigeGarantia1Pct = /obrigat[óo]ri|1%|art\.?\s*58|cau[cç][aã]o/i.test(garantiaPropTxt);
        const valorEst = Number(edital.valorEstimado || 0);
        const exigePoc = Boolean(amostraTxt && !/n[ãa]o exigid|n[ãa]o especificado/i.test(amostraTxt));

        setResumoTrExtraido({
          prazoEntregaTexto: prazoEntregaTxt && !/n[ãa]o especificado/i.test(prazoEntregaTxt) ? prazoEntregaTxt : undefined,
          localEntregaTexto: localEntregaTxt && !/n[ãa]o especificado/i.test(localEntregaTxt) ? localEntregaTxt : undefined,
          validadeTexto: validadeTxt && !/n[ãa]o especificado/i.test(validadeTxt) ? validadeTxt : undefined,
          garantiaPropostaTexto: garantiaPropTxt && !/n[ãa]o exigid|n[ãa]o especificado/i.test(garantiaPropTxt) ? garantiaPropTxt : undefined,
          vigenciaTexto: vigenciaTxt && !/n[ãa]o especificado/i.test(vigenciaTxt) ? vigenciaTxt : undefined,
          exigePocOuAmostra: exigePoc,
          alertaGarantia1Pct: exigeGarantia1Pct && valorEst > 0 ? Number((valorEst * 0.01).toFixed(2)) : undefined,
        });
      })
      .catch(() => {
        // Mantém valores padrão caso deepRead ainda não esteja disponível
      });

    if (edital.itens && edital.itens.length > 0) {
      setItensTabela(autoPrecificarItens(edital.itens));
      return;
    }

    // Busca itens oficiais do edital no backend/PNCP
    setLoadingItens(true);
    try {
      const resItens = await licitacoesApi.obterItens(edital.id);
      const rawItens = resItens.data?.data || resItens.data?.items || [];
      if (Array.isArray(rawItens) && rawItens.length > 0) {
        const normalizados: SavedEditalItem[] = ordenarItensPorNumero(
          rawItens.map((it: any, idx: number) => {
            const est = Number(
              (
                Number(
                  it.valorUnitarioEstimado ??
                  it.estimatedUnitPrice ??
                  it.valorUnitario ??
                  0
                ) || 0
              ).toFixed(2)
            );
            const custoDir = Number((Number(it.custoDiretoUnitario ?? 0) || 0).toFixed(2));
            return {
              id: it.id,
              numeroItem: Number(it.numeroItem ?? it.itemNumber ?? idx + 1),
              descricao: String(it.descricao || it.description || it.materialOuServicoNome || `Item ${idx + 1}`),
              unidadeMedida: String(it.unidadeMedida || it.unit || 'UN'),
              quantidade: Number(it.quantidade ?? it.quantity ?? 1),
              custoDiretoUnitario: custoDir,
              valorUnitarioEstimado: est,
              valorUnitarioProposto: 0,
              marcaModelo: '',
            };
          })
        );
        setItensTabela(autoPrecificarItens(normalizados));
        setPaginaItens(1);
      } else {
        const valorRef = Number((Number(edital.valorEstimado || 0) || 0).toFixed(2));
        setItensTabela([
          {
            numeroItem: 1,
            descricao: edital.objeto || 'Lote Único — Fornecimento conforme Termo de Referência',
            unidadeMedida: 'UN',
            quantidade: 1,
            custoDiretoUnitario: 0,
            valorUnitarioEstimado: valorRef,
            valorUnitarioProposto: 0,
            marcaModelo: '',
          },
        ]);
      }
    } catch {
      const valorRef = Number(edital.valorEstimado || 0);
      setItensTabela([
        {
          numeroItem: 1,
          descricao: edital.objeto || 'Item 1 — Especificação conforme Termo de Referência',
          unidadeMedida: 'UN',
          quantidade: 1,
          custoDiretoUnitario: 0,
          valorUnitarioEstimado: valorRef,
          valorUnitarioProposto: 0,
          marcaModelo: '',
        },
      ]);
    } finally {
      setLoadingItens(false);
    }
  };

  const handleSelectChange = (e: React.ChangeEvent<HTMLSelectElement>) => {
    const id = e.target.value;
    setSelectedEditalId(id);
    const found = editaisSalvos.find((item) => item.id === id);
    if (found) {
      void aplicarEditalSelecionado(found);
    }
  };

  const estimativaFreteAuto = useMemo(
    () =>
      estimarFreteAutomatico(
        objetoContratacao,
        itensTabela,
        selectedCompany?.ufSede || selectedCompany?.uf,
        null
      ),
    [objetoContratacao, itensTabela, selectedCompany?.ufSede, selectedCompany?.uf]
  );

  useEffect(() => {
    if (!freteEditadoManualmente) {
      setFretePercentual(estimativaFreteAuto.fretePercentual);
    }
  }, [estimativaFreteAuto.fretePercentual, freteEditadoManualmente]);

  const calcularPrecoUnitarioPorMargem = (
    item: SavedEditalItem,
    tipoMargem: 'minimo' | 'competitivo' | 'teto',
    aliquotaTributos: number,
    aliquotaFrete: number = fretePercentual
  ): number => {
    const ref = Number(item.valorUnitarioEstimado || 0);
    const custoDireto = Number(
      item.custoDiretoUnitario !== undefined && item.custoDiretoUnitario !== null
        ? item.custoDiretoUnitario
        : ref > 0
          ? 0
          : 0
    );
    const resultado = calcularPrecificacaoProposta({
      custoDireto,
      fretePercentual: aliquotaFrete,
      tributosPercentual: aliquotaTributos,
      valorReferenciaEdital: ref,
    });
    if (tipoMargem === 'minimo') return resultado.precoMinimo;
    if (tipoMargem === 'competitivo') return resultado.precoCompetitivo;
    return resultado.precoTeto > 0 ? resultado.precoTeto : Number((resultado.custoBase * 1.35).toFixed(2));
  };

  const handleAplicarMargemRapida = (tipoMargem: 'minimo' | 'competitivo' | 'teto') => {
    setMargemAplicada(tipoMargem);
    setItensTabela((prev) => {
      const atualizados = ordenarItensPorNumero(
        prev.map((item) => {
          const ref = Number(item.valorUnitarioEstimado || 0);
          const custoDireto =
            item.custoDiretoUnitario !== undefined && Number(item.custoDiretoUnitario) > 0
              ? Number(item.custoDiretoUnitario)
              : ref > 0
                ? 0
                : 100;
          const itemComCusto = { ...item, custoDiretoUnitario: custoDireto };
          return {
            ...itemComCusto,
            valorUnitarioProposto: calcularPrecoUnitarioPorMargem(
              itemComCusto,
              tipoMargem,
              tributosPercentual,
              fretePercentual
            ),
          };
        })
      );

      const custoTotal = atualizados.reduce(
        (acc, it) => acc + Number(it.quantidade || 0) * Number(it.custoDiretoUnitario || 0),
        0
      );
      const refTotal = atualizados.reduce(
        (acc, it) => acc + Number(it.quantidade || 0) * Number(it.valorUnitarioEstimado || 0),
        0
      );
      const propTotal = atualizados.reduce(
        (acc, it) => acc + Number(it.quantidade || 0) * Number(it.valorUnitarioProposto || 0),
        0
      );

      void propostasApi
        .calcularPrecificacao({
          custoDireto: Number(custoTotal.toFixed(2)),
          tributosPercentual,
          valorReferenciaEdital: Number(refTotal.toFixed(2)),
          precoOfertado: Number(propTotal.toFixed(2)),
        })
        .catch(() => {
          // Cálculo local já garante operação instantânea
        });

      return atualizados;
    });
  };

  const handleAlterarAliquotaTributos = (novaAliquota: number) => {
    const aliquotaSegura = Math.max(0, Math.min(60, Number(novaAliquota) || 0));
    setTributosPercentual(aliquotaSegura);
    if (margemAplicada === 'minimo' || margemAplicada === 'competitivo') {
      setItensTabela((prev) =>
        prev.map((item) => ({
          ...item,
          valorUnitarioProposto: calcularPrecoUnitarioPorMargem(
            item,
            margemAplicada,
            aliquotaSegura,
            fretePercentual
          ),
        }))
      );
    }
  };

  const handleAlterarFrete = (novoFrete: number, manual = true) => {
    const freteSeguro = Math.max(0, Math.min(60, Number(novoFrete) || 0));
    if (manual) setFreteEditadoManualmente(true);
    setFretePercentual(freteSeguro);
    if (margemAplicada === 'minimo' || margemAplicada === 'competitivo') {
      setItensTabela((prev) =>
        prev.map((item) => ({
          ...item,
          valorUnitarioProposto: calcularPrecoUnitarioPorMargem(
            item,
            margemAplicada,
            tributosPercentual,
            freteSeguro
          ),
        }))
      );
    }
  };

  const autoPrecificarItens = (lista: SavedEditalItem[]): SavedEditalItem[] => {
    const imp = Number(tributosPercentual || 6);
    const frt = Number(fretePercentual || 3);
    const divisor = Math.max(0.2, 1 - (imp + frt + 15) / 100);
    return ordenarItensPorNumero(lista).map((it) => {
      const est = Number(it.valorUnitarioEstimado || 0);
      const custo = Number(it.custoDiretoUnitario || 0);
      let prop = Number(it.valorUnitarioProposto || 0);
      // Nunca fabricar custo automático sem valor informado pelo usuário
      if (prop <= 0 && custo > 0) {
        const calc = Number((custo / divisor).toFixed(2));
        prop = est > 0 ? Math.min(Number((est * 0.95).toFixed(2)), calc) : calc;
      }
      return {
        ...it,
        custoDiretoUnitario: custo,
        valorUnitarioProposto: custo > 0 ? prop : 0,
      };
    });
  };

  const handleAplicarEstrategiaEntrevista = (estrategia: 'teto_95' | 'competitivo' | 'minimo') => {
    if (estrategia === 'teto_95') {
      setMargemAplicada(null);
      setItensTabela((prev) =>
        ordenarItensPorNumero(
          prev.map((item) => {
            const ref = Number(item.valorUnitarioEstimado || 0);
            const custoBase = Number(item.custoDiretoUnitario || 0);
            return {
              ...item,
              custoDiretoUnitario: custoBase,
              valorUnitarioProposto: custoBase > 0 && ref > 0 ? Number((ref * 0.95).toFixed(2)) : Number(item.valorUnitarioProposto || 0),
            };
          })
        )
      );
      return;
    }
    handleAplicarMargemRapida(estrategia);
  };

  const handleAtualizarItem = (index: number, field: keyof SavedEditalItem, value: string | number) => {
    setItensTabela((prev) =>
      prev.map((item, idx) => {
        if (idx !== index) return item;
        const atualizado: SavedEditalItem = {
          ...item,
          [field]: value,
        };
        if (
          (field === 'custoDiretoUnitario' || field === 'valorUnitarioEstimado') &&
          margemAplicada
        ) {
          atualizado.valorUnitarioProposto = calcularPrecoUnitarioPorMargem(
            atualizado,
            margemAplicada,
            tributosPercentual
          );
        }
        return atualizado;
      })
    );
  };

  const handleAdicionarItem = () => {
    setItensTabela((prev) => [
      ...prev,
      {
        numeroItem: prev.length + 1,
        descricao: '',
        unidadeMedida: 'UN',
        quantidade: 1,
        custoDiretoUnitario: 0,
        valorUnitarioEstimado: 0,
        valorUnitarioProposto: 0,
        marcaModelo: '',
      },
    ]);
  };

  const handleRemoverItem = (index: number) => {
    if (itensTabela.length <= 1) {
      toast.error('A proposta deve conter pelo menos 1 item.');
      return;
    }
    setItensTabela((prev) =>
      prev
        .filter((_, idx) => idx !== index)
        .map((item, idx) => ({ ...item, numeroItem: idx + 1 }))
    );
  };

  const custoDiretoTotal = useMemo(
    () =>
      itensTabela.reduce(
        (acc, it) => acc + Number(it.quantidade || 0) * Number(it.custoDiretoUnitario || 0),
        0
      ),
    [itensTabela]
  );

  const valorTotalEstimado = useMemo(
    () =>
      itensTabela.reduce(
        (acc, it) => acc + Number(it.quantidade || 0) * Number(it.valorUnitarioEstimado || 0),
        0
      ),
    [itensTabela]
  );

  const valorTotalProposto = useMemo(
    () =>
      itensTabela.reduce(
        (acc, it) => acc + Number(it.quantidade || 0) * Number(it.valorUnitarioProposto || 0),
        0
      ),
    [itensTabela]
  );

  const precificacaoGlobal = useMemo(
    () =>
      calcularPrecificacaoPorDentro({
        custoDireto: custoDiretoTotal,
        fretePercentual,
        tributosPercentual,
        valorReferenciaEdital: valorTotalEstimado,
        precoOfertado: valorTotalProposto,
      }),
    [custoDiretoTotal, fretePercentual, tributosPercentual, valorTotalEstimado, valorTotalProposto]
  );

  const possuiItemInexequivel = useMemo(
    () =>
      itensTabela.some((it) => {
        const custoUnit = Number(it.custoDiretoUnitario || 0);
        if (custoUnit <= 0) return false;
        const calcItem = calcularPrecificacaoPorDentro({
          custoDireto: custoUnit,
          fretePercentual,
          tributosPercentual,
          valorReferenciaEdital: Number(it.valorUnitarioEstimado || 0),
          precoOfertado: Number(it.valorUnitarioProposto || 0),
        });
        return calcItem.statusExequibilidade === 'Risco de Inexequibilidade (Sinal Vermelho)';
      }),
    [itensTabela, fretePercentual, tributosPercentual]
  );

  const statusExequibilidade = useMemo<
    'Exequível (Sinal Verde)' | 'Risco de Inexequibilidade (Sinal Vermelho)'
  >(() => {
    if (
      possuiItemInexequivel ||
      precificacaoGlobal.statusExequibilidade === 'Risco de Inexequibilidade (Sinal Vermelho)'
    ) {
      return 'Risco de Inexequibilidade (Sinal Vermelho)';
    }
    return 'Exequível (Sinal Verde)';
  }, [possuiItemInexequivel, precificacaoGlobal.statusExequibilidade]);

  const margemLiquidaRealPercentual = precificacaoGlobal.margemLiquidaPercentual;

  const descontoPercentual = useMemo(() => {
    if (valorTotalEstimado <= 0 || valorTotalProposto <= 0) return 0;
    return Math.max(0, ((valorTotalEstimado - valorTotalProposto) / valorTotalEstimado) * 100);
  }, [valorTotalEstimado, valorTotalProposto]);

  const formatMoeda = (val: number) =>
    new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(Number(val) || 0);

  const handleGerarProposta = async (e: React.FormEvent) => {
    e.preventDefault();

    if (!orgaoLicitante.trim() && !selectedEditalId) {
      toast.error('Selecione um edital salvo ou informe o Órgão Licitante.');
      return;
    }

    // Compatibilidade de ramo tratada de forma orientativa sem bloquear o usuario.

    if (Array.isArray(itensTabela) && itensTabela.length > 0) {
      const itensSemCusto = itensTabela.filter((it: any) => Number(it?.custoDiretoUnitario || 0) <= 0);
      if (itensSemCusto.length > 0) {
        toast.error(
          `Informe o custo direto unitário (maior que R$ 0,00) em todos os ${itensSemCusto.length} item(ns) antes de salvar a proposta. Isso evita margem fictícia e risco de inexequibilidade.`,
        );
        return;
      }
    }

    setSalvando(true);
    setErroIa(null);

    try {
      if (!companyId) {
        toast.error('Selecione ou cadastre uma empresa ativa para vincular a proposta.');
        setSalvando(false);
        return;
      }

      const garantiaTexto = (condicoesEntrevista as any)?.garantiaTexto || undefined;
      const regimeRotulo =
        (perfilTributario as any)?.regimeLabel ||
        (perfilTributario as any)?.descricao ||
        (perfilTributario as any)?.regime ||
        'Regime da Empresa';
      const obsEntrevista = [
        (condicoesEntrevista as any)?.origemFornecimento
          ? `Origem/Execução: ${(condicoesEntrevista as any).origemFornecimento}`
          : '',
        `Regime Tributário: ${regimeRotulo} (${tributosPercentual.toFixed(1)}%)`,
        `Frete/Logística: ${fretePercentual.toFixed(1)}%`,
      ]
        .filter(Boolean)
        .join(' | ');

      // Sempre cria a proposta preservando 100% dos dados preenchidos e calculados na Entrevista
      const resDraft = await propostasApi.criarRascunho({
        companyId,
        procurementNoticeId: selectedEditalId || undefined,
        titulo: tituloProposta.trim() || `Proposta Comercial — ${numeroCertame || orgaoLicitante}`,
        validadeDias: Number(validadeDias) || 60,
        prazoEntregaDias: Number(prazoEntregaDias) || 0,
        garantia: garantiaTexto,
        observacoes: obsEntrevista || undefined,
        bdiGeral: Math.min(100, Number((tributosPercentual + fretePercentual).toFixed(2))),
        criterioJulgamento,
      } as any);

      const newProposalId = resDraft.data?.data?.id;

      // Persiste integralmente cada item calculado (custo direto, tributos, margem e preço unitário ofertado)
      if (newProposalId && Array.isArray(itensTabela) && itensTabela.length > 0) {
        for (let idx = 0; idx < itensTabela.length; idx++) {
          const it = itensTabela[idx] as any;
          const qtd = Number(it.quantidade) > 0 ? Number(it.quantidade) : 1;
          const custoUnit = Math.max(0, Number(it.custoDiretoUnitario) || 0);
          const precoUnit = Number((Number(it.valorUnitarioProposto) || 0).toFixed(2));
          const precoTotal = Number((precoUnit * qtd).toFixed(2));
          const calcItem = calcularPrecificacaoPorDentro({
            custoDireto: custoUnit,
            fretePercentual,
            tributosPercentual,
            valorReferenciaEdital: Number(it.valorUnitarioEstimado) || precoUnit,
            precoOfertado: precoUnit,
          });
          await propostasApi.adicionarItem(newProposalId, {
            numero: String(it.numeroItem || idx + 1),
            descricao: String(it.descricao || `Item ${idx + 1}`).trim().slice(0, 2000),
            unidade: String(it.unidadeMedida || it.unidade || 'UN').trim().slice(0, 20) || 'UN',
            quantidade: qtd,
            marca: it.marca || undefined,
            modelo: it.modelo || undefined,
            custoDireto: custoUnit,
            custoUnitario: custoUnit,
            tributosPercentual,
            bdiPercentual: Math.min(100, Number((tributosPercentual + fretePercentual).toFixed(2))),
            margemLucroPercentual: Math.max(0, Math.min(100, Number(calcItem.margemLiquidaPercentual.toFixed(2)))),
            precoUnitarioProposto: precoUnit,
            valorUnitario: precoUnit,
            precoTotalProposto: precoTotal,
          } as any);
        }
      }

      toast.success('Proposta salva com todos os custos, tributos e preços da entrevista!');
      if (newProposalId) {
        navigate(`/fornecedor/propostas/${newProposalId}`);
      } else {
        navigate('/propostas');
      }
    } catch (error: any) {
      const msg = error?.response?.data?.message || 'Não foi possível concluir a geração automática agora.';
      setErroIa(msg);
      toast.error(msg);
    } finally {
      setSalvando(false);
    }
  };

  const isCampoSomenteLeitura = modoPreenchimento === 'automatico' && Boolean(selectedEditalId);

  return (
    <div className="min-h-screen bg-[#F8FAFC] text-[#334155] p-6 lg:p-8">
      <div className="w-full space-y-5">
        {/* TOPO E CHAVE SELETORA DE MODO */}
        <div className="bg-white border border-slate-200 rounded-2xl p-6 shadow-xs flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
          <div className="space-y-1">
            <button
              type="button"
              onClick={() => navigate('/fornecedor/propostas')}
              className="inline-flex items-center gap-1.5 text-xs font-bold text-slate-500 hover:text-[#0B192C] transition-colors mb-1 cursor-pointer"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              Voltar para Minhas Propostas
            </button>
            <h1 className="text-2xl font-bold text-[#0B192C] tracking-tight">
              Nova Proposta Comercial
            </h1>
            <p className="text-sm text-[#334155]">
              Os dados da sua empresa e do edital já vêm preenchidos automaticamente para você revisar e baixar a proposta oficial.
            </p>
          </div>

          {/* CHAVE SELETORA: [Modo Automático] vs [Digitar Livre] + BOTÕES DE EXPORTAÇÃO OFICIAL */}
          <div className="flex flex-wrap items-center gap-3 self-start lg:self-auto">
            {/* BOTÃO PRIMÁRIO: BAIXAR PROPOSTA EM WORD (.DOCX) */}
            <button
              type="button"
              onClick={() => void handleExportarArquivoOficial('docx')}
              disabled={exportandoFormato !== null}
              className="btn-exportar-word inline-flex items-center gap-1.5 px-4 py-2 bg-[#0B192C] hover:bg-slate-800 text-white text-xs font-bold rounded-xl shadow-xs transition-all cursor-pointer disabled:opacity-50"
              title="Exportar proposta oficial formatada em Word (.docx)"
            >
              {exportandoFormato === 'docx' ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin text-orange-400" />
              ) : null}
              <span>Baixar Proposta em Word</span>
            </button>
            <button
              type="button"
              onClick={() => void handleExportarArquivoOficial('pdf')}
              disabled={exportandoFormato !== null}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-white border border-slate-300 hover:bg-slate-50 text-slate-700 text-xs font-bold rounded-xl shadow-2xs transition-all cursor-pointer disabled:opacity-50"
              title="Exportar proposta oficial em PDF"
            >
              {exportandoFormato === 'pdf' ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin text-brand-blue" />
              ) : null}
              <span>Baixar Proposta em PDF</span>
            </button>

            <div
              role="group"
              aria-label="Modo de preenchimento da proposta"
              className="inline-flex items-center bg-slate-100 p-1.5 rounded-xl border border-slate-200"
            >
              <button
                type="button"
                onClick={() => setModoPreenchimento('automatico')}
                className={`flex items-center gap-2 px-4 py-2 rounded-lg text-xs font-bold transition-all cursor-pointer ${modoPreenchimento === 'automatico'
                  ? 'bg-[#0B192C] text-white shadow-xs'
                  : 'text-slate-600 hover:text-[#0B192C]'
                  }`}
              >
                <FileCheck className="w-3.5 h-3.5 text-emerald-400" />
                Modo Automático
              </button>
              <button
                type="button"
                onClick={() => setModoPreenchimento('manual')}
                className={`flex items-center gap-2 px-4 py-2 rounded-lg text-xs font-bold transition-all cursor-pointer ${modoPreenchimento === 'manual'
                  ? 'bg-[#0B192C] text-white shadow-xs'
                  : 'text-slate-600 hover:text-[#0B192C]'
                  }`}
              >
                <Edit3 className="w-3.5 h-3.5 text-[#F97316]" />
                Modo Manual
              </button>
            </div>
          </div>
        </div>

        {/* ALERTA DE FALLBACK EM 1 CLIQUE SE OCORRER FALHA */}
        {erroIa && (
          <div className="bg-amber-50 border border-amber-200 rounded-2xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="flex items-start gap-3">
              <AlertCircle className="w-5 h-5 text-amber-600 shrink-0 mt-0.5" />
              <div>
                <p className="text-xs font-bold text-amber-900">{erroIa}</p>
                <p className="text-xs text-amber-700 mt-0.5">
                  Você pode continuar imediatamente no Modo Manual sem perder nenhum dado preenchido.
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => {
                setModoPreenchimento('manual');
                setErroIa(null);
              }}
              className="px-4 py-2 bg-amber-600 hover:bg-amber-700 text-white text-xs font-bold rounded-xl transition-all shrink-0 cursor-pointer"
            >
              Alternar para Modo Manual em 1 Clique
            </button>
          </div>
        )}

        <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
          <div className="bg-white border border-slate-200 rounded-xl px-4 py-3 flex items-center gap-3">
            <span className="w-6 h-6 rounded-full bg-[#0B192C] text-white text-xs font-bold flex items-center justify-center shrink-0">1</span>
            <span className="text-xs text-slate-700"><strong className="text-[#0B192C]">Passo 1:</strong> Escolha o edital salvo para puxar órgão, prazos e itens.</span>
          </div>
          <div className="bg-white border border-slate-200 rounded-xl px-4 py-3 flex items-center gap-3">
            <span className="w-6 h-6 rounded-full bg-[#0B192C] text-white text-xs font-bold flex items-center justify-center shrink-0">2</span>
            <span className="text-xs text-slate-700"><strong className="text-[#0B192C]">Passo 2:</strong> Confira os itens, informe Marca/Modelo e preços abaixo.</span>
          </div>
          <div className="bg-white border border-slate-200 rounded-xl px-4 py-3 flex items-center gap-3">
            <span className="w-6 h-6 rounded-full bg-emerald-600 text-white text-xs font-bold flex items-center justify-center shrink-0">3</span>
            <span className="text-xs text-slate-700"><strong className="text-[#0B192C]">Passo 3:</strong> Baixe em <strong>Word ou PDF</strong> oficial ou salve a proposta.</span>
          </div>
        </div>

        <form onSubmit={handleGerarProposta} className="space-y-6">
          {/* SEÇÃO 1: SELETOR DE EDITAL SALVO NO RADAR */}
          <div className="bg-white border border-slate-200 rounded-2xl p-6 shadow-xs space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-slate-100 pb-4">
              <div className="flex items-center gap-2">
                <FileText className="w-5 h-5 text-[#F97316]" />
                <h2 className="text-base font-bold text-[#0B192C]">
                  1. Selecione o Edital Salvo
                </h2>
              </div>
              {loadingSalvos && (
                <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-500">
                  <Loader2 className="w-3.5 h-3.5 animate-spin text-[#F97316]" />
                  Sincronizando editais salvos...
                </span>
              )}
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-3 gap-4 items-end">
              <div className="lg:col-span-2">
                <label
                  htmlFor="selecione-edital-salvo"
                  className="block text-xs font-bold uppercase tracking-wider text-slate-600 mb-1.5"
                >
                  Selecione o Edital Salvo no Radar
                </label>
                <select
                  id="selecione-edital-salvo"
                  value={selectedEditalId}
                  onChange={handleSelectChange}
                  className="w-full px-3.5 py-2.5 bg-slate-50 border border-slate-300 rounded-xl text-xs font-bold text-[#0B192C] focus:bg-white focus:border-[#0B192C] focus:outline-none transition-all cursor-pointer"
                >
                  <option value="">
                    -- Selecione o Edital Salvo para importar Órgão, Certame, Objeto e Itens --
                  </option>
                  {editaisSalvos.map((ed) => (
                    <option key={ed.id} value={ed.id}>
                      ★ {ed.numeroEdital} — {ed.orgao} ({ed.modalidade})
                    </option>
                  ))}
                </select>
              </div>

              <div className="flex items-center gap-2">
                
              </div>
            </div>
          </div>

          {/* SEÇÃO 2: DADOS DO CERTAME E DA EMPRESA PROPONENTE */}
          <div className="bg-white border border-slate-200 rounded-2xl p-6 shadow-xs space-y-4">
            <div className="flex items-center justify-between border-b border-slate-100 pb-4">
              <div className="flex items-center gap-2">
                <Building2 className="w-5 h-5 text-[#0B192C]" />
                <h2 className="text-base font-bold text-[#0B192C]">
                  2. Dados do Órgão e da Licitação
                </h2>
              </div>
              <span className="text-[11px] font-bold px-2.5 py-1 rounded-md bg-slate-100 text-slate-700">
                {modoPreenchimento === 'automatico'
                  ? 'Preenchimento Automático'
                  : 'Edição Livre Habilitada'}
              </span>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              <div>
                <label className="block text-xs font-bold uppercase tracking-wider text-slate-600 mb-1">
                  Órgão Licitante *
                </label>
                <input
                  type="text"
                  required
                  readOnly={isCampoSomenteLeitura}
                  value={orgaoLicitante}
                  onChange={(e) => setOrgaoLicitante(e.target.value)}
                  placeholder="Ex: Prefeitura Municipal / Ministério..."
                  className={`w-full px-3.5 py-2.5 border border-slate-200 rounded-xl text-xs font-bold text-[#0B192C] focus:outline-none focus:border-[#0B192C] ${isCampoSomenteLeitura ? 'bg-slate-100/80' : 'bg-white'
                    }`}
                />
              </div>

              <div>
                <label className="block text-xs font-bold uppercase tracking-wider text-slate-600 mb-1">
                  Número do Certame / Processo *
                </label>
                <input
                  type="text"
                  required
                  readOnly={isCampoSomenteLeitura}
                  value={numeroCertame}
                  onChange={(e) => setNumeroCertame(e.target.value)}
                  placeholder="Ex: PE 90012/2026"
                  className={`w-full px-3.5 py-2.5 border border-slate-200 rounded-xl text-xs font-bold text-[#0B192C] focus:outline-none focus:border-[#0B192C] ${isCampoSomenteLeitura ? 'bg-slate-100/80' : 'bg-white'
                    }`}
                />
              </div>

              <div>
                <label className="block text-xs font-bold uppercase tracking-wider text-slate-600 mb-1">
                  Modalidade da Contratação
                </label>
                <input
                  type="text"
                  readOnly={isCampoSomenteLeitura}
                  value={modalidade}
                  onChange={(e) => setModalidade(e.target.value)}
                  placeholder="Ex: Pregão Eletrônico"
                  className={`w-full px-3.5 py-2.5 border border-slate-200 rounded-xl text-xs font-bold text-[#0B192C] focus:outline-none focus:border-[#0B192C] ${isCampoSomenteLeitura ? 'bg-slate-100/80' : 'bg-white'
                    }`}
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-bold uppercase tracking-wider text-slate-600 mb-1">
                Objeto da Contratação *
              </label>
              <textarea
                rows={2}
                required
                readOnly={isCampoSomenteLeitura}
                value={objetoContratacao}
                onChange={(e) => setObjetoContratacao(e.target.value)}
                placeholder="Descrição completa do objeto conforme Termo de Referência..."
                className={`w-full px-3.5 py-2.5 border border-slate-200 rounded-xl text-xs font-medium text-[#334155] focus:outline-none focus:border-[#0B192C] ${isCampoSomenteLeitura ? 'bg-slate-100/80' : 'bg-white'
                  }`}
              />
              {(() => {
                const objNorm = String(objetoContratacao || '')
                  .normalize('NFD')
                  .replace(/[\u0300-\u036f]/g, '')
                  .toLowerCase();
                const cnaeBase = [
                  selectedCompany?.cnaePrincipal,
                  ...(Array.isArray((selectedCompany as any)?.cnaesSecundarios) ? (selectedCompany as any).cnaesSecundarios : []),
                ]
                  .filter(Boolean)
                  .join(' ')
                  .normalize('NFD')
                  .replace(/[\u0300-\u036f]/g, '')
                  .toLowerCase();
                if (objNorm.trim().length < 15 || !cnaeBase.trim()) return null;

                const familias: Array<[RegExp, RegExp]> = [
                  [/4781|1411|1412|1413|vestuario|roupa|confecc/, /vestuario|roupa|camiseta|camisa|calca|uniforme|jaleco|fardamento|tecido|poliamida|confecc|estamparia|bordado|calcado|acessorio|bota|botina|sapato|tenis|sandalia|mochila|bone|meia/],
                  [/620|631|software|tecnologia|informatica|sistemas/, /software|sistema|site|portal|aplicativo|ti\b|tecnologia|nuvem|saas|licenca|dados|suporte|informatica/],
                  [/412|421|422|431|432|433|439|711|engenharia|construc/, /obra|engenharia|reforma|construc|paviment|eletric|hidraulic|predial|manutencao/],
                  [/4771|4644|medicamento|farmac|saude|hospital/, /medicamento|farmac|hospital|clinica|odonto|laborator|reagente|seringa|luva/],
                ];
                const bateFamilia = familias.some(([rxCnae, rxObj]) => rxCnae.test(cnaeBase) && rxObj.test(objNorm));
                if (bateFamilia) return null;

                const tokensCnae = cnaeBase
                  .replace(/[^a-z0-9\s]/g, ' ')
                  .split(/\s+/)
                  .filter((w) => w.length >= 4 && !/^\d+$/.test(w) && !new Set(['comercio','varejista','atacadista','servicos','artigos','outros','outras','atividade','atividades','producao','prestacao','geral','gerais']).has(w));
                if (tokensCnae.length === 0 || tokensCnae.some((t) => objNorm.includes(t))) return null;

                return (
                  <div className="rounded-xl border border-amber-200 bg-amber-50/80 px-4 py-2.5 flex items-start gap-2.5 text-xs text-amber-900">
                    <AlertCircle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
                    <div>
                      <strong>Atenção ao ramo de atividade:</strong> Confira se este objeto está coberto pelo CNAE principal ou secundário de{' '}
                      <strong>{selectedCompany?.razaoSocial}</strong> antes de enviar.
                    </div>
                  </div>
                );
              })()}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-4 gap-4 pt-2">
              <div className="sm:col-span-2">
                <label className="block text-xs font-bold uppercase tracking-wider text-slate-600 mb-1">
                  Título Identificador da Proposta
                </label>
                <input
                  type="text"
                  value={tituloProposta}
                  onChange={(e) => setTituloProposta(e.target.value)}
                  className="w-full px-3.5 py-2 bg-white border border-slate-200 rounded-xl text-xs font-bold text-[#0B192C]"
                />
              </div>

              <div>
                <label className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-slate-600 mb-1">
                  <span>Validade da Proposta · dias</span>
                  <InfoTooltip text="Prazo oficial durante o qual seus preços permanecem congelados para o órgão público." />
                </label>
                <input
                  type="number"
                  min={1}
                  value={validadeDias}
                  onChange={(e) => setValidadeDias(Number(e.target.value))}
                  className="w-full px-3.5 py-2 bg-white border border-slate-200 rounded-xl text-xs font-bold text-[#0B192C]"
                />
              </div>

              <div>
                <label className="block text-xs font-bold uppercase tracking-wider text-slate-600 mb-1">
                  Prazo de Entrega · dias
                </label>
                <input
                  type="number"
                  min={1}
                  value={prazoEntregaDias}
                  onChange={(e) => setPrazoEntregaDias(Number(e.target.value))}
                  className="w-full px-3.5 py-2 bg-white border border-slate-200 rounded-xl text-xs font-bold text-[#0B192C]"
                />
              </div>
            </div>

            {resumoTrExtraido && (
              resumoTrExtraido.prazoEntregaTexto ||
              resumoTrExtraido.localEntregaTexto ||
              resumoTrExtraido.alertaGarantia1Pct ||
              resumoTrExtraido.exigePocOuAmostra ||
              resumoTrExtraido.vigenciaTexto
            ) && (
                <div className="mt-3 rounded-xl border border-emerald-200 bg-emerald-50/60 p-4 space-y-2 text-xs">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="font-black text-emerald-900 uppercase tracking-wider text-[11px] flex items-center gap-1.5">
                      <CheckCircle2 className="w-4 h-4 text-emerald-700" />
                      Regras do Termo de Referência (TR) Aplicadas Automaticamente
                    </span>
                  </div>
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-2 text-slate-700">
                    {resumoTrExtraido.prazoEntregaTexto && (
                      <p>
                        <strong className="text-[#0B192C]">Entrega / Execução (TR):</strong> {resumoTrExtraido.prazoEntregaTexto}
                      </p>
                    )}
                    {resumoTrExtraido.localEntregaTexto && (
                      <p>
                        <strong className="text-[#0B192C]">Local / Presencialidade:</strong> {resumoTrExtraido.localEntregaTexto}
                      </p>
                    )}
                    {resumoTrExtraido.vigenciaTexto && (
                      <p>
                        <strong className="text-[#0B192C]">Vigência Contratual:</strong> {resumoTrExtraido.vigenciaTexto}
                      </p>
                    )}
                    {resumoTrExtraido.alertaGarantia1Pct && (
                      <p className="text-amber-900 font-semibold">
                        <strong>Atenção — Garantia de Proposta (1% · Art. 58):</strong> aprox. {formatMoeda(resumoTrExtraido.alertaGarantia1Pct)} exigida antes da sessão.
                      </p>
                    )}
                    {resumoTrExtraido.exigePocOuAmostra && (
                      <p className="text-amber-900 font-semibold">
                        <strong>Atenção — Amostra / Demonstração:</strong> prevista no Termo de Referência (considere custos de envio/deslocamento).
                      </p>
                    )}
                  </div>
                </div>
              )}

            {cnpjOrgao && (
              <p className="text-[11px] font-mono text-slate-500">
                CNPJ do Órgão:{' '}
                {(() => {
                  const d = String(cnpjOrgao).replace(/\D/g, '');
                  return d.length === 14
                    ? d.replace(/^(\d{2})(\d{3})(\d{3})(\d{4})(\d{2})$/, '$1.$2.$3/$4-$5')
                    : cnpjOrgao;
                })()}
              </p>
            )}
          </div>

          {/* ENTREVISTA GUIADA INTELIGENTE POR CNAE + EDITAL */}
          <EntrevistaPropostaInteligente
            prazoEditalDias={prazoEntregaDias}
            validadeEditalDias={validadeDias}
            company={selectedCompany}
            objetoEdital={objetoContratacao}
            itensDescricoes={itensTabela.map((i) => i.descricao)}
            onAplicarPrazoEntrega={(dias) => setPrazoEntregaDias(dias)}
            onAplicarValidade={(dias) => setValidadeDias(dias)}
            onAplicarFrete={(pct) => handleAlterarFrete(pct, true)}
            onAplicarEstrategiaPreco={handleAplicarEstrategiaEntrevista}
            onAbrirFornecedoresPrimeiroItem={() => {
              const primeiro = ordenarItensPorNumero(itensTabela)[0];
              if (primeiro) setItemFornecedorAberto(primeiro);
            }}
            onAtualizarResumoCondicoes={setCondicoesEntrevista}
          />

          {/* SEÇÃO 3: TABELA OFICIAL DE ITENS E FORMAÇÃO DE PREÇOS */}
          <div className="bg-white border border-slate-200 rounded-2xl p-6 shadow-xs space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-100 pb-4">
              <div className="flex items-center gap-2">
                <Calculator className="w-5 h-5 text-[#F97316]" />
                <div>
                  <h2 className="text-base font-bold text-[#0B192C]">
                    3. Tabela Oficial de Itens e Formação Inteligente de Preços
                  </h2>
                  <p className="text-xs text-slate-500">
                    {loadingItens
                      ? 'Extraindo itens oficiais do Termo de Referência...'
                      : 'Itens ordenados (#1 em diante), impostos pelo regime da sua empresa e frete automático.'}
                  </p>
                </div>
              </div>

              <button
                type="button"
                onClick={handleAdicionarItem}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-slate-900 hover:bg-slate-800 text-white text-xs font-bold rounded-xl transition-all self-start sm:self-auto cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                Adicionar Item
              </button>
            </div>

            {/* BARRA DE PRECIFICAÇÃO AUTOMATIZADA (IMPOSTOS POR REGIME + FRETE + MARGEM EM 1 CLIQUE) */}
            <div className="bg-slate-50 border border-slate-200 rounded-xl p-4 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-slate-200/80">
                <div className="flex flex-wrap items-center gap-2 text-xs">
                  <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-white border border-slate-200 font-bold text-[#0B192C]">
                    Regime detectado: <span className="text-[#0070C0]">{perfilTributario.regimeLabel}</span>
                    <InfoTooltip text={perfilTributario.explicacaoDidatica} />
                  </span>
                  <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-white border border-slate-200 font-bold text-[#0B192C]">
                    Frete automático: <span className="text-[#F97316]">{fretePercentual}%</span>
                    <InfoTooltip text={estimativaFreteAuto.justificativa} />
                  </span>
                </div>
                {condicoesEntrevista.length > 0 && (
                  <span className="text-[11px] font-bold text-emerald-700">
                    ✓ {condicoesEntrevista.length} condição(ões) da entrevista aplicada(s)
                  </span>
                )}
              </div>

              <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
                <div className="flex flex-wrap items-end gap-3">
                  <div>
                    <label
                      htmlFor="aliquota-tributos-input"
                      className="flex items-center gap-1 text-[11px] font-bold uppercase tracking-wider text-slate-600 mb-1"
                    >
                      <span>Impostos em %</span>
                      <InfoTooltip text={`${perfilTributario.explicacaoDidatica} Calculado sobre o valor final da nota fiscal.`} />
                    </label>
                    <input
                      id="aliquota-tributos-input"
                      type="number"
                      min={0}
                      max={60}
                      step="0.01"
                      value={tributosPercentual}
                      onChange={(e) => handleAlterarAliquotaTributos(Number(e.target.value))}
                      className="w-28 px-3 py-1.5 bg-white border border-slate-300 rounded-lg text-xs font-bold text-[#0B192C] focus:outline-none focus:border-[#0B192C]"
                    />
                  </div>

                  <div>
                    <label
                      htmlFor="aliquota-frete-input"
                      className="flex items-center gap-1 text-[11px] font-bold uppercase tracking-wider text-slate-600 mb-1"
                    >
                      <span>Frete em %</span>
                      <InfoTooltip text="Percentual estimado de frete, entrega e seguro sobre o custo do produto. Para softwares, licenças e serviços remotos fica automaticamente em 0%." />
                    </label>
                    <input
                      id="aliquota-frete-input"
                      type="number"
                      min={0}
                      max={60}
                      step="0.5"
                      value={fretePercentual}
                      onChange={(e) => handleAlterarFrete(Number(e.target.value), true)}
                      className="w-24 px-3 py-1.5 bg-white border border-slate-300 rounded-lg text-xs font-bold text-[#0B192C] focus:outline-none focus:border-[#0B192C]"
                    />
                  </div>

                  <div className="space-y-1">
                    <span className="flex items-center gap-1 text-[11px] font-bold uppercase tracking-wider text-slate-600">
                      <span>Aplicar Lucro Líquido em 1 Clique</span>
                      <InfoTooltip text="Calcula automaticamente o preço final já embutindo custo do fornecedor, frete e impostos para garantir o lucro líquido escolhido no seu bolso." />
                    </span>
                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        onClick={() => handleAplicarMargemRapida('minimo')}
                        className={`px-3.5 py-2 rounded-lg text-xs font-bold border transition-all cursor-pointer ${margemAplicada === 'minimo'
                          ? 'bg-[#0B192C] text-white border-[#0B192C] shadow-xs'
                          : 'bg-white text-[#0B192C] border-slate-300 hover:border-[#0B192C]'
                          }`}
                      >
                        10% Lucro Mínimo
                      </button>
                      <button
                        type="button"
                        onClick={() => handleAplicarMargemRapida('competitivo')}
                        className={`px-3.5 py-2 rounded-lg text-xs font-bold border transition-all cursor-pointer ${margemAplicada === 'competitivo'
                          ? 'bg-[#F97316] text-white border-[#F97316] shadow-xs'
                          : 'bg-white text-[#0B192C] border-slate-300 hover:border-[#F97316]'
                          }`}
                      >
                        20% Lucro Competitivo
                      </button>
                      <button
                        type="button"
                        onClick={() => handleAplicarMargemRapida('teto')}
                        className={`px-3.5 py-2 rounded-lg text-xs font-bold border transition-all cursor-pointer ${margemAplicada === 'teto'
                          ? 'bg-[#0B192C] text-white border-[#0B192C] shadow-xs'
                          : 'bg-white text-[#0B192C] border-slate-300 hover:border-[#0B192C]'
                          }`}
                      >
                        Preço Máximo do Edital
                      </button>
                    </div>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-x-5 gap-y-3 text-xs bg-white border border-slate-200 rounded-xl p-3.5">
                  <div className="min-w-0">
                    <span className="flex items-center gap-1 text-[10px] font-bold uppercase text-slate-500">
                      <span>Piso Zero Prejuízo</span>
                      <InfoTooltip text="Menor valor possível para pagar fornecedor, frete e impostos sem perder dinheiro." />
                    </span>
                    <span className="block font-bold text-[#0B192C] break-words">
                      {(precificacaoGlobal.valorCustoFornecedor <= 0 || itensTabela.some((it: any) => Number(it?.custoDiretoUnitario || 0) <= 0)) ? '— (informe o custo)' : formatMoeda(precificacaoGlobal.custoBase)}
                    </span>
                  </div>
                  <div className="min-w-0">
                    <span className="flex items-center gap-1 text-[10px] font-bold uppercase text-slate-500">
                      <span>Lucro Mínimo 10%</span>
                      <InfoTooltip text="Preço que garante 10% de lucro líquido real após pagar fornecedor, frete e impostos." />
                    </span>
                    <span className="block font-bold text-slate-700 break-words">
                      {(precificacaoGlobal.valorCustoFornecedor <= 0 || itensTabela.some((it: any) => Number(it?.custoDiretoUnitario || 0) <= 0)) ? '— (informe o custo)' : formatMoeda(precificacaoGlobal.precoMinimo)}
                    </span>
                  </div>
                  <div className="min-w-0">
                    <span className="flex items-center gap-1 text-[10px] font-bold uppercase text-slate-500">
                      <span>Competitivo 20%</span>
                      <InfoTooltip text="Preço recomendado para disputar com segurança e sobrar 20% limpo no caixa." />
                    </span>
                    <span className="block font-bold text-[#F97316] break-words">
                      {(precificacaoGlobal.valorCustoFornecedor <= 0 || itensTabela.some((it: any) => Number(it?.custoDiretoUnitario || 0) <= 0)) ? '— (informe o custo)' : formatMoeda(precificacaoGlobal.precoCompetitivo)}
                    </span>
                  </div>
                  <div className="min-w-0">
                    <span className="flex items-center gap-1 text-[10px] font-bold uppercase text-slate-500">
                      <span>Teto do Edital</span>
                      <InfoTooltip text="Valor máximo que o órgão aceita pagar pela soma de todos os itens." />
                    </span>
                    <span className="block font-bold text-slate-700 break-words">
                      {formatMoeda(precificacaoGlobal.precoTeto)}
                    </span>
                  </div>
                </div>
              </div>

              {/* AVISO DE EXEQUIBILIDADE SE PREÇO FINAL FICAR ABAIXO DO CUSTO DE AQUISIÇÃO / BASE */}
              {statusExequibilidade === 'Risco de Inexequibilidade (Sinal Vermelho)' && (
                <div
                  role="alert"
                  className="bg-rose-50 border border-rose-200 rounded-xl p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                >
                  <div className="flex items-start gap-2.5">
                    <AlertCircle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
                    <div>
                      <p className="text-xs font-bold text-rose-900">
                        Risco de Inexequibilidade (Sinal Vermelho) — Preço abaixo do custo de aquisição / custo base!
                      </p>
                      <p className="text-[11px] text-rose-700 mt-0.5">
                        O valor ofertado ({formatMoeda(valorTotalProposto)}) não cobre o Custo Base com tributos ({formatMoeda(precificacaoGlobal.custoBase)}), gerando risco de desclassificação pelo Art. 59, III da Lei 14.133/2021.
                      </p>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => handleAplicarMargemRapida('minimo')}
                    className="px-3.5 py-2 bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold rounded-lg transition-all shrink-0 cursor-pointer"
                  >
                    Restaurar 10% Mínimo Seguro
                  </button>
                </div>
              )}
            </div>

            <div className="overflow-x-auto rounded-xl border border-slate-200">
              <table className="w-full min-w-[1100px] text-left border-collapse text-xs">
                <thead>
                  <tr className="bg-slate-50 border-b border-slate-200 text-[11px] font-bold uppercase tracking-wider text-slate-600">
                    <th className="py-3 px-2.5 w-14">Item</th>
                    <th className="py-3 px-3 min-w-[240px]">Descrição / Especificação</th>
                    <th className="py-3 px-2.5 min-w-[92px] w-24 text-center whitespace-nowrap">Unid.</th>
                    <th className="py-3 px-2.5 min-w-[88px] text-right">
                      <span className="inline-flex items-center justify-end gap-1">
                        Qtd. <InfoTooltip text="Quantidade total exigida pelo edital para este item." />
                      </span>
                    </th>
                    <th className="py-3 px-2.5 min-w-[138px] text-right">
                      <span className="inline-flex items-center justify-end gap-1">
                        Custo Direto <InfoTooltip text="Quanto custa comprar ou executar 1 unidade (sem impostos e sem frete). O sistema inicia com uma estimativa de 65% do teto — substitua pelo custo real do seu fornecedor." />
                      </span>
                    </th>
                    <th className="py-3 px-2.5 min-w-[138px] text-right">
                      <span className="inline-flex items-center justify-end gap-1">
                        Vlr. Unit. Ref <InfoTooltip text="Preço máximo por unidade aceito pelo órgão no edital. Ofertas acima deste teto costumam ser desclassificadas." />
                      </span>
                    </th>
                    <th className="py-3 px-2.5 min-w-[148px] text-right">
                      <span className="inline-flex items-center justify-end gap-1">
                        Vlr. Unit. Proposto <InfoTooltip text="Preço unitário que você vai enviar na proposta (já incluindo custo, frete, impostos por dentro e seu lucro líquido)." />
                      </span>
                    </th>
                    <th className="py-3 px-2.5 min-w-[138px] text-right">
                      <span className="inline-flex items-center justify-end gap-1">
                        Subtotal <InfoTooltip text="Multiplicação automática: Quantidade × Valor Unitário Proposto." />
                      </span>
                    </th>
                    <th className="py-3 px-2.5 w-28 text-center">Fornecedor / Ação</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {itensTabelaPaginados.map((it, localIdx) => {
                    const idx = inicioPaginaItens + localIdx;
                    const subtotal = Number(it.quantidade || 0) * Number(it.valorUnitarioProposto || 0);
                    const custoUnit = Number(it.custoDiretoUnitario || 0);
                    const calcItem = calcularPrecificacaoPorDentro({
                      custoDireto: custoUnit,
                      fretePercentual,
                      tributosPercentual,
                      valorReferenciaEdital: Number(it.valorUnitarioEstimado || 0),
                      precoOfertado: Number(it.valorUnitarioProposto || 0),
                    });
                    const itemAbaixoDoCusto =
                      custoUnit > 0 && calcItem.statusExequibilidade === 'Risco de Inexequibilidade (Sinal Vermelho)';
                    return (
                      <tr
                        key={`${it.id || it.numeroItem}-${idx}`}
                        className={itemAbaixoDoCusto ? 'bg-rose-50/60 hover:bg-rose-50' : 'hover:bg-slate-50/70'}
                      >
                        <td className="py-3 px-2.5 font-mono font-extrabold text-[#0B192C] align-top pt-4">
                          #{it.numeroItem}
                        </td>
                        <td className="py-3 px-3 align-top">
                          <input
                            type="text"
                            value={it.descricao}
                            onChange={(e) => handleAtualizarItem(idx, 'descricao', e.target.value)}
                            placeholder="Descrição do item ou serviço..."
                            className="w-full px-2.5 py-1.5 bg-white border border-slate-200 rounded-lg text-xs font-medium text-[#0B192C] focus:outline-none focus:border-[#0B192C]"
                          />
                          {it.descricao && (
                            <p className="text-[10px] text-slate-400 mt-1 line-clamp-1" title={it.descricao}>
                              {it.descricao}
                            </p>
                          )}
                        </td>
                        <td className="py-3 px-2 align-top">
                          <input
                            type="text"
                            value={it.unidadeMedida}
                            onChange={(e) => handleAtualizarItem(idx, 'unidadeMedida', e.target.value)}
                            className="w-full min-w-[60px] px-2 py-1.5 bg-white border border-slate-200 rounded-lg text-xs font-bold text-center text-[#0B192C]"
                          />
                        </td>
                        <td className="py-3 px-2.5 align-top">
                          <input
                            type="number"
                            min={0.01}
                            step="any"
                            aria-label={`Quantidade do item ${it.numeroItem}`}
                            value={it.quantidade}
                            onChange={(e) => handleAtualizarItem(idx, 'quantidade', Number(e.target.value))}
                            className="w-full min-w-[72px] px-2 py-1.5 bg-white border border-slate-200 rounded-lg text-xs font-bold text-right text-[#0B192C] tabular-nums [appearance:textfield] [&::-webkit-outer-spin-button]:appearance-none [&::-webkit-inner-spin-button]:appearance-none"
                          />
                        </td>
                        <td className="py-3 px-2.5 align-top">
                          <input
                            type="number"
                            min={0}
                            step="0.01"
                            aria-label={`Custo direto do item ${it.numeroItem}`}
                            value={it.custoDiretoUnitario ?? 0}
                            onChange={(e) =>
                              handleAtualizarItem(idx, 'custoDiretoUnitario', Number(e.target.value))
                            }
                            className="w-full min-w-[118px] px-2 py-1.5 bg-white border border-slate-200 rounded-lg text-xs font-semibold text-right text-[#0B192C] focus:outline-none focus:border-[#0B192C] tabular-nums [appearance:textfield] [&::-webkit-outer-spin-button]:appearance-none [&::-webkit-inner-spin-button]:appearance-none"
                          />
                          <span className="block text-[10px] text-right text-slate-400 mt-0.5 tabular-nums">
                            {formatMoeda(custoUnit)}
                          </span>
                        </td>
                        <td className="py-3 px-2.5 align-top">
                          <input
                            type="number"
                            min={0}
                            step="0.01"
                            aria-label={`Valor de referência do item ${it.numeroItem}`}
                            value={it.valorUnitarioEstimado}
                            onChange={(e) =>
                              handleAtualizarItem(idx, 'valorUnitarioEstimado', Number(e.target.value))
                            }
                            className="w-full min-w-[118px] px-2 py-1.5 bg-slate-50 border border-slate-200 rounded-lg text-xs font-semibold text-right text-slate-700 tabular-nums [appearance:textfield] [&::-webkit-outer-spin-button]:appearance-none [&::-webkit-inner-spin-button]:appearance-none"
                          />
                          <span className="block text-[10px] text-right text-slate-500 mt-0.5 tabular-nums font-medium">
                            Teto: {formatMoeda(it.valorUnitarioEstimado)}
                          </span>
                        </td>
                        <td className="py-3 px-2.5 align-top">
                          <input
                            type="number"
                            min={0}
                            step="0.01"
                            aria-label={`Valor proposto do item ${it.numeroItem}`}
                            value={it.valorUnitarioProposto}
                            onChange={(e) => {
                              setMargemAplicada(null);
                              handleAtualizarItem(idx, 'valorUnitarioProposto', Number(e.target.value));
                            }}
                            className={`w-full min-w-[126px] px-2 py-1.5 bg-white border rounded-lg text-xs font-bold text-right focus:outline-none tabular-nums [appearance:textfield] [&::-webkit-outer-spin-button]:appearance-none [&::-webkit-inner-spin-button]:appearance-none ${itemAbaixoDoCusto
                              ? 'border-rose-400 text-rose-700 focus:border-rose-600'
                              : 'border-emerald-300 text-emerald-700 focus:border-emerald-600'
                              }`}
                          />
                          <span
                            className={`block text-[10px] text-right mt-0.5 tabular-nums font-semibold ${calcItem.lucroLiquidoReais >= 0 ? 'text-emerald-700' : 'text-rose-600'
                              }`}
                          >
                            {formatMoeda(it.valorUnitarioProposto)} · {Number((it as any).custoDiretoUnitario ?? (it as any).custoDireto ?? (it as any).custoUnitario ?? 0) <= 0 ? 'Informe o custo' : `${calcItem.margemLiquidaPercentual >= 0 ? '+' : ''}${calcItem.margemLiquidaPercentual.toFixed(1)}% líq.`}
                          </span>
                        </td>
                        <td className="py-3 px-2.5 text-right font-bold text-[#0B192C] align-top pt-4 tabular-nums whitespace-nowrap">
                          {formatMoeda(subtotal)}
                        </td>
                        <td className="py-3 px-2.5 text-center align-top pt-3">
                          <div className="inline-flex items-center justify-center gap-1">
                            <button
                              type="button"
                              onClick={() => setItemFornecedorAberto(it)}
                              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-blue-50 text-[#0070C0] hover:bg-blue-100 text-[11px] font-bold transition-colors cursor-pointer whitespace-nowrap"
                              title="Onde comprar, cotar ou credenciar revenda para este item"
                            >
                              <Store className="w-3.5 h-3.5" />
                              Cotar
                            </button>
                            <button
                              type="button"
                              onClick={() => handleRemoverItem(idx)}
                              className="p-1.5 text-rose-500 hover:bg-rose-50 rounded-lg transition-colors cursor-pointer"
                              title="Remover item"
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            {itensTabela.length > ITENS_POR_PAGINA && (
              <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-slate-50 px-4 py-2.5 text-xs">
                <span className="font-semibold text-slate-600">
                  Exibindo itens <strong>{inicioPaginaItens + 1}</strong> a{' '}
                  <strong>{Math.min(inicioPaginaItens + ITENS_POR_PAGINA, itensTabela.length)}</strong> de{' '}
                  <strong>{itensTabela.length}</strong> itens (todos entram no cálculo total e na exportação).
                </span>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    disabled={paginaItensSegura <= 1}
                    onClick={() => setPaginaItens((p) => Math.max(1, p - 1))}
                    className="px-3 py-1.5 rounded-lg border border-slate-300 bg-white font-bold text-slate-700 hover:bg-slate-100 disabled:opacity-40 cursor-pointer"
                  >
                    Anterior
                  </button>
                  <span className="font-extrabold text-[#0B192C]">
                    Página {paginaItensSegura} de {totalPaginasItens}
                  </span>
                  <button
                    type="button"
                    disabled={paginaItensSegura >= totalPaginasItens}
                    onClick={() => setPaginaItens((p) => Math.min(totalPaginasItens, p + 1))}
                    className="px-3 py-1.5 rounded-lg border border-slate-300 bg-white font-bold text-slate-700 hover:bg-slate-100 disabled:opacity-40 cursor-pointer"
                  >
                    Próxima
                  </button>
                </div>
              </div>
            )}

            {/* RAIO-X DIDÁTICO DO PREÇO (DE ONDE SAIU CADA REAL) */}
            <div className="rounded-xl border border-slate-200 bg-white p-4 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <HelpCircle className="w-4 h-4 text-[#0070C0]" />
                  <h3 className="text-xs font-extrabold uppercase tracking-wider text-[#0B192C]">
                    Entenda a sua conta — Raio-X de cada real da proposta
                  </h3>
                  <InfoTooltip text="Mostra de forma transparente quanto vai para pagar o fornecedor, frete, impostos (pelo regime da sua empresa) e quanto sobra de lucro líquido limpo no seu caixa." />
                </div>
                <span className="text-[11px] text-slate-500">
                  Cálculo oficial de licitação · já embute custo, frete e impostos sobre a nota fiscal
                </span>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-5 gap-3 text-xs">
                <div className="rounded-xl bg-slate-50 border border-slate-200 p-3">
                  <span className="flex items-center gap-1 text-[10px] font-bold uppercase text-slate-500">
                    <span>1. Custo Fornecedor</span>
                    <InfoTooltip text="Soma da coluna Custo Direto multiplicada pela quantidade. Substitua pelo valor real cotado com seu fornecedor." />
                  </span>
                  <p className="text-sm font-extrabold text-[#0B192C] mt-1 tabular-nums">
                    {formatMoeda(precificacaoGlobal.valorCustoFornecedor)}
                  </p>
                </div>

                <div className="rounded-xl bg-slate-50 border border-slate-200 p-3">
                  <span className="flex items-center gap-1 text-[10px] font-bold uppercase text-slate-500">
                    <span>2. Frete · {fretePercentual}%</span>
                    <InfoTooltip text="Custo estimado de entrega até o órgão público." />
                  </span>
                  <p className="text-sm font-extrabold text-[#0B192C] mt-1 tabular-nums">
                    {formatMoeda(precificacaoGlobal.valorFrete)}
                  </p>
                </div>

                <div className="rounded-xl bg-slate-50 border border-slate-200 p-3">
                  <span className="flex items-center gap-1 text-[10px] font-bold uppercase text-slate-500">
                    <span>3. Impostos · {tributosPercentual}%</span>
                    <InfoTooltip text={`Tributos calculados sobre o valor total da nota fiscal · ${perfilTributario.regimeLabel}.`} />
                  </span>
                  <p className="text-sm font-extrabold text-amber-700 mt-1 tabular-nums">
                    {formatMoeda(precificacaoGlobal.valorImpostos)}
                  </p>
                </div>

                <div className="rounded-xl bg-emerald-50/70 border border-emerald-200 p-3">
                  <span className="flex items-center gap-1 text-[10px] font-bold uppercase text-emerald-800">
                    <span>4. Lucro Líquido Real</span>
                    <InfoTooltip text="Dinheiro limpo que sobra para sua empresa depois de pagar fornecedor, frete e impostos." />
                  </span>
                  <p
                    className={`text-sm font-extrabold mt-1 tabular-nums ${
                      precificacaoGlobal.valorCustoFornecedor <= 0
                        ? 'text-slate-500'
                        : precificacaoGlobal.lucroLiquidoReais >= 0
                          ? 'text-emerald-700'
                          : 'text-rose-600'
                    }`}
                  >
                    {precificacaoGlobal.valorCustoFornecedor <= 0 ||
                    itensTabela.some((it: any) => Number(it?.custoDiretoUnitario || 0) <= 0)
                      ? '—'
                      : formatMoeda(precificacaoGlobal.lucroLiquidoReais)}
                  </p>
                  {(precificacaoGlobal.valorCustoFornecedor <= 0 ||
                    itensTabela.some((it: any) => Number(it?.custoDiretoUnitario || 0) <= 0)) && (
                    <span className="text-[10px] font-medium text-slate-400 block mt-0.5">
                      Informe o custo direto
                    </span>
                  )}
                </div>

                <div className="rounded-xl bg-[#0B192C] text-white p-3">
                  <span className="flex items-center gap-1 text-[10px] font-bold uppercase text-slate-300">
                    <span>5. Total da Proposta</span>
                    <InfoTooltip text="Valor total final que será enviado ao órgão público (soma de todos os itens)." />
                  </span>
                  <p className="text-sm font-extrabold text-[#F97316] mt-1 tabular-nums">
                    {formatMoeda(valorTotalProposto)}
                  </p>
                </div>
              </div>
            </div>

            {/* RESUMO FINANCEIRO DA PROPOSTA */}
            <div className="bg-slate-50 border border-slate-200 rounded-xl p-4 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
              <div className="flex flex-wrap items-center gap-6">
                <div>
                  <span className="block text-[11px] font-bold uppercase text-slate-500">
                    Valor Total de Referência
                  </span>
                  <span className="text-sm font-bold text-slate-700">
                    {formatMoeda(valorTotalEstimado)}
                  </span>
                </div>
                <div>
                  <span className="block text-[11px] font-bold uppercase text-slate-500">
                    Valor Total da Sua Proposta
                  </span>
                  <span className="text-lg font-bold text-emerald-700 block">
                    {formatMoeda(valorTotalProposto)}
                  </span>
                  {valorTotalEstimado > 0 && (
                    <span className="block text-[10px] text-slate-500">
                      Proposta inicial ({((valorTotalProposto / valorTotalEstimado) * 100).toFixed(1)}% do teto; meta e piso finais na Sala de Disputa)
                    </span>
                  )}
                </div>
                <div>
                  <span className="flex items-center gap-1 text-[11px] font-bold uppercase text-slate-500">
                    <span>Margem de Lucro Líquida</span>
                    <InfoTooltip text="Percentual limpo que sobra para sua empresa após pagar fornecedor, frete e impostos." />
                  </span>
                  <span className="text-xs font-bold text-[#0B192C]">
                    {itensTabela.some((it: any) => Number(it?.custoDiretoUnitario || 0) <= 0)
        ? 'Informe o custo direto para calcular a margem real'
        : margemLiquidaRealPercentual >= 0
          ? `+${margemLiquidaRealPercentual.toFixed(1)}% líquida · ${descontoPercentual.toFixed(1)}% abaixo do teto`
          : `${margemLiquidaRealPercentual.toFixed(1)}% · abaixo do custo`}
                  </span>
                </div>
                <div>
                  <span className="flex items-center gap-1 text-[11px] font-bold uppercase text-slate-500">
                    <span>Segurança do Preço</span>
                    <InfoTooltip text="Garante que o seu valor cobre os custos diretos, frete e impostos para evitar desclassificação por preço irrisório." />
                  </span>
                  <span
                    className={`text-xs font-bold ${custoDiretoTotal <= 0
                      ? 'text-amber-700'
                      : statusExequibilidade === 'Exequível (Sinal Verde)'
                        ? 'text-emerald-700'
                        : 'text-rose-600'
                      }`}
                  >
                    {custoDiretoTotal <= 0
                      ? 'Informe o custo direto'
                      : statusExequibilidade === 'Exequível (Sinal Verde)'
                        ? 'Preço Seguro'
                        : 'Atenção · Abaixo do Custo'}
                  </span>
                </div>
                <div>
                  <span className="flex items-center gap-1 text-[11px] font-bold uppercase text-slate-500">
                    <span>Declarações Obrigatórias</span>
                    <InfoTooltip text="Declarações legais exigidas por lei (menor aprendiz, idoneidade, inexistência de fatos impeditivos)." />
                  </span>
                  <span className="text-xs font-bold text-emerald-700">
                    Inclusas no Documento
                  </span>
                </div>
              </div>

              <div className="flex items-center gap-3 w-full sm:w-auto justify-end">
                <button
                  type="button"
                  onClick={() => navigate('/fornecedor/propostas')}
                  className="px-4 py-2.5 bg-white border border-slate-300 hover:bg-slate-100 text-xs font-bold text-slate-700 rounded-xl transition-all cursor-pointer"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={salvando}
                  className="inline-flex items-center gap-2 px-6 py-2.5 bg-[#F97316] hover:bg-orange-600 text-white text-xs font-bold uppercase tracking-wider rounded-xl shadow-sm transition-all cursor-pointer"
                >
                  {salvando ? (
                    <>
                      <Loader2 className="w-4 h-4 animate-spin" />
                      Salvando Proposta...
                    </>
                  ) : (
                    <>
                      <CheckCircle2 className="w-4 h-4" />
                      Salvar e Abrir Proposta
                    </>
                  )}
                </button>
              </div>
            </div>
          </div>
        </form>
      </div>

      {itemFornecedorAberto && (() => {
        const guia = montarGuiaFornecedoresParaItem({
          descricao: itemFornecedorAberto.descricao,
          quantidade: itemFornecedorAberto.quantidade,
          unidadeMedida: itemFornecedorAberto.unidadeMedida,
          numeroCertame,
          orgaoLicitante,
          empresaNome: selectedCompany?.razaoSocial,
          empresaCnpj: selectedCompany?.cnpj,
        });
        return (
          <div
            className="fixed inset-0 z-[70] flex items-center justify-center bg-slate-950/60 p-4"
            onClick={() => setItemFornecedorAberto(null)}
          >
            <div
              className="w-full max-w-2xl rounded-2xl border border-slate-200 bg-white p-6 shadow-2xl space-y-4 max-h-[90vh] overflow-y-auto"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="flex items-start justify-between gap-3 border-b border-slate-100 pb-3">
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-[10px] font-extrabold uppercase tracking-wider text-[#0070C0]">
                      Facilitador de Fornecedores, Revenda & Licenças
                    </span>
                    <span className="px-2 py-0.5 rounded-full bg-orange-50 border border-orange-200 text-[10px] font-bold text-[#F97316]">
                      {guia.categoriaDetectada}
                    </span>
                  </div>
                  <h3 className="text-sm font-black text-[#0B192C] mt-1">
                    Item #{itemFornecedorAberto.numeroItem} — {itemFornecedorAberto.descricao}
                  </h3>
                </div>
                <button
                  type="button"
                  onClick={() => setItemFornecedorAberto(null)}
                  className="rounded-lg px-2.5 py-1 text-xs font-bold text-slate-500 hover:bg-slate-100 cursor-pointer shrink-0"
                >
                  Fechar
                </button>
              </div>

              {/* Passo a passo rápido sem burocracia */}
              <div className="rounded-xl bg-blue-50/60 border border-blue-200 p-3.5 space-y-1.5">
                <p className="text-[11px] font-extrabold uppercase tracking-wider text-[#0B192C]">
                  Como conseguir preço de revenda sem burocracia:
                </p>
                {guia.passosRapidos.map((passo, pIdx) => (
                  <p key={pIdx} className="text-xs text-slate-700 leading-relaxed">
                    {passo}
                  </p>
                ))}
              </div>

              {/* Links oficiais de fornecedores, fabricantes e distribuidores */}
              <div className="space-y-2.5">
                <p className="text-[11px] font-extrabold uppercase tracking-wider text-slate-500">
                  Links oficiais recomendados para este item ({guia.canais.length})
                </p>
                {guia.canais.map((canal, cIdx) => (
                  <a
                    key={cIdx}
                    href={canal.url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className={`block rounded-xl border p-3.5 transition ${canal.destaque
                      ? 'border-blue-300 bg-blue-50/40 hover:border-[#0070C0] hover:bg-blue-50'
                      : 'border-slate-200 bg-slate-50/70 hover:border-[#0070C0] hover:bg-blue-50/40'
                      }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-extrabold text-[#0B192C]">{canal.nome}</span>
                      <span className="inline-flex items-center gap-1 rounded-full bg-white border border-slate-200 px-2.5 py-0.5 text-[10px] font-bold text-[#0070C0] shrink-0">
                        {canal.tipo} <ExternalLink className="w-3 h-3" />
                      </span>
                    </div>
                    <p className="text-[11px] text-slate-600 mt-1">{canal.instrucao}</p>
                  </a>
                ))}
              </div>

              {/* Mensagem pronta de cotação para WhatsApp / E-mail */}
              <div className="rounded-xl border border-slate-200 bg-slate-50 p-3.5 space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[11px] font-extrabold uppercase tracking-wider text-[#0B192C]">
                    Mensagem pronta para pedir cotação (WhatsApp / E-mail)
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      void navigator.clipboard.writeText(guia.mensagemCotacaoPronta);
                      toast.success('Mensagem de cotação copiada! Cole no WhatsApp ou e-mail do fornecedor.');
                    }}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#0B192C] hover:bg-slate-800 text-white text-[11px] font-bold cursor-pointer transition"
                  >
                    <Copy className="w-3.5 h-3.5" />
                    Copiar Mensagem
                  </button>
                </div>
                <pre className="whitespace-pre-wrap font-sans text-[11px] text-slate-700 bg-white border border-slate-200 rounded-lg p-3 leading-relaxed">
                  {guia.mensagemCotacaoPronta}
                </pre>
              </div>
            </div>
          </div>
        );
      })()}
    </div>
  );
};

export default CriarPropostaPage;

