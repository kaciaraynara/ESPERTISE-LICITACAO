import React from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Crown,
  Lock,
  ArrowRight,
  CheckCircle2,
  Sparkles,
  ShieldCheck,
  FileSearch,
  BarChart3,
  Calculator,
  Scale,
  Building2,
  Receipt,
} from 'lucide-react';
import { FORNECEDOR_ROUTES } from '@/routes';

export interface BlurredModulePreviewProps {
  moduleName?: string;
  requiredFeature?: string;
}

interface ModuleShowcaseMeta {
  planBadge: string;
  planHighlight: string;
  ctaLabel: string;
  secondaryCtaLabel?: string;
  headline: string;
  description: string;
  benefits: string[];
  accent: 'sky' | 'orange' | 'amber';
  kpis: Array<{ label: string; value: string; delta: string }>;
  rows: Array<{ title: string; tag: string; amount: string; status: string }>;
}

const DEFAULT_SHOWCASE: ModuleShowcaseMeta = {
  planBadge: 'Disponível no Plano Avançado • R$ 199,99/mês',
  planHighlight: 'Plano Avançado',
  ctaLabel: 'Desbloquear no Plano Avançado',
  headline: 'Acelere sua operação licitatória com automação completa',
  description:
    'Esta ferramenta automatiza etapas estratégicas da sua participação em licitações públicas. Faça upgrade para liberar o uso completo.',
  benefits: [
    'Automação de ponta a ponta com leitura estruturada e dados oficiais.',
    'Economia de horas por processo com alertas de risco e checklist pronto.',
    'Migração imediata sem perder seus dados, certidões ou histórico.',
  ],
  accent: 'sky',
  kpis: [
    { label: 'Processos Analisados', value: '148', delta: '+24% este mês' },
    { label: 'Economia de Tempo', value: '42h', delta: 'Automação ativa' },
    { label: 'Taxa de Aderência', value: '94%', delta: 'CNAE + Porte' },
    { label: 'Economia Projetada', value: 'R$ 185 mil', delta: 'Margem protegida' },
  ],
  rows: [
    { title: 'Pregão Eletrônico nº 042/2026 — Fornecimento de Equipamentos', tag: 'ALTA ADERÊNCIA', amount: 'R$ 420.000,00', status: 'Pronto para disputa' },
    { title: 'Dispensa Eletrônica nº 118/2026 — Manutenção Preventiva', tag: 'OPORTUNIDADE', amount: 'R$ 58.400,00', status: 'Análise concluída' },
    { title: 'Registro de Preços nº 019/2026 — Materiais Permanentes', tag: 'CARONA SRP', amount: 'R$ 890.000,00', status: 'Ata vigente' },
  ],
};

