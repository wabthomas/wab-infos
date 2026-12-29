export const EMPLOI_CONTRACT_TYPES = [
  'CDI',
  'CDD',
  'STAGE',
  'APPRENTISSAGE',
  'INTERIM',
  'FREELANCE',
  'CONSULTING',
  'JOURNALIER',
  'SAISONNIER',
  'BENEVOLAT',
] as const;
export type EmploiContractType = (typeof EMPLOI_CONTRACT_TYPES)[number];

export const EMPLOI_WORK_MODES = ['ON_SITE', 'HYBRID', 'REMOTE'] as const;
export type EmploiWorkMode = (typeof EMPLOI_WORK_MODES)[number];

export const EMPLOI_SENIORITIES = [
  'INTERN',
  'JUNIOR',
  'MID',
  'SENIOR',
  'LEAD',
  'EXECUTIVE',
] as const;
export type EmploiSeniority = (typeof EMPLOI_SENIORITIES)[number];

export const EMPLOI_JOB_STATUSES = [
  'DRAFT',
  'PENDING',
  'APPROVED',
  'REJECTED',
  'EXPIRED',
  'ARCHIVED',
  'DUPLICATE',
] as const;
export type EmploiJobStatus = (typeof EMPLOI_JOB_STATUSES)[number];

export const EMPLOI_APPLICATION_STATUSES = [
  'SUBMITTED',
  'VIEWED',
  'SHORTLISTED',
  'INTERVIEW',
  'OFFER',
  'HIRED',
  'REJECTED',
  'WITHDRAWN',
  'SPAM',
] as const;
export type EmploiApplicationStatus = (typeof EMPLOI_APPLICATION_STATUSES)[number];

export const APPLICATION_STATUS_LABELS: Record<EmploiApplicationStatus, string> = {
  SUBMITTED: 'Reçue',
  VIEWED: 'Consultée',
  SHORTLISTED: 'Présélectionnée',
  INTERVIEW: 'Entretien',
  OFFER: 'Offre envoyée',
  HIRED: 'Recruté',
  REJECTED: 'Non retenue',
  WITHDRAWN: 'Retirée',
  SPAM: 'Signalée',
};

export interface EmploiCategory {
  slug: string;
  name: string;
  icon: string | null;
  jobsCount: number;
}

export interface EmploiEmployer {
  id: string;
  slug: string;
  name: string;
  logo: string | null;
  description: string | null;
  industry: string | null;
  sizeRange: string | null;
  website: string | null;
  city: string | null;
  country: string | null;
  countryCode: string | null;
  applyEmail: string | null;
  isVerified: boolean;
  jobsCount?: number;
  createdAt: string;
  updatedAt: string;
}

export interface EmploiEmployerInput {
  name: string;
  logo?: string | null;
  description?: string | null;
  industry?: string | null;
  sizeRange?: string | null;
  website?: string | null;
  city?: string | null;
  country?: string | null;
  countryCode?: string | null;
  applyEmail?: string | null;
  isVerified?: boolean;
}

export interface EmploiSkillInfo {
  slug: string;
  name: string;
  required: boolean;
}

export interface EmploiMediaItem {
  id: string;
  url: string;
  fileName: string;
  mimeType: string;
  sizeBytes: number;
  label?: string | null;
}

export interface EmploiJobPublicCard {
  id: string;
  slug: string;
  title: string;
  summary: string | null;
  status: EmploiJobStatus;
  contractType: EmploiContractType;
  workMode: EmploiWorkMode;
  seniority: EmploiSeniority;
  city: string | null;
  district: string | null;
  country: string;
  countryCode: string | null;
  salaryMin: number | null;
  salaryMax: number | null;
  salaryCurrency: string;
  salaryPeriod: string;
  salaryDisclosed: boolean;
  salaryNegotiable: boolean;
  isRemote: boolean;
  isPromoted: boolean;
  isVerifiedEmployer: boolean;
  publishedAt: string | null;
  expiresAt: string | null;
  applies: number;
  views: number;
  category: { slug: string; name: string } | null;
  employer: {
    id: string;
    slug: string;
    name: string;
    logo: string | null;
    isVerified: boolean;
    city: string | null;
    country: string | null;
    description?: string | null;
    industry?: string | null;
    sizeRange?: string | null;
    website?: string | null;
  } | null;
  shop: null;
  skills: EmploiSkillInfo[];
}

export interface EmploiJobPublicDetail extends EmploiJobPublicCard {
  description: string | null;
  requirements: string[];
  responsibilities: string[];
  benefits: string[];
  languages: string[];
  educationLevel: string | null;
  experienceYearsMin: number | null;
  experienceYearsMax: number | null;
  vacancyCount: number;
  address: string | null;
  applyChannels: string[];
  applyUrl: string | null;
  applyInstructions: string | null;
  requireCoverLetter: boolean;
  requireCv: boolean;
  allowGuestApply: boolean;
  screeningQuestions: { id: string; label: string; required?: boolean }[] | null;
  images: EmploiMediaItem[];
  attachments: EmploiMediaItem[];
  sourceKind: string;
  sourceName: string | null;
  sourceUrl: string | null;
  attributionText: string | null;
  attributionUrl: string | null;
}

