import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  Check,
  Loader2,
  Play,
  Send,
  Sparkles,
} from 'lucide-react';
import {
  AutofunnelCampaign,
  AutofunnelMessage,
  Deal,
  WorkspaceData,
} from '../types';
import { callAiAutofunnel } from '../services/aiClient';
import { formatRub, generateId } from '../utils/formatters';

interface AutofunnelsViewProps {
  data: WorkspaceData;
  onSaveCampaign: (campaign: AutofunnelCampaign, tokensUsed: number, model: string) => void;
  onUpdateCampaign: (campaignId: string, updater: (c: AutofunnelCampaign) => AutofunnelCampaign) => void;
}

interface SegmentDefinition {
  id: string;
  name: string;
  description: string;
  defaultGoal: string;
  matcher: (d: Deal) => boolean;
}

const SEGMENTS: SegmentDefinition[] = [
  {
    id: 'sleeping',
    name: 'Спящие лиды',
    description: 'Перестали отвечать на этапе консультации или после отправки оффера',
    defaultGoal: 'Деликатная реактивация через полезную памятку и малый первый шаг',
    matcher: (d) => d.stage === 'sleeping',
  },
  {
    id: 'price-lost',
    name: 'Отказались на этапе цены',
    description: 'Проявили интерес к продукту или курсу, но остановились из-за стоимости',
    defaultGoal: 'Снять ценовой барьер через рассрочку, стартовый набор или мини-оффер',
    matcher: (d) =>
      d.stage === 'lost' ||
      d.segment.toLowerCase().includes('цен') ||
      (d.lossReason || '').toLowerCase().includes('дорог'),
  },
  {
    id: 'bought-once',
    name: 'Купившие однажды (Upsell / Cross-sell)',
    description: 'Уже оплатили первый заказ — готовы к допродаже косметики или повторному курсу',
    defaultGoal: 'Повторная продажа и деликатная допродажа сопутствующего ухода и обучения',
    matcher: (d) => d.stage === 'won' || d.segment.toLowerCase().includes('купивш'),
  },
  {
    id: 'education',
    name: 'Интересовались обучением',
    description: 'Спрашивали про Академию, методички и безопасную домашнюю практику',
    defaultGoal: 'Прогрев к записи на ближайший поток онлайн-курса через доверие и кейсы',
    matcher: (d) =>
      d.segment.toLowerCase().includes('обуч') ||
      d.tags.some((t) => t.toLowerCase().includes('академ') || t.toLowerCase().includes('методич')),
  },
];

