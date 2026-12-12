import toast from 'react-hot-toast';
import React, { useEffect, useRef, useState } from 'react';
import { useLocation } from 'react-router-dom';
import {
  Upload,
  FileText,
  Scale,
  AlertTriangle,
  CheckCircle2,
  ArrowRight,
  Clock,
  Copy,
  Check,
  RefreshCw,
  Download,
} from 'lucide-react';
import { useCompany } from '../contexts/CompanyContext';
import { lexApi } from '../services/api';
import { EditalSelector, type EditalOption } from '@components/EditalSelector';
import {
  exportarPecaJuridicaPdf,
} from '../utils/legalPdfGenerator';

type TipoPecaRecurso = 'RECURSO' | 'CONTRARRAZOES' | 'RECONSIDERACAO';

const ROTULO_TIPO_RECURSO: Record<TipoPecaRecurso, { titulo: string; subtitulo: string; fundamento: string }> = {
  RECURSO: {
    titulo: 'RECURSO ADMINISTRATIVO',
    subtitulo: '(COM PEDIDO DE EFEITO SUSPENSIVO — ART. 168 DA LEI 14.133/2021)',
    fundamento: 'Artigo 165, inciso I, da Lei Federal nº 14.133/2021',
  },
  CONTRARRAZOES: {
    titulo: 'CONTRARRAZÕES AO RECURSO ADMINISTRATIVO',
    subtitulo: '(DEFESA DA HABILITAÇÃO / PROPOSTA VENCEDORA — ART. 165, § 4º)',
    fundamento: 'Artigo 165, § 4º, da Lei Federal nº 14.133/2021',
  },
  RECONSIDERACAO: {
    titulo: 'PEDIDO DE RECONSIDERAÇÃO',
    subtitulo: '(ART. 165, INCISO II, DA LEI FEDERAL Nº 14.133/2021)',
    fundamento: 'Artigo 165, inciso II, da Lei Federal nº 14.133/2021',
  },
};

