import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  Loader2,
  Play,
  Sliders,
  X,
} from 'lucide-react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  Deal,
  QAChecklistItem,
  QAReport,
  STAGE_LABEL_MAP,
  WorkspaceData,
} from '../types';
import { callAiQaAudit } from '../services/aiClient';
import { formatShortDate, getScoreTone } from '../utils/formatters';

interface QualityAuditViewProps {
  data: WorkspaceData;
  initialDealId: string | null;
  onSaveQaReport: (dealId: string, report: QAReport, tokensUsed: number, model: string) => void;
  onUpdateChecklist: (checklist: QAChecklistItem[]) => void;
  onOpenDialog: (dealId: string) => void;
}

export const QualityAuditView: React.FC<QualityAuditViewProps> = ({
  data,
  initialDealId,
  onSaveQaReport,
  onUpdateChecklist,
  onOpenDialog,
}) => {
  const [roleFilter, setRoleFilter] = useState<'all' | 'human' | 'ai'>('all');
  const [selectedDealId, setSelectedDealId] = useState<string>(
    initialDealId ||
      data.deals.find((d) => d.qaReport)?.id ||
      data.deals[0]?.id ||
      ''
  );
  const [auditingId, setAuditingId] = useState<string | null>(null);
  const [checklistOpen, setChecklistOpen] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const getRoleOfDeal = (d: Deal): 'human' | 'ai' =>
    d.messages.some((m) => m.sender === 'manager') ? 'human' : 'ai';

  const filteredDeals = useMemo(() => {
    return data.deals.filter((d) => {
      const role = getRoleOfDeal(d);
      if (roleFilter !== 'all' && role !== roleFilter) return false;
      return true;
    });
  }, [data.deals, roleFilter]);

  const selectedDeal = useMemo(
    () => data.deals.find((d) => d.id === selectedDealId) || filteredDeals[0] || null,
    [data.deals, filteredDeals, selectedDealId]
  );

  const stats = useMemo(() => {
    const audited = data.deals.filter((d) => d.qaReport);
    const aiAudited = audited.filter((d) => d.qaReport!.evaluatedRole === 'ai');
    const humanAudited = audited.filter((d) => d.qaReport!.evaluatedRole === 'human');
    const avg = (arr: Deal[]) =>
      arr.length > 0
        ? Math.round(arr.reduce((s, d) => s + (d.qaReport?.score ?? 0), 0) / arr.length)
        : null;
    return {
      auditedCount: audited.length,
      totalCount: data.deals.length,
      avgAll: avg(audited),
      avgAi: avg(aiAudited),
      avgHuman: avg(humanAudited),
    };
  }, [data.deals]);

  const handleRunAudit = async (deal: Deal) => {
    setAuditingId(deal.id);
    setSelectedDealId(deal.id);
    setError(null);
    try {
      const res = await callAiQaAudit({
        workspace: data.workspace,
        deal,
        knowledgeBase: data.knowledgeBase,
        products: data.products,
        checklist: data.qaChecklist,
      });
      onSaveQaReport(deal.id, res.qaReport, res.tokensUsed, res.model);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Не удалось выполнить аудит диалога.');
    } finally {
      setAuditingId(null);
    }
  };

  const toggleChecklistItem = (id: string) => {
    onUpdateChecklist(
      data.qaChecklist.map((c) => (c.id === id ? { ...c, enabled: !c.enabled } : c))
    );
  };

  const updateChecklistDescription = (id: string, description: string) => {
    onUpdateChecklist(
      data.qaChecklist.map((c) => (c.id === id ? { ...c, description } : c))
    );
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-bold text-slate-900">AI-Контроль качества (ОКК)</h1>
          <p className="text-sm text-slate-500 mt-0.5">
            Единый аудит переписок живых менеджеров и AI-продавцов по стандартам компании
          </p>
        </div>

        <button
          type="button"
          onClick={() => setChecklistOpen(true)}
          className="inline-flex items-center justify-center gap-2 px-3.5 py-2 text-xs font-medium text-slate-700 bg-white hover:bg-slate-50 border border-slate-200 rounded-lg transition-colors whitespace-nowrap shrink-0"
        >
          <Sliders className="w-3.5 h-3.5" />
          <span>Чек-лист стандартов ({data.qaChecklist.filter((c) => c.enabled).length})</span>
        </button>
      </div>

      {/* Summary Metrics */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <div className="text-xs font-medium text-slate-500">Проверено диалогов</div>
          <div className="text-2xl font-bold text-slate-900 mt-1.5 font-mono tabular-nums">
            {stats.auditedCount}{' '}
            <span className="text-sm font-normal text-slate-400">/ {stats.totalCount}</span>
          </div>
          <div className="text-xs text-slate-500 mt-1">
            Средний балл отдела:{' '}
            <span className="font-mono font-semibold text-slate-800">
              {stats.avgAll !== null ? `${stats.avgAll} / 100` : '—'}
            </span>
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <div className="text-xs font-medium text-slate-500">Средний балл AI-продавцов</div>
          <div className="text-2xl font-bold text-violet-700 mt-1.5 font-mono tabular-nums">
            {stats.avgAi !== null ? `${stats.avgAi} / 100` : '—'}
          </div>
          <div className="text-xs text-slate-500 mt-1">
            Агент «{data.workspace.aiAgentName}» · По базе знаний
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <div className="text-xs font-medium text-slate-500">Средний балл живых менеджеров</div>
          <div className="text-2xl font-bold text-slate-900 mt-1.5 font-mono tabular-nums">
            {stats.avgHuman !== null ? `${stats.avgHuman} / 100` : '—'}
          </div>
          <div className="text-xs text-slate-500 mt-1">
            Выберите диалог менеджера ниже для мгновенной проверки
          </div>
        </div>
      </div>

      {error && (
        <div className="p-4 bg-rose-50 border border-rose-200 rounded-xl text-sm text-rose-800 flex items-start gap-2.5">
          <AlertTriangle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
          <span>{error}</span>
        </div>
      )}

      {/* Main Split: Left Dialogs Table + Right Detailed QA Breakdown */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
        {/* Left List */}
        <div className="xl:col-span-5 bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="p-3.5 border-b border-slate-100 flex items-center justify-between gap-2">
            <div className="inline-flex items-center p-1 bg-slate-100 rounded-lg">
              {(
                [
                  ['all', 'Все'],
                  ['human', 'Менеджеры'],
                  ['ai', 'AI-продавцы'],
                ] as const
              ).map(([val, label]) => (
                <button
                  key={val}
                  type="button"
                  onClick={() => setRoleFilter(val)}
                  className={`px-3 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                    roleFilter === val
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
            <span className="text-xs text-slate-400 tabular-nums">{filteredDeals.length} диалогов</span>
          </div>

          <div className="divide-y divide-slate-100 max-h-[640px] overflow-y-auto">
            {filteredDeals.map((deal) => {
              const role = getRoleOfDeal(deal);
              const isSelected = selectedDeal?.id === deal.id;
              const score = deal.qaReport?.score;
              const tone = score !== undefined ? getScoreTone(score) : null;
              const isBusy = auditingId === deal.id;

              return (
                <div
                  key={deal.id}
                  onClick={() => setSelectedDealId(deal.id)}
                  className={`p-4 cursor-pointer transition-colors ${
                    isSelected ? 'bg-violet-50/60' : 'hover:bg-slate-50'
                  }`}
                >
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <div className="text-sm font-semibold text-slate-900 truncate">
                        {deal.clientName}
                      </div>
                      <div className="text-xs text-slate-500 mt-0.5">
                        {role === 'human'
                          ? `Менеджер: ${deal.managerName || 'Отдел продаж'}`
                          : `AI: ${data.workspace.aiAgentName}`}{' '}
                        · {STAGE_LABEL_MAP[deal.stage]}
                      </div>
                    </div>

                    <div className="text-right shrink-0">
                      {score !== undefined && tone ? (
                        <div className={`text-sm font-bold font-mono tabular-nums ${tone.textClass}`}>
                          {score} / 100
                        </div>
                      ) : (
                        <div className="text-xs text-slate-400">Не оценен</div>
                      )}
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={(e) => {
                          e.stopPropagation();
                          handleRunAudit(deal);
                        }}
                        className="mt-1 inline-flex items-center gap-1 text-xs font-medium text-violet-700 hover:text-violet-900 disabled:opacity-50 whitespace-nowrap"
                      >
                        {isBusy ? (
                          <Loader2 className="w-3 h-3 animate-spin" />
                        ) : (
                          <Play className="w-3 h-3" />
                        )}
                        <span>{score !== undefined ? 'Перепроверить' : 'Проверить'}</span>
                      </button>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        {/* Right Detailed Breakdown */}
        <div className="xl:col-span-7 bg-white border border-slate-200 rounded-xl p-6">
          {!selectedDeal ? (
            <div className="py-16 text-center text-sm text-slate-400">
              Выберите диалог слева для просмотра отчета ОКК
            </div>
          ) : (
            <div className="space-y-6">
              <div className="flex flex-wrap items-start justify-between gap-4 pb-5 border-b border-slate-100">
                <div>
                  <div className="text-xs text-slate-400">
                    Аудит диалога ·{' '}
                    {getRoleOfDeal(selectedDeal) === 'human'
                      ? `Живой менеджер (${selectedDeal.managerName || 'Отдел продаж'})`
                      : `AI-продавец (${data.workspace.aiAgentName})`}
                  </div>
                  <h2 className="text-lg font-bold text-slate-900 mt-0.5">
                    {selectedDeal.clientName}
                  </h2>
                </div>

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => onOpenDialog(selectedDeal.id)}
                    className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg transition-colors whitespace-nowrap"
                  >
                    <span>Открыть переписку</span>
                    <ArrowRight className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    disabled={auditingId === selectedDeal.id}
                    onClick={() => handleRunAudit(selectedDeal)}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-white bg-violet-600 hover:bg-violet-700 disabled:opacity-60 rounded-lg transition-colors whitespace-nowrap"
                  >
                    {auditingId === selectedDeal.id ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <Play className="w-3.5 h-3.5" />
                    )}
                    <span>
                      {auditingId === selectedDeal.id ? 'Аудит Gemini...' : 'Запустить AI-ОКК'}
                    </span>
                  </button>
                </div>
              </div>

              {auditingId === selectedDeal.id ? (
                <div className="py-12 space-y-4">
                  <div className="h-5 w-1/3 bg-slate-100 rounded animate-pulse" />
                  <div className="h-4 w-3/4 bg-slate-100 rounded animate-pulse" />
                  <div className="h-40 bg-slate-50 border border-slate-100 rounded-lg animate-pulse" />
                </div>
              ) : !selectedDeal.qaReport ? (
                <div className="py-12 text-center max-w-md mx-auto">
                  <CheckCircle2 className="w-9 h-9 text-slate-300 mx-auto mb-3" />
                  <h3 className="text-sm font-semibold text-slate-900">
                    Диалог еще не проходил проверку ОКК
                  </h3>
                  <p className="text-xs text-slate-500 mt-1.5 leading-relaxed">
                    Нажмите «Запустить AI-ОКК», чтобы Gemini оценил переписку по 5 критериям
                    стандартов, проверил факты по Базе Знаний и выделил ошибки с точными цитатами.
                  </p>
                </div>
              ) : (
                <>
                  {/* Score Banner */}
                  {(() => {
                    const qa = selectedDeal.qaReport!;
                    const tone = getScoreTone(qa.score);
                    return (
                      <>
                        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 bg-slate-50 border border-slate-200/80 rounded-xl p-4">
                          <div>
                            <div className="text-xs text-slate-500">
                              Итоговый балл ОКК · Проверено {formatShortDate(qa.evaluatedAt)}
                            </div>
                            <div className="flex items-baseline gap-2.5 mt-1">
                              <span
                                className={`text-3xl font-bold font-mono tabular-nums ${tone.textClass}`}
                              >
                                {qa.score}
                              </span>
                              <span className="text-sm text-slate-400 font-mono">/ 100</span>
                              <span className={`text-xs font-semibold ${tone.textClass}`}>
                                · {tone.label}
                              </span>
                            </div>
                          </div>
                          {qa.summary && (
                            <p className="text-xs text-slate-700 leading-relaxed max-w-md">
                              {qa.summary}
                            </p>
                          )}
                        </div>

                        {/* Criteria Bar Chart */}
                        <div>
                          <h3 className="text-sm font-bold text-slate-900 mb-3">
                            Оценка по критериям чек-листа
                          </h3>
                          <div className="h-[210px] w-full">
                            <ResponsiveContainer width="100%" height="100%">
                              <BarChart
                                data={qa.criteria}
                                layout="vertical"
                                margin={{ top: 0, right: 20, left: 0, bottom: 0 }}
                              >
                                <CartesianGrid strokeDasharray="3 3" stroke="#E5E7EB" horizontal={false} />
                                <XAxis
                                  type="number"
                                  domain={[0, 100]}
                                  tick={{ fill: '#6B7280', fontSize: 11 }}
                                />
                                <YAxis
                                  type="category"
                                  dataKey="name"
                                  width={190}
                                  tick={{ fill: '#374151', fontSize: 11 }}
                                />
                                <Tooltip
                                  formatter={(val: unknown) => [`${val} / 100`, 'Оценка']}
                                  contentStyle={{
                                    backgroundColor: '#FFFFFF',
                                    borderColor: '#E5E7EB',
                                    borderRadius: '8px',
                                    fontSize: '12px',
                                  }}
                                />
                                <Bar dataKey="score" radius={[0, 4, 4, 0]} barSize={18}>
                                  {qa.criteria.map((c, idx) => (
                                    <Cell key={idx} fill={getScoreTone(c.score).barColor} />
                                  ))}
                                </Bar>
                              </BarChart>
                            </ResponsiveContainer>
                          </div>

                          <div className="mt-3 divide-y divide-slate-100 border-t border-slate-100">
                            {qa.criteria.map((c, idx) => (
                              <div key={idx} className="py-2.5 flex items-start justify-between gap-4">
                                <div>
                                  <div className="text-xs font-semibold text-slate-800">{c.name}</div>
                                  <div className="text-xs text-slate-500 mt-0.5">{c.comment}</div>
                                </div>
                                <span
                                  className={`text-xs font-mono tabular-nums font-bold shrink-0 ${
                                    getScoreTone(c.score).textClass
                                  }`}
                                >
                                  {c.score}
                                </span>
                              </div>
                            ))}
                          </div>
                        </div>

                        {/* Mistakes with Quotes & Better Alternatives */}
                        <div className="pt-4 border-t border-slate-100">
                          <h3 className="text-sm font-bold text-slate-900 mb-3">
                            Критические ошибки и альтернативные формулировки ({qa.mistakes.length})
                          </h3>
                          {qa.mistakes.length === 0 ? (
                            <p className="text-xs text-emerald-700 bg-emerald-50 border border-emerald-200 rounded-lg p-3.5">
                              Критических нарушений стандартов и Tone of Voice не обнаружено.
                            </p>
                          ) : (
                            <div className="space-y-3.5">
                              {qa.mistakes.map((m, idx) => (
                                <div
                                  key={idx}
                                  className="border border-slate-200 rounded-lg p-4 space-y-2.5 bg-slate-50/40"
                                >
                                  <div className="text-xs text-rose-700 font-semibold">
                                    Цитата из диалога:
                                  </div>
                                  <blockquote className="text-xs text-slate-800 italic bg-white border border-slate-200 rounded-md p-2.5">
                                    «{m.quote}»
                                  </blockquote>
                                  <div className="text-xs text-slate-700">
                                    <span className="font-semibold text-slate-900">Проблема: </span>
                                    {m.issue}
                                  </div>
                                  <div className="text-xs text-emerald-900 bg-emerald-50/70 border border-emerald-200/80 rounded-md p-3 leading-relaxed">
                                    <span className="font-semibold text-emerald-800 block mb-1">
                                      Как стоило ответить:
                                    </span>
                                    {m.betterAlternative}
                                  </div>
                                </div>
                              ))}
                            </div>
                          )}
                        </div>

                        {/* Growth Points */}
                        {qa.growthPoints.length > 0 && (
                          <div className="pt-4 border-t border-slate-100">
                            <h3 className="text-sm font-bold text-slate-900 mb-2">Точки роста</h3>
                            <ul className="space-y-1.5 text-xs text-slate-700 list-disc list-inside">
                              {qa.growthPoints.map((pt, idx) => (
                                <li key={idx} className="leading-relaxed">
                                  {pt}
                                </li>
                              ))}
                            </ul>
                          </div>
                        )}
                      </>
                    );
                  })()}
                </>
              )}
            </div>
          )}
        </div>
      </div>

      {/* Customizable QA Checklist Modal */}
      {checklistOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 p-4">
          <div className="bg-white border border-slate-200 rounded-xl shadow-xl w-full max-w-xl p-6 max-h-[85vh] overflow-y-auto">
            <div className="flex items-center justify-between mb-4">
              <div>
                <h3 className="text-base font-bold text-slate-900">
                  Настройка чек-листа стандартов ОКК
                </h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  Эти критерии передаются в AI-ОКК при проверке менеджеров и AI-продавца
                </p>
              </div>
              <button
                type="button"
                onClick={() => setChecklistOpen(false)}
                className="p-1 text-slate-400 hover:text-slate-600 rounded-lg"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="space-y-3.5">
              {data.qaChecklist.map((item) => (
                <div key={item.id} className="p-3.5 border border-slate-200 rounded-lg space-y-2">
                  <div className="flex items-center justify-between gap-3">
                    <label className="flex items-center gap-2 text-sm font-semibold text-slate-900 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={item.enabled}
                        onChange={() => toggleChecklistItem(item.id)}
                        className="accent-violet-600 w-4 h-4 rounded"
                      />
                      <span>{item.name}</span>
                    </label>
                    <span className="text-xs font-mono tabular-nums text-slate-500">
                      Вес: {item.weight}%
                    </span>
                  </div>
                  <textarea
                    rows={2}
                    value={item.description}
                    onChange={(e) => updateChecklistDescription(item.id, e.target.value)}
                    className="w-full px-3 py-1.5 text-xs border border-slate-200 rounded-md focus:outline-none focus:border-violet-600 resize-none"
                  />
                </div>
              ))}
            </div>

            <div className="flex justify-end mt-5">
              <button
                type="button"
                onClick={() => setChecklistOpen(false)}
                className="px-4 py-2 text-xs font-medium text-white bg-violet-600 hover:bg-violet-700 rounded-lg"
              >
                Готово
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
