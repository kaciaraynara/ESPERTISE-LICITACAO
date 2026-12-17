import { useEffect, useMemo, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import axios from 'axios';
import toast from 'react-hot-toast';
import {
  AlertTriangle,
  Building2,
  Calendar,
  CheckCircle2,
  Clock3,
  ExternalLink,
  FileText,
  FolderOpen,
  Loader2,
  RefreshCw,
  Search,
  UploadCloud,
  XCircle,
} from '@components/icons/phosphor-compat';
import { documentosApi, empresasApi } from '@services/api';
import { abrirDocumentoSeguro } from '@/utils/abrirDocumentoSeguro';

const DOCUMENT_TYPES = [
  'CND Federal',
  'CND Estadual',
  'CND Municipal',
  'CNDT',
  'FGTS',
  'SICAF',
  'Contrato social',
  'Balanço patrimonial',
  'Atestado de capacidade técnica',
  'Alvará de funcionamento',
  'Outro',
] as const;
type DocumentType = (typeof DOCUMENT_TYPES)[number];

const MAX_FILE_SIZE = 10 * 1024 * 1024;
const ACCEPTED_FILE_TYPES = new Set([
  'application/pdf',
  'image/png',
  'image/jpeg',
  'image/jpg',
  'image/webp',
  'image/heic',
  'image/heif',
  'application/octet-stream',
  '',
]);
const ACCEPTED_FILE_EXTENSIONS = /\.(pdf|png|jpe?g|webp|heic|heif)$/i;
const PERMANENT_DOC_TYPES = new Set<string>([
  'Atestado de capacidade técnica',
  'Contrato social',
]);
const MULTIPLE_UPLOAD_DOC_TYPES = new Set<string>([
  'Atestado de capacidade técnica',
  'Outro',
]);
const OFFICIAL_CERT_LINKS: Record<string, string> = {
  'cnd-federal': 'https://solucoes.receita.fazenda.gov.br/Servicos/certidaointernet/PJ/Emitir',
  'crf-fgts': 'https://consulta-crf.caixa.gov.br/consultacrf/pages/consultaEmpregador.jsf',
  'cndt-tst': 'https://cndt-certidao.tst.jus.br/inicio.faces',
  'sancoes-cgu': 'https://portaldatransparencia.gov.br/sancoes/consulta',
};

function isAcceptedFile(file: File): boolean {
  if (ACCEPTED_FILE_EXTENSIONS.test(file.name)) return true;
  return file.type !== '' && ACCEPTED_FILE_TYPES.has(file.type.toLowerCase());
}

type DocumentHealth = 'valido' | 'atencao' | 'vencido' | 'sem_validade';
type DocumentFilter = 'todos' | DocumentHealth;

interface Company {
  id: string;
  cnpj: string;
  razao_social: string;
  nome_fantasia?: string | null;
}

interface DocumentRecord {
  id: string;
  empresa_id?: string | null;
  tipo: string;
  nome: string;
  validade: string | null;
  status: 'valido' | 'atencao' | 'vencido' | 'sem_validade';
  url?: string | null;
  arquivo_nome?: string | null;
  tamanho?: number | null;
  file_size?: number | null;
  criado_em: string;
  atualizado_em?: string;
}

function formatBytes(bytes?: number | null): string | null {
  if (!bytes || bytes <= 0) return null;
  const sizes = ['B', 'KB', 'MB', 'GB'];
  const i = Math.floor(Math.log(bytes) / Math.log(1024));
  return `${(bytes / Math.pow(1024, i)).toFixed(1)} ${sizes[i]}`;
}

interface DocumentView extends DocumentRecord {
  health: DocumentHealth;
  daysRemaining: number | null;
}

function parseDate(value?: string | null): Date | null {
  if (!value) return null;
  const parsed = new Date(value);
  return Number.isNaN(parsed.getTime()) ? null : parsed;
}

function daysUntil(value?: string | null): number | null {
  const date = parseDate(value);
  if (!date) return null;
  return Math.ceil((date.getTime() - Date.now()) / 86_400_000);
}

function resolveHealth(documento: DocumentRecord): DocumentHealth {
  const remaining = daysUntil(documento.validade);
  if (remaining === null) return 'sem_validade';
  if (remaining < 0) return 'vencido';
  if (remaining <= 30) return 'atencao';
  return 'valido';
}

function formatDate(value?: string | null): string {
  const parsed = parseDate(value);
  if (!parsed) return 'Não informada';
  return new Intl.DateTimeFormat('pt-BR').format(parsed);
}

function getErrorMessage(error: unknown, fallback: string): string {
  if (axios.isAxiosError<{ message?: string }>(error)) {
    return error.response?.data?.message ?? fallback;
  }
  return fallback;
}

function StatusBadge({ health, daysRemaining }: Pick<DocumentView, 'health' | 'daysRemaining'>) {
  const config: Record<DocumentHealth, { label: string; className: string }> = {
    valido: {
      label: 'Regular',
      className: 'border-emerald-200 bg-emerald-50 text-emerald-700',
    },
    atencao: {
      label: daysRemaining === 0 ? 'Vence hoje' : `Vence em ${daysRemaining} dia(s)`,
      className: 'border-amber-200 bg-amber-50 text-amber-700',
    },
    vencido: {
      label: 'Vencido',
      className: 'border-red-200 bg-red-50 text-red-700',
    },
    sem_validade: {
      label: 'Sem validade',
      className: 'border-slate-200 bg-slate-50 text-slate-600',
    },
  };

  const current = config[health];
  return (
    <span className={`inline-flex items-center rounded-full border px-2.5 py-1 text-[11px] font-bold ${current.className}`}>
      {current.label}
    </span>
  );
}

function MetricCard({
  label,
  value,
  detail,
}: {
  label: string;
  value: number;
  detail: string;
}) {
  return (
    <article className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
      <p className="text-xs font-bold uppercase tracking-[0.14em] text-slate-500">{label}</p>
      <p className="mt-3 text-3xl font-bold tracking-tight text-slate-900">{value}</p>
      <p className="mt-1 text-xs leading-5 text-slate-500">{detail}</p>
    </article>
  );
}

export default function CofrePage() {
  const [searchParams] = useSearchParams();
  const tipoQuery = searchParams.get('tipo') || '';
  const empresaIdQuery = searchParams.get('empresa_id') || searchParams.get('companyId') || '';

  const matchedTipo = useMemo<DocumentType | ''>(() => {
    if (!tipoQuery) return '';
    const norm = tipoQuery.toLowerCase();
    const found = DOCUMENT_TYPES.find((t) => norm.includes(t.toLowerCase()) || t.toLowerCase().includes(norm));
    if (found) return found;
    if (norm.includes('federal') || norm.includes('receita') || norm.includes('pgfn')) return 'CND Federal';
    if (norm.includes('estadual') || norm.includes('icms')) return 'CND Estadual';
    if (norm.includes('municipal') || norm.includes('iss')) return 'CND Municipal';
    if (norm.includes('trabalhista') || norm.includes('tst') || norm.includes('cndt')) return 'CNDT';
    if (norm.includes('fgts') || norm.includes('crf')) return 'FGTS';
    return '';
  }, [tipoQuery]);

  const queryClient = useQueryClient();
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState<DocumentFilter>('todos');
  const [selectedFiles, setSelectedFiles] = useState<File[]>([]);
  const [uploadProgress, setUploadProgress] = useState<string | null>(null);
  const [documentType, setDocumentType] = useState<DocumentType | ''>(matchedTipo);
  const [expiresAt, setExpiresAt] = useState('');
  const [selectedCompanyId, setSelectedCompanyId] = useState(empresaIdQuery);

  useEffect(() => {
    if (matchedTipo) {
      setDocumentType(matchedTipo);
    }
  }, [matchedTipo]);

  useEffect(() => {
    if (empresaIdQuery) {
      setSelectedCompanyId(empresaIdQuery);
    }
  }, [empresaIdQuery]);

  const storageQuery = useQuery({
    queryKey: ['documents', 'storage-status'],
    queryFn: async () => {
      const response = await documentosApi.status();
      if (
        response.data?.success !== true
        || typeof response.data?.data?.available !== 'boolean'
      ) {
        throw new Error('DOCUMENT_STORAGE_STATUS_INVALID_RESPONSE');
      }
      return response.data.data.available;
    },
    staleTime: 5 * 60 * 1000,
    retry: false,
  });

  const companiesQuery = useQuery({
    queryKey: ['companies', 'document-vault'],
    queryFn: async () => {
      const response = await empresasApi.listar();
      if (response.data?.success !== true || !Array.isArray(response.data.data)) {
        throw new Error('COMPANIES_INVALID_RESPONSE');
      }
      return response.data.data as Company[];
    },
    staleTime: 5 * 60 * 1000,
    retry: false,
  });

  const companies = companiesQuery.data ?? [];
  const company = companies.find((item) => item.id === selectedCompanyId)
    ?? companies[0]
    ?? null;

  const documentsQuery = useQuery({
    queryKey: ['documents', company?.id],
    enabled: Boolean(company?.id) && storageQuery.data === true,
    queryFn: async () => {
      const response = await documentosApi.listar({ empresa_id: company!.id });
      if (response.data?.success !== true || !Array.isArray(response.data.data)) {
        throw new Error('DOCUMENTS_INVALID_RESPONSE');
      }
      return response.data.data as DocumentRecord[];
    },
    staleTime: 60 * 1000,
    retry: false,
  });

  const uploadMutation = useMutation({
    mutationFn: async () => {
      if (!company || selectedFiles.length === 0 || !documentType || storageQuery.data !== true) {
        throw new Error('UPLOAD_INCOMPLETE');
      }

      const isPermanent = PERMANENT_DOC_TYPES.has(documentType);
      let enviados = 0;

      for (let i = 0; i < selectedFiles.length; i += 1) {
        const file = selectedFiles[i];
        setUploadProgress(
          selectedFiles.length > 1
            ? `Enviando ${i + 1} de ${selectedFiles.length}...`
            : 'Enviando arquivo...',
        );
        const formData = new FormData();
        formData.append('arquivo', file);
        formData.append('tipo', documentType);
        formData.append('nome', file.name.replace(/\.(pdf|png|jpe?g|webp|heic|heif)$/i, ''));
        formData.append('empresa_id', company.id);
        if (!isPermanent && expiresAt) {
          formData.append('validade', expiresAt);
        }
        await documentosApi.upload(formData);
        enviados += 1;
      }

      return enviados;
    },
    onSuccess: async (enviados) => {
      await queryClient.invalidateQueries({ queryKey: ['documents', company?.id] });
      setSelectedFiles([]);
      setExpiresAt('');
      setUploadProgress(null);
      if (fileInputRef.current) fileInputRef.current.value = '';
      toast.success(
        enviados > 1
          ? `${enviados} documentos enviados e salvos para a empresa.`
          : 'Documento enviado e salvo para a empresa.',
      );
    },
    onError: () => {
      setUploadProgress(null);
    },
  });

  const removeMutation = useMutation({
    mutationFn: (id: string) => documentosApi.remover(id),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ['documents', company?.id] });
      toast.success('Documento removido.');
    },
  });

  const documents = useMemo<DocumentView[]>(
    () => (documentsQuery.data ?? []).map((documento) => ({
      ...documento,
      health: resolveHealth(documento),
      daysRemaining: daysUntil(documento.validade),
    })),
    [documentsQuery.data],
  );

  const filteredDocuments = useMemo(() => {
    const term = search.trim().toLocaleLowerCase('pt-BR');
    return documents.filter((documento) => {
      const matchesTerm = !term
        || documento.nome.toLocaleLowerCase('pt-BR').includes(term)
        || documento.tipo.toLocaleLowerCase('pt-BR').includes(term)
        || (documento.arquivo_nome ?? '').toLocaleLowerCase('pt-BR').includes(term);
      const matchesFilter = filter === 'todos' || documento.health === filter;
      return matchesTerm && matchesFilter;
    });
  }, [documents, filter, search]);

  const counters = useMemo(() => ({
    total: documents.length,
    valid: documents.filter((item) => item.health === 'valido').length,
    attention: documents.filter((item) => item.health === 'atencao').length,
    expired: documents.filter((item) => item.health === 'vencido').length,
  }), [documents]);

  const certidoesStatus = useMemo(() => {
    const list = [
      {
        key: 'cnd-federal',
        tipoDb: 'CND Federal',
        nome: 'CND Federal',
        orgao: 'Receita Federal / PGFN',
        match: (d: DocumentView) => {
          const t = (d.tipo || '').toLowerCase();
          const n = (d.nome || '').toLowerCase();
          return t.includes('federal') || t.includes('receita') || n.includes('federal') || n.includes('pgfn');
        },
      },
      {
        key: 'crf-fgts',
        tipoDb: 'FGTS',
        nome: 'CRF FGTS',
        orgao: 'Caixa Econômica',
        match: (d: DocumentView) => {
          const t = (d.tipo || '').toLowerCase();
          const n = (d.nome || '').toLowerCase();
          return t.includes('fgts') || t.includes('crf') || n.includes('fgts') || n.includes('crf');
        },
      },
      {
        key: 'cndt-tst',
        tipoDb: 'CNDT',
        nome: 'CNDT Trabalhista',
        orgao: 'TST / CSJT',
        match: (d: DocumentView) => {
          const t = (d.tipo || '').toLowerCase();
          const n = (d.nome || '').toLowerCase();
          return t.includes('cndt') || t.includes('trabalh') || n.includes('cndt') || n.includes('trabalh');
        },
      },
      {
        key: 'cnd-estadual',
        tipoDb: 'CND Estadual',
        nome: 'CND Estadual',
        orgao: 'Secretaria da Fazenda / PGE',
        match: (d: DocumentView) => {
          const t = (d.tipo || '').toLowerCase();
          const n = (d.nome || '').toLowerCase();
          return t.includes('estadual') || t.includes('icms') || n.includes('estadual') || n.includes('sefaz');
        },
      },
      {
        key: 'cnd-municipal',
        tipoDb: 'CND Municipal',
        nome: 'CND Municipal',
        orgao: 'Prefeitura / Fazenda Mun.',
        match: (d: DocumentView) => {
          const t = (d.tipo || '').toLowerCase();
          const n = (d.nome || '').toLowerCase();
          return t.includes('municipal') || t.includes('iss') || n.includes('municipal') || n.includes('prefeitura');
        },
      },
    ];

    return list.map((item) => {
      const matchedDocs = documents.filter(item.match);
      const doc = matchedDocs.length > 0
        ? matchedDocs.sort((a, b) => {
            const timeA = a.validade ? new Date(a.validade).getTime() : 0;
            const timeB = b.validade ? new Date(b.validade).getTime() : 0;
            return timeB - timeA;
          })[0]
        : null;

      if (!doc) {
        return {
          key: item.key,
          tipoDb: item.tipoDb,
          nome: item.nome,
          orgao: item.orgao,
          documento: null,
          diasParaVencer: null,
          status: 'pendente' as const,
        };
      }

      const dias = daysUntil(doc.validade);
      let status: 'valido' | 'atencao' | 'vencido' | 'sem_validade' = 'sem_validade';
      if (dias !== null) {
        if (dias < 0) status = 'vencido';
        else if (dias <= 15) status = 'atencao';
        else status = 'valido';
      }

      return {
        key: item.key,
        tipoDb: item.tipoDb,
        nome: item.nome,
        orgao: item.orgao,
        documento: doc,
        diasParaVencer: dias,
        status,
      };
    });
  }, [documents]);

  function chooseFiles(fileList: FileList | null) {
    if (!fileList || fileList.length === 0) return;
    const files = Array.from(fileList);
    const valid: File[] = [];
    for (const file of files) {
      if (!isAcceptedFile(file)) {
        toast.error(`Formato não aceito em "${file.name}". Envie PDF ou foto (JPG, PNG, WEBP ou HEIC).`);
        continue;
      }
      if (file.size > MAX_FILE_SIZE) {
        toast.error(`"${file.name}" ultrapassa o limite de 10 MB.`);
        continue;
      }
      valid.push(file);
    }
    if (valid.length === 0) return;
    const allowMultiple = MULTIPLE_UPLOAD_DOC_TYPES.has(documentType);
    setSelectedFiles(allowMultiple ? valid : [valid[0]]);
  }

  async function submitUpload(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (selectedFiles.length === 0) {
      toast.error('Selecione pelo menos um arquivo antes de enviar.');
      return;
    }
    if (!documentType) {
      toast.error('Selecione o tipo do documento.');
      return;
    }
    await uploadMutation.mutateAsync().catch(() => undefined);
  }

  async function removeDocument(documento: DocumentView) {
    const confirmed = window.confirm(`Remover o documento "${documento.nome}"?`);
    if (!confirmed) return;
    await removeMutation.mutateAsync(documento.id).catch(() => undefined);
  }

  if (companiesQuery.isLoading) {
    return (
      <section className="mx-auto flex min-h-[60vh] max-w-4xl items-center justify-center px-6" aria-busy="true">
        <div className="text-center">
          <Loader2 className="mx-auto h-8 w-8 animate-spin text-brand-blue" aria-hidden="true" />
          <h1 className="mt-4 text-xl font-bold text-slate-900">Carregando documentos</h1>
          <p className="mt-2 text-sm text-slate-500">Validando a empresa vinculada à conta.</p>
        </div>
      </section>
    );
  }

  if (companiesQuery.isError) {
    return (
      <section className="mx-auto flex min-h-[60vh] max-w-3xl items-center justify-center px-6 text-center">
        <div>
          <AlertTriangle className="mx-auto h-10 w-10 text-amber-600" aria-hidden="true" />
          <h1 className="mt-4 text-2xl font-bold text-slate-900">Não foi possível consultar sua empresa</h1>
          <p className="mt-3 text-sm leading-6 text-slate-600">
            {getErrorMessage(companiesQuery.error, 'O serviço de empresas está indisponível. Nenhum dado foi substituído por conteúdo local.')}
          </p>
          <button
            type="button"
            onClick={() => void companiesQuery.refetch()}
            className="mt-6 inline-flex items-center gap-2 rounded-xl bg-brand-blue px-5 py-3 text-sm font-bold text-white"
          >
            <RefreshCw className="h-4 w-4" aria-hidden="true" />
            Tentar novamente
          </button>
        </div>
      </section>
    );
  }

  if (!company) {
    return (
      <section className="mx-auto flex min-h-[60vh] max-w-3xl items-center justify-center px-6 text-center">
        <div>
          <Building2 className="mx-auto h-10 w-10 text-brand-blue" aria-hidden="true" />
          <h1 className="mt-4 text-2xl font-bold text-slate-900">Nenhuma empresa vinculada</h1>
          <p className="mt-3 text-sm leading-6 text-slate-600">
            Os documentos exigem uma empresa válida vinculada à conta. Revise o cadastro antes de enviar arquivos.
          </p>
          <button
            type="button"
            onClick={() => void companiesQuery.refetch()}
            className="mt-6 inline-flex items-center gap-2 rounded-xl bg-brand-blue px-5 py-3 text-sm font-bold text-white"
          >
            <RefreshCw className="h-4 w-4" aria-hidden="true" />
            Verificar novamente
          </button>
        </div>
      </section>
    );
  }

  if (storageQuery.isLoading) {
    return (
      <section className="mx-auto flex min-h-[60vh] max-w-4xl items-center justify-center px-6" aria-busy="true">
        <div className="text-center">
          <Loader2 className="mx-auto h-8 w-8 animate-spin text-brand-blue" aria-hidden="true" />
          <h1 className="mt-4 text-xl font-bold text-slate-900">Validando armazenamento seguro</h1>
          <p className="mt-2 text-sm text-slate-500">Consultando a configuração real do serviço.</p>
        </div>
      </section>
    );
  }

  if (storageQuery.isError || storageQuery.data !== true) {
    return (
      <section className="mx-auto flex min-h-[60vh] max-w-3xl items-center justify-center px-6 text-center">
        <div>
          <AlertTriangle className="mx-auto h-10 w-10 text-amber-600" aria-hidden="true" />
          <h1 className="mt-4 text-2xl font-bold text-slate-900">
            Armazenamento documental indisponível
          </h1>
          <p className="mt-3 text-sm leading-6 text-slate-600">
            {storageQuery.isError
              ? 'Não foi possível validar o serviço de arquivos. Nenhum armazenamento local foi usado como alternativa.'
              : 'O Supabase Storage privado ainda não foi configurado neste ambiente. O envio de arquivos permanece bloqueado para evitar registros sem documento real.'}
          </p>
          <button
            type="button"
            onClick={() => void storageQuery.refetch()}
            className="mt-6 inline-flex items-center gap-2 rounded-xl bg-brand-blue px-5 py-3 text-sm font-bold text-white"
          >
            <RefreshCw className="h-4 w-4" aria-hidden="true" />
            Verificar novamente
          </button>
        </div>
      </section>
    );
  }

  return (
    <div className="mx-auto w-full max-w-[1600px] px-5 py-7 sm:px-8 sm:py-9 lg:px-8 lg:py-9 bg-slate-50 min-h-screen">
      <header className="flex flex-col gap-6 pb-6 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-center gap-3 border-l-4 border-brand-orange pl-3">
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">
            Documentos do Licitante
          </h1>
        </div>
        <div className="flex items-center gap-4">
          <span className="rounded-full bg-slate-200 px-4 py-1.5 text-xs font-bold text-slate-600">
            CNPJ: {String(company.cnpj || '').replace(/^(\d{2})(\d{3})(\d{3})(\d{4})(\d{2})$/, '$1.$2.$3/$4-$5')}
          </span>
          <button
            type="button"
            onClick={() => {
              void companiesQuery.refetch();
              void documentsQuery.refetch();
            }}
            disabled={companiesQuery.isFetching || documentsQuery.isFetching}
            className="inline-flex items-center gap-2 rounded-xl bg-white border border-slate-200 px-5 py-2 text-sm font-bold text-slate-700 hover:bg-slate-50 transition"
          >
            <RefreshCw className={`h-4 w-4 ${companiesQuery.isFetching || documentsQuery.isFetching ? 'animate-spin' : ''}`} aria-hidden="true" />
            Atualizar
          </button>
        </div>
      </header>

        <section className="mt-6 grid gap-4 sm:grid-cols-2 xl:grid-cols-4" aria-label="Resumo documental">
          <MetricCard label="Arquivos cadastrados" value={counters.total} detail="Total sob custódia segura" />
          <MetricCard label="Regulares" value={counters.valid} detail="Validade superior a 30 dias" />
          <MetricCard label="Atenção" value={counters.attention} detail="Vencimento em até 30 dias" />
          <MetricCard label="Vencidos" value={counters.expired} detail="Prazo de validade encerrado" />
        </section>

        {/* SEMÁFORO DAS 5 CERTIDÕES OBRIGATÓRIAS (VINCULADO AO COFRE) */}
        <div className="mt-6 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 border-b border-slate-100 pb-4">
            <div>
              <h2 className="text-sm font-black uppercase tracking-wider text-slate-900 flex items-center gap-2">
                <CheckCircle2 className="h-4 w-4 text-emerald-600" />
                Semáforo das Certidões Obrigatórias
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Status e dias para vencer calculados a partir da validade real gravada no banco para este CNPJ.
              </p>
            </div>
            <span className="text-[11px] font-bold text-slate-600 bg-slate-100 px-3 py-1 rounded-full w-fit">
              {certidoesStatus.filter((c) => c.status === 'valido').length} de 5 certidões regulares
            </span>
          </div>

          <div className="mt-4 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
            {certidoesStatus.map((c) => (
              <div
                key={c.key}
                className={`p-3.5 rounded-xl border flex flex-col justify-between transition-all ${
                  c.status === 'valido'
                    ? 'border-emerald-200 bg-emerald-50/50'
                    : c.status === 'atencao'
                    ? 'border-amber-200 bg-amber-50/50'
                    : c.status === 'vencido'
                    ? 'border-red-200 bg-red-50/50'
                    : 'border-slate-200 bg-slate-50/70'
                }`}
              >
                <div>
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[11px] font-black text-slate-900 line-clamp-1" title={c.nome}>
                      {c.nome}
                    </span>
                    {c.status === 'valido' && <CheckCircle2 className="h-4 w-4 text-emerald-600 shrink-0" />}
                    {c.status === 'atencao' && <Clock3 className="h-4 w-4 text-amber-600 shrink-0" />}
                    {c.status === 'vencido' && <XCircle className="h-4 w-4 text-red-600 shrink-0" />}
                    {(c.status === 'sem_validade' || c.status === 'pendente') && (
                      <AlertTriangle className="h-4 w-4 text-slate-400 shrink-0" />
                    )}
                  </div>
                  <p className="text-[10px] text-slate-500 line-clamp-1 mt-0.5">{c.orgao}</p>

                  <div className="mt-2 text-xs">
                    {c.documento ? (
                      <div className="space-y-0.5">
                        <p className="text-[11px] font-bold text-slate-700">
                          {c.diasParaVencer !== null
                            ? c.diasParaVencer < 0
                              ? `Vencida há ${Math.abs(c.diasParaVencer)} d`
                              : `${c.diasParaVencer} dias para vencer`
                            : 'Sem validade'}
                        </p>
                        <p className="text-[10px] text-slate-500">
                          Até: {formatDate(c.documento.validade)}
                        </p>
                      </div>
                    ) : (
                      <p className="text-[11px] font-bold text-amber-700">Não enviada</p>
                    )}
                  </div>
                </div>

                <div className="mt-3 pt-2 border-t border-slate-200/60 flex flex-wrap items-center justify-between gap-1.5">
                  {c.documento ? (
                    <button
                      type="button"
                      onClick={() => void abrirDocumentoSeguro(c.documento?.url, `${c.nome}.pdf`)}
                      className="text-[10px] font-bold text-brand-blue hover:underline inline-flex items-center gap-1 cursor-pointer"
                    >
                      Ver comprovante <ExternalLink className="h-3 w-3" />
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={() => {
                        setDocumentType(c.tipoDb as any);
                        fileInputRef.current?.click();
                      }}
                      className="text-[10px] font-bold text-brand-orange hover:underline inline-flex items-center gap-1 cursor-pointer"
                    >
                      <UploadCloud className="h-3 w-3" /> Enviar agora
                    </button>
                  )}
                  {OFFICIAL_CERT_LINKS[c.key] && (
                    <a
                      href={OFFICIAL_CERT_LINKS[c.key]}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="text-[10px] font-bold text-emerald-700 hover:underline inline-flex items-center gap-1"
                      title="Abrir portal oficial gratuito para emitir esta certidão"
                    >
                      Site oficial <ExternalLink className="h-3 w-3" />
                    </a>
                  )}
                </div>
              </div>
            ))}
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-slate-50 px-4 py-3 mt-2">
            <div>
              <p className="text-sm font-semibold text-slate-900">Portal da Transparência — Sanções (CEIS / CNEP)</p>
              <p className="text-xs text-slate-600">Consulta oficial gratuita de impedimentos e inidoneidade na Controladoria-Geral da União.</p>
            </div>
            <a
              href="https://portaldatransparencia.gov.br/sancoes/consulta"
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-bold text-[#081C3A] hover:bg-slate-100 transition"
            >
              Consultar
            </a>
          </div>
          </div>
        </div>

        <div className="mt-6 grid gap-6 xl:grid-cols-[360px_minmax(0,1fr)]">
          <aside>
            <form onSubmit={submitUpload} className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
              <div className="flex items-center gap-3">
                <span className="flex h-11 w-11 items-center justify-center rounded-xl bg-blue-50 text-brand-blue">
                  <UploadCloud className="h-5 w-5" aria-hidden="true" />
                </span>
                <div>
                  <h2 className="font-bold text-slate-900">Enviar documento</h2>
                  <p className="text-xs text-slate-500">PDF ou foto do celular (até 10 MB cada)</p>
                </div>
              </div>

              <div className="mt-5 space-y-4">
                {companies.length > 1 && (
                  <label className="block">
                    <span className="mb-2 block text-xs font-bold uppercase tracking-wide text-slate-600">Empresa</span>
                    <select
                      value={company.id}
                      onChange={(event) => setSelectedCompanyId(event.target.value)}
                      className="h-11 w-full rounded-xl border border-slate-300 bg-white px-3 text-sm text-slate-800 outline-none focus:border-brand-blue focus:ring-2 focus:ring-blue-100"
                    >
                      {companies.map((item) => (
                        <option key={item.id} value={item.id}>
                          {item.nome_fantasia || item.razao_social}
                        </option>
                      ))}
                    </select>
                  </label>
                )}

                <label className="block">
                  <span className="mb-2 block text-xs font-bold uppercase tracking-wide text-slate-600">Tipo documental</span>
                  <select
                    required
                    value={documentType}
                    onChange={(event) => setDocumentType(event.target.value as DocumentType | '')}
                    className="h-11 w-full rounded-xl border border-slate-300 bg-white px-3 text-sm text-slate-800 outline-none focus:border-brand-blue focus:ring-2 focus:ring-blue-100"
                  >
                    <option value="" disabled>Selecione o tipo</option>
                    {DOCUMENT_TYPES.map((type) => <option key={type} value={type}>{type}</option>)}
                  </select>
                </label>

                {PERMANENT_DOC_TYPES.has(documentType) ? (
                  <div className="rounded-xl border border-emerald-200 bg-emerald-50/70 px-3.5 py-2.5 text-xs leading-5 text-emerald-900">
                    <strong>Sem data de vencimento.</strong>{' '}
                    {documentType === 'Atestado de capacidade técnica'
                      ? 'Você pode selecionar e enviar vários atestados de uma só vez.'
                      : 'Este documento fica salvo permanentemente na pasta da empresa.'}
                  </div>
                ) : (
                  <label className="block">
                    <span className="mb-2 block text-xs font-bold uppercase tracking-wide text-slate-600">
                      Data de vencimento (opcional)
                    </span>
                    <input
                      type="date"
                      value={expiresAt}
                      onChange={(event) => setExpiresAt(event.target.value)}
                      className="h-11 w-full rounded-xl border border-slate-300 px-3 text-sm text-slate-800 outline-none focus:border-brand-blue focus:ring-2 focus:ring-blue-100"
                    />
                    <span className="mt-1.5 block text-[11px] leading-4 text-slate-500">
                      Se deixar em branco em um PDF, a plataforma lê a validade automaticamente.
                    </span>
                  </label>
                )}

                <div>
                  <input
                    ref={fileInputRef}
                    id="document-file"
                    type="file"
                    accept=".pdf,.png,.jpg,.jpeg,.webp,.heic,.heif,application/pdf,image/*"
                    multiple={MULTIPLE_UPLOAD_DOC_TYPES.has(documentType)}
                    className="sr-only"
                    onChange={(event) => chooseFiles(event.target.files)}
                  />
                  <label
                    htmlFor="document-file"
                    className="flex min-h-28 cursor-pointer flex-col items-center justify-center rounded-xl border-2 border-dashed border-slate-300 bg-slate-50 px-4 py-5 text-center transition hover:border-brand-blue hover:bg-blue-50/40"
                  >
                    <FileText className="h-6 w-6 text-brand-blue" aria-hidden="true" />
                    <span className="mt-2 max-w-full truncate text-sm font-bold text-slate-700">
                      {selectedFiles.length === 0
                        ? MULTIPLE_UPLOAD_DOC_TYPES.has(documentType)
                          ? 'Selecionar um ou mais arquivos'
                          : 'Selecionar arquivo ou foto'
                        : selectedFiles.length === 1
                        ? selectedFiles[0].name
                        : `${selectedFiles.length} arquivos selecionados`}
                    </span>
                    <span className="mt-1 text-xs text-slate-500">
                      {MULTIPLE_UPLOAD_DOC_TYPES.has(documentType)
                        ? 'Toque para escolher vários arquivos de uma vez.'
                        : 'Aceita PDF ou foto tirada pelo celular.'}
                    </span>
                  </label>
                </div>

                {uploadMutation.isError && (
                  <p role="alert" className="rounded-xl border border-red-200 bg-red-50 p-3 text-xs leading-5 text-red-700">
                    {getErrorMessage(uploadMutation.error, 'Não foi possível enviar o documento.')}
                  </p>
                )}

                <button
                  type="submit"
                  disabled={selectedFiles.length === 0 || !documentType || uploadMutation.isPending}
                  className="inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-xl bg-brand-orange px-4 py-3 text-sm font-bold text-white transition hover:bg-orange-600 disabled:cursor-not-allowed disabled:opacity-50"
                >
                  {uploadMutation.isPending
                    ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                    : <UploadCloud className="h-4 w-4" aria-hidden="true" />}
                  {uploadMutation.isPending ? (uploadProgress ?? 'Enviando arquivo...') : selectedFiles.length > 1 ? `Enviar ${selectedFiles.length} documentos` : 'Enviar documento'}
                </button>
              </div>
            </form>
          </aside>

          <section className="min-w-0">
            <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
              <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
                <div className="relative w-full lg:max-w-md">
                  <Search className="absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" aria-hidden="true" />
                  <label htmlFor="document-search" className="sr-only">Buscar documentos</label>
                  <input
                    id="document-search"
                    type="search"
                    value={search}
                    onChange={(event) => setSearch(event.target.value)}
                    placeholder="Buscar por nome, tipo ou arquivo"
                    className="h-11 w-full rounded-xl border border-slate-300 pl-10 pr-3 text-sm outline-none focus:border-brand-blue focus:ring-2 focus:ring-blue-100"
                  />
                </div>
                <div className="flex flex-wrap gap-2" aria-label="Filtrar documentos por situação">
                  {([
                    ['todos', 'Todos'],
                    ['valido', 'Regulares'],
                    ['atencao', 'Atenção'],
                    ['vencido', 'Vencidos'],
                    ['sem_validade', 'Sem validade'],
                  ] as Array<[DocumentFilter, string]>).map(([value, label]) => (
                    <button
                      key={value}
                      type="button"
                      onClick={() => setFilter(value)}
                      aria-pressed={filter === value}
                      className={`rounded-lg px-3 py-2 text-xs font-bold transition ${
                        filter === value
                          ? 'bg-brand-blue text-white'
                          : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                      }`}
                    >
                      {label}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            {documentsQuery.isLoading && (
              <div className="mt-4 flex min-h-56 items-center justify-center rounded-2xl border border-slate-200 bg-white" aria-busy="true">
                <div className="text-center">
                  <Loader2 className="mx-auto h-7 w-7 animate-spin text-brand-blue" aria-hidden="true" />
                  <p className="mt-3 text-sm font-semibold text-slate-600">Consultando documentos...</p>
                </div>
              </div>
            )}

            {documentsQuery.isError && (
              <div className="mt-4 flex min-h-56 items-center justify-center rounded-2xl border border-amber-200 bg-amber-50 p-6 text-center">
                <div>
                  <AlertTriangle className="mx-auto h-8 w-8 text-amber-700" aria-hidden="true" />
                  <h2 className="mt-3 text-lg font-bold text-slate-900">Documentos indisponíveis</h2>
                  <p className="mt-2 max-w-lg text-sm leading-6 text-slate-600">
                    {getErrorMessage(documentsQuery.error, 'Não foi possível carregar seus documentos. Tente novamente.')}
                  </p>
                  <button
                    type="button"
                    onClick={() => void documentsQuery.refetch()}
                    className="mt-5 inline-flex items-center gap-2 rounded-xl bg-brand-blue px-4 py-2.5 text-sm font-bold text-white"
                  >
                    <RefreshCw className="h-4 w-4" aria-hidden="true" />
                    Tentar novamente
                  </button>
                </div>
              </div>
            )}

            {!documentsQuery.isLoading && !documentsQuery.isError && filteredDocuments.length === 0 && (
              <div className="mt-4 flex min-h-64 items-center justify-center rounded-3xl border-2 border-dashed border-slate-200 bg-white p-8 text-center shadow-sm">
                <div className="max-w-md mx-auto space-y-3">
                  <div className="w-16 h-16 rounded-2xl bg-blue-50 text-brand-blue flex items-center justify-center mx-auto">
                    <FolderOpen className="h-8 w-8" aria-hidden="true" />
                  </div>
                  <h2 className="text-xl font-black text-slate-900 tracking-tight">
                    {documents.length === 0 ? 'Seus documentos estão prontos para organização' : 'Nenhum resultado para este filtro'}
                  </h2>
                  <p className="text-xs text-slate-500 leading-relaxed">
                    {documents.length === 0
                      ? 'Adicione o Contrato Social, o Balanço Patrimonial ou os atestados da empresa para facilitar a preparação das suas propostas.'
                      : 'Ajuste os filtros de pesquisa para visualizar os arquivos cadastrados.'}
                  </p>
                  {documents.length === 0 && (
                    <div className="pt-2">
                      <button
                        type="button"
                        onClick={() => fileInputRef.current?.click()}
                        className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-brand-blue hover:bg-slate-800 text-white font-bold text-xs shadow-md transition-all cursor-pointer"
                      >
                        <UploadCloud className="h-4 w-4" />
                        Enviar Primeiro Documento
                      </button>
                    </div>
                  )}
                </div>
              </div>
            )}

            {!documentsQuery.isLoading && !documentsQuery.isError && filteredDocuments.length > 0 && (
              <div className="mt-4 grid gap-4 lg:grid-cols-2">
                {filteredDocuments.map((documento) => (
                  <article key={documento.id} className="flex min-w-0 flex-col rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
                    <div className="flex items-start justify-between gap-4">
                      <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-blue-50 text-brand-blue">
                        <FileText className="h-5 w-5" aria-hidden="true" />
                      </span>
                      <StatusBadge health={documento.health} daysRemaining={documento.daysRemaining} />
                    </div>

                    <p className="mt-4 text-[11px] font-bold uppercase tracking-[0.13em] text-brand-blue">{documento.tipo}</p>
                    <h2 className="mt-2 line-clamp-2 text-lg font-bold leading-6 text-slate-900">{documento.nome}</h2>
                    <p className="mt-2 truncate text-xs text-slate-500" title={documento.arquivo_nome ?? undefined}>
                      {documento.arquivo_nome ?? 'Nome original não informado'}
                      {formatBytes(documento.tamanho || documento.file_size) && (
                        <span className="ml-1.5 font-bold text-slate-400">
                          • {formatBytes(documento.tamanho || documento.file_size)}
                        </span>
                      )}
                    </p>

                    <dl className="mt-5 grid grid-cols-2 gap-3 border-y border-slate-100 py-4 text-sm">
                      <div>
                        <dt className="text-[11px] font-bold uppercase tracking-wide text-slate-400">Validade</dt>
                        <dd className="mt-1 flex items-center gap-1.5 font-semibold text-slate-700">
                          <Calendar className="h-4 w-4 text-slate-400" aria-hidden="true" />
                          {formatDate(documento.validade)}
                        </dd>
                      </div>
                      <div>
                        <dt className="text-[11px] font-bold uppercase tracking-wide text-slate-400">Enviado em</dt>
                        <dd className="mt-1 flex items-center gap-1.5 font-semibold text-slate-700">
                          <Clock3 className="h-4 w-4 text-slate-400" aria-hidden="true" />
                          {formatDate(documento.criado_em)}
                        </dd>
                      </div>
                    </dl>

                    {removeMutation.isError && removeMutation.variables === documento.id && (
                      <p role="alert" className="mt-4 text-xs leading-5 text-red-700">
                        {getErrorMessage(removeMutation.error, 'Não foi possível remover este documento.')}
                      </p>
                    )}

                    <div className="mt-5 flex gap-3">
                      {documento.url ? (
                        <button
                          type="button"
                          onClick={() =>
                            void abrirDocumentoSeguro(
                              documento.url,
                              documento.arquivo_nome || `${documento.nome}.pdf`
                            )
                          }
                          className="inline-flex min-h-10 flex-1 items-center justify-center gap-2 rounded-xl bg-brand-blue px-4 py-2.5 text-sm font-bold text-white cursor-pointer hover:bg-slate-800 transition"
                        >
                          Abrir arquivo
                          <ExternalLink className="h-4 w-4" aria-hidden="true" />
                        </button>
                      ) : (
                        <span className="inline-flex min-h-10 flex-1 items-center justify-center rounded-xl bg-slate-100 px-4 py-2.5 text-center text-xs font-semibold text-slate-500">
                          Arquivo indisponível
                        </span>
                      )}
                      <button
                        type="button"
                        onClick={() => void removeDocument(documento)}
                        disabled={removeMutation.isPending}
                        aria-label={`Remover ${documento.nome}`}
                        className="inline-flex min-h-10 items-center justify-center rounded-xl border border-slate-200 px-3 text-slate-500 transition hover:border-red-200 hover:bg-red-50 hover:text-red-700 disabled:opacity-50"
                      >
                        {removeMutation.isPending && removeMutation.variables === documento.id
                          ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                          : <XCircle className="h-4 w-4" aria-hidden="true" />}
                      </button>
                    </div>
                  </article>
                ))}
              </div>
            )}

            {!documentsQuery.isLoading && !documentsQuery.isError && documents.length > 0 && (
              <p className="mt-4 flex items-center gap-2 text-xs text-slate-500">
                <CheckCircle2 className="h-4 w-4 text-emerald-600" aria-hidden="true" />
                A situação de cada documento considera as datas de validade registradas.
              </p>
            )}
          </section>
      </div>
    </div>
  );
}
