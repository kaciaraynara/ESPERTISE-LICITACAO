import React, { useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  PlayCircle,
  BookOpen,
  Award,
  CheckCircle2,
  Clock,
  ExternalLink,
  X,
  GraduationCap,
  Search,
  AlertTriangle,
  Scale,
  ArrowRight,
  Download,
  Sparkles,
  HelpCircle,
  ListChecks,
} from 'lucide-react';
import toast from 'react-hot-toast';
import api from '@/services/api';
import { useCompany } from '@/contexts/CompanyContext';
import { useAuthStore } from '@/store/auth.store';
import {
  GLOSSARIO_LICITANTE,
  obterConteudoDidaticoAula,
  type TermoGlossario,
} from '@/data/academiaConteudo';

interface Lesson {
  id: string;
  courseId: string;
  title: string;
  description?: string;
  lessonType: 'VIDEO' | 'LIVE' | 'PDF' | 'QUIZ' | 'GUIA' | string;
  videoUrl?: string | null;
  materialUrl?: string | null;
  activityPrompt?: string | null;
  durationMinutes: number;
  completed: boolean;
}

interface Course {
  id: string;
  partnerName: string;
  title: string;
  category: string;
  level: string;
  description: string;
  thumbnailUrl?: string | null;
  featured: boolean;
  progresso: number;
  totalAulas: number;
  aulasConcluidas: number;
  lessons: Lesson[];
}

function getEmbedUrl(url?: string | null): string | null {
  if (!url) return null;
  const yt = url.match(/(?:youtube\.com\/watch\?v=|youtu\.be\/)([a-zA-Z0-9_-]{6,})/);
  if (yt) return `https://www.youtube.com/embed/${yt[1]}?autoplay=1`;
  const vimeo = url.match(/vimeo\.com\/(\d+)/);
  if (vimeo) return `https://player.vimeo.com/video/${vimeo[1]}?autoplay=1`;
  return null;
}

function formatarCnpjMascara(cnpj?: string | null): string {
  const digits = String(cnpj || '').replace(/\D/g, '');
  if (digits.length !== 14) return cnpj || '';
  return digits.replace(/^(\d{2})(\d{3})(\d{3})(\d{4})(\d{2})$/, '$1.$2.$3/$4-$5');
}

const CATEGORIAS = [
  { id: 'Todos', label: 'Todas as Trilhas', icon: BookOpen },
  { id: 'Trilha Iniciante', label: 'Trilha Iniciante', icon: Sparkles },
  { id: 'Cursos Online', label: 'Pregão & Prática', icon: PlayCircle },
  { id: 'Cursos de Extensão', label: 'Contratos & Defesa', icon: GraduationCap },
  { id: 'Glossario', label: 'Glossário Lei 14.133', icon: HelpCircle },
  { id: 'Certificados', label: 'Meus Certificados', icon: Award },
];

