import type { Company } from '@/contexts/CompanyContext';

export interface ItemOrdenavel {
  numeroItem: number;
  descricao?: string;
}

export function ordenarItensPorNumero<T extends ItemOrdenavel>(itens: T[]): T[] {
  return [...itens].sort((a, b) => {
    const na = Number(a.numeroItem) || 0;
    const nb = Number(b.numeroItem) || 0;
    return na - nb;
  });
}

export interface PerfilTributarioCalculado {
  aliquotaPercentual: number;
  regimeLabel: string;
  explicacaoDidatica: string;
}

function formatarNomeAnexo(anexoRaw?: string | null): string {
  const s = String(anexoRaw || '').trim().toUpperCase();
  if (!s) return 'Alíquota Efetiva';
  if (s.includes('ANEXO_I_') || s === 'ANEXO_I' || s === 'ANEXO I') return 'Anexo I — Comércio';
  if (s.includes('ANEXO_II') || s === 'ANEXO II') return 'Anexo II — Indústria';
  if (s.includes('ANEXO_III') || s === 'ANEXO III') return 'Anexo III — Serviços';
  if (s.includes('ANEXO_IV') || s === 'ANEXO IV') return 'Anexo IV — Serviços/Obras';
  if (s.includes('ANEXO_V') || s === 'ANEXO V') return 'Anexo V — Serviços Técnicos';
  return s.replace(/_/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase());
}

export function resolverPerfilTributarioEmpresa(
  company: Company | null | undefined,
  objetoEdital = '',
): PerfilTributarioCalculado {
  const reg = String(company?.regimeTributario || '').toUpperCase();
  const anexo = String(company?.anexoSimples || '').toUpperCase();
  const porte = String(company?.porte || '').toUpperCase();
  const aliqEfetiva = Number(company?.aliquotaEfetivaSimples || 0);
  const issPadrao = Number(company?.aliquotaIssPadrao || 0);
  const ehServico = /\b(servi[çc]o|manuten[çc][ãa]o|loca[çc][ãa]o|consultoria|treinamento|suporte|engenharia|obra|limpeza|vigil[âa]ncia|software|saas|licen[çc]a)\b/i.test(
    objetoEdital,
  );

  const razaoUpper = String(company?.razaoSocial || '').toUpperCase();
  const ehSociedadeAnonima = /\bS\s*\/?\s*A\.?\b|SOCIEDADE\s+AN[ÔO]NIMA/i.test(razaoUpper);

  if (reg.includes('REAL') || ehSociedadeAnonima) {
    return {
      aliquotaPercentual: 16.5,
      regimeLabel: 'Lucro Real',
      explicacaoDidatica: ehSociedadeAnonima
        ? 'Sociedade Anônima enquadrada automaticamente no Lucro Real conforme a legislação tributária — alíquota estimada de 16,5%.'
        : 'Estimativa de carga tributária efetiva no Lucro Real — ajuste conforme os créditos de PIS/COFINS da sua operação.',
    };
  }

  if (aliqEfetiva > 0 && aliqEfetiva <= 45) {
    return {
      aliquotaPercentual: Number(aliqEfetiva.toFixed(2)),
      regimeLabel: `Simples Nacional — ${formatarNomeAnexo(company?.anexoSimples)}`,
      explicacaoDidatica: `Usamos automaticamente a alíquota efetiva cadastrada da sua empresa — ${aliqEfetiva.toFixed(2).replace('.', ',')}% sobre a nota fiscal.`,
    };
  }

  if (reg.includes('MEI') || porte.includes('MEI')) {
    return {
      aliquotaPercentual: 0,
      regimeLabel: 'MEI (Guia Fixa DAS)',
      explicacaoDidatica: 'Como MEI, você não paga imposto percentual por nota fiscal (apenas a guia fixa mensal DAS). Se quiser reservar uma margem de segurança, ajuste este campo.',
    };
  }

  if (reg.includes('PRESUMIDO')) {
    const base = ehServico ? 11.33 + (issPadrao > 0 ? issPadrao : 3) : 5.93 + 7;
    return {
      aliquotaPercentual: Number(base.toFixed(2)),
      regimeLabel: `Lucro Presumido (${ehServico ? 'Serviços' : 'Comércio'})`,
      explicacaoDidatica: ehServico
        ? `Estimativa automática para Lucro Presumido em serviços (PIS/COFINS/IRPJ/CSLL 11,33% + ISS ${issPadrao > 0 ? issPadrao : 3}%).`
        : 'Estimativa automática para Lucro Presumido em comércio (PIS/COFINS/IRPJ/CSLL 5,93% + carga média líquida de ICMS 7%).',
    };
  }

  if (reg.includes('REAL')) {
    return {
      aliquotaPercentual: 16.5,
      regimeLabel: 'Lucro Real',
      explicacaoDidatica: 'Estimativa inicial de carga líquida (após créditos) para Lucro Real. Ajuste conforme a apuração da sua contabilidade.',
    };
  }

  // Simples Nacional (ou padrão ME/EPP)
  let aliqSimples = ehServico ? 8.5 : 6.0;
  let anexoLabel = ehServico ? 'Anexo III' : 'Anexo I';
  if (anexo.includes('V') && !anexo.includes('IV')) {
    aliqSimples = 15.5;
    anexoLabel = 'Anexo V';
  } else if (anexo.includes('IV')) {
    aliqSimples = 11.5;
    anexoLabel = 'Anexo IV';
  } else if (anexo.includes('III')) {
    aliqSimples = 8.5;
    anexoLabel = 'Anexo III';
  } else if (anexo.includes('II')) {
    aliqSimples = 6.5;
    anexoLabel = 'Anexo II';
  } else if (anexo.includes('I')) {
    aliqSimples = 6.0;
    anexoLabel = 'Anexo I';
  }

  return {
    aliquotaPercentual: aliqSimples,
    regimeLabel: `Simples Nacional (${anexoLabel})`,
    explicacaoDidatica: `Alíquota inicial estimada automaticamente para ${company?.razaoSocial || 'sua empresa'} no Simples Nacional (${anexoLabel}). O imposto incide sobre o valor final da nota fiscal ("por dentro").`,
  };
}

