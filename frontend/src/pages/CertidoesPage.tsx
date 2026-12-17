import React, { useState, useEffect, useCallback } from 'react';
import { Link } from 'react-router-dom';
import {
  FileCheck2,
  CheckCircle2,
  AlertTriangle,
  Clock,
  Building2,
  ShieldCheck,
  RefreshCw,
  Eye,
  ExternalLink,
} from 'lucide-react';
import axios from 'axios';
import toast from 'react-hot-toast';
import { certidoesApi } from '@/services/api';
import { useCompany, type Company } from '@/contexts/CompanyContext';
import { abrirDocumentoSeguro } from '@/utils/abrirDocumentoSeguro';

export interface CertidaoItem {
  id: string;
  nome: string;
  orgao: string;
  esfera: 'FEDERAL' | 'ESTADUAL' | 'MUNICIPAL' | 'TRABALHISTA' | 'JUDICIAL';
  validade: string | null;
  diasParaVencer: number | null;
  status: 'VALIDA' | 'VENCENDO' | 'VENCIDA' | 'SEM_VALIDADE';
  regularidade?: 'REGULAR' | 'IRREGULAR' | 'NAO_IDENTIFICADA';
  urlEmissao: string | null;
  urlValidacao: string | null;
  documentoId?: string;
  arquivoUrl?: string;
  temArquivo?: boolean;
}

