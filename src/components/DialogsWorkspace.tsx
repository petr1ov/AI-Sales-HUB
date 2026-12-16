import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Bot,
  CheckSquare,
  Loader2,
  Send,
  UserCheck,
  Wand2,
} from 'lucide-react';
import {
  AICallLog,
  DEAL_STAGES,
  Deal,
  DealStage,
  QAReport,
  STAGE_LABEL_MAP,
  WorkspaceData,
} from '../types';
import { callAiFollowup, callAiQaAudit, callAiSeller } from '../services/aiClient';
import { formatNowDateTime, formatNowTime, formatRub, generateId } from '../utils/formatters';

interface DialogsWorkspaceProps {
  data: WorkspaceData;
  selectedDealId: string | null;
  searchQuery: string;
  onSelectDeal: (dealId: string) => void;
  onUpdateDeal: (dealId: string, updater: (deal: Deal) => Deal) => void;
  onAppendAiLog: (log: AICallLog) => void;
  onOpenQaReport: (dealId: string) => void;
}

const VALID_STAGES: DealStage[] = [
  'new',
  'qualification',
  'consultation',
  'objections',
  'offer',
  'won',
  'lost',
  'sleeping',
];

export const DialogsWorkspace: React.FC<DialogsWorkspaceProps> = ({
  data,
  selectedDealId,
  searchQuery,
  onSelectDeal,
  onUpdateDeal,
  onAppendAiLog,
  onOpenQaReport,
}) => {
  const [filter, setFilter] = useState<'all' | 'ai' | 'escalation' | 'human'>('all');
  const [composerRole, setComposerRole] = useState<'client' | 'manager'>('client');
  const [inputText, setInputText] = useState('');
  const [sending, setSending] = useState(false);
  const [generatingFollowup, setGeneratingFollowup] = useState(false);
  const [runningQa, setRunningQa] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const chatEndRef = useRef<HTMLDivElement | null>(null);

  const filteredDeals = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return data.deals.filter((d) => {
      if (filter === 'ai' && (d.assignedTo !== 'ai' || d.needsEscalation)) return false;
      if (filter === 'escalation' && !d.needsEscalation) return false;
      if (filter === 'human' && d.assignedTo !== 'human') return false;
      if (q) {
        const hay = `${d.clientName} ${d.summary} ${d.messages.map((m) => m.text).join(' ')}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [data.deals, filter, searchQuery]);

  const activeDeal = useMemo(() => {
    if (selectedDealId) {
      const found = data.deals.find((d) => d.id === selectedDealId);
      if (found) return found;
    }
    return filteredDeals[0] || data.deals[0] || null;
  }, [data.deals, filteredDeals, selectedDealId]);

  useEffect(() => {
    chatEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [activeDeal?.id, activeDeal?.messages.length]);

  const quickClientScenarios = useMemo(() => {
    if (data.workspace.id === 'ws-girudo') {
      return [
        'Боюсь первого раза, вдруг будет больно? С чего лучше начать?',
        'А в Севастополь можно доставить СДЭКом?',
        'Сколько стоит курс Академии? Дороговато сразу отдавать всю сумму...',
        'Нам для клиники нужно 1000 штук в месяц с отсрочкой 30 дней, позовите менеджера',
      ];
    }
    return [
      'Плохо сплю и нет энергии, что посоветуете без анализов?',
      'А сколько стоит доставка и есть ли скидка?',
      'Мне нужно оптовое предложение для нашего фитнес-клуба, позовите менеджера',
    ];
  }, [data.workspace.id]);

  const handleTakeover = () => {
    if (!activeDeal) return;
    onUpdateDeal(activeDeal.id, (d) => ({
      ...d,
      assignedTo: 'human',
      needsEscalation: false,
      managerName: d.managerName || 'Старший менеджер',
      updatedAt: `Сегодня, ${formatNowTime()}`,
      messages: [
        ...d.messages,
        {
          id: generateId('sys'),
          sender: 'system',
          text: 'Менеджер перехватил диалог на себя. Автоответ AI-продавца отключен.',
          timestamp: formatNowTime(),
        },
      ],
    }));
    setComposerRole('manager');
  };

  const handleReturnToAi = () => {
    if (!activeDeal) return;
    onUpdateDeal(activeDeal.id, (d) => ({
      ...d,
      assignedTo: 'ai',
      needsEscalation: false,
      escalationReason: undefined,
      updatedAt: `Сегодня, ${formatNowTime()}`,
      messages: [
        ...d.messages,
        {
          id: generateId('sys'),
          sender: 'system',
          text: `Диалог возвращен AI-продавцу «${data.workspace.aiAgentName}». Автоответ снова активен.`,
          timestamp: formatNowTime(),
        },
      ],
    }));
    setComposerRole('client');
  };

  const handleSendMessage = async (overrideText?: string, forcedRole?: 'client' | 'manager') => {
    if (!activeDeal) return;
    const text = (overrideText ?? inputText).trim();
    if (!text || sending) return;

    const senderRole = forcedRole ?? composerRole;
    setError(null);
    if (!overrideText) setInputText('');

    const now = formatNowTime();
    const newMsg = {
      id: generateId('msg'),
      sender: senderRole,
      text,
      timestamp: now,
    } as const;

    const dealWithNewMsg: Deal = {
      ...activeDeal,
      updatedAt: `Сегодня, ${now}`,
      messages: [...activeDeal.messages, newMsg],
    };

    onUpdateDeal(activeDeal.id, () => dealWithNewMsg);

    if (senderRole === 'client' && activeDeal.assignedTo === 'ai') {
      setSending(true);
      try {
        const res = await callAiSeller({
          workspace: data.workspace,
          products: data.products,
          knowledgeBase: data.knowledgeBase,
          referenceAnswers: data.referenceAnswers,
          deal: dealWithNewMsg,
          clientMessage: text,
        });

        const replyTime = formatNowTime();
        const systemEvents: { id: string; sender: 'system'; text: string; timestamp: string }[] = [];

        let updatedStage = dealWithNewMsg.stage;
        let updatedNeeds = [...dealWithNewMsg.needs];
        let updatedTags = [...dealWithNewMsg.tags];
        let updatedProducts = [...dealWithNewMsg.recommendedProducts];
        let updatedAmount = dealWithNewMsg.amount;
        let updatedSegment = dealWithNewMsg.segment;
        let updatedSummary = dealWithNewMsg.summary;
        let updatedEscalation = dealWithNewMsg.needsEscalation;
        let updatedEscalationReason = dealWithNewMsg.escalationReason;

        for (const action of res.toolActions) {
          if (action.name === 'updateDealStage') {
            const candidateStage = String(action.args.stage || '') as DealStage;
            if (VALID_STAGES.includes(candidateStage) && candidateStage !== updatedStage) {
              updatedStage = candidateStage;
              systemEvents.push({
                id: generateId('sys'),
                sender: 'system',
                text: `AI обновил этап CRM: «${STAGE_LABEL_MAP[candidateStage]}»${
                  action.args.reason ? ` (${String(action.args.reason)})` : ''
                }`,
                timestamp: replyTime,
              });
            }
          } else if (action.name === 'updateLeadProfile') {
            if (Array.isArray(action.args.needs) && action.args.needs.length > 0) {
              updatedNeeds = Array.from(
                new Set([...updatedNeeds, ...action.args.needs.map(String)])
              );
            }
            if (Array.isArray(action.args.tags) && action.args.tags.length > 0) {
              updatedTags = Array.from(
                new Set([...updatedTags, ...action.args.tags.map(String)])
              );
            }
            if (
              Array.isArray(action.args.recommendedProducts) &&
              action.args.recommendedProducts.length > 0
            ) {
              updatedProducts = action.args.recommendedProducts.map(String);
            }
            if (typeof action.args.amount === 'number' && action.args.amount > 0) {
              updatedAmount = action.args.amount;
            }
            if (typeof action.args.segment === 'string' && action.args.segment.trim()) {
              updatedSegment = action.args.segment.trim();
            }
            if (typeof action.args.summary === 'string' && action.args.summary.trim()) {
              updatedSummary = action.args.summary.trim();
            }
            systemEvents.push({
              id: generateId('sys'),
              sender: 'system',
              text: `AI обновил профиль клиента в CRM · Сумма: ${formatRub(updatedAmount)}`,
              timestamp: replyTime,
            });
          } else if (action.name === 'escalateToHuman') {
            updatedEscalation = true;
            updatedEscalationReason = String(
              action.args.reason || 'Требуется подключение живого менеджера'
            );
            systemEvents.push({
              id: generateId('sys'),
              sender: 'system',
              text: `Триггер эскалации на человека: ${updatedEscalationReason}`,
              timestamp: replyTime,
            });
          }
        }

        onUpdateDeal(activeDeal.id, (d) => ({
          ...d,
          stage: updatedStage,
          needs: updatedNeeds,
          tags: updatedTags,
          recommendedProducts: updatedProducts,
          amount: updatedAmount,
          segment: updatedSegment,
          summary: updatedSummary,
          needsEscalation: updatedEscalation,
          escalationReason: updatedEscalationReason,
          updatedAt: `Сегодня, ${replyTime}`,
          messages: [
            ...d.messages,
            ...systemEvents,
            {
              id: generateId('msg'),
              sender: 'ai',
              text: res.replyText,
              timestamp: replyTime,
            },
          ],
        }));

        onAppendAiLog({
          id: generateId('log'),
          createdAt: formatNowDateTime(),
          agent: 'seller',
          model: res.model,
          dealId: activeDeal.id,
          clientName: activeDeal.clientName,
          question: text,
          answer: res.replyText,
          outputTokens: res.tokensUsed,
          status: 'none',
        });
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Ошибка ответа AI-продавца.');
      } finally {
        setSending(false);
      }
    }
  };

  const handleGenerateFollowup = async () => {
    if (!activeDeal || generatingFollowup) return;
    setGeneratingFollowup(true);
    setError(null);
    try {
      const res = await callAiFollowup({
        workspace: data.workspace,
        products: data.products,
        deal: activeDeal,
      });
      const now = formatNowTime();
      onUpdateDeal(activeDeal.id, (d) => ({
        ...d,
        updatedAt: `Сегодня, ${now}`,
        messages: [
          ...d.messages,
          {
            id: generateId('sys'),
            sender: 'system',
            text: 'AI сформировал контекстное follow-up сообщение для возврата клиента.',
            timestamp: now,
          },
          {
            id: generateId('msg'),
            sender: 'ai',
            text: res.message,
            timestamp: now,
          },
        ],
      }));
      onAppendAiLog({
        id: generateId('log'),
        createdAt: formatNowDateTime(),
        agent: 'seller',
        model: res.model,
        dealId: activeDeal.id,
        clientName: activeDeal.clientName,
        question: '[Follow-up возврат клиента]',
        answer: res.message,
        outputTokens: res.tokensUsed,
        status: 'none',
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Не удалось сгенерировать follow-up.');
    } finally {
      setGeneratingFollowup(false);
    }
  };

  const handleQuickQaAudit = async () => {
    if (!activeDeal || runningQa) return;
    setRunningQa(true);
    setError(null);
    try {
      const res = await callAiQaAudit({
        workspace: data.workspace,
        deal: activeDeal,
        knowledgeBase: data.knowledgeBase,
        products: data.products,
        checklist: data.qaChecklist,
      });
      onUpdateDeal(activeDeal.id, (d) => ({
        ...d,
        qaReport: res.qaReport as QAReport,
      }));
      onOpenQaReport(activeDeal.id);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Ошибка запуска аудита ОКК.');
    } finally {
      setRunningQa(false);
    }
  };

  return (
    <div className="grid grid-cols-1 xl:grid-cols-12 gap-4 h-[calc(100vh-116px)] min-h-[620px]">
      {/* LEFT COLUMN: Dialog List */}
      <div className="xl:col-span-3 bg-white border border-slate-200 rounded-xl flex flex-col overflow-hidden">
        <div className="p-3 border-b border-slate-100">
          <div className="grid grid-cols-2 gap-1 p-1 bg-slate-100 rounded-lg">
            {(
              [
                ['all', 'Все'],
                ['ai', 'Ведет AI'],
                ['escalation', 'Эскалация'],
                ['human', 'Менеджер'],
              ] as const
            ).map(([key, label]) => (
              <button
                key={key}
                type="button"
                onClick={() => setFilter(key)}
                className={`px-2 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                  filter === key
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {label}
              </button>
            ))}
          </div>
        </div>

        <div className="flex-1 overflow-y-auto divide-y divide-slate-100">
          {filteredDeals.length === 0 ? (
            <div className="p-6 text-center text-xs text-slate-400">
              Диалогов по этому фильтру нет.
            </div>
          ) : (
            filteredDeals.map((deal) => {
              const isSelected = activeDeal?.id === deal.id;
              const lastMsg = deal.messages[deal.messages.length - 1];
              return (
                <button
                  key={deal.id}
                  type="button"
                  onClick={() => onSelectDeal(deal.id)}
                  className={`w-full text-left px-3.5 py-3 transition-colors ${
                    isSelected ? 'bg-violet-50/70' : 'hover:bg-slate-50'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span
                      className={`text-sm truncate ${
                        isSelected ? 'font-bold text-violet-900' : 'font-semibold text-slate-900'
                      }`}
                    >
                      {deal.clientName}
                    </span>
                    <span className="text-[11px] text-slate-400 tabular-nums shrink-0">
                      {deal.messages.length}
                    </span>
                  </div>
                  <p className="text-xs text-slate-500 mt-1 line-clamp-1">
                    {lastMsg ? lastMsg.text : deal.summary}
                  </p>
                  <div className="flex items-center justify-between gap-2 mt-1.5 text-[11px]">
                    <span className="text-slate-400 truncate">
                      {STAGE_LABEL_MAP[deal.stage]} · {deal.channel === 'telegram' ? 'Telegram' : 'Web'}
                    </span>
                    <span
                      className={
                        deal.needsEscalation
                          ? 'text-rose-700 font-semibold shrink-0'
                          : deal.assignedTo === 'ai'
                          ? 'text-violet-700 shrink-0'
                          : 'text-slate-600 shrink-0'
                      }
                    >
                      {deal.needsEscalation
                        ? 'Нужен человек'
                        : deal.assignedTo === 'ai'
                        ? 'AI'
                        : 'Менеджер'}
                    </span>
                  </div>
                </button>
              );
            })
          )}
        </div>
      </div>

      {/* CENTER COLUMN: Interactive Telegram Simulator & Chat Window */}
      <div className="xl:col-span-6 bg-white border border-slate-200 rounded-xl flex flex-col overflow-hidden">
        {!activeDeal ? (
          <div className="flex-1 flex items-center justify-center text-sm text-slate-400">
            Выберите диалог слева
          </div>
        ) : (
          <>
            <div className="px-4 py-3 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3 bg-white">
              <div className="min-w-0">
                <div className="flex items-center gap-2">
                  <h2 className="text-sm font-bold text-slate-900 truncate">
                    {activeDeal.clientName}
                  </h2>
                  <span className="text-xs text-slate-400 whitespace-nowrap">
                    · {activeDeal.channel === 'telegram' ? 'Симулятор Telegram' : 'Веб-чат'}
                  </span>
                </div>
                <div className="text-xs text-slate-500 mt-0.5">
                  {activeDeal.assignedTo === 'ai' ? (
                    <span className="text-violet-700 font-medium">
                      Автоответ AI ({data.workspace.aiAgentName}) включен
                    </span>
                  ) : (
                    <span className="text-slate-700 font-medium">
                      Ручной режим · Диалог ведет {activeDeal.managerName || 'Менеджер'}
                    </span>
                  )}
                </div>
              </div>

              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={handleGenerateFollowup}
                  disabled={generatingFollowup || sending}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 disabled:opacity-50 rounded-lg transition-colors whitespace-nowrap"
                >
                  {generatingFollowup ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <Wand2 className="w-3.5 h-3.5" />
                  )}
                  <span>Follow-up</span>
                </button>

                {activeDeal.assignedTo === 'ai' ? (
                  <button
                    type="button"
                    onClick={handleTakeover}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-white bg-slate-900 hover:bg-slate-800 rounded-lg transition-colors whitespace-nowrap"
                  >
                    <UserCheck className="w-3.5 h-3.5" />
                    <span>Взять диалог на себя</span>
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={handleReturnToAi}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-white bg-violet-600 hover:bg-violet-700 rounded-lg transition-colors whitespace-nowrap"
                  >
                    <Bot className="w-3.5 h-3.5" />
                    <span>Вернуть AI</span>
                  </button>
                )}
              </div>
            </div>

            {activeDeal.needsEscalation && (
              <div className="px-4 py-2.5 bg-rose-50 border-b border-rose-200 flex items-center justify-between gap-3 text-xs text-rose-800">
                <div className="flex items-start gap-2">
                  <AlertTriangle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
                  <div>
                    <span className="font-semibold">Требуется человек: </span>
                    {activeDeal.escalationReason}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={handleTakeover}
                  className="px-2.5 py-1 text-xs font-semibold text-rose-800 bg-white border border-rose-300 hover:bg-rose-100 rounded-md whitespace-nowrap shrink-0"
                >
                  Перехватить
                </button>
              </div>
            )}

            <div className="flex-1 overflow-y-auto p-4 space-y-3 bg-[#F8F9FB]">
              {activeDeal.messages.map((msg) => {
                if (msg.sender === 'system') {
                  return (
                    <div key={msg.id} className="flex justify-center py-1">
                      <div className="text-[11px] text-slate-500 bg-white border border-slate-200 rounded-md px-3 py-1 text-center max-w-md">
                        {msg.text} · <span className="tabular-nums">{msg.timestamp}</span>
                      </div>
                    </div>
                  );
                }

                const isClient = msg.sender === 'client';
                return (
                  <div
                    key={msg.id}
                    className={`flex flex-col ${isClient ? 'items-start' : 'items-end'}`}
                  >
                    <div className="text-[11px] text-slate-400 mb-1 px-1">
                      {isClient
                        ? activeDeal.clientName
                        : msg.sender === 'ai'
                        ? `AI · ${data.workspace.aiAgentName}`
                        : activeDeal.managerName || 'Менеджер'}{' '}
                      · <span className="tabular-nums">{msg.timestamp}</span>
                    </div>
                    <div
                      className={`max-w-[85%] rounded-xl px-3.5 py-2.5 text-sm leading-relaxed whitespace-pre-wrap ${
                        isClient
                          ? 'bg-white border border-slate-200 text-slate-900'
                          : msg.sender === 'ai'
                          ? 'bg-violet-600 text-white'
                          : 'bg-slate-800 text-white'
                      }`}
                    >
                      {msg.text}
                    </div>
                  </div>
                );
              })}

              {sending && (
                <div className="flex flex-col items-end">
                  <div className="text-[11px] text-slate-400 mb-1 px-1">
                    AI · {data.workspace.aiAgentName} печатает...
                  </div>
                  <div className="bg-violet-50 border border-violet-200 text-violet-800 rounded-xl px-3.5 py-2.5 text-xs flex items-center gap-2">
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    <span>Сверяется с базой знаний и обновляет CRM...</span>
                  </div>
                </div>
              )}

              {error && (
                <div className="p-3 bg-rose-50 border border-rose-200 rounded-lg text-xs text-rose-800">
                  {error}
                </div>
              )}

              <div ref={chatEndRef} />
            </div>

            <div className="p-3.5 border-t border-slate-200 bg-white space-y-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="inline-flex items-center p-0.5 bg-slate-100 rounded-lg">
                  <button
                    type="button"
                    onClick={() => setComposerRole('client')}
                    className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                      composerRole === 'client'
                        ? 'bg-white text-slate-900 shadow-xs'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    Писать как клиент (Тест Telegram)
                  </button>
                  <button
                    type="button"
                    onClick={() => setComposerRole('manager')}
                    className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                      composerRole === 'manager'
                        ? 'bg-white text-slate-900 shadow-xs'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    Ответить как менеджер
                  </button>
                </div>

                {composerRole === 'client' && activeDeal.assignedTo === 'human' && (
                  <span className="text-[11px] text-amber-700">
                    Автоответ AI выключен — сообщение просто попадет в чат
                  </span>
                )}
              </div>

              {composerRole === 'client' && (
                <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
                  {quickClientScenarios.map((scenario, idx) => (
                    <button
                      key={idx}
                      type="button"
                      disabled={sending}
                      onClick={() => handleSendMessage(scenario, 'client')}
                      className="text-[11px] text-slate-600 hover:text-violet-700 bg-slate-50 hover:bg-violet-50 border border-slate-200 rounded-md px-2.5 py-1 whitespace-nowrap shrink-0 transition-colors"
                    >
                      {scenario}
                    </button>
                  ))}
                </div>
              )}

              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  handleSendMessage();
                }}
                className="flex items-center gap-2"
              >
                <input
                  type="text"
                  value={inputText}
                  onChange={(e) => setInputText(e.target.value)}
                  disabled={sending}
                  placeholder={
                    composerRole === 'client'
                      ? 'Напишите сообщение от лица клиента в Telegram...'
                      : 'Напишите ответ клиенту от лица менеджера...'
                  }
                  className="flex-1 px-3.5 py-2.5 text-sm bg-slate-50 border border-slate-200 rounded-lg text-slate-900 placeholder:text-slate-400 focus:outline-none focus:bg-white focus:border-violet-600"
                />
                <button
                  type="submit"
                  disabled={!inputText.trim() || sending}
                  className="inline-flex items-center gap-1.5 px-4 py-2.5 text-sm font-medium text-white bg-violet-600 hover:bg-violet-700 disabled:opacity-50 rounded-lg transition-colors whitespace-nowrap shrink-0"
                >
                  <Send className="w-4 h-4" />
                  <span>Отправить</span>
                </button>
              </form>
            </div>
          </>
        )}
      </div>

      {/* RIGHT COLUMN: Mini CRM Deal Card */}
      <div className="xl:col-span-3 bg-white border border-slate-200 rounded-xl flex flex-col overflow-hidden">
        {!activeDeal ? (
          <div className="p-5 text-xs text-slate-400">Нет выбранной сделки</div>
        ) : (
          <div className="p-4 overflow-y-auto space-y-5 flex-1">
            <div className="pb-4 border-b border-slate-100">
              <div className="text-xs font-semibold text-slate-500 mb-2">Карточка CRM</div>
              <label className="block text-[11px] text-slate-400 mb-1">Этап воронки</label>
              <select
                value={activeDeal.stage}
                onChange={(e) => {
                  const st = e.target.value as DealStage;
                  onUpdateDeal(activeDeal.id, (d) => ({
                    ...d,
                    stage: st,
                    updatedAt: `Сегодня, ${formatNowTime()}`,
                  }));
                }}
                className="w-full px-2.5 py-2 text-xs font-medium bg-slate-50 border border-slate-200 rounded-lg text-slate-900 focus:outline-none focus:border-violet-600"
              >
                {DEAL_STAGES.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.label}
                  </option>
                ))}
              </select>

              <div className="grid grid-cols-2 gap-3 mt-3">
                <div>
                  <div className="text-[11px] text-slate-400">Сумма сделки</div>
                  <div className="text-sm font-bold font-mono tabular-nums text-slate-900 mt-0.5">
                    {formatRub(activeDeal.amount)}
                  </div>
                </div>
                <div>
                  <div className="text-[11px] text-slate-400">Сегмент</div>
                  <div className="text-xs font-medium text-slate-800 mt-0.5">
                    {activeDeal.segment}
                  </div>
                </div>
              </div>
            </div>

            <div>
              <div className="text-xs font-semibold text-slate-500 mb-1.5">AI-саммари диалога</div>
              <p className="text-xs text-slate-700 leading-relaxed">{activeDeal.summary}</p>
            </div>

            <div>
              <div className="text-xs font-semibold text-slate-500 mb-1.5">Выявленные потребности</div>
              {activeDeal.needs.length === 0 ? (
                <div className="text-xs text-slate-400">Потребности пока не зафиксированы</div>
              ) : (
                <ul className="text-xs text-slate-700 space-y-1">
                  {activeDeal.needs.map((n, i) => (
                    <li key={i}>• {n}</li>
                  ))}
                </ul>
              )}
            </div>

            <div>
              <div className="text-xs font-semibold text-slate-500 mb-1.5">Подобранные продукты</div>
              {activeDeal.recommendedProducts.length === 0 ? (
                <div className="text-xs text-slate-400">Продукты пока не подобраны</div>
              ) : (
                <ul className="text-xs text-slate-800 font-medium space-y-1.5">
                  {activeDeal.recommendedProducts.map((p, i) => (
                    <li key={i} className="leading-snug">
                      • {p}
                    </li>
                  ))}
                </ul>
              )}
            </div>

            {activeDeal.tags.length > 0 && (
              <div>
                <div className="text-xs font-semibold text-slate-500 mb-1">Теги</div>
                <div className="text-xs text-slate-600">{activeDeal.tags.join(' · ')}</div>
              </div>
            )}

            <div className="pt-4 border-t border-slate-100 space-y-2.5">
              <div className="flex items-center justify-between text-xs">
                <span className="text-slate-500">Последняя оценка ОКК</span>
                <span className="font-mono tabular-nums font-semibold text-slate-900">
                  {activeDeal.qaReport ? `${activeDeal.qaReport.score} / 100` : 'Не проверен'}
                </span>
              </div>
              <button
                type="button"
                onClick={handleQuickQaAudit}
                disabled={runningQa}
                className="w-full inline-flex items-center justify-center gap-2 px-3 py-2 text-xs font-medium text-violet-700 bg-violet-50 hover:bg-violet-100 border border-violet-200 disabled:opacity-50 rounded-lg transition-colors"
              >
                {runningQa ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <CheckSquare className="w-3.5 h-3.5" />
                )}
                <span>{runningQa ? 'Проверяем диалог...' : 'Запустить аудит ОКК'}</span>
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
