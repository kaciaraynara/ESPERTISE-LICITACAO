import { useEffect, useState, useCallback, useRef } from 'react';
import { useNavigate } from 'react-router-dom';
import toast from 'react-hot-toast';
import {
  FileSearch,
  FileText,
  Users,
  Scale,
  Trophy,
  ArrowRight,
  ChevronLeft,
  ChevronRight,
  Trash2,
  TrendingUp,
  Gavel,
  Loader2,
  ShieldCheck,
  RefreshCw,
  MessageSquareText,
  X,
  CheckCircle2,
} from 'lucide-react';
import { crmApi, licitacoesApi, propostasApi } from '../services/api';
import { FORNECEDOR_ROUTES } from '../routes';

interface Oportunidade {
  id: string;
  noticeId?: string;
  stage: string;
  notes?: string;
  createdAt?: string;
  isOnlySaved?: boolean;
  isProposalOnly?: boolean;
  proposalId?: string;
  notice?: {
    id?: string;
    objetoCompra?: string;
    objeto?: string;
    object?: string;
    orgaoEntidade?: { razaoSocial?: string };
    orgaoNome?: string;
    buyerName?: string;
    valorTotalEstimado?: number;
    estimatedValue?: number | string;
    dataEncerramentoProposta?: string;
    uf?: string;
    source?: string;
    noticeNumber?: string;
  };
}

const COLUNAS = [
  {
    id: 'ANALISE',
    titulo: 'Análise',
    subtitulo: 'Oportunidades em avaliação',
    acaoLabel: 'Ver oportunidades',
    rota: FORNECEDOR_ROUTES.radar,
    stageAvancar: 'PROPOSTA',
    icon: FileSearch,
    corIcone: 'text-[#FF6600]',
  },
  {
    id: 'PROPOSTA',
    titulo: 'Proposta',
    subtitulo: 'Elaboração e envio',
    acaoLabel: 'Criar proposta',
    rota: FORNECEDOR_ROUTES.propostas,
    stageAvancar: 'DISPUTA',
    icon: FileText,
    corIcone: 'text-[#081C3A]',
  },
  {
    id: 'SESSAO_PUBLICA',
    titulo: 'Sessão pública',
    subtitulo: 'Acompanhamento em tempo real',
    acaoLabel: 'Acessar sessão',
    rota: FORNECEDOR_ROUTES.disputa_ao_vivo,
    stageAvancar: 'HABILITACAO',
    icon: Users,
    corIcone: 'text-[#0070C0]',
  },
  {
    id: 'HABILITACAO',
    titulo: 'Habilitação',
    subtitulo: 'Documentos e regularidade',
    acaoLabel: 'Ver habilitação',
    rota: FORNECEDOR_ROUTES.habilitacao,
    stageAvancar: 'RECURSO',
    icon: ShieldCheck,
    corIcone: 'text-emerald-600',
  },
  {
    id: 'FASE_RECURSAL',
    titulo: 'Fase recursal',
    subtitulo: 'Recursos e manifestações',
    acaoLabel: 'Ver processos',
    rota: FORNECEDOR_ROUTES.recursos,
    stageAvancar: 'ADJUDICADO',
    icon: Scale,
    corIcone: 'text-[#081C3A]',
  },
  {
    id: 'ADJUDICACAO',
    titulo: 'Adjudicação',
    subtitulo: 'Resultado e homologação',
    acaoLabel: 'Acompanhar',
    rota: FORNECEDOR_ROUTES.gestao_pos_vitoria,
    stageAvancar: null,
    icon: Trophy,
    corIcone: 'text-[#FF6600]',
  },
] as const;

