import api, { noticesApi } from '@/services/api';
import React, { useState, useEffect, useRef } from 'react';
import {
  FileText,
  UploadCloud,
  Scale,
  Package,
  Calculator,
  FileCheck,
  ExternalLink,
  RefreshCw,
  Download,
  Calendar,
  Truck,
  CreditCard,
  AlertCircle,
  Eye,
  EyeOff,
  AlertTriangle,
  CheckCircle2,
  ShieldAlert,
} from 'lucide-react';
import { Link, useSearchParams } from 'react-router-dom';
import toast from 'react-hot-toast';
import { EditalSelector, EditalOption } from '@/components/EditalSelector';
import { useCompany } from '@/contexts/CompanyContext';
import { formatPncpDateBR, formatCnpj } from '@/utils/pncp';

export interface VicioApontamento {
  id?: string;
  titulo: string;
  gravidade: 'ALTO' | 'MEDIO' | 'BAIXO';
  arquivoOrigem?: string;
  pagina?: number | string;
  clausula?: string;
  trechoLiteral: string;
  fundamentoLegal: string;
  explicacaoSimples?: string;
  acaoRecomendada?: string;
}

export interface AuditoriaData {
  status: 'IRREGULARIDADE_DETECTADA' | 'CONFORME' | 'EM_ANDAMENTO';
  mensagem: string;
  totalVicios: number;
  viciosAltos: number;
  viciosMedios: number;
  viciosBaixos: number;
  apontamentos: VicioApontamento[];
}

export interface ArquivoOficial {
  titulo: string;
  tipoDocumento: string;
  urlDownloadOficial: string;
  urlDownloadInterno?: string;
  sequencial?: number;
  tamanhoBytes?: number;
}

type SecaoId =
  | 'visao'
  | 'auditoria'
  | 'disputa'
  | 'itens'
  | 'entrega'
  | 'habilitacao'
  | 'contrato'
  | 'arquivos';

function formatBRL(valor?: number | null): string {
  if (valor === undefined || valor === null || !Number.isFinite(Number(valor)) || Number(valor) <= 0) {
    return 'Sigiloso / Ver TR';
  }
  return new Intl.NumberFormat('pt-BR', {
    style: 'currency',
    currency: 'BRL',
  }).format(Number(valor));
}

function formatBytes(bytes?: number): string {
  if (!bytes || bytes <= 0) return '';
  if (bytes < 1024) return bytes + ' B';
  if (bytes < 1024 * 1024) return (bytes / 1024).toFixed(1) + ' KB';
  return (bytes / (1024 * 1024)).toFixed(1) + ' MB';
}

function parseDataBrOuIso(valor?: string | null): Date | null {
  if (!valor) return null;
  const s = String(valor).trim();
  const mBr = s.match(/(\d{2})\/(\d{2})\/(\d{4})(?:[^\d]+(\d{2})[:h](\d{2}))?/i);
  if (mBr) {
    const dia = Number(mBr[1]);
    const mes = Number(mBr[2]) - 1;
    const ano = Number(mBr[3]);
    const hh = mBr[4] ? Number(mBr[4]) : 8;
    const mm = mBr[5] ? Number(mBr[5]) : 30;
    const d = new Date(ano, mes, dia, hh, mm, 0);
    return Number.isNaN(d.getTime()) ? null : d;
  }
  const d = new Date(s);
  return Number.isNaN(d.getTime()) ? null : d;
}

import { isDiaUtilBrasilUtc } from '@/utils/prazosFeriados';

function calcularPrazoImpugnacaoArt164(dataAberturaIso?: string | null): string | null {
  if (!dataAberturaIso) return null;
  const parsed = parseDataBrOuIso(dataAberturaIso);
  if (!parsed || Number.isNaN(parsed.getTime())) return null;

  const cursor = new Date(parsed.getTime());
  let remainingBusinessDays = 3;
  while (remainingBusinessDays > 0) {
    cursor.setDate(cursor.getDate() - 1);
    const utcDay = new Date(Date.UTC(cursor.getFullYear(), cursor.getMonth(), cursor.getDate()));
    if (isDiaUtilBrasilUtc(utcDay)) {
      remainingBusinessDays -= 1;
    }
  }
  return cursor.toISOString();
}

export function limparTextoExibicaoOriginal(raw: string): string {
  if (!raw) return '';
  return raw
    .replace(/===\s*(?:ANEXO|ARQUIVO INTERNO DO PACOTE)[^=\n]*===/gi, '\n')
    .replace(/\[P[áa]gina\s+\d+\s+de\s+[^\]]+\]/gi, '\n')
    .split(/\r?\n/)
    .filter((linha) => {
      const t = linha.trim();
      if (!t) return false;
      if (/[≡]{2,}/.test(t)) return false;
      const letras = (t.match(/[A-Za-zÀ-ÿ0-9]/g) || []).length;
      if (t.length > 15 && letras / t.length < 0.45) return false;
      return true;
    })
    .join('\n')
    .trim();
}

function traduzirLinguagemClara(raw: string): string {
  if (!raw) return '';
  return raw
    .replace(/>=/g, 'igual ou superior a')
    .replace(/<=/g, 'igual ou inferior a')
    .replace(/\bILC\b/g, 'Índice de Liquidez Corrente')
    .replace(/\bILG\b/g, 'Índice de Liquidez Geral')
    .replace(/\bISG\b/g, 'Índice de Solvência Geral')
    .replace(/\bGE\b/g, 'Grau de Endividamento')
    .replace(/\s*\((?:RFB\/PGFN|CRF|CNDT|Art\.\s*\d+[^)]*)\)/gi, '');
}

