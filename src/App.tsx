import React, { useEffect, useMemo, useState } from 'react';
import { Menu, MessageSquare } from 'lucide-react';
import {
  AICallLog,
  AppSection,
  AutofunnelCampaign,
  Deal,
  DealStage,
  KnowledgeArticle,
  Product,
  QAChecklistItem,
  QAReport,
  ReferenceAnswer,
  ROPReport,
  ROPScriptRecommendation,
  STAGE_LABEL_MAP,
  UserRole,
  Workspace,
  WorkspaceData,
} from './types';
import { DEFAULT_QA_CHECKLIST, INITIAL_WORKSPACES } from './data/seedData';
import { Sidebar } from './components/Sidebar';
import { DashboardROP } from './components/DashboardROP';
import { CrmPipeline } from './components/CrmPipeline';
import { DialogsWorkspace } from './components/DialogsWorkspace';
import { QualityAuditView } from './components/QualityAuditView';
import { AiCallLogsView } from './components/AiCallLogsView';
import { AutofunnelsView } from './components/AutofunnelsView';
import { KnowledgeBaseView } from './components/KnowledgeBaseView';
import { formatNowDateTime, formatNowTime, generateId } from './utils/formatters';

const STORAGE_KEY = 'ai_sales_dept_saas_v1';

interface PersistedState {
  workspaces: WorkspaceData[];
  activeWorkspaceId: string;
}

function loadInitialState(): PersistedState {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as PersistedState;
      if (Array.isArray(parsed.workspaces) && parsed.workspaces.length > 0) {
        const migratedWorkspaces = parsed.workspaces.map((w) => {
          if (w.workspace.businessName !== 'Гирудосистема') return w;
          return {
            ...w,
            workspace: {
              ...w.workspace,
              businessName: 'Контур Продаж',
              telegramBotUsername:
                w.workspace.telegramBotUsername === '@girudosistema_care_bot'
                  ? '@kontur_prodazh_bot'
                  : w.workspace.telegramBotUsername,
              telegramWebhookUrl:
                w.workspace.telegramWebhookUrl ===
                'https://api.girudosistema.ru/webhooks/telegram/vasilisa'
                  ? 'https://api.kontur-prodazh.ru/webhooks/telegram/vasilisa'
                  : w.workspace.telegramWebhookUrl,
            },
            knowledgeBase: w.knowledgeBase.map((kb) => ({
              ...kb,
              content: kb.content.replace(/Гирудосистема/g, 'Контур Продаж'),
            })),
          };
        });
        return { ...parsed, workspaces: migratedWorkspaces };
      }
    }
  } catch {
    // ignore malformed localStorage
  }
  return {
    workspaces: INITIAL_WORKSPACES,
    activeWorkspaceId: INITIAL_WORKSPACES[0].workspace.id,
  };
}

const SECTION_BREADCRUMBS: Record<AppSection, string> = {
  dashboard: 'Дашборд AI-РОП',
  crm: 'CRM-Воронка',
  dialogs: 'Диалоги · Симулятор Telegram',
  qa: 'Контроль качества (ОКК)',
  logs: 'Журнал ответов AI',
  autofunnels: 'Автоворонки и реактивация',
  knowledge: 'База знаний и настройки AI',
};

