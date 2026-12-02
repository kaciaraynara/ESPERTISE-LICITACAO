export type FormatoLicitacao = 'REMOTO' | 'HIBRIDO' | 'PRESENCIAL';

export interface ClassificacaoFormato {
  tipo: FormatoLicitacao;
  label: string;
  detalhe: string;
  badgeClass: string;
  validadoPorEdital: boolean;
}

const REGEX_EXECUCAO_LOCAL =
  /\b(obra|obras|reforma|constru[çc][ãa]o|pavimenta[çc][ãa]o|recapeamento|drenagem|terraplenagem|engenharia\s+cl[ií]nica|manuten[çc][ãa]o\s+(?:predial|preventiva|corretiva|de\s+equipamentos?|hospitalar|veicular|frota)|limpeza|conserva[çc][ãa]o|vigil[âa]ncia|portaria|jardinagem|copeiragem|apoio\s+administrativo|m[ãa]o\s+de\s+obra|instala[çc][ãa]o\s+local|transporte\s+escolar|loca[çc][ãa]o\s+com\s+(?:motorista|operador)|hospitalar|policl[ií]nica|creche|escola|ponte|pr[ée]dio)\b/i;

/**
 * Classificador autoritativo de formato da licitação / dispensa (Lei nº 14.133/2021, Art. 17, § 2º).
 * Prioriza sempre a leitura real dos anexos do edital (extractedSpecs.disputaEExecucao).
 * Quando o edital ainda não foi lido em profundidade, classifica com base na modalidade oficial,
 * regra legal da disputa eletrônica e natureza do objeto — nunca retornando "Não especificado".
 */
export function classificarFormatoLicitacao(item: any): ClassificacaoFormato {
  const specsDisputa = item?.extractedSpecs?.disputaEExecucao || item?.disputaEExecucao;
  const mod = String(item?.modalidade ?? item?.modality ?? '').trim();
  const obj = String(item?.objeto ?? item?.object ?? '').trim();

  // 1. Prioridade máxima: classificação confirmada pela leitura real dos PDFs do edital
  if (specsDisputa) {
    if (specsDisputa.disputaRemota === false) {
      return {
        tipo: 'PRESENCIAL',
        label: 'Presencial',
        detalhe: 'Sessão presencial confirmada na leitura do edital.',
        badgeClass: 'bg-rose-50 text-rose-700 border border-rose-200',
        validadoPorEdital: true,
      };
    }
    if (
      specsDisputa.execucaoOuEntrega === 'HYBRID_OR_DELIVERY' ||
      specsDisputa.execucaoOuEntrega === 'PRESENTIAL'
    ) {
      return {
        tipo: 'HIBRIDO',
        label: 'Híbrido · Disputa Online + Local',
        detalhe: 'Disputa eletrônica online com execução/entrega presencial confirmada no edital.',
        badgeClass: 'bg-blue-50 text-blue-700 border border-blue-200',
        validadoPorEdital: true,
      };
    }
    if (specsDisputa.disputaRemota === true && specsDisputa.execucaoOuEntrega === 'REMOTE') {
      return {
        tipo: 'REMOTO',
        label: 'Remoto · Eletrônico',
        detalhe: 'Disputa e entrega/execução 100% remotas confirmadas no edital.',
        badgeClass: 'bg-emerald-50 text-emerald-700 border border-emerald-200',
        validadoPorEdital: true,
      };
    }
  }

  // 2. Modalidade ou objeto expressamente presencial
  if (/\b(?:preg[ãa]o|concorr[êe]ncia|dispensa|sess[ãa]o|licita[çc][ãa]o)\s+presencial\b/i.test(`${mod} ${obj}`)) {
    return {
      tipo: 'PRESENCIAL',
      label: 'Presencial',
      detalhe: 'Modalidade ou sessão presencial indicada no registro oficial.',
      badgeClass: 'bg-rose-50 text-rose-700 border border-rose-200',
      validadoPorEdital: false,
    };
  }

  // 3. Regra geral da Lei 14.133/2021 (Art. 17, § 2º): disputa eletrônica no portal oficial.
  // Diferencia Híbrido (disputa online + execução física no local) vs. Remoto (fornecimento/serviço remoto).
  if (REGEX_EXECUCAO_LOCAL.test(obj)) {
    return {
      tipo: 'HIBRIDO',
      label: 'Híbrido · Disputa Online + Local',
      detalhe: 'Disputa eletrônica online com execução técnica/física no município do órgão.',
      badgeClass: 'bg-blue-50 text-blue-700 border border-blue-200',
      validadoPorEdital: false,
    };
  }

  return {
    tipo: 'REMOTO',
    label: 'Remoto · Eletrônico',
    detalhe: 'Disputa eletrônica em portal oficial (Art. 17, § 2º da Lei 14.133/2021).',
    badgeClass: 'bg-emerald-50 text-emerald-700 border border-emerald-200',
    validadoPorEdital: false,
  };
}
