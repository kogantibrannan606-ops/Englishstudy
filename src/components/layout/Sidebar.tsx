import React from 'react';
import {
  BookOpen,
  Cloud,
  FolderOpen,
  Headphones,
  Home,
  Keyboard,
  Library,
  Menu,
  MessageSquare,
  Moon,
  Settings,
  Sparkles,
  Sun,
  X,
} from 'lucide-react';
import type { User } from 'firebase/auth';
import type { ActiveTab, DailyStats, HotkeyActionId } from '../../types/enjoy';
import { formatHotkeyLabel, resolveHotkey } from '../../engine/hotkeys';

interface SidebarProps {
  activeTab: ActiveTab;
  onSelectTab: (tab: ActiveTab) => void;
  dueVocabCount: number;
  stats: DailyStats;
  theme: 'light' | 'dark';
  onToggleTheme: () => void;
  mobileOpen: boolean;
  onSetMobileOpen: (open: boolean) => void;
  user: User | null;
  onOpenHotkeys: () => void;
  customHotkeys?: Partial<Record<HotkeyActionId, string>>;
}

const NAV_ITEMS: {
  id: ActiveTab;
  label: string;
  hotkeyId?: HotkeyActionId;
  icon: React.ComponentType<{ className?: string }>;
}[] = [
  { id: 'home', label: '首页', icon: Home },
  { id: 'studio', label: '工作室', hotkeyId: 'nav.studio', icon: Headphones },
  { id: 'library', label: '资料库', icon: FolderOpen },
  { id: 'craft', label: '创作 Craft', hotkeyId: 'nav.craft', icon: Sparkles },
  { id: 'courses', label: '课程与精读', icon: BookOpen },
  { id: 'vocabulary', label: '生词本', icon: Library },
  { id: 'speak', label: 'AI 对话', icon: MessageSquare },
  { id: 'settings', label: '设置', icon: Settings },
];

