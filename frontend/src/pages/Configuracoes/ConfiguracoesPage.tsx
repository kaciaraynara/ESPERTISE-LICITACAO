import { useState, useEffect } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { 
  Settings, Building, ShieldCheck, Bell, 
  Sliders, Eye, Save, CheckCircle2, Loader2, Send, Plus, Lock, RotateCcw, Download
} from 'lucide-react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import api, { authApi, empresasApi, notificacoesApi } from '@services/api';
import { useAuthStore } from '@/store/auth.store';
import { useCompany } from '@/contexts/CompanyContext';
import { PaywallModal } from '@/components/monetization/PaywallModal';
import toast from 'react-hot-toast';
import { formatCnpjMask, isValidCnpj, sanitizeCnpj } from '@/utils/cnpj';
import { useBrasilApiCnpj } from '@/hooks/useBrasilApiCnpj';
import {
  carregarPreferenciasAcessibilidade,
  salvarPreferenciasAcessibilidade,
  PADRAO_ACESSIBILIDADE,
  carregarPreferenciasOperacionais,
  salvarPreferenciasOperacionais,
  lerTextoEmVozAlta,
  pararLeituraVoz,
  type PreferenciasAcessibilidade,
  type PreferenciasOperacionais,
  type TamanhoFonteA11y,
} from '@/utils/acessibilidade';

