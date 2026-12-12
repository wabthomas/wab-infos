export type RhNotificationType =
  | 'absence'
  | 'absence_approved'
  | 'absence_rejected'
  | 'prestation'
  | 'prestation_approved'
  | 'prestation_rejected'
  | 'remuneration'
  | 'retrait'
  | 'retrait_reussi'
  | 'retrait_echoue'
  | 'retrait_annule'
  | 'retrait_fonds_disponibles'
  | 'service_card'
  | 'attendance_correction'
  | 'attendance_correction_requested'
  | 'dispute'
  | 'dispute_created'
  | 'historical'
  | 'document_available'
  | 'cv_demande'
  | 'cv_valide'
  | 'cv_a_corriger'
  | 'cv_relance';

export interface RhNotification {
  id: string;
  type: RhNotificationType;
  createdAt: string;
  readAt: string | null;
}

export interface RhNotificationContent {
  title: string;
  body: string;
  url: string;
  /** Sujet d'e-mail sans le préfixe [WAB RH], ajouté par le transport. */
  subject?: string;
  ctaLabel?: string;
  audience?: 'employee' | 'manager';
}

/** Les notifications ne contiennent jamais de montant, motif ni information financière. */
export function rhNotificationMessage(type: RhNotificationType): string {
  switch (type) {
    case 'absence':
      return 'Votre demande d’absence a été traitée. Consultez le détail dans votre espace RH.';
    case 'absence_approved':
      return 'Votre demande de congé a été approuvée. Consultez les dates et le détail dans votre espace RH.';
    case 'absence_rejected':
      return 'Votre demande de congé n’a pas été approuvée. Le motif est disponible dans votre espace RH.';
    case 'prestation':
      return 'Votre déclaration de prestation a bien été enregistrée. Elle attend maintenant la validation du service RH.';
    case 'prestation_approved':
      return 'Votre prestation a été validée par le service RH. Consultez le détail dans votre espace RH.';
    case 'prestation_rejected':
      return 'Votre déclaration de prestation n’a pas été validée. Le motif est disponible dans votre espace RH.';
    case 'remuneration':
      return 'Votre rémunération a été validée. Consultez le détail dans votre espace RH.';
    case 'retrait':
      return 'Le traitement de votre demande de retrait est terminé. Consultez le détail dans votre espace RH.';
    case 'retrait_reussi':
      return 'Votre retrait a été payé par le service RH. Le détail figure dans votre espace RH.';
    case 'retrait_echoue':
      return 'Votre demande de retrait n’a pas abouti. Le motif est disponible dans votre espace RH.';
    case 'retrait_annule':
      return 'Votre demande de retrait a été annulée. Consultez le détail dans votre espace RH.';
    case 'retrait_fonds_disponibles':
      return 'Des fonds sont de nouveau disponibles au retrait dans votre espace RH.';
    case 'service_card':
      return 'Votre carte de service a été émise. Vous pouvez la consulter et la télécharger depuis votre espace RH.';
    case 'attendance_correction':
      return 'Votre demande de correction de pointage a reçu une décision. Consultez le détail dans votre espace RH.';
    case 'attendance_correction_requested':
      return 'Votre demande de correction de pointage a bien été transmise au service RH. Elle attend une validation.';
    case 'dispute':
      return 'Le service RH a répondu à votre contestation. Consultez la réponse dans votre espace RH.';
    case 'dispute_created':
      return 'Nous avons bien reçu votre contestation. Elle sera examinée par le service RH.';
    case 'document_available':
      return 'Un nouveau document a été ajouté à votre espace Documents RH. Consultez-le dès que possible.';
    case 'historical':
      return 'Votre paiement historique a été enregistré. Consultez le détail dans votre espace RH.';
    case 'cv_demande':
      return 'Le service RH vous demande votre CV. Complétez-le dans votre espace RH avant l’échéance indiquée.';
    case 'cv_valide':
      return 'Votre CV administratif a été validé. La version de référence est disponible dans votre espace RH.';
    case 'cv_a_corriger':
      return 'Votre CV administratif doit être corrigé. Le motif est indiqué dans votre espace RH ; corrigez puis signez de nouveau.';
    case 'cv_relance':
      return 'Rappel : votre CV administratif est demandé par le service RH. Consultez l’échéance dans votre espace RH.';
  }
}

