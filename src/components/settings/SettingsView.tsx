import React, { useEffect, useState } from 'react';
import {
  Cloud,
  CloudOff,
  Keyboard,
  Loader2,
  LogIn,
  LogOut,
  Moon,
  RefreshCw,
  RotateCcw,
  Sun,
} from 'lucide-react';
import type { User } from 'firebase/auth';
import type {
  DailyStats,
  HotkeyActionId,
  LookupLanguage,
  UiLocale,
  UserPreferences,
  VoiceOption,
} from '../../types/enjoy';
import {
  formatHotkeyLabel,
  HOTKEY_DEFINITIONS,
  normalizeKeyboardEventToBinding,
  resolveHotkey,
} from '../../engine/hotkeys';

interface SettingsViewProps {
  user: User | null;
  authLoading: boolean;
  syncStatus: 'idle' | 'syncing' | 'synced' | 'error';
  lastSyncedAt: string | null;
  syncError: string | null;
  onSignInGoogle: () => void;
  onSignOut: () => void;
  onManualSync: () => void;
  stats: DailyStats;
  onUpdateGoalMinutes: (minutes: number) => void;
  preferences: UserPreferences;
  onUpdatePreferences: (next: UserPreferences) => void;
  theme: 'light' | 'dark';
  onToggleTheme: () => void;
}

const GOAL_PRESETS = [10, 15, 20, 30, 45, 60];
const SPEED_OPTIONS = [0.6, 0.75, 0.9, 1.0, 1.25];
const VOICE_OPTIONS: { id: VoiceOption; label: string }[] = [
  { id: 'Kore', label: 'Kore · 美式清晰女声' },
  { id: 'Puck', label: 'Puck · 美式自然男声' },
  { id: 'Zephyr', label: 'Zephyr · 温暖叙事声线' },
  { id: 'Charon', label: 'Charon · 沉稳播客男声' },
  { id: 'Fenrir', label: 'Fenrir · 活力口语男声' },
];
const LOOKUP_LANG_OPTIONS: { id: LookupLanguage; label: string }[] = [
  { id: 'zh-CN', label: '简体中文' },
  { id: 'en', label: 'English (英英释义)' },
  { id: 'ja', label: '日本語' },
  { id: 'ko', label: '한국어' },
  { id: 'es', label: 'Español' },
  { id: 'fr', label: 'Français' },
];