export const CertidoesPage: React.FC = () => {
  const { selectedCompany, companyId } = useCompany();
  const [empresa, setEmpresa] = useState<Company | null>(selectedCompany);
  const [certidoes, setCertidoes] = useState<CertidaoItem[]>([]);
  const [carregando, setCarregando] = useState(true);
  const [sincronizando, setSincronizando] = useState(false);
  const [erroCarregamento, setErroCarregamento] = useState<string | null>(null);

  const carregarCertidoes = useCallback(async (company: Company | null) => {
    setCarregando(true);
    setErroCarregamento(null);
    setEmpresa(company);
    try {
      if (!company?.id) {
        setCertidoes([]);
        return;
      }

      const response = await certidoesApi.listar({ empresa_id: company.id });
      const raw = response.data?.data ?? response.data;
      const registros = Array.isArray(raw) ? raw : [];
      setCertidoes(registros);
    } catch (error) {
      console.error('[Certidões] Falha ao carregar dados da empresa.', error);
      setErroCarregamento('Não foi possível carregar as certidões da empresa. Tente novamente.');
      toast.error('Não foi possível carregar as certidões da empresa.');
    } finally {
      setCarregando(false);
    }
  }, []);

  useEffect(() => {
    if (!companyId) return;
    void carregarCertidoes(selectedCompany);
  }, [companyId, selectedCompany, carregarCertidoes]);

  const sincronizarCertidoes = async () => {
    if (!selectedCompany || sincronizando) return;

    setSincronizando(true);
    try {
      const syncResp: any = await certidoesApi.forceSync();
      const payload = syncResp?.data ?? syncResp;
      if (payload?.mode === 'MODO_ASSISTIDO') {
        toast(payload.message || 'Use os links oficiais para emitir e anexe os PDFs no Cofre de Documentos.', { duration: 6000 });
      } else {
        toast.success('Certidões atualizadas com sucesso!');
      }
      await carregarCertidoes(selectedCompany);
    } catch (error) {
      const message = axios.isAxiosError<{ message?: string }>(error)
        ? error.response?.data?.message
        : undefined;
      toast.error(message || 'Não foi possível atualizar as certidões agora. Tente novamente em instantes.');
    } finally {
      setSincronizando(false);
    }
  };

  const getStatusBadge = (st: CertidaoItem['status'], dias: number | null) => {
    if (st === 'VALIDA') {
      return (
        <span className="px-3 py-1 rounded-full text-[11px] font-bold bg-emerald-50 text-emerald-700 border border-emerald-200 inline-flex items-center gap-1">
          <CheckCircle2 size={12} /> Em dia {dias !== null ? `(${dias} dias restantes)` : ''}
        </span>
      );
    }
    if (st === 'VENCENDO') {
      return (
        <span className="px-3 py-1 rounded-full text-[11px] font-bold bg-amber-50 text-amber-700 border border-amber-200 inline-flex items-center gap-1">
          <Clock size={12} /> Atenção: vence em {dias} dias
        </span>
      );
    }
    if (st === 'SEM_VALIDADE') {
      return (
        <span className="px-3 py-1 rounded-full text-[11px] font-bold bg-slate-100 text-slate-600 border border-slate-200 inline-flex items-center gap-1">
          <AlertTriangle size={12} /> Pendente de emissão
        </span>
      );
    }
    return (
      <span className="px-3 py-1 rounded-full text-[11px] font-bold bg-red-50 text-red-700 border border-red-200 inline-flex items-center gap-1">
        <AlertTriangle size={12} /> Vencida: renovar para habilitar
      </span>
    );
  };

  const getRegularityBadge = (regularidade: CertidaoItem['regularidade']) => {
    if (regularidade === 'REGULAR') {
      return <span className="mt-1 block text-[11px] font-bold text-emerald-700">Situação 100% regular</span>;
    }
    if (regularidade === 'IRREGULAR') {
      return <span className="mt-1 block text-[11px] font-bold text-red-700">Pendência fiscal ou cadastral</span>;
    }
    return null;
  };

  return (
    <div className="min-h-screen bg-[#F8FAFC] text-slate-800 p-6 md:p-8 font-sans">
      <div className="max-w-7xl mx-auto space-y-6">
        <header className="flex flex-col md:flex-row md:items-center md:justify-between gap-4">
          <div className="flex items-center gap-3">
            <span className="p-2.5 bg-[#081c3a] text-white rounded-xl shadow-md">
              <FileCheck2 size={24} />
            </span>
            <div>
              <h1 className="text-2xl font-black text-[#081c3a] tracking-tight">
                Monitoramento de Certidões
              </h1>
              <p className="text-xs text-slate-500 font-medium">
                Acompanhe a validade das certidões exigidas para participar das licitações.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => void sincronizarCertidoes()}
            disabled={!selectedCompany || sincronizando || carregando}
            className="inline-flex items-center justify-center gap-2 rounded-full bg-brand-orange hover:bg-orange-600 px-5 py-2.5 text-xs font-bold text-white shadow-sm transition disabled:cursor-not-allowed disabled:opacity-50 cursor-pointer"
          >
            <RefreshCw size={15} className={sincronizando ? 'animate-spin' : ''} />
            {sincronizando ? 'Atualizando certidões...' : 'Atualizar Certidões'}
          </button>
        </header>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          <div className="bg-white p-5 rounded-2xl border border-slate-200/80 shadow-sm flex items-center gap-4">
            <div className="p-3 bg-emerald-50 text-emerald-600 rounded-xl">
              <CheckCircle2 size={22} />
            </div>
            <div>
              <p className="text-xs font-bold text-slate-500 uppercase tracking-wider">Em Dia</p>
              <p className="text-xl font-black text-slate-900">
                {carregando ? 'Carregando...' : `${certidoes.filter((c) => c.status === 'VALIDA' && c.regularidade !== 'IRREGULAR').length} de ${certidoes.length}`}
              </p>
              <p className="text-[11px] text-slate-400">Certidões válidas</p>
            </div>
          </div>

          <div className="bg-white p-5 rounded-2xl border border-slate-200/80 shadow-sm flex items-center gap-4">
            <div className="p-3 bg-orange-50 text-orange-600 rounded-xl">
              <Clock size={22} />
            </div>
            <div>
              <p className="text-xs font-bold text-slate-500 uppercase tracking-wider">Atenção Renovação</p>
              <p className="text-xl font-black text-orange-600">
                {certidoes.filter((c) => c.status === 'VENCENDO').length} {certidoes.filter((c) => c.status === 'VENCENDO').length === 1 ? 'certidão' : 'certidões'}
              </p>
              <p className="text-[11px] text-slate-400">Vence em menos de 15 dias</p>
            </div>
          </div>

          <div className="bg-white p-5 rounded-2xl border border-slate-200/80 shadow-sm flex items-center gap-4">
            <div className="p-3 bg-blue-50 text-[#081c3a] rounded-xl">
              <Building2 size={22} />
            </div>
            <div>
              <p className="text-xs font-bold text-slate-500 uppercase tracking-wider">Empresa Ativa</p>
              <p className="text-[13px] font-black font-mono text-slate-900 whitespace-nowrap">
                {(() => {
                  const d = String(empresa?.cnpj || '').replace(/\D/g, '');
                  if (d.length === 14) return d.replace(/^(\d{2})(\d{3})(\d{3})(\d{4})(\d{2})$/, '$1.$2.$3/$4-$5');
                  return empresa?.cnpj || 'Nenhuma empresa';
                })()}
              </p>
              <p className="text-[11px] text-slate-400 truncate max-w-[160px]">{empresa?.razaoSocial || 'Selecione uma empresa'}</p>
            </div>
          </div>

          <div className="bg-white p-5 rounded-2xl border border-slate-200/80 shadow-sm flex items-center gap-4">
            <div className="p-3 bg-red-50 text-red-600 rounded-xl">
              <AlertTriangle size={22} />
            </div>
            <div>
              <p className="text-xs font-bold text-slate-500 uppercase tracking-wider">Vencidas</p>
              <p className="text-xl font-black text-red-700">
                {certidoes.filter((c) => c.status === 'VENCIDA').length} {certidoes.filter((c) => c.status === 'VENCIDA').length === 1 ? 'certidão' : 'certidões'}
              </p>
              <p className="text-[11px] text-slate-400">Precisam de renovação</p>
            </div>
          </div>
        </div>

        <div className="rounded-2xl border border-blue-200 bg-blue-50/80 px-5 py-4 text-xs leading-relaxed text-blue-950 flex items-start gap-3">
          <ShieldCheck className="w-5 h-5 text-[#0070c0] shrink-0 mt-0.5" />
          <div>
            <strong className="font-bold text-[#081c3a]">Orientação da Luli:</strong> As 6 certidões de regularidade (Receita Federal/INSS, FGTS, Trabalhista CNDT, Estadual, Municipal e Falência/Concordata) garantem que sua empresa possa assinar contratos públicos sem surpresas. Para microempresas e EPPs com pendência fiscal momentânea, a Lei 14.133/2021 assegura o direito de apresentar a certidão regularizada em até 5 dias úteis após a vitória.
          </div>
        </div>

        <div className="bg-white rounded-2xl border border-slate-200/80 shadow-sm overflow-hidden">
          <div className="p-6 border-b border-slate-100 flex items-center justify-between">
            <div>
              <h3 className="text-base font-black text-slate-900 flex items-center gap-2">
                <ShieldCheck size={18} className="text-[#081c3a]" />
                Situação das Certidões · {certidoes.length}
              </h3>
              <p className="text-xs text-slate-500">
                Verde: em dia · Laranja: perto do vencimento · Vermelho: vencida
              </p>
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs border-collapse">
              <thead>
                <tr className="border-b border-slate-200 text-slate-500 uppercase font-black tracking-wider text-[10px] bg-slate-50/70">
                  <th className="py-3 px-5">Certidão</th>
                  <th className="py-3 px-4">Órgão Emissor</th>
                  <th className="py-3 px-4">Esfera</th>
                  <th className="py-3 px-4">Validade</th>
                  <th className="py-3 px-4">Situação</th>
                  <th className="py-3 px-4 text-center">Arquivo</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {carregando ? (
                  <tr>
                    <td colSpan={6} className="py-8 text-center text-slate-500">
                      Carregando certidões da empresa...
                    </td>
                  </tr>
                ) : erroCarregamento ? (
                  <tr>
                    <td colSpan={6} className="py-8 text-center text-red-700">
                      {erroCarregamento}{' '}
                      <button type="button" onClick={() => void carregarCertidoes(selectedCompany)} className="font-bold underline">
                        Tentar novamente
                      </button>
                    </td>
                  </tr>
                ) : !empresa ? (
                  <tr>
                    <td colSpan={6} className="py-8 text-center text-slate-600">
                      Selecione uma empresa para acompanhar as certidões.
                    </td>
                  </tr>
                ) : certidoes.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="py-8 text-center text-slate-600">
                      Nenhuma certidão cadastrada para esta empresa. Clique em Atualizar Certidões acima.
                    </td>
                  </tr>
                ) : certidoes.map((c) => (
                  <tr key={c.id} className="hover:bg-slate-50/80 transition-colors">
                    <td className="py-4 px-5">
                      <p className="font-black text-slate-900">{c.nome}</p>
                    </td>
                    <td className="py-4 px-4 font-bold text-slate-600">{c.orgao}</td>
                    <td className="py-4 px-4">
                      <span className="px-2.5 py-0.5 rounded-full bg-slate-100 text-slate-600 font-bold text-[10px]">
                        {c.esfera}
                      </span>
                    </td>
                    <td className="py-4 px-4 font-bold text-slate-800">{c.validade || 'Não informada'}</td>
                    <td className="py-4 px-4">
                      {getStatusBadge(c.status, c.diasParaVencer)}
                      {getRegularityBadge(c.regularidade)}
                    </td>
                    <td className="py-4 px-4 text-center">
                      {c.status !== 'SEM_VALIDADE' && (c.arquivoUrl || c.temArquivo) ? (
                        <button
                          type="button"
                          onClick={() =>
                            void abrirDocumentoSeguro(
                              c.arquivoUrl || `/api/v1/certidoes/${c.id}/download`,
                              `${c.nome}.pdf`
                            )
                          }
                          className="inline-flex items-center gap-1 text-xs font-bold text-emerald-700 hover:text-emerald-900 hover:underline cursor-pointer"
                        >
                          <Eye className="h-3.5 w-3.5" />
                          <span>Visualizar</span>
                        </button>
                      ) : (
                        <div className="inline-flex items-center justify-center gap-1.5">
                          {c.urlEmissao && (
                            <a
                              href={c.urlEmissao}
                              target="_blank"
                              rel="noreferrer"
                              className="inline-flex items-center gap-1 rounded-lg border border-blue-200 bg-blue-50 hover:bg-blue-100 px-2.5 py-1 text-[11px] font-bold text-brand-blue transition"
                              title="Emitir gratuitamente no portal oficial do órgão"
                            >
                              <span>Emitir</span>
                              <ExternalLink className="h-3 w-3" />
                            </a>
                          )}
                          <Link
                            to="/fornecedor/habilitacao"
                            className="inline-flex items-center gap-1 rounded-lg bg-slate-100 hover:bg-slate-200 px-2.5 py-1 text-[11px] font-bold text-[#081c3a] transition"
                          >
                            Anexar
                          </Link>
                        </div>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    </div>
  );
};

export default CertidoesPage;