const MODULE_SHOWCASES: Record<string, ModuleShowcaseMeta> = {
  leitor_editais: {
    planBadge: 'Plano Avançado (4 editais/mês) • Ilimitado no Master',
    planHighlight: 'Avançado ou Master',
    ctaLabel: 'Liberar Leitor de Editais',
    headline: 'Leia editais e Termos de Referência de 150 páginas em segundos',
    description:
      'A IA lê o edital e o Termo de Referência completos, explica cada exigência em português simples, alerta riscos ocultos e já preenche sua proposta automaticamente.',
    benefits: [
      'Resumo didático completo com prazos, habilitação, entregas e penalidades.',
      'Integração 1 clique: leva os dados do Termo de Referência direto para Criar Proposta.',
      '4 leituras profundas/mês no Avançado ou leituras ilimitadas no Plano Master.',
    ],
    accent: 'sky',
    kpis: [
      { label: 'Páginas Processadas', value: '164 págs', delta: 'Edital + TR + Anexos' },
      { label: 'Cláusulas de Risco', value: '3 alertas', delta: 'Revisão sugerida' },
      { label: 'Documentos Exigidos', value: '11 itens', delta: '9 já válidos no cofre' },
      { label: 'Valor Estimado', value: 'R$ 612.800', delta: '14 itens mapeados' },
    ],
    rows: [
      { title: 'Anexo I — Termo de Referência: Prazo de entrega 15 dias úteis', tag: 'TR EXTRAÍDO', amount: 'Item 01 a 14', status: 'Validado' },
      { title: 'Cláusula 9.4 — Atestado de Capacidade Técnica (30% do quantitativo)', tag: 'ATENÇÃO', amount: 'Habilitação', status: 'Compatível' },
      { title: 'Garantia Contratual de 5% e Reajuste pelo IPCA após 12 meses', tag: 'CONTRATO', amount: 'Lei 14.133/21', status: 'Mapeado' },
    ],
  },
  dispensa_eletronica: {
    planBadge: 'Disponível no Plano Avançado • R$ 199,99/mês',
    planHighlight: 'Plano Avançado',
    ctaLabel: 'Liberar Dispensa Eletrônica',
    headline: 'Capture contratações diretas rápidas com menor concorrência',
    description:
      'Monitore dispensas eletrônicas da Lei 14.133/2021 filtradas pelo seu CNAE, salve editais em 1 clique e entre antes dos concorrentes.',
    benefits: [
      'Filtro inteligente de dispensas por valor, estado, município e ramo de atuação.',
      'Salvamento rápido de oportunidades direto para o seu funil de acompanhamento.',
      'Ideal para caixa rápido com menor burocracia documental.',
    ],
    accent: 'sky',
    kpis: [
      { label: 'Dispensas Abertas Hoje', value: '312', delta: 'No seu segmento' },
      { label: 'Teto Atualizado 2026', value: 'R$ 65,4 mil', delta: 'Serviços/Compras' },
      { label: 'Prazo Médio de Envio', value: '3 dias', delta: 'Alerta em tempo real' },
      { label: 'Editais Salvos', value: '18', delta: 'Prontos para cotar' },
    ],
    rows: DEFAULT_SHOWCASE.rows,
  },
  precificacao_estrategica: {
    planBadge: 'Disponível no Plano Avançado • R$ 199,99/mês',
    planHighlight: 'Plano Avançado',
    ctaLabel: 'Liberar Precificação Estratégica',
    headline: 'Calcule seu preço mínimo real e nunca tome prejuízo na disputa',
    description:
      'Monte custos unitários, impostos por regime tributário, frete, BDI e margem líquida exata antes de entrar na sala de lances.',
    benefits: [
      'Simulação de Simples Nacional, Lucro Presumido e Lucro Real com alertas de margem.',
      'Trava de piso mínimo integrada à Sala de Disputa para impedir lances inexequíveis.',
      'Cálculo de BDI alinhado aos parâmetros oficiais do TCU.',
    ],
    accent: 'sky',
    kpis: [
      { label: 'Margem Líquida Alvo', value: '18,4%', delta: 'Acima do piso' },
      { label: 'Carga Tributária', value: '11,2%', delta: 'Simples Anexo IV' },
      { label: 'Piso Inexequível', value: 'R$ 342.100', delta: 'Bloqueio seguro' },
      { label: 'BDI Calculado', value: '24,8%', delta: 'Acórdão 2622/TCU' },
    ],
    rows: DEFAULT_SHOWCASE.rows,
  },
  expertise_fiscal: {
    planBadge: 'Incluso no Plano Master • ou Módulo Extra +R$ 99,99/mês',
    planHighlight: 'Plano Master ou Módulo Fiscal',
    ctaLabel: 'Ativar Módulo Fiscal (+R$ 99,99/mês)',
    secondaryCtaLabel: 'Ir para o Plano Master — Fiscal Incluso',
    headline: 'Proteja sua margem contra retenções indevidas e a Reforma Tributária',
    description:
      'Audite NF-e em 1 clique, gere Declaração de Não Retenção (Anexo IV IN 1.234/12), calcule segregação monofásica e simule o impacto de CBS/IBS (LC 214/2025).',
    benefits: [
      'Auditoria automática de XML/NF-e com detecção de créditos recuperáveis.',
      'Geração pronta da Declaração Anexo IV (IN RFB 1.234/12) e análise INSS/CPRB.',
      'Incluso gratuitamente no Plano Master ou contratável à parte no Básico e Avançado.',
    ],
    accent: 'amber',
    kpis: [
      { label: 'Retenção Evitada (IN 1.234)', value: 'R$ 28.450', delta: 'Anexo IV pronto' },
      { label: 'Créditos Recuperáveis', value: 'R$ 41.900', delta: 'PIS/COFINS Monofásico' },
      { label: 'Impacto CBS + IBS', value: '+2,4%', delta: 'Simulador LC 214/25' },
      { label: 'XMLs Auditados', value: '64 NF-e', delta: 'Conformidade fiscal' },
    ],
    rows: [
      { title: 'NF-e 000.482.190 — Retenção IRRF 4,8% indevida (Simples Nacional)', tag: 'ALERTA FISCAL', amount: 'R$ 4.320,00', status: 'Anexo IV gerado' },
      { title: 'Segregação Monofásica — NCMs 3004 / 8708 identificados', tag: 'CRÉDITO', amount: 'R$ 12.680,00', status: 'Recuperável' },
      { title: 'Reequilíbrio Tributário (Fato do Príncipe — Contrato 045/2026)', tag: 'REFORMA', amount: 'R$ 31.500,00', status: 'Minuta pronta' },
    ],
  },
  engenharia_obras: {
    planBadge: 'Exclusivo Plano Master • R$ 499,99/mês',
    planHighlight: 'Plano Master',
    ctaLabel: 'Fazer Upgrade para o Master',
    headline: 'Orçamentação de obras públicas com SINAPI, SICRO e BDI TCU',
    description:
      'Analise planilhas orçamentárias, composições de custos, encargos sociais, BDI diferenciado e cronograma físico-financeiro de obras e engenharia.',
    benefits: [
      'Conferência automática de BDI e encargos sociais conforme jurisprudência do TCU.',
      'Detecção de sobrepreço, inexequibilidade e itens críticos na curva ABC.',
      'Inclui também Expertise Fiscal, Concorrentes QSA e Gestão Pós-Vitória no Master.',
    ],
    accent: 'orange',
    kpis: [
      { label: 'BDI de Obra (TCU)', value: '24,23%', delta: 'Dentro da faixa' },
      { label: 'Itens Curva ABC', value: '18 itens', delta: '80% do orçamento' },
      { label: 'Base SINAPI/SICRO', value: 'Atualizada', delta: 'Referência vigente' },
      { label: 'Margem de Obra', value: '14,8%', delta: 'Desonerado vs Não' },
    ],
    rows: DEFAULT_SHOWCASE.rows,
  },
  analise_concorrentes: {
    planBadge: 'Exclusivo Plano Master • R$ 499,99/mês',
    planHighlight: 'Plano Master',
    ctaLabel: 'Fazer Upgrade para o Master',
    headline: 'Descubra como seus concorrentes dão lances e identifique cartéis (QSA)',
    description:
      'Mapeie o histórico de vitórias, descontos médios, órgãos preferidos e cruzamento societário (QSA/Anticartel) dos seus concorrentes antes da sessão.',
    benefits: [
      'Raio-X de descontos médios e padrão de lances por CNPJ concorrente.',
      'Malha Fina Societária (QSA) para detectar empresas coligadas no mesmo certame.',
      'Inclui também Expertise Fiscal, Engenharia e Pós-Vitória no Plano Master.',
    ],
    accent: 'orange',
    kpis: [
      { label: 'Concorrentes Mapeados', value: '46 CNPJs', delta: 'No seu segmento' },
      { label: 'Desconto Médio Rival', value: '17,6%', delta: 'Últimos 12 meses' },
      { label: 'Alertas de Vínculo QSA', value: '2 sinais', delta: 'Auditoria Anticartel' },
      { label: 'Contratos Ganhos', value: 'R$ 14,2 M', delta: 'Histórico PNCP' },
    ],
    rows: DEFAULT_SHOWCASE.rows,
  },
  gestao_contratual: {
    planBadge: 'Exclusivo Plano Master • R$ 499,99/mês',
    planHighlight: 'Plano Master',
    ctaLabel: 'Fazer Upgrade para o Master',
    headline: 'Controle contratos ganhos, reajustes, aditivos e garantias sem perder prazos',
    description:
      'Acompanhe saldos de empenho, datas de reajuste pelo IPCA/INPC, pedidos de reequilíbrio econômico-financeiro e vencimento de garantias contratuais.',
    benefits: [
      'Alertas automáticos de reajuste anual, renovação de contrato e vencimento de garantias.',
      'Controle completo de aditivos de prazo/valor e pedidos de repactuação.',
      'Inclui também Expertise Fiscal, Engenharia e Concorrentes QSA no Plano Master.',
    ],
    accent: 'orange',
    kpis: [
      { label: 'Contratos Ativos', value: '12', delta: 'R$ 4,8 M em carteira' },
      { label: 'Reajustes Próximos', value: '3 contratos', delta: 'IPCA acumulado' },
      { label: 'Garantias Vigentes', value: '100%', delta: 'Sem vencimentos' },
      { label: 'Saldo a Empenhar', value: 'R$ 1,92 M', delta: 'Execução em dia' },
    ],
    rows: DEFAULT_SHOWCASE.rows,
  },
};