export const AutofunnelsView: React.FC<AutofunnelsViewProps> = ({
  data,
  onSaveCampaign,
  onUpdateCampaign,
}) => {
  const [selectedSegmentId, setSelectedSegmentId] = useState<string>('sleeping');
  const [customGoal, setCustomGoal] = useState<string>(SEGMENTS[0].defaultGoal);
  const [activeCampaignId, setActiveCampaignId] = useState<string | null>(
    data.autofunnels[0]?.id || null
  );
  const [generating, setGenerating] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [launchNotice, setLaunchNotice] = useState<string | null>(null);

  const segmentStats = useMemo(() => {
    return SEGMENTS.map((seg) => {
      const deals = data.deals.filter(seg.matcher);
      return {
        ...seg,
        deals,
        count: deals.length,
        potentialAmount: deals.reduce((s, d) => s + d.amount, 0),
      };
    });
  }, [data.deals]);

  const currentSegment =
    segmentStats.find((s) => s.id === selectedSegmentId) || segmentStats[0];

  const activeCampaign = useMemo(() => {
    if (activeCampaignId) {
      const found = data.autofunnels.find((c) => c.id === activeCampaignId);
      if (found) return found;
    }
    return data.autofunnels[0] || null;
  }, [data.autofunnels, activeCampaignId]);

  const handleSelectSegment = (segId: string) => {
    setSelectedSegmentId(segId);
    const found = SEGMENTS.find((s) => s.id === segId);
    if (found) setCustomGoal(found.defaultGoal);
  };

  const handleGenerate = async () => {
    setGenerating(true);
    setError(null);
    setLaunchNotice(null);
    try {
      const res = await callAiAutofunnel({
        workspace: data.workspace,
        segmentName: currentSegment.name,
        segmentDescription: currentSegment.description,
        sampleDeals:
          currentSegment.deals.length > 0 ? currentSegment.deals : data.deals.slice(0, 3),
        products: data.products,
        goal: customGoal,
      });

      const newCampaign: AutofunnelCampaign = {
        ...res.campaign,
        id: generateId('af'),
        segmentId: currentSegment.id,
        segmentName: currentSegment.name,
        createdAt: new Date().toLocaleDateString('ru-RU'),
        status: 'draft',
      };
      onSaveCampaign(newCampaign, res.tokensUsed, res.model);
      setActiveCampaignId(newCampaign.id);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Ошибка генерации автоворонки.');
    } finally {
      setGenerating(false);
    }
  };

  const handleEditMessage = (
    msgId: string,
    field: keyof Pick<AutofunnelMessage, 'subject' | 'text' | 'dayLabel'>,
    value: string
  ) => {
    if (!activeCampaign) return;
    onUpdateCampaign(activeCampaign.id, (c) => ({
      ...c,
      messageSequence: c.messageSequence.map((m) =>
        m.id === msgId ? { ...m, [field]: value } : m
      ),
    }));
  };

  const handleToggleLaunch = () => {
    if (!activeCampaign) return;
    const nextStatus = activeCampaign.status === 'active' ? 'draft' : 'active';
    onUpdateCampaign(activeCampaign.id, (c) => ({
      ...c,
      status: nextStatus,
    }));
    setLaunchNotice(
      nextStatus === 'active'
        ? `Кампания «${activeCampaign.strategyName}» активирована для сегмента «${activeCampaign.segmentName}» (${currentSegment.count} контактов).`
        : 'Кампания переведена в черновик.'
    );
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-slate-900">
            Автоворонки и реактивация базы
          </h1>
          <p className="text-sm text-slate-500 mt-0.5">
            Этап 2 · Умная сегментация CRM, генерация лид-магнитов, офферов и многошаговых цепочек касаний
          </p>
        </div>
        <div className="text-xs text-slate-500 tabular-nums">
          Сохранено сценариев: <span className="font-semibold text-slate-900">{data.autofunnels.length}</span>
        </div>
      </div>

      {/* Step 1: Segment Selector Cards */}
      <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-4">
        {segmentStats.map((seg) => {
          const isSelected = seg.id === selectedSegmentId;
          return (
            <button
              key={seg.id}
              type="button"
              onClick={() => handleSelectSegment(seg.id)}
              className={`text-left p-4 rounded-xl border transition-colors ${
                isSelected
                  ? 'bg-violet-50/60 border-violet-500'
                  : 'bg-white border-slate-200 hover:border-slate-300'
              }`}
            >
              <div className="flex items-baseline justify-between gap-2">
                <span className="text-sm font-bold text-slate-900">{seg.name}</span>
                <span className="text-xs font-mono tabular-nums font-semibold text-violet-700 shrink-0">
                  {seg.count} кл.
                </span>
              </div>
              <p className="text-xs text-slate-500 mt-1.5 leading-relaxed">{seg.description}</p>
              <div className="mt-3 pt-2.5 border-t border-slate-100 text-xs text-slate-600 font-mono tabular-nums">
                Потенциал: {formatRub(seg.potentialAmount)}
              </div>
            </button>
          );
        })}
      </div>

      {/* Generator Control Bar */}
      <div className="bg-white border border-slate-200 rounded-xl p-5 flex flex-col lg:flex-row lg:items-end justify-between gap-4">
        <div className="flex-1">
          <label className="block text-xs font-semibold text-slate-700 mb-1.5">
            Цель автоворонки для сегмента «{currentSegment.name}»
          </label>
          <input
            type="text"
            value={customGoal}
            onChange={(e) => setCustomGoal(e.target.value)}
            className="w-full px-3.5 py-2 text-sm bg-slate-50 border border-slate-200 rounded-lg text-slate-900 focus:outline-none focus:bg-white focus:border-violet-600"
          />
          {currentSegment.deals.length > 0 && (
            <div className="text-xs text-slate-400 mt-1.5">
              Клиенты в выборке:{' '}
              {currentSegment.deals.map((d) => d.clientName).join(', ')}
            </div>
          )}
        </div>

        <button
          type="button"
          onClick={handleGenerate}
          disabled={generating}
          className="inline-flex items-center justify-center gap-2 px-5 py-2.5 text-sm font-medium text-white bg-violet-600 hover:bg-violet-700 disabled:opacity-60 rounded-lg transition-colors whitespace-nowrap shrink-0"
        >
          {generating ? (
            <Loader2 className="w-4 h-4 animate-spin" />
          ) : (
            <Sparkles className="w-4 h-4" />
          )}
          <span>{generating ? 'Генерируем цепочку...' : 'Сгенерировать автоворонку'}</span>
        </button>
      </div>

      {error && (
        <div className="p-4 bg-rose-50 border border-rose-200 rounded-xl text-sm text-rose-800 flex items-start gap-2.5">
          <AlertTriangle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
          <span>{error}</span>
        </div>
      )}

      {launchNotice && (
        <div className="p-4 bg-emerald-50 border border-emerald-200 rounded-xl text-sm text-emerald-800 flex items-center gap-2.5">
          <Check className="w-4 h-4 text-emerald-600 shrink-0" />
          <span>{launchNotice}</span>
        </div>
      )}

      {/* Campaign Tabs if multiple generated */}
      {data.autofunnels.length > 1 && (
        <div className="flex items-center gap-2 overflow-x-auto pb-1">
          {data.autofunnels.map((c) => (
            <button
              key={c.id}
              type="button"
              onClick={() => setActiveCampaignId(c.id)}
              className={`px-3 py-1.5 text-xs font-medium rounded-lg border whitespace-nowrap transition-colors ${
                activeCampaign?.id === c.id
                  ? 'bg-violet-50 border-violet-300 text-violet-800'
                  : 'bg-white border-slate-200 text-slate-600 hover:text-slate-900'
              }`}
            >
              {c.segmentName} · {c.status === 'active' ? 'Активна' : 'Черновик'}
            </button>
          ))}
        </div>
      )}

      {/* Campaign Preview & Editable Visual Timeline */}
      {generating ? (
        <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
          <div className="h-5 w-1/3 bg-slate-100 rounded animate-pulse" />
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div className="h-28 bg-slate-50 rounded-lg animate-pulse" />
            <div className="h-28 bg-slate-50 rounded-lg animate-pulse" />
          </div>
          <div className="h-36 bg-slate-50 rounded-lg animate-pulse" />
        </div>
      ) : activeCampaign ? (
        <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-6">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-5 border-b border-slate-100">
            <div>
              <div className="text-xs text-slate-400">
                Сегмент: {activeCampaign.segmentName} · Создано {activeCampaign.createdAt} ·{' '}
                <span
                  className={
                    activeCampaign.status === 'active'
                      ? 'text-emerald-700 font-semibold'
                      : 'text-slate-600 font-medium'
                  }
                >
                  {activeCampaign.status === 'active' ? 'Запущена' : 'Черновик'}
                </span>
              </div>
              <h2 className="text-lg font-bold text-slate-900 mt-1">
                {activeCampaign.strategyName}
              </h2>
            </div>

            <button
              type="button"
              onClick={handleToggleLaunch}
              className={`inline-flex items-center justify-center gap-2 px-4 py-2 text-xs font-medium rounded-lg transition-colors whitespace-nowrap shrink-0 ${
                activeCampaign.status === 'active'
                  ? 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                  : 'bg-emerald-600 text-white hover:bg-emerald-700'
              }`}
            >
              {activeCampaign.status === 'active' ? (
                <span>Остановить рассылку</span>
              ) : (
                <>
                  <Play className="w-3.5 h-3.5" />
                  <span>Запустить цепочку (Тест)</span>
                </>
              )}
            </button>
          </div>

          {/* Insight + Lead Magnet + Offer */}
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
            <div className="bg-slate-50 border border-slate-200/80 rounded-lg p-4">
              <div className="text-xs font-semibold text-slate-500 mb-1.5">Инсайт сегмента</div>
              <p className="text-xs text-slate-700 leading-relaxed">
                {activeCampaign.segmentInsight}
              </p>
            </div>

            <div className="bg-slate-50 border border-slate-200/80 rounded-lg p-4">
              <div className="text-xs font-semibold text-slate-500 mb-1.5">
                Лид-магнит · {activeCampaign.leadMagnet.format}
              </div>
              <div className="text-sm font-semibold text-slate-900">
                {activeCampaign.leadMagnet.title}
              </div>
              <p className="text-xs text-slate-600 mt-1 leading-relaxed">
                {activeCampaign.leadMagnet.description}
              </p>
            </div>

            <div className="bg-violet-50/50 border border-violet-200/80 rounded-lg p-4">
              <div className="text-xs font-semibold text-violet-700 mb-1.5">Спецпредложение (Оффер)</div>
              <div className="text-sm font-semibold text-slate-900">
                {activeCampaign.offer.headline}
              </div>
              <p className="text-xs text-slate-700 mt-1 leading-relaxed">
                {activeCampaign.offer.valueProposition}
              </p>
              <div className="text-[11px] text-slate-500 mt-2">
                Ограничение: {activeCampaign.offer.urgencyNote}
              </div>
            </div>
          </div>

          {/* Editable Visual Timeline */}
          <div className="pt-2">
            <div className="flex items-center justify-between mb-4">
              <h3 className="text-sm font-bold text-slate-900">
                Таймлайн сообщений (доступно редактирование перед запуском)
              </h3>
              <span className="text-xs text-slate-400">
                {activeCampaign.messageSequence.length} шагов в цепочке
              </span>
            </div>

            <div className="space-y-4">
              {activeCampaign.messageSequence.map((step, index) => (
                <div
                  key={step.id}
                  className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start border border-slate-200 rounded-xl p-4"
                >
                  <div className="lg:col-span-3 space-y-1">
                    <div className="flex items-center gap-2">
                      <span className="w-6 h-6 rounded-md bg-violet-600 text-white text-xs font-mono font-bold flex items-center justify-center shrink-0">
                        {index + 1}
                      </span>
                      <input
                        type="text"
                        value={step.dayLabel}
                        onChange={(e) => handleEditMessage(step.id, 'dayLabel', e.target.value)}
                        className="text-sm font-bold text-slate-900 bg-transparent border-b border-transparent hover:border-slate-300 focus:border-violet-600 focus:outline-none w-full"
                      />
                    </div>
                    <div className="text-xs text-slate-500 pl-8">
                      Канал: {step.channel === 'telegram' ? 'Telegram' : step.channel}
                    </div>
                    <div className="text-xs text-slate-600 pl-8 pt-1 leading-snug">
                      Цель: {step.goal}
                    </div>
                  </div>

                  <div className="lg:col-span-9 space-y-2">
                    <input
                      type="text"
                      value={step.subject}
                      onChange={(e) => handleEditMessage(step.id, 'subject', e.target.value)}
                      className="w-full px-3 py-1.5 text-xs font-semibold text-slate-900 bg-slate-50 border border-slate-200 rounded-md focus:outline-none focus:bg-white focus:border-violet-600"
                    />
                    <textarea
                      rows={3}
                      value={step.text}
                      onChange={(e) => handleEditMessage(step.id, 'text', e.target.value)}
                      className="w-full px-3 py-2 text-sm text-slate-800 bg-white border border-slate-200 rounded-lg focus:outline-none focus:border-violet-600 leading-relaxed"
                    />
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      ) : (
        <div className="bg-white border border-slate-200 rounded-xl p-12 text-center">
          <Send className="w-8 h-8 text-slate-300 mx-auto mb-3" />
          <div className="text-sm font-semibold text-slate-900">
            Выберите сегмент выше и сгенерируйте первую автоворонку
          </div>
          <p className="text-xs text-slate-500 mt-1">
            AI-маркетолог подготовит лид-магнит, персональный оффер и цепочку сообщений на День 1, 3, 7 и 12.
          </p>
        </div>
      )}
    </div>
  );
};
