import { create } from 'zustand';
import { persist, createJSONStorage } from 'zustand/middleware';

export interface StrategicHubState {
  isCollapsed: boolean;
  expandedHubs: Record<string, boolean>;
  activeHubId: string | null;
  toggleSidebar: () => void;
  setCollapsed: (collapsed: boolean) => void;
  toggleHub: (hubId: string) => void;
  expandHub: (hubId: string) => void;
  collapseHub: (hubId: string) => void;
  setActiveHubId: (hubId: string | null) => void;
}

export const useNavigationStore = create<StrategicHubState>()(
  persist(
    (set) => ({
      isCollapsed: false,
      expandedHubs: {
        'empresa_habilitacao': false,
        'radar': true,
        'defesas_recursos': false,
        'disputas': false,
        'pos_vitoria': false,
      },
      activeHubId: 'radar',

      toggleSidebar: () =>
        set((state) => ({
          isCollapsed: !state.isCollapsed,
        })),

      setCollapsed: (collapsed) =>
        set(() => ({
          isCollapsed: collapsed,
        })),

      toggleHub: (hubId) =>
        set((state) => {
          const proximo = !state.expandedHubs[hubId];
          // Modo sanfona limpo: ao abrir um grupo, recolhe os demais para reduzir sobrecarga cognitiva
          const nextHubs: Record<string, boolean> = {};
          Object.keys(state.expandedHubs).forEach((k) => {
            nextHubs[k] = k === hubId ? proximo : false;
          });
          nextHubs[hubId] = proximo;
          return {
            expandedHubs: nextHubs,
            activeHubId: proximo ? hubId : state.activeHubId,
          };
        }),

      expandHub: (hubId) =>
        set((state) => {
          const nextHubs: Record<string, boolean> = {};
          Object.keys(state.expandedHubs).forEach((k) => {
            nextHubs[k] = k === hubId;
          });
          nextHubs[hubId] = true;
          return {
            expandedHubs: nextHubs,
            activeHubId: hubId,
          };
        }),

      collapseHub: (hubId) =>
        set((state) => ({
          expandedHubs: {
            ...state.expandedHubs,
            [hubId]: false,
          },
        })),

      setActiveHubId: (hubId) =>
        set(() => ({
          activeHubId: hubId,
        })),
    }),
    {
      name: '@expertise:sidebar_state',
      version: 2,
      migrate: () => ({
        isCollapsed: false,
        expandedHubs: {
          empresa_habilitacao: false,
          radar: true,
          defesas_recursos: false,
          disputas: false,
          pos_vitoria: false,
        },
        activeHubId: 'radar',
      }),
      storage: createJSONStorage(() => localStorage),
      partialize: (state) => ({
        isCollapsed: state.isCollapsed,
        expandedHubs: state.expandedHubs,
        activeHubId: state.activeHubId,
      }),
    }
  )
);