const LeitorEditaisPage: React.FC = () => {
  const { selectedCompany } = useCompany();
  const [ladoALado, setLadoALado] = useState(false);
  const [anexoLadoUrl, setAnexoLadoUrl] = useState('');
  const [anexoBlobUrl, setAnexoBlobUrl] = useState<string | null>(null);
  const [carregandoPdfLado, setCarregandoPdfLado] = useState(false);
  const [paginaPdfLado, setPaginaPdfLado] = useState<number | null>(null);
  const [pontoDestacadoLado, setPontoDestacadoLado] = useState<any>(null);


  const [searchParams, setSearchParams] = useSearchParams();
  const urlEditalId = searchParams.get('edital') || '';

  const [selectedEditalId, setSelectedEditalId] = useState<string>(urlEditalId);
  const [selectedEditalData, setSelectedEditalData] = useState<any>(null);
  const [fichaSpecs, setFichaSpecs] = useState<any>(null);
  const [cruzamentoEmpresa, setCruzamentoEmpresa] = useState<any>(null);
  const [carregandoEdital, setCarregandoEdital] = useState(false);
  const [noticeReadUsage, setNoticeReadUsage] = useState<{
    used: number;
    limit: number | null;
    remaining: number | null;
    unlimited: boolean;
    resetsAt?: string;
  } | null>(null);
  const [quotaExceededBanner, setQuotaExceededBanner] = useState<{
    message: string;
    used: number;
    limit: number;
    resetsAt?: string;
  } | null>(null);

  useEffect(() => {
    api
      .get('/pagamentos/assinatura')
      .then((res) => {
        const usage = res.data?.data?.usage?.noticeReads;
        if (usage) setNoticeReadUsage(usage);
      })
      .catch(() => { });
  }, []);

  const [sourceMode, setSourceMode] = useState<'PDF_ANEXO_REAL' | 'PDF_ESCANEADO_SEM_TEXTO' | 'APENAS_METADADOS_PNCP' | null>(null);
  const [arquivosOficiais, setArquivosOficiais] = useState<ArquivoOficial[]>([]);
  const [arquivosInventario, setArquivosInventario] = useState<Array<{ nome: string; tipo: string; status: string; observacao?: string }>>([]);
  const getUrlConferencia = (a: any, idx: number) => {
    const seq = a?.sequencialDocumento ?? a?.sequencial ?? a?.sequencialArquivo;
    if (a?.urlDownloadInterno) return a.urlDownloadInterno;
    if (seq && selectedEditalId) {
      return `/notices/${encodeURIComponent(selectedEditalId)}/download-arquivo/${seq}`;
    }
    return a?.urlDownload || a?.url || (selectedEditalId ? `/notices/${encodeURIComponent(selectedEditalId)}/download-arquivo/${idx + 1}` : '');
  };

  const arquivosParaConferencia = (Array.isArray(arquivosOficiais) && arquivosOficiais.length > 0
    ? arquivosOficiais
    : (Array.isArray(arquivosInventario) ? arquivosInventario : [])
  ).filter((a: any) => a?.titulo || a?.nome || a?.urlDownloadInterno || a?.sequencial);

  // Ao trocar de edital, limpa imediatamente o blob/URL do edital anterior para nunca exibir ou baixar o PDF errado
  useEffect(() => {
    setAnexoLadoUrl('');
    setAnexoBlobUrl(null);
    setAnexoEhPdfReal(true);
  }, [selectedEditalId]);

  useEffect(() => {
    if (!ladoALado) return;
    if (!anexoLadoUrl && arquivosParaConferencia.length > 0) {
      const url0 = getUrlConferencia(arquivosParaConferencia[0], 0);
      if (url0) setAnexoLadoUrl(url0);
    }
  }, [ladoALado, anexoLadoUrl, arquivosOficiais, arquivosInventario, selectedEditalId]);

  const [anexoEhPdfReal, setAnexoEhPdfReal] = useState(true);

  useEffect(() => {
    if (!ladoALado || !anexoLadoUrl) return;
    let active = true;
    let objUrl: string | null = null;
    setCarregandoPdfLado(true);
    const normalizedUrl = anexoLadoUrl.replace(/^\/api\/v1\//, '/');
    const previewUrl = normalizedUrl.includes('?') ? `${normalizedUrl}&previewPdf=1` : `${normalizedUrl}?previewPdf=1`;
    api.get(previewUrl, { responseType: 'blob', timeout: 25000 })
      .then(async (res) => {
        if (!active) return;
        const contentType = String(res.headers?.['content-type'] || res.data?.type || '');
        const disposition = String(res.headers?.['content-disposition'] || '');
        let magicHeader = '';
        try {
          if (res.data instanceof Blob) {
            magicHeader = await res.data.slice(0, 4).text();
          }
        } catch {
          magicHeader = '';
        }
        const ehPdf = /pdf/i.test(contentType) || /\.pdf["']?/i.test(disposition) || magicHeader === '%PDF';
        setAnexoEhPdfReal(ehPdf);
        const blob = new Blob([res.data], { type: ehPdf ? 'application/pdf' : (contentType || 'application/octet-stream') });
        objUrl = window.URL.createObjectURL(blob);
        setAnexoBlobUrl(objUrl);
      })
      .catch(() => {
        if (active) setAnexoBlobUrl(null);
      })
      .finally(() => {
        if (active) setCarregandoPdfLado(false);
      });
    return () => {
      active = false;
      if (objUrl) window.URL.revokeObjectURL(objUrl);
    };
  }, [ladoALado, anexoLadoUrl, selectedEditalId]);
  const [auditoria, setAuditoria] = useState<AuditoriaData | null>(null);
  const atualizarAuditoriaPreservando = (nova: AuditoriaData | null | undefined) => {
    if (!nova) return;
    setAuditoria((prev) => {
      const prevCount = Array.isArray(prev?.apontamentos) ? prev!.apontamentos.length : (prev?.totalVicios || 0);
      const novaCount = Array.isArray(nova?.apontamentos) ? nova.apontamentos.length : (nova?.totalVicios || 0);
      if (prev && prevCount > 0 && novaCount === 0) return prev;
      return nova;
    });
  };
  const [statusAprofundamento, setStatusAprofundamento] = useState<'EM_ANDAMENTO' | 'CONCLUIDO' | null>(null);
  const [mensagemAprofundamento, setMensagemAprofundamento] = useState<string>('');

  const [editalTexto, setEditalTexto] = useState('');
  const [uploadingPdf, setUploadingPdf] = useState(false);
  const [baixandoArquivo, setBaixandoArquivo] = useState(false);
  const [mostrarTextoBruto, setMostrarTextoBruto] = useState(false);

  const [abaDossie, setAbaDossie] = useState<SecaoId>('visao');
  const fileInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (urlEditalId && urlEditalId !== selectedEditalId) {
      setSelectedEditalId(urlEditalId);
    }
  }, [urlEditalId]);

  useEffect(() => {
    // Limpa imediatamente o edital anterior ao trocar de licitação (evita misturar órgão, veredito e anexos)
    setSelectedEditalData(null);
    setFichaSpecs(null);
    setCruzamentoEmpresa(null);
    setSourceMode(null);
    setArquivosOficiais([]);
    setArquivosInventario([]);
    setAnexoLadoUrl('');
    setAnexoBlobUrl(null);
    setAnexoEhPdfReal(true);
    setPaginaPdfLado(null);
    setPontoDestacadoLado(null);
    setAuditoria(null);
    setStatusAprofundamento(null);
    setMensagemAprofundamento('');
    setEditalTexto('');
    setMostrarTextoBruto(false);
    setQuotaExceededBanner(null);

    if (!selectedEditalId) {
      return;
    }

    let active = true;
    let pollTimer: ReturnType<typeof setInterval> | null = null;
    let pollCount = 0;
    const MAX_POLLS = 4;

    setCarregandoEdital(true);
    setMostrarTextoBruto(false);

    const companyQuery = selectedCompany?.id ? `&companyId=${encodeURIComponent(selectedCompany.id)}` : '';

    const aplicarDeepPayload = (dd: any) => {
      if (!active || !dd) return;
      if (dd.specs) {
        setFichaSpecs(dd.specs);
        if (dd.auditoriaDeterministica) {
          atualizarAuditoriaPreservando(dd.auditoriaDeterministica);
        } else if (dd.specs.auditoria) {
          atualizarAuditoriaPreservando(dd.specs.auditoria);
        }
        if (dd.specs.possuiArquivosReaisLidos || dd.sourceMode === 'PDF_ANEXO_REAL') {
          setSourceMode('PDF_ANEXO_REAL');
        }
      } else if (dd.auditoriaDeterministica) {
        atualizarAuditoriaPreservando(dd.auditoriaDeterministica);
      }
      if (dd.cruzamentoEmpresa) {
        setCruzamentoEmpresa(dd.cruzamentoEmpresa);
      }
      if (Array.isArray(dd.arquivosInventario) && dd.arquivosInventario.length > 0) {
        setArquivosInventario(dd.arquivosInventario);
      }
    };

    // 1. Carga rápida (metadados + itens + arquivos oficiais) sem travar esperando deepRead
    Promise.allSettled([
      noticesApi.getBasicSummary(selectedEditalId),
      noticesApi.getById(selectedEditalId),
      api.get('/notices/' + encodeURIComponent(selectedEditalId) + '/chunks?limit=1' + companyQuery, { timeout: 6000 }),
    ])
      .then(([basicRes, detailRes, chunksRes]) => {
        if (!active) return;

        let mergedData: any = null;

        if (basicRes.status === 'fulfilled' && basicRes.value?.data) {
          mergedData = basicRes.value.data.data || basicRes.value.data;
        }

        if (detailRes.status === 'fulfilled' && detailRes.value?.data) {
          const detail = detailRes.value.data.data || detailRes.value.data;
          mergedData = {
            ...mergedData,
            ...detail,
            dossier: detail.dossier || mergedData?.dossier,
          };
        }

        if (chunksRes.status === 'fulfilled' && chunksRes.value?.data) {
          const cd = chunksRes.value.data;
          if (cd.sourceMode) {
            setSourceMode((prev) => (prev === 'PDF_ANEXO_REAL' ? prev : cd.sourceMode));
          }
          if (cd.fichaSpecs) {
            setFichaSpecs((prev: any) => prev || cd.fichaSpecs);
          }
          if (cd.cruzamentoEmpresa) {
            setCruzamentoEmpresa((prev: any) => prev || cd.cruzamentoEmpresa);
          }
          if (cd.auditoriaDeterministica) {
            atualizarAuditoriaPreservando(cd.auditoriaDeterministica);
          } else if (cd.fichaSpecs?.auditoria) {
            atualizarAuditoriaPreservando(cd.fichaSpecs.auditoria);
          }
          const fetchedArquivos = Array.isArray(cd.arquivosOficiais) ? cd.arquivosOficiais : [];
          if (fetchedArquivos.length > 0) {
            setArquivosOficiais(fetchedArquivos);
          }

          const rawChunks = Array.isArray(cd.data) ? cd.data : Array.isArray(cd.chunks) ? cd.chunks : [];
          const cleanChunks = rawChunks
            .map((c: any) => (typeof c === 'string' ? c : c.content || ''))
            .filter((c: string) => c && !c.includes('AVISO DE ESCOPO REAL — TEXTO INTEGRAL DO EDITAL NÃO DISPONIBILIZADO EM PDF'));

          if (cleanChunks.length > 0) {
            setEditalTexto(cleanChunks.join('\n\n'));
          }
        }

        if (mergedData) {
          setSelectedEditalData(mergedData);
          try {
            sessionStorage.setItem(
              'expertise_edital_ativo_luli',
              JSON.stringify({
                id: selectedEditalId,
                numero: mergedData.noticeNumber || mergedData.numeroEdital || '',
                orgao: mergedData.buyerName || mergedData.orgao || '',
                objeto: String(mergedData.object || mergedData.objeto || '').slice(0, 350),
                valorEstimado: mergedData.estimatedValue || mergedData.valorEstimado || 0,
                sessao: mergedData.closingAt || mergedData.openingAt || '',
              }),
            );
          } catch { }
        }
      })
      .catch((err) => {
        console.warn('[LeitorEditais] Falha ao sincronizar metadados do edital:', err);
      })
      .finally(() => {
        if (active) setCarregandoEdital(false);
      });

    // 2. Leitura profunda dedicada (nunca bloqueada pelos metadados e nunca sobrescrita por null)
    setQuotaExceededBanner(null);
    noticesApi
      .deepRead(selectedEditalId, false, selectedCompany?.id)
      .then((deepResp) => {
        if (!active) return;
        const dd = deepResp?.data?.data || deepResp?.data;
        if (!dd) return;
        if (dd.noticeReadUsage) setNoticeReadUsage(dd.noticeReadUsage);
        aplicarDeepPayload(dd);

        if (dd.statusAprofundamento === 'EM_ANDAMENTO' && dd.status !== 'COMPLETO' && !dd.specs?.possuiArquivosReaisLidos) {
          setStatusAprofundamento('EM_ANDAMENTO');
          setMensagemAprofundamento(
            dd.mensagemUsuario ||
            'Concluindo a leitura completa de todos os anexos e preparando a análise estratégica para sua empresa...',
          );
          let pollAttempts = 0;
          pollTimer = setInterval(async () => {
            pollAttempts += 1;
            pollCount += 1;
            if (!active || pollAttempts > MAX_POLLS || pollCount > MAX_POLLS) {
              setStatusAprofundamento('CONCLUIDO');
              setMensagemAprofundamento('');
              if (pollTimer) clearInterval(pollTimer);
              return;
            }
            try {
              const pollResp = await noticesApi.deepRead(selectedEditalId, false, selectedCompany?.id);
              const pd = pollResp?.data?.data || pollResp?.data;
              if (!active || !pd) return;
              if (pd.noticeReadUsage) setNoticeReadUsage(pd.noticeReadUsage);
              aplicarDeepPayload(pd);
              if (pd.status === 'COMPLETO' || pd.statusAprofundamento !== 'EM_ANDAMENTO' || pd.specs?.possuiArquivosReaisLidos) {
                setStatusAprofundamento('CONCLUIDO');
                setMensagemAprofundamento('');
                if (pollTimer) clearInterval(pollTimer);
              }
            } catch {
              // Mantém polling até atingir limite de segurança
            }
          }, 4500);
        } else {
          setStatusAprofundamento('CONCLUIDO');
          setMensagemAprofundamento('');
        }
      })
      .catch((err: any) => {
        if (!active) return;
        const status = err?.response?.status;
        const errCode = err?.response?.data?.code;
        if (status === 403 && (errCode === 'MONTHLY_QUOTA_EXCEEDED' || errCode === 'PLAN_UPGRADE_REQUIRED')) {
          const detailsUsage = err?.response?.data?.details?.usage;
          if (detailsUsage) setNoticeReadUsage(detailsUsage);
          setQuotaExceededBanner({
            message:
              err?.response?.data?.message ||
              'Você atingiu o limite de 4 leituras profundas de editais deste mês no Plano Avançado.',
            used: detailsUsage?.used ?? 4,
            limit: detailsUsage?.limit ?? 4,
            resetsAt: detailsUsage?.resetsAt,
          });
          setStatusAprofundamento('CONCLUIDO');
          setMensagemAprofundamento('');
          return;
        }
        console.warn('[LeitorEditais] Falha no deepRead inicial, agendando nova tentativa:', err);
        setTimeout(async () => {
          if (!active) return;
          try {
            const retryResp = await noticesApi.deepRead(selectedEditalId, false, selectedCompany?.id);
            const rd = retryResp?.data?.data || retryResp?.data;
            if (!active || !rd) return;
            if (rd.noticeReadUsage) setNoticeReadUsage(rd.noticeReadUsage);
            aplicarDeepPayload(rd);
            setStatusAprofundamento('CONCLUIDO');
            setMensagemAprofundamento('');
          } catch {
            if (active) {
              setStatusAprofundamento('CONCLUIDO');
              setMensagemAprofundamento('');
            }
          }
        }, 2500);
      });

    return () => {
      active = false;
      if (pollTimer) clearInterval(pollTimer);
    };
  }, [selectedEditalId, selectedCompany?.id]);

  const handleSelectEdital = (edital: EditalOption) => {
    if (!edital?.id || edital.id === selectedEditalId) return;
    setSelectedEditalId(edital.id);
    setSearchParams({ edital: edital.id });
    setAuditoria(null);
    setFichaSpecs(null);
    setCruzamentoEmpresa(null);
  };

  const handleDownloadArquivo = async (url: string, nomeArquivo: string) => {
    if (!url || baixandoArquivo) return;
    setBaixandoArquivo(true);
    const loadingToast = toast.loading(`Baixando ${nomeArquivo}...`);
    try {
      const normalizedUrl = url.replace(/^\/api\/v1\//, '/');
      const response = await api.get(normalizedUrl, { responseType: 'blob' });
      const rawBlob = response.data as Blob;
      const headerSlice = await rawBlob.slice(0, 8).text();
      const contentTypeHeader = String(response.headers?.['content-type'] || '').toLowerCase();
      let ext = '';
      let mimeType = contentTypeHeader.split(';')[0].trim();
      if (headerSlice.startsWith('%PDF-')) {
        ext = '.pdf';
        mimeType = 'application/pdf';
      } else if (headerSlice.startsWith('PK')) {
        ext = '.zip';
        mimeType = 'application/zip';
      } else if (mimeType.includes('pdf')) {
        ext = '.pdf';
      } else if (!mimeType || mimeType === 'text/plain' || mimeType === 'application/octet-stream') {
        ext = '.pdf';
        mimeType = 'application/pdf';
      }
      const baseName = (nomeArquivo || 'edital').trim();
      const safeBase = headerSlice.startsWith('%PDF-') && /\.txt$/i.test(baseName)
        ? baseName.replace(/\.txt$/i, '.pdf')
        : baseName;
      const finalName = /\.[a-z0-9]{2,5}$/i.test(safeBase)
        ? safeBase
        : `${safeBase}${ext || '.pdf'}`;
      const blobUrl = window.URL.createObjectURL(new Blob([rawBlob], { type: mimeType || 'application/pdf' }));
      const link = document.createElement('a');
      link.href = blobUrl;
      link.setAttribute('download', finalName);
      document.body.appendChild(link);
      link.click();
      link.remove();
      window.URL.revokeObjectURL(blobUrl);
      toast.success('Download concluído!', { id: loadingToast });
    } catch (err: any) {
      console.error('Erro no download:', err);
      let fallbackUrl: string | null = null;
      try {
        const errBlob = err?.response?.data;
        if (errBlob instanceof Blob) {
          const parsedErr = JSON.parse(await errBlob.text());
          if (typeof parsedErr?.fallbackUrl === 'string' && /^https?:\/\//i.test(parsedErr.fallbackUrl)) {
            fallbackUrl = parsedErr.fallbackUrl;
          }
        }
      } catch {
        // Ignora falha ao ler blob de erro
      }
      if (fallbackUrl) {
        window.open(fallbackUrl, '_blank', 'noopener,noreferrer');
        toast.success('Download direto indisponível no PNCP; abrindo a página oficial do órgão para baixar o edital.', { id: loadingToast });
      } else {
        toast.error('Arquivo indisponível diretamente no portal oficial para este registro.', { id: loadingToast });
      }
    } finally {
      setBaixandoArquivo(false);
    }
  };

  const handleUploadPdfManual = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (!file.name.toLowerCase().endsWith('.pdf')) {
      toast.error('Selecione um arquivo PDF válido.');
      return;
    }
    setUploadingPdf(true);
    const loadingToast = toast.loading('Lendo o arquivo PDF e auditando cláusulas...');
    try {
      const formData = new FormData();
      formData.append('file', file);
      if (selectedCompany?.id) {
        formData.append('companyId', selectedCompany.id);
      }
      const res = await api.post(`/notices/${encodeURIComponent(selectedEditalId || 'manual')}/analisar-pdf`, formData, {
        headers: { 'Content-Type': 'multipart/form-data' },
      });
      if (res.data?.success) {
        toast.success('PDF lido e auditado com sucesso!', { id: loadingToast });
        if (res.data.textoExtraido) {
          setEditalTexto(res.data.textoExtraido);
        }
        if (res.data.auditoriaDeterministica) {
          atualizarAuditoriaPreservando(res.data.auditoriaDeterministica);
        }
        if (res.data.fichaSpecs) {
          setFichaSpecs(res.data.fichaSpecs);
        }
        if (res.data.cruzamentoEmpresa) {
          setCruzamentoEmpresa(res.data.cruzamentoEmpresa);
        }
        setSourceMode('PDF_ANEXO_REAL');
      } else {
        toast.error(res.data?.message || 'Não foi possível extrair texto do PDF.', { id: loadingToast });
      }
    } catch (err: any) {
      toast.error(err?.response?.data?.message || 'Falha ao enviar o PDF.', { id: loadingToast });
    } finally {
      setUploadingPdf(false);
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  const dossier = selectedEditalData?.dossier;
  const ficha = dossier?.fichaTecnica;
  const crono = dossier?.cronogramaPrazosFatais;
  const itensBrutos =
    Array.isArray(fichaSpecs?.secoes?.objetoContratacao?.itensDetalhados) &&
      fichaSpecs.secoes.objetoContratacao.itensDetalhados.length > 0
      ? fichaSpecs.secoes.objetoContratacao.itensDetalhados
      : Array.isArray(dossier?.quadroItensDetalhado)
        ? dossier.quadroItensDetalhado
        : Array.isArray(selectedEditalData?.items)
          ? selectedEditalData.items
          : [];
  const itens = [...itensBrutos].sort((a: any, b: any) => {
    const na = Number(String(a?.numero ?? a?.itemNumber ?? a?.numeroItem ?? '999999').replace(/\D/g, '')) || 999999;
    const nb = Number(String(b?.numero ?? b?.itemNumber ?? b?.numeroItem ?? '999999').replace(/\D/g, '')) || 999999;
    return na - nb;
  });

  const secoes = fichaSpecs?.secoes;
  const textoLimpo = (v?: string | null, fallback = 'Não especificado expressamente nos trechos analisados — confira no documento oficial ao lado.') => {
    const rawStr = String(v || '').trim();
    const ehPlaceholderAnalise = /^(?:Em an[aá]lise|Analisando) os documentos oficiais/i.test(rawStr);
    const ehFragmentoPrompt =
      /^cat[aá]logo ou vistoria\s*\(/i.test(rawStr) ||
      /^ou instrumento equivalente(?:\s+e\s+atesto)?\.?$/i.test(rawStr) ||
      /se presencial\/remota,\s*prazos,\s*itens eliminat[oó]rios/i.test(rawStr);
    if (!rawStr || ehPlaceholderAnalise || ehFragmentoPrompt) {
      return (!fichaSpecs || statusAprofundamento === 'EM_ANDAMENTO')
        ? 'Analisando os documentos oficiais do certame...'
        : fallback;
    }
    return rawStr
      .replace(/\$\s*\\ge\s*\$/g, '≥')
      .replace(/\$\s*\\le\s*\$/g, '≤')
      .replace(/\*/g, '')
      .replace(/\s+/g, ' ')
      .trim();
  };
  const temPdfReal = sourceMode === 'PDF_ANEXO_REAL';

  const menuSecoes: Array<{ id: SecaoId; label: string; icon: React.ReactNode }> = [
    { id: 'visao', label: 'Visão Geral e Objeto', icon: <FileText className="w-4 h-4 shrink-0" /> },
    {
      id: 'auditoria',
      label: auditoria?.totalVicios
        ? `Auditoria de Cláusulas · ${auditoria.totalVicios}`
        : 'Auditoria de Cláusulas',
      icon: <Scale className="w-4 h-4 shrink-0" />,
    },
    { id: 'disputa', label: 'Disputa e Prazos', icon: <Calendar className="w-4 h-4 shrink-0" /> },
    { id: 'itens', label: `Itens e Quantidades · ${itens.length}`, icon: <Package className="w-4 h-4 shrink-0" /> },
    { id: 'entrega', label: 'Entrega e Execução', icon: <Truck className="w-4 h-4 shrink-0" /> },
    { id: 'habilitacao', label: 'Documentos Exigidos', icon: <FileCheck className="w-4 h-4 shrink-0" /> },
    { id: 'contrato', label: 'Pagamento e Contrato', icon: <CreditCard className="w-4 h-4 shrink-0" /> },
    {
      id: 'arquivos',
      label: arquivosParaConferencia.length ? `Anexos Oficiais · ${arquivosParaConferencia.length}` : 'Anexos Oficiais',
      icon: <Download className="w-4 h-4 shrink-0" />,
    },
  ];

  return (
    <div className="min-h-screen bg-[#F8FAFC] text-[#0B192C] pb-16 font-sans">
      <input
        type="file"
        accept=".pdf"
        ref={fileInputRef}
        onChange={handleUploadPdfManual}
        className="hidden"
      />

      <div className="max-w-[1440px] mx-auto px-4 sm:px-6 lg:px-8 py-6 space-y-5">
        {/* TOPO ÚNICO E COMPACTO: SELETOR À ESQUERDA + AÇÕES À DIREITA */}
        <div className="bg-white rounded-xl border border-slate-200 px-4 py-3.5 shadow-2xs flex flex-col gap-3">
          <div className="flex-1 min-w-0">
            <EditalSelector
              value={selectedEditalId}
              selectedId={selectedEditalId}
              onSelectEdital={handleSelectEdital}
              label="Edital selecionado para leitura:"
            />
          </div>

          <div className="grid grid-cols-2 sm:flex sm:flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              disabled={!selectedEditalId || baixandoArquivo}
              onClick={() =>
                handleDownloadArquivo(
                  `/notices/${encodeURIComponent(selectedEditalId)}/download-original`,
                  `Edital_${ficha?.numeroEdital || selectedEditalId}.pdf`,
                )
              }
              className="px-3.5 py-2 bg-[#0B192C] hover:bg-slate-800 disabled:bg-slate-200 disabled:text-slate-400 text-white rounded-lg text-xs font-bold transition flex items-center gap-1.5 cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" />
              <span>Baixar Edital</span>
            </button>

            <button
              type="button"
              disabled={uploadingPdf}
              onClick={() => fileInputRef.current?.click()}
              className="px-3.5 py-2 bg-white border border-slate-300 hover:bg-slate-50 disabled:opacity-50 text-[#0B192C] rounded-lg text-xs font-bold transition flex items-center gap-1.5 cursor-pointer"
            >
              <UploadCloud className="w-3.5 h-3.5 text-[#EA580C]" />
              <span>{uploadingPdf ? 'Processando...' : 'Anexar PDF'}</span>
            </button>

            <Link
              to={selectedEditalId ? `${/(?:^|\D)(41|42|43|71)\d{2}|(engenharia|constru|obra|alvenaria|arquitetura|paviment)/i.test(String(selectedCompany?.cnaePrincipal || '')) ? '/fornecedor/engenharia-obras' : '/fornecedor/precificacao'}?edital=${encodeURIComponent(selectedEditalId)}` : '#'}
              onClick={(e) => {
                if (!selectedEditalId) e.preventDefault();
              }}
              className={`px-3.5 py-2 rounded-lg text-xs font-bold transition flex items-center gap-1.5 ${selectedEditalId
                ? 'bg-[#EA580C] hover:bg-orange-600 text-white'
                : 'bg-slate-200 text-slate-400 pointer-events-none'
                }`}
            >
              <Calculator className="w-3.5 h-3.5" />
              <span>Precificar</span>
            </Link>

            <Link
              to={selectedEditalId ? `/fornecedor/propostas/criar?edital=${encodeURIComponent(selectedEditalId)}` : '#'}
              onClick={(e) => {
                if (!selectedEditalId) e.preventDefault();
              }}
              className={`px-3.5 py-2 rounded-lg text-xs font-bold transition flex items-center gap-1.5 ${selectedEditalId
                ? 'bg-slate-800 hover:bg-slate-900 text-white'
                : 'bg-slate-200 text-slate-400 pointer-events-none'
                }`}
            >
              <FileCheck className="w-3.5 h-3.5" />
              <span>Proposta</span>
            </Link>

            <button
              type="button"
              onClick={() => setLadoALado((v) => !v)}
              disabled={!selectedEditalId}
              className={`px-3.5 py-2 rounded-lg text-xs font-bold transition flex items-center gap-1.5 ${ladoALado
                ? 'bg-[#0B192C] text-white'
                : selectedEditalId
                  ? 'bg-white border border-slate-300 hover:bg-slate-50 text-[#0B192C]'
                  : 'bg-slate-100 text-slate-400 pointer-events-none'
                }`}
            >
              <Eye className="w-3.5 h-3.5" />
              <span>{ladoALado ? 'Fechar Conferência' : 'Conferir Edital Lado a Lado'}</span>
            </button>
          </div>
        </div>

        {/* BARRA DE COTA MENSAL DO LEITOR DE EDITAIS (AVANÇADO = 4/MÊS | MASTER = ILIMITADO) */}
        {noticeReadUsage && (
          noticeReadUsage.unlimited ? (
            <div className="px-4 py-2 rounded-lg bg-emerald-50/70 border border-emerald-200 text-xs text-emerald-900 flex flex-wrap items-center justify-between gap-2">
              <span className="font-bold">
                Leituras profundas ilimitadas ativas neste plano{noticeReadUsage.used > 0 ? ` — ${noticeReadUsage.used} ${noticeReadUsage.used === 1 ? 'edital analisado' : 'editais analisados'} este mês` : ''}
              </span>
              <span className="text-[11px] font-black uppercase tracking-wider text-emerald-700">
                Plano Master / Teste
              </span>
            </div>
          ) : noticeReadUsage.limit && noticeReadUsage.limit > 0 ? (
            <div className="px-4 py-2.5 rounded-xl bg-white border border-slate-200 shadow-xs flex flex-wrap items-center justify-between gap-3">
              <div className="flex-1 min-w-[220px] space-y-1.5">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-bold text-slate-800">
                    Cota mensal do Leitor de Editais: <strong className={noticeReadUsage.used >= noticeReadUsage.limit ? 'text-[#C2410C]' : 'text-[#0B192C]'}>{noticeReadUsage.used} de {noticeReadUsage.limit}</strong> editais lidos
                  </span>
                  <span className="text-[11px] text-slate-500">
                    Reabrir editais já lidos não consome cota
                  </span>
                </div>
                <div className="h-2 w-full rounded-full bg-slate-100 overflow-hidden">
                  <div
                    className={`h-full rounded-full transition-all duration-300 ${noticeReadUsage.used >= noticeReadUsage.limit ? 'bg-[#EA580C]' : 'bg-[#0070C0]'}`}
                    style={{ width: `${Math.min(100, Math.round((noticeReadUsage.used / noticeReadUsage.limit) * 100))}%` }}
                  />
                </div>
              </div>
              <Link
                to="/fornecedor/planos"
                className="px-3.5 py-2 rounded-lg bg-[#EA580C] hover:bg-[#C2410C] text-white font-black text-xs transition shrink-0"
              >
                Quero Ilimitado (Master)
              </Link>
            </div>
          ) : null
        )}

        {/* BANNER DE LIMITE MENSAL ATINGIDO (UPGRADE PARA MASTER) */}
        {quotaExceededBanner && (
          <div className="p-5 rounded-2xl bg-gradient-to-r from-[#0A2540] to-[#133b63] text-white shadow-lg border border-orange-400/30 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
            <div className="space-y-1">
              <p className="text-[11px] font-black uppercase tracking-wider text-amber-300">
                Limite mensal do Plano Avançado atingido ({quotaExceededBanner.used}/{quotaExceededBanner.limit} editais)
              </p>
              <h2 className="text-base font-black text-white">
                Você usou suas {quotaExceededBanner.limit} leituras profundas deste mês
              </h2>
              <p className="text-xs text-slate-200 max-w-2xl leading-relaxed">
                Você continua podendo consultar os {quotaExceededBanner.limit} editais já lidos normalmente. Para analisar novos editais sem limite — e ainda ganhar o <strong>Expertise Fiscal incluso</strong>, Engenharia & Obras, Concorrentes QSA e Pós-Vitória — migre agora para o <strong>Plano Master</strong>.
              </p>
            </div>
            <Link
              to="/fornecedor/planos"
              className="px-5 py-3 rounded-xl bg-[#EA580C] hover:bg-[#C2410C] text-white font-black text-xs shadow-md transition shrink-0"
            >
              Migrar para o Plano Master →
            </Link>
          </div>
        )}

        {/* FAIXA DE LEITURA PROGRESSIVA EM ANDAMENTO */}
        {selectedEditalId && statusAprofundamento === 'EM_ANDAMENTO' && (
          <div className="px-4 py-2.5 rounded-lg bg-blue-50 border border-blue-200 text-xs text-blue-950 flex items-center gap-2.5">
            <RefreshCw className="w-4 h-4 text-[#0070C0] animate-spin shrink-0" />
            <span className="font-semibold">
              {mensagemAprofundamento ||
                'Concluindo a leitura completa de todos os anexos e preparando a análise estratégica para sua empresa...'}
            </span>
          </div>
        )}

        {/* AVISO DISCRETO DE 1 LINHA QUANDO NÃO HOUVER PDF REAL */}
        {selectedEditalId && !carregandoEdital && sourceMode && !temPdfReal && (
          <div className="px-4 py-2.5 rounded-lg bg-slate-100 border border-slate-200 text-xs text-slate-700 flex items-center gap-2">
            <AlertCircle className="w-4 h-4 text-slate-600 shrink-0" />
            <span>
              {sourceMode === 'PDF_ESCANEADO_SEM_TEXTO'
                ? 'O documento publicado pelo órgão está em formato de imagem sem texto selecionável. Use o botão "Anexar PDF" acima caso possua a versão pesquisável.'
                : 'O portal oficial publicou apenas os dados resumidos deste certame, sem arquivo PDF legível. Use o botão "Anexar PDF" acima para leitura completa e auditoria de cláusulas.'}
            </span>
          </div>
        )}

        {/* AVISO DISCRETO DE PONTOS DE ATENÇÃO -> RADAR DE NULIDADES */}
        {selectedEditalId && !carregandoEdital && auditoria && auditoria.totalVicios > 0 && (
          <div className="px-4 py-2.5 rounded-lg bg-amber-50/80 border border-amber-200 text-xs text-amber-950 flex flex-wrap items-center justify-between gap-3">
            <span className="font-semibold flex items-center gap-2">
              <Scale className="w-4 h-4 text-[#EA580C] shrink-0" />
              {auditoria.totalVicios} {auditoria.totalVicios === 1 ? 'ponto de atenção encontrado' : 'pontos de atenção encontrados'} neste edital.
            </span>
            <Link
              to={`/fornecedor/radar-nulidades?edital=${encodeURIComponent(selectedEditalId)}`}
              className="px-3 py-1.5 rounded-lg bg-[#0B192C] hover:bg-slate-800 text-white font-bold text-xs transition shrink-0"
            >
              Ver Cláusulas no Radar de Nulidades
            </Link>
          </div>
        )}

        {/* ESTADO DE CARREGAMENTO OU SEM EDITAL SELECIONADO */}
        {!selectedEditalId ? (
          <div className="bg-white rounded-xl border border-slate-200 p-10 text-center space-y-2">
            <FileText className="w-8 h-8 text-slate-300 mx-auto" />
            <p className="text-sm font-bold text-[#0B192C]">Selecione um edital acima para iniciar a leitura</p>
            <p className="text-xs text-slate-500">
              Você pode buscar um edital monitorado pelo seletor acima ou abrir diretamente a partir do Radar de Oportunidades.
            </p>
          </div>
        ) : carregandoEdital && !selectedEditalData ? (
          <div className="bg-white rounded-xl border border-slate-200 p-10 text-center space-y-2">
            <RefreshCw className="w-6 h-6 text-[#0B192C] animate-spin mx-auto" />
            <p className="text-sm font-bold text-[#0B192C]">Carregando informações e documentos oficiais...</p>
          </div>
        ) : (
          /* LAYOUT CORPORATIVO EM 2 COLUNAS LADO A LADO */
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 lg:gap-6 items-start">
            {/* NAVEGAÇÃO HORIZONTAL TOUCH-FRIENDLY NO CELULAR/TABLET (< lg) */}
            <nav
              aria-label="Seções do Edital (Mobile)"
              className="flex lg:hidden overflow-x-auto gap-2 pb-2 -mx-1 px-1"
            >
              {menuSecoes.map((sec) => {
                const ativo = abaDossie === sec.id;
                return (
                  <button
                    key={sec.id}
                    type="button"
                    onClick={() => setAbaDossie(sec.id)}
                    className={`inline-flex items-center gap-2 px-3.5 py-2 min-h-[40px] rounded-lg text-xs font-bold transition whitespace-nowrap shrink-0 cursor-pointer border ${ativo
                      ? 'bg-[#0B192C] text-white border-[#0B192C]'
                      : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50 hover:text-[#0B192C]'
                      }`}
                  >
                    {sec.icon}
                    <span>{sec.label}</span>
                  </button>
                );
              })}
            </nav>

            {/* COLUNA ESQUERDA (~28%): MENU DE SEÇÕES (DESKTOP) + DOCUMENTOS DA EMPRESA */}
            <aside className="lg:col-span-4 xl:col-span-3 space-y-5">
              {/* Menu de Seções Desktop */}
              <nav
                aria-label="Seções do Edital"
                className="hidden lg:flex lg:flex-col bg-white rounded-xl border border-slate-200 p-2 gap-1 shadow-2xs"
              >
                {menuSecoes.map((sec) => {
                  const ativo = abaDossie === sec.id;
                  return (
                    <button
                      key={sec.id}
                      type="button"
                      onClick={() => setAbaDossie(sec.id)}
                      className={`flex items-center gap-2.5 px-3 py-2.5 rounded-lg text-xs font-bold transition text-left cursor-pointer ${ativo
                        ? 'bg-[#0B192C] text-white'
                        : 'text-slate-600 hover:bg-slate-100 hover:text-[#0B192C]'
                        }`}
                    >
                      {sec.icon}
                      <span>{sec.label}</span>
                    </button>
                  );
                })}
              </nav>

              {/* Documentos da Empresa para este Edital */}
              {cruzamentoEmpresa && (
                <div className="bg-white rounded-xl border border-slate-200 p-4 space-y-3 shadow-2xs">
                  <div className="flex items-center justify-between gap-2 border-b border-slate-100 pb-2.5">
                    <h3 className="text-xs font-black uppercase tracking-wider text-[#0B192C]">
                      Documentos da Empresa para este Edital
                    </h3>
                  </div>

                  <div className="divide-y divide-slate-100">
                    {(cruzamentoEmpresa.checklistDocumentos || []).map((docItem: any, idx: number) => {
                      const emDia = docItem.status === 'PRONTO';
                      const vencido = docItem.status === 'VENCIDO';
                      return (
                        <div
                          key={idx}
                          className="py-2.5 first:pt-0 last:pb-0 flex items-start justify-between gap-3 text-xs"
                        >
                          <span className="font-medium text-slate-800 leading-snug">
                            {docItem.requisito}
                          </span>
                          <span
                            className={`shrink-0 font-bold text-[11px] ${emDia
                              ? 'text-[#14532D]'
                              : vencido
                                ? 'text-red-700'
                                : 'text-slate-600'
                              }`}
                          >
                            {emDia ? 'Em dia' : vencido ? 'Vencido' : 'Falta anexar'}
                          </span>
                        </div>
                      );
                    })}
                  </div>

                  {cruzamentoEmpresa.totalPendentes > 0 && (
                    <div className="pt-2 border-t border-slate-100">
                      <Link
                        to="/fornecedor/habilitacao"
                        className="text-xs font-bold text-[#EA580C] hover:underline inline-block"
                      >
                        Regularizar documentos de habilitação →
                      </Link>
                    </div>
                  )}
                </div>
              )}
            </aside>

            {/* COLUNA DIREITA (~72%): FOLHA CORPORATIVA DE LEITURA */}
            <main className="lg:col-span-8 xl:col-span-9 bg-white rounded-xl border border-slate-200 shadow-2xs overflow-hidden">
              <div className={ladoALado ? 'grid grid-cols-1 xl:grid-cols-2 divide-y xl:divide-y-0 xl:divide-x divide-slate-200' : ''}>
                <div className="min-w-0">
                  {/* CABEÇALHO LIMPO DO EDITAL + VEREDITO PRÁTICO */}
                  <div className="p-4 sm:p-6 border-b border-slate-200 space-y-4 break-words">
                    <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
                      <div className="space-y-1">
                        <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500 font-semibold">
                          <span>Edital nº {ficha?.numeroEdital || selectedEditalData?.noticeNumber || selectedEditalId}</span>
                          <span>·</span>
                          <span>{ficha?.municipioUf || selectedEditalData?.municipality || 'Âmbito Nacional'}</span>
                          <span>·</span>
                          <span className="font-mono">
                            CNPJ {ficha?.cnpjFormatado || formatCnpj(selectedEditalData?.buyerDocument)}
                          </span>
                        </div>
                        <h1 className="text-lg sm:text-xl font-black text-[#0B192C] leading-snug">
                          {ficha?.razaoSocial || selectedEditalData?.buyerName || 'Órgão Licitante'}
                        </h1>
                      </div>

                      <div className="sm:text-right shrink-0">
                        <span className="text-[11px] font-bold uppercase tracking-wider text-slate-400 block">
                          Valor Estimado
                        </span>
                        <span className="text-base sm:text-lg font-black text-[#0B192C]">
                          {ficha?.valorGlobalFormatado || formatBRL(selectedEditalData?.estimatedValue)}
                        </span>
                      </div>
                    </div>

                    {/* VEREDITO PRÁTICO OBJETIVO EM 3 LINHAS */}
                    {cruzamentoEmpresa && Array.isArray(cruzamentoEmpresa.veredito3Linhas) && (
                      <div className="pt-3 border-t border-slate-100 space-y-1.5">
                        <p className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
                          Veredito Prático — {cruzamentoEmpresa.razaoSocial} ({cruzamentoEmpresa.porte})
                        </p>
                        <div className="space-y-1 text-xs text-slate-700 leading-relaxed">
                          {cruzamentoEmpresa.veredito3Linhas.map((linha: string, idx: number) => {
                            const limpa = String(linha || '').replace(/^[\s⚠️✅❌🔍📌🛡️]+/gu, '').trim();
                            const ehAlerta = /aten[çc][ãa]o|pendente|alerta|restritiv/i.test(limpa);
                            const ehErro = /impedid|inapto|vedad/i.test(limpa);
                            return (
                              <div key={idx} className="flex items-start gap-2 font-medium text-[#0F172A]">
                                {ehErro ? (
                                  <ShieldAlert className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
                                ) : ehAlerta ? (
                                  <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
                                ) : (
                                  <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
                                )}
                                <span>{limpa}</span>
                              </div>
                            );
                          })}
                        </div>
                      </div>
                    )}
                  </div>

                  {/* ALERTA VISÍVEL DE SESSÃO ENCERRADA OU SUSPENSA */}
                  {(() => {
                    const dataLimiteRaw = selectedEditalData?.closingAt || selectedEditalData?.openingAt;
                    const dataLimiteDt = dataLimiteRaw ? parseDataBrOuIso(dataLimiteRaw) : null;
                    const statusRaw = String(selectedEditalData?.status || '').toLowerCase();
                    const statusEncerrado = /encerrad|suspens|revogad|anulad|cancelad|homologad|fracassad|desert|concluid|fechad/.test(statusRaw);
                    const prazoVencido = Boolean(dataLimiteDt && dataLimiteDt.getTime() < Date.now());
                    if (!prazoVencido && !statusEncerrado) return null;
                    return (
                      <div className="mx-4 sm:mx-6 mt-4 rounded-xl border-2 border-rose-300 bg-rose-50 px-4 py-3 flex items-start gap-3">
                        <AlertTriangle className="w-5 h-5 text-rose-600 shrink-0 mt-0.5" />
                        <div className="space-y-0.5 text-xs sm:text-sm">
                          <div className="font-black text-rose-900 uppercase tracking-wide">
                            Sessão Encerrada — Edital apenas para consulta histórica
                          </div>
                          <p className="text-rose-800 leading-relaxed">
                            {dataLimiteDt
                              ? `O prazo de envio de propostas ou abertura deste certame encerrou em ${formatPncpDateBR(dataLimiteDt.toISOString(), true)}.`
                              : 'Este certame consta como encerrado ou suspenso no portal oficial.'}{' '}
                            Você ainda pode estudar o edital como referência, mas não é mais possível protocolar proposta nesta disputa.
                          </p>
                        </div>
                      </div>
                    );
                  })()}

                  {/* CONTEÚDO DA SEÇÃO SELECIONADA */}
                  <div className="p-4 sm:p-6 text-sm text-slate-700 leading-relaxed break-words">
                    {/* 1. VISÃO GERAL E OBJETO */}
                    {abaDossie === 'visao' && (
                      <div className="space-y-6">
                        <div className="p-4 rounded-xl bg-slate-50 border border-slate-200 text-xs space-y-1">
                          <div className="font-bold text-[#0B192C]">Resumo Prático desta Etapa</div>
                          <p className="font-sans text-[14px] sm:text-[15px] font-semibold text-[#0F172A] leading-relaxed">
                            {textoLimpo(
                              fichaSpecs?.explicacaoProfessor?.bloco1ObjetoPratico?.resumoDidatico ||
                              'Aqui você confere exatamente o que o órgão público quer comprar ou contratar, o valor estimado e o resumo prático de todos os documentos oficiais do certame.'
                            )}
                          </p>
                        </div>
                        <div className="space-y-1.5">
                          <h2 className="text-xs font-bold uppercase tracking-wider text-slate-500">
                            Objeto da Contratação
                          </h2>
                          <p className="text-sm text-[#0B192C] font-medium whitespace-pre-line leading-relaxed">
                            {secoes?.objetoContratacao?.oQueOrgaoQuer ||
                              dossier?.descricaoExplicativaObjeto?.objetoIntegral ||
                              selectedEditalData?.object ||
                              'Objeto oficial conforme registro do certame.'}
                          </p>
                          {fichaSpecs?.explicacaoProfessor ? (
                            <div className="mt-5 pt-5 border-t border-slate-200 space-y-4">
                              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                                <div>
                                  <h3 className="text-sm font-black uppercase tracking-wider text-[#0B192C]">
                                    Explicação Completa do Edital — Aula Prática do Certame
                                  </h3>
                                  <p className="text-xs text-slate-500 mt-0.5">
                                    Tradução didática de todas as regras do certame baseada exclusivamente nos documentos oficiais lidos.
                                  </p>
                                </div>
                              </div>

                              <div className="grid grid-cols-1 gap-3">
                                {[
                                  fichaSpecs.explicacaoProfessor.bloco1ObjetoPratico,
                                  fichaSpecs.explicacaoProfessor.bloco2DisputaEPrazos,
                                  fichaSpecs.explicacaoProfessor.bloco3HabilitacaoCompleta,
                                  fichaSpecs.explicacaoProfessor.bloco4GarantiasECustosOcultos,
                                  fichaSpecs.explicacaoProfessor.bloco5EntregaPagamentoVigenciaPenalidades,
                                  fichaSpecs.explicacaoProfessor.bloco6BeneficiosMeEppEstrategia,
                                  fichaSpecs.explicacaoProfessor.bloco7PontosCriticosEFormalismo,
                                ]
                                  .filter(Boolean)
                                  .map((bloco: any, idx: number) => (
                                    <div
                                      key={idx}
                                      className="bg-slate-50 border border-slate-200 rounded-xl p-4 space-y-2"
                                    >
                                      <div className="flex flex-wrap items-center justify-between gap-2">
                                        <h4 className="text-xs sm:text-sm font-extrabold text-[#0B192C]">
                                          {bloco.titulo}
                                        </h4>
                                        {bloco.referenciaFonte && (
                                          <span className="text-[11px] font-semibold text-slate-600 bg-white border border-slate-200 px-2.5 py-0.5 rounded-full">
                                            {bloco.referenciaFonte}
                                          </span>
                                        )}
                                      </div>
                                      <p className="text-xs sm:text-sm text-slate-700 whitespace-pre-line leading-relaxed">
                                        {bloco.resumoDidatico}
                                      </p>
                                    </div>
                                  ))}
                              </div>
                            </div>
                          ) : fichaSpecs?.resumoExplicado ? (
                            <div className="mt-4 pt-4 border-t border-slate-100">
                              <h3 className="text-xs font-bold uppercase tracking-wider text-slate-500 mb-2">
                                Parecer Executivo & Leitura Prática do Edital
                              </h3>
                              <p className="text-xs sm:text-sm text-slate-700 whitespace-pre-line leading-relaxed bg-slate-50 border border-slate-200 rounded-xl p-4">
                                {fichaSpecs.resumoExplicado}
                              </p>
                            </div>
                          ) : null}

                          {/* CARD DEDICADO: ESTRATÉGIA PRÁTICA PARA A EMPRESA ATIVA */}
                          {cruzamentoEmpresa?.estrategiaPratica && (
                            <div className="mt-5 rounded-xl border border-[#0B192C]/20 bg-[#0B192C]/[0.02] p-4 space-y-3">
                              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 pb-2">
                                <h3 className="text-xs sm:text-sm font-black text-[#0B192C]">
                                  Estratégia Prática para {cruzamentoEmpresa.razaoSocial}
                                </h3>
                                <span className="text-[11px] font-bold px-2.5 py-0.5 rounded-full bg-white border border-slate-200 text-slate-700">
                                  Porte: {cruzamentoEmpresa.porte}
                                </span>
                              </div>

                              <p className="text-xs sm:text-sm text-slate-800 font-medium leading-relaxed">
                                {cruzamentoEmpresa.estrategiaPratica.resumoExecutivo}
                              </p>

                              {Array.isArray(cruzamentoEmpresa.estrategiaPratica.beneficiosLc123) &&
                                cruzamentoEmpresa.estrategiaPratica.beneficiosLc123.length > 0 && (
                                  <div className="space-y-1">
                                    <span className="text-[11px] font-bold uppercase tracking-wider text-emerald-800 block">
                                      Benefícios e Regras de Porte (LC 123/2006)
                                    </span>
                                    <ul className="list-disc pl-4 space-y-1 text-xs text-slate-700">
                                      {cruzamentoEmpresa.estrategiaPratica.beneficiosLc123.map((b: string, i: number) => (
                                        <li key={i}>{b}</li>
                                      ))}
                                    </ul>
                                  </div>
                                )}

                              {Array.isArray(cruzamentoEmpresa.estrategiaPratica.impactosCaixaEHabilitacao) &&
                                cruzamentoEmpresa.estrategiaPratica.impactosCaixaEHabilitacao.length > 0 && (
                                  <div className="space-y-1">
                                    <span className="text-[11px] font-bold uppercase tracking-wider text-[#0B192C] block">
                                      Impactos na Habilitação e no Caixa
                                    </span>
                                    <ul className="list-disc pl-4 space-y-1 text-xs text-slate-700">
                                      {cruzamentoEmpresa.estrategiaPratica.impactosCaixaEHabilitacao.map((imp: string, i: number) => (
                                        <li key={i}>{imp}</li>
                                      ))}
                                    </ul>
                                  </div>
                                )}

                              {Array.isArray(cruzamentoEmpresa.estrategiaPratica.itensForaDoPerfil) &&
                                cruzamentoEmpresa.estrategiaPratica.itensForaDoPerfil.length > 0 && (
                                  <div className="rounded-lg bg-amber-50 border border-amber-200 p-2.5 text-xs text-amber-900">
                                    {cruzamentoEmpresa.estrategiaPratica.itensForaDoPerfil.map((al: string, i: number) => (
                                      <p key={i}>{al}</p>
                                    ))}
                                  </div>
                                )}
                            </div>
                          )}

                          {/* TRADUÇÃO PRÁTICA EM REAIS PARA LEIGOS (QUANTO ISSO SIGNIFICA NO SEU BOLSO) */}
                          {(() => {
                            const valorEst = Number(
                              ficha?.valorEstimado ||
                              selectedEditalData?.estimatedValue ||
                              selectedEditalData?.valorEstimado ||
                              0,
                            );
                            if (!valorEst || valorEst <= 0) return null;
                            const textoFinanceiro = `${secoes?.financeiroEContrato?.garantiaProposta || ''} ${secoes?.documentosExigidosHabilitacao?.balancoPatrimonial || ''} ${secoes?.documentosExigidosHabilitacao?.exigenciaIndicesContabeis || ''}`.toLowerCase();
                            const rawGarantiaProp = String(secoes?.financeiroEContrato?.garantiaProposta || '').trim();
          const negaGarantiaProp =
            !rawGarantiaProp ||
            /n[aã]o\s+(exig|h[aá]|se\s+aplica|consta|previst|localizad|informad|identificad|mencionad)|dispensad[ao]|sem\s+garantia|ausente|nenhuma|isent[ao]/i.test(rawGarantiaProp);
          const exigeGarantiaProp =
            !negaGarantiaProp &&
            /obrigat[óo]ri|1%|cau[cç][aã]o\s+de\s+1|exigid[ao]/i.test(rawGarantiaProp);
          const mencionaGarantiaSemPct =
            !negaGarantiaProp &&
            !exigeGarantiaProp &&
            /garantia|cau[cç][aã]o|art\.?\s*58/i.test(rawGarantiaProp);
                            const plMatch = textoFinanceiro.match(/patrim[ôo]nio\s+l[íi]quido[^0-9]{0,30}(\d{1,2})\s*%/i);
                            const plPct = plMatch ? Math.min(10, Number(plMatch[1])) : 10;
                            const valorPl = valorEst * (plPct / 100);
                            const valorGarantia1Pct = valorEst * 0.01;
                            const ehObra = /obra|engenharia|concorr[êe]ncia|pavimenta[çc][ãa]o|bloquete|asfalto|asf[áa]ltic|drenagem|recapeamento|terraplanagem|saneamento|cal[çc]ada|meio-?fio|sarjeta|constru[çc][ãa]o|amplia[çc][ãa]o|edifica[çc][ãa]o|reforma\s+(?:de|da|do|predial)|ponte|viaduto/i.test(`${ficha?.modalidade || ''} ${ficha?.objeto || ''} ${selectedEditalData?.object || ''}`);
                    const pisoInex = valorEst * (ehObra ? 0.75 : 0.5);

                            return (
                              <div className="mt-4 rounded-xl border border-blue-200 bg-blue-50/50 p-4 space-y-2.5 text-xs">
                                <div className="font-black text-[#0B192C] uppercase tracking-wider text-[11px]">
                                  Tradução Prática em Reais (O que estes números significam para sua empresa)
                                </div>
                                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                                  <div className="rounded-lg bg-white border border-blue-100 p-3">
                                    <span className="block text-[11px] font-bold text-slate-600">
                                      Patrimônio Líquido ({plPct}% · Art. 69 §4º)
                                    </span>
                                    <strong className="text-sm font-black text-[#0B192C]">{formatBRL(valorPl)}</strong>
                                    <p className="text-[11px] text-slate-600 mt-0.5">
                                      É o valor mínimo de capital próprio no balanço que o órgão pode pedir para comprovar saúde financeira.
                                    </p>
                                  </div>
                                  <div className="rounded-lg bg-white border border-blue-100 p-3">
                                    <span className="block text-[11px] font-bold text-slate-600">
                                      Garantia de Proposta (1% · Art. 58)
                                    </span>
                                    <strong className="text-sm font-black text-[#0B192C]">
                                      {exigeGarantiaProp ? formatBRL(valorGarantia1Pct) : mencionaGarantiaSemPct ? 'Verificar no edital' : 'Não exigida'}
                                    </strong>
                                    <p className="text-[11px] text-slate-600 mt-0.5">
                                      {exigeGarantiaProp
                                        ? 'Valor estimado de caução/seguro-garantia (1%) exigido antes da sessão.'
                                        : mencionaGarantiaSemPct
                                          ? 'O texto menciona garantia — confirme no edital se é garantia de proposta (Art. 58) ou de execução contratual.'
                                          : 'Nenhuma caução prévia identificada para enviar proposta.'}
                                    </p>
                                  </div>
                                  <div className="rounded-lg bg-white border border-blue-100 p-3">
                                    <span className="block text-[11px] font-bold text-slate-600">
                                      Alerta de Preço Muito Baixo ({ehObra ? '75%' : '50%'})
                                    </span>
                                    <strong className="text-sm font-black text-[#C2410C]">{formatBRL(pisoInex)}</strong>
                                    <p className="text-[11px] text-slate-600 mt-0.5">
                                      Lances abaixo deste patamar podem exigir planilha de custos provando que você não terá prejuízo.
                                    </p>
                                    {ehObra && (
                                      <a
                                        href={`/fornecedor/engenharia-obras?edital=${encodeURIComponent(String(selectedEditalData?.id || ''))}`}
                                        className="mt-2 inline-flex items-center gap-1.5 rounded-lg bg-slate-900 px-3 py-1.5 text-[11px] font-bold text-white hover:bg-orange-600 transition-colors"
                                      >
                                        Orçar Obra em Engenharia
                                      </a>
                                    )}
                                  </div>
                                </div>
                              </div>
                            );
                          })()}

                          {/* PONTOS CRÍTICOS ENCONTRADOS NOS ANEXOS */}
                          {auditoria && Array.isArray(auditoria.apontamentos) && auditoria.apontamentos.length > 0 && (
                            <div className="mt-5 space-y-3">
                              <h3 className="text-xs sm:text-sm font-black uppercase tracking-wider text-rose-800">
                                Pontos Críticos Encontrados nos Anexos ({auditoria.apontamentos.length})
                              </h3>
                              <div className="space-y-2.5">
                                {auditoria.apontamentos.map((ap, idx) => (
                                  <div key={idx} className="rounded-xl border border-rose-200 bg-rose-50/40 p-3.5 space-y-1.5 text-xs">
                                    <div className="flex flex-wrap items-center justify-between gap-2">
                                      <strong className="text-[#0B192C]">{ap.titulo}</strong>
                                      <span className="text-[11px] font-semibold text-slate-600 bg-white border border-slate-200 px-2 py-0.5 rounded-full">
                                        {ap.arquivoOrigem || 'Documento oficial'} · Pág. {ap.pagina || '1'} · {ap.clausula || 'Cláusula'}
                                      </span>
                                    </div>
                                    <p className="text-slate-700 italic bg-white/80 border border-rose-100 rounded-lg p-2">
                                      &ldquo;{textoLimpo(ap.trechoLiteral)}&rdquo;
                                    </p>
                                    <p className="text-slate-700">{ap.explicacaoSimples}</p>
                                    <div className="flex flex-wrap items-center justify-between gap-2 pt-1 text-[11px]">
                                      <span className="font-bold text-[#0070C0]">{ap.fundamentoLegal}</span>
                                      <span className="font-bold text-rose-800">Ação recomendada: {ap.acaoRecomendada}</span>
                                    </div>
                                  </div>
                                ))}
                              </div>
                            </div>
                          )}
                        </div>

                        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 pt-4 border-t border-slate-100">
                          <div>
                            <span className="text-[11px] font-bold uppercase tracking-wider text-slate-400 block">
                              Modalidade
                            </span>
                            <span className="text-xs font-bold text-[#0B192C]">
                              {ficha?.modalidade || selectedEditalData?.modality || 'Não informada'}
                            </span>
                          </div>
                          <div>
                            <span className="text-[11px] font-bold uppercase tracking-wider text-slate-400 block">
                              Modo de Disputa
                            </span>
                            <span className="text-xs font-bold text-[#0B192C]">
                              {ficha?.modoDisputa || selectedEditalData?.modoDisputa || 'Não informado'}
                            </span>
                          </div>
                          <div>
                            <span className="text-[11px] font-bold uppercase tracking-wider text-slate-400 block">
                              Critério de Julgamento
                            </span>
                            <span className="text-xs font-bold text-[#0B192C]">
                              {ficha?.criterioJulgamento || selectedEditalData?.judgmentCriterion || 'Menor Preço'}
                            </span>
                          </div>
                          <div>
                            <span className="text-[11px] font-bold uppercase tracking-wider text-slate-400 block">
                              Regime Jurídico
                            </span>
                            <span className="text-xs font-bold text-[#14532D]">Lei Federal nº 14.133/2021</span>
                          </div>
                        </div>

                        {fichaSpecs?.tipoEmpresaParticipacao && (
                          <div className="pt-4 border-t border-slate-200 space-y-3">
                            <h3 className="text-xs font-black uppercase tracking-wider text-[#0B192C]">
                              Quem Pode Participar (Tipo de Empresa)
                            </h3>
                            <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs">
                              <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 space-y-1.5">
                                <span className="text-[11px] font-bold uppercase tracking-wider text-slate-500 block">
                                  Regime de Participação / Porte
                                </span>
                                <p className="font-bold text-[#0B192C]">{textoLimpo(fichaSpecs.tipoEmpresaParticipacao.regimePorte)}</p>
                                <ul className="list-disc list-inside text-slate-600 space-y-1">
                                  {(fichaSpecs.tipoEmpresaParticipacao.regrasMeEpp || []).map((regra: string, idx: number) => (
                                    <li key={idx}>{textoLimpo(regra)}</li>
                                  ))}
                                </ul>
                              </div>

                              <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 space-y-1.5">
                                <span className="text-[11px] font-bold uppercase tracking-wider text-slate-500 block">
                                  Ramo de Atividade Compatível
                                </span>
                                <p className="font-sans text-[14px] sm:text-[15px] font-semibold text-[#0F172A] leading-relaxed">{textoLimpo(fichaSpecs.tipoEmpresaParticipacao.ramoAtividadeCompativel)}</p>
                              </div>

                              <div className={`p-3.5 rounded-xl border space-y-1.5 ${fichaSpecs.tipoEmpresaParticipacao.consorcio?.alertaSemJustificativa ? 'bg-amber-50/70 border-amber-200' : 'bg-slate-50 border-slate-200'}`}>
                                <div className="flex items-center justify-between gap-2">
                                  <span className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
                                    Consórcios ({fichaSpecs.tipoEmpresaParticipacao.consorcio?.status === 'PERMITIDO' ? 'Permitido' : fichaSpecs.tipoEmpresaParticipacao.consorcio?.status === 'VEDADO' ? 'Vedado' : 'Não especificado no edital'})
                                  </span>
                                  <span className="text-[10px] font-mono text-slate-500">{fichaSpecs.tipoEmpresaParticipacao.consorcio?.referencia}</span>
                                </div>
                                <p className="font-sans text-[14px] sm:text-[15px] font-semibold text-[#0F172A] leading-relaxed">{textoLimpo(fichaSpecs.tipoEmpresaParticipacao.consorcio?.detalhe)}</p>
                                {fichaSpecs.tipoEmpresaParticipacao.consorcio?.alertaSemJustificativa && (
                                  <p className="text-[11px] font-bold text-amber-800">
                                    Atenção: vedação a consórcio sem justificativa técnica expressa pode violar o Art. 15 da Lei nº 14.133/2021.
                                  </p>
                                )}
                              </div>

                              <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 space-y-1.5">
                                <div className="flex items-center justify-between gap-2">
                                  <span className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
                                    Cooperativas, OSCIP e Estrangeiras
                                  </span>
                                  <span className="text-[10px] font-mono text-slate-500">{fichaSpecs.tipoEmpresaParticipacao.cooperativasOscip?.referencia}</span>
                                </div>
                                <p className="text-slate-700"><strong>Cooperativas/OSCIP:</strong> {textoLimpo(fichaSpecs.tipoEmpresaParticipacao.cooperativasOscip?.detalhe)}</p>
                                <p className="text-slate-700"><strong>Estrangeiras:</strong> {textoLimpo(fichaSpecs.tipoEmpresaParticipacao.empresasEstrangeiras?.detalhe)}</p>
                              </div>
                            </div>
                            <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 text-xs space-y-1">
                              <span className="text-[11px] font-bold uppercase tracking-wider text-slate-500 block">
                                Impedimentos Legais Obrigatórios
                              </span>
                              <ul className="list-disc list-inside text-slate-600 space-y-0.5">
                                {(fichaSpecs.tipoEmpresaParticipacao.impedimentosLegais || []).map((imp: string, idx: number) => (
                                  <li key={idx}>{textoLimpo(imp)}</li>
                                ))}
                              </ul>
                            </div>
                          </div>
                        )}
                      </div>
                    )}

                    {/* 1B. AUDITORIA INVESTIGATIVA E NULIDADES */}
                    {abaDossie === 'auditoria' && (
                      <div className="space-y-4 text-xs sm:text-sm">
                        <div className="p-4 rounded-xl bg-slate-50 border border-slate-200 text-xs space-y-1">
                          <div className="font-bold text-[#0B192C]">Resumo Prático desta Etapa</div>
                          <p className="font-sans text-[14px] sm:text-[15px] font-semibold text-[#0F172A] leading-relaxed">
                            {auditoria?.totalVicios
                              ? `Encontramos ${auditoria.totalVicios} ponto(s) que merecem sua atenção antes da disputa. Você pode usar as provas literais abaixo para pedir esclarecimento ou impugnar exigências abusivas dentro do prazo legal.`
                              : 'Analisamos todas as regras do edital à luz da Lei nº 14.133/2021 para identificar exigências exageradas, restrições à concorrência ou falhas formais que possam ser questionadas.'}
                          </p>
                        </div>
                        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-3">
                          <div>
                            <h2 className="text-xs font-bold uppercase tracking-wider text-slate-500">
                              Auditoria Investigativa de Cláusulas e Nulidades (Lei 14.133/2021)
                            </h2>
                            <p className="text-xs text-slate-600 mt-1">
                              {auditoria?.mensagem || 'Verificando cláusulas restritivas, exigências ilegais e contradições nos documentos oficiais.'}
                            </p>
                          </div>
                          <Link
                            to={`/fornecedor/radar-nulidades?edital=${encodeURIComponent(selectedEditalId)}`}
                            className="px-3 py-1.5 rounded-lg bg-[#0B192C] hover:bg-slate-800 text-white font-bold text-xs transition shrink-0"
                          >
                            Abrir no Radar de Nulidades
                          </Link>
                        </div>

                        {fichaSpecs?.analisePrincipiologica && (
                          <div className="space-y-2.5">
                            <div className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
                              Fluxograma Investigativo Obrigatório (Lei nº 14.133/2021)
                            </div>
                            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                              {(['atestadoCapacidadeTecnica', 'garantiaCaucao', 'formalismoERestricoes', 'crivoPrincipios14133'] as const).map((chave) => {
                                const blocoRaw = (fichaSpecs as any).analisePrincipiologica?.[chave];
                                if (!blocoRaw) return null;
                                const reNegaGarantia = /n[aã]o\s+(exig|h[aá]|se\s+aplica|consta|previst|localizad|informad|identificad|mencionad)|dispensad[ao]|sem\s+garantia|ausente|nenhuma|isent[ao]/i;
                                const gPropFonte = String((secoes?.financeiroEContrato as any)?.garantiaProposta || '').trim();
                                const gContFonte = String((secoes?.financeiroEContrato as any)?.garantiaContratual || '').trim();
                                const semGarantiaUnificada =
                                  chave === 'garantiaCaucao' &&
                                  (!gPropFonte || reNegaGarantia.test(gPropFonte)) &&
                                  (!gContFonte || reNegaGarantia.test(gContFonte));
                                const bloco = semGarantiaUnificada
                                  ? {
                                      ...blocoRaw,
                                      statusConformidade: 'CONFORME',
                                      oQueExige: 'Não exigida nos arquivos analisados (alinhado com a seção de Garantias).',
                                      valorOuLimite: 'Não exigida',
                                    }
                                  : blocoRaw;
                                const cor = bloco.statusConformidade === 'IRREGULAR'
                                  ? 'border-rose-200 bg-rose-50/50'
                                  : bloco.statusConformidade === 'ALERTA'
                                    ? 'border-amber-200 bg-amber-50/50'
                                    : 'border-emerald-200 bg-emerald-50/40';
                                const badge = bloco.statusConformidade === 'IRREGULAR'
                                  ? 'bg-rose-100 text-rose-800'
                                  : bloco.statusConformidade === 'ALERTA'
                                    ? 'bg-amber-100 text-amber-800'
                                    : 'bg-emerald-100 text-emerald-800';
                                return (
                                  <div key={chave} className={`rounded-xl border p-3.5 space-y-2 text-xs ${cor}`}>
                                    <div className="flex items-start justify-between gap-2">
                                      <strong className="text-[#0B192C] leading-snug">{bloco.titulo}</strong>
                                      <span className={`rounded-full px-2 py-0.5 text-[10px] font-bold shrink-0 ${badge}`}>
                                        {bloco.statusConformidade}
                                      </span>
                                    </div>
                                    <div>
                                      <span className="font-semibold text-slate-700">O que exige: </span>
                                      <span className="text-slate-800">{bloco.oQueExige}</span>
                                    </div>
                                    <div>
                                      <span className="font-semibold text-slate-700">Valor / Limite: </span>
                                      <span className="text-slate-800">{bloco.valorOuLimite}</span>
                                    </div>
                                    <div>
                                      <span className="font-semibold text-slate-700">Por quê (Justificativa): </span>
                                      <span className="text-slate-800">{bloco.porQueJustificativa}</span>
                                    </div>
                                    {Array.isArray(bloco.principiosAfetados) && bloco.principiosAfetados.length > 0 && (
                                      <div className="flex flex-wrap gap-1">
                                        {bloco.principiosAfetados.map((p: string, i: number) => (
                                          <span key={i} className="rounded bg-white/80 border border-slate-200 px-1.5 py-0.5 text-[10px] text-slate-700">
                                            {p}
                                          </span>
                                        ))}
                                      </div>
                                    )}
                                    <blockquote className="rounded-lg border border-slate-200 bg-white p-3.5 font-sans text-[14px] font-semibold text-[#0F172A] leading-relaxed break-words">
                                      "{textoLimpo(bloco.trechoLiteral)}"
                                    </blockquote>
                                    <div className="text-[11px] text-slate-500">Fonte: {bloco.referenciaFonte}</div>
                                  </div>
                                );
                              })}
                            </div>
                          </div>
                        )}

                        {auditoria && Array.isArray(auditoria.apontamentos) && auditoria.apontamentos.length > 0 ? (
                          <div className="space-y-3">
                            {auditoria.apontamentos.map((ap, idx) => (
                              <div key={ap.id || idx} className="rounded-xl border border-rose-200 bg-rose-50/40 p-4 space-y-2 text-xs">
                                <div className="flex flex-wrap items-center justify-between gap-2">
                                  <strong className="text-sm text-[#0B192C]">{ap.titulo}</strong>
                                  <span className="rounded-full bg-rose-100 px-2.5 py-0.5 text-[11px] font-bold text-rose-800">
                                    {ap.gravidade} · {ap.arquivoOrigem || 'Documento oficial'} · Pág. {ap.pagina || '1'}
                                    {ap.clausula ? ` · ${ap.clausula}` : ''}
                                  </span>
                                </div>
                                <blockquote className="rounded-lg border border-rose-100 bg-white p-3.5 font-sans text-[14px] font-semibold text-[#0F172A] leading-relaxed break-words">
                                  &ldquo;{textoLimpo(ap.trechoLiteral)}&rdquo;
                                </blockquote>
                                {ap.explicacaoSimples && (
                                  <p className="font-sans text-[14px] sm:text-[15px] font-semibold text-[#0F172A] leading-relaxed">{ap.explicacaoSimples}</p>
                                )}
                                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pt-2 border-t border-rose-100">
                                  <span className="font-bold text-[#0070C0]">{ap.fundamentoLegal}</span>
                                  <Link
                                    to={`/fornecedor/impugnacao?${new URLSearchParams({
                                      edital: selectedEditalId,
                                      vicio: ap.titulo,
                                      trecho: ap.trechoLiteral,
                                      fundamento: ap.fundamentoLegal,
                                      arquivo: ap.arquivoOrigem || '',
                                      pagina: String(ap.pagina || ''),
                                    }).toString()}`}
                                    className="inline-flex items-center justify-center gap-1.5 rounded-lg bg-[#EA580C] hover:bg-orange-600 px-3 py-1.5 text-xs font-bold text-white transition shrink-0"
                                  >
                                    <Scale className="w-3.5 h-3.5" />
                                    Gerar Impugnação / Esclarecimento
                                  </Link>
                                </div>
                              </div>
                            ))}
                          </div>
                        ) : statusAprofundamento === 'EM_ANDAMENTO' ? (
                          <div className="rounded-xl border border-blue-200 bg-blue-50 p-4 text-xs text-blue-950 font-semibold">
                            Lendo todos os documentos oficiais do certame para concluir a auditoria investigativa de cláusulas...
                          </div>
                        ) : !temPdfReal ? (
                          <div className="rounded-xl border border-amber-200 bg-amber-50 p-4 text-xs text-amber-950">
                            Os anexos publicados estão digitalizados ou indisponíveis para leitura automática. Anexe o documento pesquisável acima para auditar cláusula por cláusula.
                          </div>
                        ) : (
                          <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-4 text-xs text-emerald-900 font-semibold">
                            Nenhuma cláusula restritiva ou vício detectado nos documentos analisados até o momento.
                          </div>
                        )}
                      </div>
                    )}

                    {/* 2. DISPUTA E PRAZOS */}
                    {abaDossie === 'disputa' && (
                      <div className="space-y-6">
                        <div className="p-4 rounded-xl bg-slate-50 border border-slate-200 text-xs space-y-1">
                          <div className="font-bold text-[#0B192C]">Resumo Prático desta Etapa</div>
                          <p className="font-sans text-[14px] sm:text-[15px] font-semibold text-[#0F172A] leading-relaxed">
                            {textoLimpo(
                              fichaSpecs?.explicacaoProfessor?.bloco2DisputaEPrazos?.resumoDidatico ||
                              'Fique atento ao portal onde ocorrerá o pregão, ao horário de abertura da sessão pública (sempre no horário de Brasília) e à data-limite para protocolar dúvidas ou impugnações (até 3 dias úteis antes da sessão).'
                            )}
                          </p>
                        </div>
                        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-5">
                          <div className="space-y-1">
                            <span className="text-[11px] font-bold uppercase tracking-wider text-slate-400 block">
                              Portal da Disputa
                            </span>
                            <p className="text-sm font-bold text-[#0B192C]">
                              {(() => {
                                const p = String(secoes?.disputaEPrazos?.portalDisputa || '').trim();
                                if (p && !/^PNCP$/i.test(p) && !/portal nacional de contrata/i.test(p)) return p;
                                const txtBusca = `${ficha?.objeto || ''} ${selectedEditalData?.object || ''} ${fichaSpecs?.explicacaoProfessor?.bloco2DisputaEPrazos?.resumoDidatico || ''} ${fichaSpecs?.trechosLiterais?.disputaEPrazos || ''} ${fichaSpecs?.resumoExecutivo || ''} ${selectedEditalData?.url || ''}`;
                                const portaisConhecidos: Array<[RegExp, string]> = [
                                  [/\bBNC\b|bolsa\s+nacional\s+de\s+compras|bnccompras/i, 'BNC — Bolsa Nacional de Compras'],
                                  [/compras\.gov\.br|comprasnet|gov\.br\/compras/i, 'Compras.gov.br'],
                                  [/portal\s+de\s+compras\s+p[úu]blicas|portaldecompraspublicas/i, 'Portal de Compras Públicas'],
                                  [/licitanet/i, 'Licitanet'],
                                  [/\bBLL\b|bllcompras|bolsa\s+de\s+licita[çc][õo]es/i, 'BLL Compras'],
                                  [/bbmnet/i, 'BBMNET'],
                                  [/licita[çc][õo]es-e|licitacoes-e/i, 'Licitações-e (Banco do Brasil)'],
                                  [/\bBEC\b|bec\.sp\.gov\.br/i, 'BEC/SP'],
                                ];
                                for (const [rx, nomePortal] of portaisConhecidos) {
                                  if (rx.test(txtBusca)) return nomePortal;
                                }
                                const dom = txtBusca.match(/([a-z0-9.-]+\.(?:com\.br|gov\.br|org\.br|net\.br))/i);
                                if (dom && !/pncp\.gov\.br/i.test(dom[1])) return dom[1].toLowerCase();
                                return 'Não identificado no texto (origem: PNCP — confirme no PDF)';
                              })()}
                            </p>
                            <span className="text-xs text-slate-500 block">
                              {fichaSpecs?.disputaEExecucao?.modoDisputaTexto || 'Disputa Eletrônica'}
                            </span>
                          </div>

                          <div className="space-y-1">
                            <span className="text-[11px] font-bold uppercase tracking-wider text-slate-400 block">
                              {/concorr/i.test(String(selectedEditalData?.modality || '')) ? 'Data e Hora da Sessão de Disputa' : 'Data e Hora do Pregão'}
                            </span>
                            <p className="text-sm font-bold text-[#0B192C]">
                              {(() => {
                                const aber =
                                  selectedEditalData?.closingAt ||
                                  fichaSpecs?.prazosECondicoes?.aberturaSessao ||
                                  crono?.aberturaSessaoPublica ||
                                  selectedEditalData?.openingAt;
                                if (!aber) return 'Não informada no registro';
                                const mIso = String(aber).match(/^(\d{4})-(\d{2})-(\d{2})[T ](\d{2}):(\d{2})/);
                                if (mIso && !/(?:Z|[+-]\d{2}:?\d{2})$/i.test(String(aber))) {
                                  return `${mIso[3]}/${mIso[2]}/${mIso[1]}, ${mIso[4]}:${mIso[5]}`;
                                }
                                const dAber = parseDataBrOuIso(aber);
                                return dAber ? dAber.toLocaleString('pt-BR', { timeZone: 'America/Sao_Paulo', day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' }) : String(aber);
                              })()}
                            </p>
                            <span className="text-xs text-slate-500 block">Horário oficial de Brasília</span>
                          </div>

                          <div className="space-y-1">
                            <span className="text-[11px] font-bold uppercase tracking-wider text-slate-400 block">
                              Prazo Limite para Impugnação
                            </span>
                            <p className="text-sm font-bold text-[#0B192C]">
                              {(() => {
                                const dataSessaoReal =
                                  selectedEditalData?.closingAt ||
                                  fichaSpecs?.prazosECondicoes?.aberturaSessao ||
                                  crono?.aberturaSessaoPublica ||
                                  selectedEditalData?.openingAt;
                                const rawImp = calcularPrazoImpugnacaoArt164(dataSessaoReal) || crono?.prazoLimiteImpugnacao;
                                return rawImp ? formatPncpDateBR(rawImp, true) : 'Até 3 dias úteis antes da abertura';
                              })()}
                            </p>
                            <span className="text-xs text-slate-500 block">Art. 164 da Lei nº 14.133/2021</span>
                          </div>

                          <div className="space-y-1">
                            <span className="text-[11px] font-bold uppercase tracking-wider text-slate-400 block">
                              Data de Publicação
                            </span>
                            <p className="text-sm font-bold text-[#0B192C]">
                              {selectedEditalData?.publishedAt ? formatPncpDateBR(selectedEditalData.publishedAt, false) : 'Não informada no registro'}
                            </p>
                            <span className="text-xs text-slate-500 block">Divulgação oficial</span>
                          </div>

                          <div className="space-y-1">
                            <span className="text-[11px] font-bold uppercase tracking-wider text-slate-400 block">
                              Data de Encerramento
                            </span>
                            <p className="text-sm font-bold text-[#0B192C]">
                              {(() => {
                                const enc = selectedEditalData?.closingAt || fichaSpecs?.prazosECondicoes?.aberturaSessao || selectedEditalData?.openingAt;
                                if (!enc) return 'Não informada no registro';
                                const mEnc = String(enc).match(/^(\d{4})-(\d{2})-(\d{2})[T ](\d{2}):(\d{2})/);
                                if (mEnc && !/(?:Z|[+-]\d{2}:?\d{2})$/i.test(String(enc))) {
                                  return `${mEnc[3]}/${mEnc[2]}/${mEnc[1]}, ${mEnc[4]}:${mEnc[5]}`;
                                }
                                const dEnc = parseDataBrOuIso(enc);
                                return dEnc ? formatPncpDateBR(dEnc.toISOString(), true) : String(enc);
                              })()}
                            </p>
                            <span className="text-xs text-slate-500 block">Recebimento de propostas</span>
                          </div>
                        </div>

                        {(fichaSpecs?.trechosLiterais?.disputaEPrazos || fichaSpecs?.disputaEExecucao?.trechoComprovante) && (
                          <div className="pt-4 border-t border-slate-100 space-y-1.5">
                            <span className="text-[11px] font-bold uppercase tracking-wider text-slate-400 block">
                              Trecho comprobatório no documento oficial
                            </span>
                            <blockquote className="font-sans text-[14px] sm:text-[15px] font-semibold text-[#0F172A] bg-slate-50 p-4 rounded-lg border border-slate-200 leading-relaxed">
                              {textoLimpo(fichaSpecs?.trechosLiterais?.disputaEPrazos || fichaSpecs?.disputaEExecucao?.trechoComprovante)}
                            </blockquote>
                          </div>
                        )}

                        {fichaSpecs?.montagemPlanilha && (
                          <div className="pt-4 border-t border-slate-100 grid grid-cols-1 md:grid-cols-2 gap-3 text-xs">
                            <div className="p-3.5 rounded-xl bg-amber-50/70 border border-amber-200 space-y-1">
                              <span className="text-[11px] font-bold uppercase tracking-wider text-amber-900 block">
                                Gatilho de Inexequibilidade
                              </span>
                              <p className="text-slate-800">{textoLimpo(fichaSpecs.montagemPlanilha.gatilhoInexequibilidade)}</p>
                            </div>
                            <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 space-y-1">
                              <span className="text-[11px] font-bold uppercase tracking-wider text-slate-600 block">
                                Prazo para Resposta no Chat (Diligência)
                              </span>
                              <p className="text-slate-800">{textoLimpo(fichaSpecs.montagemPlanilha.prazoRespostaChat)}</p>
                            </div>
                          </div>
                        )}
                      </div>
                    )}

                    {/* 3. ITENS E QUANTIDADES */}
                    {abaDossie === 'itens' && (
                      <div className="space-y-3">
                        <div className="p-4 rounded-xl bg-slate-50 border border-slate-200 text-xs space-y-1">
                          <div className="font-bold text-[#0B192C]">Resumo Prático desta Etapa</div>
                          <p className="font-sans text-[14px] sm:text-[15px] font-semibold text-[#0F172A] leading-relaxed">
                            {itens.length > 0
                              ? `Confira abaixo os ${itens.length} item(ns) com unidade, quantidade e preço máximo estimado pelo órgão. Use esses números como referência para montar sua planilha de custos sem vender no prejuízo.`
                              : 'Quando o órgão publica a planilha detalhada no portal oficial ou nos anexos, todos os itens, quantidades e valores de referência aparecem listados aqui.'}
                          </p>
                        </div>
                        {itens.length > 0 ? (
                          <>
                            {/* CARDS PARA CELULAR (< sm) */}
                            <div className="block sm:hidden space-y-2.5">
                              {itens.map((it: any, idx: number) => (
                                <div key={idx} className="rounded-xl border border-slate-200 bg-slate-50/70 p-3.5 space-y-2 text-xs">
                                  <div className="flex items-center justify-between gap-2 border-b border-slate-200/70 pb-1.5">
                                    <span className="font-mono font-black text-[#0B192C]">
                                      Item {it.itemNumero ?? it.numeroItem ?? it.itemNumber ?? idx + 1}
                                    </span>
                                    <span className="font-bold text-slate-600">
                                      Qtd: {it.quantidade ?? it.quantity ?? 1} {it.unidade ?? it.unidadeMedida ?? 'UN'}
                                    </span>
                                  </div>
                                  <p className="font-medium text-slate-800 break-words leading-relaxed">
                                    {textoLimpo(String(it.descricao ?? it.descricaoCompleta ?? it.description ?? '').replace(/&lt;/gi, '<').replace(/&gt;/gi, '>').replace(/&quot;/gi, '"').replace(/&amp;/gi, '&').replace(/<[^>]*>?/g, ' ').replace(/&nbsp;/gi, ' ').replace(/\s+/g, ' ').trim())}
                                  </p>
                                  <div className="grid grid-cols-2 gap-2 pt-1 border-t border-slate-200/70">
                                    <div>
                                      <span className="text-[10px] text-slate-500 block">Valor Unitário</span>
                                      <strong className="text-slate-800">
                                        {formatBRL(it.valorUnitarioEstimado ?? it.estimatedUnitValue)}
                                      </strong>
                                    </div>
                                    <div className="text-right">
                                      <span className="text-[10px] text-slate-500 block">Total Estimado</span>
                                      <strong className="text-[#0B192C]">
                                        {formatBRL(it.valorTotalEstimado ?? it.estimatedTotalValue)}
                                      </strong>
                                    </div>
                                  </div>
                                </div>
                              ))}
                            </div>

                            {/* TABELA PARA TABLET/DESKTOP (>= sm) */}
                            <div className="hidden sm:block overflow-x-auto border border-slate-200 rounded-lg">
                              <table className="w-full text-left text-xs border-collapse">
                                <thead>
                                  <tr className="bg-slate-50 text-[11px] font-bold uppercase tracking-wider text-slate-500 border-b border-slate-200">
                                    <th className="py-2.5 px-3 text-center">Item</th>
                                    <th className="py-2.5 px-3 min-w-[220px]">Descrição Oficial</th>
                                    <th className="py-2.5 px-3 text-center">Quantidade</th>
                                    <th className="py-2.5 px-3 text-right">Valor Unitário Ref.</th>
                                    <th className="py-2.5 px-3 text-right">Valor Total Estimado</th>
                                  </tr>
                                </thead>
                                <tbody className="divide-y divide-slate-100 bg-white">
                                  {itens.map((it: any, idx: number) => (
                                    <tr key={idx} className="hover:bg-slate-50/70">
                                      <td className="py-2.5 px-3 font-mono font-bold text-center text-[#0B192C]">
                                        {it.itemNumero ?? it.numeroItem ?? it.itemNumber ?? idx + 1}
                                      </td>
                                      <td className="py-2.5 px-3 font-medium text-slate-800">
                                        {textoLimpo(String(it.descricao ?? it.descricaoCompleta ?? it.description ?? '').replace(/&lt;/gi, '<').replace(/&gt;/gi, '>').replace(/&quot;/gi, '"').replace(/&amp;/gi, '&').replace(/<[^>]*>?/g, ' ').replace(/&nbsp;/gi, ' ').replace(/\s+/g, ' ').trim())}
                                      </td>
                                      <td className="py-2.5 px-3 text-center font-semibold">
                                        {it.quantidade ?? it.quantity ?? 1} {it.unidade ?? it.unidadeMedida ?? 'UN'}
                                      </td>
                                      <td className="py-2.5 px-3 text-right">
                                        {formatBRL(it.valorUnitarioEstimado ?? it.estimatedUnitValue)}
                                      </td>
                                      <td className="py-2.5 px-3 text-right font-bold text-[#0B192C]">
                                        {formatBRL(it.valorTotalEstimado ?? it.estimatedTotalValue)}
                                      </td>
                                    </tr>
                                  ))}
                                </tbody>
                              </table>
                            </div>
                          </>
                        ) : (
                          <p className="text-xs text-slate-500 py-4">
                            Nenhum item detalhado foi disponibilizado nos registros atuais deste edital.
                          </p>
                        )}

                        {fichaSpecs?.montagemPlanilha && (
                          <div className="pt-4 border-t border-slate-200 space-y-3 text-xs">
                            <h3 className="text-xs font-black uppercase tracking-wider text-[#0B192C]">
                              Como Montar sua Planilha de Custos e Comprovar Exequibilidade
                            </h3>
                            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                              {(fichaSpecs.montagemPlanilha.estruturaItens || []).map((grupo: any, idx: number) => (
                                <div key={idx} className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 space-y-1.5">
                                  <span className="font-bold text-[#0B192C] block">{grupo.titulo}</span>
                                  <ul className="list-disc list-inside text-slate-700 space-y-0.5">
                                    {(grupo.componentes || []).map((comp: string, cIdx: number) => (
                                      <li key={cIdx}>{textoLimpo(comp)}</li>
                                    ))}
                                  </ul>
                                </div>
                              ))}
                            </div>
                            <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 space-y-1.5">
                              <p className="text-slate-800">
                                <strong>Documentos aceitos na diligência de preços:</strong>{' '}
                                {(fichaSpecs.montagemPlanilha.documentosAceitosDiligencia || []).join(' ')}
                              </p>
                              <p className="text-slate-700">
                                <strong>Correção de erro material (Formalismo Moderado):</strong>{' '}
                                {textoLimpo(fichaSpecs.montagemPlanilha.resumoCorrecaoMaterial)}
                              </p>
                            </div>
                          </div>
                        )}
                      </div>
                    )}

                    {/* 4. ENTREGA E EXECUÇÃO */}
                    {abaDossie === 'entrega' && (
                      <div className="divide-y divide-slate-100 text-xs space-y-4">
                        <div className="p-4 rounded-xl bg-slate-50 border border-slate-200 space-y-1">
                          <div className="font-bold text-[#0B192C]">Resumo Prático desta Etapa</div>
                          <p className="font-sans text-[14px] sm:text-[15px] font-semibold text-[#0F172A] leading-relaxed">
                            {textoLimpo(
                              fichaSpecs?.explicacaoProfessor?.bloco5EntregaPagamentoVigenciaPenalidades?.resumoDidatico ||
                              'Verifique o prazo e o local onde o produto ou serviço deve ser entregue, além de possíveis exigências de amostra, catálogo ou vistoria prévia antes de formar seu preço.'
                            )}
                          </p>
                        </div>
                        <div className="pb-4 space-y-1">
                          <h3 className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
                            Prazo de Entrega / Início da Execução
                          </h3>
                          <p className="text-slate-800">
                            {textoLimpo(secoes?.condicoesEntregaExecucao?.prazoEntrega)}
                          </p>
                        </div>

                        <div className="pb-4 space-y-1">
                          <h3 className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
                            Local de Entrega ou Execução
                          </h3>
                          <p className="text-slate-800">
                            {textoLimpo(secoes?.condicoesEntregaExecucao?.localEntrega)}
                          </p>
                        </div>

                        <div className="pb-4 space-y-1">
                          <h3 className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
                            Vistoria Técnica
                          </h3>
                          <p className="text-slate-800">
                            {textoLimpo(secoes?.condicoesEntregaExecucao?.detalhesVistoria, 'Não exigido nos arquivos analisados.')}
                          </p>
                        </div>

                        <div className="space-y-1">
                          <h3 className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
                            Amostras, Catálogo ou Prova de Conceito
                          </h3>
                          <p className="text-slate-800">
                            <strong>Amostra:</strong>{' '}
                            {textoLimpo(secoes?.condicoesEntregaExecucao?.detalhesAmostra, 'Não exigido nos arquivos analisados.')}
                          </p>
                          <p className="text-slate-800">
                            <strong>Catálogo / Ficha Técnica:</strong>{' '}
                            {textoLimpo(secoes?.condicoesEntregaExecucao?.detalhesCatalogo, 'Não exigido nos arquivos analisados.')}
                          </p>
                        </div>

                        {fichaSpecs?.trechosLiterais?.entregaEExecucao && (
                          <div className="pt-4 space-y-1.5">
                            <span className="text-[11px] font-bold uppercase tracking-wider text-slate-400 block">
                              Trecho Literal Extraído do Capítulo Oficial
                            </span>
                            <blockquote className="font-sans text-[14px] sm:text-[15px] font-semibold text-[#0F172A] bg-slate-50 p-4 rounded-lg border border-slate-200 leading-relaxed whitespace-pre-line">
                              {textoLimpo(fichaSpecs.trechosLiterais.entregaEExecucao)}
                            </blockquote>
                          </div>
                        )}
                      </div>
                    )}

                    {/* 5. HABILITAÇÃO EXIGIDA */}
                    {abaDossie === 'habilitacao' && (
                      <div className="divide-y divide-slate-100 text-xs space-y-4">
                        {fichaSpecs?.explicacaoProfessor?.bloco3HabilitacaoCompleta?.resumoDidatico && (
                          <div className="mb-4 rounded-xl border border-sky-200 bg-sky-50/60 p-4 space-y-1.5 text-xs sm:text-sm">
                            <div className="font-bold text-[#0B192C]">
                              O que você precisa comprovar na Habilitação
                            </div>
                            <p className="font-sans text-[14px] sm:text-[15px] font-semibold text-[#0F172A] leading-relaxed">
                              {textoLimpo(fichaSpecs.explicacaoProfessor.bloco3HabilitacaoCompleta.resumoDidatico)}
                            </p>
                            {fichaSpecs.explicacaoProfessor.bloco3HabilitacaoCompleta.referenciaFonte && (
                              <div className="text-[11px] text-slate-500">
                                Fonte: {fichaSpecs.explicacaoProfessor.bloco3HabilitacaoCompleta.referenciaFonte}
                              </div>
                            )}
                          </div>
                        )}

                        <div className="pb-4 space-y-1.5">
                          <h3 className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
                            Documentos da Empresa
                          </h3>
                          <ul className="list-disc list-inside text-slate-800 space-y-1">
                            {(secoes?.documentosExigidosHabilitacao?.juridica || [
                              carregandoEdital || !fichaSpecs || statusAprofundamento === 'EM_ANDAMENTO'
                                ? 'Analisando os documentos oficiais do certame...'
                                : 'Não especificado nos arquivos analisados',
                            ]).map((item: string, idx: number) => (
                              <li key={idx}>{textoLimpo(item)}</li>
                            ))}
                          </ul>
                        </div>

                        <div className="pb-4 space-y-1.5">
                          <h3 className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
                            Regularidade Fiscal e Trabalhista
                          </h3>
                          <ul className="list-disc list-inside text-slate-800 space-y-1">
                            {(secoes?.documentosExigidosHabilitacao?.fiscalTrabalhista || [
                              carregandoEdital || !fichaSpecs || statusAprofundamento === 'EM_ANDAMENTO'
                                ? 'Analisando os documentos oficiais do certame...'
                                : 'Não especificado nos arquivos analisados',
                            ]).map((item: string, idx: number) => (
                              <li key={idx}>{textoLimpo(item)}</li>
                            ))}
                          </ul>
                        </div>

                        <div className="pb-4 space-y-1">
                          <h3 className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
                            Saúde Financeira
                          </h3>
                          <p className="text-slate-800">
                            <strong>Balanço Patrimonial:</strong>{' '}
                            {textoLimpo(secoes?.documentosExigidosHabilitacao?.balancoPatrimonial)}
                          </p>
                          <div className="space-y-1.5">
                            <p className="text-slate-800">
                              <strong>Saúde Financeira Exigida:</strong>{' '}
                              {traduzirLinguagemClara(textoLimpo(secoes?.documentosExigidosHabilitacao?.exigenciaIndicesContabeis))}
                            </p>
                            {/(?:ILC|ILG|ISG|liquidez|solv[êe]ncia|>=)/i.test(String(secoes?.documentosExigidosHabilitacao?.exigenciaIndicesContabeis || '')) && (
                              <p className="rounded-lg border border-blue-100 bg-blue-50/70 px-3 py-2 text-[11px] text-slate-700 leading-relaxed">
                                <strong className="text-[#0B192C]">Na prática, o que fazer:</strong> o órgão exige que sua empresa comprove saúde financeira no Balanço Patrimonial — ou seja, ter mais recursos e valores a receber do que dívidas. Envie este resumo ao seu contador para emitir o demonstrativo de índices assinado junto com o Balanço dos 2 últimos exercícios.
                              </p>
                            )}
                          </div>
                        </div>

                        <div className="space-y-1">
                          <h3 className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
                            Experiência Técnica
                          </h3>
                          <p className="text-slate-800">
                            <strong>Atestado de Capacidade Técnica:</strong>{' '}
                            {textoLimpo(secoes?.documentosExigidosHabilitacao?.atestadoTecnico, 'Não exigido nos arquivos analisados')}
                          </p>
                          <p className="text-slate-800">
                            <strong>Percentual Mínimo:</strong>{' '}
                            {textoLimpo(secoes?.documentosExigidosHabilitacao?.limiteAtestadoPercentual)}
                          </p>
                          <p className="text-slate-800">
                            <strong>Prazo Mínimo no Atestado:</strong>{' '}
                            {(() => { const v = textoLimpo(secoes?.documentosExigidosHabilitacao?.tempoMinimoExperiencia, 'Sem prazo mínimo em anos ou meses'); return /n[ãa]o exige tempo m[íi]nimo/i.test(v) ? 'Sem prazo mínimo fixo · basta apresentar experiência compatível' : v; })()}
                          </p>
                          <p className="text-slate-800">
                            <strong>Registro em Conselho ou Alvará:</strong>{' '}
                            {textoLimpo(secoes?.documentosExigidosHabilitacao?.registroConselhoOuAlvara, 'Não exigido nos arquivos analisados')}
                          </p>
                          <div className="pt-3 flex flex-wrap gap-2">
                            <Link
                              to="/fornecedor/habilitacao"
                              className="inline-flex items-center gap-1.5 rounded-xl bg-[#0B192C] hover:bg-slate-800 px-3.5 py-2 text-xs font-bold text-white transition"
                            >
                              Conferir Minhas 13 Certidões agora
                            </Link>
                            {selectedEditalId && (
                              <Link
                                to={`/fornecedor/propostas/criar?edital=${encodeURIComponent(selectedEditalId)}`}
                                className="inline-flex items-center gap-1.5 rounded-xl bg-[#EA580C] hover:bg-orange-600 px-3.5 py-2 text-xs font-bold text-white transition"
                              >
                                Elaborar Proposta em 1 Clique
                              </Link>
                            )}
                          </div>
                          {fichaSpecs?.qualificacaoTecnicaDetalhada && (
                            <div className="mt-3 space-y-2">
                              <p className="text-slate-700">
                                <strong>Por que exige (ETP / Termo de Referência):</strong>{' '}
                                {textoLimpo(fichaSpecs.qualificacaoTecnicaDetalhada.justificativaEtpTr)}
                              </p>
                              <div className={`p-3 rounded-xl border ${fichaSpecs.qualificacaoTecnicaDetalhada.tempoComercializacaoOuAtestado?.alertaNulidade
                                ? 'bg-rose-50 border-rose-200 text-rose-900'
                                : 'bg-emerald-50/70 border-emerald-200 text-emerald-950'
                                }`}>
                                <strong className="block mb-0.5">
                                  Regra sobre Tempo de Existência e Histórico de Comercialização
                                </strong>
                                <p>{textoLimpo(fichaSpecs.qualificacaoTecnicaDetalhada.tempoComercializacaoOuAtestado?.resumoClaro)}</p>
                              </div>
                            </div>
                          )}
                        </div>

                        {(fichaSpecs?.trechosLiterais?.habilitacaoJuridica ||
                          fichaSpecs?.trechosLiterais?.regularidadeFiscal ||
                          fichaSpecs?.trechosLiterais?.qualificacaoEconomica ||
                          fichaSpecs?.trechosLiterais?.qualificacaoTecnica) && (
                            <div className="pt-4 space-y-2">
                              <span className="text-[11px] font-bold uppercase tracking-wider text-slate-400 block">
                                Trechos Literais Extraídos dos Capítulos de Habilitação
                              </span>
                              <div className="space-y-2">
                                {[
                                  { label: 'Habilitação Jurídica', txt: fichaSpecs?.trechosLiterais?.habilitacaoJuridica },
                                  { label: 'Regularidade Fiscal', txt: fichaSpecs?.trechosLiterais?.regularidadeFiscal },
                                  { label: 'Econômico-Financeira', txt: fichaSpecs?.trechosLiterais?.qualificacaoEconomica },
                                  { label: 'Qualificação Técnica', txt: fichaSpecs?.trechosLiterais?.qualificacaoTecnica },
                                ]
                                  .filter((x) => Boolean(x.txt))
                                  .map((item, idx) => (
                                    <blockquote key={idx} className="font-sans text-[14px] sm:text-[15px] font-semibold text-[#0F172A] bg-slate-50 p-4 rounded-lg border border-slate-200 leading-relaxed">
                                      <strong className="font-sans text-[#0B192C] block mb-1">{item.label}:</strong>
                                      {textoLimpo(item.txt)}
                                    </blockquote>
                                  ))}
                              </div>
                            </div>
                          )}

                        {Boolean(fichaSpecs) && !fichaSpecs?.possuiArquivosReaisLidos &&
                          statusAprofundamento !== 'EM_ANDAMENTO' &&
                          (Boolean(fichaSpecs) && selectedEditalData?.metadata?.faltamAnexosTecnicos ||
                            /remetido ao termo|não especificado|verificar cláusula/i.test(
                              `${secoes?.documentosExigidosHabilitacao?.atestadoTecnico || ''} ${secoes?.documentosExigidosHabilitacao?.balancoPatrimonial || ''}`,
                            )) && (
                            <div className="mt-4 p-3.5 bg-amber-50 border border-amber-200 rounded-lg text-xs text-amber-900 space-y-1">
                              <p className="font-bold">Lacuna detectada nos arquivos publicados pelo órgão</p>
                              <p>
                                {Boolean(fichaSpecs) && selectedEditalData?.metadata?.faltamAnexosTecnicos
                                  ? 'O Edital principal foi publicado sem o Termo de Referência / Projeto Básico completo no portal de origem.'
                                  : 'Alguma exigência de habilitação remete a anexo técnico não detalhado no corpo principal publicado.'}{' '}
                                Recomendamos protocolar pedido de esclarecimento antes da disputa.
                              </p>
                              <Link
                                to={`/fornecedor/impugnacao?edital=${encodeURIComponent(selectedEditalId)}`}
                                className="inline-block font-bold text-[#EA580C] hover:underline mt-1"
                              >
                                Gerar Pedido de Esclarecimento →
                              </Link>
                            </div>
                          )}
                      </div>
                    )}

                    {/* 6. PAGAMENTO E CONTRATO */}
                    {abaDossie === 'contrato' && (
                      <div className="divide-y divide-slate-100 text-xs space-y-4">
                        <div className="pb-4 space-y-1">
                          <h3 className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
                            Prazo e Condições de Pagamento
                          </h3>
                          <p className="text-slate-800">
                            {textoLimpo(secoes?.financeiroEContrato?.condicoesPagamento)}
                          </p>
                        </div>

                        <div className="pb-4 space-y-1">
                          <h3 className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
                            Vigência do Contrato / Ata de Registro
                          </h3>
                          <p className="text-slate-800">
                            {textoLimpo(secoes?.financeiroEContrato?.vigenciaContrato)}
                          </p>
                        </div>

                        <div className="space-y-1">
                          <h3 className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
                            Reajuste, Garantia e Penalidades
                          </h3>
                          {fichaSpecs?.explicacaoProfessor?.bloco5EntregaPagamentoVigenciaPenalidades?.resumoDidatico && (
                            <div className="mb-3 rounded-xl border border-sky-200 bg-sky-50/60 p-3.5 space-y-1 text-xs sm:text-sm">
                              <div className="font-bold text-[#0B192C]">Resumo de Pagamento, Garantias e Contrato</div>
                              <p className="font-sans text-[14px] sm:text-[15px] font-semibold text-[#0F172A] leading-relaxed">
                                {textoLimpo(fichaSpecs.explicacaoProfessor.bloco5EntregaPagamentoVigenciaPenalidades.resumoDidatico)}
                              </p>
                            </div>
                          )}
                          <p className="text-slate-800">
                            <strong>Reajuste:</strong>{' '}
                            {textoLimpo(secoes?.financeiroEContrato?.criterioReajuste)}
                          </p>
                          <p className="text-slate-800">
                            <strong>Garantia da Proposta (Caução - Art. 58):</strong>{' '}
                            {(() => {
        const g = String((secoes?.financeiroEContrato as any)?.garantiaProposta || '').trim();
        if (!g || /n[aã]o\s+(exig|h[aá]|se\s+aplica|consta|previst|localizad|informad|identificad|mencionad)|dispensad[ao]|sem\s+garantia|ausente|nenhuma|isent[ao]/i.test(g)) {
          return 'Não exigida nos arquivos analisados.';
        }
        return textoLimpo(g, 'Não exigida nos arquivos analisados.');
      })()}
                          </p>
                          <p className="text-slate-800">
                            <strong>Garantia Contratual (Art. 96):</strong>{' '}
                            {textoLimpo(secoes?.financeiroEContrato?.garantiaContratual, 'Não exigido nos arquivos analisados.')}
                          </p>
                          <p className="text-slate-800">
                            <strong>Multas e Penalidades:</strong>{' '}
                            {textoLimpo(secoes?.financeiroEContrato?.multasEPenalidades)}
                          </p>
                        </div>

                        {fichaSpecs?.trechosLiterais?.pagamentoEContrato && (
                          <div className="pt-4 space-y-1.5">
                            <span className="text-[11px] font-bold uppercase tracking-wider text-slate-400 block">
                              Trechos Literais de Pagamento, Vigência e Sanções
                            </span>
                            <blockquote className="font-sans text-[14px] sm:text-[15px] font-semibold text-[#0F172A] bg-slate-50 p-4 rounded-lg border border-slate-200 leading-relaxed whitespace-pre-line">
                              {textoLimpo(fichaSpecs.trechosLiterais.pagamentoEContrato)}
                            </blockquote>
                          </div>
                        )}

                        {(() => {
                          const pagTxt = String(secoes?.financeiroEContrato?.condicoesPagamento || '').trim();
                          const vigTxt = String(secoes?.financeiroEContrato?.vigenciaContrato || '').trim();
                          const temPagamento = pagTxt.length > 10 && !/n[ãa]o especificado|analisando/i.test(pagTxt);
                          const temVigencia = vigTxt.length > 5 && !/n[ãa]o especificado|analisando/i.test(vigTxt);
                          if (!fichaSpecs || (temPagamento && temVigencia)) return null;
                          return (
                            <div className="mt-4 p-3.5 bg-amber-50 border border-amber-200 rounded-lg text-xs text-amber-900 space-y-1">
                              <p className="font-bold">Minuta Contratual / Pagamento ausente ou parcial no portal</p>
                              <p>
                                Os termos completos de pagamento ou vigência não constam nos anexos disponíveis. Solicite esclarecimento oficial ao órgão antes de precificar.
                              </p>
                              <Link
                                to={`/fornecedor/impugnacao?edital=${encodeURIComponent(selectedEditalId)}`}
                                className="inline-block font-bold text-[#C2410C] hover:underline mt-1"
                              >
                                Gerar Pedido de Esclarecimento →
                              </Link>
                            </div>
                          );
                        })()}
                      </div>
                    )}

                    {/* 7. ANEXOS OFICIAIS */}
                    {abaDossie === 'arquivos' && (
                      <div className="space-y-5 text-xs">
                        <div>
                          <h2 className="text-xs font-bold uppercase tracking-wider text-slate-500">
                            Documentos Oficiais Publicados
                          </h2>
                          <p className="text-slate-500 mt-0.5">
                            Baixe os arquivos oficiais diretamente pela plataforma ou consulte o registro no portal de origem.
                          </p>
                        </div>

                        {arquivosParaConferencia.length > 0 ? (
                          <div className="divide-y divide-slate-100 border border-slate-200 rounded-lg">
                            {arquivosParaConferencia.map((arq: any, idx: number) => (
                              <div
                                key={idx}
                                className={`p-3.5 flex flex-col justify-between gap-3 hover:bg-slate-50/70 transition ${ladoALado ? 'items-stretch' : 'sm:flex-row sm:items-center'}`}
                              >
                                <div className="flex items-start sm:items-center gap-3 min-w-0 flex-1">
                                  <FileText className="w-4 h-4 text-slate-500 shrink-0 mt-0.5 sm:mt-0" />
                                  <div className="min-w-0 flex-1">
                                    <span className="font-bold text-[#0B192C] block truncate" title={arq.titulo || arq.nome}>
                                      {arq.titulo}
                                    </span>
                                    <span className="text-[11px] text-slate-500 block">
                                      {arq.tipoDocumento} {arq.tamanhoBytes ? `· ${formatBytes(arq.tamanhoBytes)}` : ''}
                                      {(() => {
                                        const inv = arquivosInventario.find((x) => x.nome === arq.titulo);
                                        if (!inv) return '';
                                        if (inv.status === 'EXTRAIDO') return ' · Anexo oficial lido por completo';
                                        if (statusAprofundamento === 'EM_ANDAMENTO') return ' · Documento digitalizado em processamento';
                                        return ` · ${inv.observacao || 'Anexo oficial disponível para consulta'}`;
                                      })()}
                                    </span>
                                  </div>
                                </div>

                                <div className="flex flex-wrap items-center gap-2 shrink-0">
                                  <button
                                    type="button"
                                    onClick={() => {
                                      const u = arq.urlDownloadInterno || (arq.sequencial ? `/notices/${encodeURIComponent(selectedEditalId)}/download-arquivo/${arq.sequencial}` : '');
                                      if (u) {
                                        setAnexoLadoUrl(u);
                                        setPaginaPdfLado(null);
                                        setLadoALado(true);
                                      }
                                    }}
                                    className="px-3 py-1.5 bg-[#0B192C] hover:bg-slate-800 text-white rounded-lg text-xs font-bold transition flex items-center gap-1 cursor-pointer"
                                  >
                                    <Eye className="w-3.5 h-3.5" />
                                    <span>Abrir Lado a Lado</span>
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() =>
                                      handleDownloadArquivo(
                                        arq.urlDownloadInterno ||
                                        `/notices/${encodeURIComponent(selectedEditalId)}/download-arquivo/${arq.sequencial || 1}`,
                                        arq.titulo || 'documento.pdf',
                                      )
                                    }
                                    disabled={baixandoArquivo}
                                    className="px-3 py-1.5 bg-slate-100 hover:bg-slate-200 text-[#0B192C] rounded-lg text-xs font-bold transition flex items-center gap-1 cursor-pointer"
                                  >
                                    <Download className="w-3.5 h-3.5" />
                                    <span>Baixar</span>
                                  </button>
                                  <a
                                    href={arq.urlDownloadOficial}
                                    target="_blank"
                                    rel="noopener noreferrer"
                                    className="p-1.5 text-slate-400 hover:text-[#0B192C] rounded-lg hover:bg-slate-100 transition"
                                    title="Abrir no portal oficial"
                                  >
                                    <ExternalLink className="w-4 h-4" />
                                  </a>
                                </div>
                              </div>
                            ))}
                          </div>
                        ) : (
                          <p className="text-slate-500 py-3">
                            Nenhum anexo individual foi listado pelo portal oficial para este edital.
                          </p>
                        )}

                        {/* BOTÃO DISCRETO PARA CONFERÊNCIA DO TEXTO BRUTO EXTRAÍDO */}
                        <div className="pt-3 border-t border-slate-100 space-y-3">
                          <button
                            type="button"
                            onClick={() => setMostrarTextoBruto((prev) => !prev)}
                            className="inline-flex items-center gap-1.5 text-xs font-bold text-slate-600 hover:text-[#0B192C] cursor-pointer"
                          >
                            {mostrarTextoBruto ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                            <span>{mostrarTextoBruto ? 'Ocultar texto bruto extraído' : 'Ver texto bruto extraído'}</span>
                          </button>

                          {mostrarTextoBruto && (
                            <div className="p-4 bg-slate-50 border border-slate-200 rounded-lg max-h-[420px] overflow-y-auto font-sans text-[14px] font-semibold text-[#0F172A] whitespace-pre-wrap leading-relaxed">
                              {editalTexto.trim()
                                ? editalTexto
                                : 'Nenhum texto completo de PDF disponível para este registro. Anexe o PDF oficial pelo botão "Anexar PDF" no topo.'}
                            </div>
                          )}
                        </div>
                      </div>
                    )}
                  </div>
                </div>
                {ladoALado && (
                  <aside className="p-4 bg-slate-50/70 space-y-3 xl:sticky xl:top-4">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="text-xs font-bold uppercase tracking-wider text-[#0B192C]">
                        Conferência do Documento Oficial
                      </span>
                      <button
                        type="button"
                        onClick={() => setLadoALado(false)}
                        className="text-xs font-semibold text-slate-600 hover:text-[#0B192C]"
                      >
                        Fechar
                      </button>
                    </div>
                    {arquivosParaConferencia.length > 0 && (
                      <div className="space-y-2">
                        <div className="flex items-center justify-between text-[11px] font-bold text-slate-500">
                          <span>Documentos Oficiais ({arquivosParaConferencia.length}) — clique para alternar</span>
                        </div>
                        <div className="flex flex-wrap gap-1.5 max-h-28 overflow-y-auto pr-1">
                          {arquivosParaConferencia.map((arq: any, idx: number) => {
                            const urlArq = getUrlConferencia(arq, idx);
                            const nomeArq = String(arq.nome || arq.titulo || `Anexo ${idx + 1}`);
                            const ativo = anexoLadoUrl === urlArq;
                            const ext = (nomeArq.match(/\.([a-z0-9]{2,5})$/i)?.[1] || 'PDF').toUpperCase();
                            return (
                              <button
                                key={`${urlArq}-${idx}`}
                                type="button"
                                onClick={() => {
                                  setPaginaPdfLado(1);
                                  setAnexoLadoUrl(urlArq);
                                }}
                                title={nomeArq}
                                className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-[11px] font-bold transition cursor-pointer ${ativo
                                  ? 'bg-[#0B192C] text-white border-[#0B192C] shadow-xs'
                                  : 'bg-white text-[#0B192C] border-slate-200 hover:border-[#EA580C] hover:bg-orange-50/40'
                                  }`}
                              >
                                <span
                                  className={`rounded px-1 py-0.5 text-[9px] font-black ${ativo ? 'bg-[#EA580C] text-white' : 'bg-slate-100 text-slate-600'
                                    }`}
                                >
                                  {idx + 1} · {ext}
                                </span>
                                <span className="max-w-[170px] truncate">{nomeArq}</span>
                              </button>
                            );
                          })}
                        </div>
                      </div>
                    )}
                    {auditoria && Array.isArray(auditoria.apontamentos) && auditoria.apontamentos.length > 0 && (
                      <div className="rounded-lg border border-amber-200 bg-amber-50/70 p-2.5 space-y-2">
                        <div className="text-[11px] font-bold uppercase tracking-wider text-amber-900">
                          Pontos Encontrados para Conferir no PDF ({auditoria.apontamentos.length})
                        </div>
                        <div className="flex flex-wrap gap-1.5">
                          {auditoria.apontamentos.map((ap: any, idx: number) => {
                            const pagNum = Number(String(ap.pagina || '1').replace(/\D/g, '')) || 1;
                            const ativo = pontoDestacadoLado?.id ? pontoDestacadoLado.id === ap.id : false;
                            return (
                              <button
                                key={ap.id || idx}
                                type="button"
                                onClick={() => {
                                  setPontoDestacadoLado(ap);
                                  setPaginaPdfLado(pagNum);
                                  const alvoNome = String(ap.arquivoOrigem || '').toLowerCase();
                                  const matchIdx = arquivosParaConferencia.findIndex((arq: any) =>
                                    String(arq.titulo || arq.nome || '').toLowerCase().includes(alvoNome.replace(/\.pdf$/i, ''))
                                  );
                                  if (matchIdx >= 0) {
                                    const urlAlvo = getUrlConferencia(arquivosParaConferencia[matchIdx], matchIdx);
                                    if (urlAlvo) setAnexoLadoUrl(urlAlvo);
                                  }
                                }}
                                className={`rounded-md px-2 py-1 text-[11px] font-bold transition border ${ativo
                                  ? 'bg-[#0B192C] text-white border-[#0B192C]'
                                  : 'bg-white text-amber-900 border-amber-300 hover:bg-amber-100'
                                  }`}
                              >
                                Pág. {pagNum} · {String(ap.titulo || '').slice(0, 34)}{String(ap.titulo || '').length > 34 ? '...' : ''}
                              </button>
                            );
                          })}
                        </div>
                        {pontoDestacadoLado && (
                          <div className="rounded bg-white border border-amber-200 p-2.5 text-xs text-[#0F172A] leading-relaxed space-y-1">
                            <div className="font-bold text-[#0B192C]">
                              {pontoDestacadoLado.arquivoOrigem || 'Edital'} · Pág. {pontoDestacadoLado.pagina || 1}
                            </div>
                            <p>
                              <mark className="bg-amber-200 text-[#0B192C] px-1 py-0.5 rounded font-semibold">
                                {textoLimpo(pontoDestacadoLado.trechoLiteral)}
                              </mark>
                            </p>
                          </div>
                        )}
                      </div>
                    )}
                    {carregandoPdfLado ? (
                      <div className="h-[72vh] flex items-center justify-center rounded-lg border border-slate-200 bg-white text-xs font-semibold text-slate-600">
                        Carregando documento oficial...
                      </div>
                    ) : anexoBlobUrl && anexoEhPdfReal ? (
                      <iframe
                        key={`${anexoBlobUrl}-${paginaPdfLado || 1}`}
                        src={paginaPdfLado ? `${anexoBlobUrl}#page=${paginaPdfLado}` : anexoBlobUrl}
                        title="Conferência do Edital Oficial"
                        className="w-full h-[72vh] rounded-lg border border-slate-200 bg-white"
                      />
                    ) : anexoBlobUrl ? (() => {
                      const arqAtual = arquivosParaConferencia.find(
                        (a: any, i: number) => getUrlConferencia(a, i) === anexoLadoUrl
                      );
                      const nomeDownload = String((arqAtual as any)?.titulo || (arqAtual as any)?.nome || 'documento_oficial');
                      const extLabel = (nomeDownload.match(/\.([a-z0-9]{2,5})$/i)?.[1] || 'arquivo').toUpperCase();
                      return (
                        <div className="space-y-3">
                          <div className="rounded-lg border border-blue-200 bg-blue-50 p-3 flex items-center justify-between gap-2 text-xs text-slate-800">
                            <span>
                              Documento <strong>{nomeDownload}</strong> ({extLabel}) — o conteúdo textual já foi lido automaticamente pela Expertise. Baixe o arquivo original se desejar abrir no Word/Excel.
                            </span>
                            <a
                              href={anexoBlobUrl}
                              download={nomeDownload}
                              className="shrink-0 px-3 py-1.5 rounded-lg bg-[#081C3A] text-white font-bold"
                            >
                              Baixar {extLabel}
                            </a>
                          </div>
                          <div className="h-[62vh] overflow-y-auto rounded-lg border border-slate-200 bg-white p-4 font-sans text-[13px] font-medium text-[#0F172A] whitespace-pre-wrap leading-relaxed">
                            {editalTexto ? limparTextoExibicaoOriginal(textoLimpo(editalTexto)) : 'Texto integral extraído disponível nas abas de análise.'}
                          </div>
                        </div>
                      );
                    })() : (
                      <div className="h-[75vh] overflow-y-auto rounded-lg border border-slate-200 bg-white p-4 font-sans text-[13px] font-medium text-[#0F172A] whitespace-pre-wrap leading-relaxed">
                        {editalTexto ? limparTextoExibicaoOriginal(textoLimpo(editalTexto)) : 'Selecione um anexo acima para conferir o documento oficial.'}
                      </div>
                    )}
                  </aside>
                )}
              </div>
            </main>
          </div>
        )}
      </div>
    </div>
  );
};

export default LeitorEditaisPage;