function resolveShowcaseMeta(requiredFeature?: string): ModuleShowcaseMeta {
  if (!requiredFeature) return DEFAULT_SHOWCASE;
  if (MODULE_SHOWCASES[requiredFeature]) return MODULE_SHOWCASES[requiredFeature];
  if (requiredFeature === 'gestao_garantias') return MODULE_SHOWCASES.gestao_contratual;
  if (requiredFeature.startsWith('expertise_fiscal')) return MODULE_SHOWCASES.expertise_fiscal;
  return DEFAULT_SHOWCASE;
}

function getPreviewIcon(requiredFeature?: string) {
  if (requiredFeature === 'leitor_editais') return FileSearch;
  if (requiredFeature === 'precificacao_estrategica') return Calculator;
  if (requiredFeature?.startsWith('expertise_fiscal')) return Receipt;
  if (requiredFeature === 'engenharia_obras') return Building2;
  if (requiredFeature === 'impugnacao' || requiredFeature === 'recursos' || requiredFeature === 'radar_nulidades') return Scale;
  return BarChart3;
}

export const BlurredModulePreview: React.FC<BlurredModulePreviewProps> = ({
  moduleName = 'Funcionalidade Premium',
  requiredFeature,
}) => {
  const navigate = useNavigate();
  const meta = resolveShowcaseMeta(requiredFeature);
  const PreviewIcon = getPreviewIcon(requiredFeature);

  const badgeColors =
    meta.accent === 'amber'
      ? 'bg-amber-50 border-amber-200 text-amber-800'
      : meta.accent === 'orange'
        ? 'bg-orange-50 border-orange-200 text-[#C2410C]'
        : 'bg-sky-50 border-sky-200 text-sky-800';

  return (
    <div className="relative min-h-[calc(100vh-110px)] w-full overflow-hidden rounded-2xl bg-slate-50">
      {/* CAMADA DE FUNDO BORRADA (100% estrutural/ilustrativa — zero dados reais, imune a DevTools/F12) */}
      <div
        aria-hidden="true"
        className="pointer-events-none select-none blur-[6px] opacity-75 p-6 space-y-6"
      >
        <div className="flex flex-wrap items-center justify-between gap-4 bg-white rounded-2xl p-5 border border-slate-200">
          <div className="flex items-center gap-3">
            <div className="w-11 h-11 rounded-xl bg-[#0A2540] text-white flex items-center justify-center">
              <PreviewIcon className="w-5 h-5" />
            </div>
            <div>
              <p className="text-lg font-black text-slate-900">{moduleName}</p>
              <p className="text-xs text-slate-500">Painel estratégico em tempo real • Dados consolidados</p>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <span className="px-3 py-1.5 rounded-lg bg-slate-100 text-xs font-bold text-slate-600">Filtrar por período</span>
            <span className="px-3 py-1.5 rounded-lg bg-orange-600 text-xs font-bold text-white">Nova Ação</span>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          {meta.kpis.map((kpi) => (
            <div key={kpi.label} className="bg-white rounded-2xl p-5 border border-slate-200 space-y-1.5">
              <p className="text-[11px] font-bold uppercase tracking-wider text-slate-400">{kpi.label}</p>
              <p className="text-2xl font-black text-slate-900">{kpi.value}</p>
              <p className="text-xs font-semibold text-emerald-600">{kpi.delta}</p>
            </div>
          ))}
        </div>

        <div className="bg-white rounded-2xl p-5 border border-slate-200 space-y-3">
          <div className="flex items-center justify-between border-b border-slate-100 pb-3">
            <span className="text-sm font-black text-slate-800">Análises & Registros Recentes</span>
            <span className="text-xs font-semibold text-slate-400">Atualizado agora</span>
          </div>
          {meta.rows.map((row) => (
            <div
              key={row.title}
              className="flex flex-wrap items-center justify-between gap-3 p-3.5 rounded-xl bg-slate-50 border border-slate-100"
            >
              <div className="space-y-1">
                <span className="inline-block px-2 py-0.5 rounded bg-slate-200 text-[10px] font-black text-slate-700">
                  {row.tag}
                </span>
                <p className="text-sm font-bold text-slate-800">{row.title}</p>
              </div>
              <div className="text-right">
                <p className="text-sm font-black text-slate-900">{row.amount}</p>
                <p className="text-xs font-semibold text-emerald-600">{row.status}</p>
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* OVERLAY GLASSMORPHISM CENTRAL DE CONVERSÃO */}
      <div className="absolute inset-0 z-10 flex items-center justify-center p-4 sm:p-6 bg-slate-900/20 backdrop-blur-[2px]">
        <div className="bg-white/95 backdrop-blur-xl rounded-3xl max-w-xl w-full p-6 sm:p-8 shadow-2xl border border-slate-200/90 text-center space-y-5 relative overflow-hidden">
          <div className="absolute -top-20 -right-20 w-44 h-44 bg-orange-500/10 rounded-full blur-3xl pointer-events-none" />
          <div className="absolute -bottom-20 -left-20 w-44 h-44 bg-sky-500/10 rounded-full blur-3xl pointer-events-none" />

          {/* Ícone Coroa + Cadeado */}
          <div className="relative mx-auto w-16 h-16 flex items-center justify-center">
            <div className="w-16 h-16 rounded-2xl bg-gradient-to-tr from-[#0A2540] via-[#133b63] to-[#1e4a74] text-white flex items-center justify-center shadow-lg border border-white/20">
              <Crown className="w-7 h-7 text-amber-400" />
              <span className="absolute -bottom-1 -right-1 w-6 h-6 rounded-full bg-[#EA580C] text-white flex items-center justify-center border-2 border-white shadow">
                <Lock className="w-3 h-3" />
              </span>
            </div>
          </div>

          <div className="space-y-2">
            <div className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full border text-[11px] font-black uppercase tracking-wider ${badgeColors}`}>
              <Sparkles className="w-3.5 h-3.5" />
              {meta.planBadge}
            </div>
            <h1 className="text-xl sm:text-2xl font-black text-slate-900 tracking-tight">
              {moduleName}
            </h1>
            <p className="text-sm font-bold text-slate-700">{meta.headline}</p>
            <p className="text-xs sm:text-sm text-slate-500 leading-relaxed">{meta.description}</p>
          </div>

          {/* Lista de benefícios específicos do módulo */}
          <div className="text-left space-y-2.5 bg-slate-50 rounded-2xl p-4 border border-slate-200/80">
            {meta.benefits.map((benefit) => (
              <div key={benefit} className="flex items-start gap-2.5 text-xs sm:text-sm text-slate-700">
                <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
                <span>{benefit}</span>
              </div>
            ))}
          </div>

          {/* CTAs */}
          <div className="flex flex-col gap-2.5 pt-1">
            <button
              type="button"
              onClick={() => navigate(FORNECEDOR_ROUTES.planos)}
              className="w-full py-3.5 px-5 rounded-xl bg-gradient-to-r from-[#EA580C] to-[#C2410C] hover:from-[#C2410C] hover:to-[#9A3412] text-white font-black text-sm shadow-lg shadow-orange-500/20 transition-all flex items-center justify-center gap-2 cursor-pointer"
            >
              <span>{meta.ctaLabel}</span>
              <ArrowRight className="w-4 h-4" />
            </button>

            {meta.secondaryCtaLabel && (
              <button
                type="button"
                onClick={() => navigate(FORNECEDOR_ROUTES.planos)}
                className="w-full py-3 px-5 rounded-xl bg-[#0A2540] hover:bg-[#133b63] text-white font-bold text-xs sm:text-sm transition-all flex items-center justify-center gap-2 cursor-pointer"
              >
                <ShieldCheck className="w-4 h-4 text-amber-400" />
                <span>{meta.secondaryCtaLabel}</span>
              </button>
            )}

            <button
              type="button"
              onClick={() => navigate(FORNECEDOR_ROUTES.dashboard)}
              className="w-full py-2.5 px-4 rounded-xl text-slate-500 hover:text-slate-800 hover:bg-slate-100 font-semibold text-xs transition-colors cursor-pointer"
            >
              Voltar para o Painel Principal
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};

export default BlurredModulePreview;
