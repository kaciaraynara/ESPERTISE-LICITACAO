import React, { useState, useEffect } from 'react';
import { useAuthStore } from '@/store/auth.store';
import { hasActivePaidPlan, isUserTrialActive } from '@/components/layout/Sidebar';
import { PaywallModal } from './PaywallModal';

interface PremiumFeatureGuardProps {
  children: React.ReactNode;
  moduleName?: string;
  requiredFeature?: string;
}

export function isUserFreePlan(_plano?: string | null): boolean {
  const access = useAuthStore.getState();
  if (isUserTrialActive(access.user)) return false;
  return access.planAccessLoaded && !hasActivePaidPlan(access.user, access.activePlanId);
}

export const PremiumFeatureGuard: React.FC<PremiumFeatureGuardProps> = ({
  children,
  moduleName = 'Módulo Avançado',
  requiredFeature,
}) => {
  const user = useAuthStore((state) => state.user);
  const planAccessLoaded = useAuthStore((state) => state.planAccessLoaded);
  const activePlanId = useAuthStore((state) => state.activePlanId);
  const activePlanFeatures = useAuthStore((state) => state.activePlanFeatures);
  const [forcePaywall, setForcePaywall] = useState(false);

  useEffect(() => {
    // Escuta eventos globais de paywall (disparados em caso de 403 das APIs)
    const handlePaywallEvent = () => {
      if (!isUserTrialActive(useAuthStore.getState().user)) {
        setForcePaywall(true);
      }
    };

    window.addEventListener('expertise:paywall-triggered', handlePaywallEvent);
    return () => {
      window.removeEventListener('expertise:paywall-triggered', handlePaywallEvent);
    };
  }, []);

  const isTrialActive = isUserTrialActive(user);

  const isSuperAdmin =
    String((user as any)?.role || '').toLowerCase() === 'super_admin' ||
    String((user as any)?.email || '').toLowerCase() === 'kaciaraynara@gmail.com';

  // Durante o Trial ou para SuperAdmin, acesso total liberado
  if (isTrialActive || isSuperAdmin) {
    return <>{children}</>;
  }

  const hasPaidPlan = hasActivePaidPlan(user, activePlanId);
  const hasFeatureInPlan = requiredFeature
    ? activePlanFeatures.includes(requiredFeature)
    : hasPaidPlan;
  const hasAccess = hasPaidPlan && hasFeatureInPlan;
  const showModal = planAccessLoaded && (!hasAccess || forcePaywall);

  if (!planAccessLoaded) {
    return <>{children}</>;
  }

  if (showModal) {
    return (
      <div className="relative min-h-[calc(100vh-100px)] w-full">
        <PaywallModal
          isOpen={true}
          moduleName={moduleName}
        />
      </div>
    );
  }

  return <>{children}</>;
};

export default PremiumFeatureGuard;
