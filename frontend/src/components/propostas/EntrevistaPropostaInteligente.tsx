import React, { useEffect, useMemo, useState } from 'react';
import {
  Sparkles,
  CheckCircle2,
  ChevronRight,
  ChevronDown,
  Store,
  ShieldCheck,
} from 'lucide-react';
import type { Company } from '@/contexts/CompanyContext';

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
  ajuda: string;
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
  prazoEditalDias?: number;
  validadeEditalDias?: number;
  ufOrgao?: string;
  onAplicarPrazoEntrega: (dias: number) => void;
  onAplicarValidade: (dias: number) => void;
  onAplicarFrete: (percentual: number) => void;
  onAplicarEstrategiaPreco: (estrategia: 'teto_95' | 'competitivo' | 'minimo') => void;
  onAbrirFornecedoresPrimeiroItem: () => void;
  onAtualizarResumoCondicoes: (condicoes: string[]) => void;
}

function detectarPerfilCnae(company: Company | null | undefined, objetoEdital: string): {
  segmento: 'TI_SOFTWARE' | 'ENGENHARIA_OBRAS' | 'SERVICOS' | 'COMERCIO_VESTUARIO' | 'COMERCIO_MATERIAIS';
  rotulo: string;
} {
  const cnaeEmpresa = [
    company?.cnaePrincipal,
    ...(company?.cnaesSecundarios || []),
    ...(company?.nicho || []),
  ]
    .filter(Boolean)
    .join(' ')
    .toLowerCase();
  const textoTudo = `${cnaeEmpresa} ${objetoEdital}`.toLowerCase();

  if (/\b(4781|1411|1412|1413|vestu[áa]rio|roupa|camiseta|camisa|cal[çc]a|uniforme|jaleco|fardamento|tecido|poliamida|confec[çc][ãa]o|estamparia|bordado|bota|botina|sapato|tenis|calcado|cal[çc]ado|sandalia|mochila|bone)\b/i.test(textoTudo)) {
    return { segmento: 'COMERCIO_VESTUARIO', rotulo: 'Vestuário, Uniformes & Confecção' };
  }
  if (/\b(62\.|63\.|software|licen[çc]a de uso|saas|nuvem|sistema web|desenvolvimento de site|aplicativo)\b/i.test(textoTudo)) {
    return { segmento: 'TI_SOFTWARE', rotulo: 'Tecnologia & Software' };
  }
  if (/\b(41\.|42\.|43\.|71\.|engenharia|\bobra\b|constru[çc][ãa]o|reforma|pavimenta|predial)\b/i.test(textoTudo)) {
    return { segmento: 'ENGENHARIA_OBRAS', rotulo: 'Engenharia & Obras' };
  }
  if (/\b(limpeza|vigil[âa]ncia|conserva[çc][ãa]o|terceiriza|portaria|consultoria|manuten[çc][ãa]o predial)\b/i.test(textoTudo)) {
    return { segmento: 'SERVICOS', rotulo: 'Prestação de Serviços' };
  }
  return { segmento: 'COMERCIO_MATERIAIS', rotulo: 'Comércio & Fornecimento de Produtos' };
}