// Etapas do backend (CRM_STAGES em backend/src/schemas/crm.schema.ts)
function normalizarEstagio(stage?: string): string {
  const s = (stage || 'ANALISE').toUpperCase();
  if (['ANALISE', 'TRIAGEM', 'NOVO', 'CAPTACAO', 'OPORTUNIDADE', 'MAPEADAS', 'DOCUMENTACAO'].includes(s)) return 'ANALISE';
  if (['PROPOSTA', 'ELABORACAO'].includes(s)) return 'PROPOSTA';
  if (['SESSAO_PUBLICA', 'DISPUTA', 'LANCES', 'EM_DISPUTA'].includes(s)) return 'SESSAO_PUBLICA';
  if (s === 'HABILITACAO') return 'HABILITACAO';
  if (['FASE_RECURSAL', 'RECURSO', 'RECURSOS'].includes(s)) return 'FASE_RECURSAL';
  if (['ADJUDICACAO', 'ADJUDICADO', 'GANHO', 'HOMOLOGADO', 'VENCIDO', 'PERDIDO', 'DESCLASSIFICADO', 'ARQUIVADO'].includes(s)) return 'ADJUDICACAO';
  return 'ANALISE';
}

export default function CrmKanbanPage() {
  const navigate = useNavigate();
  const [oportunidades, setOportunidades] = useState<Oportunidade[]>([]);
  const [carregando, setCarregando] = useState(true);
  const [movendoId, setMovendoId] = useState<string | null>(null);
  const [sincronizando, setSincronizando] = useState(false);
  const [ultimaVerificacao, setUltimaVerificacao] = useState<string | null>(null);
  const [chatOp, setChatOp] = useState<Oportunidade | null>(null);
  const [chatTexto, setChatTexto] = useState('');
  const [criarAlertaChat, setCriarAlertaChat] = useState(true);
  const [analisandoChat, setAnalisandoChat] = useState(false);
  const [resultadoChat, setResultadoChat] = useState<{
    tipo: string;
    tituloTipo: string;
    prazoDetectado: string;
    acaoRecomendada: string;
    rotaSugerida: string;
    alertaCriado: boolean;
    etapaAvancadaPara: string | null;
  } | null>(null);
  const boardRef = useRef<HTMLDivElement | null>(null);

  const carregar = useCallback(async () => {
    setCarregando(true);
    try {
      const [resCrm, resSalvos, resPropostas] = await Promise.allSettled([
        crmApi.getOportunidades(),
        licitacoesApi.listarSalvos(),
        propostasApi.listar(),
      ]);
      const extractArr = (payload: any, keys: string[]): any[] => {
        if (Array.isArray(payload)) return payload;
        if (!payload || typeof payload !== 'object') return [];
        for (const k of keys) {
          if (Array.isArray(payload[k])) return payload[k];
        }
        if (payload.data && typeof payload.data === 'object') {
          if (Array.isArray(payload.data)) return payload.data;
          for (const k of keys) {
            if (Array.isArray(payload.data[k])) return payload.data[k];
          }
        }
        return [];
      };

      const listaCrm: Oportunidade[] =
        resCrm.status === 'fulfilled'
          ? extractArr(resCrm.value?.data, ['items', 'oportunidades', 'data'])
          : [];

      const listaSalvos: any[] =
        resSalvos.status === 'fulfilled'
          ? extractArr(resSalvos.value?.data, ['items', 'salvos', 'editais', 'data'])
          : [];

      const listaPropostas: any[] =
        resPropostas.status === 'fulfilled'
          ? extractArr(resPropostas.value?.data, ['items', 'propostas', 'data'])
          : [];

      const vistos = new Set<string>();
      for (const op of listaCrm) {
        if (op.id) vistos.add(String(op.id));
        if (op.noticeId) vistos.add(String(op.noticeId));
        if (op.notice?.id) vistos.add(String(op.notice.id));
        if ((op.notice as any)?.externalId) vistos.add(String((op.notice as any).externalId));
      }

      const extrasSalvos: Oportunidade[] = [];
      for (const ed of listaSalvos) {
        const nid = String(ed.id || ed.noticeId || ed.numeroControlePNCP || '');
        const ext = String(ed.numeroControlePNCP || ed.externalId || '');
        if (!nid || vistos.has(nid) || (ext && vistos.has(ext))) continue;
        vistos.add(nid);
        if (ext) vistos.add(ext);
        extrasSalvos.push({
          id: nid,
          noticeId: nid,
          stage: 'ANALISE',
          isOnlySaved: true,
          title: ed.numeroEdital || ed.orgao || 'Edital Salvo',
          notes: ed.objeto || '',
          notice: {
            id: nid,
            noticeNumber: ed.numeroEdital || '',
            buyerName: ed.orgao || 'Órgão Licitante',
            object: ed.objeto || '',
            estimatedValue: Number(ed.valorEstimado || 0) || undefined,
            closingAt: ed.dataCertame || ed.dataAbertura || undefined,
            modality: ed.modalidade || undefined,
          } as any,
        } as Oportunidade);
      }

      const extrasPropostas: Oportunidade[] = [];
      for (const prop of listaPropostas) {
        const statusProp = String(prop.status || '').toUpperCase();
        if (statusProp === 'CANCELADA') continue;
        const nid = String(prop.procurementNoticeId || prop.noticeId || '');
        const pid = String(prop.id || '');
        if ((nid && vistos.has(nid)) || (pid && vistos.has(pid))) continue;
        if (nid) vistos.add(nid);
        if (pid) vistos.add(pid);

        const stageProp = ['VENCIDA', 'GANHA', 'ADJUDICADA', 'HOMOLOGADA', 'PERDIDA'].includes(statusProp)
          ? 'ADJUDICACAO'
          : statusProp === 'EM_DISPUTA'
            ? 'SESSAO_PUBLICA'
            : 'PROPOSTA';

        extrasPropostas.push({
          id: `prop-${pid}`,
          noticeId: nid || undefined,
          proposalId: pid,
          stage: stageProp,
          isProposalOnly: true,
          notes: prop.titulo || 'Proposta comercial ativa',
          notice: {
            id: nid || pid,
            noticeNumber: prop.notice?.noticeNumber || '',
            buyerName: prop.notice?.buyerName || 'Proposta em elaboração',
            object: prop.titulo || prop.notice?.object || 'Proposta comercial',
            estimatedValue: Number(prop.valorTotalEstimado ?? prop.valorTotal ?? prop.notice?.estimatedValue ?? 0) || undefined,
            closingAt: prop.notice?.closingAt || prop.notice?.openingAt || undefined,
            uf: prop.notice?.uf || undefined,
          } as any,
        } as Oportunidade);
      }

      setOportunidades([...listaCrm, ...extrasSalvos, ...extrasPropostas]);
    } catch (error: any) {
      setOportunidades([]);
      toast.error(
        error?.response?.data?.message ||
          'Não foi possível carregar a Gestão de Disputas. Tente novamente.',
      );
    } finally {
      setCarregando(false);
    }
  }, []);

  const sincronizarAgora = useCallback(async (silencioso = false) => {
    if (!silencioso) setSincronizando(true);
    try {
      const resp = await crmApi.sincronizarAutomatico();
      const data = resp?.data?.data;
      const avancadasCount = Number(data?.avancadasCount || 0);
      setUltimaVerificacao(
        new Date().toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' }),
      );
      if (avancadasCount > 0) {
        toast.success(
          avancadasCount === 1
            ? '1 edital avançou automaticamente de etapa.'
            : `${avancadasCount} editais avançaram automaticamente de etapa.`,
        );
        await carregar();
      } else if (!silencioso) {
        await carregar();
        toast.success('Tudo em dia — nenhuma mudança de etapa no momento.');
      }
    } catch {
      if (!silencioso) {
        toast.error('Não foi possível atualizar as etapas agora.');
      }
    } finally {
      if (!silencioso) setSincronizando(false);
    }
  }, [carregar]);

  useEffect(() => {
    let ativo = true;
    (async () => {
      await carregar();
      if (ativo) {
        await sincronizarAgora(true);
      }
    })();

    const intervalId = window.setInterval(() => {
      void sincronizarAgora(true);
    }, 60_000);

    return () => {
      ativo = false;
      window.clearInterval(intervalId);
    };
  }, [carregar, sincronizarAgora]);

  const abrirChatPregoeiro = (op: Oportunidade) => {
    setChatOp(op);
    setChatTexto('');
    setCriarAlertaChat(true);
    setResultadoChat(null);
  };

  const handleAnalisarChat = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!chatOp) return;
    const texto = chatTexto.trim();
    if (texto.length < 10) {
      toast.error('Cole a mensagem completa do pregoeiro (mínimo de 10 caracteres).');
      return;
    }

    setAnalisandoChat(true);
    try {
      let targetId = chatOp.id;
      if (chatOp.isOnlySaved || (chatOp.isProposalOnly && chatOp.noticeId)) {
        const created = await crmApi.createOportunidade({
          noticeId: chatOp.noticeId || chatOp.id,
          stage: 'HABILITACAO',
          notes: chatOp.notes || '',
        });
        targetId = created?.data?.data?.id || targetId;
      }

      const resp = await crmApi.analisarMensagem(targetId, {
        texto,
        criarAlerta: criarAlertaChat,
      });
      const resData = resp?.data?.data;
      if (resData) {
        setResultadoChat(resData);
        if (resData.etapaAvancadaPara || resData.alertaCriado) {
          await carregar();
        }
        toast.success(
          resData.alertaCriado
            ? 'Mensagem analisada e alerta criado em Prazos & Alertas!'
            : 'Mensagem analisada com sucesso.',
        );
      }
    } catch (error: any) {
      toast.error(
        error?.response?.data?.message || 'Não foi possível analisar a mensagem agora.',
      );
    } finally {
      setAnalisandoChat(false);
    }
  };

  const handleAvancarEtapa = async (op: Oportunidade) => {
    const atual = normalizarEstagio(op.stage);
    const coluna = COLUNAS.find((c) => c.id === atual);
    const proximo = coluna?.stageAvancar;
    if (!proximo) return;

    setMovendoId(op.id);
    try {
      if (op.isOnlySaved || (op.isProposalOnly && op.noticeId)) {
        const created = await crmApi.createOportunidade({
          noticeId: op.noticeId || op.id,
          stage: proximo,
          notes: op.notes || '',
        });
        const newId = created?.data?.data?.id || created?.data?.id || op.id;
        setOportunidades((prev) =>
          prev.map((item) => (item.id === op.id ? { ...item, id: newId, stage: proximo, isOnlySaved: false } : item))
        );
      } else if (op.isProposalOnly) {
        setOportunidades((prev) => prev.map((item) => (item.id === op.id ? { ...item, stage: proximo } : item)));
      } else {
        await crmApi.moveOportunidade(op.id, { stage: proximo });
        setOportunidades((prev) =>
          prev.map((item) => (item.id === op.id ? { ...item, stage: proximo } : item))
        );
      }
      toast.success('Etapa atualizada.');
    } catch (error: any) {
      toast.error(
        error?.response?.data?.message || 'Não foi possível avançar a etapa. Tente novamente.',
      );
    } finally {
      setMovendoId(null);
    }
  };

  const handleRemover = async (id: string) => {
    setMovendoId(id);
    try {
      const target = oportunidades.find((item) => item.id === id);
      if (target?.isOnlySaved || target?.isProposalOnly) {
        // Card apenas salvo fora do CRM: remove da visualizacao local sem chamar DELETE /crm/oportunidades/:id
      } else {
        await crmApi.removeOportunidade(id);
      }
      setOportunidades((prev) => prev.filter((item) => item.id !== id));
      toast.success('Oportunidade removida da Gestão de Disputas.');
    } catch (error: any) {
      toast.error(
        error?.response?.data?.message || 'Não foi possível remover a oportunidade.',
      );
    } finally {
      setMovendoId(null);
    }
  };

  return (
    <div className="min-h-screen bg-[#F8FAFC] px-4 py-6 sm:px-8">
      <div className="mx-auto max-w-7xl space-y-6">
        {/* Cabeçalho */}
        <div className="flex flex-col justify-between gap-4 md:flex-row md:items-center">
          <div>
            <h1 className="text-3xl font-extrabold tracking-tight text-[#081C3A]">
              Gestão de disputas
            </h1>
            <p className="mt-1 text-lg font-bold text-[#081C3A]">
              Acompanhe cada etapa da licitação
            </p>
            <p className="mt-0.5 max-w-2xl text-sm text-slate-500">
              Tenha visão completa das oportunidades salvas e saiba qual é o próximo passo para avançar, com mais organização e controle.
            </p>
          </div>

          <button
            type="button"
            onClick={() => navigate(FORNECEDOR_ROUTES.radar)}
            className="inline-flex items-center gap-2 self-start rounded-full bg-[#FF6600] px-6 py-3.5 text-sm font-bold text-white shadow-sm transition hover:bg-[#e55b00]"
          >
            Explorar oportunidades
            <ArrowRight className="h-4 w-4" />
          </button>
        </div>

        {/* Barra de navegacao horizontal do quadro */}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <p className="text-xs font-medium text-slate-500">
            Total no funil: <strong className="text-[#081C3A]">{oportunidades.length}</strong> oportunidade(s) • Arraste os cartões ou use as setas para navegar pelas 6 etapas.
          </p>
          <div className="flex flex-wrap items-center gap-2">
            <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-50 border border-emerald-200 px-3 py-1 text-[11px] font-bold text-emerald-700">
              <span className="h-2 w-2 rounded-full bg-emerald-500 animate-pulse" />
              Atualização automática ativa{ultimaVerificacao ? ` • ${ultimaVerificacao}` : ''}
            </span>
            <button
              type="button"
              onClick={() => void sincronizarAgora(false)}
              disabled={sincronizando}
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs font-bold text-[#081C3A] shadow-xs hover:bg-slate-50 disabled:opacity-50 cursor-pointer"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${sincronizando ? 'animate-spin' : ''}`} />
              Atualizar agora
            </button>
            <button
              type="button"
              onClick={() => boardRef.current?.scrollBy({ left: -310, behavior: 'smooth' })}
              aria-label="Rolar etapas para a esquerda"
              className="inline-flex items-center gap-1 rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs font-bold text-[#081C3A] shadow-xs hover:bg-slate-50 cursor-pointer"
            >
              <ChevronLeft className="h-4 w-4" />
              Anterior
            </button>
            <button
              type="button"
              onClick={() => boardRef.current?.scrollBy({ left: 310, behavior: 'smooth' })}
              aria-label="Rolar etapas para a direita"
              className="inline-flex items-center gap-1 rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs font-bold text-[#081C3A] shadow-xs hover:bg-slate-50 cursor-pointer"
            >
              Próxima
              <ChevronRight className="h-4 w-4" />
            </button>
          </div>
        </div>

        {/* Grade horizontal fluida das 6 etapas (com Drag-and-Drop e sem cortes) */}
        <div ref={boardRef} className="flex gap-4 overflow-x-auto pb-4 snap-x scroll-smooth">
          {COLUNAS.map((col) => {
            const Icon = col.icon;
            const itens = oportunidades.filter((op) => normalizarEstagio(op.stage) === col.id);

            return (
              <div
                key={col.id}
                onDragOver={(e) => {
                  e.preventDefault();
                }}
                onDrop={async (e) => {
                  e.preventDefault();
                  const opId = e.dataTransfer.getData('text/plain');
                  if (!opId) return;
                  const targetOp = oportunidades.find((x) => x.id === opId);
                  if (!targetOp || normalizarEstagio(targetOp.stage) === col.id) return;
                  setMovendoId(opId);
                  try {
                    if ((targetOp.isOnlySaved || targetOp.isProposalOnly) && targetOp.noticeId) {
                      const created = await crmApi.createOportunidade({
                        noticeId: targetOp.noticeId,
                        stage: col.id,
                        notes: targetOp.notes || '',
                      });
                      const newId = created?.data?.data?.id || created?.data?.id || opId;
                      setOportunidades((prev) =>
                        prev.map((item) => (item.id === opId ? { ...item, id: newId, stage: col.id, isOnlySaved: false, isProposalOnly: false } : item)),
                      );
                    } else if (targetOp.isProposalOnly) {
                      setOportunidades((prev) =>
                        prev.map((item) => (item.id === opId ? { ...item, stage: col.id } : item)),
                      );
                    } else {
                      await crmApi.moveOportunidade(opId, { stage: col.id });
                      setOportunidades((prev) =>
                        prev.map((item) => (item.id === opId ? { ...item, stage: col.id } : item)),
                      );
                    }
                    toast.success(`Movido para ${col.titulo}!`);
                  } catch {
                    toast.error('Não foi possível mover a oportunidade agora.');
                  } finally {
                    setMovendoId(null);
                  }
                }}
                className="flex min-w-[275px] w-[285px] shrink-0 snap-start flex-col justify-between rounded-3xl border border-slate-200 bg-white p-4 shadow-sm transition-colors hover:border-slate-300"
              >
                <div>
                  <div className="flex items-start justify-between gap-2 pb-4">
                    <div className="flex items-start gap-2.5">
                      <div className="mt-0.5 rounded-xl bg-slate-50 p-2">
                        <Icon className={`h-5 w-5 ${col.corIcone}`} />
                      </div>
                      <div>
                        <h2 className="text-sm font-bold text-[#081C3A]">{col.titulo}</h2>
                        <p className="text-[11px] text-slate-500">{col.subtitulo}</p>
                      </div>
                    </div>
                    <span className="rounded-full bg-blue-50 px-2.5 py-0.5 text-xs font-bold text-[#0070C0]">
                      {itens.length}
                    </span>
                  </div>

                  {/* Cards da coluna */}
                  <div className="space-y-2.5">
                    {carregando ? (
                      <div className="h-20 animate-pulse rounded-2xl bg-slate-100" />
                    ) : itens.length === 0 ? (
                      <div className="rounded-2xl border border-dashed border-slate-200 bg-slate-50/60 p-4 text-center text-xs text-slate-500">
                        Arraste um edital para cá ou salve no Radar
                      </div>
                    ) : (
                      itens.map((op) => {
                        const titulo =
                          op.notice?.objetoCompra ||
                          op.notice?.objeto ||
                          op.notice?.object ||
                          op.notes ||
                          'Licitação salva no Radar';
                        const orgao =
                          op.notice?.orgaoEntidade?.razaoSocial ||
                          op.notice?.orgaoNome ||
                          op.notice?.buyerName ||
                          'Órgão público';
                        const valorBruto = op.notice?.valorTotalEstimado ?? op.notice?.estimatedValue;
                        const valor = valorBruto != null && !Number.isNaN(Number(valorBruto))
                          ? Number(valorBruto)
                          : null;
                        const dataSessaoRaw = (op.notice as any)?.closingAt || (op.notice as any)?.openingAt || (op.notice as any)?.dataEncerramentoProposta;

                        return (
                          <div
                            key={op.id}
                            draggable
                            onDragStart={(e) => {
                              e.dataTransfer.setData('text/plain', op.id);
                            }}
                            className="group rounded-2xl border border-slate-200 bg-[#F8FAFC] p-3.5 transition-all duration-200 hover:-translate-y-0.5 hover:shadow-md hover:border-[#0070C0]/40 hover:bg-white cursor-grab active:cursor-grabbing"
                          >
                            <p className="line-clamp-2 text-xs font-bold text-[#081C3A]">
                              {titulo}
                            </p>
                            <p className="mt-1 truncate text-[11px] text-slate-600">{orgao}</p>
                            {(valor != null || op.notice?.uf) && (
                              <p className="mt-1 text-[11px] font-semibold text-slate-700">
                                {valor != null
                                  ? valor.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL', minimumFractionDigits: 2, maximumFractionDigits: 2 })
                                  : 'Valor não informado'}
                                {op.notice?.uf ? ` • ${op.notice.uf}` : ''}
                              </p>
                            )}
                            {dataSessaoRaw && !Number.isNaN(new Date(dataSessaoRaw).getTime()) && (() => {
                              const dtSessao = new Date(dataSessaoRaw);
                              const encerrada = dtSessao.getTime() < Date.now();
                              return (
                                <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
                                  <span
                                    className={`inline-flex items-center rounded-full border px-2 py-0.5 text-[10px] font-bold ${
                                      encerrada
                                        ? 'border-red-200 bg-red-50 text-red-700'
                                        : 'border-amber-200 bg-amber-50 text-[#C2410C]'
                                    }`}
                                  >
                                    {encerrada ? 'Encerrado' : 'Sessão'}: {dtSessao.toLocaleDateString('pt-BR')}
                                  </span>
                                </div>
                              );
                            })()}

                            <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-slate-200/70 pt-2.5">
                              <div className="flex items-center gap-1.5">
                                <button
                                  type="button"
                                  onClick={() => navigate(op.proposalId ? `${FORNECEDOR_ROUTES.propostas}/${op.proposalId}` : `${FORNECEDOR_ROUTES.propostas}?edital=${op.noticeId || op.id}`)}
                                  className="inline-flex items-center gap-1 rounded-full bg-slate-100 hover:bg-slate-200 px-2.5 py-1 text-[11px] font-bold text-[#081C3A] transition"
                                  title="Criar Proposta Comercial"
                                >
                                  <FileText className="h-3 w-3 text-[#FF6600]" />
                                  Proposta
                                </button>
                                <button
                                  type="button"
                                  onClick={() => navigate(`${FORNECEDOR_ROUTES.robo_lances}?id=${op.noticeId || op.id}`)}
                                  className="inline-flex items-center gap-1 rounded-full bg-blue-50 hover:bg-blue-100 px-2.5 py-1 text-[11px] font-bold text-[#0070C0] transition"
                                  title="Abrir Sala de Disputa"
                                >
                                  <Gavel className="h-3 w-3" />
                                  Sala
                                </button>
                                <button
                                  type="button"
                                  onClick={() => abrirChatPregoeiro(op)}
                                  className="inline-flex items-center gap-1 rounded-full bg-emerald-50 hover:bg-emerald-100 px-2.5 py-1 text-[11px] font-bold text-emerald-700 transition cursor-pointer"
                                  title="Colar mensagem do pregoeiro para ler prazos e criar alertas"
                                >
                                  <MessageSquareText className="h-3 w-3" />
                                  Chat
                                </button>
                              </div>

                              <div className="flex items-center gap-1.5">
                                {col.stageAvancar && (
                                  <button
                                    type="button"
                                    onClick={() => handleAvancarEtapa(op)}
                                    disabled={movendoId === op.id}
                                    className="inline-flex items-center gap-1 rounded-full bg-white px-2.5 py-1 text-[11px] font-semibold text-[#081C3A] shadow-xs border border-slate-200 transition hover:border-[#0070C0] hover:text-[#0070C0] disabled:opacity-60"
                                  >
                                    {movendoId === op.id ? (
                                      <Loader2 className="h-3 w-3 animate-spin" />
                                    ) : (
                                      <ChevronRight className="h-3 w-3" />
                                    )}
                                    Avançar
                                  </button>
                                )}

                                <button
                                  type="button"
                                  onClick={() => handleRemover(op.id)}
                                  disabled={movendoId === op.id}
                                  title="Remover das disputas"
                                  className="rounded-full p-1.5 text-slate-400 transition hover:bg-red-50 hover:text-red-600"
                                >
                                  <Trash2 className="h-3.5 w-3.5" />
                                </button>
                              </div>
                            </div>
                          </div>
                        );
                      })
                    )}
                  </div>
                </div>

                {/* Rodapé da coluna */}
                <button
                  type="button"
                  onClick={() => navigate(col.rota)}
                  className="mt-4 flex items-center justify-between border-t border-slate-100 pt-3 text-xs font-semibold text-[#0070C0] transition hover:text-[#081C3A]"
                >
                  <span>{col.acaoLabel}</span>
                  <ArrowRight className="h-3.5 w-3.5" />
                </button>
              </div>
            );
          })}
        </div>

        {/* Banner inferior */}
        <div className="flex flex-col items-start justify-between gap-4 rounded-3xl border border-slate-200 bg-white p-6 shadow-sm md:flex-row md:items-center">
          <div className="flex items-center gap-4">
            <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-orange-50 text-[#FF6600]">
              <TrendingUp className="h-6 w-6" />
            </div>
            <div>
              <h3 className="text-lg font-extrabold text-[#081C3A]">
                Do edital ao resultado, com mais clareza e eficiência.
              </h3>
            </div>
          </div>
          <p className="max-w-md text-sm text-slate-500">
            Centralize suas disputas, acompanhe prazos, organize documentos e avance com segurança em cada pregão.
          </p>
        </div>

      {chatOp && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4 backdrop-blur-xs">
          <div className="w-full max-w-lg rounded-3xl border border-slate-200 bg-white p-6 shadow-2xl space-y-4">
            <div className="flex items-start justify-between border-b border-slate-100 pb-3">
              <div>
                <span className="text-[11px] font-bold uppercase tracking-wide text-emerald-700">
                  Leitor Inteligente do Pregoeiro
                </span>
                <h3 className="mt-0.5 text-base font-black text-[#081C3A] line-clamp-2">
                  {chatOp.notice?.buyerName || 'Oportunidade'}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setChatOp(null)}
                className="rounded-xl p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700 cursor-pointer"
                aria-label="Fechar"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            {!resultadoChat ? (
              <form onSubmit={handleAnalisarChat} className="space-y-4">
                <label className="block space-y-1.5">
                  <span className="text-xs font-bold text-[#081C3A] block">
                    Cole aqui a mensagem ou convocação copiada do portal (BLL, Compras.gov.br, BNC...):
                  </span>
                  <textarea
                    rows={5}
                    value={chatTexto}
                    onChange={(e) => setChatTexto(e.target.value)}
                    placeholder="Ex.: Fica a empresa convocada a apresentar comprovação de exequibilidade no prazo de 2 horas..."
                    className="w-full rounded-2xl border border-slate-300 bg-slate-50 px-3.5 py-3 text-sm text-slate-800 outline-none focus:border-[#0070C0] focus:bg-white focus:ring-2 focus:ring-blue-100"
                    required
                  />
                </label>

                <label className="inline-flex items-center gap-2 text-xs font-medium text-slate-700 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={criarAlertaChat}
                    onChange={(e) => setCriarAlertaChat(e.target.checked)}
                    className="h-4 w-4 accent-emerald-600"
                  />
                  Criar alerta automático em Prazos &amp; Alertas Críticos
                </label>

                <div className="flex items-center justify-end gap-2 pt-2">
                  <button
                    type="button"
                    onClick={() => setChatOp(null)}
                    className="rounded-xl border border-slate-200 px-4 py-2 text-xs font-bold text-slate-600 hover:bg-slate-50 cursor-pointer"
                  >
                    Cancelar
                  </button>
                  <button
                    type="submit"
                    disabled={analisandoChat}
                    className="inline-flex items-center gap-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 px-4 py-2 text-xs font-bold text-white shadow-xs disabled:opacity-50 cursor-pointer"
                  >
                    {analisandoChat && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                    {analisandoChat ? 'Analisando...' : 'Analisar mensagem'}
                  </button>
                </div>
              </form>
            ) : (
              <div className="space-y-4">
                <div className="rounded-2xl border border-emerald-200 bg-emerald-50/70 p-4 space-y-2">
                  <div className="flex items-center gap-2 text-emerald-800">
                    <CheckCircle2 className="h-4 w-4 shrink-0" />
                    <span className="text-sm font-black">{resultadoChat.tituloTipo}</span>
                  </div>
                  <p className="text-xs text-slate-700">
                    <strong>Prazo identificado:</strong> {resultadoChat.prazoDetectado}
                  </p>
                  <p className="text-xs text-slate-700">
                    <strong>O que fazer agora:</strong> {resultadoChat.acaoRecomendada}
                  </p>
                  {resultadoChat.etapaAvancadaPara && (
                    <p className="text-xs font-bold text-emerald-700">
                      Etapa atualizada automaticamente para: {resultadoChat.etapaAvancadaPara}
                    </p>
                  )}
                </div>

                <div className="flex flex-wrap items-center justify-end gap-2">
                  <button
                    type="button"
                    onClick={() => setResultadoChat(null)}
                    className="rounded-xl border border-slate-200 px-3.5 py-2 text-xs font-bold text-slate-600 hover:bg-slate-50 cursor-pointer"
                  >
                    Colar outra mensagem
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      const destino = resultadoChat.rotaSugerida;
                      setChatOp(null);
                      navigate(destino);
                    }}
                    className="inline-flex items-center gap-1.5 rounded-xl bg-[#081C3A] hover:bg-slate-800 px-4 py-2 text-xs font-bold text-white cursor-pointer"
                  >
                    Ir para ação recomendada
                    <ArrowRight className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      )}
      </div>
    </div>
  );
}