export default function RecursosPage() {
  const location = useLocation();
  const { selectedCompany } = useCompany();
  const fileRef = useRef<HTMLInputElement | null>(null);

  const [tipoPecaRecurso, setTipoPecaRecurso] = useState<TipoPecaRecurso>('RECURSO');
  const [editalSelecionadoId, setEditalSelecionadoId] = useState<string>('');
  const [arquivoNome, setArquivoNome] = useState('');
  const [orgao, setOrgao] = useState('');
  const [modalidade, setModalidade] = useState('Pregão Eletrônico');
  const [numeroProcesso, setNumeroProcesso] = useState('');
  const [objeto, setObjeto] = useState('');
  const [motivos, setMotivos] = useState('');
  const [etapaAnalise, setEtapaAnalise] = useState<1 | 2 | 3 | 4>(1);
  const [minutaGerada, setMinutaGerada] = useState('');
  const [copiado, setCopiado] = useState(false);
  const [gerandoIa, setGerandoIa] = useState(false);

  useEffect(() => {
    const statePayload = (location.state as any)?.provasAuditoria;
    let payload = statePayload;
    if (!payload) {
      try {
        const raw = sessionStorage.getItem('expertise_recurso_provas_auditoria');
        if (raw) payload = JSON.parse(raw);
      } catch {
        payload = null;
      }
    }
    if (payload && (payload.motivos || payload.numeroProcesso || payload.orgao)) {
      if (payload.orgao) setOrgao(String(payload.orgao));
      if (payload.numeroProcesso) setNumeroProcesso(String(payload.numeroProcesso));
      if (payload.objeto) setObjeto(String(payload.objeto));
      if (payload.motivos) setMotivos(String(payload.motivos));
      setEtapaAnalise(3);
      sessionStorage.removeItem('expertise_recurso_provas_auditoria');
      toast.success('Provas da Auditoria de Concorrentes carregadas na minuta de Recurso (Art. 165).');
    }
  }, [location.state]);

  const handleSelecionarArquivo = (file?: File) => {
    if (!file) return;
    setArquivoNome(file.name);
    setEtapaAnalise(2);

    // Se for arquivo de texto, tenta extrair conteúdo para o campo de motivos
    if (!file.type.includes('text') && !file.name.endsWith('.txt')) {
      const b64Reader = new FileReader();
      b64Reader.onload = () => {
        const raw = String(b64Reader.result || '');
        const b64 = raw.includes(',') ? raw.split(',')[1] : raw;
        sessionStorage.setItem('expertise_recurso_anexo_b64', JSON.stringify({ name: file.name, base64: b64 }));
      };
      b64Reader.readAsDataURL(file);
    }
    if (file.type.includes('text') || file.name.endsWith('.txt')) {
      const reader = new FileReader();
      reader.onload = (e) => {
        const text = e.target?.result as string;
        if (text) {
          setMotivos((prev) => (prev ? `${prev}\n\n[Trecho extraído do arquivo]:\n${text.slice(0, 1500)}` : text.slice(0, 1500)));
        }
      };
      reader.readAsText(file);
    }
    setEtapaAnalise(3);
  };

  const handleGerarMinuta = async (e: React.FormEvent) => {
    e.preventDefault();
    const fatosLimpos = String(motivos || '').trim();
    if (!arquivoNome && fatosLimpos.length < 30) {
      toast.error(
        tipoPecaRecurso === 'CONTRARRAZOES'
          ? 'Para gerar Contrarrazões sem texto genérico, anexe o recurso adverso/ata ou descreva os fatos concretos contestados (mín. 30 caracteres).'
          : 'Para gerar o Recurso sem texto genérico, anexe a ata/decisão recorrida ou descreva os fatos concretos ocorridos na sessão (mín. 30 caracteres).'
      );
      return;
    }
    if (!String(orgao || '').trim() || !String(numeroProcesso || '').trim()) {
      toast.error('Selecione o edital ou informe Órgão e Número do Processo reais antes de gerar a peça.');
      return;
    }
    setGerandoIa(true);

    const empresa = selectedCompany?.razaoSocial || 'Empresa Licitante Proponente';
    const rawCnpj = String(selectedCompany?.cnpj || '').replace(/\D/g, '');
    const cnpj =
      rawCnpj.length === 14
        ? rawCnpj.replace(/^(\d{2})(\d{3})(\d{3})(\d{4})(\d{2})$/, '$1.$2.$3/$4-$5')
        : selectedCompany?.cnpj || 'CNPJ conforme cadastro oficial';
    const compAny = selectedCompany as any;
    const cidadeUf =
      [compAny?.municipio || compAny?.cidade, compAny?.uf || compAny?.estado]
        .filter(Boolean)
        .join('/')
        .replace(/\bSao Paulo\b/gi, 'São Paulo')
        .replace(/\bBrasilia\b/gi, 'Brasília')
        .replace(/\bGoiania\b/gi, 'Goiânia')
        .replace(/\bBelem\b/gi, 'Belém') || 'Brasil';
    const endereco =
      compAny?.endereco ||
      [compAny?.logradouro, compAny?.bairro, cidadeUf].filter(Boolean).join(', ') ||
      'endereço registrado no Contrato Social e no SICAF';
    const representanteRaw =
      compAny?.qsa?.[0]?.nome ||
      compAny?.qsa?.[0]?.nome_rep_legal ||
      compAny?.representanteLegal ||
      compAny?.nome ||
      '';
    const representante =
      representanteRaw && representanteRaw.trim().toUpperCase() !== empresa.trim().toUpperCase()
        ? representanteRaw.trim()
        : 'Representante Legal (conforme Contrato Social)';

    let analiseIaPersonalizada = '';

    try {
      const metaTipoIa = ROTULO_TIPO_RECURSO[tipoPecaRecurso];
      const instrucaoTipo =
        tipoPecaRecurso === 'CONTRARRAZOES'
          ? 'ATENÇÃO: Esta peça é de CONTRARRAZÕES DE RECURSO (Art. 165, § 4º). A empresa cliente É A VENCEDORA/RECORRIDA e quer DEFENDER a decisão do Pregoeiro, pedindo o TOTAL IMPROVIMENTO do recurso do concorrente e a MANUTENÇÃO da habilitação/classificação vencedora. NUNCA peça reforma da decisão nem juízo de retratação contra a própria empresa!'
          : tipoPecaRecurso === 'RECONSIDERACAO'
            ? 'Esta peça é um PEDIDO DE RECONSIDERAÇÃO (Art. 165, II da Lei 14.133/2021) em favor da REQUERENTE pedindo a revisão do ato administrativo.'
            : 'ATENÇÃO: Esta peça é um RECURSO ADMINISTRATIVO (Art. 165, inciso I da Lei 14.133/2021). A empresa cliente É A RECORRENTE e busca a REFORMA da decisão e o PROVIMENTO do recurso. NUNCA redija texto de contrarrazões nem peça improvimento do recurso!';

      const promptBaseTipo =
        tipoPecaRecurso === 'CONTRARRAZOES'
          ? 'Você é especialista jurídico sênior em licitações sob a Lei 14.133/2021. Elabore CONTRARRAZÕES AO RECURSO ADMINISTRATIVO (Art. 165, § 4º) defendendo a empresa VENCEDORA/RECORRIDA e pedindo o TOTAL IMPROVIMENTO do recurso rival e a MANUTENÇÃO INTEGRAL da decisão de habilitação/classificação. NUNCA peça reforma da decisão nem juízo de retratação contra a própria vencedora.'
          : tipoPecaRecurso === 'RECONSIDERACAO'
            ? 'Você é especialista jurídico sênior em licitações sob a Lei 14.133/2021. Elabore fundamentação técnica objetiva de PEDIDO DE RECONSIDERAÇÃO (Art. 165, inciso II) pedindo a revisão do ato administrativo.'
            : 'Você é especialista jurídico sênior em licitações sob a Lei 14.133/2021. Elabore fundamentação técnica objetiva de RECURSO ADMINISTRATIVO (Art. 165, inciso I) em favor da empresa RECORRENTE, contestando a decisão administrativa e requerendo a sua REFORMA e o PROVIMENTO integral do recurso.';

      const contextoCompleto = [
        promptBaseTipo,
        instrucaoTipo,
        `Tipo da Peça: ${metaTipoIa.titulo}`,
        `Empresa: ${empresa} (CNPJ: ${cnpj})`,
        `Órgão: ${orgao || 'Administração Licitante'}`,
        `Processo: ${numeroProcesso || 'Edital Oficial'}`,
        `Modalidade: ${modalidade}`,
        objeto ? `Objeto: ${objeto}` : '',
        `Documento anexado: ${arquivoNome || 'Nenhum'}`,
        motivos ? `Fatos e motivos informados:\n${motivos}` : '',
        'REGRA INVIOLÁVEL DE VERACIDADE JURÍDICA: baseie a peça EXCLUSIVAMENTE nos fatos concretos informados e no documento anexado. NUNCA invente números de ata, datas de intimação, nomes de concorrentes ou números de acórdãos do TCU/STJ não fornecidos. Sem jurisprudência verificada informada, fundamente exclusivamente nos dispositivos expressos da Lei 14.133/2021.',
      ].filter(Boolean).join('\n');

      const resp = await lexApi.recurso({
        noticeId: editalSelecionadoId || undefined,
        motivoDesclassificacao:
          motivos ||
          (tipoPecaRecurso === 'CONTRARRAZOES'
            ? 'Defesa da habilitação e da proposta vencedora contra recurso meramente protelatório de concorrente'
            : 'Inabilitação indevida ou desclassificação desproporcional da proposta'),
        contextoAdicional: contextoCompleto,
      } as any);

      const data = resp?.data as any;
      if (data?.status === 'insufficient_evidence') {
        toast(data?.resposta || 'Adicione mais detalhes nos fatos/motivos para fundamentar a peça jurídica.', { icon: '⚠️' });
      } else if (data?.resposta || data?.content || data?.texto_recurso) {
        const respTxt = String(data?.resposta || data?.content || data?.texto_recurso).trim();
        // Proteção dupla: em Contrarrazões não aceitar reforma contra a vencedora; em Recurso não aceitar improvimento do próprio recurso
        const contradizContrarrazoes =
          tipoPecaRecurso === 'CONTRARRAZOES' &&
          /reforma integral da decis[aã]o|ju[ií]zo de retrata[cç][aã]o.*reconsiderando/i.test(respTxt);
        const contradizRecurso =
          tipoPecaRecurso === 'RECURSO' &&
          /total improvimento|manuten[cç][aã]o integral da decis[aã]o vencedora|empresa recorrida atendeu/i.test(respTxt);
        if (!contradizContrarrazoes && !contradizRecurso) {
          analiseIaPersonalizada = respTxt;
          toast.success('Fundamentação jurídica técnica elaborada com sucesso!');
        }
      }
    } catch {
      toast.error('Falha ao processar a fundamentação; minuta montada com modelo-base.');
    } finally {
      setGerandoIa(false);
    }

    const fundamentosPadraoContrarrazoes = [
      'A decisão proferida pelo(a) Pregoeiro(a) / Agente de Contratação encontra-se em absoluta conformidade com o Edital, com a Lei Federal nº 14.133/2021 e com a jurisprudência consolidada do Tribunal de Contas da União (TCU):',
      'a) Cumprimento Integral dos Requisitos Editalícios e Princípio da Vinculação ao Instrumento Convocatório (Art. 5º da Lei 14.133/2021): A Recorrida atendeu rigorosamente a todas as exigências de proposta e habilitação, não havendo qualquer vício capaz de invalidar sua vitória;',
      'b) Seleção da Proposta Mais Vantajosa e Formalismo Moderado (Art. 11, I e Art. 64 da Lei 14.133/2021; Acórdão 1.211/2021-TCU-Plenário): A Administração Pública não pode afastar a proposta mais vantajosa com base em alegações protelatórias ou formalismo exacerbado desprovido de prejuízo ao interesse público;',
      'c) Presunção de Legitimidade do Ato Administrativo e Exequibilidade Comprovada (Art. 59, § 2º da Lei 14.133/2021; Súmula 262/TCU): O recurso interposto carece de lastro probatório mínimo, devendo ser integralmente rejeitado para preservar a economicidade e a celeridade da contratação.',
    ].join('\n');

    const motivosLimpos = motivos.trim();
    const citaInexequibilidade = /inexequ|pre[cç]o\s+baixo|abaixo\s+do\s+estimado|planilha\s+de\s+custos|art\.?\s*59/i.test(motivosLimpos);
    const citaAtestado = /atestado|capacidade\s+t[ée]cnica|incompat[íi]vel|art\.?\s*67/i.test(motivosLimpos);
    const citaFormalismo = /firma|cart[óo]rio|autentica|dilig[êe]ncia|formalismo|art\.?\s*12|art\.?\s*64/i.test(motivosLimpos);

    const tesesBrutas: string[] = [];
    if (citaInexequibilidade) {
      tesesBrutas.push(
        'Inexequibilidade da Proposta e Dever de Comprovação Objetiva — Art. 59, inciso III e §§ 2º e 4º da Lei nº 14.133/2021; Súmula nº 262/TCU: A proposta manifestamente inexequível, sem demonstração documental por planilha de custos e formação de preços de sua viabilidade, viola a segurança contratual e impõe diligência obrigatória ou desclassificação.',
      );
    }
    if (citaAtestado) {
      tesesBrutas.push(
        'Qualificação Técnica e Compatibilidade Real do Atestado — Art. 67 da Lei nº 14.133/2021; Súmula nº 263/TCU: A habilitação técnica exige demonstração de aptidão pertinente e compatível em características, quantidades e prazos com o objeto licitado, sendo ilegal aceitar atestado dissociado do objeto ou desprovido de autenticidade válida.',
      );
    }
    if (citaFormalismo || tesesBrutas.length === 0) {
      tesesBrutas.push(
        'Vinculação ao Edital, Julgamento Objetivo e Formalismo Moderado — Art. 5º, Art. 12, inciso III e Art. 64 da Lei nº 14.133/2021; Acórdãos 1.211/2021 e 2.443/2021-TCU-Plenário: É dever da Administração observar estritamente as regras do edital e realizar diligência saneadora sempre que houver dúvida objetiva sobre a regularidade da proposta ou habilitação.',
      );
    }

    const letras = ['a)', 'b)', 'c)', 'd)'];
    const tesesDinamicasRecurso: string[] = [];
    if (motivosLimpos) {
      tesesDinamicasRecurso.push(`Fatos e fundamentos específicos apresentados pela Recorrente: ${motivosLimpos}`);
    }
    tesesBrutas.forEach((tese, idx) => {
      tesesDinamicasRecurso.push(`${letras[idx] || `${idx + 1}.`} ${tese}`);
    });

    const fundamentosPadraoRecurso = [
      'A decisão combatida diverge da Lei Federal nº 14.133/2021 e da jurisprudência consolidada do Tribunal de Contas da União (TCU):',
      ...tesesDinamicasRecurso,
    ].join('\n');

    const fundamentosJuridicos = analiseIaPersonalizada
      ? analiseIaPersonalizada
      : tipoPecaRecurso === 'CONTRARRAZOES'
        ? fundamentosPadraoContrarrazoes
        : fundamentosPadraoRecurso;

    const metaTipo = ROTULO_TIPO_RECURSO[tipoPecaRecurso];
    const dataExtenso = new Date().toLocaleDateString('pt-BR', { day: '2-digit', month: 'long', year: 'numeric' });
    const artigoPeca =
      tipoPecaRecurso === 'CONTRARRAZOES'
        ? 'as presentes'
        : 'o presente';
    const qualificacaoPolo = tipoPecaRecurso === 'CONTRARRAZOES' ? 'RECORRIDA' : 'RECORRENTE';
    const blocoTempestividade =
      tipoPecaRecurso === 'CONTRARRAZOES'
        ? 'As presentes Contrarrazões são plenamente tempestivas, uma vez que protocoladas rigorosamente dentro do prazo legal de 3 (três) dias úteis previsto no Artigo 165, § 4º da Lei nº 14.133/2021, contado da intimação / divulgação da interposição do recurso, observada a regra de contagem em dias úteis do Artigo 183 da mesma Lei.'
        : tipoPecaRecurso === 'RECONSIDERACAO'
          ? 'O presente Pedido de Reconsideração é plenamente tempestivo, interposto no prazo legal de 3 (três) dias úteis previsto no Artigo 165, inciso II da Lei nº 14.133/2021, nos termos do Artigo 183 da Lei Geral de Licitações.'
          : 'O presente Recurso Administrativo é plenamente tempestivo, interposto no prazo legal de 3 (três) dias úteis previsto no Artigo 165, inciso I da Lei nº 14.133/2021, observada a regra de contagem em dias úteis do Artigo 183 da Lei Geral de Licitações.';

    const blocoFatosPadrao =
      tipoPecaRecurso === 'CONTRARRAZOES'
        ? 'A Recorrida sagrou-se legitimamente vencedora e habilitada no certame após cumprir integralmente todas as exigências técnicas, fiscais e comerciais do Edital. Inconformada, empresa concorrente interpôs recurso desprovido de fundamento jurídico sólido, buscando tumultuar o certame e afastar a proposta mais vantajosa para a Administração.'
        : 'Durante a condução do certame, verificou-se manifesto descompasso entre a decisão proferida e as regras objetivas e cogentes estabelecidas no Edital e no Termo de Referência, resultando em afronta direta ao princípio do julgamento objetivo (Art. 5º da Lei 14.133/2021).';

    const blocoPedidos =
      tipoPecaRecurso === 'CONTRARRAZOES'
        ? [
          'Ante todo o exposto, requer respeitosamente a Vossa Senhoria:',
          'a) O recebimento e conhecimento das presentes Contrarrazões, por serem plenamente tempestivas (Art. 165, § 4º da Lei nº 14.133/2021);',
          'b) O TOTAL IMPROVIMENTO (não provimento) do Recurso Administrativo interposto pela empresa Recorrente, por absoluta falta de amparo fático e jurídico;',
          'c) A MANUTENÇÃO INTEGRAL da acertada decisão que declarou a Recorrida classificada e habilitada no certame;',
          'd) O regular prosseguimento do processo licitatório, com a consequente ADJUDICAÇÃO do objeto e HOMOLOGAÇÃO do certame em favor da Recorrida.',
        ]
        : tipoPecaRecurso === 'RECONSIDERACAO'
          ? [
            'Ante todo o exposto, requer respeitosamente a Vossa Senhoria:',
            'a) O conhecimento tempestivo do presente Pedido de Reconsideração (Art. 165, inciso II da Lei nº 14.133/2021);',
            'b) A reconsideração integral do ato impugnado, restaurando a plena legalidade e os direitos da Requerente;',
            'c) A atribuição de efeito suspensivo até decisão definitiva, nos termos do Art. 168 da Lei nº 14.133/2021.',
          ]
          : [
            'Ante todo o exposto, pugna-se pelo conhecimento e provimento do presente Recurso Administrativo para que:',
            'a) Seja atribuído Efeito Suspensivo ao certame, nos termos do Artigo 168 da Lei Federal nº 14.133/2021, até decisão terminativa;',
            'b) Seja exercido o Juízo de Retratação por este(a) Douto(a) Pregoeiro(a) / Agente de Contratação, reconsiderando-se a decisão recorrida;',
            'c) Caso não seja esse o entendimento de Vossa Senhoria, sejam os presentes autos encaminhados, com as razões recursais e eventuais contrarrazões, à Autoridade Superior competente para que promova a reforma integral da decisão (Art. 165, § 2º).',
          ];

    const texto = [
      `ILUSTRÍSSIMO(A) SENHOR(A) PREGOEIRO(A) / AGENTE DE CONTRATAÇÃO DA COMISSÃO DE CONTRATAÇÃO`,
      `ÓRGÃO LICITANTE: ${orgao.toUpperCase() || 'ADMINISTRAÇÃO PÚBLICA LICITANTE'}`,
      `PROCESSO LICITATÓRIO: ${modalidade.toUpperCase()} Nº ${numeroProcesso || 'S/N'}`,
      `OBJETO: ${objeto || 'Conforme especificado no instrumento convocatório'}`,
      '',
      `${qualificacaoPolo}: ${empresa.toUpperCase()}, pessoa jurídica de direito privado, inscrita no CNPJ/MF sob o nº ${cnpj}, com sede em ${endereco}, por intermédio de seu representante legal infra-assinado, vem, respeitosamente, à presença de Vossa Senhoria, com fundamento no ${metaTipo.fundamento} c/c Artigo 5º, inciso LV da Constituição Federal de 1988, apresentar tempestivamente ${artigoPeca}`,
      '',
      `                       ${metaTipo.titulo}`,
      `        ${metaTipo.subtitulo}`,
      '',
      tipoPecaRecurso === 'CONTRARRAZOES'
        ? 'em defesa da decisão proferida no certame em epígrafe e em resposta ao recurso interposto, pelas razões fáticas e jurídicas a seguir expostas:'
        : 'em face da decisão proferida na fase de propostas/habilitação no certame em epígrafe, pelas razões fáticas e jurídicas a seguir expostas:',
      '',
      '1. DA TEMPESTIVIDADE E DO CABIMENTO (ART. 165 E ART. 183 DA LEI 14.133/2021)',
      blocoTempestividade,
      '',
      tipoPecaRecurso === 'CONTRARRAZOES'
        ? '2. SÍNTESE DOS FATOS E DA CORREÇÃO DA DECISÃO ADMINISTRATIVA'
        : '2. DOS FATOS E DA VIOLAÇÃO AOS PRINCÍPIOS DA VINCULAÇÃO E DA ISONOMIA',
      motivos || blocoFatosPadrao,
      '',
      '3. DO DIREITO E DA JURISPRUDÊNCIA DO TRIBUNAL DE CONTAS DA UNIÃO (TCU)',
      fundamentosJuridicos,
      '',
      '4. DOS PEDIDOS',
      ...blocoPedidos,
      '',
      `Nestes termos, pede e espera deferimento.`,
      '',
      `${cidadeUf}, ${dataExtenso}.`,
      '',
      `_________________________________________________`,
      `${empresa.toUpperCase()}`,
      `CNPJ: ${cnpj}`,
      `Representante: ${representante}`,
    ].join('\n');

    setMinutaGerada(texto);
    setEtapaAnalise(4);
  };

  const handleCopiar = () => {
    if (!minutaGerada) return;
    navigator.clipboard.writeText(minutaGerada);
    setCopiado(true);
    setTimeout(() => setCopiado(false), 2000);
  };

  const handleExportarPdfTimbrado = () => {
    if (!minutaGerada) return;
    exportarPecaJuridicaPdf({
      tipoPeca: ROTULO_TIPO_RECURSO[tipoPecaRecurso].titulo,
      orgao: orgao || 'Administração Pública Licitante',
      modalidade: modalidade || 'Pregão Eletrônico',
      numeroEdital: numeroProcesso || 'Edital Oficial',
      objeto: objeto || 'Conforme instrumento convocatório',
      empresaNome: selectedCompany?.razaoSocial || 'Empresa Licitante Proponente',
      empresaCnpj: selectedCompany?.cnpj || '',
      empresaEndereco: selectedCompany?.endereco || [selectedCompany?.municipio, selectedCompany?.uf].filter(Boolean).join('/'),
      conteudo: minutaGerada,
    });
    toast.success('Peça jurídica pronta para salvar em PDF Timbrado!');
  };

  return (
    <div className="min-h-screen bg-[#F8FAFC] px-4 py-6 sm:px-8">
      <div className="mx-auto max-w-7xl space-y-6">
        {/* Cabeçalho */}
        <div className="flex flex-col justify-between gap-4 md:flex-row md:items-center">
          <div>
            <h1 className="text-3xl font-extrabold tracking-tight text-[#081C3A]">
              Análise e recursos
            </h1>
            <p className="mt-1 text-lg font-bold text-[#081C3A]">
              Revise documentos e acompanhe providências com clareza
            </p>
            <p className="mt-0.5 max-w-2xl text-sm text-slate-500">
              Envie o edital, impugnação ou recurso e organize os principais pontos e prazos da Lei 14.133/2021.
            </p>
          </div>

          <button
            type="button"
            onClick={() => fileRef.current?.click()}
            className="inline-flex items-center gap-2 self-start rounded-full bg-[#FF6600] px-6 py-3.5 text-sm font-bold text-white shadow-sm transition hover:bg-[#e55b00]"
          >
            Iniciar análise
            <ArrowRight className="h-4 w-4" />
          </button>
        </div>

        {/* Prazos legais em destaque */}
        <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
          <div className="flex items-center justify-between rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
            <div>
              <p className="text-xs font-bold uppercase text-slate-400">Prazo Recursal</p>
              <p className="mt-1 text-xl font-extrabold text-[#081C3A]">3 Dias Úteis</p>
              <p className="text-xs text-slate-500">Art. 165, I — Proposta e Habilitação</p>
            </div>
            <Clock className="h-6 w-6 text-[#0070C0]" />
          </div>
          <div className="flex items-center justify-between rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
            <div>
              <p className="text-xs font-bold uppercase text-slate-400">Contrarrazões</p>
              <p className="mt-1 text-xl font-extrabold text-[#FF6600]">3 Dias Úteis</p>
              <p className="text-xs text-slate-500">Art. 165, § 4º — Da intimação</p>
            </div>
            <Scale className="h-6 w-6 text-[#FF6600]" />
          </div>
          <div className="flex items-center justify-between rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
            <div>
              <p className="text-xs font-bold uppercase text-slate-400">Decisão da Autoridade</p>
              <p className="mt-1 text-xl font-extrabold text-[#081C3A]">10 Dias Úteis</p>
              <p className="text-xs text-slate-500">Art. 165, § 2º — Julgamento final</p>
            </div>
            <CheckCircle2 className="h-6 w-6 text-emerald-600" />
          </div>
        </div>

        {/* SELETOR DE EDITAL SALVO NO RADAR + TIPO DE PEÇA RECURSAL */}
        <div className="rounded-3xl border border-slate-200 bg-white p-5 shadow-sm grid grid-cols-1 lg:grid-cols-3 gap-4 items-end">
          <div className="lg:col-span-2">
            <EditalSelector
              value={editalSelecionadoId}
              label="Puxar automaticamente de um Edital Salvo no Radar"
              onSelectEdital={(edital: EditalOption) => {
                setEditalSelecionadoId(edital?.id || '');
                if (edital) {
                  setOrgao(edital.orgao || '');
                  setModalidade(edital.modalidade || 'Pregão Eletrônico');
                  setNumeroProcesso(edital.numeroEdital || edital.numeroControlePNCP || '');
                  setObjeto(edital.objeto || '');
                  setEtapaAnalise(2);
                  toast.success(`Dados do edital ${edital.numeroEdital || ''} preenchidos automaticamente!`);
                }
              }}
            />
          </div>
          <div>
            <label className="block text-[11px] font-extrabold uppercase tracking-wider text-slate-500 mb-1.5">
              Tipo de Documento Jurídico
            </label>
            <select
              value={tipoPecaRecurso}
              onChange={(e) => setTipoPecaRecurso(e.target.value as TipoPecaRecurso)}
              className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-xs font-bold text-[#081C3A] outline-none focus:border-[#0070C0]"
            >
              <option value="RECURSO">Recurso Administrativo — Contestar decisão</option>
              <option value="CONTRARRAZOES">Contrarrazões — Defender sua vitória</option>
              <option value="RECONSIDERACAO">Pedido de Reconsideração</option>
            </select>
          </div>
        </div>

        {/* 3 cards principais do modelo */}
        <div className="grid grid-cols-1 gap-5 lg:grid-cols-3">
          {/* Card 1: Upload */}
          <div className="rounded-3xl border border-slate-200 bg-white p-6 shadow-sm">
            <h2 className="text-base font-extrabold text-[#081C3A]">Envie seu documento</h2>
            <p className="mt-1 text-xs text-slate-500">
              Selecione o edital, impugnação ou recurso para iniciar a revisão.
            </p>

            <button
              type="button"
              onClick={() => fileRef.current?.click()}
              className="mt-4 flex w-full flex-col items-center justify-center rounded-2xl border-2 border-dashed border-slate-200 bg-slate-50/70 p-8 text-center transition hover:border-[#0070C0] hover:bg-blue-50/30"
            >
              <Upload className="h-8 w-8 text-[#0070C0]" />
              <p className="mt-3 text-xs font-bold text-[#081C3A]">
                {arquivoNome || 'Arraste o arquivo aqui ou clique para selecionar'}
              </p>
              <p className="mt-1 text-[11px] text-slate-400">Formatos aceitos: PDF, DOC, DOCX</p>
            </button>
            <input
              ref={fileRef}
              type="file"
              accept=".pdf,.doc,.docx"
              className="hidden"
              onChange={(e) => handleSelecionarArquivo(e.target.files?.[0])}
            />
          </div>

          {/* Card 2: Identificação do processo */}
          <form
            onSubmit={handleGerarMinuta}
            className="rounded-3xl border border-slate-200 bg-white p-6 shadow-sm"
          >
            <div className="flex items-center gap-2">
              <FileText className="h-5 w-5 text-[#0070C0]" />
              <h2 className="text-base font-extrabold text-[#081C3A]">Identificação do processo</h2>
            </div>

            <div className="mt-4 space-y-3">
              <input
                type="text"
                value={orgao}
                onChange={(e) => setOrgao(e.target.value)}
                placeholder="Órgão comprador"
                className="w-full rounded-xl border border-slate-200 px-3.5 py-2 text-xs outline-none focus:border-[#0070C0]"
              />
              <div className="grid grid-cols-2 gap-2">
                <input
                  type="text"
                  value={modalidade}
                  onChange={(e) => setModalidade(e.target.value)}
                  placeholder="Modalidade"
                  className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs outline-none focus:border-[#0070C0]"
                />
                <input
                  type="text"
                  value={numeroProcesso}
                  onChange={(e) => setNumeroProcesso(e.target.value)}
                  placeholder="Nº do processo"
                  className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs outline-none focus:border-[#0070C0]"
                />
              </div>
              <input
                type="text"
                value={objeto}
                onChange={(e) => setObjeto(e.target.value)}
                placeholder="Objeto da licitação"
                className="w-full rounded-xl border border-slate-200 px-3.5 py-2 text-xs outline-none focus:border-[#0070C0]"
              />
              <textarea
                rows={2}
                value={motivos}
                onChange={(e) => setMotivos(e.target.value)}
                placeholder="Descreva os fatos e pontos que precisam de recurso ou impugnação..."
                className="w-full rounded-xl border border-slate-200 px-3.5 py-2 text-xs outline-none focus:border-[#0070C0]"
              />
              <button
                type="submit"
                disabled={gerandoIa}
                className="inline-flex w-full items-center justify-center gap-2 rounded-full bg-[#0070C0] py-2.5 text-xs font-bold text-white transition hover:bg-[#005ea3] disabled:opacity-60 cursor-pointer"
              >
                {gerandoIa ? (
                  <>
                    <RefreshCw className="h-3.5 w-3.5 animate-spin" />
                    <span>Redigindo fundamentação jurídica técnica...</span>
                  </>
                ) : (
                  <>
                    <Scale className="h-3.5 w-3.5" />
                    <span>Elaborar Peça Jurídica</span>
                  </>
                )}
              </button>
            </div>
          </form>

          {/* Card 3: Acompanhamento da análise */}
          <div className="rounded-3xl border border-slate-200 bg-white p-6 shadow-sm">
            <h2 className="text-base font-extrabold text-[#081C3A]">Acompanhamento da análise</h2>

            <div className="mt-4 space-y-4">
              {[
                { passo: 1, titulo: 'Upload do documento', desc: 'Envie o edital ou peça processual.' },
                { passo: 2, titulo: 'Análise em andamento', desc: 'Identificando prazos e exigências.' },
                { passo: 3, titulo: 'Síntese pronta', desc: 'Resumo e pontos de atenção disponíveis.' },
                { passo: 4, titulo: 'Acompanhamento', desc: 'Minuta pronta para revisão e protocolo.' },
              ].map((item) => {
                const concluido = etapaAnalise >= item.passo;
                return (
                  <div key={item.passo} className="flex items-start gap-3">
                    <div
                      className={`mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full border-2 text-[10px] font-bold ${concluido
                        ? 'border-[#FF6600] bg-orange-50 text-[#FF6600]'
                        : 'border-slate-200 text-slate-400'
                        }`}
                    >
                      {item.passo}
                    </div>
                    <div>
                      <p className="text-xs font-bold text-[#081C3A]">{item.titulo}</p>
                      <p className="text-[11px] text-slate-500">{item.desc}</p>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </div>

        {/* Síntese e Pontos de atenção */}
        <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
          <div className="rounded-3xl border border-slate-200 bg-white p-6 shadow-sm">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <FileText className="h-5 w-5 text-[#0070C0]" />
                <h3 className="text-base font-extrabold text-[#081C3A]">Síntese e Minuta</h3>
              </div>
              {minutaGerada && (
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={handleExportarPdfTimbrado}
                    className="inline-flex items-center gap-1.5 rounded-full bg-[#081C3A] px-3 py-1.5 text-xs font-bold text-white hover:bg-slate-800 cursor-pointer"
                  >
                    <Download className="h-3.5 w-3.5 text-[#FF6600]" />
                    Baixar PDF Timbrado
                  </button>
                  <button
                    type="button"
                    onClick={handleCopiar}
                    className="inline-flex items-center gap-1.5 rounded-full bg-slate-100 px-3 py-1.5 text-xs font-bold text-[#081C3A] hover:bg-slate-200 cursor-pointer"
                  >
                    {copiado ? <Check className="h-3.5 w-3.5 text-emerald-600" /> : <Copy className="h-3.5 w-3.5" />}
                    {copiado ? 'Copiado' : 'Copiar texto'}
                  </button>
                </div>
              )}
            </div>
            <pre className="mt-4 whitespace-pre-wrap rounded-2xl bg-slate-50 p-4 font-sans text-xs leading-relaxed text-slate-700">
              {minutaGerada ||
                'Preencha os dados do processo ao lado e clique em "Elaborar Peça Jurídica" para gerar o texto pronto para revisão.'}
            </pre>
          </div>

          <div className="rounded-3xl border border-slate-200 bg-white p-6 shadow-sm">
            <div className="flex items-center gap-2">
              <AlertTriangle className="h-5 w-5 text-[#FF6600]" />
              <h3 className="text-base font-extrabold text-[#081C3A]">Pontos de atenção</h3>
            </div>
            <ul className="mt-4 space-y-2.5 text-xs text-slate-600">
              <li className="rounded-2xl bg-slate-50 p-3">
                <strong>Tempestividade:</strong> Manifeste a intenção de recorrer imediatamente após a declaração de vencedor no portal da disputa.
              </li>
              <li className="rounded-2xl bg-slate-50 p-3">
                <strong>Documentos comprobatórios:</strong> Anexe os atestados ou certidões citados antes de protocolar as razões finais.
              </li>
              <li className="rounded-2xl bg-slate-50 p-3">
                <strong>Revisão profissional:</strong> Use a minuta organizada como base estratégica e valide com seu responsável jurídico antes do envio.
              </li>
            </ul>
          </div>
        </div>
      </div>
    </div>
  );
}