export const Sidebar: React.FC<SidebarProps> = ({
  activeTab,
  onSelectTab,
  dueVocabCount,
  stats,
  theme,
  onToggleTheme,
  mobileOpen,
  onSetMobileOpen,
  user,
  onOpenHotkeys,
  customHotkeys,
}) => {
  const goalRatio = Math.min(1, stats.practicedMinutes / Math.max(1, stats.goalMinutes));

  const renderSidebarContent = () => (
    <div className="flex h-full flex-col justify-between bg-white dark:bg-[#11141E] border-r border-slate-200/90 dark:border-slate-800/90">
      <div>
        {/* Brand Header */}
        <div className="flex items-center justify-between px-5 h-16 border-b border-slate-200/70 dark:border-slate-800/70">
          <button
            type="button"
            onClick={() => {
              onSelectTab('home');
              onSetMobileOpen(false);
            }}
            className="flex items-center gap-2.5 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 rounded-md"
            aria-label="返回 Enjoy 首页"
          >
            <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-indigo-600 text-white shrink-0">
              <svg viewBox="0 0 24 24" className="h-4 w-4 fill-current" aria-hidden="true">
                <path d="M8 5.14v13.72a1 1 0 0 0 1.53.85l10.29-6.86a1 1 0 0 0 0-1.7L9.53 4.29A1 1 0 0 0 8 5.14z" />
              </svg>
            </span>
            <span className="text-[17px] font-bold tracking-tight text-slate-900 dark:text-slate-100 whitespace-nowrap">
              Enjoy
            </span>
          </button>

          <button
            type="button"
            onClick={() => onSetMobileOpen(false)}
            className="lg:hidden p-2 rounded-lg text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100"
            aria-label="关闭侧边导航"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Navigation Links */}
        <nav aria-label="主导航" className="px-3 py-4 space-y-1">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const isActive = activeTab === item.id;
            const shortcutLabel = item.hotkeyId
              ? formatHotkeyLabel(resolveHotkey(item.hotkeyId, customHotkeys))
              : null;

            return (
              <button
                key={item.id}
                type="button"
                onClick={() => {
                  onSelectTab(item.id);
                  onSetMobileOpen(false);
                }}
                aria-current={isActive ? 'page' : undefined}
                className={`w-full flex items-center justify-between px-3 py-2.5 rounded-lg text-sm font-medium transition-colors whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 ${
                  isActive
                    ? 'bg-indigo-50 text-indigo-700 dark:bg-indigo-500/15 dark:text-indigo-300'
                    : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-slate-800/70 dark:hover:text-slate-100'
                }`}
              >
                <span className="flex items-center gap-3 min-w-0">
                  <Icon
                    className={`h-4 w-4 shrink-0 ${
                      isActive
                        ? 'text-indigo-600 dark:text-indigo-400'
                        : 'text-slate-400 dark:text-slate-500'
                    }`}
                  />
                  <span className="truncate">{item.label}</span>
                </span>
                {item.id === 'vocabulary' && dueVocabCount > 0 ? (
                  <span className="font-mono-tabular text-xs font-semibold text-indigo-600 dark:text-indigo-400 shrink-0">
                    {dueVocabCount}
                  </span>
                ) : shortcutLabel ? (
                  <span className="font-mono-tabular text-[11px] text-slate-400 dark:text-slate-500 shrink-0">
                    {shortcutLabel}
                  </span>
                ) : null}
              </button>
            );
          })}
        </nav>
      </div>

      {/* Bottom Progress, Cloud Sync & Controls */}
      <div className="p-4 border-t border-slate-200/70 dark:border-slate-800/70 space-y-4">
        <div className="space-y-2">
          <div className="flex items-center justify-between text-xs">
            <span className="font-medium text-slate-700 dark:text-slate-300">今日口语目标</span>
            <span className="font-mono-tabular text-slate-500 dark:text-slate-400">
              {stats.practicedMinutes} / {stats.goalMinutes} 分钟
            </span>
          </div>
          <div className="h-1.5 w-full rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
            <div
              className="h-full rounded-full bg-indigo-600 dark:bg-indigo-400 transition-transform duration-300 origin-left"
              style={{ transform: `scaleX(${Math.max(0.04, goalRatio)})` }}
            />
          </div>
          <p className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">
            连续 {stats.streakDays} 天 · 累计 {stats.totalHours.toFixed(1)} 小时
          </p>
        </div>

        <div className="flex items-center justify-between gap-2 pt-2 border-t border-slate-100 dark:border-slate-800/70">
          <button
            type="button"
            onClick={() => {
              onSelectTab('settings');
              onSetMobileOpen(false);
            }}
            className="flex items-center gap-2 min-w-0 text-left group"
          >
            {user?.photoURL ? (
              <img
                src={user.photoURL}
                alt={user.displayName || '用户头像'}
                referrerPolicy="no-referrer"
                className="h-6 w-6 rounded-full object-cover shrink-0"
              />
            ) : (
              <Cloud
                className={`h-4 w-4 shrink-0 ${
                  user
                    ? 'text-emerald-600 dark:text-emerald-400'
                    : 'text-slate-400 dark:text-slate-500'
                }`}
              />
            )}
            <span className="text-xs text-slate-600 dark:text-slate-300 group-hover:text-indigo-600 dark:group-hover:text-indigo-400 truncate">
              {user ? user.displayName || '已开启云同步' : '开启云端同步'}
            </span>
          </button>

          <div className="flex items-center gap-1 shrink-0">
            <button
              type="button"
              onClick={onOpenHotkeys}
              className="p-2 rounded-lg text-slate-500 hover:bg-slate-100 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-slate-100 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500"
              aria-label="查看快捷键速查表"
              title="快捷键速查 (?)"
            >
              <Keyboard className="h-4 w-4" />
            </button>
            <button
              type="button"
              onClick={onToggleTheme}
              className="p-2 rounded-lg text-slate-500 hover:bg-slate-100 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-slate-100 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500"
              aria-label={theme === 'dark' ? '切换为浅色模式' : '切换为深色模式'}
              title={theme === 'dark' ? '浅色模式' : '深色模式'}
            >
              {theme === 'dark' ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
            </button>
          </div>
        </div>
      </div>
    </div>
  );

  return (
    <>
      {/* Mobile compact top bar */}
      <header className="lg:hidden sticky top-0 z-30 flex items-center justify-between h-14 px-4 bg-white/95 dark:bg-[#11141E]/95 backdrop-blur border-b border-slate-200/90 dark:border-slate-800">
        <button
          type="button"
          onClick={() => onSetMobileOpen(true)}
          className="p-2 -ml-2 rounded-lg text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800"
          aria-label="打开导航菜单"
        >
          <Menu className="h-5 w-5" />
        </button>
        <span className="text-base font-bold tracking-tight text-slate-900 dark:text-slate-100">
          Enjoy
        </span>
        <button
          type="button"
          onClick={onToggleTheme}
          className="p-2 -mr-2 rounded-lg text-slate-600 dark:text-slate-300"
          aria-label={theme === 'dark' ? '切换为浅色模式' : '切换为深色模式'}
        >
          {theme === 'dark' ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
        </button>
      </header>

      {/* Mobile slide-over drawer */}
      {mobileOpen && (
        <div className="lg:hidden fixed inset-0 z-50 flex">
          <div
            className="fixed inset-0 bg-slate-950/50 backdrop-blur-[1px]"
            onClick={() => onSetMobileOpen(false)}
            aria-hidden="true"
          />
          <aside className="relative w-64 max-w-[80vw] h-full z-10">
            {renderSidebarContent()}
          </aside>
        </div>
      )}

      {/* Desktop persistent sidebar */}
      <aside className="hidden lg:block w-60 shrink-0 h-screen sticky top-0">
        {renderSidebarContent()}
      </aside>
    </>
  );
};