/** Contenu d'une alerte push : jamais de montant, de motif ni de détail financier. */
export function rhNotificationPush(type: RhNotificationType): RhNotificationContent {
  const content: Record<RhNotificationType, Omit<RhNotificationContent, 'body'>> = {
    absence: { title: 'Votre demande d’absence a été traitée', subject: 'Demande d’absence traitée', url: '/mon-rh/conges', ctaLabel: 'Voir ma demande', audience: 'employee' },
    absence_approved: { title: 'Votre demande de congé est approuvée', subject: 'Votre demande de congé est approuvée', url: '/mon-rh/conges', ctaLabel: 'Voir mon congé', audience: 'employee' },
    absence_rejected: { title: 'Votre demande de congé n’a pas été approuvée', subject: 'Votre demande de congé n’a pas été approuvée', url: '/mon-rh/conges', ctaLabel: 'Consulter la décision', audience: 'employee' },
    prestation: { title: 'Votre déclaration a bien été enregistrée', subject: 'Votre déclaration de prestation est enregistrée', url: '/mon-rh/prestations', ctaLabel: 'Suivre ma déclaration', audience: 'employee' },
    prestation_approved: { title: 'Votre prestation est validée', subject: 'Votre prestation est validée', url: '/mon-rh/prestations', ctaLabel: 'Voir ma prestation', audience: 'employee' },
    prestation_rejected: { title: 'Votre déclaration n’a pas été validée', subject: 'Votre déclaration de prestation n’a pas été validée', url: '/mon-rh/prestations', ctaLabel: 'Consulter la décision', audience: 'employee' },
    remuneration: { title: 'Votre rémunération est disponible', subject: 'Votre rémunération est disponible', url: '/mon-rh/remunerations', ctaLabel: 'Voir ma rémunération', audience: 'employee' },
    retrait: { title: 'Votre retrait a été traité', subject: 'Votre retrait a été traité', url: '/mon-rh/retraits', ctaLabel: 'Voir mon retrait', audience: 'employee' },
    retrait_reussi: { title: 'Votre retrait a été payé', subject: 'Votre retrait a été payé', url: '/mon-rh/retraits', ctaLabel: 'Voir mon retrait', audience: 'employee' },
    retrait_echoue: { title: 'Votre retrait n’a pas abouti', subject: 'Votre demande de retrait n’a pas abouti', url: '/mon-rh/retraits', ctaLabel: 'Consulter le motif', audience: 'employee' },
    retrait_annule: { title: 'Votre retrait a été annulé', subject: 'Votre demande de retrait a été annulée', url: '/mon-rh/retraits', ctaLabel: 'Voir mes retraits', audience: 'employee' },
    retrait_fonds_disponibles: { title: 'Fonds disponibles au retrait', subject: 'Votre solde est disponible au retrait', url: '/mon-rh/retraits', ctaLabel: 'Effectuer un retrait', audience: 'employee' },
    service_card: { title: 'Votre carte de service est disponible', subject: 'Votre carte de service est disponible', url: '/mon-rh/carte-service', ctaLabel: 'Voir ma carte', audience: 'employee' },
    attendance_correction: { title: 'Votre correction de pointage a été traitée', subject: 'Votre correction de pointage a été traitée', url: '/mon-rh/presence', ctaLabel: 'Voir mon pointage', audience: 'employee' },
    attendance_correction_requested: { title: 'Votre correction de pointage est enregistrée', subject: 'Votre correction de pointage est enregistrée', url: '/mon-rh/presence', ctaLabel: 'Suivre ma demande', audience: 'employee' },
    dispute: { title: 'Votre contestation a reçu une réponse', subject: 'Votre contestation a reçu une réponse', url: '/mon-rh/contestations', ctaLabel: 'Lire la réponse', audience: 'employee' },
    dispute_created: { title: 'Votre contestation a été enregistrée', subject: 'Votre contestation a été enregistrée', url: '/mon-rh/contestations', ctaLabel: 'Suivre ma contestation', audience: 'employee' },
    historical: { title: 'Votre paiement historique est disponible', subject: 'Votre paiement historique est disponible', url: '/mon-rh/paiements-anciens', ctaLabel: 'Voir le paiement', audience: 'employee' },
    document_available: { title: 'Un nouveau document est disponible', subject: 'Un nouveau document est disponible', url: '/mon-rh/documents', ctaLabel: 'Ouvrir mes documents', audience: 'employee' },
    cv_demande: { title: 'Votre CV est demandé par la RH', subject: 'CV demandé par le service RH', url: '/mon-rh/cv', ctaLabel: 'Compléter mon CV', audience: 'employee' },
    cv_valide: { title: 'Votre CV administratif est validé', subject: 'CV administratif validé', url: '/mon-rh/cv', ctaLabel: 'Voir ma version de référence', audience: 'employee' },
    cv_a_corriger: { title: 'Votre CV administratif est à corriger', subject: 'CV administratif à corriger', url: '/mon-rh/cv', ctaLabel: 'Corriger mon CV', audience: 'employee' },
    cv_relance: { title: 'Rappel : votre CV est attendu', subject: 'Rappel — CV demandé par la RH', url: '/mon-rh/cv', ctaLabel: 'Compléter mon CV', audience: 'employee' },
  };
  return { ...content[type], body: rhNotificationMessage(type) };
}