export default function ConfiguracoesPage() {
  const [searchParams] = useSearchParams();
  const resolverAbaInicial = (): 'EMPRESA' | 'CONTA' | 'NOTIFICACOES' | 'PREFERENCIAS' | 'ACESSIBILIDADE' => {
    const t = String(searchParams.get('tab') || '').toLowerCase();
    if (t === 'alertas' || t === 'notificacoes') return 'NOTIFICACOES';
    if (t === 'preferencias') return 'PREFERENCIAS';
    if (t === 'acessibilidade') return 'ACESSIBILIDADE';
    if (t === 'conta' || t === 'seguranca') return 'CONTA';
    return 'EMPRESA';
  };
  const [abaAtiva, setAbaAtiva] = useState<'EMPRESA' | 'CONTA' | 'NOTIFICACOES' | 'PREFERENCIAS' | 'ACESSIBILIDADE'>(resolverAbaInicial);

  useEffect(() => {
    const tabParam = searchParams.get('tab');
    if (tabParam) {
      setAbaAtiva(resolverAbaInicial());
    }
  }, [searchParams]);
  const [a11yPrefs, setA11yPrefs] = useState<PreferenciasAcessibilidade>(() => carregarPreferenciasAcessibilidade());
  const [opsPrefs, setOpsPrefs] = useState<PreferenciasOperacionais>(() => carregarPreferenciasOperacionais());
  const [nomePerfil, setNomePerfil] = useState<string>('');
  const [novaSenha, setNovaSenha] = useState<string>('');
  const [confirmarSenha, setConfirmarSenha] = useState<string>('');
  const [salvandoConta, setSalvandoConta] = useState<boolean>(false);
  const [mostrarFormularioEmpresa, setMostrarFormularioEmpresa] = useState(false);
  const [consultarReceitaSobDemanda, setConsultarReceitaSobDemanda] = useState(false);
  const [novoCnpj, setNovoCnpj] = useState('');
  const [mostrarModalUpgrade, setMostrarModalUpgrade] = useState(false);
  const queryClient = useQueryClient();
  const authUser = useAuthStore((state) => state.user);
  const activePlanId = useAuthStore((state) => state.activePlanId);
  const planAccessLoaded = useAuthStore((state) => state.planAccessLoaded);
  const { refreshCompanies } = useCompany();
  const updateUser = useAuthStore((state) => state.updateUser);

  const { data: empresasResp, isLoading } = useQuery({
    queryKey: ['minhas_empresas'],
    queryFn: async () => {
      const res = await empresasApi.listar();
      return res.data;
    }
  });

  const empresas = Array.isArray(empresasResp?.data) ? empresasResp.data : [];
  const empresa = empresas[0];
  const plansQuery = useQuery({
    queryKey: ['planos-disponiveis'],
    queryFn: async () => {
      const response = await api.get('/pagamentos/planos');
      return response.data?.data as Array<{
        id: string;
        limites?: { maxCompanies?: number };
      }>;
    },
    staleTime: 5 * 60 * 1000,
  });
  const normalizedPlanId = activePlanId === 'avancado' ? 'pro' : activePlanId;
  const companyLimit = plansQuery.data?.find((plan) => plan.id === normalizedPlanId)?.limites?.maxCompanies;
  const hasResolvedCompanyLimit =
    planAccessLoaded && plansQuery.isSuccess && Number.isInteger(companyLimit) && (companyLimit ?? 0) > 0;
  const limitReached = hasResolvedCompanyLimit && empresas.length >= (companyLimit ?? 0);
  const nextPlanLabel = normalizedPlanId === 'basic' || normalizedPlanId === 'free'
    ? 'Fazer Upgrade para o plano Avançado'
    : normalizedPlanId === 'pro'
      ? 'Fazer Upgrade para o plano Master'
      : 'Ver opções de plano';

  const [formData, setFormData] = useState({
    razaoSocial: '',
    nomeFantasia: '',
    cnpj: '',
    cep: '',
    logradouro: '',
    bairro: '',
    cidade: '',
    uf: '',
    cnaePrincipal: '',
    porte: '',
    status: '',
    telefone: '',
    email: authUser?.email || '',
    whatsapp: authUser?.telefone || '',
  });

  useEffect(() => {
    if (empresa) {
      setFormData((prev) => ({
        ...prev,
        razaoSocial: empresa.razaoSocial || empresa.razao_social || prev.razaoSocial || '',
        nomeFantasia: empresa.nomeFantasia || empresa.nome_fantasia || prev.nomeFantasia || '',
        cnpj: formatCnpjMask(empresa.cnpj || prev.cnpj || ''),
        cep: empresa.cep || prev.cep || '',
        logradouro: empresa.logradouro || prev.logradouro || '',
        bairro: empresa.bairro || prev.bairro || '',
        cidade: empresa.municipio || empresa.cidade || prev.cidade || '',
        uf: empresa.uf || prev.uf || '',
        cnaePrincipal: empresa.cnaePrincipal || empresa.cnae_principal || prev.cnaePrincipal || '',
        porte: empresa.porte || prev.porte || '',
        status: empresa.status || prev.status || '',
        telefone: empresa.telefone || authUser?.telefone || prev.telefone || '',
        email: empresa.email || authUser?.email || prev.email || '',
        whatsapp: authUser?.telefone || empresa.telefone || prev.whatsapp || '',
      }));
    }
  }, [
    empresa?.id,
    empresa?.razaoSocial,
    empresa?.razao_social,
    empresa?.cep,
    empresa?.logradouro,
    empresa?.bairro,
    empresa?.municipio,
    empresa?.uf,
    empresa?.cnaePrincipal,
    empresa?.cnae_principal,
    empresa?.porte,
    empresa?.status,
    empresa?.telefone,
    empresa?.email,
    authUser?.telefone,
    authUser?.email,
  ]);

  const {
    isLoading: isBuscandoCnpj,
    error: erroBuscaCnpj,
  } = useBrasilApiCnpj(formData.cnpj, {
    enabled: consultarReceitaSobDemanda,
    onSuccess: (dados) => {
      setConsultarReceitaSobDemanda(false);
      setFormData((prev) => ({
        ...prev,
        razaoSocial: dados.razaoSocial || prev.razaoSocial,
        nomeFantasia: dados.nomeFantasia || prev.nomeFantasia,
        cep: dados.cep || prev.cep,
        logradouro: dados.logradouro || prev.logradouro,
        bairro: dados.bairro || prev.bairro,
        cidade: dados.cidade || prev.cidade,
        uf: dados.uf || prev.uf,
        cnaePrincipal: dados.cnaePrincipal || prev.cnaePrincipal,
        status: dados.status || prev.status,
      }));
    },
  });

  const {
    isLoading: isBuscandoNovoCnpj,
    error: erroBuscaNovoCnpj,
    data: dadosNovoCnpj,
  } = useBrasilApiCnpj(novoCnpj, {
    enabled: mostrarFormularioEmpresa,
    onSuccess: (dados) => {
      setFormData((prev) => ({
        ...prev,
        cnpj: formatCnpjMask(dados.cnpj),
        razaoSocial: dados.razaoSocial || prev.razaoSocial,
        nomeFantasia: dados.nomeFantasia || prev.nomeFantasia,
        cep: dados.cep || prev.cep,
        logradouro: dados.logradouro || prev.logradouro,
        bairro: dados.bairro || prev.bairro,
        cidade: dados.cidade || prev.cidade,
        uf: dados.uf || prev.uf,
        cnaePrincipal: dados.cnaePrincipal || prev.cnaePrincipal,
        status: dados.status || prev.status,
      }));
    },
  });

  const mutation = useMutation({
    mutationFn: async (data: { empresa: Record<string, unknown>; whatsapp: string }) => {
      const companyRequest = empresa?.id
        ? empresasApi.atualizar(empresa.id, data.empresa)
        : empresasApi.criar(data.empresa);
      const requests = [companyRequest];
      if (data.whatsapp !== (authUser?.telefone || '')) {
        requests.push(authApi.updateProfile({ telefone: data.whatsapp }));
      }
      return Promise.all(requests);
    },
    onSuccess: async (_result, variables) => {
      updateUser({ telefone: variables.whatsapp });
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['minhas_empresas'] }),
        refreshCompanies(),
      ]);
      toast.success('Configurações salvas com sucesso!');
    },
    onError: (err: any) => {
      toast.error(err?.response?.data?.message || 'Erro ao salvar configurações.');
    }
  });

  const addCompanyMutation = useMutation({
    mutationFn: async (cnpj: string) =>
      empresasApi.criar({
        cnpj: sanitizeCnpj(cnpj),
        razao_social: dadosNovoCnpj?.razaoSocial || formData.razaoSocial || undefined,
        nome_fantasia: dadosNovoCnpj?.nomeFantasia || formData.nomeFantasia || undefined,
        municipio: dadosNovoCnpj?.cidade || formData.cidade || undefined,
        uf: dadosNovoCnpj?.uf || formData.uf || undefined,
        cnae_principal: dadosNovoCnpj?.cnaePrincipal || formData.cnaePrincipal || undefined,
      }),
    onSuccess: async () => {
      toast.success('Empresa adicionada com sucesso.');
      setNovoCnpj('');
      setMostrarFormularioEmpresa(false);
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['minhas_empresas'] }),
        refreshCompanies(),
      ]);
    },
    onError: (error: any) => {
      toast.error(error?.response?.data?.message || 'Não foi possível adicionar a empresa.');
    },
  });

  const handleAdicionarEmpresa = () => {
    if (limitReached) {
      setMostrarFormularioEmpresa(false);
      setMostrarModalUpgrade(true);
      return;
    }

    if (!hasResolvedCompanyLimit) {
      toast.error('Não foi possível confirmar o limite do seu plano. Tente novamente.');
      return;
    }

    setMostrarFormularioEmpresa(true);
  };

  const handleSubmitNovaEmpresa = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const cnpjLimpo = sanitizeCnpj(novoCnpj);
    if (!isValidCnpj(cnpjLimpo, { optional: false })) {
      toast.error('Informe um CNPJ válido com 14 caracteres alfanuméricos (XX.XXX.XXX/XXXX-XX).');
      return;
    }
    if (limitReached) {
      setMostrarFormularioEmpresa(false);
      setMostrarModalUpgrade(true);
      return;
    }
    addCompanyMutation.mutate(cnpjLimpo);
  };

  const [enviandoSms, setEnviandoSms] = useState(false);

  const handleEnviarSmsTeste = async () => {
    if (!formData.whatsapp?.trim()) {
      toast.error('Informe um número de telefone com DDD para testar o envio.');
      return;
    }
    setEnviandoSms(true);
    const toastId = toast.loading('Enviando mensagem de teste por WhatsApp/SMS...');
    try {
      const res = await notificacoesApi.enviarSmsTeste(formData.whatsapp);
      toast.success(res.data?.message || 'SMS de teste enviado com sucesso!', { id: toastId });
    } catch (err: any) {
      toast.error(err?.response?.data?.message || 'Falha ao disparar SMS de teste.', { id: toastId });
    } finally {
      setEnviandoSms(false);
    }
  };

  useEffect(() => {
    if (authUser?.nome && !nomePerfil) setNomePerfil(authUser.nome);
  }, [authUser?.nome]);

  const handleSalvarContaESenha = async (e: React.FormEvent) => {
    e.preventDefault();
    if (novaSenha && novaSenha.length < 8) {
      toast.error('A nova senha deve ter pelo menos 8 caracteres.');
      return;
    }
    if (novaSenha && novaSenha !== confirmarSenha) {
      toast.error('A confirmação da senha não confere.');
      return;
    }
    setSalvandoConta(true);
    try {
      await authApi.updateProfile({
        nome: nomePerfil.trim() || undefined,
        ...(novaSenha ? { senha: novaSenha } : {}),
      });
      toast.success(novaSenha ? 'Perfil e senha atualizados com sucesso!' : 'Dados da conta atualizados com sucesso!');
      setNovaSenha('');
      setConfirmarSenha('');
    } catch (err: any) {
      toast.error(err?.response?.data?.message || 'Não foi possível atualizar a conta agora.');
    } finally {
      setSalvandoConta(false);
    }
  };

  const handleSave = () => {
    const cleanFormCnpj = sanitizeCnpj(formData.cnpj);
    if (cleanFormCnpj.length > 0 && !isValidCnpj(cleanFormCnpj, { optional: false })) {
      toast.error('O CNPJ informado é inválido. Use 14 caracteres alfanuméricos (XX.XXX.XXX/XXXX-XX).');
      return;
    }
    mutation.mutate({
      empresa: {
        razaoSocial: formData.razaoSocial,
        razao_social: formData.razaoSocial,
        nomeFantasia: formData.nomeFantasia,
        nome_fantasia: formData.nomeFantasia,
        cnpj: cleanFormCnpj,
        cep: formData.cep,
        logradouro: formData.logradouro,
        bairro: formData.bairro,
        municipio: formData.cidade,
        uf: formData.uf,
        cnaePrincipal: formData.cnaePrincipal,
        cnae_principal: formData.cnaePrincipal,
        porte: formData.porte,
        telefone: formData.telefone.trim(),
        email: formData.email.trim(),
        status: formData.status,
      },
      whatsapp: formData.whatsapp.trim(),
    });
  };

  const atualizarA11y = (parcial: Partial<PreferenciasAcessibilidade>) => {
    const proximo = { ...a11yPrefs, ...parcial };
    setA11yPrefs(proximo);
    salvarPreferenciasAcessibilidade(proximo);
  };

  const restaurarA11y = () => {
    setA11yPrefs({ ...PADRAO_ACESSIBILIDADE });
    salvarPreferenciasAcessibilidade({ ...PADRAO_ACESSIBILIDADE });
    toast.success('Configurações de acessibilidade restauradas para o padrão.');
  };

  const atualizarOps = (parcial: Partial<PreferenciasOperacionais>) => {
    const proximo = { ...opsPrefs, ...parcial };
    setOpsPrefs(proximo);
    salvarPreferenciasOperacionais(proximo);
  };

  const ativarPushNavegador = async () => {
    if (typeof window === 'undefined' || !('Notification' in window)) {
      toast.error('Seu navegador não suporta notificações push nativas.');
      return;
    }
    try {
      const perm = await Notification.requestPermission();
      if (perm === 'granted') {
        atualizarOps({ alertaPushNavegador: true });
        toast.success('Notificações do navegador ativadas com sucesso!');
      } else {
        atualizarOps({ alertaPushNavegador: false });
        toast.error('Permissão de notificações bloqueada no navegador.');
      }
    } catch {
      toast.error('Não foi possível solicitar permissão de notificações agora.');
    }
  };

  const exportarDadosLgpd = () => {
    const pacote = {
      exportadoEm: new Date().toISOString(),
      usuario: {
        nome: authUser?.nome || nomePerfil,
        email: authUser?.email || formData.email,
        telefone: formData.whatsapp,
      },
      empresaAtiva: formData,
      preferenciasOperacionais: opsPrefs,
      preferenciasAcessibilidade: a11yPrefs,
    };
    const blob = new Blob([JSON.stringify(pacote, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `expertise-meus-dados-lgpd.json`;
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
    toast.success('Cópia dos seus dados (LGPD) baixada com sucesso!');
  };

  if (isLoading) {
    return (
      <div className="flex h-screen items-center justify-center">
        <Loader2 className="h-8 w-8 animate-spin text-brand-orange" />
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-slate-100 font-sans text-slate-800 p-4 sm:p-8">
      
      {/* CABEÇALHO */}
      <header className="mb-8 flex flex-col md:flex-row md:items-center md:justify-between gap-4">
        <div>
          <div className="flex items-center gap-2">
            <span className="p-2 bg-[#0A2540] text-white rounded-lg shadow-md" aria-hidden="true">
              <Settings size={20} />
            </span>
            <h1 className="text-2xl font-black text-slate-900 tracking-tight">
              Configurações da Conta e Empresa
            </h1>
          </div>
          <p className="text-xs text-slate-600 mt-1">
            Gerencie os dados da sua empresa, segurança, alertas em tempo real, padrões de trabalho e acessibilidade.
          </p>
        </div>

        <button 
          type="button"
          onClick={handleSave}
          disabled={mutation.isPending}
          className="px-5 py-2.5 bg-[#C2410C] hover:bg-[#9A3412] text-white font-black text-xs rounded-xl shadow-lg flex items-center gap-2 transition-all disabled:opacity-50 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0070C0]"
        >
          {mutation.isPending ? <Loader2 size={16} className="animate-spin" /> : <Save size={16} />} 
          SALVAR ALTERAÇÕES
        </button>
      </header>

      {/* LAYOUT CORPORATIVO EM 2 COLUNAS: MENU LATERAL + CONTEÚDO */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        <aside aria-label="Menu de configurações" className="lg:col-span-3 rounded-2xl border border-slate-200 bg-white p-2.5 shadow-sm space-y-1">
          <p className="px-3 pt-2 pb-1 text-xs font-extrabold uppercase tracking-wider text-slate-600">
            Ajustes da Conta
          </p>
          <button
            type="button"
            onClick={() => setAbaAtiva('EMPRESA')}
            className={`w-full px-3 py-2.5 rounded-xl text-left text-xs font-bold flex items-center gap-2.5 transition-all cursor-pointer ${
              abaAtiva === 'EMPRESA'
                ? 'bg-[#0A2540] text-white shadow-sm'
                : 'text-slate-700 hover:bg-slate-100 hover:text-[#0A2540]'
            }`}
          >
            <Building size={16} aria-hidden="true" /> Dados da Empresa e CNPJs
          </button>

          <button
            type="button"
            onClick={() => setAbaAtiva('CONTA')}
            className={`w-full px-3 py-2.5 rounded-xl text-left text-xs font-bold flex items-center gap-2.5 transition-all cursor-pointer ${
              abaAtiva === 'CONTA'
                ? 'bg-[#0A2540] text-white shadow-sm'
                : 'text-slate-700 hover:bg-slate-100 hover:text-[#0A2540]'
            }`}
          >
            <ShieldCheck size={16} aria-hidden="true" /> Minha Conta, Senha e LGPD
          </button>

          <button
            type="button"
            onClick={() => setAbaAtiva('NOTIFICACOES')}
            className={`w-full px-3 py-2.5 rounded-xl text-left text-xs font-bold flex items-center gap-2.5 transition-all cursor-pointer ${
              abaAtiva === 'NOTIFICACOES'
                ? 'bg-[#0A2540] text-white shadow-sm'
                : 'text-slate-700 hover:bg-slate-100 hover:text-[#0A2540]'
            }`}
          >
            <Bell size={16} aria-hidden="true" /> Alertas e Notificações
          </button>

          <button
            type="button"
            onClick={() => setAbaAtiva('PREFERENCIAS')}
            className={`w-full px-3 py-2.5 rounded-xl text-left text-xs font-bold flex items-center gap-2.5 transition-all cursor-pointer ${
              abaAtiva === 'PREFERENCIAS'
                ? 'bg-[#0A2540] text-white shadow-sm'
                : 'text-slate-700 hover:bg-slate-100 hover:text-[#0A2540]'
            }`}
          >
            <Sliders size={16} aria-hidden="true" /> Preferências de Trabalho
          </button>

          <button
            type="button"
            onClick={() => setAbaAtiva('ACESSIBILIDADE')}
            className={`w-full px-3 py-2.5 rounded-xl text-left text-xs font-bold flex items-center gap-2.5 transition-all cursor-pointer ${
              abaAtiva === 'ACESSIBILIDADE'
                ? 'bg-[#0A2540] text-white shadow-sm'
                : 'text-slate-700 hover:bg-slate-100 hover:text-[#0A2540]'
            }`}
          >
            <Eye size={16} aria-hidden="true" /> Acessibilidade
          </button>

          <div className="pt-2 mt-2 border-t border-slate-100">
            <Link
              to="/fornecedor/planos"
              className="w-full px-3 py-2.5 rounded-xl text-left text-xs font-bold flex items-center gap-2.5 text-[#C2410C] hover:bg-orange-50 transition-all"
            >
              Plano e Faturamento →
            </Link>
          </div>
        </aside>

        {/* CONTEÚDO DA SEÇÃO SELECIONADA */}
        <div className="lg:col-span-9 bg-white p-6 rounded-2xl border border-slate-200 shadow-sm space-y-6">
        
        {abaAtiva === 'EMPRESA' && (
          <div className="space-y-4">
            <section aria-labelledby="minhas-empresas-heading" className="space-y-4 rounded-2xl border border-slate-200 bg-slate-50 p-4">
              <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                <div>
                  <h3 id="minhas-empresas-heading" className="text-sm font-bold text-slate-900">
                    Minhas Empresas
                  </h3>
                  <p className="mt-1 text-xs text-slate-500">
                    {hasResolvedCompanyLimit
                      ? `${empresas.length} de ${companyLimit} empresas utilizadas no plano ${activePlanId === 'pro' ? 'Avançado' : activePlanId === 'master' ? 'Master' : 'Básico'}.`
                      : 'Consultando o limite de empresas do seu plano...'}
                  </p>
                </div>
                <button
                  type="button"
                  aria-disabled={limitReached}
                  onClick={handleAdicionarEmpresa}
                  className={`inline-flex shrink-0 items-center justify-center gap-2 rounded-xl px-4 py-2.5 text-xs font-black transition-colors ${
                    limitReached
                      ? 'cursor-pointer bg-slate-200 text-slate-600 hover:bg-slate-300'
                      : hasResolvedCompanyLimit
                        ? 'bg-[#EA580C] text-white hover:bg-orange-600'
                        : 'cursor-wait bg-slate-200 text-slate-500'
                  }`}
                  title={limitReached ? 'Clique para conhecer os planos com mais empresas' : 'Adicionar uma empresa'}
                >
                  {limitReached ? <Lock size={15} aria-hidden="true" /> : <Plus size={15} aria-hidden="true" />}
                  {limitReached
                    ? 'Limite de Empresas Atingido'
                    : hasResolvedCompanyLimit
                      ? 'Adicionar Empresa'
                      : 'Verificando limite...'}
                </button>
              </div>

              {plansQuery.isError ? (
                <p role="alert" className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs font-semibold text-red-700">
                  Não foi possível consultar os limites do plano. Tente novamente antes de cadastrar outra empresa.
                  <button
                    type="button"
                    onClick={() => void plansQuery.refetch()}
                    className="ml-1 underline"
                  >
                    Tentar novamente
                  </button>
                </p>
              ) : null}

              {empresas.length > 0 ? (
                <ul className="divide-y divide-slate-200 rounded-xl border border-slate-200 bg-white">
                  {empresas.map((item: any) => (
                    <li key={item.id} className="flex min-w-0 items-center justify-between gap-3 px-3 py-2.5">
                      <span className="truncate text-xs font-bold text-slate-800">
                        {item.razaoSocial || item.razao_social || 'Empresa'}
                      </span>
                      <span className="shrink-0 text-[11px] font-semibold text-slate-500">
                        {item.cnpj || 'CNPJ não informado'}
                      </span>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="rounded-xl border border-dashed border-slate-300 bg-white px-3 py-4 text-center text-xs text-slate-500">
                  Nenhuma empresa cadastrada.
                </p>
              )}

              {mostrarFormularioEmpresa && !limitReached ? (
                <div className="space-y-2 rounded-xl border border-blue-100 bg-white p-3">
                  <form onSubmit={handleSubmitNovaEmpresa} className="flex flex-col gap-2 sm:flex-row">
                    <label htmlFor="novo-cnpj" className="sr-only">CNPJ da nova empresa</label>
                    <div className="relative min-w-0 flex-1">
                      <input
                        id="novo-cnpj"
                        type="text"
                        autoComplete="off"
                        value={novoCnpj}
                        onChange={(event) => setNovoCnpj(formatCnpjMask(event.target.value))}
                        placeholder="XX.XXX.XXX/XXXX-XX (letras e números)"
                        maxLength={18}
                        className="w-full rounded-lg border border-slate-200 pl-3 pr-9 py-2 text-xs font-semibold outline-none focus:border-blue-400"
                      />
                      {isBuscandoNovoCnpj && (
                        <Loader2
                          size={14}
                          aria-label="Consultando CNPJ na BrasilAPI"
                          className="absolute right-3 top-1/2 -translate-y-1/2 animate-spin text-slate-400"
                        />
                      )}
                    </div>
                    <button
                      type="submit"
                      disabled={addCompanyMutation.isPending}
                      className="rounded-lg bg-[#0A2540] px-4 py-2 text-xs font-bold text-white disabled:cursor-wait disabled:opacity-60"
                    >
                      {addCompanyMutation.isPending ? 'Validando...' : 'Cadastrar CNPJ'}
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setMostrarFormularioEmpresa(false);
                        setNovoCnpj('');
                      }}
                      className="rounded-lg px-3 py-2 text-xs font-bold text-slate-500 hover:bg-slate-100"
                    >
                      Cancelar
                    </button>
                  </form>
                  {erroBuscaNovoCnpj && (
                    <p role="status" className="text-[11px] font-medium text-amber-700">
                      {erroBuscaNovoCnpj}
                    </p>
                  )}
                </div>
              ) : null}
            </section>

            <h3 className="text-sm font-bold text-slate-900 border-b border-slate-100 pb-2">
              Informações Cadastrais da Empresa
            </h3>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div>
                <label htmlFor="cfg-cnpj" className="block text-xs font-bold text-slate-600 mb-1">
                  CNPJ (Alfanumérico — busca automática ao completar 14 caracteres)
                </label>
                <div className="relative">
                  <input
                    id="cfg-cnpj"
                    type="text"
                    maxLength={18}
                    placeholder="XX.XXX.XXX/XXXX-XX"
                    value={formData.cnpj}
                    onChange={(e) => setFormData((p) => ({ ...p, cnpj: formatCnpjMask(e.target.value) }))}
                    className="w-full bg-slate-50 border border-slate-200 rounded-xl pl-3 pr-9 py-2 text-xs font-bold text-slate-900 focus:outline-none focus:border-[#0A2540]"
                  />
                  {isBuscandoCnpj && (
                    <Loader2
                      size={15}
                      aria-label="Buscando dados da empresa na BrasilAPI"
                      className="absolute right-3 top-1/2 -translate-y-1/2 animate-spin text-[#EA580C]"
                    />
                  )}
                </div>
                {erroBuscaCnpj && (
                  <p role="status" className="mt-1 text-[11px] font-medium text-amber-700">
                    {erroBuscaCnpj}
                  </p>
                )}
              </div>

              <div>
                <label htmlFor="cfg-razao-social" className="block text-xs font-bold text-slate-600 mb-1">
                  Razão Social
                </label>
                <input
                  id="cfg-razao-social"
                  type="text"
                  placeholder="Razão Social da empresa"
                  value={formData.razaoSocial}
                  onChange={(e) => setFormData((p) => ({ ...p, razaoSocial: e.target.value }))}
                  className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 text-xs font-bold text-slate-900 focus:outline-none focus:border-[#0A2540]"
                />
              </div>

              <div>
                <label htmlFor="cfg-nome-fantasia" className="block text-xs font-bold text-slate-600 mb-1">
                  Nome Fantasia
                </label>
                <input
                  id="cfg-nome-fantasia"
                  type="text"
                  placeholder="Nome Fantasia"
                  value={formData.nomeFantasia}
                  onChange={(e) => setFormData((p) => ({ ...p, nomeFantasia: e.target.value }))}
                  className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 text-xs font-bold text-slate-900 focus:outline-none focus:border-[#0A2540]"
                />
              </div>

              <div>
                <label htmlFor="cfg-cep" className="block text-xs font-bold text-slate-600 mb-1">
                  CEP
                </label>
                <input
                  id="cfg-cep"
                  type="text"
                  maxLength={9}
                  placeholder="00000-000"
                  value={formData.cep}
                  onChange={(e) => setFormData((p) => ({ ...p, cep: e.target.value }))}
                  className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 text-xs font-bold text-slate-900 focus:outline-none focus:border-[#0A2540]"
                />
              </div>

              <div className="md:col-span-2">
                <label htmlFor="cfg-logradouro" className="block text-xs font-bold text-slate-600 mb-1">
                  Logradouro
                </label>
                <input
                  id="cfg-logradouro"
                  type="text"
                  placeholder="Rua, Avenida, número e complemento"
                  value={formData.logradouro}
                  onChange={(e) => setFormData((p) => ({ ...p, logradouro: e.target.value }))}
                  className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 text-xs font-bold text-slate-900 focus:outline-none focus:border-[#0A2540]"
                />
              </div>

              <div>
                <label htmlFor="cfg-bairro" className="block text-xs font-bold text-slate-600 mb-1">
                  Bairro
                </label>
                <input
                  id="cfg-bairro"
                  type="text"
                  placeholder="Bairro"
                  value={formData.bairro}
                  onChange={(e) => setFormData((p) => ({ ...p, bairro: e.target.value }))}
                  className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 text-xs font-bold text-slate-900 focus:outline-none focus:border-[#0A2540]"
                />
              </div>

              <div className="grid grid-cols-3 gap-3">
                <div className="col-span-2">
                  <label htmlFor="cfg-cidade" className="block text-xs font-bold text-slate-600 mb-1">
                    Cidade
                  </label>
                  <input
                    id="cfg-cidade"
                    type="text"
                    placeholder="Município / Cidade"
                    value={formData.cidade}
                    onChange={(e) => setFormData((p) => ({ ...p, cidade: e.target.value }))}
                    className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 text-xs font-bold text-slate-900 focus:outline-none focus:border-[#0A2540]"
                  />
                </div>
                <div>
                  <label htmlFor="cfg-uf" className="block text-xs font-bold text-slate-600 mb-1">
                    UF
                  </label>
                  <input
                    id="cfg-uf"
                    type="text"
                    maxLength={2}
                    placeholder="UF"
                    value={formData.uf}
                    onChange={(e) => setFormData((p) => ({ ...p, uf: e.target.value.toUpperCase() }))}
                    className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 text-xs font-bold text-slate-900 uppercase focus:outline-none focus:border-[#0A2540]"
                  />
                </div>
              </div>

              <div>
                <label htmlFor="cfg-porte" className="block text-xs font-bold text-slate-600 mb-1">
                  Porte da Empresa
                </label>
                <select
                  id="cfg-porte"
                  value={formData.porte}
                  onChange={(e) => setFormData((p) => ({ ...p, porte: e.target.value }))}
                  className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 text-xs font-bold text-slate-900 focus:outline-none focus:border-[#0A2540]"
                >
                  <option value="">Selecione...</option>
                  <option value="MEI">MEI - Microempreendedor Individual</option>
                  <option value="ME">Microempresa (ME)</option>
                  <option value="EPP">Empresa de Pequeno Porte (EPP)</option>
                  <option value="DEMAIS">Demais (Geral)</option>
                </select>
              </div>

              <div>
                <label htmlFor="cfg-status" className="block text-xs font-bold text-slate-600 mb-1">
                  Situação Cadastral / Status
                </label>
                <select
                  id="cfg-status"
                  value={formData.status}
                  onChange={(e) => setFormData((p) => ({ ...p, status: e.target.value }))}
                  className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 text-xs font-bold text-slate-900 focus:outline-none focus:border-[#0A2540]"
                >
                  <option value="">Selecione...</option>
                  <option value="ATIVA">Ativa</option>
                  <option value="INATIVA">Inativa</option>
                  <option value="SUSPENSA">Suspensa / Baixada</option>
                </select>
              </div>

              <div>
                <label htmlFor="cfg-cnae" className="block text-xs font-bold text-slate-600 mb-1">
                  CNAE Principal
                </label>
                <input
                  id="cfg-cnae"
                  type="text"
                  placeholder="Código e descrição do CNAE"
                  value={formData.cnaePrincipal}
                  onChange={(e) => setFormData((p) => ({ ...p, cnaePrincipal: e.target.value }))}
                  className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 text-xs font-bold text-slate-900 focus:outline-none focus:border-[#0A2540]"
                />
              </div>

              <div>
                <label htmlFor="cfg-telefone" className="block text-xs font-bold text-slate-600 mb-1">
                  Telefone / Contato Comercial
                </label>
                <input
                  id="cfg-telefone"
                  type="text"
                  placeholder="(00) 00000-0000"
                  value={formData.telefone}
                  onChange={(e) => setFormData((p) => ({ ...p, telefone: e.target.value }))}
                  className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 text-xs font-bold text-slate-900 focus:outline-none focus:border-[#0A2540]"
                />
              </div>

              <div>
                <label htmlFor="cfg-email" className="block text-xs font-bold text-slate-600 mb-1">
                  E-mail Comercial da Empresa
                </label>
                <input
                  id="cfg-email"
                  type="email"
                  placeholder="licitacoes@empresa.com.br"
                  value={formData.email}
                  onChange={(e) => setFormData((p) => ({ ...p, email: e.target.value }))}
                  className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 text-xs font-bold text-slate-900 focus:outline-none focus:border-[#0A2540]"
                />
              </div>
            </div>
          </div>
        )}

        {abaAtiva === 'CONTA' && (
          <div className="space-y-6">
            <form onSubmit={handleSalvarContaESenha} className="space-y-5">
              <div className="border-b border-slate-100 pb-3">
                <h2 className="text-base font-extrabold text-[#0A2540]">Minha Conta, Segurança e LGPD</h2>
                <p className="text-xs text-slate-600 mt-0.5">
                  Atualize seu nome de exibição, redefina sua senha ou exporte uma cópia dos seus dados cadastrados.
                </p>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div>
                  <label htmlFor="cfg-nome-perfil" className="block text-xs font-bold text-slate-700 mb-1">Nome completo</label>
                  <input
                    id="cfg-nome-perfil"
                    type="text"
                    value={nomePerfil}
                    onChange={(e) => setNomePerfil(e.target.value)}
                    placeholder="Seu nome completo"
                    className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-2.5 text-xs font-bold text-slate-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0070C0]"
                  />
                </div>
                <div>
                  <label htmlFor="cfg-email-acesso" className="block text-xs font-bold text-slate-700 mb-1">E-mail de acesso</label>
                  <input
                    id="cfg-email-acesso"
                    type="email"
                    value={authUser?.email || ''}
                    disabled
                    className="w-full bg-slate-100 border border-slate-200 rounded-xl px-3 py-2.5 text-xs font-semibold text-slate-600 cursor-not-allowed"
                  />
                </div>
                <div>
                  <label htmlFor="cfg-nova-senha" className="block text-xs font-bold text-slate-700 mb-1">Nova senha (mínimo 8 caracteres)</label>
                  <input
                    id="cfg-nova-senha"
                    type="password"
                    autoComplete="new-password"
                    value={novaSenha}
                    onChange={(e) => setNovaSenha(e.target.value)}
                    placeholder="Deixe em branco para manter a atual"
                    className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-2.5 text-xs font-bold text-slate-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0070C0]"
                  />
                </div>
                <div>
                  <label htmlFor="cfg-confirmar-senha" className="block text-xs font-bold text-slate-700 mb-1">Confirmar nova senha</label>
                  <input
                    id="cfg-confirmar-senha"
                    type="password"
                    autoComplete="new-password"
                    value={confirmarSenha}
                    onChange={(e) => setConfirmarSenha(e.target.value)}
                    placeholder="Repita a nova senha"
                    className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-2.5 text-xs font-bold text-slate-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0070C0]"
                  />
                </div>
              </div>

              <div className="pt-2 flex justify-end">
                <button
                  type="submit"
                  disabled={salvandoConta}
                  className="px-5 py-2.5 bg-[#0A2540] hover:bg-slate-800 text-white font-bold text-xs rounded-xl flex items-center gap-2 transition disabled:opacity-50 cursor-pointer"
                >
                  {salvandoConta ? <Loader2 size={15} className="animate-spin" /> : <Save size={15} />}
                  Atualizar Conta e Senha
                </button>
              </div>
            </form>

            <div className="rounded-2xl border border-slate-200 bg-slate-50 p-4 space-y-3">
              <h3 className="text-xs font-black uppercase tracking-wider text-[#0A2540]">Privacidade e Seus Dados</h3>
              <p className="text-xs text-slate-600">
                Você tem controle total sobre os dados cadastrados na Expertise Licitatória. Baixe uma cópia dos seus dados ou consulte nossos termos vigentes.
              </p>
              <div className="flex flex-wrap items-center gap-3">
                <button
                  type="button"
                  onClick={exportarDadosLgpd}
                  className="inline-flex items-center gap-2 rounded-xl border border-slate-300 bg-white px-4 py-2 text-xs font-bold text-[#0A2540] hover:bg-slate-100 cursor-pointer"
                >
                  <Download size={14} aria-hidden="true" />
                  Baixar Cópia dos Meus Dados
                </button>
                <Link to="/termos" className="text-xs font-bold text-[#0070C0] hover:underline">
                  Termos de Uso
                </Link>
                <Link to="/privacidade" className="text-xs font-bold text-[#0070C0] hover:underline">
                  Política de Privacidade
                </Link>
              </div>
            </div>
          </div>
        )}

        {abaAtiva === 'NOTIFICACOES' && (
          <div className="space-y-6">
            <div>
              <h2 className="text-base font-black text-slate-900 border-b border-slate-100 pb-2 flex items-center gap-2">
                <Bell size={18} className="text-[#C2410C]" aria-hidden="true" />
                Alertas e Notificações em Tempo Real
              </h2>
              <p className="text-xs text-slate-600 mt-1">
                Escolha por quais canais e em quais momentos deseja ser avisado para nunca perder uma licitação, certidão ou prazo fatal.
              </p>
            </div>

            <div className="bg-slate-50 border border-slate-200 rounded-2xl p-5 space-y-4">
              <div>
                <label htmlFor="cfg-whatsapp" className="block text-xs font-black uppercase text-slate-700 mb-1.5">
                  Número do WhatsApp / Celular para Alertas Urgentes
                </label>
                <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5">
                  <div className="relative flex-1">
                    <input
                      id="cfg-whatsapp"
                      type="text"
                      value={formData.whatsapp}
                      onChange={(e) => setFormData((p) => ({ ...p, whatsapp: e.target.value }))}
                      placeholder="+55 (11) 99999-9999"
                      className="w-full bg-white border border-slate-300 rounded-xl px-3.5 py-2.5 text-xs font-bold text-slate-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0070C0]"
                    />
                  </div>

                  <button
                    type="button"
                    onClick={handleEnviarSmsTeste}
                    disabled={enviandoSms}
                    className="px-4 py-2.5 bg-[#0A2540] hover:bg-slate-800 text-white font-bold text-xs rounded-xl shadow-sm flex items-center justify-center gap-2 transition-all disabled:opacity-50 shrink-0 cursor-pointer"
                  >
                    {enviandoSms ? <Loader2 size={14} className="animate-spin text-orange-400" /> : <Send size={14} aria-hidden="true" />}
                    <span>Enviar Teste</span>
                  </button>
                </div>
                <p className="text-xs text-slate-600 mt-1.5 flex items-center gap-1">
                  <CheckCircle2 size={13} className="text-emerald-700" aria-hidden="true" />
                  Você receberá uma mensagem para confirmar que os avisos estão chegando.
                </p>
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div className="rounded-2xl border border-slate-200 p-4 space-y-3">
                <h3 className="text-xs font-black uppercase tracking-wider text-[#0A2540]">Canais de Entrega</h3>
                {[
                  { key: 'alertaInApp', label: 'Alertas no Sininho do Painel', desc: 'Avisos instantâneos no topo da plataforma' },
                  { key: 'alertaEmailDiario', label: 'Resumo Diário por E-mail', desc: 'Novos editais do seu ramo e prazos da semana enviados toda manhã' },
                  { key: 'alertaWhatsappUrgente', label: 'WhatsApp e SMS para Alertas Críticos', desc: 'Sessões iminentes e vencimento de certidões' },
                ].map((ch) => {
                  const whatsappDigits = (formData.whatsapp || '').replace(/\D/g, '');
                  const isWhatsappChannel = ch.key === 'alertaWhatsappUrgente';
                  const semNumeroWhatsapp = isWhatsappChannel && whatsappDigits.length < 10;
                  const ativo = Boolean((opsPrefs as any)[ch.key]) && !semNumeroWhatsapp;
                  return (
                    <div key={ch.key} className="flex items-center justify-between gap-3 py-1.5 border-b border-slate-100 last:border-0">
                      <div>
                        <p className="text-xs font-bold text-slate-900">{ch.label}</p>
                        <p className="text-xs text-slate-600">
                          {ch.desc}
                          {semNumeroWhatsapp && (
                            <span className="block text-[11px] font-bold text-amber-700 mt-0.5">
                              Informe seu número de WhatsApp acima para ativar este canal.
                            </span>
                          )}
                        </p>
                      </div>
                      <button
                        type="button"
                        role="switch"
                        aria-checked={ativo}
                        aria-label={ch.label}
                        onClick={() => {
                          if (semNumeroWhatsapp) {
                            toast.error('Informe um número de WhatsApp válido com DDD acima antes de ativar os alertas críticos.');
                            return;
                          }
                          atualizarOps({ [ch.key]: !ativo } as any);
                        }}
                        className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition-colors cursor-pointer ${ativo ? 'bg-[#0A2540]' : 'bg-slate-300'}`}
                      >
                        <span className={`inline-block h-4 w-4 transform rounded-full bg-white transition-transform ${ativo ? 'translate-x-6' : 'translate-x-1'}`} />
                      </button>
                    </div>
                  );
                })}
                <div className="flex items-center justify-between gap-3 pt-1">
                  <div>
                    <p className="text-xs font-bold text-slate-900">Notificações no Navegador</p>
                    <p className="text-xs text-slate-600">Aviso na área de trabalho mesmo com a aba minimizada</p>
                  </div>
                  <button
                    type="button"
                    onClick={ativarPushNavegador}
                    className={`px-3 py-1.5 rounded-lg text-xs font-bold cursor-pointer ${opsPrefs.alertaPushNavegador ? 'bg-emerald-100 text-emerald-800' : 'bg-slate-100 text-[#0A2540] hover:bg-slate-200'}`}
                  >
                    {opsPrefs.alertaPushNavegador ? 'Ativo' : 'Ativar'}
                  </button>
                </div>
              </div>

              <div className="rounded-2xl border border-slate-200 p-4 space-y-3">
                <h3 className="text-xs font-black uppercase tracking-wider text-[#0A2540]">Eventos Monitorados</h3>
                {[
                  { key: 'eventoSessao24h', label: 'Abertura de sessão — 24h antes' },
                  { key: 'eventoSessao1h', label: 'Lembrete urgente de disputa — 1h antes' },
                  { key: 'eventoCertidoesVencendo', label: 'Certidões vencendo — 15, 7 e 1 dia antes' },
                  { key: 'eventoPrazosJuridicos', label: 'Prazos de impugnação e recurso — 3 dias úteis' },
                  { key: 'eventoNovosEditaisCnae', label: 'Novos editais e dispensas do seu segmento' },
                ].map((ev) => {
                  const ativo = Boolean((opsPrefs as any)[ev.key]);
                  return (
                    <div key={ev.key} className="flex items-center justify-between gap-3 py-1.5 border-b border-slate-100 last:border-0">
                      <span className="text-xs font-bold text-slate-800">{ev.label}</span>
                      <button
                        type="button"
                        role="switch"
                        aria-checked={ativo}
                        aria-label={ev.label}
                        onClick={() => atualizarOps({ [ev.key]: !ativo } as any)}
                        className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition-colors cursor-pointer ${ativo ? 'bg-[#C2410C]' : 'bg-slate-300'}`}
                      >
                        <span className={`inline-block h-4 w-4 transform rounded-full bg-white transition-transform ${ativo ? 'translate-x-6' : 'translate-x-1'}`} />
                      </button>
                    </div>
                  );
                })}
              </div>
            </div>
          </div>
        )}

        {abaAtiva === 'PREFERENCIAS' && (
          <div className="space-y-6">
            <div className="border-b border-slate-100 pb-3">
              <h2 className="text-base font-black text-slate-900 flex items-center gap-2">
                <Sliders size={18} className="text-[#0A2540]" aria-hidden="true" />
                Preferências de Trabalho e Padrões de Proposta
              </h2>
              <p className="text-xs text-slate-600 mt-1">
                Defina seus padrões operacionais para acelerar a criação de propostas e cálculos em poucos cliques.
              </p>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              <div>
                <label htmlFor="pref-margem" className="block text-xs font-bold text-slate-700 mb-1">
                  Margem Líquida Alvo Padrão (%)
                </label>
                <input
                  id="pref-margem"
                  type="number"
                  min={1}
                  max={80}
                  value={opsPrefs.margemAlvoPadrao}
                  onChange={(e) => atualizarOps({ margemAlvoPadrao: Math.max(1, Math.min(80, Number(e.target.value) || 20)) })}
                  className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-2.5 text-xs font-bold text-slate-900"
                />
              </div>

              <div>
                <label htmlFor="pref-validade" className="block text-xs font-bold text-slate-700 mb-1">
                  Validade Padrão da Proposta (dias)
                </label>
                <select
                  id="pref-validade"
                  value={opsPrefs.validadePropostaPadrao}
                  onChange={(e) => atualizarOps({ validadePropostaPadrao: Number(e.target.value) || 60 })}
                  className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-2.5 text-xs font-bold text-slate-900"
                >
                  <option value={60}>60 dias corridos (Padrão Lei 14.133)</option>
                  <option value={90}>90 dias corridos</option>
                  <option value={120}>120 dias corridos</option>
                </select>
              </div>

              <div>
                <label htmlFor="pref-entrega" className="block text-xs font-bold text-slate-700 mb-1">
                  Prazo de Entrega Padrão (dias úteis)
                </label>
                <input
                  id="pref-entrega"
                  type="number"
                  min={1}
                  max={180}
                  value={opsPrefs.prazoEntregaPadrao}
                  onChange={(e) => atualizarOps({ prazoEntregaPadrao: Math.max(1, Math.min(180, Number(e.target.value) || 15)) })}
                  className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-2.5 text-xs font-bold text-slate-900"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div>
                <label htmlFor="pref-fuso" className="block text-xs font-bold text-slate-700 mb-1">
                  Fuso Horário Oficial das Sessões
                </label>
                <select
                  id="pref-fuso"
                  value={opsPrefs.fusoHorario}
                  onChange={(e) => atualizarOps({ fusoHorario: e.target.value })}
                  className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-2.5 text-xs font-bold text-slate-900"
                >
                  <option value="America/Sao_Paulo">Horário Oficial de Brasília (UTC-3)</option>
                  <option value="America/Manaus">Horário do Amazonas / Rondônia (UTC-4)</option>
                  <option value="America/Rio_Branco">Horário do Acre (UTC-5)</option>
                </select>
              </div>

              <div className="flex items-center justify-between gap-3 rounded-xl border border-slate-200 bg-slate-50 p-3.5">
                <div>
                  <p className="text-xs font-bold text-slate-900">Declarações da Lei 14.133 em 1 Clique</p>
                  <p className="text-xs text-slate-600">Pré-seleciona as declarações legais padrão ao gerar novas propostas</p>
                </div>
                <button
                  type="button"
                  role="switch"
                  aria-checked={opsPrefs.confirmarDeclaracoesUmClique}
                  aria-label="Declarações da Lei 14.133 em 1 Clique"
                  onClick={() => atualizarOps({ confirmarDeclaracoesUmClique: !opsPrefs.confirmarDeclaracoesUmClique })}
                  className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition-colors cursor-pointer ${opsPrefs.confirmarDeclaracoesUmClique ? 'bg-[#0A2540]' : 'bg-slate-300'}`}
                >
                  <span className={`inline-block h-4 w-4 transform rounded-full bg-white transition-transform ${opsPrefs.confirmarDeclaracoesUmClique ? 'translate-x-6' : 'translate-x-1'}`} />
                </button>
              </div>
            </div>
          </div>
        )}

        {abaAtiva === 'ACESSIBILIDADE' && (
          <div className="space-y-6">
            <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 border-b border-slate-100 pb-3">
              <div>
                <h2 className="text-base font-black text-slate-900 flex items-center gap-2">
                  <Eye size={18} className="text-[#0070C0]" aria-hidden="true" />
                  Acessibilidade e Conforto Visual
                </h2>
                <p className="text-xs text-slate-600 mt-1">
                  Personalize leitura, contraste, foco de teclado e conforto visual. As mudanças são aplicadas imediatamente em toda a plataforma.
                </p>
              </div>
              <button
                type="button"
                onClick={restaurarA11y}
                className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-xs font-bold text-slate-700 hover:bg-slate-100 cursor-pointer shrink-0"
              >
                <RotateCcw size={14} aria-hidden="true" />
                Restaurar Padrões
              </button>
            </div>

            {/* PADRÃO GOV.BR: VLIBRAS + LEITOR DE VOZ + ATALHOS eMAG */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div className="rounded-2xl border-2 border-[#0070C0]/30 bg-blue-50/40 p-4 space-y-2">
                <div className="flex items-center justify-between gap-3">
                  <div>
                    <span className="inline-block rounded-md bg-[#0070C0] px-2 py-0.5 text-[10px] font-black uppercase text-white mb-1">
                      Padrão Gov.br · Libras
                    </span>
                    <p className="text-xs font-extrabold text-[#0A2540]">VLibras — Tradutor Oficial para Libras</p>
                    <p className="text-xs text-slate-600 mt-0.5">
                      Exibe o ícone oficial do Governo Federal na lateral da tela para traduzir conteúdos em Língua Brasileira de Sinais.
                    </p>
                  </div>
                  <button
                    type="button"
                    role="switch"
                    aria-checked={a11yPrefs.vlibrasAtivo}
                    aria-label="VLibras — Tradutor Oficial para Libras"
                    onClick={() => atualizarA11y({ vlibrasAtivo: !a11yPrefs.vlibrasAtivo })}
                    className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition-colors cursor-pointer ${a11yPrefs.vlibrasAtivo ? 'bg-[#0070C0]' : 'bg-slate-300'}`}
                  >
                    <span className={`inline-block h-4 w-4 transform rounded-full bg-white transition-transform ${a11yPrefs.vlibrasAtivo ? 'translate-x-6' : 'translate-x-1'}`} />
                  </button>
                </div>
              </div>

              <div className="rounded-2xl border border-slate-200 bg-white p-4 space-y-3">
                <div className="flex items-center justify-between gap-3">
                  <div>
                    <p className="text-xs font-extrabold text-[#0A2540]">Leitor de Voz em Português</p>
                    <p className="text-xs text-slate-600 mt-0.5">
                      Ouça em voz alta textos selecionados ou as orientações da tela atual.
                    </p>
                  </div>
                  <button
                    type="button"
                    role="switch"
                    aria-checked={a11yPrefs.leitorVozAtivo}
                    aria-label="Leitor de Voz em Português"
                    onClick={() => atualizarA11y({ leitorVozAtivo: !a11yPrefs.leitorVozAtivo })}
                    className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition-colors cursor-pointer ${a11yPrefs.leitorVozAtivo ? 'bg-[#0070C0]' : 'bg-slate-300'}`}
                  >
                    <span className={`inline-block h-4 w-4 transform rounded-full bg-white transition-transform ${a11yPrefs.leitorVozAtivo ? 'translate-x-6' : 'translate-x-1'}`} />
                  </button>
                </div>
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      const ok = lerTextoEmVozAlta('Bem-vindo à Expertise Licitatória. A leitura em voz alta em português está ativa e pronta para auxiliar sua navegação.');
                      if (!ok) toast.error('Seu navegador não suporta leitura em voz alta.');
                    }}
                    className="rounded-lg bg-[#0A2540] px-3 py-1.5 text-xs font-bold text-white hover:bg-slate-800 cursor-pointer"
                  >
                    Ouvir Teste em Voz Alta
                  </button>
                  <button
                    type="button"
                    onClick={() => pararLeituraVoz()}
                    className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-bold text-slate-700 hover:bg-slate-100 cursor-pointer"
                  >
                    Parar Leitura
                  </button>
                </div>
              </div>
            </div>

            <div className="rounded-2xl border border-slate-200 bg-slate-50 p-4 space-y-3">
              <p className="text-xs font-black uppercase tracking-wider text-[#0A2540]">Tamanho da Fonte na Plataforma</p>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3" role="group" aria-label="Tamanho da fonte">
                {([
                  { id: 'padrao', label: 'Padrão (100%)', desc: 'Tamanho equilibrado' },
                  { id: 'grande', label: 'Grande (112%)', desc: 'Leitura mais confortável' },
                  { id: 'extra', label: 'Extra Grande (125%)', desc: 'Máxima legibilidade' },
                ] as Array<{ id: TamanhoFonteA11y; label: string; desc: string }>).map((opt) => {
                  const ativo = a11yPrefs.tamanhoFonte === opt.id;
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      aria-pressed={ativo}
                      onClick={() => atualizarA11y({ tamanhoFonte: opt.id })}
                      className={`rounded-xl border p-3 text-left transition cursor-pointer ${
                        ativo
                          ? 'border-[#0A2540] bg-[#0A2540] text-white shadow-sm'
                          : 'border-slate-200 bg-white text-slate-800 hover:border-slate-400'
                      }`}
                    >
                      <span className="block text-xs font-black">{opt.label}</span>
                      <span className={`block text-xs mt-0.5 ${ativo ? 'text-slate-200' : 'text-slate-600'}`}>{opt.desc}</span>
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {[
                {
                  key: 'altoContraste',
                  label: 'Modo Alto Contraste',
                  desc: 'Aumenta contraste de textos, bordas e fundos para máxima nitidez visual.',
                },
                {
                  key: 'focoTecladoReforcado',
                  label: 'Destaque de Foco ao Navegar por Teclado',
                  desc: 'Exibe contorno azul reforçado ao navegar por teclado em botões e campos.',
                },
                {
                  key: 'reduzirMovimento',
                  label: 'Reduzir Animações e Movimentos',
                  desc: 'Desativa transições rápidas e efeitos de movimento para maior conforto.',
                },
                {
                  key: 'espacamentoLeitura',
                  label: 'Espaçamento Ampliado de Leitura',
                  desc: 'Aumenta altura de linha e espaço entre letras para facilitar leitura prolongada.',
                },
                {
                  key: 'sublinharLinks',
                  label: 'Sublinhar Todos os Links',
                  desc: 'Torna todos os links clicáveis visualmente identificáveis sem depender apenas de cor.',
                },
                {
                  key: 'atalhosEmagAtivos',
                  label: 'Atalhos Rápidos de Teclado',
                  desc: 'Alt+1 Conteúdo principal · Alt+2 Menu · Alt+3 Topo · Alt+4 Alternar Alto Contraste.',
                },
              ].map((item) => {
                const ativo = Boolean((a11yPrefs as any)[item.key]);
                return (
                  <div key={item.key} className="flex items-center justify-between gap-4 rounded-2xl border border-slate-200 bg-white p-4">
                    <div>
                      <p className="text-xs font-extrabold text-[#0A2540]">{item.label}</p>
                      <p className="text-xs text-slate-600 mt-0.5">{item.desc}</p>
                    </div>
                    <button
                      type="button"
                      role="switch"
                      aria-checked={ativo}
                      aria-label={item.label}
                      onClick={() => atualizarA11y({ [item.key]: !ativo } as any)}
                      className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition-colors cursor-pointer ${ativo ? 'bg-[#0070C0]' : 'bg-slate-300'}`}
                    >
                      <span className={`inline-block h-4 w-4 transform rounded-full bg-white transition-transform ${ativo ? 'translate-x-6' : 'translate-x-1'}`} />
                    </button>
                  </div>
                );
              })}
            </div>
          </div>
        )}

      </div>

      <PaywallModal
        isOpen={mostrarModalUpgrade}
        onClose={() => setMostrarModalUpgrade(false)}
        moduleName="Limite de empresas atingido"
        title="Amplie sua operação"
        message={`Você possui ${empresas.length} empresa(s) e atingiu o limite de ${companyLimit ?? empresas.length} do seu plano atual. Faça upgrade para cadastrar novos CNPJs.`}
        upgradeButtonLabel={nextPlanLabel}
      />
    </div>
    </div>
  );
}