export const EntrevistaPropostaInteligente: React.FC<EntrevistaPropostaInteligenteProps> = ({
  company,
  objetoEdital,
  itensDescricoes,
  prazoEditalDias,
  validadeEditalDias,
  ufOrgao,
  onAplicarPrazoEntrega,
  onAplicarValidade,
  onAplicarFrete,
  onAplicarEstrategiaPreco,
  onAbrirFornecedoresPrimeiroItem,
  onAtualizarResumoCondicoes,
}) => {
  const [indiceAtual, setIndiceAtual] = useState<number>(0);
  const [concluida, setConcluida] = useState<boolean>(false);
  const [respostas, setRespostas] = useState<Record<string, { valor: string; rotulo: string }>>({});

  const perfil = useMemo(() => detectarPerfilCnae(company, objetoEdital), [company, objetoEdital]);
  const textoTudo = `${objetoEdital} ${itensDescricoes.join(' ')}`.toLowerCase();
  const temItemFisico =
    perfil.segmento === 'COMERCIO_VESTUARIO' ||
    perfil.segmento === 'COMERCIO_MATERIAIS' ||
    /(camiseta|camisa|cal[çc]a|uniforme|jaleco|tecido|roupa|vestu[áa]rio|confec[çc][ãa]o|estamparia|equipamento|computador|notebook|material|m[oó]vel|kit|aparelho|medicamento|pe[çc]a|impressora|alimento)/i.test(
      textoTudo,
    );

  const ufEmpresa = String((company as any)?.uf || '').toUpperCase();
  const ufDestino = String(ufOrgao || '').toUpperCase();
  const entregaOutroEstado = Boolean(ufEmpresa && ufDestino && ufEmpresa !== ufDestino);
  const prazoEditalValido = prazoEditalDias && prazoEditalDias > 0 ? prazoEditalDias : 15;
  const validadeEditalValida = validadeEditalDias && validadeEditalDias > 0 ? validadeEditalDias : 60;

  const registrarResposta = (
    id: string,
    valor: string,
    rotulo: string,
    acao: () => void,
  ) => {
    acao();
    setRespostas((prev) => {
      const next = { ...prev, [id]: { valor, rotulo } };
      onAtualizarResumoCondicoes(Object.values(next).map((item) => item.rotulo));
      return next;
    });
  };

  // Pré-preenchimento inteligente com base no Edital + Perfil da Empresa
  useEffect(() => {
    const iniciais: Record<string, { valor: string; rotulo: string }> = {};

    if (!temItemFisico && perfil.segmento === 'TI_SOFTWARE') {
      iniciais.freteModo = { valor: 'digital_zero', rotulo: 'Entrega digital / remota · Sem frete' };
      onAplicarFrete(0);
    } else if (entregaOutroEstado) {
      iniciais.freteModo = {
        valor: 'cif_interestadual',
        rotulo: `Entrega para outro estado (${ufEmpresa} → ${ufDestino}) · Frete 6%`,
      };
      onAplicarFrete(6);
    } else {
      iniciais.freteModo = { valor: 'cif_local', rotulo: 'Entrega no mesmo estado · Frete 3%' };
      onAplicarFrete(3);
    }

    iniciais.prazoEntregaDias = {
      valor: String(prazoEditalValido),
      rotulo: `Conforme prazo do edital — até ${prazoEditalValido} dias`,
    };
    onAplicarPrazoEntrega(prazoEditalValido);

    iniciais.validadeDias = {
      valor: String(validadeEditalValida),
      rotulo: `${validadeEditalValida} dias · Padrão aceito no edital`,
    };
    onAplicarValidade(validadeEditalValida);

    setRespostas(iniciais);
    setIndiceAtual(0);
    setConcluida(false);
    onAtualizarResumoCondicoes(Object.values(iniciais).map((item) => item.rotulo));
  }, [objetoEdital, temItemFisico, perfil.segmento, entregaOutroEstado, ufEmpresa, ufDestino, prazoEditalValido, validadeEditalValida]);

  const perguntas: PerguntaInteligente[] = useMemo(() => {
    const isServicoOuObra = perfil.segmento === 'SERVICOS' || perfil.segmento === 'ENGENHARIA_OBRAS';
    const isDigitalPuro = perfil.segmento === 'TI_SOFTWARE' && !temItemFisico;

    return [
      {
        id: 'origemFornecimento',
        titulo: isServicoOuObra
          ? '1. Como sua empresa vai executar este serviço?'
          : '1. Como você vai fornecer os itens deste edital?',
        ajuda: 'Ajuda a definir se você precisa buscar fornecedores ou se já tem produção/estoque próprio.',
        opcoes: isServicoOuObra
          ? [
              {
                valor: 'servico_equipe',
                rotulo: 'Equipe própria da empresa',
                detalhe: 'Execução direta sem depender de terceiros.',
                aplicar: () => undefined,
              },
              {
                valor: 'revenda',
                rotulo: 'Vou comprar materiais de distribuidores',
                detalhe: 'Ativa atalho para cotar fornecedores rapidamente.',
                aplicar: () => undefined,
              },
            ]
          : [
              {
                valor: 'proprio',
                rotulo:
                  perfil.segmento === 'COMERCIO_VESTUARIO'
                    ? 'Produção / estamparia ou estoque próprio'
                    : isDigitalPuro
                      ? 'Sistema / solução própria da empresa'
                      : 'Estoque próprio já disponível',
                detalhe: 'Fornecimento direto sem intermediários.',
                aplicar: () => undefined,
              },
              {
                valor: 'revenda',
                rotulo: 'Vou comprar de fabricante ou distribuidor',
                detalhe: 'Libera atalhos para cotar fornecedores para cada item.',
                aplicar: () => undefined,
              },
            ],
      },
      {
        id: 'freteModo',
        titulo: '2. Como será a entrega ao órgão público?',
        ajuda: 'Na licitação o preço já precisa incluir entrega, descarga e seguro sem custo extra para o órgão.',
        opcoes: [
          ...(isDigitalPuro
            ? [
                {
                  valor: 'digital_zero',
                  rotulo: 'Entrega digital / remota · Sem frete',
                  detalhe: 'Zera o custo de frete automaticamente.',
                  aplicar: () => onAplicarFrete(0),
                },
              ]
            : []),
          {
            valor: 'cif_local',
            rotulo: 'Entrega no mesmo estado · Frete 3%',
            detalhe: 'Inclui 3% para entrega local sem reduzir seu lucro.',
            aplicar: () => onAplicarFrete(3),
          },
          {
            valor: 'cif_interestadual',
            rotulo: ufEmpresa && ufDestino && ufEmpresa !== ufDestino
              ? `Entrega para outro estado (${ufEmpresa} → ${ufDestino}) · Frete 6%`
              : 'Entrega para outro estado · Frete 6%',
            detalhe: 'Protege seu lucro contra frete interestadual e seguro.',
            aplicar: () => onAplicarFrete(6),
          },
        ],
      },
      {
        id: 'prazoEntregaDias',
        titulo: '3. Qual prazo de entrega ou início constará na proposta?',
        ajuda: 'Já preenchemos com base no edital para evitar multa ou desclassificação.',
        opcoes: [
          {
            valor: String(prazoEditalValido),
            rotulo: `Conforme prazo do edital — até ${prazoEditalValido} dias`,
            detalhe: 'Recomendado: segue exatamente a regra do edital.',
            aplicar: () => onAplicarPrazoEntrega(prazoEditalValido),
          },
          ...(prazoEditalValido !== 15
            ? [
                {
                  valor: '15',
                  rotulo: 'Prazo ágil — até 15 dias corridos',
                  detalhe: 'Bom quando você já tem pronta entrega.',
                  aplicar: () => onAplicarPrazoEntrega(15),
                },
              ]
            : []),
          ...(prazoEditalValido !== 30
            ? [
                {
                  valor: '30',
                  rotulo: 'Sob encomenda — até 30 dias corridos',
                  detalhe: 'Mais segurança para produção ou pedido sob demanda.',
                  aplicar: () => onAplicarPrazoEntrega(30),
                },
              ]
            : []),
        ],
      },
      {
        id: 'garantiaTexto',
        titulo: '4. Qual garantia será informada na proposta?',
        ajuda: 'Garantia explícita na proposta evita questionamentos do pregoeiro.',
        opcoes:
          perfil.segmento === 'ENGENHARIA_OBRAS'
            ? [
                {
                  valor: 'garantia_eng_5anos',
                  rotulo: 'Garantia legal de 5 anos para obras/reformas',
                  detalhe: 'Padrão exigido para engenharia e construção.',
                  aplicar: () => undefined,
                },
                {
                  valor: 'garantia_eng_12m',
                  rotulo: 'Garantia de 12 meses para manutenção',
                  detalhe: 'Adequada para serviços preventivos e corretivos.',
                  aplicar: () => undefined,
                },
              ]
            : isDigitalPuro
              ? [
                  {
                    valor: 'garantia_ti_12m',
                    rotulo: 'Garantia de 12 meses + Suporte Técnico',
                    detalhe: 'Padrão recomendado para sistemas e licenças.',
                    aplicar: () => undefined,
                  },
                ]
              : [
                  {
                    valor: 'garantia_12m',
                    rotulo:
                      perfil.segmento === 'COMERCIO_VESTUARIO'
                        ? 'Garantia de 12 meses contra defeitos de costura, tecido ou estampa'
                        : 'Garantia de 12 meses contra defeitos de fabricação',
                    detalhe: 'Troca garantida sem custo adicional para o órgão.',
                    aplicar: () => undefined,
                  },
                  {
                    valor: 'garantia_90d',
                    rotulo: 'Garantia legal de 90 dias',
                    detalhe: 'Comum para itens de consumo imediato.',
                    aplicar: () => undefined,
                  },
                ],
      },
      {
        id: 'validadeDias',
        titulo: '5. Validade da proposta',
        ajuda: 'O padrão oficial das licitações é de 60 dias corridos.',
        opcoes: [
          {
            valor: String(validadeEditalValida),
            rotulo: `${validadeEditalValida} dias · Padrão aceito no edital`,
            detalhe: 'Evita desclassificação por validade insuficiente.',
            aplicar: () => onAplicarValidade(validadeEditalValida),
          },
          ...(validadeEditalValida !== 90
            ? [
                {
                  valor: '90',
                  rotulo: '90 dias · Segurança ampliada',
                  detalhe: 'Útil em licitações com análise de amostra mais longa.',
                  aplicar: () => onAplicarValidade(90),
                },
              ]
            : []),
        ],
      },
      {
        id: 'estrategiaPreco',
        titulo: '6. Estratégia de preço para a proposta inicial',
        ajuda: 'Você pode começar com margem de segurança e reduzir na sala de lances.',
        opcoes: [
          {
            valor: 'teto_95',
            rotulo: 'Margem de folga — 5% abaixo do valor do edital',
            detalhe: 'Mantém espaço máximo para negociar nos lances.',
            aplicar: () => onAplicarEstrategiaPreco('teto_95'),
          },
          {
            valor: 'competitivo',
            rotulo: 'Equilibrada — 12% a 20% de lucro líquido',
            detalhe: 'Equilíbrio entre preço competitivo e bom lucro.',
            aplicar: () => onAplicarEstrategiaPreco('competitivo'),
          },
          {
            valor: 'minimo',
            rotulo: 'Agressiva — foco em vencer com margem mínima segura',
            detalhe: 'Para disputas muito acirradas sem ter prejuízo.',
            aplicar: () => onAplicarEstrategiaPreco('minimo'),
          },
        ],
      },
    ];
  }, [
    perfil.segmento,
    temItemFisico,
    ufEmpresa,
    ufDestino,
    prazoEditalValido,
    validadeEditalValida,
    onAplicarFrete,
    onAplicarPrazoEntrega,
    onAplicarValidade,
    onAplicarEstrategiaPreco,
  ]);

  const totalPerguntas = perguntas.length;
  const passoSeguro = Math.min(indiceAtual, Math.max(0, totalPerguntas - 1));
  const perguntaAtual = perguntas[passoSeguro];
  const respondidasCount = concluida ? totalPerguntas : Math.min(totalPerguntas, Math.max(passoSeguro, Object.keys(respostas).length));
  const progressoPct = Math.round(((concluida ? totalPerguntas : passoSeguro) / Math.max(1, totalPerguntas)) * 100);
  const selecionouRevenda = respostas.origemFornecimento?.valor === 'revenda';

  const escolherOpcaoWizard = (id: string, valor: string, rotulo: string, acao: () => void) => {
    registrarResposta(id, valor, rotulo, acao);
    if (passoSeguro + 1 < totalPerguntas) {
      setIndiceAtual(passoSeguro + 1);
    } else {
      setConcluida(true);
    }
  };

  return (
    <div className="bg-white border border-slate-200 rounded-2xl shadow-xs overflow-hidden">
      <div className="px-6 py-4 bg-gradient-to-r from-[#0B192C] to-[#162C4A] text-white flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex items-start gap-3">
          <div className="w-9 h-9 rounded-xl bg-white/10 flex items-center justify-center shrink-0 mt-0.5">
            <Sparkles className="w-5 h-5 text-[#F97316]" />
          </div>
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-[10px] font-extrabold uppercase tracking-wider px-2 py-0.5 rounded-full bg-[#F97316]/20 text-orange-300 border border-orange-400/30">
                {perfil.rotulo}
              </span>
              <span className="text-[11px] font-bold text-emerald-300">
                {concluida ? 'Todas respondidas · 100%' : `Pergunta ${passoSeguro + 1} de ${totalPerguntas}`}
              </span>
            </div>
            <h2 className="text-sm sm:text-base font-bold mt-1 text-white">
              {concluida ? 'Configuração da Proposta Concluída' : 'Assistente Rápido da Proposta'}
            </h2>
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          {!concluida ? (
            <button
              type="button"
              onClick={() => setConcluida(true)}
              className="px-3 py-1.5 rounded-lg bg-white/10 hover:bg-white/20 text-xs font-bold text-slate-200 transition cursor-pointer"
            >
              Usar padrão automático
            </button>
          ) : (
            <button
              type="button"
              onClick={() => {
                setConcluida(false);
                setIndiceAtual(0);
              }}
              className="px-3 py-1.5 rounded-lg bg-white/10 hover:bg-white/20 text-xs font-bold text-white transition cursor-pointer inline-flex items-center gap-1"
            >
              <span>Alterar respostas</span>
              <ChevronDown className="w-3.5 h-3.5" />
            </button>
          )}
        </div>
      </div>

      <div className="h-1.5 bg-slate-100 w-full">
        <div
          className="h-full bg-[#F97316] transition-all duration-300"
          style={{ width: `${progressoPct}%` }}
        />
      </div>

      {!concluida && perguntaAtual ? (
        <div className="p-6 space-y-4">
          <div className="flex items-start justify-between gap-3">
            <div>
              <h3 className="text-sm sm:text-base font-extrabold text-[#0B192C]">
                {perguntaAtual.titulo}
              </h3>
              <p className="text-xs text-slate-500 mt-1">{perguntaAtual.ajuda}</p>
            </div>
            {passoSeguro > 0 && (
              <button
                type="button"
                onClick={() => setIndiceAtual(passoSeguro - 1)}
                className="px-3 py-1.5 rounded-lg border border-slate-200 text-xs font-bold text-slate-600 hover:bg-slate-50 shrink-0 cursor-pointer"
              >
                ← Voltar
              </button>
            )}
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
            {perguntaAtual.opcoes.map((op) => {
              const ativa = respostas[perguntaAtual.id]?.valor === op.valor;
              return (
                <button
                  key={op.valor}
                  type="button"
                  onClick={() => escolherOpcaoWizard(perguntaAtual.id, op.valor, op.rotulo, op.aplicar)}
                  className={`text-left rounded-xl border p-4 transition-all cursor-pointer ${
                    ativa
                      ? 'border-[#0B192C] bg-[#0B192C] text-white shadow-sm'
                      : 'border-slate-200 bg-slate-50/60 text-[#0B192C] hover:border-[#F97316] hover:bg-orange-50/40'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-bold">{op.rotulo}</span>
                    <ChevronRight className={`w-4 h-4 shrink-0 ${ativa ? 'text-[#F97316]' : 'text-slate-400'}`} />
                  </div>
                  <p className={`text-[11px] mt-1.5 ${ativa ? 'text-slate-200' : 'text-slate-500'}`}>
                    {op.detalhe}
                  </p>
                </button>
              );
            })}
          </div>
        </div>
      ) : (
        <div className="p-5 space-y-3 bg-emerald-50/30">
          <div className="flex items-center gap-2 text-xs font-bold text-emerald-900">
            <ShieldCheck className="w-4 h-4 text-emerald-600 shrink-0" />
            <span>Respostas aplicadas na sua proposta ({respondidasCount} de {totalPerguntas}):</span>
          </div>
          <div className="flex flex-wrap gap-2">
            {perguntas.map((pItem, idx) => {
              const r = respostas[pItem.id];
              return (
                <button
                  key={pItem.id}
                  type="button"
                  onClick={() => {
                    setConcluida(false);
                    setIndiceAtual(idx);
                  }}
                  className="inline-flex items-center gap-1.5 rounded-full border border-emerald-200 bg-white px-3 py-1 text-[11px] font-semibold text-slate-700 hover:border-[#F97316] transition cursor-pointer"
                  title="Clique para alterar esta resposta"
                >
                  <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                  <span>{r ? r.rotulo : 'Padrão automático'}</span>
                </button>
              );
            })}
          </div>

          {selecionouRevenda && (
            <div className="rounded-xl border border-blue-200 bg-blue-50/70 p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="flex items-start gap-2">
                <Store className="w-4 h-4 text-[#0070C0] shrink-0 mt-0.5" />
                <p className="text-xs text-slate-700">
                  Use o botão <strong>Cotar</strong> em cada item da planilha abaixo para pesquisar distribuidores e pedir orçamento.
                </p>
              </div>
              <button
                type="button"
                onClick={onAbrirFornecedoresPrimeiroItem}
                className="px-3 py-1.5 rounded-lg bg-[#0070C0] hover:bg-blue-700 text-white text-xs font-bold shrink-0 cursor-pointer"
              >
                Ver Fornecedores do 1º Item
              </button>
            </div>
          )}
        </div>
      )}
    </div>
  );
};

export default EntrevistaPropostaInteligente;
