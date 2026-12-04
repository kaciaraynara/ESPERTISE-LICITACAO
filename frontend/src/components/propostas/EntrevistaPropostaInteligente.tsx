import React, { useMemo, useState } from 'react';
import {
  Sparkles,
  CheckCircle2,
  ChevronRight,
  ChevronDown,
  ChevronUp,
  Store,
  ShieldCheck,
} from 'lucide-react';
import type { Company } from '@/contexts/CompanyContext';
import { InfoTooltip } from '@/components/common/InfoTooltip';

export interface RespostasEntrevistaProposta {
  origemFornecimento?: 'proprio' | 'revenda' | 'servico_equipe';
  prazoEntregaDias?: number;
  validadeDias?: number;
  freteModo?: 'digital_zero' | 'cif_local' | 'cif_interestadual';
  garantiaTexto?: string;
  estrategiaPreco?: 'teto_95' | 'competitivo' | 'minimo';
}

interface PerguntaInteligente {
  id: keyof RespostasEntrevistaProposta;
  titulo: string;
  porqueExige: string;
  opcoes: Array<{
    valor: string;
    rotulo: string;
    detalhe: string;
    aplicar: () => void;
  }>;
}

interface EntrevistaPropostaInteligenteProps {
  company: Company | null | undefined;
  objetoEdital: string;
  itensDescricoes: string[];
  onAplicarPrazoEntrega: (dias: number) => void;
  onAplicarValidade: (dias: number) => void;
  onAplicarFrete: (percentual: number) => void;
  onAplicarEstrategiaPreco: (estrategia: 'teto_95' | 'competitivo' | 'minimo') => void;
  onAbrirFornecedoresPrimeiroItem: () => void;
  onAtualizarResumoCondicoes: (condicoes: string[]) => void;
}

function detectarPerfilCnae(company: Company | null | undefined, objetoEdital: string): {
  segmento: 'TI_SOFTWARE' | 'ENGENHARIA_OBRAS' | 'SERVICOS' | 'COMERCIO_MATERIAIS';
  rotulo: string;
} {
  const cnaeTexto = [
    company?.cnaePrincipal,
    ...(company?.cnaesSecundarios || []),
    ...(company?.nicho || []),
    objetoEdital,
  ]
    .filter(Boolean)
    .join(' ')
    .toLowerCase();

  if (/\b(62\.|63\.|software|licen[çc]a|inform[aá]tica|ti\b|saas|nuvem|biometr|sistema|computador|desenvolvimento)\b/i.test(cnaeTexto)) {
    return { segmento: 'TI_SOFTWARE', rotulo: 'Tecnologia, Software & Equipamentos de TI' };
  }
  if (/\b(41\.|42\.|43\.|71\.|engenharia|obra|constru[çc][ãa]o|reforma|pavimenta|predial)\b/i.test(cnaeTexto)) {
    return { segmento: 'ENGENHARIA_OBRAS', rotulo: 'Engenharia, Obras & Manutenção Predial' };
  }
  if (/\b(servi[çc]o|manuten[çc][ãa]o|consultoria|treinamento|limpeza|vigil[âa]ncia|loca[çc][ãa]o|terceiriza)\b/i.test(cnaeTexto)) {
    return { segmento: 'SERVICOS', rotulo: 'Prestação de Serviços Especializados' };
  }
  return { segmento: 'COMERCIO_MATERIAIS', rotulo: 'Comércio, Materiais & Equipamentos' };
}

