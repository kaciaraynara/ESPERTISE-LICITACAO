import React, { useState, useEffect } from 'react';
import { FileText, CheckCircle2, Loader2, ShieldCheck } from 'lucide-react';
import api, { crmApi, licitacoesApi } from '../services/api';
import { useCompany } from '../contexts/CompanyContext';
import { useAuthStore } from '../store/auth.store';

export interface EditalOption {
  id: string;
  numeroEdital: string;
  numeroControlePNCP?: string;
  orgao: string;
  cnpjOrgao?: string;
  modalidade: string;
  dataCertame?: string;
  objeto?: string;
  valorEstimado?: number;
  urlOficialPncp?: string;
  itens?: Array<{
    id?: string;
    numeroItem?: number;
    descricao: string;
    quantidade: number;
    unidadeMedida?: string;
    valorUnitarioEstimado?: number | null;
    valorTotalEstimado?: number | null;
  }>;
  fonte: 'salvo' | 'monitorado' | 'proposta' | 'padrao';
}

interface EditalSelectorProps {
  label?: string;
  placeholder?: string;
  selectedId?: string;
  value?: string;
  onSelectEdital: (edital: EditalOption) => void;
  className?: string;
  autoSelectFirst?: boolean;
}

export const EditalSelector: React.FC<EditalSelectorProps> = ({
  label = 'Selecionar Edital Cadastrado / Monitorado',
  placeholder = '-- Selecione um edital para leitura e auditoria de cláusulas --',
  selectedId,
  value,
  onSelectEdital,
  className = '',
  autoSelectFirst = false,
}) => {
  const currentSelectedProp = value !== undefined ? value : selectedId;
  const [editais, setEditais] = useState<EditalOption[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState(false);
  const [selected, setSelected] = useState<string>(currentSelectedProp || '');
  const [selectedItem, setSelectedItem] = useState<EditalOption | null>(null);
  const [mostrarEncerrados, setMostrarEncerrados] = useState<boolean>(false);
  const [buscaFiltro, setBuscaFiltro] = useState<string>('');

  const { selectedCompany } = useCompany();
  const authUser = useAuthStore((s) => s.user);
  const companyId = selectedCompany?.id || authUser?.company?.id || (authUser as any)?.company_id;

  useEffect(() => {
    let isMounted = true;
    setLoading(true);
    setLoadError(false);

    const carregarEditais = async () => {
      const listaFinal: EditalOption[] = [];
      let failedRequests = 0;

      const jaExisteNaLista = (id?: string, pncp?: string) =>
        listaFinal.some(
          (x) =>
            (id && x.id === id) ||
            (pncp && x.numeroControlePNCP && x.numeroControlePNCP === pncp),
        );

      const inferirModalidade = (mod?: string, ref?: string) => {
        if (mod && String(mod).trim()) return String(mod).trim();
        if (String(ref || '').toLowerCase().includes('dispensa')) return 'Dispensa Eletrônica';
        return 'Licitação';
      };

      // 0. Busca Editais Salvos para Disputar via rota dedicada GET /api/licitacoes/salvos
      try {
        const resSalvos = await licitacoesApi.listarSalvos().catch(() => ({ data: null }));
        const rawSalvos = resSalvos.data?.data || [];
        if (Array.isArray(rawSalvos)) {
          for (const ed of rawSalvos) {
            if (ed && ed.id && !jaExisteNaLista(ed.id, ed.numeroControlePNCP)) {
              listaFinal.push({
                id: ed.id,
                numeroEdital: ed.numeroEdital || ed.numeroControlePNCP || `Edital #${String(ed.id).slice(0, 8)}`,
                numeroControlePNCP: ed.numeroControlePNCP,
                orgao: ed.orgao || 'Órgão Licitante',
                cnpjOrgao: ed.cnpjOrgao,
                modalidade: inferirModalidade(ed.modalidade, ed.numeroEdital || ed.objeto),
                dataCertame: ed.closingAt
                  ? String(ed.closingAt)
                  : ed.dataEncerramento
                    ? String(ed.dataEncerramento)
                    : ed.dataLimite
                      ? String(ed.dataLimite)
                      : ed.openingAt
                        ? String(ed.openingAt)
                        : ed.dataAbertura
                          ? String(ed.dataAbertura)
                          : undefined,
                objeto: ed.objeto,
                valorEstimado: ed.valorEstimado != null ? Number(ed.valorEstimado) : undefined,
                urlOficialPncp: ed.urlOficialPncp,
                itens: Array.isArray(ed.itens) ? ed.itens : [],
                fonte: 'salvo',
              });
            }
          }
        }
      } catch (salvosErr) {
        console.warn('[EditalSelector] Aviso ao carregar /licitacoes/salvos:', salvosErr);
      }

      // Libera o seletor assim que os editais salvos chegam, sem esperar as
      // demais fontes (CRM, monitorados, propostas). O restante é anexado depois.
      if (isMounted && listaFinal.length > 0) {
        setEditais([...listaFinal]);
        setLoading(false);
      }

      // 1. Busca Editais Salvos para Disputar (Pipeline de Oportunidades do CRM)
      try {
        const resCrm = await crmApi.getOportunidades().catch((error) => {
          console.warn('[EditalSelector] Aviso ao carregar oportunidades do CRM:', error);
          return { data: null };
        });

        const rawCrm = resCrm.data?.data || [];
        if (Array.isArray(rawCrm)) {
          for (const item of rawCrm) {
            const ed = item.notice || item.edital || item.procurementNotice;
            if (ed && ed.id) {
              const num = ed.noticeNumber || ed.numeroProcesso || `Edital #${ed.id.slice(0, 8)}`;
              const org = ed.buyerName || ed.orgao || 'Órgão Licitante Não Informado';
              const pncp = ed.pncpControlNumber || ed.numeroControlePNCP;
              if (!jaExisteNaLista(ed.id, pncp)) {
                listaFinal.push({
                  id: ed.id,
                  numeroEdital: num,
                  numeroControlePNCP: pncp,
                  orgao: org,
                  cnpjOrgao: ed.buyerDocument || ed.cnpjOrgao,
                  modalidade: inferirModalidade(ed.modality || ed.modalidade, num || ed.object || ed.objeto),
                  dataCertame: ed.closingAt ? String(ed.closingAt) : ed.openingAt ? String(ed.openingAt) : ed.dataAbertura ? String(ed.dataAbertura) : undefined,
                  objeto: ed.object || ed.objeto,
                  valorEstimado: ed.estimatedValue ? Number(ed.estimatedValue) : undefined,
                  fonte: 'salvo',
                });
              }
            }
          }
        }
      } catch (crmErr) {
        console.warn('[EditalSelector] Falha ao processar oportunidades do CRM:', crmErr);
      }

      // 2. Busca Editais Salvos em cache local (persistência imediata do botão "Salvar para Disputar")
      try {
        const cachedDetails = JSON.parse(localStorage.getItem('expertise_editais_salvos_detalhes') || '[]');
        if (Array.isArray(cachedDetails)) {
          for (const ed of cachedDetails) {
            if (ed && ed.id && !jaExisteNaLista(ed.id, ed.numeroControlePNCP)) {
              listaFinal.push({
                id: ed.id,
                numeroEdital: ed.numeroEdital || `Edital #${ed.id.slice(0, 8)}`,
                orgao: ed.orgao || 'Órgão Licitante Não Informado',
                cnpjOrgao: ed.cnpjOrgao,
                modalidade: inferirModalidade(ed.modalidade, ed.numeroEdital || ed.objeto),
                dataCertame: ed.dataCertame,
                objeto: ed.objeto,
                valorEstimado: ed.valorEstimado ? Number(ed.valorEstimado) : undefined,
                fonte: 'salvo',
              });
            }
          }
        }
      } catch (cacheErr) {
        console.warn('[EditalSelector] Erro ao ler cache de editais salvos:', cacheErr);
      }

      // 3. Busca Editais Monitorados pela empresa ativa
      try {
        const resMonitored = await api
          .get('/monitored-notices', {
            params: { limite: 50, companyId },
          })
          .catch((error) => {
            failedRequests += 1;
            console.error('[EditalSelector] Falha ao carregar editais monitorados.', error);
            return { data: null };
          });

        const rawMonitored = resMonitored.data?.data || [];
        if (Array.isArray(rawMonitored)) {
          for (const item of rawMonitored) {
            const ed = item.edital || item.procurementNotice;
            if (ed) {
              const num = ed.numeroProcesso || ed.noticeNumber || `Edital #${ed.id?.slice(0, 8)}`;
              const org = ed.orgao || ed.buyerName || 'Órgão Licitante Não Informado';
              if (!listaFinal.some((x) => x.id === (ed.id || item.id))) {
                listaFinal.push({
                  id: ed.id || item.id,
                  numeroEdital: num,
                  orgao: org,
                  cnpjOrgao: ed.cnpjOrgao || ed.buyerDocument,
                  modalidade: inferirModalidade(ed.modalidade, ed.numeroEdital || ed.objeto),
                  dataCertame: ed.dataAbertura ? ed.dataAbertura.slice(0, 10) : undefined,
                  objeto: ed.objeto || ed.object,
                  valorEstimado: ed.estimatedValue ? Number(ed.estimatedValue) : undefined,
                  fonte: 'monitorado',
                });
              }
            }
          }
        }
      } catch (monErr) {
        failedRequests += 1;
        console.error('[EditalSelector] Falha ao carregar monitorados.', monErr);
      }

      // 4. Busca Propostas vinculadas à empresa ativa
      try {
        const resPropostas = await api
          .get('/propostas', {
            params: { companyId },
          })
          .catch((error) => {
            failedRequests += 1;
            console.error('[EditalSelector] Falha ao carregar editais das propostas.', error);
            return { data: null };
          });

        const rawPropostas = resPropostas.data?.data || [];
        if (Array.isArray(rawPropostas)) {
          for (const prop of rawPropostas) {
            const notice = prop.procurementNotice;
            if (notice?.id) {
              const num = notice.noticeNumber || prop.titulo || `Proposta #${prop.id?.slice(0, 8)}`;
              const org = notice.buyerName || 'Órgão Licitante da Proposta';

              if (!listaFinal.some((e) => e.id === notice.id || e.numeroEdital === num)) {
                listaFinal.push({
                  id: notice.id,
                  numeroEdital: num,
                  orgao: org,
                  modalidade: inferirModalidade(notice.modality, notice.noticeNumber || notice.object),
                  objeto: notice.object,
                  valorEstimado: notice.estimatedValue ? Number(notice.estimatedValue) : undefined,
                  fonte: 'proposta',
                });
              }
            }
          }
        }
      } catch (propErr) {
        failedRequests += 1;
        console.error('[EditalSelector] Falha ao carregar propostas.', propErr);
      }

      // 5. Se houver selectedId informado (ex: vindo da URL ?edital=ID do Radar ou CRM)
      // e ele ainda não estiver na listaFinal, busca o edital diretamente via API
      if (
        selectedId &&
        !listaFinal.some(
          (x) =>
            x.id === selectedId ||
            x.numeroControlePNCP === selectedId ||
            x.id.toLowerCase() === selectedId.toLowerCase()
        )
      ) {
        try {
          const resDetalhe = await licitacoesApi.buscarPorId(selectedId).catch(() => null);
          const rawEd = resDetalhe?.data?.data || resDetalhe?.data;
          if (rawEd && (rawEd.id || rawEd.numeroControlePNCP)) {
            const edOpt: EditalOption = {
              id: rawEd.id || selectedId,
              numeroEdital:
                rawEd.numeroEdital ||
                rawEd.numeroProcesso ||
                rawEd.numeroControlePNCP ||
                `Edital #${selectedId.slice(0, 8)}`,
              numeroControlePNCP: rawEd.numeroControlePNCP,
              orgao: rawEd.orgao || rawEd.buyerName || 'Órgão Licitante',
              cnpjOrgao: rawEd.cnpjOrgao || rawEd.buyerDocument,
              modalidade: inferirModalidade(rawEd.modalidade || rawEd.modality, rawEd.numeroEdital || rawEd.objeto || rawEd.object),
              dataCertame: rawEd.closingAt
                ? String(rawEd.closingAt)
                : rawEd.dataEncerramento
                  ? String(rawEd.dataEncerramento)
                  : rawEd.dataLimite
                    ? String(rawEd.dataLimite)
                    : rawEd.openingAt
                      ? String(rawEd.openingAt)
                      : rawEd.dataAbertura
                        ? String(rawEd.dataAbertura)
                        : undefined,
              objeto: rawEd.objeto || rawEd.object,
              valorEstimado: rawEd.valorEstimado != null ? Number(rawEd.valorEstimado) : undefined,
              urlOficialPncp: rawEd.urlOficialPncp,
              itens: Array.isArray(rawEd.itens) ? rawEd.itens : [],
              fonte: 'salvo',
            };
            listaFinal.unshift(edOpt);
          }
        } catch (fetchErr) {
          console.warn('[EditalSelector] Falha ao carregar edital específico:', fetchErr);
        }
      }

      if (isMounted) {
        // Ordena para que os editais salvos para disputar apareçam primeiro
        listaFinal.sort((a, b) => {
          if (a.fonte === 'salvo' && b.fonte !== 'salvo') return -1;
          if (a.fonte !== 'salvo' && b.fonte === 'salvo') return 1;
          return 0;
        });

        setEditais(listaFinal);
        setLoadError(failedRequests > 2);
        setLoading(false);

        // Se já houver um ID pré-selecionado (currentSelectedProp ou selected), vincula imediatamente
        const targetPreselect = currentSelectedProp || selected;
        if (targetPreselect) {
          const match = listaFinal.find(
            (ed) =>
              ed.id === targetPreselect ||
              ed.numeroEdital === targetPreselect ||
              ed.numeroControlePNCP === targetPreselect ||
              ed.id.toLowerCase() === targetPreselect.toLowerCase()
          );
          if (match) {
            setSelected(match.id);
            setSelectedItem(match);
            onSelectEdital(match);
          }
        } else if (autoSelectFirst && listaFinal.length > 0 && !currentSelectedProp) {
          const primeiro = listaFinal[0];
          setSelected(primeiro.id);
          setSelectedItem(primeiro);
          onSelectEdital(primeiro);
        }
      }
    };

    carregarEditais();

    return () => {
      isMounted = false;
    };
  }, [companyId, currentSelectedProp]);

  useEffect(() => {
    if (currentSelectedProp) {
      setSelected(currentSelectedProp);
      const match = editais.find(
        (ed) =>
          ed.id === currentSelectedProp ||
          ed.numeroEdital === currentSelectedProp ||
          ed.numeroControlePNCP === currentSelectedProp ||
          ed.id.toLowerCase() === currentSelectedProp.toLowerCase()
      );
      if (match) {
        setSelectedItem(match);
      }
    }
  }, [currentSelectedProp, editais]);

  const isEncerrado = (ed: EditalOption) => {
    if (!ed.dataCertame) return false;
    try {
      const raw = String(ed.dataCertame).trim();
      const temHora = /[T ]\d{2}:\d{2}/.test(raw);
      const dataSessao = new Date(raw);
      if (isNaN(dataSessao.getTime())) return false;
      if (temHora) {
        return dataSessao.getTime() < Date.now();
      }
      const hoje = new Date();
      hoje.setHours(0, 0, 0, 0);
      return dataSessao < hoje;
    } catch {
      return false;
    }
  };

  const editaisFiltrados = editais.filter((ed) => {
    if (mostrarEncerrados) return true;
    if (ed.id === selected) return true;
    return !isEncerrado(ed);
  });

  const handleChange = (e: React.ChangeEvent<HTMLSelectElement>) => {
    const val = e.target.value;
    setSelected(val);

    if (!val) {
      setSelectedItem(null);
      return;
    }

    const item = editais.find((ed) => ed.id === val);
    if (item) {
      setSelectedItem(item);
      onSelectEdital(item);
    }
  };

  return (
    <div className={`space-y-2 ${className}`}>
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-1">
        <label className="text-xs font-black uppercase text-slate-700 flex items-center gap-1.5">
          <FileText size={14} className="text-[#EA580C]" />
          {label}
        </label>
        <div className="flex items-center gap-3">
          <label className="flex items-center gap-1.5 text-[11px] text-slate-500 cursor-pointer select-none">
            <input
              type="checkbox"
              checked={mostrarEncerrados}
              onChange={(e) => setMostrarEncerrados(e.target.checked)}
              className="rounded border-slate-300 text-[#081C3A] focus:ring-0"
            />
            <span>Mostrar encerrados</span>
          </label>
          {loading && (
            <span className="text-[10px] text-slate-400 font-bold flex items-center gap-1">
              <Loader2 size={10} className="animate-spin text-[#EA580C]" />
              Carregando editais...
            </span>
          )}
        </div>
      </div>

      {!loading && loadError && (
        <p role="status" className="text-xs text-amber-700">
          Não foi possível consultar todas as fontes de editais. Os resultados exibidos podem estar incompletos.
        </p>
      )}

      <div className="space-y-2">
        {editaisFiltrados.length > 5 && (
          <input
            type="text"
            value={buscaFiltro}
            onChange={(e) => setBuscaFiltro(e.target.value)}
            placeholder="Filtrar editais salvos por órgão, número ou objeto..."
            aria-label="Filtrar editais salvos"
            className="w-full py-2 px-3 bg-white border border-slate-200 rounded-xl text-xs font-semibold text-slate-800 focus:outline-none focus:ring-2 focus:ring-[#0070C0] transition-all"
          />
        )}
        <div className="relative">
          <select
            value={selected}
            onChange={handleChange}
            disabled={loading}
            className="w-full py-2.5 pl-3 pr-10 bg-slate-50 hover:bg-slate-100/80 border border-slate-300 rounded-xl text-xs font-bold text-slate-900 focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#C2410C] focus:border-transparent transition-all shadow-xs cursor-pointer disabled:opacity-50"
          >
            <option value="" className="text-slate-500 font-normal">
              {placeholder}
            </option>

            {editaisFiltrados
              .filter((ed) => {
                const q = buscaFiltro.trim().toLowerCase();
                if (!q) return true;
                return `${ed.numeroEdital} ${ed.orgao} ${ed.objeto} ${ed.modalidade}`.toLowerCase().includes(q);
              })
              .map((ed) => (
                <option key={ed.id} value={ed.id} className="text-slate-900 font-medium">
                  {ed.fonte === 'salvo' ? '★ [Salvo] ' : ed.fonte === 'monitorado' ? '• [Monitorado] ' : ''}
                  {ed.numeroEdital} — {ed.orgao} ({ed.modalidade})
                </option>
              ))}
          </select>
        </div>
      </div>

      {!loading && editaisFiltrados.length === 0 && (
        <p role="status" className="text-xs text-slate-500">
          Nenhum edital disponível no momento. {mostrarEncerrados ? '' : 'Ative "Mostrar encerrados" ou '} salve editais no Radar clicando em &quot;Salvar para Disputar&quot;.
        </p>
      )}

      {selectedItem && (
        <div className="bg-[#14532D]/5 border border-[#166534]/30 rounded-xl p-3 text-xs space-y-1.5 animate-fadeIn">
          <div className="flex items-center justify-between">
            <span className="font-black text-[#14532D] flex items-center gap-1.5">
              <CheckCircle2 size={14} className="text-[#14532D]" />
              {selectedItem.fonte === 'salvo' ? 'Edital salvo para disputar' : 'Edital oficial selecionado'}
            </span>
            <span className="text-[10px] font-bold uppercase px-2 py-0.5 rounded-full bg-[#14532D]/10 text-[#14532D] flex items-center gap-1 border border-[#166534]/20">
              {selectedItem.fonte === 'salvo' && <ShieldCheck size={11} className="text-[#14532D]" />}
              {selectedItem.modalidade}
            </span>
          </div>
          <div className="text-[11px] text-slate-600 grid grid-cols-1 sm:grid-cols-2 gap-1 pt-1 border-t border-[#166534]/15">
            <p className="truncate">
              <strong className="text-slate-800">Órgão:</strong> {selectedItem.orgao}
            </p>
            {selectedItem.dataCertame && (
              <p>
                <strong className="text-slate-800">Data da Sessão:</strong>{' '}
                {(() => {
                  const raw = String(selectedItem.dataCertame).trim();
                  const mIso = raw.match(/^(\d{4})-(\d{2})-(\d{2})[T ](\d{2}):(\d{2})/);
                  if (mIso && !/(?:Z|[+-]\d{2}:?\d{2})$/i.test(raw)) {
                    return `${mIso[3]}/${mIso[2]}/${mIso[1]}, ${mIso[4]}:${mIso[5]}`;
                  }
                  const d = new Date(raw);
                  if (!isNaN(d.getTime())) {
                    if (/[T ]\d{2}:\d{2}/.test(raw)) {
                      return d.toLocaleString('pt-BR', {
                        timeZone: 'America/Sao_Paulo',
                        day: '2-digit',
                        month: '2-digit',
                        year: 'numeric',
                        hour: '2-digit',
                        minute: '2-digit',
                      });
                    }
                    return raw.slice(0, 10).split('-').reverse().join('/');
                  }
                  return raw;
                })()}
              </p>
            )}
            {selectedItem.objeto && (
              <p className="sm:col-span-2 line-clamp-2">
                <strong className="text-slate-800">Objeto:</strong> {selectedItem.objeto}
              </p>
            )}
          </div>
        </div>
      )}
    </div>
  );
};

export default EditalSelector;
