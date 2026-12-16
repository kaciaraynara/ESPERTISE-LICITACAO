import React, { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  ShieldAlert,
  BookOpen,
  Trash2,
  Search,
  Loader2,
  Download,
  Network,
  AlertTriangle,
  CheckCircle2,
  Cpu,
  Upload,
  FileText,
  Building2,
  TrendingUp,
  Compass,
} from 'lucide-react';
import toast from 'react-hot-toast';
import { formatDateBrSafe } from '@/utils/formatDateBr';
import api, { concorrentesApi } from '@/services/api';
import { BrasilConcorrentesMap, type MapaUfItem } from '@/components/BrasilConcorrentesMap';
import { useCompany } from '@/contexts/CompanyContext';
import { ConcorrentesRankingPanel } from '../../components/ConcorrentesRankingPanel';
import { EditalSelector, EditalOption } from '@/components/EditalSelector';
import { formatCnpjMask, isValidCnpj, sanitizeCnpj } from '@/utils/cnpj';

function escapeHtml(text: string): string {
  return String(text || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function formatMoeda(valor: number | null | undefined): string {
  if (valor == null || Number.isNaN(Number(valor))) return 'Não informado';
  return `R$ ${Number(valor).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

export const ExpertiseIntelligencePage: React.FC = () => {
  const navigate = useNavigate();
  const { selectedCompany } = useCompany();
  const ataInputRef = useRef<HTMLInputElement | null>(null);
  const [cnpjs, setCnpjs] = useState<string[]>(['', '']);
  const [cnpjUnicoInput, setCnpjUnicoInput] = useState('');
  const [mostrarCamposAvancados, setMostrarCamposAvancados] = useState(false);
  const [checkExpandido, setCheckExpandido] = useState<string | null>(null);
  const [processoRef, setProcessoRef] = useState('');
  const [objetoEdital, setObjetoEdital] = useState('');
  const [codigoCatmat, setCodigoCatmat] = useState('');
  const [aba, setAba] = useState<'dossie' | 'vinculos' | 'motores'>('dossie');
  const [carregando, setCarregando] = useState(false);
  const [buscandoSugestoes, setBuscandoSugestoes] = useState(false);
  const [extraindoAta, setExtraindoAta] = useState(false);
  const [resultado, setResultado] = useState<any | null>(null);
  const [editalSelecionadoId, setEditalSelecionadoId] = useState<string>('');
  const [escopoRegiao, setEscopoRegiao] = useState<'UF' | 'BRASIL'>('UF');
  const [sugeridosAuto, setSugeridosAuto] = useState<Array<{ cnpj: string; razaoSocial: string; uf?: string; totalVitorias?: number; origemAmostra?: string }>>([]);
  const [disputaPncp, setDisputaPncp] = useState<any | null>(null);
  const [mostrarGuiaAudit, setMostrarGuiaAudit] = useState<boolean>(true);
  const [mostrarItensDisputa, setMostrarItensDisputa] = useState(false);
  const [origemDescobertaMsg, setOrigemDescobertaMsg] = useState<string>('');
  const [contratoExpandido, setContratoExpandido] = useState<Record<string, boolean>>({});
  const [cnaesExpandidos, setCnaesExpandidos] = useState<Record<string, boolean>>({});
  const [mapaPorUf, setMapaPorUf] = useState<MapaUfItem[]>([]);
  const [ufMapaFiltro, setUfMapaFiltro] = useState<string>('');
  const [cnaesSelecionados, setCnaesSelecionados] = useState<string[]>([]);





  const removerCnpj = (idx: number) => {
    if (cnpjs.length <= 1) return;
    setCnpjs(cnpjs.filter((_, i) => i !== idx));
  };

  const executarInteligencia = async (cnpjsOverride?: string[] | React.MouseEvent, silencioso = false, processoOverride?: string, objetoOverride?: string) => {
    const listaBase = Array.isArray(cnpjsOverride) ? cnpjsOverride : cnpjs;
    const validos = Array.from(
      new Set(
        listaBase
          .map((c) => sanitizeCnpj(c))
          .filter((c) => isValidCnpj(c, { optional: false }))
      )
    );

    if (validos.length === 0) {
      if (!silencioso) toast.error('Informe ao menos um CNPJ válido para iniciar a auditoria.');
      return;
    }

    const refFinal = (processoOverride !== undefined ? processoOverride : processoRef).trim();
    setCarregando(true);
    try {
      const lote = validos.slice(0, 8);
      const resp = await api.post(
        '/concorrentes/integridade',
        {
          cnpjs: lote,
          processoRef: refFinal || undefined,
          objetoEdital: (objetoOverride !== undefined ? objetoOverride : objetoEdital).trim() || undefined,
          codigoCatmat: codigoCatmat.trim() || undefined,
        },
        { timeout: 65000 }
      );
      setResultado(resp.data?.data || null);
      if (!silencioso) toast.success('Investigação concluída com sucesso.');
    } catch (err: any) {
      const msgErro =
        err?.response?.data?.message ||
        err?.response?.data?.error ||
        (err?.code === 'ECONNABORTED'
          ? 'A consulta demorou mais que o esperado nos portais públicos. Tente com menos CNPJs selecionados.'
          : 'Não foi possível concluir a investigação no momento. Tente novamente em instantes.');
      if (!silencioso) toast.error(msgErro);
    } finally {
      setCarregando(false);
    }
  };

  const cnaesDisponiveisEmpresa = (() => {
    const compAny = selectedCompany as any;
    const lista: Array<{ codigo: string; principal: boolean }> = [];
    const seen = new Set<string>();
    const princ = String(compAny?.cnaePrincipal || compAny?.cnae_principal || '').replace(/\D/g, '').slice(0, 7);
    if (princ.length >= 4) { seen.add(princ); lista.push({ codigo: princ, principal: true }); }
    for (const s of (Array.isArray(compAny?.cnaesSecundarios) ? compAny.cnaesSecundarios : [])) {
      const code = String(typeof s === 'object' ? (s?.codigo || s?.id || '') : s).replace(/\D/g, '').slice(0, 7);
      if (code.length >= 4 && !seen.has(code)) { seen.add(code); lista.push({ codigo: code, principal: false }); }
    }
    return lista;
  })();

  const carregarConcorrentesAutomatico = async (
    orgaoCnpj?: string, processoTexto?: string, objetoTexto?: string, numeroControlePNCP?: string,
    ufEditalParam?: string, cnaesOverride?: string[], ufOverrideMapa?: string
  ) => {
    const compAny = selectedCompany as any;
    const cnaesAtivos = (cnaesOverride && cnaesOverride.length > 0)
      ? cnaesOverride
      : (cnaesSelecionados.length > 0 ? cnaesSelecionados : cnaesDisponiveisEmpresa.map((x) => x.codigo));
    const cnae = cnaesAtivos[0] || String(compAny?.cnaePrincipal || compAny?.cnae_principal || compAny?.palavrasChave?.[0] || '').trim();
    const cnaesSec = cnaesAtivos.length > 1
      ? cnaesAtivos.slice(1).join(',')
      : (Array.isArray(compAny?.cnaesSecundarios) ? compAny.cnaesSecundarios.join(',') : '');
    const uf = String(ufOverrideMapa !== undefined ? ufOverrideMapa : (ufMapaFiltro || ufEditalParam || compAny?.estado || compAny?.uf || compAny?.ufSede || '')).trim().toUpperCase();
    const ownCnpj = String(compAny?.cnpj || '').replace(/\D/g, '');
    if (!cnae && !orgaoCnpj && !numeroControlePNCP) return;

    setBuscandoSugestoes(true);
    setResultado(null);
    setSugeridosAuto([]);
    setCnpjs([]);
    setOrigemDescobertaMsg('');
    if (numeroControlePNCP) setDisputaPncp(null);
    try {
      let listaFinal: Array<{ cnpj: string; razaoSocial: string; uf?: string; totalVitorias?: number; origemAmostra?: string }> = [];

      if (numeroControlePNCP) {
        try {
          const pncpRes = await concorrentesApi.pncpCompra({
            numeroControlePNCP,
            ownCnpj: ownCnpj || undefined,
          });
          const d = pncpRes?.data?.data;
          if (d) setDisputaPncp(d);
          const daAta = Array.isArray(d?.participantesAta)
            ? d.participantesAta.map((p: any) => ({
                cnpj: p.cnpj,
                razaoSocial: p.razaoSocial || 'Participante identificado na ata',
                totalVitorias: 0,
                origemAmostra: 'ATA_PNCP',
              }))
            : [];
          const dosResultados = Array.isArray(d?.vencedoresCompra) ? d.vencedoresCompra : [];
          listaFinal = [...daAta, ...dosResultados];
          if (listaFinal.length > 0) {
            setOrigemDescobertaMsg('Participantes reais identificados diretamente na ata e nos resultados desta licitação.');
          }
        } catch {
          // Segue para descoberta por orgao/CNAE
        }
      }

      if (listaFinal.length < 6) {
        const res = await concorrentesApi.descoberta({
          cnae: cnae || undefined,
          cnaesSecundarios: cnaesSec || undefined,
          cnaes: cnaesAtivos.length > 0 ? cnaesAtivos.join(',') : undefined,
          uf: (ufOverrideMapa || (escopoRegiao === 'UF' && uf)) ? uf : undefined,
          apenasUf: Boolean(ufOverrideMapa) || (escopoRegiao === 'UF' && Boolean(uf)),
          orgaoCnpj: orgaoCnpj ? sanitizeCnpj(orgaoCnpj) : undefined,
          ownCnpj: ownCnpj || undefined,
          objetoEdital: objetoTexto || undefined,
        });
        const listaDesc = res?.data?.data?.concorrentesCnae || [];
        if (Array.isArray(res?.data?.data?.mapaPorUf)) setMapaPorUf(res.data.data.mapaPorUf);
        const vistos = new Set(listaFinal.map((x) => x.cnpj));
        for (const item of listaDesc) {
          if (item?.cnpj && !vistos.has(item.cnpj)) {
            vistos.add(item.cnpj);
            listaFinal.push(item);
          }
        }
        // Fallback automatico para todo o Brasil caso o filtro regional venha vazio
        if (listaFinal.length === 0 && escopoRegiao === 'UF' && uf) {
          const resBr = await concorrentesApi.descoberta({
            cnae: cnae || undefined,
            cnaesSecundarios: cnaesSec || undefined,
            cnaes: cnaesAtivos.length > 0 ? cnaesAtivos.join(',') : undefined,
            apenasUf: false,
            orgaoCnpj: orgaoCnpj ? sanitizeCnpj(orgaoCnpj) : undefined,
            ownCnpj: ownCnpj || undefined,
            objetoEdital: objetoTexto || undefined,
          });
          if (Array.isArray(resBr?.data?.data?.mapaPorUf)) setMapaPorUf(resBr.data.data.mapaPorUf);
          for (const item of resBr?.data?.data?.concorrentesCnae || []) {
            if (item?.cnpj && !vistos.has(item.cnpj)) {
              vistos.add(item.cnpj);
              listaFinal.push(item);
            }
          }
        }
      }

      if (listaFinal.length === 0) return;

      if (!numeroControlePNCP || !listaFinal.some((x) => x.origemAmostra === 'ATA_PNCP' || x.origemAmostra === 'RESULTADO_COMPRA_PNCP')) {
        const temVencedorOrgao = listaFinal.some((x) => x.origemAmostra === 'VENCEDOR_ORGAO_REAL' || x.origemAmostra === 'VENCEDOR_OBJETO_PNCP' || Number(x.totalVitorias) > 0);
        setOrigemDescobertaMsg(
          temVencedorOrgao
            ? 'Este edital ainda não possui ata publicada. Exibindo empresas com contratos comprovados no mesmo objeto ou órgão e fornecedores ativos do ramo.'
            : 'Exibindo empresas ativas neste mesmo ramo como referência. Para auditar exatamente quem deu lances neste pregão, importe a Ata da Sessão em PDF acima.'
        );
      }

      setSugeridosAuto(listaFinal);
      const comHistorico = listaFinal.filter(
        (x) =>
          x.origemAmostra === 'ATA_PNCP' ||
          x.origemAmostra === 'RESULTADO_COMPRA_PNCP' ||
          x.origemAmostra === 'VENCEDOR_ORGAO_REAL' ||
          x.origemAmostra === 'VENCEDOR_OBJETO_PNCP' ||
          Number(x.totalVitorias || 0) > 0
      );
      const cnpjsHist = new Set(comHistorico.map((x) => x.cnpj));
      const baseIniciais = [
        ...comHistorico,
        ...listaFinal.filter((x) => !cnpjsHist.has(x.cnpj)),
      ];
      const iniciais = baseIniciais
        .slice(0, 8)
        .map((x: any) => formatCnpjMask(x.cnpj))
        .filter((x: string) => isValidCnpj(sanitizeCnpj(x), { optional: false }));

      if (iniciais.length > 0) {
        setCnpjs(iniciais);
        await executarInteligencia(iniciais, true, processoTexto, objetoTexto);
      }
    } catch {
      // Silencioso no carregamento automatico
    } finally {
      setBuscandoSugestoes(false);
    }
  };

  const handleSelectEdital = (edital: EditalOption) => {
    setEditalSelecionadoId(edital.id);
    const numFormatado = [edital.modalidade, edital.numeroEdital].filter(Boolean).join(' ');
    const refTexto = [numFormatado, edital.orgao].filter(Boolean).join(' - ');
    const objTexto = String(edital.objeto || '').trim();
    setProcessoRef(refTexto);
    setObjetoEdital(objTexto);
    const matchUf = String(edital.orgao || '').match(/\b[-/]\s*([A-Z]{2})\b/);
    const ufEdital = String((edital as any).uf || (matchUf ? matchUf[1] : '') || '').trim().toUpperCase();
    void carregarConcorrentesAutomatico(edital.cnpjOrgao, refTexto, objTexto, edital.numeroControlePNCP, ufEdital);
  };

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const paramCnpjs = (params.get('cnpjs') || '')
      .split(',')
      .map((x) => formatCnpjMask(x.trim()))
      .filter((x) => isValidCnpj(sanitizeCnpj(x), { optional: false }));

    if (paramCnpjs.length > 0) {
      setCnpjs(paramCnpjs);
      void executarInteligencia(paramCnpjs, true);
      return;
    }

    void carregarConcorrentesAutomatico();
  }, [selectedCompany, escopoRegiao]);

  const handleImportarAtaPdf = async (file?: File) => {
    if (!file) return;
    if (!file.name.toLowerCase().endsWith('.pdf') && file.type !== 'application/pdf') {
      toast.error('Selecione um arquivo PDF válido da Ata da Sessão ou Termo de Julgamento.');
      return;
    }

    setExtraindoAta(true);
    try {
      const base64 = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result || ''));
        reader.onerror = () => reject(new Error('Falha ao ler arquivo PDF'));
        reader.readAsDataURL(file);
      });

      const resp = await concorrentesApi.extrairAta({
        fileBase64: base64,
        fileName: file.name,
        ownCnpj: selectedCompany?.cnpj,
      });

      const extraidos: string[] = (resp.data?.data?.cnpjs || []).slice(0, 12);
      if (extraidos.length === 0) {
        toast.error('Nenhum CNPJ de concorrente válido foi encontrado neste PDF.');
        return;
      }

      setCnpjs(extraidos);
      toast.success(`${extraidos.length} CNPJ(s) extraído(s) da Ata. Iniciando auditoria automática...`);
      await executarInteligencia(extraidos);
    } catch (err: any) {
      toast.error(err?.response?.data?.message || 'Erro ao processar o PDF da Ata.');
    } finally {
      setExtraindoAta(false);
      if (ataInputRef.current) ataInputRef.current.value = '';
    }
  };

  const temAchadosRelevantes = Boolean(
    resultado &&
      ((Array.isArray(resultado.indiciosOperacionais) && resultado.indiciosOperacionais.length > 0) ||
        (Array.isArray(resultado.indicios) && resultado.indicios.length > 0) ||
        (Array.isArray(resultado.conexoes) && resultado.conexoes.length > 0))
  );

  const handleGerarRecursoComProvas = () => {
    if (!resultado) return;
    const linhasFatos: string[] = [];

    if (Array.isArray(resultado.empresas) && resultado.empresas.length > 0) {
      linhasFatos.push(
        'EMPRESAS AUDITADAS:',
        ...resultado.empresas.map(
          (e: any) =>
            `- ${e.razaoSocial} (CNPJ ${formatCnpjMask(e.cnpj)}) | Situação Cadastral: ${e.situacaoCadastral} | Capital Social: ${formatMoeda(e.capitalSocial)} | Endereço: ${e.endereco || 'Não informado'} | Sócios: ${(e.socios || []).map((s: any) => (typeof s === 'string' ? s : s?.nome)).filter(Boolean).join(', ') || e.titularIndividual || 'Não informados'} | Contas Públicas: ${e.tcuStatus} | Sanções: ${e.cguStatus}`
        )
      );
    }

    if (Array.isArray(resultado.indiciosOperacionais) && resultado.indiciosOperacionais.length > 0) {
      linhasFatos.push(
        '',
        'INDÍCIOS OPERACIONAIS DETECTADOS (RECEITA FEDERAL / QUADRO SOCIETÁRIO):',
        ...resultado.indiciosOperacionais.map(
          (op: any) => `- [${op.severidade}] ${op.titulo}: ${op.descricao} (${op.baseLegal})`
        )
      );
    }

    if (Array.isArray(resultado.indicios) && resultado.indicios.length > 0) {
      linhasFatos.push(
        '',
        'ACHADOS DE INTEGRIDADE E CONEXÕES SOCIETÁRIAS:',
        ...resultado.indicios.map((ind: any) => `- [${ind.severidade}] ${ind.titulo}: ${ind.detalhe}`)
      );
    }

    if (Array.isArray(resultado.conexoes) && resultado.conexoes.length > 0) {
      linhasFatos.push(
        '',
        'CONEXÕES MAPEADAS:',
        ...resultado.conexoes.map((c: any) => `- ${c.tipo}: ${c.origem} <-> ${c.destino} (${c.detalhe})`)
      );
    }

    linhasFatos.push(
      '',
      'FUNDAMENTAÇÃO JURÍDICA SUGERIDA:',
      '- Art. 14, Art. 155 e Art. 165 da Lei nº 14.133/2021; Art. 36 da Lei nº 12.529/2011; Acórdão nº 1.793/2011-Plenário TCU (indícios múltiplos de conluio, identidade de endereço, telefone, sócios ou parentesco).'
    );

    const payload = {
      orgao: '',
      numeroProcesso: processoRef.trim() || '',
      objeto: 'Apuração de indícios objetivos de vínculo societário/operacional entre licitantes',
      motivos: linhasFatos.join('\n'),
    };

    sessionStorage.setItem('expertise_recurso_provas_auditoria', JSON.stringify(payload));
    navigate('/fornecedor/recursos', { state: { provasAuditoria: payload } });
  };

  const baixarRelatorioPdf = () => {
    if (!resultado) return;
    const html = `<!DOCTYPE html>
<html lang="pt-BR">
<head>
  <meta charset="UTF-8" />
  <title>Expertise Intelligence - Relatório Técnico de Concorrentes</title>
  <style>
    @page { size: A4; margin: 16mm; }
    body { font-family: Arial, sans-serif; color: #0f172a; line-height: 1.5; }
    .top { display: flex; justify-content: space-between; align-items: center; border-bottom: 3px solid #F97316; padding-bottom: 10px; margin-bottom: 16px; }
    .top img { height: 44px; }
    h1 { font-size: 17px; color: #081C3A; margin: 0 0 6px; }
    h2 { font-size: 13px; color: #081C3A; border-left: 4px solid #F97316; padding-left: 8px; margin-top: 16px; text-transform: uppercase; }
    .aviso { font-size: 11px; background: #fff7ed; border: 1px solid #fed7aa; padding: 10px; border-radius: 6px; margin: 10px 0; }
    li { font-size: 12px; margin-bottom: 6px; }
  </style>
</head>
<body>
  <div class="top">
    <img src="${window.location.origin}/assets/logo-expertise.png" alt="Expertise Licitatoria" />
    <div style="text-align:right;font-size:11px;color:#475569;">
      <strong>EXPERTISE INTELLIGENCE</strong><br/>
      Auditoria Estratégica e Investigação de Concorrentes<br/>
      ${new Date().toLocaleString('pt-BR')}
    </div>
  </div>
  <h1>Relatório Técnico de Análise de Concorrentes</h1>
  ${processoRef ? `<p style="font-size:12px;"><strong>Certame / Processo:</strong> ${escapeHtml(processoRef)}</p>` : ''}
  <p style="font-size:13px;"><strong>Grau de Atenção:</strong> ${escapeHtml(resultado.nivelRisco)} (${resultado.indiceRisco}%)</p>
  <div class="aviso">${escapeHtml(resultado.avisoLegal)}</div>
  <h2>1. Análise Individual das Empresas</h2>
  <ul>${(resultado.empresas || []).map((e: any) => `<li><strong>${escapeHtml(e.razaoSocial)}</strong> (${escapeHtml(formatCnpjMask(e.cnpj))}) — Situação: ${escapeHtml(e.situacaoCadastral)} | Porte: ${escapeHtml(e.porte || 'N/I')} | Capital Social: ${escapeHtml(formatMoeda(e.capitalSocial))} | Vitórias 12m: ${e.atuacaoLicitacoes?.totalContratos || 0} (${escapeHtml(formatMoeda(e.atuacaoLicitacoes?.valorTotalContratado || 0))}) | Idoneidade: ${escapeHtml(e.tcuStatus)} | Defesa Econômica: ${escapeHtml(e.cadeStatus || 'Não consultado')}</li>`).join('')}</ul>
  <h2>2. Indícios Objetivos e Vínculos</h2>
  <ul>${(resultado.indicios || []).length ? resultado.indicios.map((i: any) => `<li>[${escapeHtml(i.severidade)}] <strong>${escapeHtml(i.titulo)}:</strong> ${escapeHtml(i.detalhe)}</li>`).join('') : '<li>Nenhum indício crítico identificado entre os CNPJs consultados.</li>'}</ul>
  <h2>3. Como Agir na Disputa (Estratégia)</h2>
  <ul>${(resultado.recomendacoesEstrategicas || []).map((r: string) => `<li>${escapeHtml(r)}</li>`).join('')}</ul>
  <script>window.onload = function(){ window.print(); };</script>
</body>
</html>`;
    const w = window.open('', '_blank');
    if (w) {
      w.document.write(html);
      w.document.close();
    }
  };

  const indice = resultado?.indiceRisco ?? 0;
  const corRisco =
    resultado?.nivelRisco === 'Elevado'
      ? '#dc2626'
      : resultado?.nivelRisco === 'Moderado'
      ? '#f59e0b'
      : '#16a34a';

  return (
    <div className="mx-auto max-w-7xl space-y-6 p-4 pb-24 md:p-6 md:pb-24">
      {/* Cabecalho */}
      <div className="flex flex-col justify-between gap-4 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm md:flex-row md:items-center">
        <div className="flex items-center gap-3">
          <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-[#081C3A] text-[#F97316]">
            <ShieldAlert className="h-6 w-6" />
          </div>
          <div>
            <h1 className="text-xl font-extrabold text-[#081C3A]">
              Auditoria de Concorrentes
            </h1>
            <p className="text-xs text-slate-500">
              Análise completa de concorrentes: histórico de vitórias, atuação em órgãos públicos, sanções oficiais e verificação de possíveis vínculos.
            </p>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex rounded-xl border border-slate-200 bg-slate-50 p-0.5 text-xs font-bold">
            <button
              type="button"
              onClick={() => setEscopoRegiao('UF')}
              className={`px-2.5 py-1.5 rounded-lg cursor-pointer ${escopoRegiao === 'UF' ? 'bg-[#081C3A] text-white' : 'text-slate-600'}`}
            >
              Minha Região ({(selectedCompany as any)?.estado || (selectedCompany as any)?.uf || 'UF'})
            </button>
            <button
              type="button"
              onClick={() => setEscopoRegiao('BRASIL')}
              className={`px-2.5 py-1.5 rounded-lg cursor-pointer ${escopoRegiao === 'BRASIL' ? 'bg-[#081C3A] text-white' : 'text-slate-600'}`}
            >
              Todo o Brasil
            </button>
          </div>
          <input
            ref={ataInputRef}
            type="file"
            accept=".pdf,application/pdf"
            className="hidden"
            onChange={(e) => handleImportarAtaPdf(e.target.files?.[0])}
          />
          <button
            type="button"
            onClick={() => ataInputRef.current?.click()}
            disabled={extraindoAta || carregando}
            className="inline-flex items-center gap-1.5 rounded-xl bg-[#F97316] px-3.5 py-2 text-xs font-bold text-white hover:bg-orange-600 disabled:opacity-60"
          >
            {extraindoAta ? <Loader2 className="h-4 w-4 animate-spin" /> : <Upload className="h-4 w-4" />}
            Importar Ata da Sessão (PDF)
          </button>
          
          {temAchadosRelevantes && (
            <button
              type="button"
              onClick={handleGerarRecursoComProvas}
              className="inline-flex items-center gap-1.5 rounded-xl border border-rose-600 bg-rose-50 px-3.5 py-2 text-xs font-bold text-rose-700 hover:bg-rose-100"
            >
              <FileText className="h-4 w-4" />
              Gerar Recurso com Estas Provas (Art. 165)
            </button>
          )}
          <button
            type="button"
            onClick={() => setMostrarGuiaAudit((v) => !v)}
            className="inline-flex items-center gap-1.5 rounded-xl border border-blue-200 bg-blue-50 px-3 py-2 text-xs font-bold text-[#0070C0] hover:bg-blue-100 cursor-pointer"
          >
            <BookOpen className="h-4 w-4" />
            {mostrarGuiaAudit ? 'Ocultar guia' : 'Como ler esta auditoria?'}
          </button>
          {resultado && (
            <button
              type="button"
              onClick={baixarRelatorioPdf}
              className="inline-flex items-center gap-1.5 rounded-xl bg-[#081C3A] px-4 py-2 text-xs font-bold text-white hover:bg-slate-800"
            >
              <Download className="h-4 w-4 text-[#F97316]" />
              Relatório PDF
            </button>
          )}
        </div>
      </div>

      {mostrarGuiaAudit && (
        <div className="rounded-2xl border border-blue-200 bg-blue-50/60 p-5 text-xs text-slate-700 space-y-2.5">
          <div className="font-extrabold text-[#081C3A] text-sm">
            Guia Didático: como interpretar esta Auditoria na prática
          </div>
          <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
            <div className="rounded-xl bg-white/90 border border-blue-100 p-3">
              <strong className="block text-[#081C3A] mb-1">1. O que é investigado</strong>
              <p className="leading-relaxed text-slate-600">
                Conferimos se cada concorrente está ativo, quem são seus sócios, qual o porte e capital social, seu histórico real de vendas públicas e se há alguma punição que o impeça de licitar.
              </p>
            </div>
            <div className="rounded-xl bg-white/90 border border-blue-100 p-3">
              <strong className="block text-[#081C3A] mb-1">2. Atenção aos vínculos entre concorrentes</strong>
              <p className="leading-relaxed text-slate-600">
                Quando duas empresas na mesma disputa compartilham endereço, telefone, sócios ou parentes próximos, há indício objetivo de risco competitivo que merece atenção redobrada.
              </p>
            </div>
            <div className="rounded-xl bg-white/90 border border-blue-100 p-3">
              <strong className="block text-[#081C3A] mb-1">3. Como agir se houver irregularidade</strong>
              <p className="leading-relaxed text-slate-600">
                Se forem encontrados indícios graves ou empresas impedidas de contratar, você pode exportar o relatório ou clicar em <strong>Gerar Recurso com Estas Provas</strong> com um clique.
              </p>
            </div>
          </div>
        </div>
      )}

      {disputaPncp && (disputaPncp.vencedoresCompra?.length > 0 || disputaPncp.participantesAta?.length > 0) && (
        <div className="rounded-2xl border border-emerald-200 bg-emerald-50/60 p-4 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-sm font-extrabold text-[#081C3A]">
                Resultado da Disputa Encerrada
              </h2>
              <p className="text-xs text-slate-600">
                Vencedores homologados, valores fechados e participantes identificados {disputaPncp.ataEncontrada ? `na ${disputaPncp.ataEncontrada}` : 'neste edital'}.
              </p>
            </div>
            {disputaPncp.itensDetalhados?.length > 0 && (
              <button
                type="button"
                onClick={() => setMostrarItensDisputa((v) => !v)}
                className="rounded-xl border border-emerald-300 bg-white px-3 py-1.5 text-xs font-bold text-emerald-900 hover:bg-emerald-100 cursor-pointer"
              >
                {mostrarItensDisputa ? 'Ocultar itens' : `Ver itens vencidos (${disputaPncp.itensDetalhados.length})`}
              </button>
            )}
          </div>

          <div className="grid grid-cols-2 gap-2 md:grid-cols-4">
            <div className="rounded-xl border border-emerald-200 bg-white p-2.5">
              <div className="text-[11px] font-semibold text-slate-500">Itens Homologados</div>
              <div className="text-sm font-extrabold text-[#081C3A]">
                {disputaPncp.resumoDisputa?.itensHomologados ?? 0} / {disputaPncp.resumoDisputa?.totalItens ?? 0}
              </div>
            </div>
            <div className="rounded-xl border border-emerald-200 bg-white p-2.5">
              <div className="text-[11px] font-semibold text-slate-500">Valor Total Homologado</div>
              <div className="text-sm font-extrabold text-emerald-700">
                {formatMoeda(disputaPncp.resumoDisputa?.valorTotalHomologado || 0)}
              </div>
            </div>
            <div className="rounded-xl border border-emerald-200 bg-white p-2.5">
              <div className="text-[11px] font-semibold text-slate-500">Economia vs Estimado</div>
              <div className="text-sm font-extrabold text-[#081C3A]">
                {disputaPncp.resumoDisputa?.economiaPercentual != null ? `${disputaPncp.resumoDisputa.economiaPercentual}%` : 'Não informado'}
              </div>
            </div>
            <div className="rounded-xl border border-emerald-200 bg-white p-2.5">
              <div className="text-[11px] font-semibold text-slate-500">Participantes na Ata</div>
              <div className="text-sm font-extrabold text-[#081C3A]">
                {disputaPncp.participantesAta?.length ?? 0}
              </div>
            </div>
          </div>

          {disputaPncp.vencedoresCompra?.length > 0 && (
            <div className="space-y-1.5">
              <div className="text-[11px] font-bold uppercase tracking-wide text-emerald-900">Vencedores por valor ganho (clique para auditar):</div>
              <div className="flex flex-wrap gap-2">
                {disputaPncp.vencedoresCompra.map((v: any) => (
                  <button
                    key={v.cnpj}
                    type="button"
                    onClick={() => {
                      const masked = formatCnpjMask(v.cnpj);
                      const next = Array.from(new Set([...cnpjs.filter(Boolean), masked])).slice(0, 15);
                      setCnpjs(next);
                      void executarInteligencia(next);
                    }}
                    className="rounded-xl border border-emerald-300 bg-white px-3 py-1.5 text-left text-xs hover:bg-emerald-100 cursor-pointer"
                  >
                    <span className="font-bold text-[#081C3A]">{v.razaoSocial}</span>
                    <span className="text-slate-500"> · {formatCnpjMask(v.cnpj)}</span>
                    <span className="ml-1.5 font-extrabold text-emerald-700">{formatMoeda(v.valorTotal)}</span>
                    <span className="text-slate-500"> ({v.totalVitorias} {v.totalVitorias === 1 ? 'item' : 'itens'})</span>
                  </button>
                ))}
              </div>
            </div>
          )}

          {mostrarItensDisputa && disputaPncp.itensDetalhados?.length > 0 && (
            <div className="overflow-x-auto rounded-xl border border-emerald-200 bg-white">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-slate-200 bg-slate-50 text-[11px] font-bold text-slate-600">
                  <tr>
                    <th className="p-2">Item</th>
                    <th className="p-2">Descrição</th>
                    <th className="p-2">Vencedor</th>
                    <th className="p-2 text-right">Estimado</th>
                    <th className="p-2 text-right">Homologado</th>
                    <th className="p-2 text-right">Desconto</th>
                  </tr>
                </thead>
                <tbody>
                  {disputaPncp.itensDetalhados.map((it: any) => (
                    <tr key={it.numeroItem} className="border-b border-slate-100">
                      <td className="p-2 font-bold text-[#081C3A]">#{it.numeroItem}</td>
                      <td className="p-2 max-w-xs truncate text-slate-700" title={it.descricao}>{it.descricao}</td>
                      <td className="p-2 text-slate-700">{it.vencedorNome || 'Sem vencedor'}</td>
                      <td className="p-2 text-right text-slate-500">{formatMoeda(it.valorTotalEstimado)}</td>
                      <td className="p-2 text-right font-bold text-emerald-700">{formatMoeda(it.valorTotalHomologado)}</td>
                      <td className="p-2 text-right font-semibold text-[#081C3A]">
                        {it.descontoPercentual != null ? `${it.descontoPercentual}%` : '—'}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {sugeridosAuto.length > 0 && (
        <div className="rounded-2xl border border-blue-200 bg-blue-50/70 p-4">
          <div className="flex items-center justify-between gap-2 mb-2">
            <span className="text-xs font-bold text-[#081C3A]">
              Concorrentes identificados automaticamente (ativos no ramo / participantes encontrados):
            </span>
            {buscandoSugestoes && <Loader2 className="h-3.5 w-3.5 animate-spin text-[#081C3A]" />}
          </div>
          <ConcorrentesRankingPanel
            concorrentes={sugeridosAuto as any}
            onAuditarCnpj={(cnpjRaw: string) => {
              const masked = formatCnpjMask(cnpjRaw);
              const next = Array.from(new Set([...cnpjs.filter(Boolean), masked])).slice(0, 15);
              setCnpjs(next);
              void executarInteligencia(next);
            }}
            actionLabel="Incluir no Raio-X"
          />
        </div>
      )}

      {/* Entradas */}
      <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm space-y-4">
        <EditalSelector
          label="Vincular Edital do Pipeline / Monitorados (preenche certame e busca concorrentes reais)"
          selectedId={editalSelecionadoId}
          onSelectEdital={handleSelectEdital}
          autoSelectFirst={true}
        />

        <div className="space-y-3 rounded-xl border border-slate-200 bg-slate-50/60 p-3.5">
          {cnpjs.filter((c) => c.replace(/\D/g, '').length === 14).length > 0 && (
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-[11px] font-bold uppercase tracking-wider text-slate-500">Empresas em investigação:</span>
              {cnpjs.map((val, idx) => {
                const digits = val.replace(/\D/g, '');
                if (digits.length !== 14) return null;
                return (
                  <span
                    key={idx}
                    className="inline-flex items-center gap-1.5 rounded-full border border-slate-300 bg-white px-3 py-1 font-mono text-xs font-semibold text-slate-700"
                  >
                    {val}
                    <button
                      type="button"
                      onClick={() => removerCnpj(idx)}
                      className="text-slate-400 hover:text-rose-600"
                      aria-label={`Remover ${val}`}
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </span>
                );
              })}
            </div>
          )}

          <div className="flex flex-col gap-2 sm:flex-row">
            <input
              type="text"
              value={cnpjUnicoInput}
              onChange={(e) => setCnpjUnicoInput(formatCnpjMask(e.target.value))}
              placeholder="Adicionar CNPJ manualmente para investigar (00.000.000/0000-00)"
              maxLength={18}
              className="flex-1 rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm outline-none focus:border-[#081C3A]"
            />
            <button
              type="button"
              onClick={() => {
                const digits = cnpjUnicoInput.replace(/\D/g, '');
                if (digits.length !== 14) return;
                const masked = formatCnpjMask(digits);
                const next = Array.from(new Set([...cnpjs.filter((x) => x.replace(/\D/g, '').length === 14), masked])).slice(0, 15);
                setCnpjs(next);
                setCnpjUnicoInput('');
                void executarInteligencia(next);
              }}
              className="rounded-xl border border-[#081C3A] bg-white px-4 py-2 text-xs font-bold text-[#081C3A] hover:bg-slate-100"
            >
              Adicionar e Investigar
            </button>
            <button
              type="button"
              onClick={() => setMostrarCamposAvancados((v) => !v)}
              className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-600 hover:bg-slate-100"
            >
              {mostrarCamposAvancados ? 'Ocultar ajustes' : 'Ajustar certame manualmente'}
            </button>
          </div>

          {mostrarCamposAvancados && (
            <div className="grid grid-cols-1 gap-3 pt-2 md:grid-cols-3">
              <input
                type="text"
                value={processoRef}
                onChange={(e) => setProcessoRef(e.target.value)}
                placeholder="Certame / Edital (ex: PE 014/2026 - Órgão)"
                className="rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm outline-none focus:border-[#081C3A] md:col-span-2"
              />
              <input
                type="text"
                value={codigoCatmat}
                onChange={(e) => setCodigoCatmat(e.target.value)}
                placeholder="Código do item no Compras.gov (opcional)"
                className="rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm outline-none focus:border-[#081C3A]"
              />
            </div>
          )}
        </div>

        {cnaesDisponiveisEmpresa.length > 0 && (
          <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="text-xs font-extrabold text-[#081C3A]">Filtro Preciso por Ramo de Atividade (seus CNAEs)</h3>
                <p className="text-[11px] text-slate-500">Marque apenas os códigos CNAE ligados ao serviço desejado para evitar empresas de outros ramos.</p>
              </div>
              <button
                type="button"
                disabled={buscandoSugestoes}
                onClick={() => void carregarConcorrentesAutomatico(undefined, processoRef, objetoEdital, undefined, ufMapaFiltro || undefined, cnaesSelecionados)}
                className="rounded-xl bg-[#081C3A] px-3.5 py-1.5 text-xs font-bold text-white hover:bg-[#0f2d5e] disabled:opacity-50 cursor-pointer"
              >Aplicar filtro de CNAE</button>
            </div>
            <div className="flex flex-wrap gap-2">
              {cnaesDisponiveisEmpresa.map((item) => {
                const ativo = cnaesSelecionados.length === 0 || cnaesSelecionados.includes(item.codigo);
                return (
                  <button key={item.codigo} type="button" onClick={() => {
                    const base = cnaesSelecionados.length === 0 ? cnaesDisponiveisEmpresa.map((x) => x.codigo) : cnaesSelecionados;
                    const next = base.includes(item.codigo) ? base.filter((c) => c !== item.codigo) : [...base, item.codigo];
                    if (next.length > 0) setCnaesSelecionados(next);
                  }} className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-bold transition cursor-pointer ${ativo ? 'border-[#0070C0] bg-blue-50 text-[#0070C0]' : 'border-slate-200 bg-slate-50 text-slate-400'}`}>
                    <span>{item.codigo}</span>
                    {item.principal && <span className="rounded bg-[#0070C0] px-1.5 py-0.5 text-[9px] font-extrabold text-white">Principal</span>}
                  </button>
                );
              })}
            </div>
          </div>
        )}
        {mapaPorUf.length > 0 && (
          <BrasilConcorrentesMap
            dadosPorUf={mapaPorUf}
            ufSelecionada={ufMapaFiltro}
            ufEdital={(selectedCompany as any)?.estado || (selectedCompany as any)?.uf || ''}
            onSelectUf={(novaUf) => {
              setUfMapaFiltro(novaUf);
              void carregarConcorrentesAutomatico(undefined, processoRef, objetoEdital, undefined, novaUf || undefined, cnaesSelecionados, novaUf);
            }}
          />
        )}
        {(buscandoSugestoes || carregando) && (
          <div className="flex items-center gap-2 rounded-xl border border-blue-200 bg-blue-50 px-3.5 py-2.5 text-xs font-semibold text-blue-900">
            <Loader2 className="h-4 w-4 animate-spin text-[#081C3A]" />
            <span>Buscando concorrentes ativos e executando as 6 verificações de risco automaticamente...</span>
          </div>
        )}

        <div className="flex justify-end">
          <button
            type="button"
            disabled={carregando}
            onClick={executarInteligencia}
            className="inline-flex items-center gap-2 rounded-xl bg-[#F97316] px-5 py-2.5 text-sm font-bold text-white hover:bg-orange-600 disabled:opacity-50"
          >
            {carregando ? <Loader2 className="h-4 w-4 animate-spin" /> : <Search className="h-4 w-4" />}
            Executar Auditoria Completa
          </button>
        </div>
      </div>

      {resultado && (
        <>
          <div className="flex flex-wrap gap-2">
            {[
              { id: 'dossie', label: 'Raio-X dos Concorrentes' },
              { id: 'vinculos', label: `Investigação de Conluio e Riscos (${(resultado.indicios?.length || 0) + (resultado.indiciosOperacionais?.length || 0)})` },
              { id: 'motores', label: 'Resumo e Fontes Oficiais' },
            ].map((t) => (
              <button
                key={t.id}
                type="button"
                onClick={() => setAba(t.id as any)}
                className={`rounded-xl px-4 py-2 text-xs font-bold ${
                  aba === t.id
                    ? 'bg-[#081C3A] text-white'
                    : 'border border-slate-200 bg-white text-[#081C3A] hover:bg-slate-50'
                }`}
              >
                {t.label}
              </button>
            ))}
          </div>

          {/* KPIs */}
          <div className="grid grid-cols-1 gap-4 md:grid-cols-5">
            <div className="flex flex-col items-center justify-center rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
              <div className="text-xs font-bold text-slate-500">Grau de Atenção</div>
              <svg viewBox="0 0 120 70" className="mt-2 h-20 w-32">
                <path d="M 10 60 A 50 50 0 0 1 110 60" fill="none" stroke="#e2e8f0" strokeWidth="12" strokeLinecap="round" />
                <path
                  d="M 10 60 A 50 50 0 0 1 110 60"
                  fill="none"
                  stroke={corRisco}
                  strokeWidth="12"
                  strokeLinecap="round"
                  strokeDasharray={`${(indice / 100) * 157} 157`}
                />
              </svg>
              <div className="-mt-2 text-base font-extrabold text-center" style={{ color: corRisco }}>
                {resultado.nivelRisco} ({indice}%)
              </div>
            </div>

            <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
              <div className="text-xs font-semibold text-slate-500">Empresas Auditadas</div>
              <div className="mt-3 text-3xl font-extrabold text-[#081C3A]">{resultado.empresas?.length || 0}</div>
            </div>
            <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
              <div className="text-xs font-semibold text-slate-500">Contratos Públicos Localizados</div>
              <div className="mt-3 text-3xl font-extrabold text-[#0070C0]">
                {(resultado.empresas || []).reduce((acc: number, e: any) => acc + Number(e.atuacaoLicitacoes?.totalContratos || 0), 0)}
              </div>
            </div>
            <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
              <div className="text-xs font-semibold text-slate-500">Vínculos Detectados</div>
              <div className="mt-3 text-3xl font-extrabold text-[#F97316]">{resultado.conexoes?.length || 0}</div>
            </div>
            <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
              <div className="text-xs font-semibold text-slate-500">Alertas Elevados</div>
              <div className="mt-3 text-3xl font-extrabold text-rose-600">
                {(resultado.indicios || []).filter((i: any) => i.severidade === 'ELEVADO').length}
              </div>
            </div>
          </div>

          <div className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-2.5 text-xs font-medium text-amber-900">
            {String(resultado.avisoLegal || '').replace(/\s*e\s*contradit[oó]rio/gi, '') || 'Indicadores objetivos extraídos de bases públicas oficiais para apoio à decisão, sem constituir acusação.'}
          </div>

          {/* Painel Executivo Limpo e Interativo */}
          <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-3">
              <div>
                <h2 className="flex items-center gap-2 text-sm font-extrabold text-[#081C3A]">
                  <Compass className="h-4 w-4 text-[#F97316]" /> Resumo Executivo da Investigação
                </h2>
                {origemDescobertaMsg && (
                  <p className="mt-1 text-xs text-slate-600">{origemDescobertaMsg}</p>
                )}
              </div>
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() => setAba('vinculos')}
                  className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs font-bold text-[#081C3A] hover:bg-slate-100 cursor-pointer"
                >
                  Ver Detalhes de Vínculos e Riscos
                </button>
                <button
                  type="button"
                  onClick={() => setAba('motores')}
                  className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs font-bold text-[#081C3A] hover:bg-slate-100 cursor-pointer"
                >
                  Fontes Oficiais Consultadas
                </button>
              </div>
            </div>

            <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
              <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3.5 text-xs space-y-1">
                <div className="font-bold text-[#081C3A]">1. Atuação Real no Mercado</div>
                <p className="text-slate-600">
                  {(() => {
                    const comCtr = (resultado.empresas || []).filter((e: any) => Number(e.atuacaoLicitacoes?.totalContratos || 0) > 0).length;
                    const totCtr = (resultado.empresas || []).reduce((acc: number, e: any) => acc + Number(e.atuacaoLicitacoes?.totalContratos || 0), 0);
                    return `${comCtr} de ${resultado.empresas?.length || 0} empresa(s) investigada(s) possuem ${totCtr} contrato(s) público(s) localizado(s) nas bases oficiais.`;
                  })()}
                </p>
              </div>

              <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3.5 text-xs space-y-1">
                <div className="font-bold text-[#081C3A]">2. Cruzamento de Riscos e Conluio</div>
                <p className="text-slate-600">
                  {(resultado.conexoes?.length || 0) + (resultado.indiciosOperacionais?.length || 0) > 0
                    ? `Foram identificados ${(resultado.conexoes?.length || 0) + (resultado.indiciosOperacionais?.length || 0)} ponto(s) de atenção entre os concorrentes. Clique nos cards abaixo para ver os detalhes.`
                    : 'Nenhuma coincidência de sócios, endereço ou atuação atípica encontrada entre as empresas analisadas.'}
                </p>
              </div>

              <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3.5 text-xs space-y-1">
                <div className="font-bold text-[#081C3A]">3. Situação e Idoneidade</div>
                <p className="text-slate-600">
                  {(resultado.indicios || []).filter((i: any) => i.severidade === 'ELEVADO').length > 0
                    ? 'Há alertas elevados de habilitação ou sanções em pelo menos uma empresa. Confira no Raio-X abaixo.'
                    : 'Empresas sem impedimentos graves nos cadastros nacionais de sanções e inidoneidade.'}
                </p>
              </div>
            </div>
          </div>

          {/* Painel das 6 Verificacoes sempre visivel na visao principal */}
              {(() => {
                const ops: any[] = Array.isArray(resultado.indiciosOperacionais) ? resultado.indiciosOperacionais : [];
                const inds: any[] = Array.isArray(resultado.indicios) ? resultado.indicios : [];
                const conns: any[] = Array.isArray(resultado.conexoes) ? resultado.conexoes : [];
                const emps: any[] = Array.isArray(resultado.empresas) ? resultado.empresas : [];
                const checks = [
                  {
                    titulo: 'Sócios, Endereço e Contato',
                    sub: 'Receita Federal',
                    alerta: conns.length > 0 || ops.some((o) => o.tipo === 'MESMO_ENDERECO' || o.tipo === 'MESMO_CEP' || o.tipo === 'MESMO_TELEFONE'),
                  },
                  {
                    titulo: 'Parentesco Provável entre Sócios',
                    sub: 'Cruzamento de sobrenomes',
                    alerta: ops.some((o) => o.tipo === 'PARENTESCO_PROVAVEL'),
                  },
                  {
                    titulo: 'Atuação no Mesmo Órgão (Rodízio)',
                    sub: 'Histórico de Licitações',
                    alerta: ops.some((o) => o.tipo === 'ATUACAO_SOBREPOSTA_ORGAO'),
                  },
                  {
                    titulo: 'Mesma Contratação Pública',
                    sub: 'Licitações simultâneas',
                    alerta: ops.some((o) => o.tipo === 'CONTRATACAO_SIMULTANEA_PNCP'),
                  },
                  {
                    titulo: 'Empresa Recém-Aberta c/ Contratos',
                    sub: 'Abertura < 6 meses',
                    alerta: ops.some((o) => o.tipo === 'EMPRESA_RECEM_ABERTA'),
                  },
                  {
                    titulo: 'Sanções, CEPIM e Leniência',
                    sub: 'Cadastros de Sanções',
                    alerta: emps.some((e) => e.tcuAlerta || e.cguAlerta) || ops.some((o) => o.tipo === 'SANCAO_OR_LENIENCIA_CGU') || inds.some((i) => /TCU|CGU|CEIS|CNEP|CEPIM|Leni/i.test(String(i.titulo || ''))),
                  },
                ];
                return (
                  <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
                    <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                      <h2 className="text-sm font-extrabold text-[#081C3A]">
                        6 Verificações Investigativas Executadas (Plano Master)
                      </h2>
                      <span className="text-[11px] text-slate-500">
                        Cruzamento automático em bases oficiais — aponta indícios objetivos, sem acusação formal
                      </span>
                    </div>
                    <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-3">
                      {checks.map((ck) => {
                        const exp = checkExpandido === ck.titulo;
                        const detalhesMap: Record<string, { fonte: string; porque: string }> = {
                          'Sócios, Endereço e Contato': {
                            fonte: 'Cadastro oficial de empresas e sócios',
                            porque: 'Empresas com mesmos sócios, endereço, telefone ou e-mail disputando o mesmo edital podem estar simulando competição.',
                          },
                          'Parentesco Provável entre Sócios': {
                            fonte: 'Cruzamento de quadro societário e vínculos',
                            porque: 'Sobrenomes idênticos entre sócios de empresas concorrentes indicam possível vínculo familiar na mesma disputa.',
                          },
                          'Atuação no Mesmo Órgão (Rodízio)': {
                            fonte: 'Registros públicos de contratos e atas',
                            porque: 'Mostra se os mesmos concorrentes costumam alternar vitórias ou dividir lotes dentro deste órgão público.',
                          },
                          'Mesma Contratação Pública': {
                            fonte: 'Resultados públicos homologados por edital',
                            porque: 'Verifica se duas ou mais empresas investigadas venceram itens diferentes na mesma licitação.',
                          },
                          'Empresa Recém-Aberta c/ Contratos': {
                            fonte: 'Histórico cadastral e contratações públicas',
                            porque: 'Empresas abertas há menos de 6 meses já vencendo contratos públicos exigem atenção sobre capacidade técnica real.',
                          },
                          'Sanções, CEPIM e Leniência': {
                            fonte: 'Cadastros nacionais de sanções e impedimentos',
                            porque: 'Aponta se algum concorrente possui impedimento vigente de licitar ou contratar com o poder público.',
                          },
                        };
                        const infoDidatica = detalhesMap[ck.titulo] || {
                          fonte: 'Bases oficiais cadastrais, de contratos e sanções',
                          porque: 'Cruzamento objetivo para apoiar sua análise de risco na disputa.',
                        };
                        return (
                          <button
                            key={ck.titulo}
                            type="button"
                            onClick={() => setCheckExpandido(exp ? null : ck.titulo)}
                            className={`w-full text-left rounded-xl border px-3 py-2.5 text-xs transition cursor-pointer ${
                              ck.alerta
                                ? 'border-rose-200 bg-rose-50/80 text-rose-900 hover:bg-rose-100/70'
                                : 'border-emerald-200 bg-emerald-50/60 text-emerald-900 hover:bg-emerald-100/70'
                            }`}
                          >
                            <div className="flex items-center justify-between gap-2">
                              <div className="min-w-0">
                                <div className="font-bold leading-snug">{ck.titulo}</div>
                                <div className="text-[11px] opacity-85">{ck.sub}</div>
                              </div>
                              <span
                                className={`shrink-0 rounded-full px-2 py-0.5 text-[10px] font-bold ${
                                  ck.alerta ? 'bg-rose-600 text-white' : 'bg-emerald-600 text-white'
                                }`}
                              >
                                {ck.alerta ? 'Indício' : 'Limpo'}
                              </span>
                            </div>
                            <p className="mt-1.5 text-[11px] leading-snug opacity-90">{infoDidatica.porque}</p>
                            {exp && (
                              <div className="mt-2 border-t border-black/10 pt-2 text-[11px] space-y-1">
                                <div><strong>Base oficial:</strong> {infoDidatica.fonte}</div>
                              </div>
                            )}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                );
              })()}

          {/* ABA DOSSIE DOS CONCORRENTES */}
          {aba === 'dossie' && (
            <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
              {(resultado.empresas || []).map((emp: any, i: number) => {
                const sitUpper = String(emp.situacaoCadastral || '').toUpperCase();
                const isAtiva = sitUpper.includes('ATIVA');
                const act = emp.atuacaoLicitacoes || {};
                return (
                  <div key={emp.cnpj} className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm space-y-4">
                    <div className="flex flex-wrap items-start justify-between gap-2 border-b border-slate-100 pb-3">
                      <div>
                        <span className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
                          Concorrente {String.fromCharCode(65 + i)}
                        </span>
                        <h3 className="text-sm font-extrabold text-[#081C3A]">
                          {emp.razaoSocial}
                        </h3>
                        <p className="text-xs text-slate-500">CNPJ: {formatCnpjMask(emp.cnpj)}</p>
                      </div>
                      <div className="flex flex-col items-end gap-1">
                        <span
                          className={`rounded-full px-2.5 py-1 text-[11px] font-bold ${
                            isAtiva
                              ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                              : 'bg-rose-50 text-rose-700 border border-rose-200'
                          }`}
                        >
                          {emp.situacaoCadastral || 'Não informada'}
                        </span>
                        <span className="text-[10px] font-medium text-slate-400">
                          {emp.rfbConsultada ? 'Cadastro oficial validado' : 'Cadastro em atualização'}
                        </span>
                      </div>
                    </div>

{/* Dados Cadastrais e Estrutura */}
                    <div className="grid grid-cols-2 gap-2.5 rounded-xl bg-slate-50 p-3 text-xs">
                      <div>
                        <span className="text-[10px] font-semibold text-slate-500 block">Natureza / Porte</span>
                        <strong className="text-[#081C3A]">
                          {emp.porte || 'N/I'}{emp.naturezaJuridica ? ` · ${emp.naturezaJuridica.split(' - ').pop()}` : ''}
                        </strong>
                      </div>
                      <div>
                        <span className="text-[10px] font-semibold text-slate-500 block">Capital Social</span>
                        <strong className="text-[#081C3A]">{formatMoeda(emp.capitalSocial)}</strong>
                      </div>
                      <div>
                        <span className="text-[10px] font-semibold text-slate-500 block">Abertura / Mercado</span>
                        <strong className="text-[#081C3A]">
                          {emp.dataAbertura || 'N/I'}
                          {emp.tempoMercadoMeses != null ? ` (${emp.tempoMercadoMeses} meses)` : ''}
                        </strong>
                      </div>
                      <div>
                        <span className="text-[10px] font-semibold text-slate-500 block">Aderência ao Edital</span>
                        <strong className={emp.aderenciaObjeto?.includes('Divergência') ? 'text-amber-700' : 'text-emerald-700'}>
                          {emp.aderenciaObjeto || 'Não avaliada'}
                        </strong>
                      </div>
                    </div>

                    <div className="space-y-1.5 text-xs text-slate-700">
                      <div className="flex items-start gap-2">
                        <Building2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-slate-400" />
                        <div className="space-y-1 min-w-0">
                          <div>
                            <strong>Responsáveis:</strong>{' '}
                            {emp.socios?.length
                              ? emp.socios.map((s: any) => `${s.nome}${s.qualificacao ? ` (${s.qualificacao})` : ''}`).join(', ')
                              : emp.titularIndividual
                                ? `Titular (MEI/EI): ${emp.titularIndividual}`
                                : 'Não informado no cadastro oficial'}
                          </div>
                          {emp.endereco && <div className="text-slate-500"><strong>Endereço:</strong> {emp.endereco}</div>}
                          {(emp.telefones?.length > 0 || emp.email) && (
                            <div className="text-slate-500">
                              {emp.telefones?.length > 0 && <span><strong>Tel:</strong> {emp.telefones.join(' / ')}</span>}
                              {emp.telefones?.length > 0 && emp.email && ' · '}
                              {emp.email && <span><strong>E-mail:</strong> {emp.email}</span>}
                            </div>
                          )}
                          {emp.cnaePrincipal && emp.cnaePrincipal !== 'Nao informado' && (
                            <div className="text-slate-600">
                              <strong>CNAE Principal:</strong> {emp.cnaePrincipal}
                            </div>
                          )}
                          {Array.isArray(emp.cnaesSecundarios) && emp.cnaesSecundarios.length > 0 && (
                            <div className="pt-0.5">
                              <button
                                type="button"
                                onClick={() => setCnaesExpandidos((prev) => ({ ...prev, [emp.cnpj]: !prev[emp.cnpj] }))}
                                className="text-[11px] font-semibold text-[#0070C0] hover:underline"
                              >
                                {cnaesExpandidos[emp.cnpj]
                                  ? `Ocultar ${emp.cnaesSecundarios.length} CNAE(s) secundário(s)`
                                  : `Ver ${emp.cnaesSecundarios.length} CNAE(s) secundário(s) autorizados`}
                              </button>
                              {cnaesExpandidos[emp.cnpj] && (
                                <ul className="mt-1 space-y-0.5 rounded-lg bg-slate-50 p-2 text-[11px] text-slate-600">
                                  {emp.cnaesSecundarios.map((sec: any, idxSec: number) => (
                                    <li key={idxSec}>• {sec.codigo} - {sec.descricao}</li>
                                  ))}
                                </ul>
                              )}
                            </div>
                          )}
                        </div>
                      </div>
                    </div>

                    <div className="rounded-xl border border-blue-100 bg-blue-50/50 p-3 text-xs text-slate-700 space-y-1 leading-relaxed">
                      <div className="font-extrabold text-[#081C3A]">Leitura rápida desta empresa</div>
                      <p>
                        Porte <strong>{emp.porte || 'não informado'}</strong>{emp.tempoMercadoMeses != null ? `, ativa há cerca de ${emp.tempoMercadoMeses} meses` : ''}, capital social de <strong>{formatMoeda(emp.capitalSocial)}</strong>.{' '}
                        {(act.totalContratos || 0) > 0
                          ? `Nos últimos 12 meses, localizamos ${act.totalContratos} contrato(s) somando ${formatMoeda(act.valorTotalContratado || 0)}${act.principaisOrgaos?.[0]?.nome ? `, principalmente com ${act.principaisOrgaos[0].nome}` : ''}.`
                          : 'Ainda não foram localizados contratos recentes nos portais públicos consultados.'}
                      </p>
                      <p className="text-[11px] text-slate-600">
                        <strong>Idoneidade e Riscos:</strong>{' '}
                        {emp.tcuAlerta || emp.cguAlerta || emp.cadeAlerta ? 'Há apontamento(s) nos cadastros oficiais abaixo.' : 'Sem ocorrências impeditivas localizadas nas bases oficiais.'}
                      </p>
                    </div>
                    {/* Comportamento Real em Licitacoes */}
                    <div className="rounded-xl border border-slate-200 p-3.5 space-y-2.5">
                      <div className="flex items-center justify-between">
                        <h4 className="flex items-center gap-1.5 text-xs font-extrabold text-[#081C3A]">
                          <TrendingUp className="h-3.5 w-3.5 text-[#F97316]" /> Comportamento em Licitações (12 meses)
                        </h4>
                        {act.descontoMedioPercentual != null && (
                          <span className="rounded-full bg-orange-50 px-2 py-0.5 text-[10px] font-bold text-[#F97316]">
                            Desconto médio: {act.descontoMedioPercentual}%
                          </span>
                        )}
                      </div>

                      <div className="grid grid-cols-3 gap-2 text-xs">
                        <div className="rounded-lg bg-slate-50 p-2">
                          <span className="text-[10px] text-slate-500 block">Contratos</span>
                          <strong className="text-[#081C3A]">{act.totalContratos || 0}</strong>
                        </div>
                        <div className="rounded-lg bg-slate-50 p-2">
                          <span className="text-[10px] text-slate-500 block">Total Ganho</span>
                          <strong className="text-[#0070C0]">{formatMoeda(act.valorTotalContratado || 0)}</strong>
                        </div>
                        <div className="rounded-lg bg-slate-50 p-2">
                          <span className="text-[10px] text-slate-500 block">Ticket Médio</span>
                          <strong className="text-[#081C3A]">{formatMoeda(act.ticketMedio || 0)}</strong>
                        </div>
                      </div>

                      {Array.isArray(act.principaisOrgaos) && act.principaisOrgaos.length > 0 && (
                        <div className="text-[11px] text-slate-600">
                          <strong>Onde mais ganha:</strong>{' '}
                          {act.principaisOrgaos.map((o: any) => `${o.nome} (${o.quantidade}x)`).join(' · ')}
                        </div>
                      )}

                      {Array.isArray(act.ultimosContratos) && act.ultimosContratos.length > 0 ? (
                        <div className="space-y-1.5 pt-1">
                          <div className="text-[11px] font-bold text-slate-500">Últimos contratos (clique para detalhar aqui):</div>
                          {act.ultimosContratos.map((c: any, idxC: number) => {
                            const keyC = `${emp.cnpj}-${idxC}`;
                            const aberto = Boolean(contratoExpandido[keyC]);
                            return (
                              <div key={idxC} className="rounded-lg bg-slate-50 px-2.5 py-2 text-[11px]">
                                <button
                                  type="button"
                                  onClick={() => setContratoExpandido((prev) => ({ ...prev, [keyC]: !prev[keyC] }))}
                                  className="flex w-full items-center justify-between gap-2 text-left"
                                >
                                  <div className="min-w-0">
                                    <div className="truncate font-semibold text-[#081C3A]">{c.orgao}</div>
                                    <div className="truncate text-slate-500">{c.objeto}</div>
                                  </div>
                                  <div className="shrink-0 text-right">
                                    <div className="font-bold text-emerald-700">{formatMoeda(c.valor)}</div>
                                    <div className="text-[10px] font-semibold text-[#0070C0]">
                                      {aberto ? 'Recolher detalhes' : 'Ver detalhes aqui'}
                                    </div>
                                  </div>
                                </button>
                                {aberto && (
                                  <div className="mt-2 border-t border-slate-200 pt-2 space-y-1 text-[11px] text-slate-700">
                                    <div><strong>Órgão:</strong> {c.orgao}</div>
                                    <div><strong>Objeto completo:</strong> {c.objeto}</div>
                                    <div className="flex flex-wrap gap-x-4 gap-y-0.5 text-slate-500">
                                      {c.modalidade && <span><strong>Modalidade:</strong> {c.modalidade}</span>}
                                      {c.dataAssinatura && <span><strong>Data:</strong> {formatDateBrSafe(c.dataAssinatura)}</span>}
                                      {c.numeroContrato && <span><strong>Nº Contrato/Item:</strong> {c.numeroContrato}</span>}
                                    </div>
                                  </div>
                                )}
                              </div>
                            );
                          })}
                        </div>
                      ) : (
                        <p className="text-[11px] text-slate-500">
                          Empresa ativa e regular, sem contratos públicos localizados no período analisado (pode atuar apenas no setor privado ou em contratações ainda não publicadas).
                        </p>
                      )}
                    </div>

                    {/* Integridade e Sancoes */}
                    <div className="rounded-xl bg-slate-50 p-3 text-[11px] space-y-2">
                      <div className="font-bold text-[#081C3A]">Situação Cadastral e Sanções</div>
                      {(() => {
                        const certs = (Array.isArray(emp.tcuCertidoes) ? emp.tcuCertidoes : []).filter(
                          (cert: any) => !/INDISPON/i.test(String(cert.situacao || ''))
                        );
                        const vistos = new Set<string>();
                        const unicos: any[] = [];
                        let transpIdx = 0;
                        for (const cert of certs) {
                          let emissor = String(cert.emissor || '').trim();
                          if (/portal da transpar/i.test(emissor)) {
                            transpIdx += 1;
                            emissor = transpIdx === 1 ? 'Cadastro de Empresas Inidôneas' : 'Cadastro de Empresas Punidas';
                          }
                          const key = `${emissor}|${cert.situacao}`;
                          if (vistos.has(key)) continue;
                          vistos.add(key);
                          unicos.push({ ...cert, emissor });
                        }
                        if (unicos.length === 0) {
                          return (
                            <div>
                              <strong>Sanções / Impedimentos:</strong>{' '}
                              <span className={emp.tcuAlerta || emp.cguAlerta ? 'font-bold text-rose-700' : 'text-emerald-700'}>
                                {emp.tcuStatus || 'Nada consta nas bases públicas consultadas'}
                              </span>
                            </div>
                          );
                        }
                        return (
                          <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
                            {unicos.map((cert: any, idxCert: number) => {
                              const okCert = String(cert.situacao || '').toUpperCase().includes('NADA');
                              return (
                                <div
                                  key={idxCert}
                                  className={`rounded-lg border px-2 py-1 text-[10px] ${
                                    okCert
                                      ? 'border-emerald-200 bg-emerald-50/70 text-emerald-800'
                                      : 'border-rose-200 bg-rose-50 text-rose-800 font-bold'
                                  }`}
                                >
                                  <strong>{cert.emissor}:</strong> {cert.situacao}
                                </div>
                              );
                            })}
                          </div>
                        );
                      })()}
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          {/* ABA INVESTIGACAO DE CONLUIO E RISCOS */}
          {aba === 'vinculos' && (
            <div className="space-y-5">
              {/* Painel didatico das 6 verificacoes sempre visivel */}

              <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
              <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm space-y-3">
                <h2 className="flex items-center gap-2 text-sm font-extrabold text-[#081C3A]">
                  <Network className="h-4 w-4 text-[#F97316]" /> Conexões Societárias e Cadastrais
                </h2>
                {(resultado.conexoes || []).length > 0 ? (
                  <div className="space-y-2 text-xs">
                    {resultado.conexoes.map((c: any, idx: number) => (
                      <div key={idx} className="rounded-xl border border-orange-200 bg-orange-50 p-3 text-orange-900">
                        <strong>{c.tipo}:</strong> {formatCnpjMask(c.origem)} &harr; {formatCnpjMask(c.destino)} ({c.detalhe})
                      </div>
                    ))}
                  </div>
                ) : (
                  <p className="text-xs text-slate-500">Nenhuma coincidência direta de sócios ou endereço entre os CNPJs analisados.</p>
                )}

                {Array.isArray(resultado.indiciosOperacionais) && resultado.indiciosOperacionais.length > 0 && (
                  <div className="space-y-2 pt-2">
                    <h3 className="text-xs font-extrabold text-[#081C3A]">Indícios Operacionais Detectados</h3>
                    {resultado.indiciosOperacionais.map((op: any, i: number) => (
                      <div key={i} className="rounded-xl border border-rose-200 bg-rose-50/70 p-3 text-xs">
                        <div className="font-bold text-[#081C3A]">{op.titulo}</div>
                        <p className="mt-1 text-slate-700">{op.descricao}</p>
                        <p className="mt-1 text-[11px] font-semibold text-[#0070C0]">{op.baseLegal}</p>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm space-y-3">
                <h2 className="flex items-center gap-2 text-sm font-extrabold text-[#081C3A]">
                  <AlertTriangle className="h-4 w-4 text-[#F97316]" /> Alertas Objetivos por Empresa
                </h2>
                {(resultado.indicios || []).length > 0 ? (
                  <div className="space-y-2 text-xs">
                    {resultado.indicios.map((ind: any, idx: number) => (
                      <div key={idx} className="rounded-xl border border-amber-200 bg-amber-50 p-3">
                        <div className="font-bold text-[#081C3A]">[{ind.severidade}] {ind.titulo}</div>
                        <div className="mt-1 text-slate-700">{ind.detalhe}</div>
                      </div>
                    ))}
                  </div>
                ) : (
                  <div className="flex items-center gap-2 rounded-xl bg-emerald-50 p-3 text-xs font-semibold text-emerald-700">
                    <CheckCircle2 className="h-4 w-4" /> Nenhum alerta objetivo detectado nesta amostra.
                  </div>
                )}

                {resultado.precoReferencia && (resultado.precoReferencia.consultado || codigoCatmat.trim()) && (
                  <div className="rounded-xl border border-blue-200 bg-blue-50/60 p-3.5 text-xs space-y-2 mt-3">
                    <div className="flex items-center justify-between">
                      <strong className="text-[#081C3A]">Referência de Preços no Governo Federal (Compras.gov.br)</strong>
                      <span className="rounded-full bg-white px-2.5 py-0.5 text-[11px] font-bold text-[#0070C0] border border-blue-200">
                        {resultado.precoReferencia.consultado ? `${resultado.precoReferencia.amostras || 0} amostra(s)` : 'Não consultado'}
                      </span>
                    </div>
                    {resultado.precoReferencia.consultado && (
                      <div className="grid grid-cols-3 gap-2 pt-1">
                        <div className="rounded-lg bg-white p-2 border border-blue-100">
                          <span className="text-[10px] text-slate-500 block">Menor Preço</span>
                          <strong className="text-emerald-700">{formatMoeda(resultado.precoReferencia.menorPreco)}</strong>
                        </div>
                        <div className="rounded-lg bg-white p-2 border border-blue-100">
                          <span className="text-[10px] text-slate-500 block">Preço Médio</span>
                          <strong className="text-[#081C3A]">{formatMoeda(resultado.precoReferencia.precoMedio)}</strong>
                        </div>
                        <div className="rounded-lg bg-white p-2 border border-blue-100">
                          <span className="text-[10px] text-slate-500 block">Maior Preço</span>
                          <strong className="text-rose-700">{formatMoeda(resultado.precoReferencia.maiorPreco)}</strong>
                        </div>
                      </div>
                    )}
                  </div>
                )}
              </div>
            </div>
          </div>
          )}

          {/* ABA FONTES OFICIAIS E RESUMO */}
          {aba === 'motores' && (() => {
            const emps = Array.isArray(resultado.empresas) ? resultado.empresas : [];
            const totalContratos = emps.reduce((acc: number, e: any) => acc + Number(e.atuacaoLicitacoes?.totalContratos ?? e.totalContratos ?? 0), 0);
            const valorTotal = emps.reduce((acc: number, e: any) => acc + Number(e.atuacaoLicitacoes?.valorTotalContratado ?? e.valorTotalContratos ?? 0), 0);
            const comHistorico = emps.filter((e: any) => Number(e.atuacaoLicitacoes?.totalContratos ?? e.totalContratos ?? 0) > 0).length;
            const comAlerta = emps.filter((e: any) => e.tcuAlerta || e.cguAlerta).length;
            const totalVinculos = Array.isArray(resultado.conexoes)
              ? resultado.conexoes.length
              : Array.isArray(resultado.vinculos)
                ? resultado.vinculos.length
                : 0;

            return (
              <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
                <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
                  <h2 className="mb-3 flex items-center gap-2 text-sm font-extrabold text-[#081C3A]">
                    <Cpu className="h-4 w-4 text-[#F97316]" /> Fontes Oficiais Consultadas
                  </h2>
                  <div className="space-y-2.5 text-xs">
                    <div className="rounded-xl bg-slate-50 p-3">
                      <div className="font-bold text-[#081C3A]">Receita Federal (CNPJ e Quadro Societário)</div>
                      <div className="mt-0.5 text-slate-700">{emps.length} empresa(s) verificada(s) em tempo real</div>
                    </div>
                    <div className="rounded-xl bg-slate-50 p-3">
                      <div className="font-bold text-[#081C3A]">Contratações Públicas (União, Estados e Municípios)</div>
                      <div className="mt-0.5 text-slate-700">{totalContratos} contrato(s) público(s) localizado(s) para comparação</div>
                    </div>
                    <div className="rounded-xl bg-slate-50 p-3">
                      <div className="font-bold text-[#081C3A]">Cadastros Nacionais de Sanções e Impedimentos</div>
                      <div className="mt-0.5 text-slate-700">
                        {comAlerta > 0
                          ? `${comAlerta} empresa(s) com apontamento ou restrição cadastral`
                          : 'Nenhuma sanção ou impedimento vigente localizado nas bases consultadas'}
                      </div>
                    </div>
                  </div>
                </div>

                <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
                  <h2 className="mb-3 flex items-center gap-2 text-sm font-extrabold text-[#081C3A]">
                    <CheckCircle2 className="h-4 w-4 text-emerald-600" /> Resumo Objetivo dos Dados
                  </h2>
                  <ul className="space-y-2 text-xs text-slate-700">
                    <li className="flex items-start gap-2 rounded-xl bg-slate-50 p-3">
                      <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald-600" />
                      <span>
                        <strong>{comHistorico} de {emps.length}</strong> empresa(s) possuem contratos públicos registrados, somando{' '}
                        <strong>{valorTotal.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })}</strong>.
                      </span>
                    </li>
                    <li className="flex items-start gap-2 rounded-xl bg-slate-50 p-3">
                      <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald-600" />
                      <span>
                        {totalVinculos > 0
                          ? `Foram identificados ${totalVinculos} vínculo(s) societário(s) ou cadastral(is) em comum entre os CNPJs analisados.`
                          : 'Não foram encontrados sócios, endereços ou contatos em comum entre os CNPJs analisados.'}
                      </span>
                    </li>
                  </ul>
                </div>
              </div>
            );
          })()}
        </>
      )}
    </div>
  );
};

export default ExpertiseIntelligencePage;