export type RhManagerEventType = 'prestation' | 'absence' | 'retrait' | 'contestation' | 'contract' | 'document' | 'cv';

/** Alerte push et e-mail pour les gestionnaires RH lors d'une nouvelle demande. */
export function rhManagerPush(type: RhManagerEventType): RhNotificationContent {
  const map: Record<RhManagerEventType, RhNotificationContent> = {
    prestation: {
      title: 'Une prestation attend votre validation',
      subject: 'Prestation à valider',
      body: 'Un collaborateur a déclaré une journée de prestation. Vérifiez les informations avant de valider ou de refuser.',
      ctaLabel: 'Valider la prestation',
      url: '/rh/prestations',
      audience: 'manager',
    },
    absence: {
      title: 'Une demande de congé attend votre décision',
      subject: 'Demande de congé à traiter',
      body: 'Un collaborateur a déposé une demande d’absence. Consultez les dates avant de statuer.',
      ctaLabel: 'Traiter la demande',
      url: '/rh/conges',
      audience: 'manager',
    },
    retrait: {
      title: 'Une demande de retrait attend votre traitement',
      subject: 'Retrait à traiter',
      body: 'Un collaborateur a demandé un retrait. Le détail est disponible dans l’espace RH sécurisé.',
      ctaLabel: 'Ouvrir les retraits',
      url: '/rh/retraits',
      audience: 'manager',
    },
    contestation: {
      title: 'Une contestation a été déposée',
      subject: 'Contestation à examiner',
      body: 'Un collaborateur a signalé un désaccord. Consultez le dossier pour y répondre.',
      ctaLabel: 'Ouvrir la contestation',
      url: '/rh/contestations',
      audience: 'manager',
    },
    contract: {
      title: 'Un contrat attend votre validation',
      subject: 'Contrat à valider',
      body: 'Un collaborateur a signé son contrat. Votre approbation est nécessaire pour le finaliser.',
      ctaLabel: 'Ouvrir les contrats à valider',
      url: '/rh/contrats',
      audience: 'manager',
    },
    document: {
      title: 'Un collaborateur a déposé un document',
      subject: 'Document à consulter',
      body: 'Un collaborateur a ajouté un document dans son espace RH. Consultez-le pour vérifier s’il nécessite un traitement.',
      ctaLabel: 'Ouvrir les documents',
      url: '/rh/documents',
      audience: 'manager',
    },
    cv: {
      title: 'Un CV administratif attend votre validation',
      subject: 'CV à valider',
      body: 'Un collaborateur a signé et soumis son CV administratif. Vérifiez le contenu avant de valider ou de renvoyer avec un motif.',
      ctaLabel: 'Ouvrir les CV à valider',
      url: '/rh/cv',
      audience: 'manager',
    },
  };
  return map[type];
}
