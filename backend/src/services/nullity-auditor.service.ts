export interface VicioEspecialista {
  id: string;
  titulo: string;
  gravidade: 'ALTO' | 'MEDIO' | 'BAIXO';
  arquivoOrigem: string;
  pagina: number | string;
  clausula: string | null;
  trechoLiteral: string;
  fundamentoLegal: string;
  explicacaoSimples: string;
  acaoRecomendada: string;
}

interface PageSegment {
  arquivo: string;
  pagina: number | string;
  texto: string;
}

const REGEX_IGNORE_BLOCK =
  /(?:anexo\s+[ivx0-9]+\s*[-–—:]\s*modelo\s+de|modelo\s+de\s+(?:declara[çc][ãa]o|proposta|atestado|credenciamento|procura[çc][ãa]o|contrato)|cota\s+de\s+aprendizagem|aprendiz(?:es)?|sum[áa]rio\b|\.{5,}\s*\d+\s*$)/i;

function splitIntoPageSegments(textoCompleto: string): PageSegment[] {
  const markerRegex = /\[P[áa]gina\s+(\d+)\s+de\s+([^\n\]]{1,120})\]/gi;
  const matches = [...textoCompleto.matchAll(markerRegex)];

  if (matches.length === 0) {
    return [
      {
        arquivo: 'Edital / Termo de Referência',
        pagina: 'Conforme documento',
        texto: textoCompleto,
      },
    ];
  }

  const segments: PageSegment[] = [];
  for (let i = 0; i < matches.length; i++) {
    const current = matches[i];
    const next = matches[i + 1];
    const start = (current.index ?? 0) + current[0].length;
    const end = next?.index ?? textoCompleto.length;
    const body = textoCompleto.slice(start, end).trim();
    if (!body) continue;

    segments.push({
      pagina: Number(current[1]) || current[1],
      arquivo: current[2].trim(),
      texto: body,
    });
  }

  return segments;
}

function splitParagraphs(pageText: string): string[] {
  return pageText
    .split(/\n{2,}|(?=\n\s*(?:\d{1,2}\.\d{1,2}(?:\.\d{1,2})*|Cl[áa]usula\s+|Item\s+\d+))/i)
    .map((p) => p.replace(/\s+/g, ' ').trim())
    .filter((p) => p.length >= 25);
}

function extractClauseRef(paragraph: string, pageText: string, matchIdx: number): string | null {
  const localMatch = paragraph.match(
    /^(?:Cl[áa]usula\s+[A-Za-zÀ-ÿ0-9ºª.-]+|Subitem\s+\d+(?:\.\d+)+|Item\s+\d+(?:\.\d+)+|\d{1,2}\.\d{1,2}(?:\.\d{1,2})*)/i,
  );
  if (localMatch) {
    return localMatch[0].trim();
  }

  const before = pageText.slice(Math.max(0, matchIdx - 400), matchIdx);
  const allRefs = [
    ...before.matchAll(
      /(?:Cl[áa]usula\s+[A-Za-zÀ-ÿ0-9ºª.-]+|Subitem\s+\d+(?:\.\d+)+|Item\s+\d+(?:\.\d+)+|\b\d{1,2}\.\d{1,2}(?:\.\d{1,2})*\b)/gi,
    ),
  ];
  return allRefs.length > 0 ? allRefs[allRefs.length - 1][0].trim() : null;
}

function buildTrimmedQuote(paragraph: string): string {
  const clean = paragraph.replace(/\s+/g, ' ').trim();
  if (clean.length <= 420) return clean;
  return clean.slice(0, 417).trimEnd() + '...';
}

/**
 * Pipeline em 2 etapas para auditoria jurídica de nulidades sem falsos positivos:
 * Etapa A: filtro estrutural de contexto (ignora modelos de declaração, sumários e cabeçalhos).
 * Etapa B: validação contextual linha a linha com página e cláusula exatas daquele trecho.
 */
