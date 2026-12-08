import { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Buildings, CaretDown, CheckCircle, MagnifyingGlass, PlusCircle, PencilSimple } from '@phosphor-icons/react';
import toast from 'react-hot-toast';
import { useCompany } from '../../contexts/CompanyContext';

function formatCnpj(value?: string | null) {
  const digits = (value || '').replace(/\D/g, '');
  if (digits.length !== 14) return value || 'CNPJ não informado';
  return digits.replace(/^(\d{2})(\d{3})(\d{3})(\d{4})(\d{2})$/, '$1.$2.$3/$4-$5');
}

export default function CompanySelector() {
  const navigate = useNavigate();
  const {
    companies,
    selectedCompany,
    setSelectedCompany,
    loadingCompanies,
    switchingCompany,
  } = useCompany();

  const [aberto, setAberto] = useState(false);
  const [busca, setBusca] = useState('');
  const containerRef = useRef<HTMLDivElement | null>(null);

  const options = companies.length > 0
    ? companies
    : selectedCompany
      ? [selectedCompany]
      : [];

  const opcoesFiltradas = options.filter((company) => {
    const q = busca.trim().toLowerCase();
    if (!q) return true;
    return (
      String(company.razaoSocial || '').toLowerCase().includes(q) ||
      String(company.cnpj || '').replace(/\D/g, '').includes(q.replace(/\D/g, ''))
    );
  });

  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(event.target as Node)) {
        setAberto(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  const handleSelecionar = (company: (typeof options)[number]) => {
    if (company.id !== selectedCompany?.id) {
      setSelectedCompany(company);
      toast.success(`Empresa ativa alterada para ${company.razaoSocial}`);
    }
    setAberto(false);
    setBusca('');
  };

  return (
    <div ref={containerRef} className="relative min-w-0">
      <button
        type="button"
        onClick={() => setAberto((prev) => !prev)}
        disabled={loadingCompanies || switchingCompany}
        aria-expanded={aberto}
        aria-haspopup="listbox"
        title={
          selectedCompany
            ? `Empresa ativa: ${selectedCompany.razaoSocial} (${formatCnpj(selectedCompany.cnpj)}). Clique para trocar ou cadastrar outra empresa.`
            : 'Clique para selecionar ou cadastrar uma empresa'
        }
        className="flex min-w-0 items-center gap-2 rounded-xl border border-slate-200 bg-white px-3 py-2 text-left shadow-sm transition hover:border-brand-orange/60 hover:bg-orange-50/30 disabled:cursor-wait disabled:opacity-60 cursor-pointer"
      >
        <Buildings className="h-5 w-5 shrink-0 text-brand-orange" weight="duotone" aria-hidden="true" />
        <div className="min-w-0 flex-1 leading-tight">
          <div className="flex items-center gap-1.5">
            <span className="text-[10px] font-black uppercase tracking-wide text-slate-500">
              Empresa ativa
            </span>
            <span className="rounded bg-orange-100 px-1.5 py-0.5 text-[9px] font-extrabold uppercase text-brand-orange">
              {options.length > 1 ? `Trocar (${options.length})` : 'Trocar'}
            </span>
          </div>
          <p className="max-w-36 truncate text-xs font-bold text-brand-blue sm:max-w-64">
            {loadingCompanies
              ? 'Carregando empresas...'
              : selectedCompany
                ? selectedCompany.razaoSocial
                : 'Selecionar empresa'}
          </p>
        </div>
        <CaretDown
          className={`h-4 w-4 shrink-0 text-slate-500 transition-transform ${aberto ? 'rotate-180 text-brand-orange' : ''}`}
          weight="bold"
          aria-hidden="true"
        />
      </button>

      {aberto && (
        <div
          role="listbox"
          className="absolute right-0 z-[70] mt-2 w-80 sm:w-96 overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl"
        >
          <div className="border-b border-slate-100 bg-slate-50 px-4 py-3">
            <p className="text-xs font-black uppercase tracking-wide text-[#081C3A]">
              Selecionar Empresa para Operação
            </p>
            <p className="text-[11px] text-slate-500 mt-0.5">
              Todas as análises, certidões, propostas e lances usam a empresa ativa abaixo.
            </p>
            {options.length >= 3 && (
              <div className="relative mt-2.5">
                <MagnifyingGlass className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
                <input
                  type="text"
                  value={busca}
                  onChange={(e) => setBusca(e.target.value)}
                  placeholder="Buscar por nome ou CNPJ..."
                  className="w-full rounded-lg border border-slate-200 bg-white py-1.5 pl-8 pr-3 text-xs text-slate-700 outline-none focus:border-brand-blue"
                />
              </div>
            )}
          </div>

          <div className="max-h-64 overflow-y-auto divide-y divide-slate-100">
            {opcoesFiltradas.length === 0 ? (
              <div className="px-4 py-6 text-center text-xs text-slate-500">
                Nenhuma empresa encontrada com esse filtro.
              </div>
            ) : (
              opcoesFiltradas.map((company) => {
                const isAtiva = company.id === selectedCompany?.id;
                return (
                  <button
                    key={company.id}
                    type="button"
                    onClick={() => handleSelecionar(company)}
                    className={`flex w-full items-start justify-between gap-3 px-4 py-3 text-left transition cursor-pointer ${
                      isAtiva ? 'bg-orange-50/70' : 'hover:bg-slate-50'
                    }`}
                  >
                    <div className="min-w-0">
                      <p className={`truncate text-xs font-bold ${isAtiva ? 'text-brand-orange' : 'text-[#081C3A]'}`}>
                        {company.razaoSocial}
                      </p>
                      <p className="mt-0.5 text-[11px] font-medium text-slate-500">
                        CNPJ: {formatCnpj(company.cnpj)}
                        {(company as any).uf ? ` · ${(company as any).uf}` : ''}
                      </p>
                    </div>
                    {isAtiva ? (
                      <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-emerald-100 px-2 py-0.5 text-[10px] font-bold text-emerald-700">
                        <CheckCircle className="h-3 w-3" weight="fill" />
                        Ativa
                      </span>
                    ) : (
                      <span className="shrink-0 rounded-full border border-slate-200 px-2 py-0.5 text-[10px] font-bold text-slate-600">
                        Usar
                      </span>
                    )}
                  </button>
                );
              })
            )}
          </div>

          <div className="grid grid-cols-2 gap-2 border-t border-slate-100 bg-slate-50 p-3">
            <button
              type="button"
              onClick={() => {
                setAberto(false);
                navigate('/fornecedor/configuracoes');
              }}
              className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-[#081C3A] px-3 py-2 text-[11px] font-bold text-white transition hover:bg-slate-800 cursor-pointer"
            >
              <PlusCircle className="h-3.5 w-3.5 text-brand-orange" weight="bold" />
              Nova Empresa
            </button>
            <button
              type="button"
              onClick={() => {
                setAberto(false);
                navigate('/fornecedor/empresa');
              }}
              className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3 py-2 text-[11px] font-bold text-[#081C3A] transition hover:bg-slate-100 cursor-pointer"
            >
              <PencilSimple className="h-3.5 w-3.5 text-brand-blue" weight="bold" />
              Editar Ativa
            </button>
          </div>
        </div>
      )}

      {switchingCompany ? (
        <span className="sr-only" role="status">Atualizando dados da empresa selecionada</span>
      ) : null}
    </div>
  );
}