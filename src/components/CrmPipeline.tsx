import React, { useMemo, useState } from 'react';
import { AlertTriangle, MessageSquare, Plus, X } from 'lucide-react';
import {
  DEAL_STAGES,
  Deal,
  DealStage,
  STAGE_LABEL_MAP,
  WorkspaceData,
} from '../types';
import { formatNowTime, formatRub, generateId } from '../utils/formatters';

interface CrmPipelineProps {
  data: WorkspaceData;
  searchQuery: string;
  onMoveDealStage: (dealId: string, newStage: DealStage) => void;
  onUpdateDeal: (dealId: string, updater: (d: Deal) => Deal) => void;
  onCreateDeal: (deal: Deal) => void;
  onOpenDialog: (dealId: string) => void;
}

export const CrmPipeline: React.FC<CrmPipelineProps> = ({
  data,
  searchQuery,
  onMoveDealStage,
  onUpdateDeal,
  onCreateDeal,
  onOpenDialog,
}) => {
  const [viewMode, setViewMode] = useState<'kanban' | 'table'>('kanban');
  const [sourceFilter, setSourceFilter] = useState<string>('all');
  const [segmentFilter, setSegmentFilter] = useState<string>('all');
  const [assigneeFilter, setAssigneeFilter] = useState<'all' | 'ai' | 'human' | 'escalation'>('all');
  const [selectedDealId, setSelectedDealId] = useState<string | null>(null);
  const [draggedDealId, setDraggedDealId] = useState<string | null>(null);
  const [dragOverStage, setDragOverStage] = useState<DealStage | null>(null);
  const [createOpen, setCreateOpen] = useState(false);
  const [noteInput, setNoteInput] = useState('');

  const [clientName, setClientName] = useState('');
  const [phone, setPhone] = useState('');
  const [channel, setChannel] = useState<'telegram' | 'web'>('telegram');
  const [segment, setSegment] = useState('Розница');
  const [amount, setAmount] = useState('5400');
  const [firstMessage, setFirstMessage] = useState('');

  const sources = useMemo(
    () => Array.from(new Set(data.deals.map((d) => d.source))).filter(Boolean),
    [data.deals]
  );
  const segments = useMemo(
    () => Array.from(new Set(data.deals.map((d) => d.segment))).filter(Boolean),
    [data.deals]
  );

  const filteredDeals = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return data.deals.filter((d) => {
      if (sourceFilter !== 'all' && d.source !== sourceFilter) return false;
      if (segmentFilter !== 'all' && d.segment !== segmentFilter) return false;
      if (assigneeFilter === 'ai' && d.assignedTo !== 'ai') return false;
      if (assigneeFilter === 'human' && d.assignedTo !== 'human') return false;
      if (assigneeFilter === 'escalation' && !d.needsEscalation) return false;
      if (q) {
        const hay = `${d.clientName} ${d.summary} ${d.segment} ${d.tags.join(' ')}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [data.deals, sourceFilter, segmentFilter, assigneeFilter, searchQuery]);

  const selectedDeal = useMemo(
    () => data.deals.find((d) => d.id === selectedDealId) || null,
    [data.deals, selectedDealId]
  );

  const handleCreateSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!clientName.trim()) return;
    const now = formatNowTime();
    const newDeal: Deal = {
      id: generateId('deal'),
      clientName: clientName.trim(),
      phone: phone.trim() || undefined,
      telegramHandle:
        channel === 'telegram'
          ? `@${clientName.trim().toLowerCase().replace(/[^a-zа-я0-9]/gi, '_').slice(0, 14)}`
          : undefined,
      source: channel === 'telegram' ? 'Telegram-бот' : 'Веб-чат сайта',
      channel,
      stage: 'new',
      assignedTo: 'ai',
      needsEscalation: false,
      amount: Number(amount) || 0,
      segment: segment.trim() || 'Розница',
      tags: ['Новый лид'],
      needs: [],
      recommendedProducts: [],
      summary: firstMessage.trim() || 'Новый входящий лид. Ожидает квалификации AI-продавцом.',
      updatedAt: `Сегодня, ${now}`,
      messages: firstMessage.trim()
        ? [{ id: generateId('msg'), sender: 'client', text: firstMessage.trim(), timestamp: now }]
        : [
            {
              id: generateId('msg'),
              sender: 'system',
              text: 'Создана новая сделка в CRM. Вы можете протестировать диалог от лица клиента.',
              timestamp: now,
            },
          ],
    };
    onCreateDeal(newDeal);
    setClientName('');
    setPhone('');
    setAmount('5400');
    setFirstMessage('');
    setCreateOpen(false);
    setSelectedDealId(newDeal.id);
  };

  const handleAddInternalNote = (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedDeal || !noteInput.trim()) return;
    const text = noteInput.trim();
    onUpdateDeal(selectedDeal.id, (d) => ({
      ...d,
      updatedAt: `Сегодня, ${formatNowTime()}`,
      messages: [
        ...d.messages,
        {
          id: generateId('msg'),
          sender: 'system',
          text: `Заметка менеджера: ${text}`,
          timestamp: formatNowTime(),
        },
      ],
    }));
    setNoteInput('');
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="flex flex-wrap items-center gap-3">
          <div className="inline-flex items-center p-1 bg-slate-100 rounded-lg border border-slate-200/60">
            <button
              type="button"
              onClick={() => setViewMode('table')}
              className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                viewMode === 'table'
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Таблица
            </button>
            <button
              type="button"
              onClick={() => setViewMode('kanban')}
              className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                viewMode === 'kanban'
                  ? 'bg-violet-600 text-white shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Канбан
            </button>
          </div>

          <select
            value={sourceFilter}
            onChange={(e) => setSourceFilter(e.target.value)}
            aria-label="Фильтр по источнику"
            className="px-3 py-1.5 text-xs bg-white border border-slate-200 rounded-lg text-slate-700 focus:outline-none focus:border-violet-500"
          >
            <option value="all">Источник: все</option>
            {sources.map((s) => (
              <option key={s} value={s}>
                {s}
              </option>
            ))}
          </select>

          <select
            value={segmentFilter}
            onChange={(e) => setSegmentFilter(e.target.value)}
            aria-label="Фильтр по сегменту"
            className="px-3 py-1.5 text-xs bg-white border border-slate-200 rounded-lg text-slate-700 focus:outline-none focus:border-violet-500"
          >
            <option value="all">Сегмент: все</option>
            {segments.map((s) => (
              <option key={s} value={s}>
                {s}
              </option>
            ))}
          </select>

          <div className="inline-flex items-center p-1 bg-slate-100 rounded-lg">
            {(
              [
                ['all', 'Все'],
                ['ai', 'AI'],
                ['human', 'Менеджер'],
                ['escalation', 'Эскалация'],
              ] as const
            ).map(([val, label]) => (
              <button
                key={val}
                type="button"
                onClick={() => setAssigneeFilter(val)}
                className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                  assigneeFilter === val
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {label}
              </button>
            ))}
          </div>
        </div>

        <button
          type="button"
          onClick={() => setCreateOpen(true)}
          className="inline-flex items-center justify-center gap-1.5 px-4 py-2 text-xs font-medium text-white bg-violet-600 hover:bg-violet-700 rounded-lg transition-colors whitespace-nowrap shrink-0"
        >
          <Plus className="w-4 h-4" />
          <span>Новая сделка</span>
        </button>
      </div>

      {viewMode === 'kanban' ? (
        <div className="overflow-x-auto pb-4 -mx-1 px-1">
          <div className="flex gap-3.5 min-w-max items-start">
            {DEAL_STAGES.map((stage) => {
              const stageDeals = filteredDeals.filter((d) => d.stage === stage.id);
              const stageSum = stageDeals.reduce((sum, d) => sum + d.amount, 0);
              const isOver = dragOverStage === stage.id;

              return (
                <div
                  key={stage.id}
                  onDragOver={(e) => {
                    e.preventDefault();
                    setDragOverStage(stage.id);
                  }}
                  onDragLeave={() => setDragOverStage(null)}
                  onDrop={(e) => {
                    e.preventDefault();
                    if (draggedDealId) {
                      onMoveDealStage(draggedDealId, stage.id);
                    }
                    setDraggedDealId(null);
                    setDragOverStage(null);
                  }}
                  className={`w-[268px] shrink-0 rounded-xl bg-slate-100/80 border transition-colors ${
                    isOver ? 'border-violet-500 bg-violet-50/40' : 'border-slate-200/70'
                  }`}
                >
                  <div
                    className={`${stage.headerBg} ${stage.headerText} px-3.5 py-2.5 rounded-t-[11px] flex items-center justify-between gap-2`}
                  >
                    <span className="text-xs font-semibold truncate">{stage.label}</span>
                    <span className="text-xs font-mono tabular-nums opacity-90 shrink-0">
                      {stageDeals.length}
                    </span>
                  </div>
                  <div className="px-3.5 py-1.5 text-[11px] text-slate-500 border-b border-slate-200/70 font-mono tabular-nums">
                    Сумма: {formatRub(stageSum)}
                  </div>

                  <div className="p-2.5 space-y-2.5 min-h-[140px]">
                    {stageDeals.length === 0 ? (
                      <div className="py-8 text-center text-xs text-slate-400">Нет сделок</div>
                    ) : (
                      stageDeals.map((deal) => (
                        <div
                          key={deal.id}
                          draggable
                          onDragStart={() => setDraggedDealId(deal.id)}
                          onDragEnd={() => {
                            setDraggedDealId(null);
                            setDragOverStage(null);
                          }}
                          onClick={() => setSelectedDealId(deal.id)}
                          className="bg-white border border-slate-200/90 hover:border-violet-300 rounded-lg p-3.5 cursor-pointer transition-colors"
                        >
                          <div className="flex items-start justify-between gap-2">
                            <div className="text-sm font-semibold text-slate-900 leading-snug">
                              {deal.clientName}
                            </div>
                            {deal.needsEscalation && (
                              <AlertTriangle
                                className="w-4 h-4 text-rose-600 shrink-0 mt-0.5"
                                aria-label="Требует человека"
                              />
                            )}
                          </div>

                          <div className="text-xs text-slate-500 mt-1">
                            {deal.source} · {deal.segment}
                          </div>

                          <p className="text-xs text-slate-600 mt-2 line-clamp-2 leading-relaxed">
                            {deal.summary}
                          </p>

                          <div className="mt-3 pt-2.5 border-t border-slate-100 flex items-center justify-between gap-2 text-xs">
                            <span className="font-mono tabular-nums font-semibold text-slate-900">
                              {formatRub(deal.amount)}
                            </span>
                            <span
                              className={
                                deal.needsEscalation
                                  ? 'text-rose-700 font-semibold'
                                  : deal.assignedTo === 'ai'
                                  ? 'text-violet-700 font-medium'
                                  : 'text-slate-600'
                              }
                            >
                              {deal.needsEscalation
                                ? 'Эскалация'
                                : deal.assignedTo === 'ai'
                                ? `AI · ${data.workspace.aiAgentName}`
                                : deal.managerName || 'Менеджер'}
                            </span>
                          </div>
                        </div>
                      ))
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      ) : (
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50/70 text-xs font-semibold text-slate-600">
                  <th className="py-3 px-4">Клиент</th>
                  <th className="py-3 px-4">Этап воронки</th>
                  <th className="py-3 px-4">Ответственный</th>
                  <th className="py-3 px-4">Сегмент · Источник</th>
                  <th className="py-3 px-4 text-right">Сумма</th>
                  <th className="py-3 px-4 text-right">ОКК</th>
                  <th className="py-3 px-4 text-right">Действия</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-sm">
                {filteredDeals.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="py-10 text-center text-sm text-slate-400">
                      По выбранным фильтрам сделок не найдено.
                    </td>
                  </tr>
                ) : (
                  filteredDeals.map((deal) => (
                    <tr
                      key={deal.id}
                      onClick={() => setSelectedDealId(deal.id)}
                      className="hover:bg-slate-50 cursor-pointer transition-colors"
                    >
                      <td className="py-3 px-4">
                        <div className="font-medium text-slate-900">{deal.clientName}</div>
                        <div className="text-xs text-slate-500 mt-0.5 line-clamp-1 max-w-xs">
                          {deal.summary}
                        </div>
                      </td>
                      <td className="py-3 px-4 text-xs font-medium text-slate-700 whitespace-nowrap">
                        {STAGE_LABEL_MAP[deal.stage]}
                      </td>
                      <td className="py-3 px-4 text-xs whitespace-nowrap">
                        {deal.needsEscalation ? (
                          <span className="text-rose-700 font-semibold">Требует человека</span>
                        ) : deal.assignedTo === 'ai' ? (
                          <span className="text-violet-700 font-medium">
                            AI ({data.workspace.aiAgentName})
                          </span>
                        ) : (
                          <span className="text-slate-700">{deal.managerName || 'Менеджер'}</span>
                        )}
                      </td>
                      <td className="py-3 px-4 text-xs text-slate-500 whitespace-nowrap">
                        {deal.segment} · {deal.source}
                      </td>
                      <td className="py-3 px-4 text-right font-mono tabular-nums text-xs font-semibold text-slate-900 whitespace-nowrap">
                        {formatRub(deal.amount)}
                      </td>
                      <td className="py-3 px-4 text-right font-mono tabular-nums text-xs whitespace-nowrap">
                        {deal.qaReport ? (
                          <span
                            className={
                              deal.qaReport.score >= 85
                                ? 'text-emerald-700 font-semibold'
                                : deal.qaReport.score >= 65
                                ? 'text-amber-700 font-semibold'
                                : 'text-rose-700 font-semibold'
                            }
                          >
                            {deal.qaReport.score}/100
                          </span>
                        ) : (
                          <span className="text-slate-400">—</span>
                        )}
                      </td>
                      <td className="py-3 px-4 text-right whitespace-nowrap">
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            onOpenDialog(deal.id);
                          }}
                          className="text-xs font-medium text-violet-700 hover:text-violet-900"
                        >
                          Открыть чат
                        </button>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {selectedDeal && (
        <div className="fixed inset-0 z-50 flex justify-end bg-slate-900/35">
          <div className="w-full max-w-2xl bg-[#F8F9FB] h-full overflow-y-auto shadow-2xl border-l border-slate-200 flex flex-col">
            <div className="bg-white border-b border-slate-200 px-6 py-4 flex items-center justify-between gap-4 sticky top-0 z-10">
              <div className="min-w-0">
                <div className="text-xs text-slate-400">Клиенты / Карточка сделки</div>
                <h2 className="text-lg font-bold text-slate-900 truncate mt-0.5">
                  {selectedDeal.clientName}
                </h2>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => {
                    onOpenDialog(selectedDeal.id);
                    setSelectedDealId(null);
                  }}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-white bg-violet-600 hover:bg-violet-700 rounded-lg transition-colors whitespace-nowrap"
                >
                  <MessageSquare className="w-3.5 h-3.5" />
                  <span>Перейти в диалог</span>
                </button>
                <button
                  type="button"
                  onClick={() => setSelectedDealId(null)}
                  className="p-2 text-slate-400 hover:text-slate-700 rounded-lg"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>
            </div>

            <div className="p-6 grid grid-cols-1 md:grid-cols-2 gap-5">
              <div className="space-y-5">
                <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-3.5">
                  <div className="text-xs font-semibold text-slate-500">О клиенте и сделке</div>
                  <div>
                    <div className="text-xs text-slate-400">Этап воронки</div>
                    <select
                      value={selectedDeal.stage}
                      onChange={(e) =>
                        onMoveDealStage(selectedDeal.id, e.target.value as DealStage)
                      }
                      className="mt-1 w-full px-3 py-2 text-xs font-medium bg-slate-50 border border-slate-200 rounded-lg text-slate-900 focus:outline-none focus:border-violet-600"
                    >
                      {DEAL_STAGES.map((st) => (
                        <option key={st.id} value={st.id}>
                          {st.label}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div className="grid grid-cols-2 gap-3 pt-1">
                    <div>
                      <div className="text-xs text-slate-400">Сумма</div>
                      <div className="text-sm font-bold font-mono tabular-nums text-slate-900 mt-0.5">
                        {formatRub(selectedDeal.amount)}
                      </div>
                    </div>
                    <div>
                      <div className="text-xs text-slate-400">Сегмент</div>
                      <div className="text-sm font-medium text-slate-900 mt-0.5">
                        {selectedDeal.segment}
                      </div>
                    </div>
                  </div>
                  <div>
                    <div className="text-xs text-slate-400">Ответственный</div>
                    <div className="text-sm font-medium text-slate-900 mt-0.5">
                      {selectedDeal.assignedTo === 'ai'
                        ? `AI-продавец (${data.workspace.aiAgentName})`
                        : selectedDeal.managerName || 'Живой менеджер'}
                    </div>
                  </div>
                  {selectedDeal.needsEscalation && (
                    <div className="p-3 bg-rose-50 border border-rose-200 rounded-lg text-xs text-rose-800">
                      <span className="font-semibold">Эскалация: </span>
                      {selectedDeal.escalationReason}
                    </div>
                  )}
                </div>

                <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-2.5">
                  <div className="text-xs font-semibold text-slate-500">Контакты и теги</div>
                  <div className="text-sm text-slate-800 font-mono tabular-nums">
                    {selectedDeal.phone || 'Телефон не указан'}
                  </div>
                  <div className="text-xs text-slate-500">
                    Канал: {selectedDeal.channel === 'telegram' ? 'Telegram' : 'Веб-чат'}{' '}
                    {selectedDeal.telegramHandle ? `· ${selectedDeal.telegramHandle}` : ''}
                  </div>
                  {selectedDeal.tags.length > 0 && (
                    <div className="text-xs text-slate-600 pt-1">
                      Теги: {selectedDeal.tags.join(' · ')}
                    </div>
                  )}
                </div>
              </div>

              <div className="space-y-5">
                <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-3">
                  <div className="text-xs font-semibold text-slate-500">AI-саммари и подбор</div>
                  <p className="text-sm text-slate-800 leading-relaxed">{selectedDeal.summary}</p>
                  {selectedDeal.needs.length > 0 && (
                    <div className="pt-2 border-t border-slate-100">
                      <div className="text-xs text-slate-400 mb-1">Выявленные потребности</div>
                      <ul className="text-xs text-slate-700 space-y-1 list-disc list-inside">
                        {selectedDeal.needs.map((n, i) => (
                          <li key={i}>{n}</li>
                        ))}
                      </ul>
                    </div>
                  )}
                  {selectedDeal.recommendedProducts.length > 0 && (
                    <div className="pt-2 border-t border-slate-100">
                      <div className="text-xs text-slate-400 mb-1">Подобранные продукты</div>
                      <ul className="text-xs text-slate-800 font-medium space-y-1">
                        {selectedDeal.recommendedProducts.map((p, i) => (
                          <li key={i}>• {p}</li>
                        ))}
                      </ul>
                    </div>
                  )}
                </div>

                <div className="bg-white border border-slate-200 rounded-xl p-5">
                  <div className="text-xs font-semibold text-slate-500 mb-2">
                    Добавить внутренний комментарий
                  </div>
                  <form onSubmit={handleAddInternalNote} className="space-y-2.5">
                    <textarea
                      rows={3}
                      value={noteInput}
                      onChange={(e) => setNoteInput(e.target.value)}
                      placeholder="Оставьте заметку по сделке..."
                      className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg focus:outline-none focus:border-violet-600 resize-none"
                    />
                    <button
                      type="submit"
                      disabled={!noteInput.trim()}
                      className="px-3.5 py-1.5 text-xs font-medium text-white bg-violet-600 hover:bg-violet-700 disabled:opacity-50 rounded-lg transition-colors"
                    >
                      Добавить
                    </button>
                  </form>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {createOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 p-4">
          <div className="bg-white border border-slate-200 rounded-xl shadow-xl w-full max-w-md p-6">
            <div className="flex items-center justify-between mb-4">
              <h3 className="text-base font-bold text-slate-900">Новая сделка в CRM</h3>
              <button
                type="button"
                onClick={() => setCreateOpen(false)}
                className="p-1 text-slate-400 hover:text-slate-600 rounded-lg"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={handleCreateSubmit} className="space-y-3.5">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Имя клиента</label>
                <input
                  type="text"
                  required
                  value={clientName}
                  onChange={(e) => setClientName(e.target.value)}
                  placeholder="Например: Ирина Смирнова"
                  className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:border-violet-600"
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Телефон</label>
                  <input
                    type="text"
                    value={phone}
                    onChange={(e) => setPhone(e.target.value)}
                    placeholder="+7 (999) 000-00-00"
                    className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:border-violet-600"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Канал</label>
                  <select
                    value={channel}
                    onChange={(e) => setChannel(e.target.value as 'telegram' | 'web')}
                    className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:border-violet-600"
                  >
                    <option value="telegram">Telegram</option>
                    <option value="web">Веб-чат</option>
                  </select>
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Сегмент</label>
                  <input
                    type="text"
                    value={segment}
                    onChange={(e) => setSegment(e.target.value)}
                    className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:border-violet-600"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Ожидаемая сумма (₽)
                  </label>
                  <input
                    type="number"
                    value={amount}
                    onChange={(e) => setAmount(e.target.value)}
                    className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:border-violet-600 font-mono"
                  />
                </div>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Первое сообщение клиента (опционально)
                </label>
                <textarea
                  rows={2}
                  value={firstMessage}
                  onChange={(e) => setFirstMessage(e.target.value)}
                  placeholder="Здравствуйте, подскажите, что подойдет для первого раза?"
                  className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:border-violet-600 resize-none"
                />
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setCreateOpen(false)}
                  className="px-4 py-2 text-sm font-medium text-slate-600 hover:text-slate-900 rounded-lg"
                >
                  Отмена
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 text-sm font-medium text-white bg-violet-600 hover:bg-violet-700 rounded-lg transition-colors"
                >
                  Создать сделку
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
