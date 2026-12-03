import type { RhCapabilities } from './permissions';
export type ManagementEventType = 'prestation' | 'absence' | 'retrait' | 'contestation' | 'cv';
export interface ManagementEvent { id: string; type: ManagementEventType; createdAt: string; readAt: string | null }
export function managementEventTypes(capabilities: RhCapabilities, withdrawalEnabled: boolean, disputesEnabled: boolean): ManagementEventType[] {
  return [
    ...(capabilities.hrManage ? ['prestation','absence','cv'] as const : []),
    ...(capabilities.financeManage && withdrawalEnabled ? ['retrait'] as const : []),
    ...(capabilities.accessManage && disputesEnabled ? ['contestation'] as const : []),
  ];
}
export const managementEventLabel: Record<ManagementEventType,string> = {
  prestation:'Nouvelle déclaration de prestation', absence:'Nouvelle demande d’absence', retrait:'Nouvelle demande de retrait', contestation:'Nouvelle contestation',
  cv:'Nouveau CV à valider',
};

/** Écran ouvert par chaque alerte de gestion (révision 5b : remplace les anciennes ancres /rh#…). */
export const managementEventLinks: Record<ManagementEventType,string> = {
  prestation: '/rh/prestations', absence: '/rh/conges', retrait: '/rh/retraits', contestation: '/rh/contestations',
  cv: '/rh/cv',
};