export const SettingsView: React.FC<SettingsViewProps> = ({
  user,
  authLoading,
  syncStatus,
  lastSyncedAt,
  syncError,
  onSignInGoogle,
  onSignOut,
  onManualSync,
  stats,
  onUpdateGoalMinutes,
  preferences,
  onUpdatePreferences,
  theme,
  onToggleTheme,
}) => {
  const [recordingAction, setRecordingAction] = useState<HotkeyActionId | null>(null);

  useEffect(() => {
    if (!recordingAction) return;
    const onKeyDown = (e: KeyboardEvent) => {
      e.preventDefault();
      e.stopPropagation();
      if (e.key === 'Escape') {
        setRecordingAction(null);
        return;
      }
      const binding = normalizeKeyboardEventToBinding(e);
      if (!binding) return;
      onUpdatePreferences({
        ...preferences,
        customHotkeys: {
          ...preferences.customHotkeys,
          [recordingAction]: binding,
        },
      });
      setRecordingAction(null);
    };
    window.addEventListener('keydown', onKeyDown, true);
    return () => window.removeEventListener('keydown', onKeyDown, true);
  }, [recordingAction, preferences, onUpdatePreferences]);

  const handleResetHotkeys = () => {
    onUpdatePreferences({
      ...preferences,
      customHotkeys: {},
    });
    setRecordingAction(null);
  };

  return (
    <div className="max-w-4xl mx-auto px-5 sm:px-8 py-8 space-y-8">
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-slate-50">
          设置与云端同步
        </h1>
        <p className="text-sm text-slate-500 dark:text-slate-400 mt-1">
          管理账号跨端同步、每日练习目标、语音与查词偏好，以及自定义快捷键。
        </p>
      </div>

      {/* Section 1: Enjoy Account & Firebase Cloud Sync */}
      <section className="rounded-xl border border-slate-200/90 dark:border-slate-800 bg-white dark:bg-[#131620] p-6 space-y-5">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="space-y-1">
            <h2 className="text-base font-bold text-slate-900 dark:text-slate-100">
              账号与跨端云同步
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
              本地音频与录音通过浏览器 IndexedDB 持久化存储；登录 Google 账号后，生词本、每日进度、Craft 创作与素材学习位置将自动同步至云端。
            </p>
          </div>

          {user ? (
            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={onManualSync}
                disabled={syncStatus === 'syncing'}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-semibold border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-50 whitespace-nowrap"
              >
                {syncStatus === 'syncing' ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <RefreshCw className="h-3.5 w-3.5" />
                )}
                立即同步
              </button>
              <button
                type="button"
                onClick={onSignOut}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-semibold text-slate-600 dark:text-slate-300 hover:bg-rose-500/10 hover:text-rose-600 dark:hover:text-rose-400 whitespace-nowrap"
              >
                <LogOut className="h-3.5 w-3.5" />
                退出登录
              </button>
            </div>
          ) : (
            <button
              type="button"
              onClick={onSignInGoogle}
              disabled={authLoading}
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold transition-colors disabled:opacity-50 whitespace-nowrap shrink-0"
            >
              {authLoading ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <LogIn className="h-3.5 w-3.5" />
              )}
              使用 Google 账号登录并开启云同步
            </button>
          )}
        </div>

        <div className="pt-4 border-t border-slate-100 dark:border-slate-800/80 flex flex-wrap items-center justify-between gap-3 text-xs">
          {user ? (
            <div className="flex items-center gap-3">
              {user.photoURL ? (
                <img
                  src={user.photoURL}
                  alt={user.displayName || '用户头像'}
                  referrerPolicy="no-referrer"
                  className="h-9 w-9 rounded-full object-cover border border-slate-200 dark:border-slate-700"
                />
              ) : (
                <div className="h-9 w-9 rounded-full bg-indigo-600 text-white flex items-center justify-center font-bold text-sm">
                  {(user.displayName || user.email || 'E').slice(0, 1).toUpperCase()}
                </div>
              )}
              <div>
                <p className="font-semibold text-slate-900 dark:text-slate-100">
                  {user.displayName || 'Enjoy 学习者'}
                </p>
                <p className="text-slate-500 dark:text-slate-400">{user.email}</p>
              </div>
            </div>
          ) : (
            <div className="flex items-center gap-2 text-slate-500 dark:text-slate-400">
              <CloudOff className="h-4 w-4 shrink-0" />
              <span>当前处于本地离线优先模式（所有练习数据保存在本设备浏览器中）</span>
            </div>
          )}

          {user && (
            <div className="flex items-center gap-1.5 text-slate-500 dark:text-slate-400 tabular-nums">
              <Cloud className="h-4 w-4 text-emerald-600 dark:text-emerald-400" />
              <span>
                {syncStatus === 'syncing'
                  ? '正在同步云端数据...'
                  : lastSyncedAt
                  ? `上次同步：${new Date(lastSyncedAt).toLocaleTimeString('zh-CN', {
                      hour: '2-digit',
                      minute: '2-digit',
                    })}`
                  : '云端同步已就绪'}
              </span>
            </div>
          )}
        </div>

        {syncError && (
          <p className="text-xs text-rose-600 dark:text-rose-400">{syncError}</p>
        )}
      </section>

      {/* Section 2: Practice & Language Preferences */}
      <section className="rounded-xl border border-slate-200/90 dark:border-slate-800 bg-white dark:bg-[#131620] p-6 space-y-6">
        <div>
          <h2 className="text-base font-bold text-slate-900 dark:text-slate-100">
            学习目标与语音偏好
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            修改后即时生效，工作室、Craft 与语境查词将默认使用这些配置。
          </p>
        </div>

        {/* Daily Goal */}
        <div className="space-y-2.5">
          <div className="flex items-center justify-between text-sm">
            <span className="font-semibold text-slate-800 dark:text-slate-200">
              每日练习目标（分钟）
            </span>
            <span className="font-mono-tabular text-xs font-semibold text-indigo-600 dark:text-indigo-400">
              {stats.goalMinutes} 分钟 / 天
            </span>
          </div>
          <div className="flex flex-wrap items-center gap-2" role="group" aria-label="每日练习目标选项">
            {GOAL_PRESETS.map((mins) => {
              const active = stats.goalMinutes === mins;
              return (
                <button
                  key={mins}
                  type="button"
                  onClick={() => onUpdateGoalMinutes(mins)}
                  aria-pressed={active}
                  className={`px-3.5 py-2 rounded-lg text-xs font-mono-tabular font-semibold border transition-colors whitespace-nowrap ${
                    active
                      ? 'border-indigo-500 bg-indigo-50 dark:bg-indigo-500/15 text-indigo-700 dark:text-indigo-300'
                      : 'border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800'
                  }`}
                >
                  {mins} 分钟
                </button>
              );
            })}
          </div>
        </div>

        {/* Grid of Selects */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-5 pt-4 border-t border-slate-100 dark:border-slate-800/80">
          <div className="space-y-1.5">
            <label
              htmlFor="pref-playback-rate"
              className="block text-xs font-semibold text-slate-700 dark:text-slate-300"
            >
              工作室默认播放倍速
            </label>
            <select
              id="pref-playback-rate"
              value={preferences.defaultPlaybackRate}
              onChange={(e) =>
                onUpdatePreferences({
                  ...preferences,
                  defaultPlaybackRate: Number(e.target.value),
                })
              }
              className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#171B28] px-3 py-2 text-sm text-slate-900 dark:text-slate-100"
            >
              {SPEED_OPTIONS.map((rate) => (
                <option key={rate} value={rate}>
                  {rate}× 语速
                </option>
              ))}
            </select>
          </div>

          <div className="space-y-1.5">
            <label
              htmlFor="pref-tts-voice"
              className="block text-xs font-semibold text-slate-700 dark:text-slate-300"
            >
              默认 AI 朗读发音人
            </label>
            <select
              id="pref-tts-voice"
              value={preferences.preferredVoice}
              onChange={(e) =>
                onUpdatePreferences({
                  ...preferences,
                  preferredVoice: e.target.value as VoiceOption,
                })
              }
              className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#171B28] px-3 py-2 text-sm text-slate-900 dark:text-slate-100"
            >
              {VOICE_OPTIONS.map((v) => (
                <option key={v.id} value={v.id}>
                  {v.label}
                </option>
              ))}
            </select>
          </div>

          <div className="space-y-1.5">
            <label
              htmlFor="pref-lookup-lang"
              className="block text-xs font-semibold text-slate-700 dark:text-slate-300"
            >
              语境查词释义语言（支持多语种）
            </label>
            <select
              id="pref-lookup-lang"
              value={preferences.lookupLanguage}
              onChange={(e) =>
                onUpdatePreferences({
                  ...preferences,
                  lookupLanguage: e.target.value as LookupLanguage,
                })
              }
              className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#171B28] px-3 py-2 text-sm text-slate-900 dark:text-slate-100"
            >
              {LOOKUP_LANG_OPTIONS.map((lang) => (
                <option key={lang.id} value={lang.id}>
                  {lang.label}
                </option>
              ))}
            </select>
          </div>

          <div className="space-y-1.5">
            <label
              htmlFor="pref-ui-locale"
              className="block text-xs font-semibold text-slate-700 dark:text-slate-300"
            >
              界面语言偏好
            </label>
            <select
              id="pref-ui-locale"
              value={preferences.uiLocale}
              onChange={(e) =>
                onUpdatePreferences({
                  ...preferences,
                  uiLocale: e.target.value as UiLocale,
                })
              }
              className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#171B28] px-3 py-2 text-sm text-slate-900 dark:text-slate-100"
            >
              <option value="zh-CN">简体中文</option>
              <option value="en">English (Bilingual Labels)</option>
            </select>
          </div>
        </div>

        {/* Toggles: IPA & Theme */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-4 border-t border-slate-100 dark:border-slate-800/80">
          <div className="flex items-center justify-between gap-4 p-4 rounded-xl bg-slate-50/70 dark:bg-[#171B28] border border-slate-200/70 dark:border-slate-800">
            <div>
              <p className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                默认开启逐词 IPA 音标
              </p>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                进入工作室和 Craft 时自动在单词上方标注音标
              </p>
            </div>
            <button
              type="button"
              role="switch"
              aria-checked={preferences.showIpaByDefault}
              aria-label="切换默认显示逐词 IPA 音标"
              onClick={() =>
                onUpdatePreferences({
                  ...preferences,
                  showIpaByDefault: !preferences.showIpaByDefault,
                })
              }
              className={`relative inline-flex h-6 w-11 shrink-0 rounded-full transition-colors ${
                preferences.showIpaByDefault
                  ? 'bg-indigo-600'
                  : 'bg-slate-300 dark:bg-slate-700'
              }`}
            >
              <span
                className={`inline-block h-5 w-5 transform rounded-full bg-white shadow transition-transform mt-0.5 ${
                  preferences.showIpaByDefault ? 'translate-x-5.5' : 'translate-x-0.5'
                }`}
              />
            </button>
          </div>

          <div className="flex items-center justify-between gap-4 p-4 rounded-xl bg-slate-50/70 dark:bg-[#171B28] border border-slate-200/70 dark:border-slate-800">
            <div>
              <p className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                外观主题
              </p>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                当前：{theme === 'dark' ? '深色护眼模式' : '浅色纸感模式'}
              </p>
            </div>
            <button
              type="button"
              onClick={onToggleTheme}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#131620] text-xs font-semibold text-slate-700 dark:text-slate-200 whitespace-nowrap shrink-0"
            >
              {theme === 'dark' ? <Sun className="h-3.5 w-3.5" /> : <Moon className="h-3.5 w-3.5" />}
              {theme === 'dark' ? '切至浅色' : '切至深色'}
            </button>
          </div>
        </div>
      </section>

      {/* Section 3: Custom Keyboard Shortcuts */}
      <section className="rounded-xl border border-slate-200/90 dark:border-slate-800 bg-white dark:bg-[#131620] p-6 space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-bold text-slate-900 dark:text-slate-100 flex items-center gap-2">
              <Keyboard className="h-4 w-4 text-indigo-600 dark:text-indigo-400" />
              自定义快捷键
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              点击任意按键按钮后按下新键即可重新绑定，按 Esc 取消录入。
            </p>
          </div>
          <button
            type="button"
            onClick={handleResetHotkeys}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap shrink-0"
          >
            <RotateCcw className="h-3.5 w-3.5" />
            恢复默认快捷键
          </button>
        </div>

        <div className="divide-y divide-slate-100 dark:divide-slate-800/80">
          {HOTKEY_DEFINITIONS.map((def) => {
            const currentKey = resolveHotkey(def.id, preferences.customHotkeys);
            const isListening = recordingAction === def.id;
            return (
              <div
                key={def.id}
                className="py-3 flex items-center justify-between gap-4"
              >
                <div>
                  <p className="text-sm font-medium text-slate-800 dark:text-slate-200">
                    {def.labelZh}
                  </p>
                  <p className="text-xs text-slate-400 dark:text-slate-500">
                    {def.category === 'studio' ? '工作室快捷键' : '全局快捷键'} · {def.labelEn}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setRecordingAction(isListening ? null : def.id)}
                  className={`min-w-[84px] px-3 py-1.5 rounded-lg font-mono-tabular text-xs font-semibold border transition-colors whitespace-nowrap shrink-0 ${
                    isListening
                      ? 'border-indigo-500 bg-indigo-600 text-white'
                      : 'border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#171B28] text-slate-800 dark:text-slate-200 hover:border-indigo-400'
                  }`}
                  aria-label={`重新绑定快捷键：${def.labelZh}`}
                >
                  {isListening ? '请按键...' : formatHotkeyLabel(currentKey)}
                </button>
              </div>
            );
          })}
        </div>
      </section>
    </div>
  );
};
