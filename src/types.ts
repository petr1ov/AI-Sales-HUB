export type DealStage =
  | 'new'
  | 'qualification'
  | 'consultation'
  | 'objections'
  | 'offer'
  | 'won'
  | 'lost'
  | 'sleeping';

export type UserRole = 'admin' | 'manager';

export type AppSection =
  | 'dashboard'
  | 'crm'
  | 'dialogs'
  | 'qa'
  | 'logs'
  | 'autofunnels'
  | 'knowledge';

export interface Workspace {
  id: string;
  businessName: string;
  niche: string;
  aiAgentName: string;
  toneOfVoice: string;
  forbiddenPhrases: string[];
  escalationRules: string[];
  telegramConnected: boolean;
  telegramBotUsername?: string;
  telegramBotToken?: string;
  telegramWebhookUrl?: string;
}

export interface Product {
  id: string;
  name: string;
  category: string;
  price: number;
  format?: string;
  description: string;
  indications?: string;
  contraindications?: string;
}

export interface KnowledgeArticle {
  id: string;
  order: number;
  title: string;
  category: 'company' | 'product' | 'faq' | 'script' | 'objections' | 'policy';
  content: string;
  showToAi: boolean;
  alwaysInPrompt: boolean;
  updatedAt: string;
}

export interface ReferenceAnswer {
  id: string;
  question: string;
  idealAnswer: string;
  createdAt: string;
  source?: string;
}

export interface AICallLog {
  id: string;
  createdAt: string;
  agent: 'seller' | 'rop' | 'qa' | 'autofunnel';
  model: string;
  dealId?: string;
  clientName?: string;
  question: string;
  answer: string;
  outputTokens: number;
  status: 'none' | 'reference' | 'fixed';
}

export interface Message {
  id: string;
  sender: 'client' | 'ai' | 'manager' | 'system';
  text: string;
  timestamp: string;
}

export interface QACriterionScore {
  name: string;
  score: number;
  comment: string;
}

export interface QAMistake {
  quote: string;
  issue: string;
  betterAlternative: string;
}

export interface QAReport {
  score: number;
  evaluatedRole: 'ai' | 'human';
  summary?: string;
  evaluatedAt: string;
  criteria: QACriterionScore[];
  mistakes: QAMistake[];
  growthPoints: string[];
}

export interface Deal {
  id: string;
  clientName: string;
  phone?: string;
  telegramHandle?: string;
  source: string;
  channel: 'telegram' | 'web';
  stage: DealStage;
  assignedTo: 'ai' | 'human';
  managerName?: string;
  needsEscalation: boolean;
  escalationReason?: string;
  amount: number;
  segment: string;
  tags: string[];
  needs: string[];
  recommendedProducts: string[];
  lossReason?: string;
  summary: string;
  messages: Message[];
  qaReport?: QAReport;
  updatedAt: string;
}

export interface ROPBottleneck {
  stage: string;
  severity: 'high' | 'medium' | 'low';
  dropoffDescription: string;
  rootCause: string;
  actionPlan: string;
}

export interface ROPLostLeadAlert {
  dealId: string;
  clientName: string;
  stage: string;
  riskReason: string;
  recommendedNextStep: string;
}

export interface ROPScriptRecommendation {
  id: string;
  targetArticleId?: string;
  targetArticleTitle: string;
  issueDetected: string;
  proposedRule: string;
  expectedImpact: string;
  applied?: boolean;
}

export interface ROPReport {
  generatedAt: string;
  executiveSummary: string;
  conversionForecast: string;
  bottlenecks: ROPBottleneck[];
  lostLeadsAlert: ROPLostLeadAlert[];
  scriptRecommendations: ROPScriptRecommendation[];
}

export interface AutofunnelMessage {
  id: string;
  dayOffset: number;
  dayLabel: string;
  channel: 'telegram' | 'email' | 'web';
  goal: string;
  subject: string;
  text: string;
}

export interface AutofunnelCampaign {
  id: string;
  segmentId: string;
  segmentName: string;
  createdAt: string;
  status: 'draft' | 'active';
  segmentInsight: string;
  strategyName: string;
  leadMagnet: {
    title: string;
    format: string;
    description: string;
  };
  offer: {
    headline: string;
    valueProposition: string;
    urgencyNote: string;
    targetProducts: string[];
  };
  messageSequence: AutofunnelMessage[];
}

export interface QAChecklistItem {
  id: string;
  name: string;
  weight: number;
  description: string;
  enabled: boolean;
}

export interface WorkspaceData {
  workspace: Workspace;
  products: Product[];
  knowledgeBase: KnowledgeArticle[];
  referenceAnswers: ReferenceAnswer[];
  aiCallLogs: AICallLog[];
  deals: Deal[];
  qaChecklist: QAChecklistItem[];
  ropReport?: ROPReport;
  autofunnels: AutofunnelCampaign[];
}

export interface StageConfig {
  id: DealStage;
  label: string;
  shortLabel: string;
  headerBg: string;
  headerText: string;
  dotColor: string;
  barColor: string;
}

export const DEAL_STAGES: StageConfig[] = [
  {
    id: 'new',
    label: 'Новый лид',
    shortLabel: 'Новый',
    headerBg: 'bg-sky-500',
    headerText: 'text-white',
    dotColor: '#0EA5E9',
    barColor: '#38BDF8',
  },
  {
    id: 'qualification',
    label: 'Квалификация',
    shortLabel: 'Квалиф.',
    headerBg: 'bg-blue-600',
    headerText: 'text-white',
    dotColor: '#2563EB',
    barColor: '#3B82F6',
  },
  {
    id: 'consultation',
    label: 'Консультация / Подбор',
    shortLabel: 'Подбор',
    headerBg: 'bg-indigo-600',
    headerText: 'text-white',
    dotColor: '#4F46E5',
    barColor: '#6366F1',
  },
  {
    id: 'objections',
    label: 'Отработка возражений',
    shortLabel: 'Возражения',
    headerBg: 'bg-violet-600',
    headerText: 'text-white',
    dotColor: '#7C3AED',
    barColor: '#8B5CF6',
  },
  {
    id: 'offer',
    label: 'Оффер отправлен',
    shortLabel: 'Оффер',
    headerBg: 'bg-amber-500',
    headerText: 'text-white',
    dotColor: '#D97706',
    barColor: '#F59E0B',
  },
  {
    id: 'won',
    label: 'Оплата / Успешно',
    shortLabel: 'Оплата',
    headerBg: 'bg-emerald-600',
    headerText: 'text-white',
    dotColor: '#059669',
    barColor: '#10B981',
  },
  {
    id: 'sleeping',
    label: 'Спящий',
    shortLabel: 'Спящий',
    headerBg: 'bg-slate-500',
    headerText: 'text-white',
    dotColor: '#64748B',
    barColor: '#94A3B8',
  },
  {
    id: 'lost',
    label: 'Отказ',
    shortLabel: 'Отказ',
    headerBg: 'bg-rose-600',
    headerText: 'text-white',
    dotColor: '#E11D48',
    barColor: '#F43F5E',
  },
];

export const STAGE_LABEL_MAP: Record<DealStage, string> = DEAL_STAGES.reduce(
  (acc, s) => {
    acc[s.id] = s.label;
    return acc;
  },
  {} as Record<DealStage, string>
);
