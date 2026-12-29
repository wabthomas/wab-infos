export type JobContractType =
  | 'CDI'
  | 'CDD'
  | 'STAGE'
  | 'APPRENTISSAGE'
  | 'INTERIM'
  | 'FREELANCE'
  | 'CONSULTING'
  | 'JOURNALIER'
  | 'SAISONNIER'
  | 'BENEVOLAT';

export type JobWorkMode = 'ON_SITE' | 'HYBRID' | 'REMOTE';
export type JobSeniority = 'INTERN' | 'JUNIOR' | 'MID' | 'SENIOR' | 'LEAD' | 'EXECUTIVE';
export type JobPostingStatus =
  | 'DRAFT'
  | 'PENDING'
  | 'APPROVED'
  | 'REJECTED'
  | 'EXPIRED'
  | 'ARCHIVED'
  | 'DUPLICATE';

export type JobApplicationStatus =
  | 'SUBMITTED'
  | 'VIEWED'
  | 'SHORTLISTED'
  | 'INTERVIEW'
  | 'OFFER'
  | 'HIRED'
  | 'REJECTED'
  | 'WITHDRAWN'
  | 'SPAM';

export interface JobSkillInfo {
  slug: string;
  name: string;
  required: boolean;
}

export interface JobMediaItem {
  id: string;
  url: string;
  fileName: string;
  mimeType: string;
  sizeBytes: number;
  label?: string | null;
}

export interface JobCard {
  id: string;
  slug: string;
  title: string;
  summary: string | null;
  status: JobPostingStatus;
  contractType: JobContractType;
  workMode: JobWorkMode;
  seniority: JobSeniority;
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
  category?: { slug: string; name: string } | null;
  employer?: {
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
  shop?: { id: string; name: string; slug: string; logo: string | null } | null;
  skills: JobSkillInfo[];
}

export interface JobDetailPayload extends JobCard {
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
  images?: JobMediaItem[];
  attachments?: JobMediaItem[];
  sourceKind?: string;
  sourceName?: string | null;
  sourceUrl?: string | null;
  attributionText?: string | null;
  attributionUrl?: string | null;
  similar?: JobCard[];
}

export interface JobSearchFilters {
  q?: string;
  category?: string;
  city?: string;
  countryCode?: string;
  contractType?: string;
  workMode?: string;
  seniority?: string;
  company?: string;
  salaryMin?: number;
  currency?: string;
  remote?: boolean;
  postedWithin?: number;
  sort?: 'recent' | 'salary' | 'relevance';
  cursor?: string;
  limit?: number;
}

export interface JobSearchResult {
  items: JobCard[];
  nextCursor: string | null;
  fullText: boolean;
}

export interface JobCategoryInfo {
  slug: string;
  name: string;
  jobsCount: number;
  icon?: string | null;
}

export interface ApplyToJobPayload {
  phone?: string;
  city?: string;
  coverLetter?: string;
  linkedInUrl?: string;
  portfolioUrl?: string;
  answers?: Record<string, string>;
  consent: boolean;
  guestEmail?: string;
  guestName?: string;
}

export interface ApplyToJobResult {
  applicationId: string;
  trackToken?: string;
  deliveryStatus: string;
  delivered: boolean;
  duplicate: boolean;
  message: string;
}

export interface TrackedApplication {
  applicationId: string;
  status: JobApplicationStatus;
  createdAt: string;
  employerViewed: boolean;
  deliveredToRecruiter: boolean;
  deliveryStatus: string;
  deliveryAttempts: number;
  rejectionReason: string | null;
  candidateName: string | null;
  job: {
    slug: string;
    title: string;
    city: string | null;
    country: string | null;
    expiresAt?: string | null;
    employer?: { name: string; logo: string | null; isVerified: boolean } | null;
  };
  timeline: { label: string; at: string; note?: string | null }[];
}

export interface JobReportPayload {
  reason:
    | 'SCAM'
    | 'FEE_REQUEST'
    | 'DISCRIMINATION'
    | 'DUPLICATE'
    | 'EXPIRED'
    | 'MISLEADING'
    | 'UNSAFE'
    | 'OTHER';
  details?: string;
  reporterEmail?: string;
}

export interface JobAlertPayload {
  email?: string;
  label?: string;
  keywords?: string[];
  categorySlug?: string;
  city?: string;
  countryCode?: string;
  contractTypes?: string[];
  workModes?: string[];
  salaryMin?: number;
  salaryCurrency?: string;
  frequency?: string;
  channels?: string[];
  consent: boolean | 'true' | 'false';
}

export interface JobAlertRecord {
  id: string;
  label: string | null;
  email: string | null;
  keywords: string[];
  city: string | null;
  countryCode: string | null;
  contractTypes: string[];
  workModes: string[];
  frequency: string;
  channels: string[];
  isActive: boolean;
  lastSentAt: string | null;
  sentCount: number;
  createdAt: string;
}

export interface ObservedSalaryBucket {
  countryCode: string | null;
  categorySlug: string;
  contractType: string;
  currency: string;
  period: string;
  city?: string | null;
  label: string;
  sampleSize: number;
  median: number;
  p25: number;
  p75: number;
  min: number;
  max: number;
}

export interface ObservedSalaryIndex {
  computedAt: string | null;
  postingsAnalyzed: number;
  buckets: ObservedSalaryBucket[];
}

export interface JobAiSalaryEstimate {
  currency: string;
  period: string;
  sampleSize: number;
  min: number | null;
  p25: number | null;
  median: number | null;
  p75: number | null;
  max: number | null;
  sources: { submissions: number; postings: number };
  insufficientData: boolean;
  note: string;
}

export interface JobAvailability {
  state: 'live' | 'gone' | 'pending' | 'unknown';
  reason: string | null;
  slug: string;
  similar?: {
    slug: string;
    title: string;
    city: string | null;
    employer: { name: string } | null;
  }[];
}

export interface CompanySeoPage {
  slug: string;
  name: string;
  city: string | null;
  country: string | null;
  description: string | null;
  industry: string | null;
  sizeRange: string | null;
  logo: string | null;
  isVerified: boolean;
  rating: number | null;
  reviewsCount: number;
  openJobs: number;
  jobs: {
    slug: string;
    title: string;
    city: string | null;
    contractType: string;
    publishedAt: string | null;
  }[];
}

export interface PlaceSeoPage {
  category: { slug: string; name: string; icon: string | null };
  city: string;
  threshold: number;
  indexable: boolean;
  total: number;
  items: {
    slug: string;
    title: string;
    summary: string | null;
    city: string | null;
    contractType: string;
    salaryDisclosed: boolean;
    salaryMin: number | null;
    salaryMax: number | null;
    salaryCurrency: string | null;
    publishedAt: string | null;
    employer: { name: string; slug: string | null; isVerified: boolean } | null;
  }[];
  guidance: string | null;
}