export interface EmploiAdminJobRow extends EmploiJobPublicDetail {
  employerId: string | null;
  categorySlug: string | null;
  applyEmail: string | null;
  createdBy: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface EmploiJobInput {
  title: string;
  summary?: string | null;
  description?: string | null;
  status?: EmploiJobStatus;
  contractType?: EmploiContractType;
  workMode?: EmploiWorkMode;
  seniority?: EmploiSeniority;
  categorySlug?: string | null;
  employerId?: string | null;
  city?: string | null;
  district?: string | null;
  country?: string;
  countryCode?: string | null;
  address?: string | null;
  salaryMin?: number | null;
  salaryMax?: number | null;
  salaryCurrency?: string;
  salaryPeriod?: string;
  salaryDisclosed?: boolean;
  salaryNegotiable?: boolean;
  isPromoted?: boolean;
  requirements?: string[];
  responsibilities?: string[];
  benefits?: string[];
  skills?: EmploiSkillInfo[];
  languages?: string[];
  educationLevel?: string | null;
  experienceYearsMin?: number | null;
  experienceYearsMax?: number | null;
  vacancyCount?: number;
  applyChannels?: string[];
  applyUrl?: string | null;
  applyEmail?: string | null;
  applyInstructions?: string | null;
  requireCv?: boolean;
  requireCoverLetter?: boolean;
  screeningQuestions?: { id: string; label: string; required?: boolean }[] | null;
  images?: EmploiMediaItem[];
  attachments?: EmploiMediaItem[];
  sourceKind?: string;
  sourceName?: string | null;
  sourceUrl?: string | null;
  attributionText?: string | null;
  attributionUrl?: string | null;
  expiresAt?: string | null;
}

export interface EmploiApplicationRow {
  id: string;
  jobId: string;
  jobSlug: string;
  jobTitle: string;
  employerName: string | null;
  trackToken: string;
  status: EmploiApplicationStatus;
  fullName: string | null;
  email: string;
  phone: string | null;
  city: string | null;
  coverLetter: string | null;
  linkedInUrl: string | null;
  portfolioUrl: string | null;
  answers: Record<string, string> | null;
  cvFileName: string | null;
  cvMimeType: string | null;
  hasCv: boolean;
  rejectionReason: string | null;
  notes: string | null;
  deliveredToRecruiter: boolean;
  deliveryAttempts: number;
  employerViewedAt: string | null;
  timeline: { label: string; at: string; note?: string | null }[];
  createdAt: string;
  updatedAt: string;
}

export interface EmploiAlertRow {
  id: string;
  email: string | null;
  keywords: string[];
  categorySlug: string | null;
  city: string | null;
  frequency: string;
  unsubscribeToken: string;
  isActive: boolean;
  createdAt: string;
}

export interface EmploiReportRow {
  id: string;
  jobId: string;
  jobSlug: string;
  jobTitle: string;
  reason: string;
  details: string | null;
  reporterEmail: string | null;
  status: 'OPEN' | 'RESOLVED' | 'DISMISSED';
  createdAt: string;
}

export interface EmploiDashboardStats {
  activeJobs: number;
  draftJobs: number;
  closedJobs: number;
  totalApplications: number;
  unreadApplications: number;
  interviewApplications: number;
  activeAlerts: number;
  openReports: number;
}

export const DEFAULT_EMPLOI_CATEGORIES: ReadonlyArray<{
  slug: string;
  name: string;
  icon: string;
  sortOrder: number;
}> = [
  { slug: 'informatique-tech', name: 'Informatique & Tech', icon: 'laptop', sortOrder: 1 },
  { slug: 'finance-comptabilite', name: 'Finance & Comptabilité', icon: 'wallet', sortOrder: 2 },
  { slug: 'administration-rh', name: 'Administration & RH', icon: 'users', sortOrder: 3 },
  { slug: 'commercial-marketing', name: 'Commercial & Marketing', icon: 'megaphone', sortOrder: 4 },
  { slug: 'ingenierie-btp', name: 'Ingénierie & BTP', icon: 'hard-hat', sortOrder: 5 },
  { slug: 'sante-medical', name: 'Santé & Médical', icon: 'heart-pulse', sortOrder: 6 },
  { slug: 'humanitaire-ong', name: 'Humanitaire & ONG', icon: 'globe', sortOrder: 7 },
  { slug: 'logistique-transport', name: 'Logistique & Transport', icon: 'truck', sortOrder: 8 },
  { slug: 'journalisme-medias', name: 'Journalisme & Médias', icon: 'newspaper', sortOrder: 9 },
  { slug: 'juridique', name: 'Juridique & Conformité', icon: 'scale', sortOrder: 10 },
  { slug: 'education-formation', name: 'Éducation & Formation', icon: 'graduation-cap', sortOrder: 11 },
  { slug: 'mines-energie', name: 'Mines, Énergie & Environnement', icon: 'zap', sortOrder: 12 },
  { slug: 'autres', name: 'Autres métiers', icon: 'briefcase', sortOrder: 13 },
];

export function slugifyEmploi(value: string, maxLength = 72): string {
  const clean = value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, maxLength)
    .replace(/-+$/g, '');
  return clean || 'offre';
}

export function normalizeStringArray(input: unknown): string[] {
  if (Array.isArray(input)) {
    return input
      .map((item) => (typeof item === 'string' ? item.trim() : ''))
      .filter(Boolean);
  }
  if (typeof input === 'string') {
    return input
      .split(/\r?\n/)
      .map((item) => item.trim())
      .filter(Boolean);
  }
  return [];
}
