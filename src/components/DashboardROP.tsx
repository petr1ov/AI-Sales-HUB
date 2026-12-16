import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  Check,
  Loader2,
  RefreshCw,
  SlidersHorizontal,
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
  DEAL_STAGES,
  ROPReport,
  ROPScriptRecommendation,
  WorkspaceData,
} from '../types';
import { callAiRopAudit } from '../services/aiClient';
import { formatRub, formatShortDate } from '../utils/formatters';

interface DashboardROPProps {
  data: WorkspaceData;
  onSaveRopReport: (report: ROPReport, tokensUsed: number, model: string) => void;
  onApplyRecommendation: (rec: ROPScriptRecommendation) => void;
  onOpenDeal: (dealId: string) => void;
}

export const DashboardROP: React.FC<DashboardROPProps> = ({
  data,
  onSaveRopReport,
  onApplyRecommendation,
  onOpenDeal,
}) => {
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const metrics = useMemo(() => {
    const deals = data.deals;
    const totalCount = deals.length;
    const activeDeals = deals.filter((d) => !['lost', 'sleeping'].includes(d.stage));
    const wonDeals = deals.filter((d) => d.stage === 'won');
    const lostOrSleeping = deals.filter((d) => d.stage === 'lost' || d.stage === 'sleeping');
    const aiDeals = deals.filter((d) => d.assignedTo === 'ai');
    const escalated = deals.filter((d) => d.needsEscalation);

    const pipelineValue = activeDeals.reduce((sum, d) => sum + d.amount, 0);
    const wonValue = wonDeals.reduce((sum, d) => sum + d.amount, 0);
    const conversionRate = totalCount > 0 ? Math.round((wonDeals.length / totalCount) * 100) : 0;
    const aiShare = totalCount > 0 ? Math.round((aiDeals.length / totalCount) * 100) : 0;

    const stageData = DEAL_STAGES.map((stage) => {
      const stageDeals = deals.filter((d) => d.stage === stage.id);
      return {
        stageId: stage.id,
        name: stage.shortLabel,
        fullName: stage.label,
        count: stageDeals.length,
        amount: stageDeals.reduce((s, d) => s + d.amount, 0),
        color: stage.barColor,
      };
    });

    const qaScores = deals.filter((d) => d.qaReport).map((d) => d.qaReport!.score);
    const avgQa =
      qaScores.length > 0
        ? Math.round(qaScores.reduce((a, b) => a + b, 0) / qaScores.length)
        : null;

    const lossReasonsMap: Record<string, number> = {};
    deals.forEach((d) => {
      if (d.stage === 'lost' || d.stage === 'sleeping') {
        const key =
          d.lossReason ||
          (d.stage === 'sleeping' ? 'Перестал отвечать (спящий)' : 'Не указана причина');
        lossReasonsMap[key] = (lossReasonsMap[key] || 0) + 1;
      }
    });

    const lossBreakdown = Object.entries(lossReasonsMap)
      .map(([reason, count]) => ({ reason, count }))
      .sort((a, b) => b.count - a.count);

    return {
      totalCount,
      activeCount: activeDeals.length,
      wonCount: wonDeals.length,
      lostOrSleepingCount: lostOrSleeping.length,
      escalatedCount: escalated.length,
      pipelineValue,
      wonValue,
      conversionRate,
      aiShare,
      avgQa,
      stageData,
      lossBreakdown,
    };
  }, [data.deals]);

  const handleRunAudit = async () => {
    setLoading(true);
    setError(null);
    try {
      const result = await callAiRopAudit({
        workspace: data.workspace,
        deals: data.deals,
        knowledgeBase: data.knowledgeBase,
        products: data.products,
      });
      onSaveRopReport(result.report, result.tokensUsed, result.model);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Не удалось выполнить аудит воронки.');
    } finally {
      setLoading(false);
    }
  };

  const report = data.ropReport;

  return (
    <div className="space-y-6">
      {/* Top Action Header inside content */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-bold text-slate-900">
            Дашборд AI-РОП и аналитика воронки
          </h1>
          <p className="text-sm text-slate-500 mt-0.5">
            {data.workspace.businessName} · Поиск узких мест, зависших лидов и оптимизация скриптов
          </p>
        </div>
        <button
          type="button"
          onClick={handleRunAudit}
          disabled={loading}
          className="inline-flex items-center justify-center gap-2 px-4 py-2.5 text-sm font-medium text-white bg-violet-600 hover:bg-violet-700 disabled:opacity-60 rounded-lg transition-colors whitespace-nowrap shrink-0"
        >
          {loading ? (
            <Loader2 className="w-4 h-4 animate-spin" />
          ) : (
            <RefreshCw className="w-4 h-4" />
          )}
          <span>{loading ? 'Анализируем воронку...' : 'Провести аудит воронки'}</span>
        </button>
      </div>

      {error && (
        <div className="p-4 bg-rose-50 border border-rose-200 rounded-xl text-sm text-rose-800 flex items-start gap-3">
          <AlertTriangle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
          <div>
            <div className="font-semibold">Ошибка вызова AI-РОП</div>
            <p className="mt-0.5">{error}</p>
          </div>
        </div>
      )}

      {/* 4 KPI Metrics Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <div className="text-xs font-medium text-slate-500">Выручка в активной воронке</div>
          <div className="text-2xl font-bold text-slate-900 mt-2 font-mono tabular-nums">
            {formatRub(metrics.pipelineValue)}
          </div>
          <div className="text-xs text-slate-500 mt-2 tabular-nums">
            Оплачено: <span className="text-emerald-700 font-medium">{formatRub(metrics.wonValue)}</span>
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <div className="text-xs font-medium text-slate-500">Сделок в работе</div>
          <div className="text-2xl font-bold text-slate-900 mt-2 font-mono tabular-nums">
            {metrics.activeCount}{' '}
            <span className="text-sm font-normal text-slate-400">/ {metrics.totalCount} всего</span>
          </div>
          <div className="text-xs text-slate-500 mt-2 tabular-nums">
            Требуют человека:{' '}
            <span className={metrics.escalatedCount > 0 ? 'text-rose-700 font-semibold' : 'text-slate-700'}>
              {metrics.escalatedCount}
            </span>
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <div className="text-xs font-medium text-slate-500">Конверсия и потери</div>
          <div className="text-2xl font-bold text-slate-900 mt-2 font-mono tabular-nums">
            {metrics.conversionRate}%
          </div>
          <div className="text-xs text-slate-500 mt-2 tabular-nums">
            Спящих и отказов:{' '}
            <span className="text-amber-700 font-medium">{metrics.lostOrSleepingCount}</span>
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <div className="text-xs font-medium text-slate-500">Доля диалогов под AI</div>
          <div className="text-2xl font-bold text-slate-900 mt-2 font-mono tabular-nums">
            {metrics.aiShare}%
          </div>
          <div className="text-xs text-slate-500 mt-2 tabular-nums">
            Средний балл ОКК:{' '}
            <span className="text-slate-900 font-medium">
              {metrics.avgQa !== null ? `${metrics.avgQa} / 100` : 'Нет оценок'}
            </span>
          </div>
        </div>
      </div>

      {/* Charts Grid */}
      <div className="grid grid-cols-1 xl:grid-cols-3 gap-6">
        {/* Funnel Distribution Bar Chart */}
        <div className="xl:col-span-2 bg-white border border-slate-200 rounded-xl p-5">
          <div className="flex items-center justify-between mb-4">
            <div>
              <h2 className="text-base font-bold text-slate-900">Распределение сделок по этапам</h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Количество лидов на каждом шаге консультационной воронки
              </p>
            </div>
            <div className="text-xs text-slate-400 tabular-nums">
              Всего: {metrics.totalCount} сд.
            </div>
          </div>

          <div className="h-[260px] w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart
                data={metrics.stageData}
                margin={{ top: 10, right: 8, left: -20, bottom: 0 }}
              >
                <CartesianGrid strokeDasharray="3 3" stroke="#E5E7EB" vertical={false} />
                <XAxis
                  dataKey="name"
                  tick={{ fill: '#6B7280', fontSize: 12 }}
                  axisLine={{ stroke: '#E5E7EB' }}
                  tickLine={false}
                />
                <YAxis
                  allowDecimals={false}
                  tick={{ fill: '#6B7280', fontSize: 12 }}
                  axisLine={false}
                  tickLine={false}
                />
                <Tooltip
                  cursor={{ fill: '#F3F4F6' }}
                  contentStyle={{
                    backgroundColor: '#FFFFFF',
                    borderColor: '#E5E7EB',
                    borderRadius: '8px',
                    fontSize: '12px',
                  }}
                  formatter={(value: unknown, _name: unknown, props: any) => [
                    `${value} сд. (${formatRub(props.payload.amount)})`,
                    props.payload.fullName,
                  ]}
                />
                <Bar dataKey="count" radius={[6, 6, 0, 0]} maxBarSize={44}>
                  {metrics.stageData.map((entry) => (
                    <Cell key={entry.stageId} fill={entry.color} />
                  ))}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        {/* Loss & Dropoff Breakdown */}
        <div className="bg-white border border-slate-200 rounded-xl p-5 flex flex-col">
          <h2 className="text-base font-bold text-slate-900">Причины отвала и пауз</h2>
          <p className="text-xs text-slate-500 mt-0.5 mb-4">
            Сделки в статусах «Отказ» и «Спящий»
          </p>

          {metrics.lossBreakdown.length === 0 ? (
            <div className="flex-1 flex items-center justify-center text-sm text-slate-400">
              Потерянных и спящих сделок нет.
            </div>
          ) : (
            <div className="space-y-3.5 flex-1">
              {metrics.lossBreakdown.map((item) => {
                const pct =
                  metrics.lostOrSleepingCount > 0
                    ? Math.round((item.count / metrics.lostOrSleepingCount) * 100)
                    : 0;
                return (
                  <div key={item.reason}>
                    <div className="flex items-baseline justify-between gap-2 text-xs mb-1">
                      <span className="text-slate-700 font-medium leading-snug">{item.reason}</span>
                      <span className="text-slate-500 font-mono tabular-nums shrink-0">
                        {item.count} ({pct}%)
                      </span>
                    </div>
                    <div className="h-1.5 w-full bg-slate-100 rounded-full overflow-hidden">
                      <div
                        className="h-full bg-violet-600 rounded-full"
                        style={{ width: `${pct}%` }}
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          <div className="mt-5 pt-4 border-t border-slate-100 flex items-center justify-between text-xs text-slate-500">
            <span>AI-продавец vs Менеджер</span>
            <span className="font-mono tabular-nums text-slate-800 font-medium">
              {data.deals.filter((d) => d.assignedTo === 'ai').length} AI /{' '}
              {data.deals.filter((d) => d.assignedTo === 'human').length} Менеджер
            </span>
          </div>
        </div>
      </div>

      {/* AI-ROP Insights & Script Recommendations Panel */}
      <div className="bg-white border border-slate-200 rounded-xl p-6">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-5 border-b border-slate-100">
          <div>
            <h2 className="text-base font-bold text-slate-900">
              Заключение AI-РОП и рекомендации по скриптам
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              {report
                ? `Последний аудит: ${formatShortDate(report.generatedAt)}`
                : 'Нажмите «Провести аудит воронки», чтобы AI-РОП проанализировал реальные диалоги, отвалы и предложил правки в Базу Знаний.'}
            </p>
          </div>
          {report && (
            <span className="text-xs text-slate-500 tabular-nums">
              Найдено узких мест: {report.bottlenecks.length} · Правок в БЗ:{' '}
              {report.scriptRecommendations.length}
            </span>
          )}
        </div>

        {loading && (
          <div className="py-10 space-y-4">
            <div className="h-4 w-3/4 bg-slate-100 rounded animate-pulse" />
            <div className="h-4 w-1/2 bg-slate-100 rounded animate-pulse" />
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4 pt-3">
              <div className="h-28 bg-slate-50 border border-slate-100 rounded-lg animate-pulse" />
              <div className="h-28 bg-slate-50 border border-slate-100 rounded-lg animate-pulse" />
            </div>
          </div>
        )}

        {!loading && !report && (
          <div className="py-10 text-center max-w-lg mx-auto">
            <SlidersHorizontal className="w-8 h-8 text-slate-300 mx-auto mb-3" />
            <h3 className="text-sm font-semibold text-slate-900">
              Аудит воронки еще не запускался
            </h3>
            <p className="text-xs text-slate-500 mt-1.5 leading-relaxed">
              AI-РОП изучит все {data.deals.length} сделок, найдет этапы с максимальной потерей
              лидов, подсветит зависших клиентов и подготовит готовые правки в Базу Знаний.
            </p>
            <button
              type="button"
              onClick={handleRunAudit}
              className="mt-4 inline-flex items-center gap-2 px-4 py-2 text-xs font-medium text-white bg-violet-600 hover:bg-violet-700 rounded-lg transition-colors"
            >
              Запустить анализ Gemini
            </button>
          </div>
        )}

        {!loading && report && (
          <div className="pt-5 space-y-8">
            {/* Executive Summary */}
            <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
              <div className="lg:col-span-2">
                <div className="text-xs font-semibold text-slate-500 mb-1.5">Резюме AI-РОП</div>
                <p className="text-sm text-slate-800 leading-relaxed">{report.executiveSummary}</p>
              </div>
              <div className="bg-slate-50 rounded-lg p-4 border border-slate-200/80">
                <div className="text-xs font-semibold text-slate-500 mb-1.5">Потенциал роста</div>
                <p className="text-sm text-slate-900 font-medium leading-relaxed">
                  {report.conversionForecast}
                </p>
              </div>
            </div>

            {/* Bottlenecks & Lost Leads Alert */}
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-8 pt-2 border-t border-slate-100">
              <div>
                <h3 className="text-sm font-bold text-slate-900 mb-3">Узкие места воронки</h3>
                <div className="divide-y divide-slate-100">
                  {report.bottlenecks.map((b, idx) => (
                    <div key={`${b.stage}-${idx}`} className="py-3.5 first:pt-0">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-sm font-semibold text-slate-900">{b.stage}</span>
                        <span
                          className={`text-xs font-medium ${
                            b.severity === 'high'
                              ? 'text-rose-700'
                              : b.severity === 'medium'
                              ? 'text-amber-700'
                              : 'text-slate-600'
                          }`}
                        >
                          {b.severity === 'high'
                            ? 'Высокий риск'
                            : b.severity === 'medium'
                            ? 'Средний риск'
                            : 'Низкий риск'}
                        </span>
                      </div>
                      <p className="text-xs text-slate-600 mt-1">{b.dropoffDescription}</p>
                      <p className="text-xs text-slate-500 mt-1">
                        <span className="font-medium text-slate-700">Причина:</span> {b.rootCause}
                      </p>
                      <p className="text-xs text-violet-800 mt-1.5">
                        <span className="font-medium">План действий:</span> {b.actionPlan}
                      </p>
                    </div>
                  ))}
                </div>
              </div>

              <div>
                <h3 className="text-sm font-bold text-slate-900 mb-3">
                  Зависшие и рискованные сделки
                </h3>
                <div className="divide-y divide-slate-100">
                  {report.lostLeadsAlert.map((alert, idx) => {
                    const matchedDeal = data.deals.find(
                      (d) =>
                        d.id === alert.dealId ||
                        d.clientName.toLowerCase().includes(alert.clientName.toLowerCase())
                    );
                    return (
                      <div key={`${alert.dealId}-${idx}`} className="py-3.5 first:pt-0">
                        <div className="flex items-center justify-between gap-2">
                          <div className="text-sm font-semibold text-slate-900">
                            {alert.clientName}
                            <span className="text-xs font-normal text-slate-400 ml-2">
                              · {alert.stage}
                            </span>
                          </div>
                          {matchedDeal && (
                            <button
                              type="button"
                              onClick={() => onOpenDeal(matchedDeal.id)}
                              className="inline-flex items-center gap-1 text-xs font-medium text-violet-700 hover:text-violet-900 whitespace-nowrap shrink-0"
                            >
                              <span>Открыть чат</span>
                              <ArrowRight className="w-3.5 h-3.5" />
                            </button>
                          )}
                        </div>
                        <p className="text-xs text-slate-600 mt-1">{alert.riskReason}</p>
                        <p className="text-xs text-slate-800 mt-1.5">
                          <span className="font-medium text-slate-600">Следующий шаг:</span>{' '}
                          {alert.recommendedNextStep}
                        </p>
                      </div>
                    );
                  })}
                </div>
              </div>
            </div>

            {/* Script Recommendations with 1-Click Apply to Knowledge Base */}
            <div className="pt-4 border-t border-slate-100">
              <div className="mb-3">
                <h3 className="text-sm font-bold text-slate-900">
                  Предлагаемые правки в Базу Знаний и скрипты
                </h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  Примененные правила сразу попадают в системный промпт AI-продавца «
                  {data.workspace.aiAgentName}»
                </p>
              </div>
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                {report.scriptRecommendations.map((rec) => (
                  <div
                    key={rec.id}
                    className="border border-slate-200 rounded-lg p-4 flex flex-col justify-between bg-slate-50/40"
                  >
                    <div>
                      <div className="text-xs text-slate-500 mb-1">
                        Раздел БЗ: <span className="font-semibold text-slate-800">{rec.targetArticleTitle}</span>
                      </div>
                      <p className="text-xs text-slate-600 mb-2.5">{rec.issueDetected}</p>
                      <div className="bg-white border border-slate-200 rounded-md p-3 text-xs text-slate-800 leading-relaxed">
                        {rec.proposedRule}
                      </div>
                      <p className="text-xs text-emerald-700 mt-2.5 font-medium">
                        Ожидаемый эффект: {rec.expectedImpact}
                      </p>
                    </div>
                    <div className="mt-4 pt-3 border-t border-slate-200/70 flex justify-end">
                      {rec.applied ? (
                        <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-emerald-700">
                          <Check className="w-4 h-4" />
                          <span>Правка применена в базу знаний</span>
                        </span>
                      ) : (
                        <button
                          type="button"
                          onClick={() => onApplyRecommendation(rec)}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-white bg-violet-600 hover:bg-violet-700 rounded-md transition-colors whitespace-nowrap"
                        >
                          <span>Применить правку в базу знаний</span>
                        </button>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
