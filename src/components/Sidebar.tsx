import React, { useState } from 'react';
import {
  BarChart3,
  BookOpen,
  CheckSquare,
  ChevronDown,
  GitBranch,
  History,
  Kanban,
  MessageSquare,
  Plus,
  RotateCcw,
  Search,
  Settings2,
  X,
} from 'lucide-react';
import { AppSection, WorkspaceData } from '../types';

interface SidebarProps {
  workspaces: WorkspaceData[];
  activeWorkspaceId: string;
  activeSection: AppSection;
  escalationCount: number;
  searchQuery: string;
  onSearchChange: (q: string) => void;
  onSelectSection: (section: AppSection) => void;
  onSelectWorkspace: (id: string) => void;
  onCreateWorkspace: (businessName: string, niche: string, aiAgentName: string) => void;
  onResetDemo: () => void;
  mobileOpen: boolean;
  onCloseMobile: () => void;
}

export const Sidebar: React.FC<SidebarProps> = ({
  workspaces,
  activeWorkspaceId,
  activeSection,
  escalationCount,
  searchQuery,
  onSearchChange,
  onSelectSection,
  onSelectWorkspace,
  onCreateWorkspace,
  onResetDemo,
  mobileOpen,
  onCloseMobile,
}) => {
  const [wsDropdownOpen, setWsDropdownOpen] = useState(false);
  const [createModalOpen, setCreateModalOpen] = useState(false);
  const [newName, setNewName] = useState('');
  const [newNiche, setNewNiche] = useState('');
  const [newAgent, setNewAgent] = useState('Анна');

  const activeWs =
    workspaces.find((w) => w.workspace.id === activeWorkspaceId)?.workspace ||
    workspaces[0].workspace;

  const navGroups: {
    label: string;
    items: {
      id: AppSection;
      label: string;
      icon: React.ReactNode;
      meta?: string;
      metaUrgent?: boolean;
    }[];
  }[] = [
    {
      label: 'Продажи и аналитика',
      items: [
        {
          id: 'dashboard',
          label: 'Дашборд AI-РОП',
          icon: <BarChart3 className="w-4 h-4 shrink-0" />,
        },
        {
          id: 'crm',
          label: 'CRM-Воронка',
          icon: <Kanban className="w-4 h-4 shrink-0" />,
        },
        {
          id: 'dialogs',
          label: 'Диалоги · Telegram',
          icon: <MessageSquare className="w-4 h-4 shrink-0" />,
          meta: escalationCount > 0 ? `${escalationCount} эск.` : undefined,
          metaUrgent: escalationCount > 0,
        },
      ],
    },
    {
      label: `${activeWs.aiAgentName} (AI-отдел)`,
      items: [
        {
          id: 'qa',
          label: 'Контроль качества',
          icon: <CheckSquare className="w-4 h-4 shrink-0" />,
        },
        {
          id: 'logs',
          label: 'Журнал ответов AI',
          icon: <History className="w-4 h-4 shrink-0" />,
        },
        {
          id: 'autofunnels',
          label: 'Автоворонки',
          icon: <GitBranch className="w-4 h-4 shrink-0" />,
          meta: 'Этап 2',
        },
      ],
    },
    {
      label: 'Настройки бренда',
      items: [
        {
          id: 'knowledge',
          label: 'База знаний и AI',
          icon: <BookOpen className="w-4 h-4 shrink-0" />,
        },
      ],
    },
  ];

  const handleCreateSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newName.trim() || !newNiche.trim()) return;
    onCreateWorkspace(newName.trim(), newNiche.trim(), newAgent.trim() || 'Василиса');
    setNewName('');
    setNewNiche('');
    setNewAgent('Анна');
    setCreateModalOpen(false);
    setWsDropdownOpen(false);
  };

  const sidebarContent = (
    <div className="flex flex-col h-full bg-white border-r border-slate-200 w-[264px] shrink-0 select-none">
      {/* Workspace Brand Switcher (inspired by reference CRM sidebar) */}
      <div className="relative px-4 pt-4 pb-3 border-b border-slate-100">
        <button
          type="button"
          onClick={() => setWsDropdownOpen((v) => !v)}
          className="w-full flex items-center justify-between gap-2.5 p-1.5 -m-1.5 rounded-lg hover:bg-slate-50 transition-colors text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-violet-600"
        >
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-9 h-9 rounded-lg bg-violet-600 text-white flex items-center justify-center shrink-0">
              <Settings2 className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <div className="text-sm font-semibold text-slate-900 truncate font-[var(--font-display)]">
                {activeWs.businessName}
              </div>
              <div className="text-xs text-slate-500 truncate">CRM · AI-отдел продаж</div>
            </div>
          </div>
          <ChevronDown
            className={`w-4 h-4 text-slate-400 shrink-0 transition-transform ${
              wsDropdownOpen ? 'rotate-180' : ''
            }`}
          />
        </button>

        {wsDropdownOpen && (
          <div className="absolute left-3 right-3 top-[66px] z-40 bg-white border border-slate-200 rounded-lg shadow-lg py-1.5">
            <div className="px-3 py-1 text-[11px] font-medium text-slate-400">
              Рабочие пространства (Multi-tenant)
            </div>
            {workspaces.map((item) => {
              const isSelected = item.workspace.id === activeWorkspaceId;
              return (
                <button
                  key={item.workspace.id}
                  type="button"
                  onClick={() => {
                    onSelectWorkspace(item.workspace.id);
                    setWsDropdownOpen(false);
                  }}
                  className={`w-full px-3 py-2 text-left text-sm flex items-center justify-between gap-2 hover:bg-slate-50 transition-colors ${
                    isSelected ? 'text-violet-700 font-semibold bg-violet-50/60' : 'text-slate-700'
                  }`}
                >
                  <span className="truncate">{item.workspace.businessName}</span>
                  <span className="text-xs text-slate-400 tabular-nums shrink-0">
                    {item.deals.length} сд.
                  </span>
                </button>
              );
            })}
            <div className="my-1 border-t border-slate-100" />
            <button
              type="button"
              onClick={() => {
                setCreateModalOpen(true);
                setWsDropdownOpen(false);
              }}
              className="w-full px-3 py-2 text-left text-sm text-violet-700 hover:bg-violet-50 font-medium flex items-center gap-2 transition-colors"
            >
              <Plus className="w-4 h-4" />
              <span>Новое пространство</span>
            </button>
          </div>
        )}
      </div>

      {/* Quick Search */}
      <div className="px-4 py-3">
        <div className="relative">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => onSearchChange(e.target.value)}
            placeholder="Поиск клиентов и БЗ..."
            className="w-full pl-9 pr-8 py-2 text-xs bg-slate-50 border border-slate-200 rounded-lg text-slate-900 placeholder:text-slate-400 focus:outline-none focus:bg-white focus:border-violet-500 transition-colors"
          />
          {searchQuery && (
            <button
              type="button"
              onClick={() => onSearchChange('')}
              aria-label="Очистить поиск"
              className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          )}
        </div>
      </div>

      {/* Navigation Groups */}
      <nav className="flex-1 overflow-y-auto px-3 pb-4 space-y-5">
        {navGroups.map((group) => (
          <div key={group.label}>
            <div className="px-2.5 mb-1.5 text-xs font-semibold text-slate-500">
              {group.label}
            </div>
            <div className="space-y-0.5">
              {group.items.map((item) => {
                const isActive = activeSection === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => {
                      onSelectSection(item.id);
                      onCloseMobile();
                    }}
                    className={`w-full flex items-center justify-between gap-2 px-2.5 py-2 rounded-lg text-sm transition-colors whitespace-nowrap ${
                      isActive
                        ? 'bg-violet-50 text-violet-700 font-semibold'
                        : 'text-slate-700 hover:bg-slate-50 hover:text-slate-900 font-medium'
                    }`}
                  >
                    <span className="flex items-center gap-2.5 min-w-0">
                      <span className={isActive ? 'text-violet-600' : 'text-slate-400'}>
                        {item.icon}
                      </span>
                      <span className="truncate">{item.label}</span>
                    </span>
                    {item.meta && (
                      <span
                        className={`text-xs tabular-nums shrink-0 ${
                          item.metaUrgent
                            ? 'text-rose-600 font-semibold'
                            : 'text-slate-400 font-normal'
                        }`}
                      >
                        {item.meta}
                      </span>
                    )}
                  </button>
                );
              })}
            </div>
          </div>
        ))}
      </nav>

      {/* Footer Actions */}
      <div className="px-4 py-3 border-t border-slate-100">
        <button
          type="button"
          onClick={onResetDemo}
          className="w-full flex items-center justify-center gap-2 px-3 py-2 text-xs font-medium text-slate-600 hover:text-slate-900 hover:bg-slate-50 border border-slate-200 rounded-lg transition-colors"
        >
          <RotateCcw className="w-3.5 h-3.5" />
          <span>Сбросить демо-данные</span>
        </button>
      </div>
    </div>
  );

  return (
    <>
      {/* Desktop Sidebar */}
      <aside className="hidden lg:flex h-screen sticky top-0 shrink-0">{sidebarContent}</aside>

      {/* Mobile Drawer */}
      {mobileOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div
            className="fixed inset-0 bg-slate-900/30"
            onClick={onCloseMobile}
            aria-hidden="true"
          />
          <div className="relative z-10 h-full">{sidebarContent}</div>
        </div>
      )}

      {/* Create Workspace Modal */}
      {createModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 p-4">
          <div className="bg-white border border-slate-200 rounded-xl shadow-xl w-full max-w-md p-6">
            <div className="flex items-center justify-between mb-4">
              <h3 className="text-base font-bold text-slate-900">
                Создать рабочее пространство
              </h3>
              <button
                type="button"
                onClick={() => setCreateModalOpen(false)}
                className="p-1 text-slate-400 hover:text-slate-600 rounded-lg"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={handleCreateSubmit} className="space-y-4">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1.5">
                  Название компании / проекта
                </label>
                <input
                  type="text"
                  required
                  value={newName}
                  onChange={(e) => setNewName(e.target.value)}
                  placeholder="Например: Эко-Косметика Алтая"
                  className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:border-violet-600"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1.5">
                  Ниша и специфика продаж
                </label>
                <input
                  type="text"
                  required
                  value={newNiche}
                  onChange={(e) => setNewNiche(e.target.value)}
                  placeholder="Например: Натуральная косметика и обучение косметологов"
                  className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:border-violet-600"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1.5">
                  Имя AI-продавца
                </label>
                <input
                  type="text"
                  value={newAgent}
                  onChange={(e) => setNewAgent(e.target.value)}
                  placeholder="Анна"
                  className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:border-violet-600"
                />
              </div>
              <div className="flex items-center justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setCreateModalOpen(false)}
                  className="px-4 py-2 text-sm font-medium text-slate-600 hover:text-slate-900 rounded-lg"
                >
                  Отмена
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 text-sm font-medium text-white bg-violet-600 hover:bg-violet-700 rounded-lg transition-colors"
                >
                  Создать
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </>
  );
};