export const AcademiaPage: React.FC = () => {
  const navigate = useNavigate();
  const { selectedCompany } = useCompany();
  const user = useAuthStore((s) => s.user);

  const [cursos, setCursos] = useState<Course[]>([]);
  const [carregando, setCarregando] = useState(true);
  const [categoriaAtiva, setCategoriaAtiva] = useState('Todos');
  const [busca, setBusca] = useState('');
  const [categoriaGlossario, setCategoriaGlossario] = useState<string>('Todos');

  const [cursoSelecionado, setCursoSelecionado] = useState<Course | null>(null);
  const [aulaAtiva, setAulaAtiva] = useState<Lesson | null>(null);
  const [salvandoAula, setSalvandoAula] = useState(false);
  const [quizRespostas, setQuizRespostas] = useState<Record<string, number>>({});

  const carregarCatalogo = async () => {
    setCarregando(true);
    try {
      const resp = await api.get('/academia/catalogo');
      const lista: Course[] = resp.data?.data || [];
      setCursos(lista);
      if (cursoSelecionado) {
        const atualizado = lista.find((c) => c.id === cursoSelecionado.id);
        if (atualizado) {
          setCursoSelecionado(atualizado);
          if (aulaAtiva) {
            const aulaAtual = atualizado.lessons.find((l) => l.id === aulaAtiva.id);
            if (aulaAtual) setAulaAtiva(aulaAtual);
          }
        }
      }
    } finally {
      setCarregando(false);
    }
  };

  useEffect(() => {
    void carregarCatalogo();
  }, []);

  const abrirCurso = (curso: Course, aulaInicial?: Lesson) => {
    setCursoSelecionado(curso);
    setAulaAtiva(aulaInicial || curso.lessons[0] || null);
  };

  const toggleConcluirAula = async (lesson: Lesson) => {
    setSalvandoAula(true);
    try {
      await api.post(`/academia/aulas/${lesson.id}/concluir`);
      await carregarCatalogo();
      toast.success(lesson.completed ? 'Aula desmarcada.' : 'Aula concluída! Progresso salvo.');
    } catch {
      toast.error('Não foi possível salvar o progresso agora.');
    } finally {
      setSalvandoAula(false);
    }
  };

  const gerarCertificadoPdf = (curso: Course) => {
    const nomeAluno =
      (user as any)?.nome ||
      (user as any)?.name ||
      selectedCompany?.razaoSocial ||
      'Participante Expertise';
    const empresaTexto = selectedCompany?.razaoSocial
      ? `${selectedCompany.razaoSocial}${selectedCompany.cnpj ? ` — CNPJ ${formatarCnpjMascara(selectedCompany.cnpj)}` : ''}`
      : '';
    const cargaMin = curso.lessons.reduce((acc, l) => acc + (Number(l.durationMinutes) || 15), 0);
    const cargaHoras = Math.max(1, Math.round((cargaMin / 60) * 10) / 10);
    const dataHoje = new Date().toLocaleDateString('pt-BR', {
      day: '2-digit',
      month: 'long',
      year: 'numeric',
    });
    const codigoValidacao = `EXP-${curso.id.slice(0, 6).toUpperCase()}-${new Date().getFullYear()}`;

    const escapeHtml = (s: string) =>
      String(s || '')
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;');

    const html = `<!DOCTYPE html>
<html lang="pt-BR">
<head>
<meta charset="UTF-8" />
<title>Certificado Oficial — ${escapeHtml(curso.title)}</title>
<style>
  @page { size: A4 landscape; margin: 0; }
  * { box-sizing: border-box; margin: 0; padding: 0; }
  body { font-family: 'Segoe UI', Arial, sans-serif; background: #0B192C; display: flex; align-items: center; justify-content: center; min-height: 100vh; padding: 24px; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
  .sheet { width: 273mm; min-height: 186mm; background: #FFFFFF; border-radius: 12px; padding: 14mm 18mm; border: 4px solid #F97316; display: flex; flex-direction: column; justify-content: space-between; text-align: center; box-shadow: 0 20px 50px rgba(0,0,0,0.35); }
  .brand { color: #F97316; font-size: 13px; font-weight: 800; letter-spacing: 3px; text-transform: uppercase; }
  .title { color: #0B192C; font-size: 36px; font-weight: 900; letter-spacing: 1px; margin-top: 8px; }
  .subtitle { color: #475569; font-size: 15px; margin-top: 18px; }
  .student { color: #0B192C; font-size: 30px; font-weight: 900; margin-top: 10px; }
  .company { color: #64748B; font-size: 13px; margin-top: 6px; font-weight: 600; }
  .course { color: #0070C0; font-size: 22px; font-weight: 800; margin: 14px auto 0; max-width: 85%; line-height: 1.3; }
  .meta { color: #475569; font-size: 13px; margin-top: 14px; }
  .footer { display: flex; justify-content: space-between; margin-top: 26px; padding-top: 16px; border-top: 1px solid #E2E8F0; }
  .sig { width: 42%; text-align: center; }
  .sig strong { display: block; color: #0B192C; font-size: 12px; }
  .sig span { color: #64748B; font-size: 11px; }
  .print-btn { position: fixed; top: 16px; right: 16px; background: #F97316; color: #FFF; border: none; border-radius: 999px; padding: 10px 18px; font-weight: 700; font-size: 13px; cursor: pointer; }
  @media print { body { padding: 0; } .print-btn { display: none; } .sheet { box-shadow: none; width: 280mm; height: 192mm; } }
</style>
</head>
<body>
  <button class="print-btn" onclick="window.print()">Salvar em PDF / Imprimir</button>
  <div class="sheet">
    <div>
      <div class="brand">EXPERTISE LICITATÓRIA • ACADEMIA DO LICITANTE</div>
      <div class="title">CERTIFICADO DE CONCLUSÃO</div>
      <div class="subtitle">Certificamos que</div>
      <div class="student">${escapeHtml(nomeAluno)}</div>
      ${empresaTexto ? `<div class="company">${escapeHtml(empresaTexto)}</div>` : ''}
      <div class="subtitle">concluiu com êxito a trilha prática de capacitação na Lei Federal nº 14.133/2021:</div>
      <div class="course">${escapeHtml(curso.title)}</div>
      <div class="meta">Carga horária equivalente: <strong>${cargaHoras}h</strong> (${curso.totalAulas} módulos práticos concluídos) • Emitido em ${escapeHtml(dataHoje)}</div>
    </div>
    <div class="footer">
      <div class="sig">
        <strong>Coordenação Pedagógica</strong>
        <span>Expertise Licitatória — Plataforma Oficial B2G</span>
      </div>
      <div class="sig">
        <strong>Código de Validação: ${escapeHtml(codigoValidacao)}</strong>
        <span>expertiselicitatoria.com.br</span>
      </div>
    </div>
  </div>
  <script>setTimeout(() => { try { window.print(); } catch {} }, 400);</script>
</body>
</html>`;

    const win = window.open('', '_blank', 'noopener,noreferrer');
    if (win) {
      win.document.open();
      win.document.write(html);
      win.document.close();
      toast.success('Certificado Oficial aberto! Selecione "Salvar como PDF" para baixar.');
    } else {
      const blob = new Blob([html], { type: 'text/html;charset=utf-8' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `Certificado_Expertise_${curso.title.slice(0, 28).replace(/[^a-zA-Z0-9]+/g, '_')}.html`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
      toast.success('Certificado Oficial baixado! Abra no navegador e salve em PDF.');
    }
  };

  const cursoDestaque =
    cursos.find((c) => c.category === 'Trilha Iniciante') ||
    cursos.find((c) => c.featured) ||
    cursos[0] ||
    null;

  const cursosConcluidos = useMemo(() => cursos.filter((c) => c.progresso === 100), [cursos]);
  const totalAulasConcluidas = useMemo(
    () => cursos.reduce((acc, c) => acc + (c.aulasConcluidas || 0), 0),
    [cursos],
  );
  const totalAulasGeral = useMemo(
    () => cursos.reduce((acc, c) => acc + (c.totalAulas || 0), 0),
    [cursos],
  );

  const cursosFiltrados = useMemo(() => {
    const termo = busca.trim().toLowerCase();
    return cursos.filter((c) => {
      if (categoriaAtiva === 'Trilha Iniciante' && c.category !== 'Trilha Iniciante' && c.level !== 'Iniciante') {
        return false;
      }
      if (categoriaAtiva === 'Cursos Online' && !['Cursos Online', 'Trilha Iniciante'].includes(c.category)) {
        return false;
      }
      if (
        categoriaAtiva === 'Cursos de Extensão' &&
        !['Cursos de Extensão', 'Aulas ao Vivo', 'Biblioteca Digital'].includes(c.category)
      ) {
        return false;
      }
      if (!termo) return true;
      const textoCurso = [
        c.title,
        c.description,
        c.category,
        c.level,
        ...c.lessons.map((l) => `${l.title} ${l.description || ''}`),
      ]
        .join(' ')
        .toLowerCase();
      return textoCurso.includes(termo);
    });
  }, [cursos, categoriaAtiva, busca]);

  const glossarioFiltrado: TermoGlossario[] = useMemo(() => {
    const termo = busca.trim().toLowerCase();
    return GLOSSARIO_LICITANTE.filter((item) => {
      if (categoriaGlossario !== 'Todos' && item.categoria !== categoriaGlossario) return false;
      if (!termo) return true;
      return `${item.sigla} ${item.nome} ${item.significado} ${item.dicaPratica}`.toLowerCase().includes(termo);
    });
  }, [busca, categoriaGlossario]);

  const embedUrl = getEmbedUrl(aulaAtiva?.videoUrl);
  const conteudoAtivo = useMemo(
    () => (aulaAtiva ? obterConteudoDidaticoAula(aulaAtiva.title, cursoSelecionado?.title || '') : null),
    [aulaAtiva, cursoSelecionado?.title],
  );

  return (
    <div className="space-y-6 pb-24">
      {/* HERO INSTITUCIONAL */}
      <div className="relative overflow-hidden rounded-3xl bg-gradient-to-r from-[#081C3A] via-[#0F2D5C] to-[#005596] p-6 sm:p-10 text-white shadow-lg">
        <div className="relative z-10 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-6">
          <div className="max-w-2xl space-y-3">
            <span className="inline-flex items-center gap-1.5 rounded-full bg-white/15 px-3 py-1 text-xs font-bold text-amber-300">
              <GraduationCap className="h-3.5 w-3.5" />
              Academia do Licitante • Lei Federal nº 14.133/2021
            </span>
            <h1 className="text-2xl sm:text-4xl font-black tracking-tight text-white">
              {cursoDestaque ? cursoDestaque.title : 'Capacitação prática do zero à vitória em licitações'}
            </h1>
            <p className="text-sm sm:text-base text-slate-200 leading-relaxed">
              {cursoDestaque
                ? cursoDestaque.description
                : 'Guias práticos, passo a passo operacional, quizzes de fixação, glossário completo e certificado oficial em PDF para você dominar vendas ao governo.'}
            </p>
            <div className="flex flex-wrap items-center gap-3 pt-2">
              {cursoDestaque && (
                <button
                  type="button"
                  onClick={() => abrirCurso(cursoDestaque)}
                  className="inline-flex items-center gap-2 rounded-full bg-[#FF6600] hover:bg-[#e55b00] px-5 py-2.5 text-sm font-bold text-white shadow transition cursor-pointer"
                >
                  <PlayCircle className="h-4 w-4" />
                  Começar Agora
                </button>
              )}
              <button
                type="button"
                onClick={() => setCategoriaAtiva('Glossario')}
                className="inline-flex items-center gap-2 rounded-full bg-white/15 hover:bg-white/25 border border-white/20 px-4 py-2.5 text-xs font-bold text-white transition cursor-pointer"
              >
                <HelpCircle className="h-4 w-4 text-amber-300" />
                Abrir Glossário ({GLOSSARIO_LICITANTE.length} termos)
              </button>
            </div>
          </div>

          <div className="grid grid-cols-3 lg:grid-cols-2 gap-3 shrink-0">
            <div className="rounded-2xl bg-white/10 p-4 border border-white/10">
              <p className="text-[11px] text-slate-300">Trilhas Práticas</p>
              <p className="text-2xl font-black text-white mt-1">{cursos.length}</p>
            </div>
            <div className="rounded-2xl bg-white/10 p-4 border border-white/10">
              <p className="text-[11px] text-slate-300">Aulas Concluídas</p>
              <p className="text-2xl font-black text-amber-300 mt-1">
                {totalAulasConcluidas}/{totalAulasGeral}
              </p>
            </div>
            <div className="rounded-2xl bg-white/10 p-4 border border-white/10 col-span-1 lg:col-span-2">
              <p className="text-[11px] text-slate-300">Certificados Disponíveis</p>
              <p className="text-2xl font-black text-emerald-300 mt-1">
                {cursosConcluidos.length} emitido(s)
              </p>
            </div>
          </div>
        </div>
      </div>

      {/* BARRA DE BUSCA + CATEGORIAS */}
      <div className="space-y-3">
        <div className="relative">
          <Search className="w-4 h-4 text-slate-400 absolute left-4 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={busca}
            onChange={(e) => setBusca(e.target.value)}
            placeholder="Buscar aula, artigo da Lei 14.133/21, termo (ex.: SICAF, Dispensa, Impostos, Atestado, Impugnação)..."
            className="w-full pl-11 pr-4 py-3 rounded-2xl border border-slate-200 bg-white text-sm text-[#081C3A] placeholder:text-slate-400 focus:outline-none focus:border-[#0070C0] shadow-xs"
          />
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
          {CATEGORIAS.map((cat) => {
            const Icon = cat.icon;
            const ativo = categoriaAtiva === cat.id;
            return (
              <button
                key={cat.id}
                type="button"
                onClick={() => setCategoriaAtiva(cat.id)}
                className={`flex flex-col items-center justify-center gap-2 rounded-2xl border p-3.5 text-center transition cursor-pointer ${
                  ativo
                    ? 'border-[#0070C0] bg-[#081C3A] text-white shadow-md'
                    : 'border-slate-200 bg-white text-slate-700 hover:border-[#0070C0]'
                }`}
              >
                <Icon className="h-5 w-5 text-[#FF6600]" />
                <span className="text-xs font-bold">{cat.label}</span>
              </button>
            );
          })}
        </div>
      </div>

      {/* ABA DEDICADA: GLOSSÁRIO DO LICITANTE */}
      {categoriaAtiva === 'Glossario' ? (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-lg font-black text-[#081C3A]">
                Glossário Prático da Lei 14.133/2021
              </h2>
              <p className="text-xs text-slate-500">
                Todos os termos de licitações traduzidos para português claro, sem juridiquês.
              </p>
            </div>
            <div className="flex flex-wrap gap-1.5">
              {['Todos', 'Portais', 'Documentos', 'Modalidades', 'Preços', 'Jurídico'].map((catG) => (
                <button
                  key={catG}
                  type="button"
                  onClick={() => setCategoriaGlossario(catG)}
                  className={`px-3 py-1.5 rounded-full text-xs font-bold transition cursor-pointer ${
                    categoriaGlossario === catG
                      ? 'bg-[#081C3A] text-white'
                      : 'bg-white border border-slate-200 text-slate-600 hover:border-[#0070C0]'
                  }`}
                >
                  {catG}
                </button>
              ))}
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
            {glossarioFiltrado.map((termo) => (
              <div
                key={termo.sigla}
                className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs space-y-2.5"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="px-2.5 py-1 rounded-lg bg-[#081C3A] text-white text-xs font-black">
                    {termo.sigla}
                  </span>
                  <span className="text-[10px] font-bold uppercase tracking-wider px-2 py-0.5 rounded-full bg-slate-100 text-slate-600">
                    {termo.categoria}
                  </span>
                </div>
                <h3 className="text-sm font-extrabold text-[#081C3A]">{termo.nome}</h3>
                <p className="text-xs text-slate-600 leading-relaxed">{termo.significado}</p>
                <div className="rounded-xl bg-orange-50/70 border border-orange-200/80 p-2.5 text-[11px] text-slate-700">
                  <strong className="text-[#EA580C]">Na prática:</strong> {termo.dicaPratica}
                </div>
              </div>
            ))}
          </div>
        </div>
      ) : categoriaAtiva === 'Certificados' ? (
        /* ABA DEDICADA: CENTRAL DE CERTIFICADOS OFICIAIS EM PDF */
        <div className="space-y-6">
          <div className="rounded-2xl border border-slate-200 bg-white p-6 space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-100 pb-4">
              <div>
                <h2 className="text-lg font-black text-[#081C3A]">
                  Central de Certificados Oficiais — Expertise Licitatória
                </h2>
                <p className="text-xs text-slate-500">
                  Ao concluir 100% das aulas de qualquer trilha, seu Certificado Oficial em PDF fica liberado instantaneamente para download.
                </p>
              </div>
              <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-50 border border-emerald-200 px-3 py-1 text-xs font-bold text-emerald-700 self-start">
                <Award className="w-4 h-4" />
                {cursosConcluidos.length} de {cursos.length} concluída(s)
              </span>
            </div>

            {cursosConcluidos.length > 0 ? (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {cursosConcluidos.map((curso) => (
                  <div
                    key={curso.id}
                    className="rounded-2xl border border-emerald-200 bg-emerald-50/40 p-5 flex flex-col justify-between gap-4"
                  >
                    <div className="space-y-1">
                      <span className="inline-flex items-center gap-1 text-[11px] font-extrabold text-emerald-700">
                        <CheckCircle2 className="w-3.5 h-3.5" /> Trilha 100% Concluída
                      </span>
                      <h3 className="text-sm font-black text-[#081C3A]">{curso.title}</h3>
                      <p className="text-xs text-slate-600">
                        {curso.totalAulas} módulos concluídos • {curso.partnerName}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => gerarCertificadoPdf(curso)}
                      className="inline-flex items-center justify-center gap-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 px-4 py-2.5 text-xs font-bold text-white cursor-pointer transition"
                    >
                      <Download className="w-4 h-4" />
                      Baixar Certificado Oficial (PDF)
                    </button>
                  </div>
                ))}
              </div>
            ) : (
              <div className="rounded-xl bg-slate-50 border border-slate-200 p-5 text-center space-y-2">
                <Award className="w-8 h-8 mx-auto text-[#FF6600]" />
                <p className="text-sm font-bold text-[#081C3A]">
                  Você ainda não concluiu nenhuma trilha completa.
                </p>
                <p className="text-xs text-slate-500">
                  Escolha uma das trilhas abaixo, conclua as aulas práticas e libere seu primeiro certificado oficial em PDF!
                </p>
              </div>
            )}

            {/* Trilhas em andamento para liberar certificado */}
            <div className="pt-2 space-y-3">
              <h3 className="text-xs font-extrabold uppercase tracking-wider text-slate-500">
                Trilhas em andamento para desbloquear certificado
              </h3>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                {cursos
                  .filter((c) => c.progresso < 100)
                  .map((curso) => (
                    <div
                      key={curso.id}
                      className="rounded-xl border border-slate-200 bg-white p-4 flex items-center justify-between gap-4"
                    >
                      <div className="min-w-0 flex-1 space-y-1.5">
                        <p className="text-xs font-extrabold text-[#081C3A] truncate">{curso.title}</p>
                        <div className="flex items-center justify-between text-[11px] text-slate-500">
                          <span>
                            Faltam {curso.totalAulas - curso.aulasConcluidas} aula(s)
                          </span>
                          <span className="font-bold text-[#0070C0]">{curso.progresso}%</span>
                        </div>
                        <div className="h-1.5 w-full rounded-full bg-slate-100 overflow-hidden">
                          <div
                            className="h-full bg-[#FF6600]"
                            style={{ width: `${curso.progresso}%` }}
                          />
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => abrirCurso(curso)}
                        className="px-3.5 py-2 rounded-xl bg-[#081C3A] hover:bg-slate-800 text-white text-xs font-bold shrink-0 cursor-pointer transition"
                      >
                        Continuar
                      </button>
                    </div>
                  ))}
              </div>
            </div>
          </div>
        </div>
      ) : carregando ? (
        <div className="rounded-2xl border border-slate-200 bg-white p-10 text-center text-sm text-slate-500">
          Carregando trilhas e aulas da Academia...
        </div>
      ) : cursosFiltrados.length === 0 ? (
        <div className="rounded-2xl border border-slate-200 bg-white p-10 text-center space-y-3">
          <p className="text-sm font-semibold text-slate-700">
            Nenhuma trilha encontrada para o filtro atual.
          </p>
          <button
            type="button"
            onClick={() => {
              setCategoriaAtiva('Todos');
              setBusca('');
            }}
            className="rounded-full bg-[#081C3A] px-4 py-2 text-xs font-bold text-white cursor-pointer"
          >
            Ver Todas as Trilhas
          </button>
        </div>
      ) : (
        /* GRADE DE TRILHAS */
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-5">
          {cursosFiltrados.map((curso) => (
            <div
              key={curso.id}
              onClick={() => abrirCurso(curso)}
              className="group flex flex-col justify-between overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm hover:shadow-lg hover:border-[#0070C0] transition cursor-pointer"
            >
              <div>
                <div className="relative h-36 bg-gradient-to-br from-[#081C3A] to-[#0070C0] p-4 flex flex-col justify-between">
                  <div className="flex items-center justify-between gap-2">
                    <span className="rounded-full bg-white/15 px-2.5 py-0.5 text-[10px] font-bold text-white">
                      {curso.category}
                    </span>
                    <span className="rounded-full bg-[#FF6600] px-2.5 py-0.5 text-[10px] font-bold text-white">
                      {curso.level}
                    </span>
                  </div>
                  <div className="flex items-center justify-between text-white">
                    <span className="text-xs font-medium text-slate-200 truncate">{curso.partnerName}</span>
                    <PlayCircle className="h-8 w-8 text-white/90 group-hover:scale-110 transition shrink-0" />
                  </div>
                </div>
                <div className="p-4 space-y-2">
                  <h3 className="text-sm font-extrabold text-[#081C3A] line-clamp-2">{curso.title}</h3>
                  <p className="text-xs text-slate-600 line-clamp-3 leading-relaxed">{curso.description}</p>
                </div>
              </div>
              <div className="px-4 pb-4 pt-2 space-y-2">
                <div className="flex items-center justify-between text-[11px] font-semibold text-slate-500">
                  <span>
                    {curso.aulasConcluidas}/{curso.totalAulas} aulas •{' '}
                    {curso.lessons.reduce((acc, l) => acc + (Number(l.durationMinutes) || 15), 0)} min
                  </span>
                  <span className={curso.progresso === 100 ? 'text-emerald-600 font-bold' : 'text-[#0070C0]'}>
                    {curso.progresso}% concluído
                  </span>
                </div>
                <div className="h-1.5 w-full overflow-hidden rounded-full bg-slate-100">
                  <div
                    className={`h-full transition-all ${curso.progresso === 100 ? 'bg-emerald-500' : 'bg-[#FF6600]'}`}
                    style={{ width: `${curso.progresso}%` }}
                  />
                </div>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* MODAL LEITOR COMPLETO DE AULA + QUIZ + AÇÃO INTEGRADA */}
      {cursoSelecionado && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/75 p-3 sm:p-6">
          <div className="flex max-h-[92vh] w-full max-w-6xl flex-col overflow-hidden rounded-3xl bg-white shadow-2xl">
            <div className="flex items-center justify-between border-b border-slate-200 bg-[#081C3A] px-5 py-4 text-white">
              <div className="min-w-0">
                <p className="text-[11px] font-semibold text-amber-300">
                  {cursoSelecionado.category} • {cursoSelecionado.partnerName}
                </p>
                <h2 className="text-base sm:text-lg font-bold truncate">{cursoSelecionado.title}</h2>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                {cursoSelecionado.progresso === 100 && (
                  <button
                    type="button"
                    onClick={() => gerarCertificadoPdf(cursoSelecionado)}
                    className="inline-flex items-center gap-1.5 rounded-full bg-emerald-600 hover:bg-emerald-700 px-3.5 py-1.5 text-xs font-bold text-white cursor-pointer"
                  >
                    <Download className="h-3.5 w-3.5" />
                    Certificado PDF
                  </button>
                )}
                <button
                  type="button"
                  aria-label="Fechar aula"
                  onClick={() => {
                    setCursoSelecionado(null);
                    setAulaAtiva(null);
                  }}
                  className="rounded-full bg-white/10 p-2 text-white hover:bg-white/20 cursor-pointer"
                >
                  <X className="h-5 w-5" />
                </button>
              </div>
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-3 overflow-y-auto">
              {/* Conteúdo Principal da Aula */}
              <div className="lg:col-span-2 p-5 sm:p-6 space-y-5 border-b lg:border-b-0 lg:border-r border-slate-200">
                {aulaAtiva && conteudoAtivo ? (
                  <>
                    {/* Vídeo real (quando o parceiro tiver cadastrado URL) */}
                    {(embedUrl || aulaAtiva.videoUrl) && (
                      <div className="aspect-video w-full overflow-hidden rounded-2xl bg-slate-950 flex items-center justify-center">
                        {embedUrl ? (
                          <iframe
                            src={embedUrl}
                            title={aulaAtiva.title}
                            className="h-full w-full"
                            allow="autoplay; fullscreen; picture-in-picture"
                            allowFullScreen
                          />
                        ) : (
                          <video src={aulaAtiva.videoUrl || undefined} controls className="h-full w-full" />
                        )}
                      </div>
                    )}

                    {/* Cabeçalho da Aula + Botão Concluir */}
                    <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-3 border-b border-slate-100 pb-4">
                      <div>
                        <span className="inline-flex items-center gap-1 text-[10px] font-extrabold uppercase tracking-wider text-[#0070C0]">
                          <BookOpen className="w-3.5 h-3.5" /> Guia Prático Oficial • Lei 14.133/2021
                        </span>
                        <h3 className="text-lg font-black text-[#081C3A] mt-1">{aulaAtiva.title}</h3>
                        <p className="text-xs text-slate-500 flex items-center gap-2 mt-1">
                          <Clock className="h-3.5 w-3.5" /> Leitura e prática: ~{aulaAtiva.durationMinutes} min
                        </p>
                      </div>
                      <button
                        type="button"
                        disabled={salvandoAula}
                        onClick={() => void toggleConcluirAula(aulaAtiva)}
                        className={`inline-flex items-center justify-center gap-2 rounded-full px-4 py-2.5 text-xs font-bold transition cursor-pointer shrink-0 ${
                          aulaAtiva.completed
                            ? 'bg-emerald-600 text-white'
                            : 'bg-[#FF6600] text-white hover:bg-[#e55b00]'
                        }`}
                      >
                        <CheckCircle2 className="h-4 w-4" />
                        {aulaAtiva.completed ? 'Aula Concluída ✓' : 'Marcar como Concluída'}
                      </button>
                    </div>

                    {/* 1. Resumo Prático */}
                    <div className="rounded-2xl bg-slate-50 border border-slate-200 p-4 space-y-1.5">
                      <h4 className="text-xs font-extrabold uppercase tracking-wider text-[#081C3A]">
                        O que você precisa saber (Direto ao Ponto)
                      </h4>
                      <p className="text-sm text-slate-700 leading-relaxed">
                        {conteudoAtivo.resumoPratico}
                      </p>
                    </div>

                    {/* 2. Passo a Passo Operacional */}
                    <div className="space-y-2.5">
                      <h4 className="text-xs font-extrabold uppercase tracking-wider text-[#081C3A]">
                        Passo a Passo para Aplicar Hoje
                      </h4>
                      <div className="space-y-2">
                        {conteudoAtivo.passoAPasso.map((passo, idx) => (
                          <div
                            key={idx}
                            className="rounded-xl border border-slate-200 bg-white p-3 text-xs text-slate-700 leading-relaxed"
                          >
                            {passo}
                          </div>
                        ))}
                      </div>
                    </div>

                    {/* 3. Base Legal + Erros Fatais */}
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                      <div className="rounded-2xl border border-blue-200 bg-blue-50/50 p-4 space-y-1.5">
                        <h4 className="flex items-center gap-1.5 text-xs font-extrabold uppercase tracking-wider text-[#0070C0]">
                          <Scale className="w-4 h-4" /> Base Legal (Lei 14.133/21)
                        </h4>
                        <p className="text-xs text-slate-700 leading-relaxed">{conteudoAtivo.baseLegal}</p>
                      </div>

                      <div className="rounded-2xl border border-rose-200 bg-rose-50/50 p-4 space-y-1.5">
                        <h4 className="flex items-center gap-1.5 text-xs font-extrabold uppercase tracking-wider text-rose-700">
                          <AlertTriangle className="w-4 h-4" /> Erros que Desclassificam
                        </h4>
                        <ul className="list-disc pl-4 space-y-1 text-xs text-rose-900">
                          {conteudoAtivo.errosFatais.map((err, i) => (
                            <li key={i}>{err}</li>
                          ))}
                        </ul>
                      </div>
                    </div>

                    {/* 4. Checklist + Botão de Ação Integrado na Plataforma */}
                    <div className="rounded-2xl border border-orange-200 bg-orange-50/60 p-4 space-y-3">
                      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                        <h4 className="flex items-center gap-1.5 text-xs font-extrabold uppercase tracking-wider text-[#081C3A]">
                          <ListChecks className="w-4 h-4 text-[#FF6600]" />
                          Checklist e Prática Imediata na Expertise
                        </h4>
                        <button
                          type="button"
                          onClick={() => {
                            setCursoSelecionado(null);
                            setAulaAtiva(null);
                            navigate(conteudoAtivo.acaoPlataforma.route);
                          }}
                          className="inline-flex items-center gap-1.5 rounded-xl bg-[#081C3A] hover:bg-slate-800 px-3.5 py-2 text-xs font-bold text-white cursor-pointer transition shrink-0"
                        >
                          {conteudoAtivo.acaoPlataforma.label}
                          <ArrowRight className="w-3.5 h-3.5 text-[#FF6600]" />
                        </button>
                      </div>
                      {aulaAtiva.activityPrompt && (
                        <p className="text-xs font-semibold text-slate-800">
                          Atividade sugerida: {aulaAtiva.activityPrompt}
                        </p>
                      )}
                      <ul className="grid grid-cols-1 sm:grid-cols-2 gap-1.5 text-xs text-slate-700">
                        {conteudoAtivo.checklist.map((item, i) => (
                          <li key={i} className="flex items-start gap-1.5">
                            <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 shrink-0 mt-0.5" />
                            <span>{item}</span>
                          </li>
                        ))}
                      </ul>
                    </div>

                    {/* 5. Quiz Interativo de Fixação */}
                    <div className="rounded-2xl border border-slate-200 bg-slate-50 p-4 space-y-3">
                      <h4 className="text-xs font-extrabold uppercase tracking-wider text-[#081C3A]">
                        Teste Rápido de Fixação (1 pergunta)
                      </h4>
                      <p className="text-xs font-bold text-slate-800">{conteudoAtivo.quiz.pergunta}</p>
                      <div className="space-y-2">
                        {conteudoAtivo.quiz.opcoes.map((opcao, opIdx) => {
                          const marcada = quizRespostas[aulaAtiva.id];
                          const jaRespondeu = marcada !== undefined;
                          const ehCorreta = opIdx === conteudoAtivo.quiz.corretaIndex;
                          const foiEscolhida = marcada === opIdx;
                          let cls = 'border-slate-200 bg-white text-slate-700 hover:border-[#0070C0]';
                          if (jaRespondeu && ehCorreta) {
                            cls = 'border-emerald-400 bg-emerald-50 text-emerald-900 font-bold';
                          } else if (jaRespondeu && foiEscolhida && !ehCorreta) {
                            cls = 'border-rose-400 bg-rose-50 text-rose-900';
                          }
                          return (
                            <button
                              key={opIdx}
                              type="button"
                              onClick={() =>
                                setQuizRespostas((prev) => ({ ...prev, [aulaAtiva.id]: opIdx }))
                              }
                              className={`w-full text-left rounded-xl border px-3.5 py-2.5 text-xs transition cursor-pointer ${cls}`}
                            >
                              {opcao}
                            </button>
                          );
                        })}
                      </div>
                      {quizRespostas[aulaAtiva.id] !== undefined && (
                        <div
                          className={`rounded-xl p-3 text-xs leading-relaxed ${
                            quizRespostas[aulaAtiva.id] === conteudoAtivo.quiz.corretaIndex
                              ? 'bg-emerald-100/70 text-emerald-950 border border-emerald-200'
                              : 'bg-amber-50 text-amber-950 border border-amber-200'
                          }`}
                        >
                          <strong>
                            {quizRespostas[aulaAtiva.id] === conteudoAtivo.quiz.corretaIndex
                              ? 'Correto! '
                              : 'Atenção: '}
                          </strong>
                          {conteudoAtivo.quiz.explicacao}
                        </div>
                      )}
                    </div>

                    {aulaAtiva.materialUrl && (
                      <a
                        href={aulaAtiva.materialUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-2 rounded-xl border border-slate-200 px-4 py-2.5 text-xs font-bold text-[#0070C0] hover:bg-slate-50"
                      >
                        <ExternalLink className="h-4 w-4" />
                        Baixar Material Complementar da Aula
                      </a>
                    )}
                  </>
                ) : (
                  <p className="text-sm text-slate-500">Selecione uma aula na lista ao lado.</p>
                )}
              </div>

              {/* Lista de Aulas da Trilha */}
              <div className="p-4 space-y-2 bg-slate-50">
                <div className="flex items-center justify-between px-1 pb-1">
                  <p className="text-xs font-extrabold uppercase tracking-wider text-slate-500">
                    Módulos da Trilha ({cursoSelecionado.aulasConcluidas}/{cursoSelecionado.totalAulas})
                  </p>
                  <span className="text-xs font-black text-[#0070C0]">{cursoSelecionado.progresso}%</span>
                </div>
                <div className="h-1.5 w-full rounded-full bg-slate-200 overflow-hidden mb-3">
                  <div
                    className={`h-full transition-all ${cursoSelecionado.progresso === 100 ? 'bg-emerald-500' : 'bg-[#FF6600]'}`}
                    style={{ width: `${cursoSelecionado.progresso}%` }}
                  />
                </div>
                {cursoSelecionado.lessons.map((lesson, idx) => {
                  const ativa = aulaAtiva?.id === lesson.id;
                  return (
                    <button
                      key={lesson.id}
                      type="button"
                      onClick={() => setAulaAtiva(lesson)}
                      className={`w-full flex items-start gap-2.5 rounded-xl border p-3 text-left transition cursor-pointer ${
                        ativa
                          ? 'border-[#0070C0] bg-white shadow-xs'
                          : 'border-slate-200/80 bg-white/70 hover:bg-white'
                      }`}
                    >
                      <span
                        className={`mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full text-[10px] font-bold ${
                          lesson.completed
                            ? 'bg-emerald-500 text-white'
                            : ativa
                              ? 'bg-[#FF6600] text-white'
                              : 'bg-slate-200 text-slate-600'
                        }`}
                      >
                        {lesson.completed ? '✓' : idx + 1}
                      </span>
                      <div className="min-w-0">
                        <p className="text-xs font-bold text-[#081C3A] leading-snug">{lesson.title}</p>
                        <p className="text-[10px] text-slate-500 mt-0.5">{lesson.durationMinutes} min • Guia Prático + Quiz</p>
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default AcademiaPage;
