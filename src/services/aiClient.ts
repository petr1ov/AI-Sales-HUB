import {
  AutofunnelCampaign,
  Deal,
  KnowledgeArticle,
  Product,
  QAChecklistItem,
  QAReport,
  ReferenceAnswer,
  ROPReport,
  Workspace,
} from '../types';

export interface SellerToolAction {
  name: 'updateDealStage' | 'updateLeadProfile' | 'escalateToHuman';
  args: Record<string, unknown>;
}

export interface SellerApiResponse {
  replyText: string;
  toolActions: SellerToolAction[];
  tokensUsed: number;
  model: string;
}

async function postJson<T>(url: string, payload: unknown): Promise<T> {
  const response = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });

  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    throw new Error(data.error || `Ошибка сервера (${response.status})`);
  }
  return data as T;
}

export async function callAiSeller(params: {
  workspace: Workspace;
  products: Product[];
  knowledgeBase: KnowledgeArticle[];
  referenceAnswers: ReferenceAnswer[];
  deal: Deal;
  clientMessage: string;
}): Promise<SellerApiResponse> {
  return postJson<SellerApiResponse>('/api/ai/seller', params);
}

export async function callAiFollowup(params: {
  workspace: Workspace;
  products: Product[];
  deal: Deal;
}): Promise<{ message: string; tokensUsed: number; model: string }> {
  return postJson('/api/ai/followup', params);
}

export async function callAiRopAudit(params: {
  workspace: Workspace;
  deals: Deal[];
  knowledgeBase: KnowledgeArticle[];
  products: Product[];
}): Promise<{ report: ROPReport; tokensUsed: number; model: string }> {
  return postJson('/api/ai/rop-audit', params);
}

export async function callAiQaAudit(params: {
  workspace: Workspace;
  deal: Deal;
  knowledgeBase: KnowledgeArticle[];
  products: Product[];
  checklist: QAChecklistItem[];
}): Promise<{ qaReport: QAReport; tokensUsed: number; model: string }> {
  return postJson('/api/ai/qa-audit', params);
}

export async function callAiAutofunnel(params: {
  workspace: Workspace;
  segmentName: string;
  segmentDescription: string;
  sampleDeals: Deal[];
  products: Product[];
  goal: string;
}): Promise<{
  campaign: Omit<AutofunnelCampaign, 'id' | 'segmentId' | 'segmentName' | 'createdAt' | 'status'>;
  tokensUsed: number;
  model: string;
}> {
  return postJson('/api/ai/autofunnel', params);
}
