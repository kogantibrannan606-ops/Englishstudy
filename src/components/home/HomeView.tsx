import React from 'react';
import {
  ArrowRight,
  BookOpen,
  Headphones,
  Play,
  Plus,
  Sparkles,
} from 'lucide-react';
import type { ActiveTab, DailyStats, MediaItem } from '../../types/enjoy';
import { formatTimestamp } from '../../engine/assessment';

interface HomeViewProps {
  mediaLibrary: MediaItem[];
  stats: DailyStats;
  dueVocabCount: number;
  onOpenStudio: (mediaId: string) => void;
  onNavigate: (tab: ActiveTab) => void;
  onOpenImport: () => void;
}

function getGreeting(): string {
  const hour = new Date().getHours();
  if (hour < 6) return '夜深了';
  if (hour < 12) return '早上好';
  if (hour < 18) return '下午好';
  return '晚上好';
}

export const HomeView: React.FC<HomeViewProps> = ({
  mediaLibrary,
  stats,
  dueVocabCount,
  onOpenStudio,
  onNavigate,
  onOpenImport,
}) => {
  const featured = mediaLibrary[0];
  const featuredSegment =
    featured?.segments[featured.lastSegmentIndex] || featured?.segments[0];
  const featuredProgress = featured
    ? Math.round(((featured.lastSegmentIndex + 1) / Math.max(1, featured.segments.length)) * 100)
    : 0;

  const goalPercent = Math.min(
    100,
    Math.round((stats.practicedMinutes / Math.max(1, stats.goalMinutes)) * 100)
  );
  const remainingMinutes = Math.max(0, stats.goalMinutes - stats.practicedMinutes);
  const ringCircumference = 2 * Math.PI * 30;
  const ringOffset = ringCircumference * (1 - goalPercent / 100);

  return (
    <div className="max-w-6xl mx-auto px-5 sm:px-8 py-8 space-y-10">
      {/* Top Welcome Row */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
            今天 · 别学外语，去用
          </p>
          <h1 className="mt-1 text-2xl sm:text-3xl font-bold tracking-tight text-slate-900 dark:text-slate-50 text-balance">
            {getGreeting()}，开始今天的下一句
          </h1>
        </div>
        <div className="flex items-center gap-3 shrink-0">
          <button
            type="button"
            onClick={() => onNavigate('craft')}
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg text-sm font-medium border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#151925] text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors whitespace-nowrap shrink-0"
          >
            <Sparkles className="h-4 w-4 text-indigo-600 dark:text-indigo-400" />
            创作 Craft
          </button>
          <button
            type="button"
            onClick={onOpenImport}
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg text-sm font-medium bg-indigo-600 hover:bg-indigo-700 text-white transition-colors whitespace-nowrap shrink-0"
          >
            <Plus className="h-4 w-4" />
            导入素材
          </button>
        </div>
      </div>

      {/* Focal Split: Continue Practice + Daily Goal / 1000-Hour Mastery */}
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
        {/* Dominant Focal Anchor: Continue Practice */}
        {featured && (
          <div className="lg:col-span-8 flex flex-col justify-between rounded-xl border border-slate-200/90 dark:border-slate-800 bg-white dark:bg-[#131620] overflow-hidden">
            <div className="grid grid-cols-1 md:grid-cols-12 flex-1">
              <div className="md:col-span-5 relative min-h-[200px] bg-slate-900">
                {featured.coverUrl ? (
                  <img
                    src={featured.coverUrl}
                    alt={featured.title}
                    referrerPolicy="no-referrer"
                    className="w-full h-full object-cover"
                  />
                ) : (
                  <div className="w-full h-full flex items-center justify-center bg-gradient-to-br from-indigo-950 to-slate-900 text-indigo-200">
                    <Headphones className="h-10 w-10" />
                  </div>
                )}
                <div className="absolute inset-0 bg-gradient-to-t from-black/75 via-black/20 to-transparent" />
                <div className="absolute bottom-3 left-4 right-4 text-xs text-white/90 font-mono-tabular">
                  {featured.sourceLabel} · {formatTimestamp(featured.durationSec)}
                </div>
              </div>

              <div className="md:col-span-7 p-6 flex flex-col justify-between gap-5">
                <div className="space-y-3">
                  <div className="flex items-center gap-2 text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                    <span className="font-semibold text-indigo-600 dark:text-indigo-400">
                      继续练习
                    </span>
                    <span aria-hidden="true">·</span>
                    <span>
                      第 {featured.lastSegmentIndex + 1}/{featured.segments.length} 句
                    </span>
                    <span aria-hidden="true">·</span>
                    <span>{featuredProgress}%</span>
                  </div>

                  <h2 className="text-xl font-bold tracking-tight text-slate-900 dark:text-slate-50">
                    {featured.title}
                  </h2>

                  {featuredSegment && (
                    <blockquote className="pt-1 space-y-1.5">
                      <p className="font-editorial text-[16px] leading-relaxed text-slate-800 dark:text-slate-200">
                        “{featuredSegment.text}”
                      </p>
                      {featuredSegment.translation && (
                        <p className="text-sm text-slate-500 dark:text-slate-400">
                          {featuredSegment.translation}
                        </p>
                      )}
                    </blockquote>
                  )}
                </div>

                <div className="flex items-center justify-between pt-3 border-t border-slate-100 dark:border-slate-800/80">
                  <span className="text-xs text-slate-500 dark:text-slate-400">
                    上次模式：{featured.lastMode === 'shadowing' ? '跟读' : featured.lastMode === 'dictation' ? '听写' : '精听'}
                  </span>
                  <button
                    type="button"
                    onClick={() => onOpenStudio(featured.id)}
                    className="inline-flex items-center gap-2 px-4 py-2 rounded-lg text-sm font-semibold bg-indigo-600 hover:bg-indigo-700 text-white transition-colors whitespace-nowrap shrink-0"
                  >
                    <Play className="h-3.5 w-3.5 fill-current" />
                    进入工作室跟读
                  </button>
                </div>
              </div>
            </div>
          </div>
        )}

        {/* Right Column: Daily Goal + Review Queue */}
        <div className="lg:col-span-4 flex flex-col gap-4">
          <div className="flex-1 p-5 rounded-xl border border-slate-200/90 dark:border-slate-800 bg-white dark:bg-[#131620] flex flex-col justify-between gap-4">
            <div className="flex items-center gap-4">
              <div className="relative h-18 w-18 shrink-0">
                <svg className="h-18 w-18 -rotate-90" viewBox="0 0 72 72" aria-hidden="true">
                  <circle
                    cx="36"
                    cy="36"
                    r="30"
                    fill="none"
                    strokeWidth="6"
                    className="stroke-slate-100 dark:stroke-slate-800"
                  />
                  <circle
                    cx="36"
                    cy="36"
                    r="30"
                    fill="none"
                    strokeWidth="6"
                    strokeLinecap="round"
                    strokeDasharray={ringCircumference}
                    strokeDashoffset={ringOffset}
                    className="stroke-indigo-600 dark:stroke-indigo-400 transition-all duration-300"
                  />
                </svg>
                <div className="absolute inset-0 flex flex-col items-center justify-center">
                  <span className="font-mono-tabular text-base font-bold text-slate-900 dark:text-slate-50">
                    {stats.practicedMinutes}
                  </span>
                  <span className="text-[10px] text-slate-400">
                    / {stats.goalMinutes}分
                  </span>
                </div>
              </div>

              <div className="space-y-1 min-w-0">
                <p className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                  今日练习目标
                </p>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  {remainingMinutes > 0
                    ? `再练 ${remainingMinutes} 分钟即可达标`
                    : '今日目标已完成，保持手感'}
                </p>
                <p className="text-xs font-medium text-indigo-600 dark:text-indigo-400 tabular-nums pt-0.5">
                  已连续 {stats.streakDays} 天 · 累计 {stats.totalRecordings} 次录音
                </p>
              </div>
            </div>

            <div className="pt-3 border-t border-slate-100 dark:border-slate-800/80 flex items-center justify-between text-xs text-slate-500 dark:text-slate-400 tabular-nums">
              <span>1,000 小时刻意练习进度</span>
              <span className="font-mono-tabular font-semibold text-slate-700 dark:text-slate-200">
                {stats.totalHours.toFixed(1)}h / 1000h
              </span>
            </div>
          </div>

          <div className="p-5 rounded-xl border border-slate-200/90 dark:border-slate-800 bg-white dark:bg-[#131620] flex items-center justify-between gap-4">
            <div className="space-y-1 min-w-0">
              <p className="text-xs text-slate-500 dark:text-slate-400">
                生词本间隔重复 · SM-2
              </p>
              <p className="text-base font-bold text-slate-900 dark:text-slate-100 tabular-nums">
                {dueVocabCount > 0 ? `今日待复习 ${dueVocabCount} 词` : '今日复习已全部清空'}
              </p>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('vocabulary')}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-semibold border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors whitespace-nowrap shrink-0"
            >
              去复习
              <ArrowRight className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>
      </section>

      {/* Recent Media Library Grid */}
      <section className="space-y-4">
        <div className="flex items-center justify-between">
          <div>
            <h2 className="text-lg font-bold tracking-tight text-slate-900 dark:text-slate-100">
              最近素材
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              包含来自 everyone-can-use-english 原版示例音频与精选影视精听素材
            </p>
          </div>
          <button
            type="button"
            onClick={() => onNavigate('library')}
            className="text-sm font-medium text-indigo-600 dark:text-indigo-400 hover:underline whitespace-nowrap shrink-0"
          >
            打开资料库
          </button>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5">
          {mediaLibrary.slice(0, 4).map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => onOpenStudio(item.id)}
              className="group text-left rounded-xl border border-slate-200/90 dark:border-slate-800 bg-white dark:bg-[#131620] overflow-hidden hover:border-indigo-300 dark:hover:border-indigo-500/60 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500"
            >
              <div className="aspect-[16/10] relative bg-slate-100 dark:bg-slate-900 overflow-hidden">
                {item.coverUrl ? (
                  <img
                    src={item.coverUrl}
                    alt={item.title}
                    referrerPolicy="no-referrer"
                    className="w-full h-full object-cover group-hover:scale-[1.03] transition-transform duration-300"
                  />
                ) : (
                  <div className="w-full h-full flex flex-col justify-between bg-gradient-to-br from-[#171C2E] via-[#1E2440] to-[#111420] text-slate-100 p-4">
                    <div className="flex items-center justify-between text-[11px] font-mono-tabular text-indigo-300/90">
                      <span>{item.kind === 'video' ? 'SCENE DIALOGUE' : 'CRAFT STUDIO'}</span>
                      <Headphones className="h-3.5 w-3.5 opacity-80" />
                    </div>
                    <p className="font-editorial text-xs leading-relaxed text-slate-200/90 line-clamp-2 pr-8">
                      “{item.segments[item.lastSegmentIndex]?.text || item.segments[0]?.text}”
                    </p>
                  </div>
                )}
                <div className="absolute inset-0 bg-gradient-to-t from-black/65 via-transparent to-transparent pointer-events-none" />
                <span className="absolute bottom-2.5 right-3 font-mono-tabular text-xs font-medium text-white/95">
                  {formatTimestamp(item.durationSec)}
                </span>
              </div>
              <div className="p-4 space-y-1.5">
                <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100 truncate group-hover:text-indigo-600 dark:group-hover:text-indigo-400 transition-colors">
                  {item.title}
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400 truncate tabular-nums">
                  {item.language} · {item.sourceLabel} · {item.segments.length} 句
                </p>
              </div>
            </button>
          ))}
        </div>
      </section>

      {/* Enjoy Three-Pillar Quick Entry Strip */}
      <section className="grid grid-cols-1 md:grid-cols-3 gap-5 pt-2 border-t border-slate-200/70 dark:border-slate-800/70">
        <button
          type="button"
          onClick={() => onNavigate('craft')}
          className="p-5 rounded-xl border border-slate-200/90 dark:border-slate-800 bg-white dark:bg-[#131620] text-left hover:border-indigo-300 dark:hover:border-indigo-500/50 transition-colors space-y-2"
        >
          <div className="flex items-center justify-between">
            <span className="text-sm font-bold text-slate-900 dark:text-slate-100">
              创作 Craft
            </span>
            <Sparkles className="h-4 w-4 text-indigo-600 dark:text-indigo-400" />
          </div>
          <p className="text-xs leading-relaxed text-slate-500 dark:text-slate-400">
            把今天想说的中文直接改写成自然、口语或正式的地道英文，生成母语朗读并一键跟读。
          </p>
        </button>

        <button
          type="button"
          onClick={() => onNavigate('courses')}
          className="p-5 rounded-xl border border-slate-200/90 dark:border-slate-800 bg-white dark:bg-[#131620] text-left hover:border-indigo-300 dark:hover:border-indigo-500/50 transition-colors space-y-2"
        >
          <div className="flex items-center justify-between">
            <span className="text-sm font-bold text-slate-900 dark:text-slate-100">
              精选课程与电子书精读
            </span>
            <BookOpen className="h-4 w-4 text-indigo-600 dark:text-indigo-400" />
          </div>
          <p className="text-xs leading-relaxed text-slate-500 dark:text-slate-400">
            旅行、职场实战课程与《傲慢与偏见》《人人都能用英语》边听边读，点击生词即查即存。
          </p>
        </button>

        <button
          type="button"
          onClick={() => onNavigate('speak')}
          className="p-5 rounded-xl border border-slate-200/90 dark:border-slate-800 bg-white dark:bg-[#131620] text-left hover:border-indigo-300 dark:hover:border-indigo-500/50 transition-colors space-y-2"
        >
          <div className="flex items-center justify-between">
            <span className="text-sm font-bold text-slate-900 dark:text-slate-100">
              AI 场景对话练习
            </span>
            <ArrowRight className="h-4 w-4 text-indigo-600 dark:text-indigo-400" />
          </div>
          <p className="text-xs leading-relaxed text-slate-500 dark:text-slate-400">
            咖啡馆点单、跨国站会与全英文面试热身，实时获取更地道的母语改写建议。
          </p>
        </button>
      </section>
    </div>
  );
};
