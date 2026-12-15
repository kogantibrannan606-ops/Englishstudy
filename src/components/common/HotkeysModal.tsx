import React, { useEffect } from 'react';
import { Keyboard, Settings, X } from 'lucide-react';
import type { HotkeyActionId } from '../../types/enjoy';
import {
  formatHotkeyLabel,
  HOTKEY_DEFINITIONS,
  resolveHotkey,
} from '../../engine/hotkeys';

interface HotkeysModalProps {
  open: boolean;
  onClose: () => void;
  customHotkeys: Partial<Record<HotkeyActionId, string>>;
  onOpenSettings: () => void;
}

export const HotkeysModal: React.FC<HotkeysModalProps> = ({
  open,
  onClose,
  customHotkeys,
  onOpenSettings,
}) => {
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  if (!open) return null;

  const studioKeys = HOTKEY_DEFINITIONS.filter((d) => d.category === 'studio');
  const globalKeys = HOTKEY_DEFINITIONS.filter((d) => d.category === 'global');

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/55 backdrop-blur-[1px]"
      role="dialog"
      aria-modal="true"
      aria-label="快捷键速查表"
    >
      <div className="w-full max-w-xl rounded-2xl bg-white dark:bg-[#131620] border border-slate-200 dark:border-slate-800 shadow-2xl overflow-hidden">
        <div className="flex items-center justify-between px-6 py-4 border-b border-slate-200/80 dark:border-slate-800">
          <div className="flex items-center gap-2.5">
            <Keyboard className="h-4 w-4 text-indigo-600 dark:text-indigo-400" />
            <h2 className="text-base font-bold text-slate-900 dark:text-slate-50">
              快捷键速查表
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-slate-200"
            aria-label="关闭快捷键面板"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="p-6 grid grid-cols-1 sm:grid-cols-2 gap-6 max-h-[70vh] overflow-y-auto">
          <div className="space-y-3">
            <p className="text-xs font-semibold text-slate-500 dark:text-slate-400">
              工作室播放与跟读
            </p>
            <ul className="space-y-2.5">
              {studioKeys.map((item) => {
                const key = resolveHotkey(item.id, customHotkeys);
                return (
                  <li
                    key={item.id}
                    className="flex items-center justify-between gap-3 text-sm"
                  >
                    <span className="text-slate-700 dark:text-slate-300">{item.labelZh}</span>
                    <kbd className="px-2 py-1 rounded-md border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#171B28] font-mono-tabular text-xs font-semibold text-slate-800 dark:text-slate-200 shrink-0">
                      {formatHotkeyLabel(key)}
                    </kbd>
                  </li>
                );
              })}
            </ul>
          </div>

          <div className="space-y-3">
            <p className="text-xs font-semibold text-slate-500 dark:text-slate-400">
              全局导航
            </p>
            <ul className="space-y-2.5">
              {globalKeys.map((item) => {
                const key = resolveHotkey(item.id, customHotkeys);
                return (
                  <li
                    key={item.id}
                    className="flex items-center justify-between gap-3 text-sm"
                  >
                    <span className="text-slate-700 dark:text-slate-300">{item.labelZh}</span>
                    <kbd className="px-2 py-1 rounded-md border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#171B28] font-mono-tabular text-xs font-semibold text-slate-800 dark:text-slate-200 shrink-0">
                      {formatHotkeyLabel(key)}
                    </kbd>
                  </li>
                );
              })}
            </ul>
          </div>
        </div>

        <div className="px-6 py-3.5 bg-slate-50 dark:bg-[#171B28] border-t border-slate-200/80 dark:border-slate-800 flex items-center justify-between gap-3">
          <p className="text-xs text-slate-500 dark:text-slate-400">
            随时按 <kbd className="font-mono-tabular font-semibold">?</kbd> 打开或按{' '}
            <kbd className="font-mono-tabular font-semibold">Esc</kbd> 关闭
          </p>
          <button
            type="button"
            onClick={() => {
              onClose();
              onOpenSettings();
            }}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold text-indigo-600 dark:text-indigo-400 hover:bg-indigo-500/10 transition-colors whitespace-nowrap shrink-0"
          >
            <Settings className="h-3.5 w-3.5" />
            自定义快捷键
          </button>
        </div>
      </div>
    </div>
  );
};