export interface EstimativaFrete {
  fretePercentual: number;
  justificativa: string;
  ehDigitalOuServico: boolean;
}

export function estimarFreteAutomatico(
  objetoEdital: string,
  itens: Array<{ descricao?: string }>,
  ufEmpresa?: string | null,
  ufOrgao?: string | null,
): EstimativaFrete {
  const textoCombinado = [objetoEdital, ...itens.map((i) => i.descricao || '')].join(' ').toLowerCase();
  const temProdutoFisico = /\b(leitor|dispositivo|equipamento|computador|notebook|impressora|m[oó]vel|cadeira|mesa|material|medicamento|uniforme|ve[ií]culo|pe[çc]a|cabo|servidor|switch|c[aâ]mera|papel|alimento|cimento|ferramenta|kit|aparelho)\b/i.test(
    textoCombinado,
  );
  const temDigitalOuServico = /\b(software|licen[çc]a|saas|nuvem|cloud|assinatura|subscri[çc][aã]o|consultoria|treinamento|hospedagem|suporte remoto|desenvolvimento)\b/i.test(
    textoCombinado,
  );

  if (temDigitalOuServico && !temProdutoFisico) {
    return {
      fretePercentual: 0,
      ehDigitalOuServico: true,
      justificativa: 'Detectamos fornecimento digital/licença/serviço remoto — frete físico definido automaticamente em 0%.',
    };
  }

  const ufEmp = String(ufEmpresa || '').trim().toUpperCase().slice(0, 2);
  const ufOrg = String(ufOrgao || '').trim().toUpperCase().slice(0, 2);

  if (ufEmp && ufOrg && ufEmp === ufOrg) {
    return {
      fretePercentual: 3,
      ehDigitalOuServico: false,
      justificativa: `Entrega dentro do mesmo estado (${ufEmp}) — frete/logística estimado em 3% sobre o custo direto.`,
    };
  }

  return {
    fretePercentual: 5,
    ehDigitalOuServico: false,
    justificativa:
      ufEmp && ufOrg
        ? `Entrega interestadual (${ufEmp} → ${ufOrg}) — frete/logística estimado em 5% sobre o custo direto.`
        : 'Fornecimento físico detectado — frete/logística estimado em 5% sobre o custo direto (ajuste livremente se necessário).',
  };
}