export default function App() {
  const initial = useMemo(() => loadInitialState(), []);
  const [workspaces, setWorkspaces] = useState<WorkspaceData[]>(initial.workspaces);
  const [activeWorkspaceId, setActiveWorkspaceId] = useState<string>(initial.activeWorkspaceId);
  const [activeSection, setActiveSection] = useState<AppSection>('dashboard');
  const [userRole, setUserRole] = useState<UserRole>('admin');
  const [selectedDealId, setSelectedDealId] = useState<string | null>(null);
  const [qaDealId, setQaDealId] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [toastMessage, setToastMessage] = useState<string | null>(null);

  useEffect(() => {
    try {
      const state: PersistedState = { workspaces, activeWorkspaceId };
      localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    } catch {
      // storage quota exceeded or private mode
    }
  }, [workspaces, activeWorkspaceId]);

  const activeData = useMemo(
    () => workspaces.find((w) => w.workspace.id === activeWorkspaceId) || workspaces[0],
    [workspaces, activeWorkspaceId]
  );

  const escalationCount = useMemo(
    () => activeData.deals.filter((d) => d.needsEscalation).length,
    [activeData.deals]
  );

  const notify = (msg: string) => {
    setToastMessage(msg);
    setTimeout(() => setToastMessage(null), 3200);
  };

  const updateActiveWorkspaceData = (updater: (prev: WorkspaceData) => WorkspaceData) => {
    setWorkspaces((prev) =>
      prev.map((w) => (w.workspace.id === activeData.workspace.id ? updater(w) : w))
    );
  };

  const handleCreateWorkspace = (
    businessName: string,
    niche: string,
    aiAgentName: string
  ) => {
    const wsId = generateId('ws');
    const newWs: WorkspaceData = {
      workspace: {
        id: wsId,
        businessName,
        niche,
        aiAgentName,
        toneOfVoice:
          'Вежливый, заботливый, консультационный стиль на «Вы». Без давления, с бережным выявлением потребностей и точным следованием базе знаний.',
        forbiddenPhrases: ['Гарантируем 100% результат', 'Берите прямо сейчас'],
        escalationRules: [
          'Клиент просит связать с живым менеджером',
          'Претензия по заказу или возврат',
          'Запрос нестандартных оптовых условий',
        ],
        telegramConnected: true,
        telegramBotUsername: `@${businessName
          .toLowerCase()
          .replace(/[^a-z0-9]/g, '')
          .slice(0, 12) || 'sales'}_bot`,
      },
      products: [
        {
          id: generateId('prod'),
          name: 'Флагманский стартовый продукт',
          category: 'Основная линейка',
          price: 4900,
          format: 'Базовый комплект',
          description: `Базовое предложение компании «${businessName}» для знакомства с продуктом.`,
        },
      ],
      knowledgeBase: [
        {
          id: generateId('kb'),
          order: 1,
          title: 'О компании',
          category: 'company',
          content: `${businessName} — ${niche}. Мы строим долгосрочные отношения с клиентами через экспертный подбор.`,
          showToAi: true,
          alwaysInPrompt: true,
          updatedAt: new Date().toISOString().slice(0, 10),
        },
      ],
      referenceAnswers: [],
      aiCallLogs: [],
      qaChecklist: DEFAULT_QA_CHECKLIST,
      deals: [
        {
          id: generateId('deal'),
          clientName: 'Тестовый клиент (Telegram)',
          source: 'Telegram-бот',
          channel: 'telegram',
          stage: 'new',
          assignedTo: 'ai',
          needsEscalation: false,
          amount: 4900,
          segment: 'Розница',
          tags: ['Новый лид'],
          needs: [],
          recommendedProducts: [],
          summary: 'Новый тестовый диалог для проверки AI-продавца.',
          updatedAt: `Сегодня, ${formatNowTime()}`,
          messages: [
            {
              id: generateId('msg'),
              sender: 'system',
              text: `Создано рабочее пространство «${businessName}». Напишите сообщение от лица клиента ниже.`,
              timestamp: formatNowTime(),
            },
          ],
        },
      ],
      autofunnels: [],
    };

    setWorkspaces((prev) => [...prev, newWs]);
    setActiveWorkspaceId(wsId);
    setSelectedDealId(newWs.deals[0].id);
    setActiveSection('knowledge');
    notify(`Создано пространство «${businessName}».`);
  };

  const handleResetDemo = () => {
    localStorage.removeItem(STORAGE_KEY);
    setWorkspaces(INITIAL_WORKSPACES);
    setActiveWorkspaceId(INITIAL_WORKSPACES[0].workspace.id);
    setSelectedDealId(null);
    setQaDealId(null);
    setSearchQuery('');
    notify('Демо-данные восстановлены в исходное состояние.');
  };

  const handleMoveDealStage = (dealId: string, newStage: DealStage) => {
    updateActiveWorkspaceData((prev) => ({
      ...prev,
      deals: prev.deals.map((d) => {
        if (d.id !== dealId || d.stage === newStage) return d;
        return {
          ...d,
          stage: newStage,
          updatedAt: `Сегодня, ${formatNowTime()}`,
          messages: [
            ...d.messages,
            {
              id: generateId('sys'),
              sender: 'system',
              text: `Этап сделки изменен вручную: «${STAGE_LABEL_MAP[newStage]}»`,
              timestamp: formatNowTime(),
            },
          ],
        };
      }),
    }));
  };

  const handleUpdateDeal = (dealId: string, updater: (d: Deal) => Deal) => {
    updateActiveWorkspaceData((prev) => ({
      ...prev,
      deals: prev.deals.map((d) => (d.id === dealId ? updater(d) : d)),
    }));
  };

  const handleCreateDeal = (deal: Deal) => {
    updateActiveWorkspaceData((prev) => ({
      ...prev,
      deals: [deal, ...prev.deals],
    }));
    notify(`Сделка «${deal.clientName}» добавлена в воронку.`);
  };

  const handleAppendAiLog = (log: AICallLog) => {
    updateActiveWorkspaceData((prev) => ({
      ...prev,
      aiCallLogs: [log, ...prev.aiCallLogs],
    }));
  };

  const handleSaveRopReport = (report: ROPReport, tokensUsed: number, model: string) => {
    updateActiveWorkspaceData((prev) => ({
      ...prev,
      ropReport: report,
      aiCallLogs: [
        {
          id: generateId('log'),
          createdAt: formatNowDateTime(),
          agent: 'rop',
          model,
          question: `Аудит воронки продаж (${prev.deals.length} сделок)`,
          answer: report.executiveSummary,
          outputTokens: tokensUsed,
          status: 'none',
        },
        ...prev.aiCallLogs,
      ],
    }));
    notify('AI-РОП завершил аудит воронки.');
  };

  const handleApplyRecommendation = (rec: ROPScriptRecommendation) => {
    updateActiveWorkspaceData((prev) => {
      const targetExists = prev.knowledgeBase.some(
        (a) =>
          a.id === rec.targetArticleId ||
          a.title.toLowerCase() === rec.targetArticleTitle.toLowerCase()
      );

      const updatedKb: KnowledgeArticle[] = targetExists
        ? prev.knowledgeBase.map((a) => {
            if (
              a.id === rec.targetArticleId ||
              a.title.toLowerCase() === rec.targetArticleTitle.toLowerCase()
            ) {
              return {
                ...a,
                content: `${a.content}\n\n[Правка AI-РОП от ${new Date().toLocaleDateString('ru-RU')}]: ${rec.proposedRule}`,
                updatedAt: new Date().toISOString().slice(0, 10),
              };
            }
            return a;
          })
        : [
            ...prev.knowledgeBase,
            {
              id: generateId('kb'),
              order: prev.knowledgeBase.reduce((m, a) => Math.max(m, a.order), 0) + 1,
              title: rec.targetArticleTitle || 'Рекомендация AI-РОП',
              category: 'script',
              content: rec.proposedRule,
              showToAi: true,
              alwaysInPrompt: true,
              updatedAt: new Date().toISOString().slice(0, 10),
            },
          ];

      return {
        ...prev,
        knowledgeBase: updatedKb,
        ropReport: prev.ropReport
          ? {
              ...prev.ropReport,
              scriptRecommendations: prev.ropReport.scriptRecommendations.map((r) =>
                r.id === rec.id ? { ...r, applied: true } : r
              ),
            }
          : undefined,
      };
    });
    notify(`Правка добавлена в раздел БЗ «${rec.targetArticleTitle}».`);
  };

  const handleSaveQaReport = (
    dealId: string,
    report: QAReport,
    tokensUsed: number,
    model: string
  ) => {
    const deal = activeData.deals.find((d) => d.id === dealId);
    updateActiveWorkspaceData((prev) => ({
      ...prev,
      deals: prev.deals.map((d) => (d.id === dealId ? { ...d, qaReport: report } : d)),
      aiCallLogs: [
        {
          id: generateId('log'),
          createdAt: formatNowDateTime(),
          agent: 'qa',
          model,
          dealId,
          clientName: deal?.clientName,
          question: `Аудит ОКК (${report.evaluatedRole === 'human' ? 'Менеджер' : 'AI'})`,
          answer: `Оценка ${report.score}/100. ${report.summary || ''}`,
          outputTokens: tokensUsed,
          status: 'none',
        },
        ...prev.aiCallLogs,
      ],
    }));
    notify(`Аудит ОКК завершен: ${report.score}/100.`);
  };

  const handleMarkReference = (log: AICallLog, correctedAnswer?: string) => {
    const idealAnswer = correctedAnswer || log.answer;
    const newRef: ReferenceAnswer = {
      id: generateId('ref'),
      question: log.question,
      idealAnswer,
      createdAt: formatNowDateTime(),
      source: correctedAnswer
        ? `Исправлено из журнала (${log.clientName || 'диалог'})`
        : `Одобрено как эталон (${log.clientName || 'диалог'})`,
    };
    updateActiveWorkspaceData((prev) => ({
      ...prev,
      referenceAnswers: [newRef, ...prev.referenceAnswers],
      aiCallLogs: prev.aiCallLogs.map((item) =>
        item.id === log.id
          ? {
              ...item,
              answer: idealAnswer,
              status: correctedAnswer ? 'fixed' : 'reference',
            }
          : item
      ),
    }));
    notify('Ответ сохранен в эталоны и уже учитывается AI-продавцом.');
  };

  const handleSaveCampaign = (
    campaign: AutofunnelCampaign,
    tokensUsed: number,
    model: string
  ) => {
    updateActiveWorkspaceData((prev) => ({
      ...prev,
      autofunnels: [campaign, ...prev.autofunnels],
      aiCallLogs: [
        {
          id: generateId('log'),
          createdAt: formatNowDateTime(),
          agent: 'autofunnel',
          model,
          question: `Автоворонка для сегмента «${campaign.segmentName}»`,
          answer: `${campaign.strategyName} (${campaign.messageSequence.length} шагов)`,
          outputTokens: tokensUsed,
          status: 'none',
        },
        ...prev.aiCallLogs,
      ],
    }));
    notify(`Сгенерирована автоворонка «${campaign.strategyName}».`);
  };

  const openDealInDialogs = (dealId: string) => {
    setSelectedDealId(dealId);
    setActiveSection('dialogs');
  };

  const openDealInQa = (dealId: string) => {
    setQaDealId(dealId);
    setActiveSection('qa');
  };

  return (
    <div className="min-h-screen flex bg-[#F8F9FB] text-slate-900">
      <Sidebar
        workspaces={workspaces}
        activeWorkspaceId={activeData.workspace.id}
        activeSection={activeSection}
        escalationCount={escalationCount}
        searchQuery={searchQuery}
        onSearchChange={setSearchQuery}
        onSelectSection={setActiveSection}
        onSelectWorkspace={(id) => {
          setActiveWorkspaceId(id);
          setSelectedDealId(null);
          setQaDealId(null);
        }}
        onCreateWorkspace={handleCreateWorkspace}
        onResetDemo={handleResetDemo}
        mobileOpen={mobileMenuOpen}
        onCloseMobile={() => setMobileMenuOpen(false)}
      />

      {/* Main Content Shell */}
      <div className="flex-1 flex flex-col min-w-0">
        {/* Clean SaaS Top Bar (Breadcrumb + Role Switcher + Single Primary CTA) */}
        <header className="h-14 bg-white border-b border-slate-200 px-4 lg:px-6 flex items-center justify-between gap-6 sticky top-0 z-30">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              aria-label="Открыть меню"
              className="lg:hidden p-1.5 text-slate-600 hover:text-slate-900 rounded-lg"
            >
              <Menu className="w-5 h-5" />
            </button>
            <div className="flex items-center gap-2 text-sm min-w-0">
              <span className="text-slate-400 truncate hidden sm:inline">
                {activeData.workspace.businessName}
              </span>
              <span className="text-slate-300 hidden sm:inline">/</span>
              <span className="font-semibold text-slate-900 truncate">
                {SECTION_BREADCRUMBS[activeSection]}
              </span>
            </div>
          </div>

          <div className="flex items-center gap-3 shrink-0">
            <div className="hidden sm:inline-flex items-center p-0.5 bg-slate-100 rounded-lg">
              <button
                type="button"
                onClick={() => setUserRole('admin')}
                className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                  userRole === 'admin'
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Собственник
              </button>
              <button
                type="button"
                onClick={() => setUserRole('manager')}
                className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                  userRole === 'manager'
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Менеджер
              </button>
            </div>

            {activeSection !== 'dialogs' && (
              <button
                type="button"
                onClick={() => setActiveSection('dialogs')}
                className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-medium text-white bg-violet-600 hover:bg-violet-700 rounded-lg transition-colors whitespace-nowrap shrink-0"
              >
                <MessageSquare className="w-3.5 h-3.5" />
                <span>Тест в Telegram</span>
              </button>
            )}
          </div>
        </header>

        {/* Subtle Toast Banner */}
        {toastMessage && (
          <div className="fixed bottom-5 right-5 z-50 bg-slate-900 text-white text-xs font-medium px-4 py-2.5 rounded-lg shadow-lg">
            {toastMessage}
          </div>
        )}

        {/* Active Screen Viewport */}
        <main className="flex-1 p-4 lg:p-6 max-w-[1600px] w-full mx-auto">
          {activeSection === 'dashboard' && (
            <DashboardROP
              data={activeData}
              onSaveRopReport={handleSaveRopReport}
              onApplyRecommendation={handleApplyRecommendation}
              onOpenDeal={openDealInDialogs}
            />
          )}

          {activeSection === 'crm' && (
            <CrmPipeline
              data={activeData}
              searchQuery={searchQuery}
              onMoveDealStage={handleMoveDealStage}
              onUpdateDeal={handleUpdateDeal}
              onCreateDeal={handleCreateDeal}
              onOpenDialog={openDealInDialogs}
            />
          )}

          {activeSection === 'dialogs' && (
            <DialogsWorkspace
              data={activeData}
              selectedDealId={selectedDealId}
              searchQuery={searchQuery}
              onSelectDeal={setSelectedDealId}
              onUpdateDeal={handleUpdateDeal}
              onAppendAiLog={handleAppendAiLog}
              onOpenQaReport={openDealInQa}
            />
          )}

          {activeSection === 'qa' && (
            <QualityAuditView
              data={activeData}
              initialDealId={qaDealId}
              onSaveQaReport={handleSaveQaReport}
              onUpdateChecklist={(checklist: QAChecklistItem[]) =>
                updateActiveWorkspaceData((prev) => ({ ...prev, qaChecklist: checklist }))
              }
              onOpenDialog={openDealInDialogs}
            />
          )}

          {activeSection === 'logs' && (
            <AiCallLogsView
              data={activeData}
              onMarkReference={handleMarkReference}
            />
          )}

          {activeSection === 'autofunnels' && (
            <AutofunnelsView
              data={activeData}
              onSaveCampaign={handleSaveCampaign}
              onUpdateCampaign={(campaignId, updater) =>
                updateActiveWorkspaceData((prev) => ({
                  ...prev,
                  autofunnels: prev.autofunnels.map((c) =>
                    c.id === campaignId ? updater(c) : c
                  ),
                }))
              }
            />
          )}

          {activeSection === 'knowledge' && (
            <KnowledgeBaseView
              data={activeData}
              searchQuery={searchQuery}
              onUpdateWorkspace={(updater: (w: Workspace) => Workspace) =>
                updateActiveWorkspaceData((prev) => ({
                  ...prev,
                  workspace: updater(prev.workspace),
                }))
              }
              onUpdateKnowledgeBase={(articles: KnowledgeArticle[]) =>
                updateActiveWorkspaceData((prev) => ({ ...prev, knowledgeBase: articles }))
              }
              onUpdateProducts={(products: Product[]) =>
                updateActiveWorkspaceData((prev) => ({ ...prev, products }))
              }
              onUpdateReferenceAnswers={(refs: ReferenceAnswer[]) =>
                updateActiveWorkspaceData((prev) => ({ ...prev, referenceAnswers: refs }))
              }
              onOpenTelegramSimulator={() => setActiveSection('dialogs')}
            />
          )}
        </main>
      </div>
    </div>
  );
}
