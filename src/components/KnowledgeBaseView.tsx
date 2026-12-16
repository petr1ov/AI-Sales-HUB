import React, { useMemo, useRef, useState } from 'react';
import {
  Check,
  MessageSquare,
  Pencil,
  Plus,
  Search,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import {
  KnowledgeArticle,
  Product,
  ReferenceAnswer,
  Workspace,
  WorkspaceData,
} from '../types';
import { formatRub, generateId } from '../utils/formatters';

interface KnowledgeBaseViewProps {
  data: WorkspaceData;
  searchQuery: string;
  onUpdateWorkspace: (updater: (w: Workspace) => Workspace) => void;
  onUpdateKnowledgeBase: (articles: KnowledgeArticle[]) => void;
  onUpdateProducts: (products: Product[]) => void;
  onUpdateReferenceAnswers: (refs: ReferenceAnswer[]) => void;
  onOpenTelegramSimulator: () => void;
}

type KbTab = 'articles' | 'catalog' | 'tone' | 'references' | 'telegram';

export const KnowledgeBaseView: React.FC<KnowledgeBaseViewProps> = ({
  data,
  searchQuery,
  onUpdateWorkspace,
  onUpdateKnowledgeBase,
  onUpdateProducts,
  onUpdateReferenceAnswers,
  onOpenTelegramSimulator,
}) => {
  const [activeTab, setActiveTab] = useState<KbTab>('articles');
  const [localSearch, setLocalSearch] = useState('');
  const [editingArticle, setEditingArticle] = useState<KnowledgeArticle | null>(null);
  const [editingProduct, setEditingProduct] = useState<Product | null>(null);
  const [newForbidden, setNewForbidden] = useState('');
  const [newEscalation, setNewEscalation] = useState('');
  const [newRefQ, setNewRefQ] = useState('');
  const [newRefA, setNewRefA] = useState('');
  const [importNotice, setImportNotice] = useState<string | null>(null);
  const [savedToast, setSavedToast] = useState<string | null>(null);

  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const effectiveQuery = (localSearch || searchQuery).trim().toLowerCase();

  const filteredArticles = useMemo(() => {
    const sorted = [...data.knowledgeBase].sort((a, b) => a.order - b.order);
    if (!effectiveQuery) return sorted;
    return sorted.filter(
      (a) =>
        a.title.toLowerCase().includes(effectiveQuery) ||
        a.content.toLowerCase().includes(effectiveQuery)
    );
  }, [data.knowledgeBase, effectiveQuery]);

  const showNotice = (msg: string) => {
    setSavedToast(msg);
    setTimeout(() => setSavedToast(null), 3000);
  };

  // File import (.txt, .md, .csv, .pdf basic text extraction)
  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const text = await file.text();
      const cleaned = text.replace(/\u0000/g, '').trim();
      if (!cleaned) {
        setImportNotice('Файл пуст или не содержит читаемого текста.');
        return;
      }

      if (file.name.toLowerCase().endsWith('.csv')) {
        const rows = cleaned.split(/\r?\n/).filter(Boolean);
        const importedProducts: Product[] = [];
        for (let i = 1; i < rows.length; i++) {
          const cols = rows[i].split(/[;,]/).map((c) => c.trim().replace(/^"|"$/g, ''));
          if (cols.length >= 2 && cols[0]) {
            importedProducts.push({
              id: generateId('prod'),
              name: cols[0],
              category: cols[1] || 'Импорт CSV',
              price: Number(cols[2]?.replace(/[^\d]/g, '')) || 0,
              description: cols[3] || 'Загружено из CSV-прайса',
            });
          }
        }
        if (importedProducts.length > 0) {
          onUpdateProducts([...data.products, ...importedProducts]);
          setImportNotice(`Импортировано позиций из CSV в каталог: ${importedProducts.length}`);
          setActiveTab('catalog');
          e.target.value = '';
          return;
        }
      }

      const nextOrder =
        data.knowledgeBase.reduce((max, a) => Math.max(max, a.order), 0) + 1;
      const newArticle: KnowledgeArticle = {
        id: generateId('kb'),
        order: nextOrder,
        title: file.name.replace(/\.[^.]+$/, ''),
        category: 'faq',
        content: cleaned.slice(0, 8000),
        showToAi: true,
        alwaysInPrompt: false,
        updatedAt: new Date().toISOString().slice(0, 10),
      };
      onUpdateKnowledgeBase([...data.knowledgeBase, newArticle]);
      setImportNotice(`Файл «${file.name}» добавлен новым разделом в Базу Знаний.`);
      setActiveTab('articles');
    } catch {
      setImportNotice('Не удалось прочитать файл. Используйте .txt, .md или .csv.');
    }
    e.target.value = '';
  };

  const toggleArticleFlag = (id: string, field: 'showToAi' | 'alwaysInPrompt') => {
    onUpdateKnowledgeBase(
      data.knowledgeBase.map((a) => (a.id === id ? { ...a, [field]: !a[field] } : a))
    );
  };

  const handleSaveArticle = (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingArticle || !editingArticle.title.trim()) return;
    const exists = data.knowledgeBase.some((a) => a.id === editingArticle.id);
    const updated: KnowledgeArticle = {
      ...editingArticle,
      updatedAt: new Date().toISOString().slice(0, 10),
    };
    if (exists) {
      onUpdateKnowledgeBase(
        data.knowledgeBase.map((a) => (a.id === updated.id ? updated : a))
      );
    } else {
      onUpdateKnowledgeBase([...data.knowledgeBase, updated]);
    }
    setEditingArticle(null);
    showNotice('Раздел базы знаний сохранен.');
  };

  const handleDeleteArticle = (id: string) => {
    onUpdateKnowledgeBase(data.knowledgeBase.filter((a) => a.id !== id));
    showNotice('Раздел удален.');
  };

  const handleSaveProduct = (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingProduct || !editingProduct.name.trim()) return;
    const exists = data.products.some((p) => p.id === editingProduct.id);
    if (exists) {
      onUpdateProducts(
        data.products.map((p) => (p.id === editingProduct.id ? editingProduct : p))
      );
    } else {
      onUpdateProducts([...data.products, editingProduct]);
    }
    setEditingProduct(null);
    showNotice('Продукт сохранен в каталоге.');
  };

  const handleAddReference = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newRefQ.trim() || !newRefA.trim()) return;
    const item: ReferenceAnswer = {
      id: generateId('ref'),
      question: newRefQ.trim(),
      idealAnswer: newRefA.trim(),
      createdAt: new Date().toLocaleDateString('ru-RU'),
      source: 'Добавлено вручную',
    };
    onUpdateReferenceAnswers([item, ...data.referenceAnswers]);
    setNewRefQ('');
    setNewRefA('');
    showNotice('Эталонный ответ добавлен в промпт AI-продавца.');
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-bold text-slate-900">База знаний и настройки AI</h1>
          <p className="text-sm text-slate-500 mt-0.5">
            Все правки мгновенно применяются в системной инструкции AI-продавца «
            {data.workspace.aiAgentName}»
          </p>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <input
            ref={fileInputRef}
            type="file"
            accept=".txt,.md,.csv,.pdf"
            onChange={handleFileUpload}
            className="hidden"
          />
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-slate-700 bg-white hover:bg-slate-50 border border-slate-200 rounded-lg transition-colors whitespace-nowrap"
          >
            <Upload className="w-3.5 h-3.5" />
            <span>Загрузить .txt / .md / .csv</span>
          </button>
          <button
            type="button"
            onClick={() => {
              const nextOrder =
                data.knowledgeBase.reduce((max, a) => Math.max(max, a.order), 0) + 1;
              setEditingArticle({
                id: generateId('kb'),
                order: nextOrder,
                title: '',
                category: 'faq',
                content: '',
                showToAi: true,
                alwaysInPrompt: false,
                updatedAt: new Date().toISOString().slice(0, 10),
              });
            }}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-white bg-violet-600 hover:bg-violet-700 rounded-lg transition-colors whitespace-nowrap"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Новый раздел БЗ</span>
          </button>
        </div>
      </div>

      {importNotice && (
        <div className="p-3.5 bg-violet-50 border border-violet-200 rounded-xl text-xs text-violet-900 flex items-center justify-between gap-3">
          <span>{importNotice}</span>
          <button
            type="button"
            onClick={() => setImportNotice(null)}
            className="text-violet-600 hover:text-violet-900"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {savedToast && (
        <div className="p-3.5 bg-emerald-50 border border-emerald-200 rounded-xl text-xs text-emerald-800 flex items-center gap-2">
          <Check className="w-4 h-4 text-emerald-600" />
          <span>{savedToast}</span>
        </div>
      )}

      {/* Sub-Tabs Navigation */}
      <div className="inline-flex flex-wrap items-center gap-1 p-1 bg-slate-100 rounded-lg border border-slate-200/70">
        {(
          [
            ['articles', `База знаний (${data.knowledgeBase.length})`],
            ['catalog', `Каталог (${data.products.length})`],
            ['tone', 'Tone of Voice и эскалация'],
            ['references', `Эталонные ответы (${data.referenceAnswers.length})`],
            ['telegram', 'Интеграция Telegram'],
          ] as [KbTab, string][]
        ).map(([tab, label]) => (
          <button
            key={tab}
            type="button"
            onClick={() => setActiveTab(tab)}
            className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
              activeTab === tab
                ? 'bg-white text-slate-900 shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      {/* TAB 1: STRUCTURED KNOWLEDGE BASE TABLE (matching Screenshot 2!) */}
      {activeTab === 'articles' && (
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="p-3.5 border-b border-slate-100 flex items-center justify-between gap-3">
            <div className="relative flex-1 max-w-md">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={localSearch}
                onChange={(e) => setLocalSearch(e.target.value)}
                placeholder="Поиск по разделам базы знаний..."
                className="w-full pl-9 pr-3 py-1.5 text-xs bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:bg-white focus:border-violet-600"
              />
            </div>
            <span className="text-xs text-slate-400 tabular-nums">
              Активно для AI: {data.knowledgeBase.filter((a) => a.showToAi).length} из{' '}
              {data.knowledgeBase.length}
            </span>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50/70 text-xs font-semibold text-slate-600">
                  <th className="py-3 px-4 w-20">Порядок</th>
                  <th className="py-3 px-4">Название раздела</th>
                  <th className="py-3 px-4 text-center whitespace-nowrap">
                    Показывать {data.workspace.aiAgentName}
                  </th>
                  <th className="py-3 px-4 text-center whitespace-nowrap">
                    Всегда в промпте
                  </th>
                  <th className="py-3 px-4 text-right">Действия</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-sm">
                {filteredArticles.map((article) => (
                  <tr key={article.id} className="hover:bg-slate-50/70 transition-colors">
                    <td className="py-3 px-4 font-mono tabular-nums text-xs text-slate-500">
                      {article.order}
                    </td>
                    <td className="py-3 px-4">
                      <button
                        type="button"
                        onClick={() => setEditingArticle(article)}
                        className="text-left group"
                      >
                        <div className="font-medium text-slate-900 group-hover:text-violet-700 transition-colors">
                          {article.title}
                        </div>
                        <div className="text-xs text-slate-500 line-clamp-1 mt-0.5 max-w-2xl">
                          {article.content}
                        </div>
                      </button>
                    </td>
                    <td className="py-3 px-4 text-center">
                      <button
                        type="button"
                        onClick={() => toggleArticleFlag(article.id, 'showToAi')}
                        aria-label="Переключить видимость для AI"
                        className={`inline-flex items-center justify-center w-7 h-7 rounded-full transition-colors ${
                          article.showToAi
                            ? 'bg-emerald-50 text-emerald-700 hover:bg-emerald-100'
                            : 'bg-rose-50 text-rose-600 hover:bg-rose-100'
                        }`}
                      >
                        {article.showToAi ? (
                          <Check className="w-4 h-4" />
                        ) : (
                          <X className="w-4 h-4" />
                        )}
                      </button>
                    </td>
                    <td className="py-3 px-4 text-center">
                      <button
                        type="button"
                        onClick={() => toggleArticleFlag(article.id, 'alwaysInPrompt')}
                        aria-label="Переключить приоритет в промпте"
                        className={`inline-flex items-center justify-center w-7 h-7 rounded-full transition-colors ${
                          article.alwaysInPrompt
                            ? 'bg-emerald-50 text-emerald-700 hover:bg-emerald-100'
                            : 'bg-rose-50 text-rose-600 hover:bg-rose-100'
                        }`}
                      >
                        {article.alwaysInPrompt ? (
                          <Check className="w-4 h-4" />
                        ) : (
                          <X className="w-4 h-4" />
                        )}
                      </button>
                    </td>
                    <td className="py-3 px-4 text-right whitespace-nowrap">
                      <div className="inline-flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => setEditingArticle(article)}
                          className="p-1.5 text-slate-400 hover:text-violet-700 rounded-md"
                          aria-label="Редактировать"
                        >
                          <Pencil className="w-4 h-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDeleteArticle(article.id)}
                          className="p-1.5 text-slate-400 hover:text-rose-600 rounded-md"
                          aria-label="Удалить"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* TAB 2: PRODUCT CATALOG */}
      {activeTab === 'catalog' && (
        <div className="space-y-4">
          <div className="flex justify-end">
            <button
              type="button"
              onClick={() =>
                setEditingProduct({
                  id: generateId('prod'),
                  name: '',
                  category: 'Основной каталог',
                  price: 0,
                  format: '',
                  description: '',
                  indications: '',
                  contraindications: '',
                })
              }
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-white bg-violet-600 hover:bg-violet-700 rounded-lg"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Добавить продукт</span>
            </button>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {data.products.map((prod) => (
              <div
                key={prod.id}
                className="bg-white border border-slate-200 rounded-xl p-5 flex flex-col justify-between"
              >
                <div>
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <div className="text-xs text-slate-400">
                        {prod.category} {prod.format ? `· ${prod.format}` : ''}
                      </div>
                      <h3 className="text-sm font-bold text-slate-900 mt-0.5">{prod.name}</h3>
                    </div>
                    <div className="text-sm font-bold font-mono tabular-nums text-violet-700 shrink-0">
                      {formatRub(prod.price)}
                    </div>
                  </div>

                  <p className="text-xs text-slate-600 mt-2.5 leading-relaxed">
                    {prod.description}
                  </p>
                  {prod.indications && (
                    <div className="text-xs text-slate-700 mt-2">
                      <span className="font-semibold text-slate-800">Польза:</span>{' '}
                      {prod.indications}
                    </div>
                  )}
                  {prod.contraindications && (
                    <div className="text-xs text-amber-800 mt-1.5">
                      <span className="font-semibold">Ограничения:</span> {prod.contraindications}
                    </div>
                  )}
                </div>

                <div className="mt-4 pt-3 border-t border-slate-100 flex justify-end gap-3 text-xs">
                  <button
                    type="button"
                    onClick={() => setEditingProduct(prod)}
                    className="font-medium text-slate-600 hover:text-violet-700"
                  >
                    Редактировать
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      onUpdateProducts(data.products.filter((p) => p.id !== prod.id))
                    }
                    className="font-medium text-slate-500 hover:text-rose-600"
                  >
                    Удалить
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* TAB 3: TONE OF VOICE & ESCALATION RULES */}
      {activeTab === 'tone' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
            <h2 className="text-base font-bold text-slate-900">
              Профиль AI-продавца и Tone of Voice
            </h2>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Имя AI-продавца
                </label>
                <input
                  type="text"
                  value={data.workspace.aiAgentName}
                  onChange={(e) =>
                    onUpdateWorkspace((w) => ({ ...w, aiAgentName: e.target.value }))
                  }
                  className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:border-violet-600"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Ниша бизнеса
                </label>
                <input
                  type="text"
                  value={data.workspace.niche}
                  onChange={(e) => onUpdateWorkspace((w) => ({ ...w, niche: e.target.value }))}
                  className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:border-violet-600"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Правила эмпатии, деликатности и снятия страхов (Tone of Voice)
              </label>
              <textarea
                rows={5}
                value={data.workspace.toneOfVoice}
                onChange={(e) =>
                  onUpdateWorkspace((w) => ({ ...w, toneOfVoice: e.target.value }))
                }
                className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:border-violet-600 leading-relaxed"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1.5">
                Запрещенные формулировки
              </label>
              <div className="space-y-1.5 mb-2.5">
                {data.workspace.forbiddenPhrases.map((phrase, idx) => (
                  <div
                    key={idx}
                    className="flex items-center justify-between gap-2 px-3 py-1.5 bg-rose-50/70 border border-rose-200/80 rounded-lg text-xs text-rose-900"
                  >
                    <span>{phrase}</span>
                    <button
                      type="button"
                      onClick={() =>
                        onUpdateWorkspace((w) => ({
                          ...w,
                          forbiddenPhrases: w.forbiddenPhrases.filter((_, i) => i !== idx),
                        }))
                      }
                      className="text-rose-500 hover:text-rose-800"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  </div>
                ))}
              </div>
              <div className="flex gap-2">
                <input
                  type="text"
                  value={newForbidden}
                  onChange={(e) => setNewForbidden(e.target.value)}
                  placeholder="Добавить запрещенную фразу..."
                  className="flex-1 px-3 py-1.5 text-xs border border-slate-200 rounded-lg focus:outline-none focus:border-violet-600"
                />
                <button
                  type="button"
                  onClick={() => {
                    if (!newForbidden.trim()) return;
                    onUpdateWorkspace((w) => ({
                      ...w,
                      forbiddenPhrases: [...w.forbiddenPhrases, newForbidden.trim()],
                    }));
                    setNewForbidden('');
                  }}
                  className="px-3 py-1.5 text-xs font-medium text-white bg-slate-900 hover:bg-slate-800 rounded-lg"
                >
                  Добавить
                </button>
              </div>
            </div>
          </div>

          <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
            <div>
              <h2 className="text-base font-bold text-slate-900">
                Регламент передачи диалога человеку (Триггеры эскалации)
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                При срабатывании любого правила ниже AI-продавец вызывает инструмент{' '}
                <code className="font-mono text-violet-700">escalateToHuman()</code>
              </p>
            </div>

            <div className="space-y-2">
              {data.workspace.escalationRules.map((rule, idx) => (
                <div
                  key={idx}
                  className="flex items-start justify-between gap-3 p-3 bg-slate-50 border border-slate-200 rounded-lg text-xs text-slate-800"
                >
                  <span className="leading-relaxed">{rule}</span>
                  <button
                    type="button"
                    onClick={() =>
                      onUpdateWorkspace((w) => ({
                        ...w,
                        escalationRules: w.escalationRules.filter((_, i) => i !== idx),
                      }))
                    }
                    className="text-slate-400 hover:text-rose-600 shrink-0"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              ))}
            </div>

            <div className="flex gap-2 pt-2">
              <input
                type="text"
                value={newEscalation}
                onChange={(e) => setNewEscalation(e.target.value)}
                placeholder="Новый триггер передачи живому менеджеру..."
                className="flex-1 px-3 py-2 text-xs border border-slate-200 rounded-lg focus:outline-none focus:border-violet-600"
              />
              <button
                type="button"
                onClick={() => {
                  if (!newEscalation.trim()) return;
                  onUpdateWorkspace((w) => ({
                    ...w,
                    escalationRules: [...w.escalationRules, newEscalation.trim()],
                  }));
                  setNewEscalation('');
                  showNotice('Триггер эскалации добавлен.');
                }}
                className="px-3.5 py-2 text-xs font-medium text-white bg-violet-600 hover:bg-violet-700 rounded-lg whitespace-nowrap"
              >
                Добавить правило
              </button>
            </div>
          </div>
        </div>
      )}

      {/* TAB 4: REFERENCE ANSWERS */}
      {activeTab === 'references' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          <div className="lg:col-span-5 bg-white border border-slate-200 rounded-xl p-5">
            <h2 className="text-sm font-bold text-slate-900 mb-3">Добавить эталонный ответ</h2>
            <form onSubmit={handleAddReference} className="space-y-3">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Типовой вопрос или возражение клиента
                </label>
                <input
                  type="text"
                  required
                  value={newRefQ}
                  onChange={(e) => setNewRefQ(e.target.value)}
                  placeholder="Например: Можно ли хранить в обычном холодильнике?"
                  className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg focus:outline-none focus:border-violet-600"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Эталонный ответ AI-продавца
                </label>
                <textarea
                  rows={4}
                  required
                  value={newRefA}
                  onChange={(e) => setNewRefA(e.target.value)}
                  placeholder="Напишите идеальную деликатную формулировку..."
                  className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg focus:outline-none focus:border-violet-600"
                />
              </div>
              <button
                type="submit"
                className="w-full py-2 text-xs font-medium text-white bg-violet-600 hover:bg-violet-700 rounded-lg"
              >
                Сохранить эталон
              </button>
            </form>
          </div>

          <div className="lg:col-span-7 space-y-3">
            {data.referenceAnswers.length === 0 ? (
              <div className="bg-white border border-slate-200 rounded-xl p-8 text-center text-xs text-slate-400">
                Эталонных ответов пока нет. Добавьте их вручную или отметьте удачные ответы в «Журнале ответов AI».
              </div>
            ) : (
              data.referenceAnswers.map((ref) => (
                <div
                  key={ref.id}
                  className="bg-white border border-slate-200 rounded-xl p-4 space-y-2"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="text-xs font-semibold text-slate-900">
                      Вопрос: {ref.question}
                    </div>
                    <button
                      type="button"
                      onClick={() =>
                        onUpdateReferenceAnswers(
                          data.referenceAnswers.filter((r) => r.id !== ref.id)
                        )
                      }
                      className="text-slate-400 hover:text-rose-600 shrink-0"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                  <p className="text-xs text-slate-700 leading-relaxed bg-slate-50 border border-slate-100 rounded-lg p-3">
                    {ref.idealAnswer}
                  </p>
                  <div className="text-[11px] text-slate-400">
                    {ref.source || 'Эталон'} · {ref.createdAt}
                  </div>
                </div>
              ))
            )}
          </div>
        </div>
      )}

      {/* TAB 5: TELEGRAM INTEGRATION */}
      {activeTab === 'telegram' && (
        <div className="bg-white border border-slate-200 rounded-xl p-6 max-w-2xl space-y-5">
          <div className="flex items-start justify-between gap-4">
            <div>
              <h2 className="text-base font-bold text-slate-900">
                Интеграция с Telegram Bot API
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Подключите боевого бота через BotFather или протестируйте работу AI-продавца во встроенном симуляторе прямо сейчас.
              </p>
            </div>
            <label className="inline-flex items-center gap-2 text-xs font-medium text-slate-700 cursor-pointer shrink-0">
              <input
                type="checkbox"
                checked={data.workspace.telegramConnected}
                onChange={(e) =>
                  onUpdateWorkspace((w) => ({ ...w, telegramConnected: e.target.checked }))
                }
                className="accent-violet-600 w-4 h-4"
              />
              <span>{data.workspace.telegramConnected ? 'Бот активен' : 'Отключен'}</span>
            </label>
          </div>

          <div className="space-y-3.5">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Username Telegram-бота
              </label>
              <input
                type="text"
                value={data.workspace.telegramBotUsername || ''}
                onChange={(e) =>
                  onUpdateWorkspace((w) => ({ ...w, telegramBotUsername: e.target.value }))
                }
                placeholder="@your_sales_bot"
                className="w-full px-3 py-2 text-sm font-mono border border-slate-200 rounded-lg focus:outline-none focus:border-violet-600"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Telegram Bot Token (для боевого деплоя)
              </label>
              <input
                type="password"
                value={data.workspace.telegramBotToken || ''}
                onChange={(e) =>
                  onUpdateWorkspace((w) => ({ ...w, telegramBotToken: e.target.value }))
                }
                placeholder="123456789:AAHxxxxxxxxxxxxxxxxxxxxxxxx"
                className="w-full px-3 py-2 text-sm font-mono border border-slate-200 rounded-lg focus:outline-none focus:border-violet-600"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Webhook URL
              </label>
              <input
                type="text"
                value={data.workspace.telegramWebhookUrl || ''}
                onChange={(e) =>
                  onUpdateWorkspace((w) => ({ ...w, telegramWebhookUrl: e.target.value }))
                }
                placeholder="https://your-domain.ru/webhooks/telegram"
                className="w-full px-3 py-2 text-sm font-mono border border-slate-200 rounded-lg focus:outline-none focus:border-violet-600"
              />
            </div>
          </div>

          <div className="pt-3 border-t border-slate-100 flex flex-wrap items-center justify-between gap-3">
            <button
              type="button"
              onClick={() => showNotice('Настройки Telegram сохранены в рабочем пространстве.')}
              className="px-4 py-2 text-xs font-medium text-white bg-violet-600 hover:bg-violet-700 rounded-lg"
            >
              Сохранить настройки
            </button>
            <button
              type="button"
              onClick={onOpenTelegramSimulator}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-violet-700 bg-violet-50 hover:bg-violet-100 border border-violet-200 rounded-lg"
            >
              <MessageSquare className="w-3.5 h-3.5" />
              <span>Открыть встроенный симулятор Telegram</span>
            </button>
          </div>
        </div>
      )}

      {/* ARTICLE EDITOR MODAL */}
      {editingArticle && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 p-4">
          <div className="bg-white border border-slate-200 rounded-xl shadow-xl w-full max-w-2xl p-6 max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between mb-4">
              <h3 className="text-base font-bold text-slate-900">Редактор раздела Базы Знаний</h3>
              <button
                type="button"
                onClick={() => setEditingArticle(null)}
                className="p-1 text-slate-400 hover:text-slate-600 rounded-lg"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={handleSaveArticle} className="space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
                <div className="sm:col-span-3">
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Название раздела
                  </label>
                  <input
                    type="text"
                    required
                    value={editingArticle.title}
                    onChange={(e) =>
                      setEditingArticle({ ...editingArticle, title: e.target.value })
                    }
                    className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:border-violet-600"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Порядок</label>
                  <input
                    type="number"
                    value={editingArticle.order}
                    onChange={(e) =>
                      setEditingArticle({
                        ...editingArticle,
                        order: Number(e.target.value) || 1,
                      })
                    }
                    className="w-full px-3 py-2 text-sm font-mono border border-slate-200 rounded-lg focus:outline-none focus:border-violet-600"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Содержимое (текст или Markdown)
                </label>
                <textarea
                  rows={8}
                  required
                  value={editingArticle.content}
                  onChange={(e) =>
                    setEditingArticle({ ...editingArticle, content: e.target.value })
                  }
                  className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:border-violet-600 leading-relaxed"
                />
              </div>

              <div className="flex flex-wrap items-center gap-6">
                <label className="inline-flex items-center gap-2 text-xs font-medium text-slate-700 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={editingArticle.showToAi}
                    onChange={(e) =>
                      setEditingArticle({ ...editingArticle, showToAi: e.target.checked })
                    }
                    className="accent-violet-600 w-4 h-4"
                  />
                  <span>Показывать AI-продавцу</span>
                </label>
                <label className="inline-flex items-center gap-2 text-xs font-medium text-slate-700 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={editingArticle.alwaysInPrompt}
                    onChange={(e) =>
                      setEditingArticle({ ...editingArticle, alwaysInPrompt: e.target.checked })
                    }
                    className="accent-violet-600 w-4 h-4"
                  />
                  <span>Всегда в приоритетном промпте</span>
                </label>
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setEditingArticle(null)}
                  className="px-4 py-2 text-xs font-medium text-slate-600 hover:text-slate-900 rounded-lg"
                >
                  Отмена
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 text-xs font-medium text-white bg-violet-600 hover:bg-violet-700 rounded-lg"
                >
                  Сохранить раздел
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* PRODUCT EDITOR MODAL */}
      {editingProduct && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 p-4">
          <div className="bg-white border border-slate-200 rounded-xl shadow-xl w-full max-w-lg p-6 max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between mb-4">
              <h3 className="text-base font-bold text-slate-900">Карточка продукта каталога</h3>
              <button
                type="button"
                onClick={() => setEditingProduct(null)}
                className="p-1 text-slate-400 hover:text-slate-600 rounded-lg"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={handleSaveProduct} className="space-y-3.5">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Название</label>
                <input
                  type="text"
                  required
                  value={editingProduct.name}
                  onChange={(e) => setEditingProduct({ ...editingProduct, name: e.target.value })}
                  className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:border-violet-600"
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Категория</label>
                  <input
                    type="text"
                    value={editingProduct.category}
                    onChange={(e) =>
                      setEditingProduct({ ...editingProduct, category: e.target.value })
                    }
                    className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:border-violet-600"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Цена (₽)</label>
                  <input
                    type="number"
                    required
                    value={editingProduct.price}
                    onChange={(e) =>
                      setEditingProduct({
                        ...editingProduct,
                        price: Number(e.target.value) || 0,
                      })
                    }
                    className="w-full px-3 py-2 text-sm font-mono border border-slate-200 rounded-lg focus:outline-none focus:border-violet-600"
                  />
                </div>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Формат</label>
                <input
                  type="text"
                  value={editingProduct.format || ''}
                  onChange={(e) => setEditingProduct({ ...editingProduct, format: e.target.value })}
                  className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:border-violet-600"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Описание</label>
                <textarea
                  rows={3}
                  value={editingProduct.description}
                  onChange={(e) =>
                    setEditingProduct({ ...editingProduct, description: e.target.value })
                  }
                  className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:border-violet-600"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Показания / Польза
                </label>
                <input
                  type="text"
                  value={editingProduct.indications || ''}
                  onChange={(e) =>
                    setEditingProduct({ ...editingProduct, indications: e.target.value })
                  }
                  className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:border-violet-600"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Противопоказания / Ограничения
                </label>
                <input
                  type="text"
                  value={editingProduct.contraindications || ''}
                  onChange={(e) =>
                    setEditingProduct({ ...editingProduct, contraindications: e.target.value })
                  }
                  className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:border-violet-600"
                />
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setEditingProduct(null)}
                  className="px-4 py-2 text-xs font-medium text-slate-600 hover:text-slate-900 rounded-lg"
                >
                  Отмена
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 text-xs font-medium text-white bg-violet-600 hover:bg-violet-700 rounded-lg"
                >
                  Сохранить продукт
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