export interface ResultadoPrecificacaoDetalhada {
  custoBase: number; // Ponto de equilíbrio (Custo + Frete + Impostos por dentro)
  precoMinimo: number; // +10% lucro líquido real
  precoCompetitivo: number; // +20% lucro líquido real
  precoTeto: number; // Valor de referência do edital
  statusExequibilidade: 'Exequível (Sinal Verde)' | 'Risco de Inexequibilidade (Sinal Vermelho)';
  valorCustoFornecedor: number;
  valorFrete: number;
  valorImpostos: number;
  lucroLiquidoReais: number;
  margemLiquidaPercentual: number;
  precoOfertadoFinal: number;
}

export function calcularPrecificacaoPorDentro(input: {
  custoDireto: number;
  fretePercentual?: number;
  tributosPercentual: number;
  valorReferenciaEdital: number;
  precoOfertado?: number;
}): ResultadoPrecificacaoDetalhada {
  const custoDireto = Math.max(0, Number(input.custoDireto ?? 0) || 0);
  const fretePercentual = Math.max(0, Math.min(60, Number(input.fretePercentual ?? 0) || 0));
  const tributosPercentual = Math.max(0, Math.min(60, Number(input.tributosPercentual ?? 0) || 0));
  const valorReferenciaEdital = Math.max(0, Number(input.valorReferenciaEdital ?? 0) || 0);

  const valorFrete = Number((custoDireto * (fretePercentual / 100)).toFixed(2));
  const custoComFrete = Number((custoDireto + valorFrete).toFixed(2));

  // Imposto "por dentro": Preço = CustoComFrete / (1 - Impostos% - Margem%)
  const divEquilibrio = Math.max(0.1, 1 - tributosPercentual / 100);
  const divMinimo = Math.max(0.1, 1 - (tributosPercentual + 10) / 100);
  const divCompetitivo = Math.max(0.1, 1 - (tributosPercentual + 20) / 100);

  const custoBase = Number((custoComFrete / divEquilibrio).toFixed(2));
  const precoMinimo = Number((custoComFrete / divMinimo).toFixed(2));
  const precoCompetitivo = Number((custoComFrete / divCompetitivo).toFixed(2));
  const precoTeto = Number(valorReferenciaEdital.toFixed(2));

  const precoOfertadoFinal =
    input.precoOfertado !== undefined &&
    input.precoOfertado !== null &&
    !Number.isNaN(Number(input.precoOfertado))
      ? Number(input.precoOfertado)
      : valorReferenciaEdital > 0
        ? valorReferenciaEdital
        : precoMinimo;

  const valorImpostos = Number((precoOfertadoFinal * (tributosPercentual / 100)).toFixed(2));
  const lucroLiquidoReais = Number((precoOfertadoFinal - custoComFrete - valorImpostos).toFixed(2));
  const margemLiquidaPercentual =
    precoOfertadoFinal > 0 ? Number(((lucroLiquidoReais / precoOfertadoFinal) * 100).toFixed(1)) : 0;

  const statusExequibilidade =
    precoOfertadoFinal >= custoBase
      ? 'Exequível (Sinal Verde)'
      : 'Risco de Inexequibilidade (Sinal Vermelho)';

  return {
    custoBase,
    precoMinimo,
    precoCompetitivo,
    precoTeto,
    statusExequibilidade,
    valorCustoFornecedor: custoDireto,
    valorFrete,
    valorImpostos,
    lucroLiquidoReais,
    margemLiquidaPercentual,
    precoOfertadoFinal,
  };
}