export function auditEditalNullities(textoCompleto: string): VicioEspecialista[] {
  const segments = splitIntoPageSegments(textoCompleto);
  const found = new Map<string, VicioEspecialista>();

  const registerOnce = (vicio: VicioEspecialista) => {
    if (!found.has(vicio.id)) {
      found.set(vicio.id, vicio);
    }
  };

  for (const seg of segments) {
    const paragraphs = splitParagraphs(seg.texto);

    for (const para of paragraphs) {
      // Etapa A: Ignora sumários, títulos de anexo e modelos de declaração/proposta
      if (REGEX_IGNORE_BLOCK.test(para)) {
        continue;
      }

      const idxInPage = seg.texto.indexOf(para.slice(0, 40));
      const clausula = extractClauseRef(para, seg.texto, idxInPage >= 0 ? idxInPage : 0);
      const quote = buildTrimmedQuote(para);

      // 1. Atestado técnico superior a 50%
      if (
        /(?:atestado|capacidade\s+t[eé]cnica|comprova[çc][ãa]o\s+de\s+aptid[ãa]o)[^.]{0,140}\b(?:5[1-9]|[6-9]\d|100)\s*%/i.test(para) &&
        !/(?:n[ãa]o\s+poder[áa]\s+ser\s+superior|limitad[oa]\s+a\s+50%|m[áa]ximo\s+de\s+50%)/i.test(para)
      ) {
        registerOnce({
          id: 'vicio-atestado-50',
          titulo: 'Exigência Excessiva de Quantitativo em Atestado Técnico (> 50%)',
          gravidade: 'ALTO',
          arquivoOrigem: seg.arquivo,
          pagina: seg.pagina,
          clausula,
          trechoLiteral: quote,
          fundamentoLegal: 'Art. 67, § 1º e § 2º da Lei nº 14.133/2021 e Súmula nº 263 do TCU',
          explicacaoSimples:
            'O edital impõe comprovação de aptidão técnica em percentual superior a 50% do quantitativo licitado. A Lei nº 14.133/2021 limita expressamente os atestados às parcelas de maior relevância com quantitativo mínimo de até 50%. Exigência acima desse teto restringe indevidamente a competitividade e afasta fornecedores aptos. Recomenda-se impugnar o subitem antes da sessão para adequação ao limite legal.',
          acaoRecomendada: 'Protocolar Impugnação ao Edital requerendo a limitação do quantitativo exigido a no máximo 50%.',
        });
      }

      // 1b. Prova de Conceito (POC) presencial obrigatoria em sistema web/SaaS ou prazo exíguo
      if (
        /(?:prova\s+de\s+conceito|(?<![a-zà-ÿ.])poc\b)/i.test(para) && !/(?:\bspoc\b|single\s+point\s+of\s+contact|ponto\s+[úu]nico\s+de\s+contato)/i.test(para) &&
        /(?:presencial|depend[eê]ncias\s+da\s+prefeitura|sede\s+do\s+[oó]rg[aã]o|2[º°]\s*\(segundo\)\s*e\s*o?\s*3[º°]|prazo\s+de\s+at[eé]\s+0?2\s*\(duas\)\s*horas)/i.test(para)
      ) {
        registerOnce({
          id: 'vicio-poc-presencial-exigua',
          titulo: 'Prova de Conceito (POC) Presencial e com Prazo Exíguo para Sistema Web/SaaS',
          gravidade: 'ALTO',
          arquivoOrigem: seg.arquivo,
          pagina: seg.pagina,
          clausula,
          trechoLiteral: quote,
          fundamentoLegal: 'Art. 5º, Art. 9º, I, "a", e Art. 17, § 3º da Lei nº 14.133/2021',
          explicacaoSimples:
            'O edital impõe Prova de Conceito presencial nas dependências do órgão em prazo reduzido (2 a 3 dias úteis / 2 horas para agendamento). Em plataformas web/SaaS, a exigência presencial cria barreira geográfica desproporcional quando a demonstração pode ocorrer por videoconferência gravada em sessão pública.',
          acaoRecomendada: 'Protocolar Impugnação requerendo a realização da POC por videoconferência gravada ou dilação razoável de prazo.',
        });
      }

      // 1c. Vedacao imotivada a participacao de consorcios (Art. 15 da Lei 14.133/2021 — exclui inciso IV sobre participação simultânea)
      if (
        /(?:n[aã]o\s+ser[aá]\s+(?:permitida|admitida)\s+(?:a\s+participa[cç][aã]o\s+de\s+)?[^.]{0,50}cons[oó]rcio|vedad[oa]\s+a\s+participa[cç][aã]o\s+de\s+[^.]{0,40}cons[oó]rcio|proibid[oa]\s+a\s+participa[cç][aã]o\s+em\s+cons[oó]rcio)/i.test(para) &&
        !/(?:mais\s+de\s+um\s+cons[oó]rcio|de\s+forma\s+isolada|participa[cç][aã]o\s+simult[aâ]nea|integrar\s+mais\s+de\s+um|observar[aá]\s+o\s+disposto\s+no\s+termo\s+de\s+refer[eê]ncia|justificativa\s+do\s+estudo\s+t[eé]cnico|justifica-se\s+pela|devidamente\s+justificada\s+n[ao])/i.test(para)
      ) {
        registerOnce({
          id: 'vicio-vedacao-consorcio-imotivada',
          titulo: 'Vedação Genérica e Imotivada à Participação de Consórcios',
          gravidade: 'ALTO',
          arquivoOrigem: seg.arquivo,
          pagina: seg.pagina,
          clausula,
          trechoLiteral: quote,
          fundamentoLegal: 'Art. 15 da Lei nº 14.133/2021',
          explicacaoSimples:
            'A Lei nº 14.133/2021 estabelece a admissão de consórcios como regra geral, exigindo justificativa técnica ou econômica expressa no processo para sua vedação. Proibir consórcios sem fundamentação restringe a competitividade em objetos complexos ou multidisciplinares.',
          acaoRecomendada: 'Solicitar a justificativa técnica nos autos ou impugnar a vedação para permitir formação de consórcio.',
        });
      }

      // 1d. Gatilho de inexequibilidade de 25% fora de obras/engenharia ou exigencia de NFs em 2 horas
      if (
        /(?:descontos?\s+superiores?\s+a\s+25%|25,01%|inexequibilidade)/i.test(para) &&
        /(?:notas?\s+fiscais|prazo\s+de\s+at[eé]\s+0?2\s*\(duas\)\s*horas|12\s*\(doze\)\s*meses)/i.test(para)
      ) {
        registerOnce({
          id: 'vicio-inexequibilidade-25-onus',
          titulo: 'Gatilho de Inexequibilidade de 25% e Exigência de Notas Fiscais em 2 Horas',
          gravidade: 'ALTO',
          arquivoOrigem: seg.arquivo,
          pagina: seg.pagina,
          clausula,
          trechoLiteral: quote,
          fundamentoLegal: 'Art. 59, § 2º e § 4º da Lei nº 14.133/2021 e Súmula nº 262 do TCU',
          explicacaoSimples:
            'O patamar de 75% (25% de desconto) da Lei 14.133/2021 é presunção relativa restrita a obras e serviços de engenharia. Aplicá-lo a serviços comuns/TI exigindo notas fiscais dos últimos 12 meses em apenas 2 horas impõe ônus desproporcional ao licitante.',
          acaoRecomendada: 'Impugnar o prazo exíguo de 2 horas e a aplicação automática do gatilho de 25% para serviços comuns.',
        });
      }

      // 1e. Garantia de proposta (1%) exigida junto a proposta inicial antes dos lances
      if (
        /(?:garantia\s+(?:de|da)\s+proposta|art\.?\s*58\s+da\s+lei)/i.test(para) &&
        /(?:proposta\s+inicial|juntamente\s+com\s+o\s+arquivo\s+da\s+proposta)/i.test(para)
      ) {
        registerOnce({
          id: 'vicio-garantia-proposta-inicial',
          titulo: 'Exigência de Garantia de Proposta (1%) Junto à Proposta Inicial',
          gravidade: 'MEDIO',
          arquivoOrigem: seg.arquivo,
          pagina: seg.pagina,
          clausula,
          trechoLiteral: quote,
          fundamentoLegal: 'Art. 58 da Lei nº 14.133/2021 e sigilo da disputa eletrônica',
          explicacaoSimples:
            'A exigência de garantia de proposta antes da fase de lances exige custo financeiro prévio e pode expor dados identificadores (razão social/CNPJ em apólice ou comprovante) na proposta inicial se o portal não segregar o anexo.',
          acaoRecomendada: 'Confirmar no portal que o anexo de garantia permanece sigiloso até o fim dos lances e avaliar o custo prévio da apólice.',
        });
      }

      // 1f. Contradicoes de modelo copiado ("maior lance" em menor preco ou "desclassificacao na habilitacao")
      if (
        /(?:crit[eé]rio\s+de\s+julgamento\s+de\s+maior\s+lance|desclassifica[cç][aã]o\s+no\s+momento\s+da\s+habilita[cç][aã]o)/i.test(para)
      ) {
        registerOnce({
          id: 'vicio-contradicao-modelo-edital',
          titulo: 'Contradição Textual / Cláusula Copiada de Outro Modelo no Edital',
          gravidade: 'MEDIO',
          arquivoOrigem: seg.arquivo,
          pagina: seg.pagina,
          clausula,
          trechoLiteral: quote,
          fundamentoLegal: 'Art. 5º (segurança jurídica e vinculação ao edital) e Art. 64 da Lei nº 14.133/2021',
          explicacaoSimples:
            'O edital contém cláusula incompatível com o rito do certame (como menção a critério de "maior lance" ou "desclassificação na habilitação" por dado cadastral). Falhas cadastrais formais devem ser sanadas em diligência, sem afastamento sumário.',
          acaoRecomendada: 'Registrar pedido de esclarecimento para afastar interpretação restritiva na sessão.',
        });
      }

      // 2. Restrição geográfica / sede local prévia
      if (
        /(?:possuir\s+sede\s+n[ao]|obrigatoriamente\s+sediad[ao]|escrit[óo]rio\s+local\s+pr[ée]vio|filial\s+no\s+munic[íi]pio\s+para\s+habilita[çc][ãa]o|atestado\s+emitido\s+no\s+estado|registro\s+no\s+conselho\s+regional\s+local\s+antes\s+da\s+contrata[çc][ãa]o)/i.test(para)
      ) {
        registerOnce({
          id: 'vicio-restricao-geografica',
          titulo: 'Restrição Geográfica Indevida ou Exigência de Sede Local Prévia',
          gravidade: 'ALTO',
          arquivoOrigem: seg.arquivo,
          pagina: seg.pagina,
          clausula,
          trechoLiteral: quote,
          fundamentoLegal: 'Art. 9º, inciso I, alínea "a" da Lei nº 14.133/2021 e Súmula nº 272 do TCU',
          explicacaoSimples:
            'A cláusula condiciona a participação ou habilitação à existência prévia de sede, filial ou registro regional em localidade específica. A Nova Lei de Licitações veda expressamente cláusulas que frustrem o caráter competitivo por critérios geográficos impertinentes. Na prática, essa exigência impede empresas de outras cidades ou estados de competir em igualdade de condições. Cabe impugnação imediata para supressão do requisito territorial.',
          acaoRecomendada: 'Protocolar Impugnação ao Edital requerendo a exclusão da exigência de sede ou registro prévio local.',
        });
      }

      // 3. Direcionamento de marca específica (sem falso positivo em "Modelo de Declaração")
      const hasMarcaRestriction =
        /(?:exig[eê]ncia\s+de\s+marca|somente\s+(?:ser[áa]\s+aceit[ao]\s+)?(?:a\s+)?marca|exclusivamente\s+(?:da\s+)?marca|obrigatoriamente\s+(?:da\s+)?marca|vedada\s+a\s+substitui[çc][ãa]o\s+de\s+marca|marca\s+e\s+modelo\s+espec[íi]ficos)/i.test(para);
      const hasEquivalenceEscape =
        /(?:ou\s+similar|ou\s+equivalente|equivalente\s+t[eé]cnico|de\s+melhor\s+qualidade|apenas\s+como\s+refer[êe]ncia|para\s+fins\s+de\s+refer[êe]ncia)/i.test(para);
      if (hasMarcaRestriction && !hasEquivalenceEscape) {
        registerOnce({
          id: 'vicio-direcionamento-marca',
          titulo: 'Exigência de Marca Específica sem Justificativa Técnica e sem Cláusula "ou equivalente"',
          gravidade: 'ALTO',
          arquivoOrigem: seg.arquivo,
          pagina: seg.pagina,
          clausula,
          trechoLiteral: quote,
          fundamentoLegal: 'Art. 41, inciso I da Lei nº 14.133/2021 e Súmula nº 270 do TCU',
          explicacaoSimples:
            'O instrumento convocatório determina a aquisição ou cotação de marca específica sem admitir produto similar ou equivalente técnico. Segundo a Lei nº 14.133/2021 e a Súmula 270 do TCU, a indicação de marca só é admitida excepcionalmente com justificativa técnica formal ou como mera referência acompanhada de "ou equivalente". Sem essa ressalva, licitantes com produtos compatíveis ficam sujeitos à desclassificação sumária. Recomenda-se impugnar para inclusão da equivalência técnica.',
          acaoRecomendada: 'Protocolar Impugnação exigindo a inclusão da expressão "ou equivalente" ou justificativa técnica formal.',
        });
      }

      // 4. Certificação privada (ISO, CMMI, etc.) como requisito eliminatório de habilitação
      if (
        /(?:certifica[çc][ãa]o\s+ISO|ISO\s*9001|ISO\s*27001|ISO\s*14001|CMMI|MPS\.BR)[^.]{0,140}(?:habilita[çc][ãa]o|desclassifica[çc][ãa]o|inabilita[çc][ãa]o|sob\s+pena)/i.test(para)
      ) {
        registerOnce({
          id: 'vicio-certificacao-iso',
          titulo: 'Exigência Ilegal de Certificação Privada (ISO / CMMI) na Habilitação',
          gravidade: 'ALTO',
          arquivoOrigem: seg.arquivo,
          pagina: seg.pagina,
          clausula,
          trechoLiteral: quote,
          fundamentoLegal: 'Arts. 62 a 70 da Lei nº 14.133/2021 e Acórdão 1.214/2013-Plenário do TCU',
          explicacaoSimples:
            'O edital exige certificação privada de qualidade ou gestão como condição eliminatória de habilitação. O rol de documentos habilitatórios da Lei nº 14.133/2021 é taxativo e não contempla certificados ISO ou similares como requisito eliminatório. A manutenção dessa regra exclui concorrentes regulares que atendem integralmente ao objeto, gerando risco elevado de nulidade do certame. Recomenda-se impugnação formal do item.',
          acaoRecomendada: 'Protocolar Impugnação requerendo a exclusão da certificação privada da fase de habilitação.',
        });
      }

      // 5. Vistoria obrigatória sem declaração formal substitutiva
      if (
        /(?:vistoria|visita\s+t[eé]cnica)\s+obrigat[óo]ria/i.test(para) &&
        !/(?:declara[çc][ãa]o\s+formal|declara[çc][ãa]o\s+de\s+conhecimento|facultada\s+a\s+substitui[çc][ãa]o|pode\s+ser\s+substitu[íi]da)/i.test(seg.texto)
      ) {
        registerOnce({
          id: 'vicio-vistoria-obrigatoria',
          titulo: 'Vistoria Presencial Obrigatória sem Opção de Declaração Substitutiva',
          gravidade: 'MEDIO',
          arquivoOrigem: seg.arquivo,
          pagina: seg.pagina,
          clausula,
          trechoLiteral: quote,
          fundamentoLegal: 'Art. 63, § 2º e § 3º da Lei nº 14.133/2021 e Súmula nº 272 do TCU',
          explicacaoSimples:
            'A cláusula impõe visita técnica obrigatória ao local sem prever a faculdade de substituição por declaração formal de pleno conhecimento. O Art. 63, § 3º da Lei nº 14.133/2021 assegura expressamente ao licitante optar pela declaração formal em vez do deslocamento prévio. Sem essa garantia, empresas de outras regiões sofrem ônus desproporcional antes mesmo da disputa. Recomenda-se pedido de esclarecimento ou impugnação.',
          acaoRecomendada: 'Protocolar Esclarecimento ou Impugnação para assegurar a substituição por declaração formal.',
        });
      }

      // 6. Prazo de entrega exíguo (24h/48h) sem urgência/perecibilidade
      if (
        /(?:prazo\s+(?:m[áa]ximo\s+)?de\s+entrega|execu[çc][ãa]o)[^.]{0,90}\b(?:24\s*horas|48\s*horas|1\s*dia\s*[úu]til)\b/i.test(para) &&
        !/(?:perec[íi]vel|urg[eê]ncia\s+m[eé]dica|pronto\s+socorro|hortifruti|combust[íi]vel)/i.test(textoCompleto)
      ) {
        registerOnce({
          id: 'vicio-prazo-exiguo',
          titulo: 'Prazo de Entrega Exíguo ou Desproporcional (24h / 48h)',
          gravidade: 'MEDIO',
          arquivoOrigem: seg.arquivo,
          pagina: seg.pagina,
          clausula,
          trechoLiteral: quote,
          fundamentoLegal: 'Art. 5º e Art. 40, § 2º da Lei nº 14.133/2021 (Princípio da Razoabilidade)',
          explicacaoSimples:
            'O edital estabelece prazo de entrega extremamente reduzido (24h, 48h ou 1 dia útil) sem natureza perecível ou emergência médica que o justifique. Na prática, prazos inexequíveis operam como barreira geográfica disfarçada, privilegiando exclusivamente fornecedores instalados ao lado do órgão. Isso compromete a ampla competitividade e eleva o risco de penalidades contratuais futuras. Recomenda-se impugnar ou pedir esclarecimento para ampliação do prazo.',
          acaoRecomendada: 'Enviar Pedido de Esclarecimento ou Impugnação solicitando prazo compatível com a logística nacional.',
        });
      }

      // 7. Garantia contratual acima de 10%
      if (
        /(?:garantia\s+contratual|garantia\s+de\s+execu[çc][ãa]o)[^.]{0,90}\b(?:1[1-9]|[2-9]\d)\s*%/i.test(para)
      ) {
        registerOnce({
          id: 'vicio-garantia-excessiva',
          titulo: 'Exigência de Garantia Contratual Acima do Limite Legal',
          gravidade: 'MEDIO',
          arquivoOrigem: seg.arquivo,
          pagina: seg.pagina,
          clausula,
          trechoLiteral: quote,
          fundamentoLegal: 'Art. 98 da Lei nº 14.133/2021 (teto de 5%, ou 10% mediante justificativa)',
          explicacaoSimples:
            'O instrumento fixa garantia contratual em percentual superior ao máximo autorizado pela legislação. O Art. 98 da Lei nº 14.133/2021 limita a garantia a até 5% do valor inicial do contrato, admitindo elevação até 10% apenas em contratações justificadas pela complexidade técnica e riscos. Percentuais superiores oneram excessivamente a operação financeira do contratado. Recomenda-se impugnar para adequação ao limite legal.',
          acaoRecomendada: 'Protocolar Impugnação requerendo a redução da garantia ao teto legal do Art. 98.',
        });
      }
      // 8. Garantia de proposta / caucao acima de 1% ou exigencia previa
      if (/(?:garantia\s+(?:de|da)\s+proposta|cau[cç][aã]o\s+de\s+proposta)[^.]{0,140}(?:[2-9]\s*%|\d{2,}\s*%)/i.test(para)) {
        registerOnce({
          id: 'vicio-garantia-proposta-acima-1',
          titulo: 'Garantia de Proposta / Caucao Acima do Limite Legal de 1%',
          gravidade: 'ALTO',
          arquivoOrigem: seg.arquivo,
          pagina: seg.pagina,
          clausula,
          trechoLiteral: quote,
          fundamentoLegal: 'Art. 58, § 1º da Lei nº 14.133/2021',
          explicacaoSimples:
            'O edital fixa garantia de proposta em percentual superior a 1% do valor estimado da contratação. O Art. 58, § 1º da Lei 14.133/2021 estabelece teto absoluto de 1% para a garantia de proposta. Exigência superior cria barreira financeira ilegal antes mesmo da fase de lances e afasta pequenas e médias empresas. Recomenda-se impugnar imediatamente para redução ao teto legal.',
          acaoRecomendada: 'Protocolar Impugnação exigindo adequação da garantia de proposta ao limite máximo de 1%.',
        });
      }

      // 9. Experiencia previa exclusiva com orgaos publicos
      if (/(?:atestado|experi[eê]ncia|comprova[cç][aã]o)[^.]{0,140}(?:exclusivamente\s+(?:em|com|por)\s+[oó]rg[aã]os?\s+p[uú]blicos?|somente\s+(?:de|por)\s+pessoa\s+jur[ií]dica\s+de\s+direito\s+p[uú]blico|vedad[oa]\s+atestado\s+de\s+empresa\s+privada)/i.test(para)) {
        registerOnce({
          id: 'vicio-exclusividade-orgao-publico',
          titulo: 'Restrição Ilegal: Exigência de Atestado Exclusivo de Órgão Público',
          gravidade: 'ALTO',
          arquivoOrigem: seg.arquivo,
          pagina: seg.pagina,
          clausula,
          trechoLiteral: quote,
          fundamentoLegal: 'Art. 67, inciso II da Lei nº 14.133/2021 e Jurisprudencia Consolidada do TCU',
          explicacaoSimples:
            'A cláusula restringe a comprovacao de capacidade tecnica a atestados emitidos exclusivamente por órgãos ou entidades públicas, vedando atestados de pessoas juridicas de direito privado. A Lei nº 14.133/2021 admite expressamente atestados fornecidos por pessoas juridicas de direito público ou privado. Essa restrição elimina empresas tecnicamente aptas que atuam no setor privado e fere a isonomia. Cabe impugnação direta do subitem.',
          acaoRecomendada: 'Protocolar Impugnação requerendo a aceitação expressa de atestados emitidos por pessoas juridicas de direito privado.',
        });
      }

      // 10. Lote unico / preco global sem justificativa de indivisibilidade
      if (/(?:lote\s+[uú]nico|grupo\s+[uú]nico)[^.]{0,140}(?:menor\s+pre[cç]o\s+global|adjudica[cç][aã]o\s+global)/i.test(para)) {
        registerOnce({
          id: 'atencao-lote-unico',
          titulo: 'Aglutinacao em Lote Unico / Preco Global (Risco de Restricao a Competitividade)',
          gravidade: 'MEDIO',
          arquivoOrigem: seg.arquivo,
          pagina: seg.pagina,
          clausula,
          trechoLiteral: quote,
          fundamentoLegal: 'Art. 40, § 3º da Lei nº 14.133/2021 e Súmula nº 247 do TCU',
          explicacaoSimples:
            'O certame reune o objeto em lote unico com julgamento pelo menor preco global. Conforme a Súmula 247 do TCU, é obrigatória a adjudicação por item quando o objeto for divisivel e nao houver prejuízo técnico ou perda de economia de escala. A aglutinação imotivada impede empresas especializadas em parte dos serviços ou itens de participar da disputa. Recomenda-se verificar o ETP e pedir esclarecimento ou impugnar se houver divisibilidade tecnica.',
          acaoRecomendada: 'Solicitar via Esclarecimento a justificativa tecnica do ETP para o nao parcelamento ou impugnar pelo parcelamento por item.',
        });
      }

      // 11. Prova de conceito exigindo solucao pronta ou prazo exíguo
      if (/(?:prova\s+de\s+conceito|poc\b)[^.]{0,160}(?:24\s*horas|48\s*horas|1\s*dia\s*[uú]til|integralmente\s+operacional|todos\s+os\s+licitantes)/i.test(para)) {
        registerOnce({
          id: 'vicio-poc-restritiva',
          titulo: 'Prova de Conceito (POC) Desproporcional ou com Prazo Exiguo',
          gravidade: 'ALTO',
          arquivoOrigem: seg.arquivo,
          pagina: seg.pagina,
          clausula,
          trechoLiteral: quote,
          fundamentoLegal: 'Art. 17, § 3º e Art. 41, inciso II da Lei nº 14.133/2021',
          explicacaoSimples:
            'O edital impõe Prova de Conceito com prazo exíguo, exigência a todos os licitantes simultaneamente ou cobrança de sistema ja customizado antes da contratação. Pela Lei nº 14.133/2021 e jurisprudencia do TCU, a POC só pode ser exigida do licitante provisoriamente classificado em primeiro lugar e em prazo razoável, com critérios objetivos. Exigir customização prévia onera indevidamente a disputa. Cabe impugnacao ou esclarecimento.',
          acaoRecomendada: 'Protocolar Impugnação ou Esclarecimento para limitar a POC ao 1o colocado, com roteiro objetivo e prazo razoável.',
        });
      }

      // 13. Indices contabeis restritivos (LG, SG, LC > 1,0)
      if (/(?:liquidez\s+(?:geral|corrente)|solv[e\u00ea]ncia\s+geral|\b(?:ilg|ilc|isg|lg|lc|sg)\b)[^.\n]{0,90}(?:>|maior(?:\s+ou\s+igual)?\s+a|superior\s+a|igual\s+ou\s+superior\s+a)\s*(?:1[.,][1-9]|[2-9][.,]\d)/i.test(para)) {
        registerOnce({
          id: 'vicio-indices-contabeis',
          titulo: '\u00cdndices Cont\u00e1beis Restritivos (Superior a 1,0 sem Justificativa)',
          gravidade: 'MEDIO',
          arquivoOrigem: seg.arquivo,
          pagina: seg.pagina,
          clausula,
          trechoLiteral: quote,
          fundamentoLegal: 'Art. 69, \u00a7 5\u00ba da Lei n\u00ba 14.133/2021 e S\u00famula n\u00ba 289 do TCU',
          explicacaoSimples:
            'O edital exige \u00edndices cont\u00e1beis (Liquidez Geral, Liquidez Corrente ou Solv\u00eancia Geral) superiores a 1,0. Pela Lei n\u00ba 14.133/2021 e S\u00famula 289 do TCU, a ado\u00e7\u00e3o de \u00edndices acima do usual exige justificativa t\u00e9cnica expressa nos autos do processo administrativo. Exig\u00eancias desproporcionais alijam empresas solventes da disputa. Cabe pedido de esclarecimento sobre a justificativa ou impugna\u00e7\u00e3o.',
          acaoRecomendada: 'Solicitar a justificativa t\u00e9cnica do \u00edndice cont\u00e1bil ou impugnar para adequa\u00e7\u00e3o a 1,0.',
        });
      }

      // 14. Balanco patrimonial em entrega imediata / dispensa / MEI
      if (
        /(?:entrega\s+imediata|pronta\s+entrega|dispensa\s+de\s+licita[c\u00e7][a\u00e3]o|exclusiv[oa]\s+para\s+mei)/i.test(textoCompleto) &&
        /balan[c\u00e7]o\s+patrimonial/i.test(para) &&
        !/(?:dispensad[oa]|facultad[oa]|n[a\u00e3]o\s+ser[a\u00e1]\s+exigido)/i.test(para)
      ) {
        registerOnce({
          id: 'vicio-balanco-dispensavel',
          titulo: 'Exig\u00eancia Indevida de Balan\u00e7o Patrimonial (Entrega Imediata / Dispensa / MEI)',
          gravidade: 'MEDIO',
          arquivoOrigem: seg.arquivo,
          pagina: seg.pagina,
          clausula,
          trechoLiteral: quote,
          fundamentoLegal: 'Art. 70, inciso III da Lei n\u00ba 14.133/2021',
          explicacaoSimples:
            'O instrumento exige apresenta\u00e7\u00e3o de balan\u00e7o patrimonial mesmo tratando-se de contrata\u00e7\u00e3o para entrega imediata, dispensa ou participa\u00e7\u00e3o de MEI. O Art. 70, III da Lei n\u00ba 14.133/2021 autoriza a dispensa dessa documenta\u00e7\u00e3o nessas hip\u00f3teses para ampliar a competitividade. A manuten\u00e7\u00e3o da exig\u00eancia cria burocracia desnecess\u00e1ria contra pequenos fornecedores. Recomenda-se impugnar ou pedir retifica\u00e7\u00e3o.',
          acaoRecomendada: 'Protocolar Impugna\u00e7\u00e3o ou Esclarecimento requerendo a dispensa do balan\u00e7o conforme Art. 70, III.',
        });
      }

      // 15. Vedacao imotivada a participacao de consorcios
      if (/(?:vedada\s+a\s+participa[c\u00e7][a\u00e3]o\s+de\s+(?:empresas\s+em\s+)?cons[o\u00f3]rcio|n[a\u00e3]o\s+ser[a\u00e1]\s+permitida\s+a\s+participa[c\u00e7][a\u00e3]o\s+de\s+cons[o\u00f3]rcio)/i.test(para)) {
        registerOnce({
          id: 'vicio-vedacao-consorcio',
          titulo: 'Veda\u00e7\u00e3o \u00e0 Participa\u00e7\u00e3o de Cons\u00f3rcios (Requer Justificativa Formal)',
          gravidade: 'MEDIO',
          arquivoOrigem: seg.arquivo,
          pagina: seg.pagina,
          clausula,
          trechoLiteral: quote,
          fundamentoLegal: 'Art. 15 da Lei n\u00ba 14.133/2021',
          explicacaoSimples:
            'O edital pro\u00edbe a participa\u00e7\u00e3o de empresas reunidas em cons\u00f3rcio. Na Lei n\u00ba 14.133/2021, a participa\u00e7\u00e3o em cons\u00f3rcio \u00e9 a regra, e sua veda\u00e7\u00e3o exige justificativa t\u00e9cnica formal nos autos demonstrando que a restri\u00e7\u00e3o n\u00e3o prejudica a competitividade. Em objetos de maior porte ou multidisciplinares, a veda\u00e7\u00e3o reduz concorrentes. Recomenda-se solicitar a justificativa ou impugnar.',
          acaoRecomendada: 'Pedir esclarecimento sobre a motiva\u00e7\u00e3o t\u00e9cnica da veda\u00e7\u00e3o ou impugnar para admiss\u00e3o de cons\u00f3rcios.',
        });
      }

      // 16. Limitacao temporal de atestado, tempo minimo de existencia/comercializacao SaaS ou experiencia > 3 anos na habilitacao
      const ehContextoDiligenciaPreco = /(?:inexequibilidade|planilha\s+de\s+custos|nota\s+fiscal|notas\s+fiscais|cota[cç][aã]o|exequibilidade\s+d[ao]\s+(?:proposta|pre[cç]o))/i.test(para);
      if (
        !ehContextoDiligenciaPreco &&
        (/(?:experi[e\u00ea]ncia\s+m[i\u00ed]nima|tempo\s+m[i\u00ed]nimo|atestado)[^.\n]{0,120}(?:[4-9]\s*anos|1[0-9]\s*anos|emitido\s+h[a\u00e1]\s+no\s+m[a\u00e1]ximo|nos\s+[u\u00fa]ltimos\s+12\s+meses)/i.test(para) ||
          /(?:tempo\s+m[i\u00ed]nimo\s+de\s+(?:exist[e\u00ea]ncia|constitui[c\u00e7][a\u00e3]o|abertura|comercializa[c\u00e7][a\u00e3]o|funcionamento)|empresa\s+constitu[i\u00ed]da\s+h[a\u00e1]\s+pelo\s+menos|sistema\s+(?:em\s+opera[c\u00e7][a\u00e3]o|comercializado)\s+h[a\u00e1]\s+pelo\s+menos)/i.test(para))
      ) {
        registerOnce({
          id: 'vicio-atestado-temporal',
          titulo: 'Limita\u00e7\u00e3o Temporal Abusiva em Atestado, Exist\u00eancia da Empresa ou Comercializa\u00e7\u00e3o',
          gravidade: 'ALTO',
          arquivoOrigem: seg.arquivo,
          pagina: seg.pagina,
          clausula,
          trechoLiteral: quote,
          fundamentoLegal: 'Art. 67, § 5º da Lei nº 14.133/2021 e Súmula nº 263 do TCU',
          explicacaoSimples:
            'A cláusula impõe tempo mínimo de existência/comercialização, experiência superior a 3 anos ou restringe a data de emissão dos atestados técnicos na habilitação. O Art. 67, § 5º da Lei nº 14.133/2021 e a Súmula nº 263 do TCU vedam exigir tempo mínimo de mercado ou limitar a validade temporal de atestados. Cabe impugnação imediata.',
          acaoRecomendada: 'Protocolar Impugna\u00e7\u00e3o exigindo exclus\u00e3o de tempo m\u00ednimo de exist\u00eancia/comercializa\u00e7\u00e3o e remo\u00e7\u00e3o de limite de data em atestados.',
        });
      }

      // 17. Amostra na habilitacao ou para todos os licitantes
      if (/(?:amostra|prot[o\u00f3]tipo)[^.\n]{0,140}(?:na\s+fase\s+de\s+habilita[c\u00e7][a\u00e3]o|junto\s+com\s+os\s+documentos\s+de\s+habilita[c\u00e7][a\u00e3]o|todos\s+os\s+licitantes\s+dever[a\u00e3]o\s+apresentar)/i.test(para)) {
        registerOnce({
          id: 'vicio-amostra-habilitacao',
          titulo: 'Exig\u00eancia Ilegal de Amostra na Habilita\u00e7\u00e3o ou Antes da Classifica\u00e7\u00e3o',
          gravidade: 'ALTO',
          arquivoOrigem: seg.arquivo,
          pagina: seg.pagina,
          clausula,
          trechoLiteral: quote,
          fundamentoLegal: 'Art. 17, \u00a7 3\u00ba e Art. 41, inciso II da Lei n\u00ba 14.133/2021',
          explicacaoSimples:
            'O edital condiciona a habilita\u00e7\u00e3o ou exige apresenta\u00e7\u00e3o pr\u00e9via de amostras por todos os participantes antes do julgamento das propostas. A Lei n\u00ba 14.133/2021 permite a exig\u00eancia de amostra apenas do licitante provisoriamente classificado em primeiro lugar. Impor custo de envio a todos os concorrentes fere a economicidade e restringe a participa\u00e7\u00e3o. Cabe impugna\u00e7\u00e3o.',
          acaoRecomendada: 'Protocolar Impugna\u00e7\u00e3o para limitar a entrega de amostra exclusivamente ao licitante provisoriamente vencedor.',
        });
      }

      // 18. Reconhecimento de firma em cartorio ou copia autenticada fisica (exclui reproducao legal do Art. 12, IV)
      if (
        /(?:reconhecimento\s+de\s+firma|firma\s+reconhecida\s+em\s+cart[o\u00f3]rio|c[o\u00f3]pia\s+autenticada\s+em\s+cart[o\u00f3]rio|autentica[c\u00e7][a\u00e3]o\s+cartor[a\u00e1]ria\s+obrigat[o\u00f3]ria)/i.test(para) &&
        !/(?:somente\s+ser[aá]\s+exigid|apenas\s+quando\s+houver\s+d[uú]vida|salvo\s+(?:quando\s+houver\s+)?d[uú]vida|dispensad[oa]|n[aã]o\s+ser[aá]\s+exigid|vedad[oa]\s+a\s+exig[eê]ncia)/i.test(para)
      ) {
        registerOnce({
          id: 'vicio-cartorio-firma',
          titulo: 'Formalismo Excessivo: Exig\u00eancia de Cart\u00f3rio / Reconhecimento de Firma',
          gravidade: 'MEDIO',
          arquivoOrigem: seg.arquivo,
          pagina: seg.pagina,
          clausula,
          trechoLiteral: quote,
          fundamentoLegal: 'Art. 12, incisos IV e V da Lei n\u00ba 14.133/2021',
          explicacaoSimples:
            'A cl\u00e1usula exige reconhecimento de firma ou autentica\u00e7\u00e3o f\u00edsica em cart\u00f3rio sem previs\u00e3o legal excepcional. O Art. 12, incisos IV e V da Lei n\u00ba 14.133/2021 veda a exig\u00eancia de reconhecimento de firma salvo d\u00favida fundada de autenticidade, privilegiando documentos digitais e declara\u00e7\u00e3o de autenticidade. Trata-se de burocracia ilegal pass\u00edvel de impugna\u00e7\u00e3o ou dilig\u00eancia.',
          acaoRecomendada: 'Impugnar ou pedir esclarecimento requerendo aceita\u00e7\u00e3o de assinatura eletr\u00f4nica e documentos digitais sem cart\u00f3rio.',
        });
      }

      // 19. Prazo de impugnacao menor que 3 dias uteis
      if (/(?:impugna[c\u00e7][a\u00e3]o|pedido\s+de\s+esclarecimento)[^.\n]{0,110}(?:at[e\u00e9]\s+[12]\s+dias?\s+[u\u00fa]teis|prazo\s+de\s+(?:24|48)\s*horas)/i.test(para)) {
        registerOnce({
          id: 'vicio-prazo-impugnacao',
          titulo: 'Prazo de Impugna\u00e7\u00e3o Inferior ao M\u00ednimo Legal de 3 Dias \u00dateis',
          gravidade: 'ALTO',
          arquivoOrigem: seg.arquivo,
          pagina: seg.pagina,
          clausula,
          trechoLiteral: quote,
          fundamentoLegal: 'Art. 164, caput da Lei n\u00ba 14.133/2021',
          explicacaoSimples:
            'O edital reduz o prazo para protocolar impugna\u00e7\u00f5es ou esclarecimentos para menos de 3 dias \u00fateis antes da abertura do certame. O Art. 164 da Lei n\u00ba 14.133/2021 garante expressamente o prazo de at\u00e9 3 dias \u00fateis anteriores \u00e0 data de abertura. A redu\u00e7\u00e3o limita o direito de controle de legalidade pelos licitantes. Cabe impugna\u00e7\u00e3o imediata.',
          acaoRecomendada: 'Protocolar Impugna\u00e7\u00e3o exigindo o restabelecimento do prazo legal de 3 dias \u00fateis do Art. 164.',
        });
      }

      // 12. Capital social + patrimônio líquido cumulativos ou acima de 10%
      if (
        (
          /(?:capital\s+social|patrim[oô]nio\s+l[ií]quido)[^.]{0,140}(?:1[1-9]|[2-9]\d)\s*%/i.test(para) ||
          (/capital\s+social/i.test(para) && /patrim[oô]nio\s+l[ií]quido/i.test(para) && /cumulativ/i.test(para) && !/n[aã]o\s+cumulativ|vedad[oa]\s+a\s+cumula/i.test(para))
        ) &&
        !/(?:capital\s+social\s+ou\s+patrim[oô]nio\s+l[ií]quido[^.]{0,80}\b(?:at[eé]\s+)?10\s*%)/i.test(para)
      ) {
        registerOnce({
          id: 'vicio-economico-financeiro',
          titulo: 'Exigência Econômico-Financeira Ilegal (Cumulativa ou Acima de 10%)',
          gravidade: 'ALTO',
          arquivoOrigem: seg.arquivo,
          pagina: seg.pagina,
          clausula,
          trechoLiteral: quote,
          fundamentoLegal: 'Art. 69, § 4º da Lei nº 14.133/2021 e Súmula nº 275 do TCU',
          explicacaoSimples:
            'A cláusula exige capital social ou patrimônio líquido minimo acima de 10% do valor estimado ou de forma cumulativa. O Art. 69, § 4º da Lei 14.133/2021 limita a exigencia a ate 10% e veda a cumulação conforme a Súmula 275 do TCU. Essa pratica exclui empresas saudáveis financeiramente. Recomenda-se impugnar o subitem para adequacao ao teto legal de 10% de forma alternativa.',
          acaoRecomendada: 'Protocolar Impugnação exigindo adequacao ao limite máximo de 10% e vedação de cumulatividade.',
        });
      }

      // 20. Lote Unico / Adjudicacao Global sem justificativa tecnica de indivisibilidade
      if (
        /(?:lote\s+[uú]nico|grupo\s+[uú]nico|adjudica[cç][aã]o\s+global|menor\s+pre[cç]o\s+global)/i.test(para) &&
        /(?:itens|servi[cç]os|objetos|julgamento|adjudica[cç][aã]o|crit[eé]rio|contrata[cç][aã]o|fornecimento)/i.test(para) &&
        !/(?:justificativa\s+t[eé]cnica|indivisibilidade|integra[cç][aã]o\s+sist[eê]mica|perda\s+(?:comprovada\s+)?de\s+economia\s+de\s+escala|inviabilidade\s+t[eé]cnica\s+do\s+parcelamento|n[aã]o\s+parcelamento\s+justificad)/i.test(para)
      ) {
        registerOnce({
          id: 'vicio-lote-unico-indivisivel',
          titulo: 'Aglutinação em Lote Único / Preço Global sem Justificativa de Indivisibilidade',
          gravidade: 'MEDIO',
          arquivoOrigem: seg.arquivo,
          pagina: seg.pagina,
          clausula,
          trechoLiteral: quote,
          fundamentoLegal: 'Art. 40, § 3º e inciso V, alínea "b" da Lei nº 14.133/2021 e Súmula nº 247 do TCU',
          explicacaoSimples:
            'O edital adota julgamento por lote único, grupo único ou preço global reunindo itens ou serviços distintos sem demonstrar justificativa técnica no trecho analisado. A regra legal impõe o parcelamento por item sempre que o objeto for divisível, para ampliar a competitividade entre empresas especializadas. Sem comprovação formal de perda de economia de escala ou indivisibilidade técnica no Estudo Técnico Preliminar (ETP), a aglutinação é irregular. Recomenda-se consultar o ETP e, se ausente a justificativa, protocolar esclarecimento ou impugnação.',
          acaoRecomendada:
            'Solicitar via Esclarecimento a justificativa técnica do ETP ou protocolar Impugnação requerendo a adjudicação por item (Súmula 247 do TCU).',
        });
      }

      // 21. Exigencia de vinculo empregaticio previo do responsavel tecnico (CTPS / quadro permanente)
      if (
        (
          /(?:respons[aá]vel\s+t[eé]cnico|profissional\s+(?:t[eé]cnico|habilitado)|engenheiro|arquiteto|quadro\s+permanente)[^.]{0,180}(?:ctps\s+assinada|carteira\s+de\s+trabalho|ficha\s+de\s+registro\s+de\s+empregado|v[ií]nculo\s+empregat[ií]cio(?:\s+pr[eé]vio)?|v[ií]nculo\s+trabalhista\s+consolidado|pertencer\s+ao\s+quadro\s+permanente\s+na\s+data)/i.test(para) ||
          /(?:ctps\s+assinada|ficha\s+de\s+registro\s+de\s+empregado|v[ií]nculo\s+empregat[ií]cio(?:\s+pr[eé]vio)?)[^.]{0,140}(?:na\s+data\s+da\s+sess[aã]o|na\s+habilita[cç][aã]o|para\s+fins\s+de\s+habilita[cç][aã]o|respons[aá]vel\s+t[eé]cnico|quadro\s+permanente)/i.test(para)
        ) &&
        !/(?:contrato\s+de\s+presta[cç][aã]o\s+de\s+servi[cç]os|declara[cç][aã]o\s+de\s+contrata[cç][aã]o\s+futura|compromisso\s+de\s+disponibilidade|ou\s+contrato\s+aut[oô]nomo)/i.test(para)
      ) {
        registerOnce({
          id: 'vicio-vinculo-empregaticio-previo',
          titulo: 'Exigência Ilegal de Vínculo Empregatício Prévio do Responsável Técnico',
          gravidade: 'ALTO',
          arquivoOrigem: seg.arquivo,
          pagina: seg.pagina,
          clausula,
          trechoLiteral: quote,
          fundamentoLegal: 'Art. 67, inciso I e § 1º da Lei nº 14.133/2021 e Súmula nº 272 do TCU',
          explicacaoSimples:
            'A cláusula exige que o responsável técnico já possua vínculo empregatício prévio (como CTPS assinada, ficha de registro ou quadro permanente consolidado) na data da sessão ou da habilitação, sem aceitar alternativas legais. Pela Lei nº 14.133/2021 e jurisprudência do TCU, é ilegal obrigar o licitante a manter profissional contratado antes mesmo de vencer o certame, pois basta comprovar a disponibilidade por contrato de prestação de serviços ou declaração de contratação futura. Essa exigência impõe ônus trabalhista e previdenciário antecipado e restringe a competição.',
          acaoRecomendada:
            'Protocolar Impugnação ao Edital exigindo a aceitação de contrato de prestação de serviços ou declaração formal de disponibilidade futura do profissional.',
        });
      }

      // 22. Direcionamento de marca/modelo especifico sem clausula "ou equivalente" (Art. 41, I e Sumula 270 TCU)
      if (
        !found.has('vicio-direcionamento-marca') &&
        /(?:\bmodelo\s+(?=[A-Za-z0-9-]*\d)[A-Z0-9][A-Za-z0-9-]{2,}|controlador\s+digital\s+[A-Z]{1,4}-?\d{2,4}|refer[eê]ncia\s+[A-Z]{2,}-?\d{2,})/i.test(para) &&
        !/\bmodelo\s+(?:constante|anexo|de\s+|da\s+|do\s+|proposta|declara[çc][ãa]o|planilha|padr[ãa]o|edital|contrato|termo)/i.test(para) &&
        !/(?:ou\s+equivalente|ou\s+similar|equivalente\s+ou\s+superior|de\s+qualidade\s+equivalente|apenas\s+como\s+refer[eê]ncia)/i.test(para)
      ) {
        registerOnce({
          id: 'vicio-marca-sem-equivalencia',
          titulo: 'Indicação de Marca ou Modelo Específico sem Cláusula "ou Equivalente"',
          gravidade: 'ALTO',
          arquivoOrigem: seg.arquivo,
          pagina: seg.pagina,
          clausula,
          trechoLiteral: quote,
          fundamentoLegal: 'Art. 41, inciso I da Lei nº 14.133/2021 e Súmula nº 270 do TCU',
          explicacaoSimples:
            'A especificação técnica menciona marca ou modelo determinado sem ressalvar expressamente a expressão "ou equivalente" / "de qualidade igual ou superior". Pela Lei nº 14.133/2021 e Súmula nº 270 do TCU, a indicação de marca só é admitida como referência de qualidade, devendo aceitar produtos equivalentes de outros fabricantes.',
          acaoRecomendada:
            'Protocolar Esclarecimento ou Impugnação exigindo a inclusão expressa da expressão "ou equivalente" e a aceitação de modelos compatíveis.',
        });
      }

      // 23. Exigencia desproporcional de Balanco Patrimonial em Dispensa ou entrega imediata (Art. 70, III)
      if (
        /(?:aviso\s+de\s+)?dispensa\s+(?:de\s+licita[çc][ãa]o|eletr[ôo]nica)/i.test(textoCompleto.slice(0, 2000)) &&
        !/\b(?:concorr[êe]ncia|preg[ãa]o)\b/i.test(textoCompleto.slice(0, 3000)) &&
        /(?:balan[cç]o\s+patrimonial|demonstra[cç][oõ]es\s+cont[aá]beis)[^.]{0,180}(?:2\s*\(?dois\)?\s*(?:[uú]ltimos\s*)?exerc[ií]cios|[ií]ndices?\s+(?:de\s+)?(?:LG|LC|SG|liquidez)|capital\s+(?:social\s+)?m[ií]nimo)/i.test(para)
      ) {
        registerOnce({
          id: 'vicio-balanco-dispensa-desproporcional',
          titulo: 'Exigência Desproporcional de Balanço Patrimonial em Dispensa de Licitação',
          gravidade: 'MEDIO',
          arquivoOrigem: seg.arquivo,
          pagina: seg.pagina,
          clausula,
          trechoLiteral: quote,
          fundamentoLegal: 'Art. 70, inciso III e Art. 37, XXI da CF/88 (Lei nº 14.133/2021)',
          explicacaoSimples:
            'Em contratação por Dispensa de Licitação ou entrega imediata, exige-se Balanço Patrimonial de dois exercícios e índices contábeis rígidos. O Art. 70, inciso III da Lei nº 14.133/2021 autoriza expressamente a dispensa total ou parcial dessa exigência em contratações para entrega imediata ou de menor valor, evitando restrição desnecessária a ME/EPPs.',
          acaoRecomendada:
            'Solicitar esclarecimento ou impugnar a exigência requerendo a dispensa do balanço patrimonial nos termos do Art. 70, III da Lei nº 14.133/2021.',
        });
      }

      // 24. Conselho profissional incompatível com o objeto (CRA em TI/fornecimento/serviços comuns ou CREA/CAU sem obra/engenharia)
      const cabecalhoObjeto = textoCompleto.slice(0, 8000);
      const ehObjetoSemAdmPrivativa = /(?:software|sistema\s+de\s+gest[ãa]o|tecnologia\s+da\s+informa[çc][ãa]o|hospedagem\s+em\s+nuvem|saas|inform[áa]tica|fornecimento\s+de\s+(?:materiais|equipamentos|m[óo]veis|medicamentos|g[êe]neros)|aquisi[çc][aã]o\s+de|limpeza|vigil[âa]ncia|manuten[çc][aã]o\s+predial)/i.test(cabecalhoObjeto);
      const ehObjetoSemEngenharia = /(?:fornecimento\s+de\s+(?:equipamentos|computadores|m[óo]veis|materiais|bens)|aquisi[çc][aã]o\s+de|software|sistema\s+de\s+gest[ãa]o|licenciamento\s+de\s+uso|saas)/i.test(cabecalhoObjeto) &&
        !/(?:obra\s+de\s+engenharia|servi[çc]o\s+de\s+engenharia|reforma\s+predial|pavimenta[çc][aã]o|constru[çc][aã]o\s+civil|projeto\s+estrutural|arquitet[ôo]nico)/i.test(cabecalhoObjeto);

      if (
        ehObjetoSemAdmPrivativa &&
        /(?:\bcra\b|conselho\s+regional\s+de\s+administra[çc][ãa]o)/i.test(para) &&
        /(?:registro|inscri[çc][ãa]o|certid[ãa]o|averb|atestado|respons[áa]vel\s+t[eé]cnico|comprova)/i.test(para)
      ) {
        registerOnce({
          id: 'vicio-cra-incompativel-objeto',
          titulo: 'Exigência Ilegal de Registro/Averbação no CRA Incompatível com o Objeto',
          gravidade: 'ALTO',
          arquivoOrigem: seg.arquivo,
          pagina: seg.pagina,
          clausula,
          trechoLiteral: quote,
          fundamentoLegal: 'Art. 67, I e V da Lei nº 14.133/2021; Lei nº 6.839/1980; Acórdãos 473/2004, 1.452/2015 e 2.912/2021-TCU Plenário',
          explicacaoSimples:
            'O edital exige registro da empresa, averbação de atestado ou responsável técnico no Conselho Regional de Administração (CRA) para objeto cuja atividade-fim não é privativa de administrador (ex.: TI/software, fornecimento ou serviços operacionais). O TCU considera ilegal essa exigência.',
          acaoRecomendada:
            'Protocolar Impugnação requerendo a exclusão da exigência de registro/averbação no CRA por restrição indevida à competitividade.',
        });
      }

      if (
        ehObjetoSemEngenharia &&
        /(?:\bcrea\b|\bcau\b|conselho\s+regional\s+de\s+engenharia)/i.test(para) &&
        /(?:registro|inscri[çc][ãa]o|certid[ãa]o|acervo\s+t[eé]cnico|\bcat\b|art\b|rrt\b)/i.test(para)
      ) {
        registerOnce({
          id: 'vicio-crea-cau-sem-engenharia',
          titulo: 'Exigência de CREA/CAU em Objeto sem Obra ou Serviço de Engenharia',
          gravidade: 'ALTO',
          arquivoOrigem: seg.arquivo,
          pagina: seg.pagina,
          clausula,
          trechoLiteral: quote,
          fundamentoLegal: 'Art. 67, I e V da Lei nº 14.133/2021; Lei nº 5.194/1966 e Lei nº 6.839/1980',
          explicacaoSimples:
            'O certame exige registro ou certidão no CREA/CAU para contratação cujo objeto principal é fornecimento de bens ou software sem natureza de obra/serviço de engenharia.',
          acaoRecomendada:
            'Impugnar a exigência de CREA/CAU quando o objeto não envolver atividade privativa de engenharia ou arquitetura.',
        });
      }

      // 25. Exigência restritiva de código CNAE específico na habilitação
      if (
        /(?:cnae\s+(?:principal\s+)?compat[ií]vel\s+ou\s+id[êe]ntico|cnae\s+espec[ií]fico|possuir\s+(?:o\s+)?cnae\s+\d{4}|inabilita[çc][aã]o\s+caso\s+o\s+cnae|ramo\s+de\s+atividade\s+exatamente\s+igual)/i.test(para) &&
        !/(?:basta\s+pertin[êe]ncia|objeto\s+social\s+compat[ií]vel)/i.test(para)
      ) {
        registerOnce({
          id: 'vicio-cnae-restritivo',
          titulo: 'Exigência Restritiva de Código CNAE Específico na Habilitação',
          gravidade: 'ALTO',
          arquivoOrigem: seg.arquivo,
          pagina: seg.pagina,
          clausula,
          trechoLiteral: quote,
          fundamentoLegal: 'Art. 66 da Lei nº 14.133/2021; Acórdãos 1.203/2011 e 42/2014-TCU Plenário',
          explicacaoSimples:
            'A cláusula condiciona a habilitação jurídica a um código CNAE específico ou principal idêntico ao objeto. Conforme jurisprudência do TCU, basta que o contrato social preveja atividade pertinente e compatível com o objeto licitado.',
          acaoRecomendada:
            'Protocolar Impugnação ou Esclarecimento defendendo a aceitação de qualquer CNAE/objeto social pertinente ao objeto.',
        });
      }

      // 26. Exigência de titulação acadêmica (Mestrado/Doutorado) na habilitação técnica
      if (
        /(?:t[ií]tulo\s+de\s+(?:mestre|doutor)|mestrado|doutorado)/i.test(para) &&
        /(?:habilita[çc][aã]o|qualifica[çc][aã]o\s+t[eé]cnica|comprova[çc][aã]o|respons[áa]vel\s+t[eé]cnico|equipe\s+t[eé]cnica|experi[êe]ncia\s+m[ií]nima)/i.test(para) &&
        !/(?:pontua[çc][aã]o|t[eé]cnica\s+e\s+pre[çc]o|nota\s+t[eé]cnica|desempate)/i.test(para)
      ) {
        registerOnce({
          id: 'vicio-titulacao-academica-excessiva',
          titulo: 'Exigência Desproporcional de Titulação Acadêmica (Mestrado/Doutorado) na Habilitação',
          gravidade: 'ALTO',
          arquivoOrigem: seg.arquivo,
          pagina: seg.pagina,
          clausula,
          trechoLiteral: quote,
          fundamentoLegal: 'Art. 37, XXI da CF/88 e Art. 67 da Lei nº 14.133/2021 (Súmula nº 272 e Acórdão 1.214/2013-TCU)',
          explicacaoSimples:
            'A qualificação técnica de habilitação impõe titulação de Mestre ou Doutor como condição eliminatória. Em licitações do tipo menor preço, exigir titulação acadêmica avançada extrapola o mínimo indispensável e restringe a disputa.',
          acaoRecomendada:
            'Impugnar o subitem para limitar a exigência à formação profissional compatível e experiência operacional pertinente.',
        });
      }

      // 27. Exigência de firma reconhecida ou autenticação em cartório
      if (
        /(?:firma\s+reconhecida|reconhecimento\s+de\s+firma|autentica[çc][aã]o\s+em\s+cart[oó]rio)/i.test(para) &&
        !/(?:dispensad[oa]|desnecess[áa]ri[oa]|n[ãa]o\s+ser[áa]\s+exigid[oa]|assinatura\s+(?:eletr[ôo]nica|digital)|icp-brasil|gov\.br)/i.test(para)
      ) {
        registerOnce({
          id: 'vicio-firma-reconhecida-cartorio',
          titulo: 'Exigência Ilegal de Firma Reconhecida / Autenticação Cartorária',
          gravidade: 'MEDIO',
          arquivoOrigem: seg.arquivo,
          pagina: seg.pagina,
          clausula,
          trechoLiteral: quote,
          fundamentoLegal: 'Lei nº 13.726/2018 (Art. 3º, I) e Art. 12, incisos IV e V da Lei nº 14.133/2021',
          explicacaoSimples:
            'O edital exige reconhecimento de firma em cartório sem prever aceitação alternativa de assinatura eletrônica ou conferência administrativa, contrariando a Lei da Desburocratização e a Lei nº 14.133/2021.',
          acaoRecomendada:
            'Protocolar Esclarecimento ou Impugnação exigindo a aceitação de assinatura digital (ICP-Brasil / Gov.br) ou conferência simples.',
        });
      }

      // 28. Citação à Lei revogada nº 8.666/1993 em edital da Lei 14.133/2021
      if (
        /14\.?133/i.test(textoCompleto.slice(0, 6000)) &&
        /(?:lei\s+(?:federal\s+)?(?:n[º°.]?\s*)?8\.?666\s*\/\s*(?:19)?93)/i.test(para) &&
        !/(?:revogad[ao]|substitu[íi]d[ao]|transi[çc][aã]o|anteriormente)/i.test(para)
      ) {
        registerOnce({
          id: 'vicio-lei-8666-revogada',
          titulo: 'Citação Indevida à Lei Revogada nº 8.666/1993 (Erro de "Copia e Cola")',
          gravidade: 'MEDIO',
          arquivoOrigem: seg.arquivo,
          pagina: seg.pagina,
          clausula,
          trechoLiteral: quote,
          fundamentoLegal: 'Art. 193, inciso II da Lei nº 14.133/2021 (Lei nº 8.666/1993 revogada em 30/12/2023)',
          explicacaoSimples:
            'Embora o edital seja regido pela Nova Lei de Licitações (14.133/2021), esta cláusula fundamenta obrigação ou vedação na revogada Lei nº 8.666/1993, indicando uso de minuta desatualizada.',
          acaoRecomendada:
            'Solicitar Esclarecimento ou Impugnação para retificação da base legal conforme a Lei nº 14.133/2021.',
        });
      }

      // 29. Restrição geográfica / sede ou filial local obrigatória na habilitação
      if (
        /(?:sede\s+ou\s+filial\s+(?:n[ao]\s+munic[ií]pio|local|n[ao]\s+estado)|escrit[óo]rio\s+local\s+j[áa]\s+instalado|dist[âa]ncia\s+m[áa]xima\s+de\s+\d+\s*km)/i.test(para) &&
        !/(?:ap[óo]s\s+a\s+assinatura|na\s+execu[çc][aã]o\s+contratual|declara[çc][aã]o\s+de\s+compromisso\s+de\s+instala[çc][aã]o)/i.test(para)
      ) {
        registerOnce({
          id: 'vicio-restricao-geografica-sede',
          titulo: 'Restrição Geográfica Ilegal (Sede, Filial ou Distância Máxima Prévia)',
          gravidade: 'ALTO',
          arquivoOrigem: seg.arquivo,
          pagina: seg.pagina,
          clausula,
          trechoLiteral: quote,
          fundamentoLegal: 'Art. 9º, inciso I, "b" da Lei nº 14.133/2021 e Súmula nº 272 do TCU',
          explicacaoSimples:
            'A exigência de sede, filial ou estrutura instalada previamente em determinado raio geográfico como condição de participação/habilitação fere a isonomia e restringe a ampla competitividade.',
          acaoRecomendada:
            'Protocolar Impugnação requerendo a substituição por declaração de instalação após a assinatura do contrato, se aplicável.',
        });
      }

      // 30. Exigência cumulativa de Capital Social Mínimo E Patrimônio Líquido Mínimo
      if (
        /(?:capital\s+social\s+m[ií]nimo|capital\s+integralizado)[^.\n]{0,100}\be\b[^.\n]{0,100}patrim[ôo]nio\s+l[ií]quido\s+m[ií]nimo/i.test(para) &&
        !/(?:ou\s+patrim[ôo]nio\s+l[ií]quido|alternativamente)/i.test(para)
      ) {
        registerOnce({
          id: 'vicio-capital-patrimonio-cumulativos',
          titulo: 'Exigência Cumulativa Ilegal de Capital Social e Patrimônio Líquido Mínimos',
          gravidade: 'ALTO',
          arquivoOrigem: seg.arquivo,
          pagina: seg.pagina,
          clausula,
          trechoLiteral: quote,
          fundamentoLegal: 'Art. 69, § 4º da Lei nº 14.133/2021 e Súmula nº 275 do TCU',
          explicacaoSimples:
            'A lei permite exigir capital mínimo OU patrimônio líquido mínimo (limitados a 10% do valor estimado), mas veda a exigência cumulativa de ambos simultaneamente.',
          acaoRecomendada:
            'Protocolar Impugnação requerendo que a exigência passe a ser alternativa (Capital Social OU Patrimônio Líquido).',
        });
      }

      // 31. Escopo aberto sem quantitativo (cabeamento sem metragem ou fornecimento de peças/materiais sem limite)
      if (
        (
          /(?:cabeamento\s+estruturado|passagem\s+de\s+cabos|instala[çc][aã]o\s+f[ií]sica\s+de\s+rede)/i.test(para) &&
          !/(?:\d+\s*(?:metros?|m\b|pontos?\s+de\s+rede|caixas?))/i.test(para)
        ) ||
        /(?:fornecimento\s+de\s+(?:todas\s+as\s+)?pe[çc]as\s+e\s+materiais\s+(?:necess[áa]rios\s+)?sem\s+[ôo]nus|quaisquer\s+materiais\s+necess[áa]rios\s+sem\s+custo\s+adicional)/i.test(para)
      ) {
        registerOnce({
          id: 'vicio-escopo-aberto-sem-quantitativo',
          titulo: 'Escopo Aberto sem Quantitativo Definido (Risco Financeiro Oculto)',
          gravidade: 'ALTO',
          arquivoOrigem: seg.arquivo,
          pagina: seg.pagina,
          clausula,
          trechoLiteral: quote,
          fundamentoLegal: 'Art. 6º, XXIII, "a" e "i", e Art. 40, § 1º da Lei nº 14.133/2021',
          explicacaoSimples:
            'O edital prevê serviços de infraestrutura/cabeamento ou fornecimento de peças e materiais sem metragem, limite ou planilha quantitativa definida, transferindo risco imprevisível de custo ao contratado.',
          acaoRecomendada:
            'Protocolar Esclarecimento formal exigindo o detalhamento quantitativo de pontos, metragens ou teto de peças antes da disputa.',
        });
      }
    }
  }

  // Verificações cruzadas universais no documento completo
  const temVedacaoSub = /(?:n[ãa]o\s+ser[áa]\s+admitida|vedada|proibida)\s+a\s+subcontrata[çc][aã]o/i.test(textoCompleto);
  const matchPermissaoSub = textoCompleto.match(/(?:poder[áa]\s+subcontratar|admitida\s+a\s+subcontrata[çc][aã]o\s+(?:parcial|de\s+at[ée])|subcontrata[çc][aã]o\s+(?:at[ée]\s+o\s+limite|limitada)\s+(?:de|a))[^.\n]{0,100}(\d{1,2}\s*%)/i);
  if (temVedacaoSub && matchPermissaoSub && matchPermissaoSub.index !== undefined) {
    const segSub = segments.find((s) => s.texto.includes(matchPermissaoSub[0].slice(0, 30))) || segments[0];
    registerOnce({
      id: 'vicio-contradicao-subcontratacao',
      titulo: `Contradição Interna sobre Subcontratação (Vedação Total vs. Permissão de ${matchPermissaoSub[1]})`,
      gravidade: 'MEDIO',
      arquivoOrigem: segSub?.arquivo || 'Edital / Minuta do Contrato',
      pagina: segSub?.pagina || 'Conforme documento',
      clausula: null,
      trechoLiteral: buildTrimmedQuote(matchPermissaoSub[0]),
      fundamentoLegal: 'Art. 5º e Art. 122 da Lei nº 14.133/2021 (Vinculação ao Edital e Clareza)',
      explicacaoSimples:
        `Uma seção do processo veda integralmente a subcontratação, enquanto outra cláusula admite subcontratar até ${matchPermissaoSub[1]}. Essa contradição impacta diretamente a formação de preço e a execução contratual.`,
      acaoRecomendada:
        'Protocolar Esclarecimento solicitando que o órgão confirme formalmente qual regra prevalecerá no contrato.',
    });
  }

  // Remissão dinâmica a qualquer Anexo I..XV citado no corpo mas ausente como capítulo/documento
  const romanosAnexos = ['I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII', 'IX', 'X', 'XI', 'XII', 'XIII', 'XIV', 'XV'];
  const anexosCitados = [...textoCompleto.matchAll(/\banexo\s+(XV|XIV|XIII|XII|XI|X|IX|VIII|VII|VI|V|IV|III|II|I)\b/gi)]
    .map((m) => m[1].toUpperCase());
  const anexosPresentes = new Set(
    [...textoCompleto.matchAll(/(?:^|\n)\s*anexo\s+(XV|XIV|XIII|XII|XI|X|IX|VIII|VII|VI|V|IV|III|II|I)\s*[-–—:]/gim)]
      .map((m) => m[1].toUpperCase()),
  );
  if (anexosPresentes.size >= 2) {
    const maxPresenteIdx = Math.max(...Array.from(anexosPresentes).map((r) => romanosAnexos.indexOf(r)));
    const faltante = anexosCitados.find((r) => !anexosPresentes.has(r) && romanosAnexos.indexOf(r) > maxPresenteIdx);
    if (faltante) {
      const mAnexo = textoCompleto.match(new RegExp(`\\banexo\\s+${faltante}\\b[^.\\n]{0,120}`, 'i'));
      const segAx = mAnexo ? (segments.find((s) => s.texto.includes(mAnexo[0].slice(0, 25))) || segments[0]) : segments[0];
      registerOnce({
        id: 'vicio-anexo-ausente-referenciado',
        titulo: `Remissão a Anexo Não Localizado no Pacote do Edital (ANEXO ${faltante})`,
        gravidade: 'MEDIO',
        arquivoOrigem: segAx?.arquivo || 'Edital',
        pagina: segAx?.pagina || 'Conforme documento',
        clausula: null,
        trechoLiteral: mAnexo ? buildTrimmedQuote(mAnexo[0]) : `ANEXO ${faltante}`,
        fundamentoLegal: 'Art. 25 e Art. 54 da Lei nº 14.133/2021 (Publicidade e Integridade do Edital)',
        explicacaoSimples:
          `O corpo do edital faz remissão expressa ao ANEXO ${faltante}, porém esse documento não consta como seção ou anexo nos arquivos publicados.`,
        acaoRecomendada:
          'Solicitar ao pregoeiro a disponibilização do anexo faltante ou confirmação formal de erro material de numeração.',
      });
    }
  }

  // Deduplicação final por cláusula + página para evitar 2 cards sobre a mesma cláusula (ex: vedação a consórcios)
  const seenClauseKey = new Set<string>();
  return Array.from(found.values()).filter((item) => {
    const normClause = String(item.clausula || '').toLowerCase().trim();
    const normTema = item.id.includes('consorcio') ? 'consorcio' : item.id;
    const key = normClause && normClause !== 'cláusula não numerada'
      ? `${normTema}|${normClause}|${item.pagina || ''}`
      : `${normTema}|${String(item.trechoLiteral || '').slice(0, 60).toLowerCase()}`;
    if (seenClauseKey.has(key)) return false;
    seenClauseKey.add(key);
    return true;
  });
}
