import React, { useMemo, useState } from 'react';
import { Check, Pencil, Search, ThumbsUp, X } from 'lucide-react';
import { AICallLog, WorkspaceData } from '../types';

interface AiCallLogsViewProps {
  data: WorkspaceData;
  onMarkReference: (log: AICallLog, correctedAnswer?: string) => void;
}

export const AiCallLogsView: React.FC<AiCallLogsViewProps> = ({
  data,
  onMarkReference,
}) => {
  const [query, setQuery] = useState('');
  const [agentFilter, setAgentFilter] = useState<'all' | 'seller' | 'rop' | 'qa' | 'autofunnel'>('all');
  const [editingLog, setEditingLog] = useState<AICallLog | null>(null);
  const [correctedText, setCorrectedText] = useState('');

  const filteredLogs = useMemo(() => {
    const q = query.trim().toLowerCase();
    return data.aiCallLogs.filter((log) => {
      if (agentFilter !== 'all' && log.agent !== agentFilter) return false;
      if (q) {
        const hay = `${log.question} ${log.answer} ${log.clientName || ''} ${log.model}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [data.aiCallLogs, agentFilter, query]);

  const openFixModal = (log: AICallLog) => {
    setEditingLog(log);
    setCorrectedText(log.answer);
  };

  const handleSaveFix = (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingLog || !correctedText.trim()) return;
    onMarkReference(editingLog, correctedText.trim());
    setEditingLog(null);
    setCorrectedText('');
  };

  const agentLabels: Record<AICallLog['agent'], string> = {
    seller: 'AI-Продавец',
    rop: 'AI-РОП',
    qa: 'AI-ОКК',
    autofunnel: 'Автоворонки',
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-slate-900">Журнал ответов и дообучение AI</h1>
          <p className="text-sm text-slate-500 mt-0.5">
            Все вызовы AI-агентов · Отмечайте удачные ответы как «Эталон» или исправляйте формулировки для мгновенного дообучения
          </p>
        </div>
        <div className="text-xs text-slate-500 font-mono tabular-nums">
          Эталонов в базе: <span className="font-semibold text-slate-900">{data.referenceAnswers.length}</span>
        </div>
      </div>

      {/* Filter Bar (inspired by Screenshot 1) */}
      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="p-3.5 border-b border-slate-100 flex flex-wrap items-center justify-between gap-3">
          <div className="relative flex-1 min-w-[220px] max-w-md">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Поиск по вопросу, ответу или клиенту..."
              className="w-full pl-9 pr-3 py-1.5 text-xs bg-slate-50 border border-slate-200 rounded-lg text-slate-900 focus:outline-none focus:bg-white focus:border-violet-600"
            />
          </div>

          <div className="inline-flex items-center p-1 bg-slate-100 rounded-lg">
            {(
              [
                ['all', 'Все агенты'],
                ['seller', 'Продавец'],
                ['rop', 'РОП'],
                ['qa', 'ОКК'],
                ['autofunnel', 'Автоворонки'],
              ] as const
            ).map(([key, label]) => (
              <button
                key={key}
                type="button"
                onClick={() => setAgentFilter(key)}
                className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                  agentFilter === key
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {label}
              </button>
            ))}
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50/70 text-xs font-semibold text-slate-600">
                <th className="py-3 px-4 whitespace-nowrap">Создано</th>
                <th className="py-3 px-4 whitespace-nowrap">Агент</th>
                <th className="py-3 px-4 whitespace-nowrap">Модель</th>
                <th className="py-3 px-4">Вопрос клиента</th>
                <th className="py-3 px-4">Ответ AI</th>
                <th className="py-3 px-4 text-right whitespace-nowrap">Токенов</th>
                <th className="py-3 px-4 text-right whitespace-nowrap">Обучение</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-xs">
              {filteredLogs.length === 0 ? (
                <tr>
                  <td colSpan={7} className="py-10 text-center text-sm text-slate-400">
                    Записей по вашему запросу не найдено.
                  </td>
                </tr>
              ) : (
                filteredLogs.map((log) => (
                  <tr key={log.id} className="hover:bg-slate-50/70 align-top">
                    <td className="py-3 px-4 font-mono tabular-nums text-slate-500 whitespace-nowrap">
                      {log.createdAt}
                      {log.clientName && (
                        <div className="text-[11px] font-sans text-slate-400 mt-0.5">
                          {log.clientName}
                        </div>
                      )}
                    </td>
                    <td className="py-3 px-4 font-medium text-slate-800 whitespace-nowrap">
                      {agentLabels[log.agent]}
                    </td>
                    <td className="py-3 px-4 font-mono text-slate-500 whitespace-nowrap">
                      {log.model}
                    </td>
                    <td className="py-3 px-4 text-slate-800 max-w-[230px]">
                      <div className="line-clamp-3 leading-relaxed">{log.question}</div>
                    </td>
                    <td className="py-3 px-4 text-slate-700 max-w-[340px]">
                      <div className="line-clamp-3 leading-relaxed">{log.answer}</div>
                    </td>
                    <td className="py-3 px-4 text-right font-mono tabular-nums text-slate-600 whitespace-nowrap">
                      {log.outputTokens}
                    </td>
                    <td className="py-3 px-4 text-right whitespace-nowrap">
                      {log.status !== 'none' ? (
                        <span className="inline-flex items-center gap-1 text-emerald-700 font-semibold">
                          <Check className="w-3.5 h-3.5" />
                          <span>{log.status === 'reference' ? 'В эталонах' : 'Исправлено'}</span>
                        </span>
                      ) : (
                        <div className="flex flex-col items-end gap-1.5">
                          <button
                            type="button"
                            onClick={() => onMarkReference(log)}
                            className="inline-flex items-center gap-1 text-slate-700 hover:text-emerald-700 font-medium transition-colors"
                          >
                            <ThumbsUp className="w-3.5 h-3.5" />
                            <span>Эталон</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => openFixModal(log)}
                            className="inline-flex items-center gap-1 text-slate-600 hover:text-violet-700 font-medium transition-colors"
                          >
                            <Pencil className="w-3.5 h-3.5" />
                            <span>Исправить</span>
                          </button>
                        </div>
                      )}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Fix & Save as Reference Modal */}
      {editingLog && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 p-4">
          <div className="bg-white border border-slate-200 rounded-xl shadow-xl w-full max-w-lg p-6">
            <div className="flex items-center justify-between mb-4">
              <h3 className="text-base font-bold text-slate-900">
                Исправить ответ и сохранить как эталон
              </h3>
              <button
                type="button"
                onClick={() => setEditingLog(null)}
                className="p-1 text-slate-400 hover:text-slate-600 rounded-lg"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={handleSaveFix} className="space-y-4">
              <div>
                <div className="text-xs font-medium text-slate-500 mb-1">Вопрос клиента</div>
                <div className="p-3 bg-slate-50 border border-slate-200 rounded-lg text-xs text-slate-800">
                  {editingLog.question}
                </div>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Эталонный ответ (будет использоваться AI-продавцом в будущих диалогах)
                </label>
                <textarea
                  rows={5}
                  required
                  value={correctedText}
                  onChange={(e) => setCorrectedText(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:border-violet-600"
                />
              </div>
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setEditingLog(null)}
                  className="px-4 py-2 text-xs font-medium text-slate-600 hover:text-slate-900 rounded-lg"
                >
                  Отмена
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 text-xs font-medium text-white bg-violet-600 hover:bg-violet-700 rounded-lg transition-colors"
                >
                  Сохранить в эталонные ответы
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