export const EntrevistaPropostaInteligente: React.FC<EntrevistaPropostaInteligenteProps> = ({
  company,
  objetoEdital,
  itensDescricoes,
  onAplicarPrazoEntrega,
  onAplicarValidade,
  onAplicarFrete,
  onAplicarEstrategiaPreco,
  onAbrirFornecedoresPrimeiroItem,
  onAtualizarResumoCondicoes,
}) => {
  const [expandida, setExpandida] = useState(true);
  const [respostas, setRespostas] = useState<Record<string, { valor: string; rotulo: string }>>({});

  const perfil = useMemo(() => detectarPerfilCnae(company, objetoEdital), [company, objetoEdital]);
  const textoTudo = `${objetoEdital} ${itensDescricoes.join(' ')}`.toLowerCase();
  const temItemFisico = /\b(leitor|dispositivo|equipamento|computador|notebook|material|m[oó]vel|kit|aparelho|medicamento|pe[çc]a|impressora)\b/i.test(
    textoTudo,
  );

  const registrarResposta = (
    id: string,
    valor: string,
    rotulo: string,
    acao: () => void,
  ) => {
    acao();
    setRespostas((prev) => {
      const next = { ...prev, [id]: { valor, rotulo } };
      const condicoes = Object.values(next).map((item) => item.rotulo);
      onAtualizarResumoCondicoes(condicoes);
      return next;
    });
  };

  const perguntas: PerguntaInteligente[] = useMemo(() => {
    const lista: PerguntaInteligente[] = [
      {
        id: 'origemFornecimento',
        titulo:
          perfil.segmento === 'SERVICOS' || perfil.segmento === 'ENGENHARIA_OBRAS'
            ? '1. Como sua empresa vai executar este contrato?'
            : '1. Como sua empresa vai fornecer os itens deste edital?',
        porqueExige:
          'Define se você precisa cotar distribuidores/revenda autorizada (ou Carta de Solidariedade) antes de fechar o custo direto.',
        opcoes:
          perfil.segmento === 'SERVICOS' || perfil.segmento === 'ENGENHARIA_OBRAS'
            ? [
                {
                  valor: 'servico_equipe',
                  rotulo: 'Equipe própria já estruturada',
                  detalhe: 'Execução direta sem depender de terceiros.',
                  aplicar: () => undefined,
                },
                {
                  valor: 'revenda',
                  rotulo: 'Vou comprar peças/insumos de distribuidores',
                  detalhe: 'Ativa o atalho de cotação B2B para os itens do edital.',
                  aplicar: () => undefined,
                },
              ]
            : [
                {
                  valor: 'revenda',
                  rotulo: 'Sou revendedor / vou comprar de distribuidor oficial',
                  detalhe: 'Ativa atalhos de credenciamento de revenda e cotação rápida.',
                  aplicar: () => undefined,
                },
                {
                  valor: 'proprio',
                  rotulo: 'Produto/software próprio ou estoque já disponível',
                  detalhe: 'Fornecimento direto sem intermediários.',
                  aplicar: () => undefined,
                },
              ],
      },
      {
        id: 'freteModo',
        titulo: '2. Como será a entrega / logística para o órgão público?',
        porqueExige:
          'Em licitações públicas o preço ofertado já deve incluir frete, seguro e descarga (CIF). Isso evita prejuízo oculto na entrega.',
        opcoes: [
          {
            valor: 'digital_zero',
            rotulo: 'Entrega digital / licença / serviço remoto (Frete 0%)',
            detalhe: 'Zera o frete automaticamente no cálculo do preço.',
            aplicar: () => onAplicarFrete(0),
          },
          {
            valor: 'cif_local',
            rotulo: 'Entrega física no mesmo estado (Frete 3%)',
            detalhe: 'Inclui 3% de logística sobre o custo direto.',
            aplicar: () => onAplicarFrete(3),
          },
          {
            valor: 'cif_interestadual',
            rotulo: 'Entrega física em outro estado (Frete 6%)',
            detalhe: 'Protege sua margem contra frete interestadual e seguro.',
            aplicar: () => onAplicarFrete(6),
          },
        ],
      },
      {
        id: 'prazoEntregaDias',
        titulo: '3. Qual prazo seguro de entrega ou início você consegue cumprir?',
        porqueExige:
          'Atrasar a entrega gera multa contratual (Art. 156 da Lei 14.133). Escolha um prazo realista que atenda ao edital.',
        opcoes: [
          {
            valor: '5',
            rotulo: 'Entrega rápida — até 5 dias úteis',
            detalhe: 'Ideal para licenças digitais ou pronta entrega.',
            aplicar: () => onAplicarPrazoEntrega(5),
          },
          {
            valor: '15',
            rotulo: 'Prazo padrão — até 15 dias corridos',
            detalhe: 'Padrão aceito na maioria dos pregões e dispensas.',
            aplicar: () => onAplicarPrazoEntrega(15),
          },
          {
            valor: '30',
            rotulo: 'Sob encomenda / implantação — até 30 dias',
            detalhe: 'Recomendado para equipamentos sob pedido ou obras.',
            aplicar: () => onAplicarPrazoEntrega(30),
          },
        ],
      },
      {
        id: 'garantiaTexto',
        titulo:
          perfil.segmento === 'TI_SOFTWARE'
            ? '4. Qual garantia e suporte técnico você incluirá na proposta?'
            : perfil.segmento === 'ENGENHARIA_OBRAS'
              ? '4. Qual garantia técnica e responsabilidade constará na proposta?'
              : '4. Qual garantia será ofertada aos produtos/serviços?',
        porqueExige:
          'Deixar a garantia explícita na proposta comercial evita desclassificação técnica e passa segurança ao pregoeiro.',
        opcoes:
          perfil.segmento === 'TI_SOFTWARE'
            ? [
                {
                  valor: 'garantia_ti_12m',
                  rotulo: 'Garantia 12 meses + Suporte Técnico Remoto',
                  detalhe: 'Padrão ouro para softwares, licenças e equipamentos de TI.',
                  aplicar: () => undefined,
                },
                {
                  valor: 'garantia_ti_onsite',
                  rotulo: 'Garantia 12 meses + Instalação e Treinamento',
                  detalhe: 'Recomendado quando o edital exige implantação no órgão.',
                  aplicar: () => undefined,
                },
              ]
            : perfil.segmento === 'ENGENHARIA_OBRAS'
              ? [
                  {
                    valor: 'garantia_eng_5anos',
                    rotulo: 'Garantia legal de 5 anos (Art. 618 CC) + ART/RRT',
                    detalhe: 'Obrigatória para obras e serviços de engenharia.',
                    aplicar: () => undefined,
                  },
                  {
                    valor: 'garantia_eng_12m',
                    rotulo: 'Garantia 12 meses para serviços de manutenção',
                    detalhe: 'Adequada para manutenção preventiva/corretiva.',
                    aplicar: () => undefined,
                  },
                ]
              : [
                  {
                    valor: 'garantia_12m',
                    rotulo: 'Garantia de 12 meses contra defeitos de fabricação',
                    detalhe: 'Cobre troca sem custo para o órgão público.',
                    aplicar: () => undefined,
                  },
                  {
                    valor: 'garantia_90d',
                    rotulo: 'Garantia legal de 90 dias (CDC)',
                    detalhe: 'Comum para materiais de consumo e serviços pontuais.',
                    aplicar: () => undefined,
                  },
                ],
      },
      {
        id: 'validadeDias',
        titulo: '5. Por quantos dias sua proposta ficará válida?',
        porqueExige:
          'A Lei 14.133/2021 adota 60 dias como padrão mínimo. Propostas com validade inferior ao edital podem ser desclassificadas.',
        opcoes: [
          {
            valor: '60',
            rotulo: '60 dias (Padrão Lei 14.133/2021)',
            detalhe: 'Aceito na grande maioria das licitações.',
            aplicar: () => onAplicarValidade(60),
          },
          {
            valor: '90',
            rotulo: '90 dias (Segurança ampliada)',
            detalhe: 'Ideal para órgãos estaduais/federais com tramitação longa.',
            aplicar: () => onAplicarValidade(90),
          },
        ],
      },
      {
        id: 'estrategiaPreco',
        titulo: '6. Qual estratégia de preço inicial você prefere aplicar agora?',
        porqueExige:
          'Na proposta inicial você não precisa dar seu menor preço — deixe folga para a etapa de lances sem abrir mão do seu lucro.',
        opcoes: [
          {
            valor: 'teto_95',
            rotulo: 'Estratégica — 5% abaixo do Teto do Edital',
            detalhe: 'Mantém máxima gordura para negociar na sala de lances.',
            aplicar: () => onAplicarEstrategiaPreco('teto_95'),
          },
          {
            valor: 'competitivo',
            rotulo: 'Competitiva — 20% de Lucro Líquido Real',
            detalhe: 'Equilíbrio ideal entre preço forte e lucro protegido.',
            aplicar: () => onAplicarEstrategiaPreco('competitivo'),
          },
          {
            valor: 'minimo',
            rotulo: 'Agressiva — 10% de Margem Mínima Segura',
            detalhe: 'Para disputas acirradas sem risco de prejuízo.',
            aplicar: () => onAplicarEstrategiaPreco('minimo'),
          },
        ],
      },
    ];

    // Ajusta ordem sugerida se for físico vs digital
    if (!temItemFisico && perfil.segmento === 'TI_SOFTWARE') {
      return lista;
    }
    return lista;
  }, [
    perfil.segmento,
    temItemFisico,
    onAplicarFrete,
    onAplicarPrazoEntrega,
    onAplicarValidade,
    onAplicarEstrategiaPreco,
  ]);

  const totalRespondidas = Object.keys(respostas).length;
  const totalPerguntas = perguntas.length;
  const progressoPct = Math.round((totalRespondidas / totalPerguntas) * 100);
  const selecionouRevenda = respostas.origemFornecimento?.valor === 'revenda';

  return (
    <div className="bg-white border border-slate-200 rounded-2xl shadow-xs overflow-hidden">
      <button
        type="button"
        onClick={() => setExpandida((prev) => !prev)}
        className="w-full px-6 py-4 bg-gradient-to-r from-[#0B192C] to-[#162C4A] text-white flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-left cursor-pointer"
      >
        <div className="flex items-start gap-3">
          <div className="w-9 h-9 rounded-xl bg-white/10 flex items-center justify-center shrink-0 mt-0.5">
            <Sparkles className="w-5 h-5 text-[#F97316]" />
          </div>
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-[10px] font-extrabold uppercase tracking-wider px-2 py-0.5 rounded-full bg-[#F97316]/20 text-orange-300 border border-orange-400/30">
                Consultor Especialista · {perfil.rotulo}
              </span>
              <span className="text-[11px] font-bold text-emerald-300">
                {totalRespondidas} de {totalPerguntas} respondidas ({progressoPct}%)
              </span>
            </div>
            <h2 className="text-sm sm:text-base font-bold mt-1">
              Entrevista Guiada Inteligente para sua Proposta
            </h2>
            <p className="text-xs text-slate-300 mt-0.5">
              Responda clicando nas opções abaixo — a Expertise adapta prazo, frete, garantias e preço especificamente para o CNAE de{' '}
              <strong className="text-white">{company?.razaoSocial || 'sua empresa'}</strong>.
            </p>
          </div>
        </div>
        <div className="flex items-center gap-2 shrink-0 self-end sm:self-center">
          <span className="text-xs font-bold text-slate-200">
            {expandida ? 'Recolher' : 'Abrir perguntas'}
          </span>
          {expandida ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
        </div>
      </button>

      {/* Barra de progresso */}
      <div className="h-1.5 bg-slate-100 w-full">
        <div
          className="h-full bg-[#F97316] transition-all duration-300"
          style={{ width: `${progressoPct}%` }}
        />
      </div>

      {expandida && (
        <div className="p-6 space-y-5">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {perguntas.map((pergunta) => {
              const escolhida = respostas[pergunta.id];
              return (
                <div
                  key={pergunta.id}
                  className={`rounded-xl border p-4 transition-all ${
                    escolhida
                      ? 'border-emerald-200 bg-emerald-50/30'
                      : 'border-slate-200 bg-slate-50/50'
                  }`}
                >
                  <div className="flex items-start justify-between gap-2 mb-2.5">
                    <h3 className="text-xs font-extrabold text-[#0B192C] leading-snug">
                      {pergunta.titulo}
                    </h3>
                    <div className="flex items-center gap-1 shrink-0">
                      <InfoTooltip text={pergunta.porqueExige} />
                      {escolhida && <CheckCircle2 className="w-4 h-4 text-emerald-600" />}
                    </div>
                  </div>
                  <p className="text-[11px] text-slate-500 mb-3 leading-relaxed">
                    {pergunta.porqueExige}
                  </p>
                  <div className="space-y-2">
                    {pergunta.opcoes.map((op) => {
                      const ativa = escolhida?.valor === op.valor;
                      return (
                        <button
                          key={op.valor}
                          type="button"
                          onClick={() =>
                            registrarResposta(pergunta.id, op.valor, op.rotulo, op.aplicar)
                          }
                          className={`w-full text-left rounded-xl border px-3 py-2.5 transition-all cursor-pointer ${
                            ativa
                              ? 'border-[#0B192C] bg-[#0B192C] text-white shadow-xs'
                              : 'border-slate-200 bg-white text-[#0B192C] hover:border-[#F97316] hover:bg-orange-50/30'
                          }`}
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-xs font-bold">{op.rotulo}</span>
                            <ChevronRight
                              className={`w-3.5 h-3.5 shrink-0 ${
                                ativa ? 'text-[#F97316]' : 'text-slate-400'
                              }`}
                            />
                          </div>
                          <p
                            className={`text-[11px] mt-0.5 ${
                              ativa ? 'text-slate-200' : 'text-slate-500'
                            }`}
                          >
                            {op.detalhe}
                          </p>
                        </button>
                      );
                    })}
                  </div>
                </div>
              );
            })}
          </div>

          {selecionouRevenda && (
            <div className="rounded-xl border border-blue-200 bg-blue-50/70 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="flex items-start gap-2.5">
                <Store className="w-5 h-5 text-[#0070C0] shrink-0 mt-0.5" />
                <div>
                  <p className="text-xs font-extrabold text-[#0B192C]">
                    Atalho de Revendedor Ativado — Sem Burocracia!
                  </p>
                  <p className="text-[11px] text-slate-700 mt-0.5">
                    Em cada item da tabela abaixo, clique no botão <strong>Cotar / Revenda</strong> para acessar diretamente os distribuidores oficiais, links de credenciamento com CNPJ e mensagem pronta de orçamento.
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={onAbrirFornecedoresPrimeiroItem}
                className="px-3.5 py-2 rounded-xl bg-[#0070C0] hover:bg-blue-700 text-white text-xs font-bold shrink-0 cursor-pointer transition"
              >
                Ver Fornecedores do 1º Item
              </button>
            </div>
          )}

          {totalRespondidas === totalPerguntas && (
            <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-3.5 flex items-center gap-2.5 text-emerald-900 text-xs font-bold">
              <ShieldCheck className="w-5 h-5 text-emerald-600 shrink-0" />
              Entrevista concluída! Todas as condições foram aplicadas automaticamente na sua proposta e na planilha de preços abaixo.
            </div>
          )}
        </div>
      )}
    </div>
  );
};

export default EntrevistaPropostaInteligente;
