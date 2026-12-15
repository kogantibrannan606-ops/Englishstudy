import React from 'react';
import { BookmarkCheck, BookmarkPlus, Loader2, Volume2, X } from 'lucide-react';
import type { LookupResult } from '../../types/enjoy';

interface WordLookupModalProps {
  word: string | null;
  contextSentence: string;
  loading: boolean;
  error: string | null;
  result: LookupResult | null;
  alreadySaved: boolean;
  canAppendContext?: boolean;
  onClose: () => void;
  onPlayPronunciation: (word: string) => void;
  onSaveWord: (result: LookupResult, contextSentence: string) => void;
}

export const WordLookupModal: React.FC<WordLookupModalProps> = ({
  word,
  contextSentence,
  loading,
  error,
  result,
  alreadySaved,
  canAppendContext = false,
  onClose,
  onPlayPronunciation,
  onSaveWord,
}) => {
  if (!word) return null;

  const isDisabled = alreadySaved && !canAppendContext;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/50 backdrop-blur-[1px]"
      role="dialog"
      aria-modal="true"
      aria-label={`语境查词：${word}`}
    >
      <div className="w-full max-w-lg rounded-2xl bg-white dark:bg-[#131620] border border-slate-200 dark:border-slate-800 shadow-2xl overflow-hidden">
        <div className="flex items-center justify-between px-5 py-4 border-b border-slate-200/80 dark:border-slate-800">
          <div className="flex items-center gap-2.5 min-w-0">
            <h2 className="text-lg font-bold text-slate-900 dark:text-slate-50 truncate">
              {result?.word || word}
            </h2>
            {result?.ipa && (
              <span className="font-mono-tabular text-xs text-slate-500 dark:text-slate-400">
                {result.ipa}
              </span>
            )}
            <button
              type="button"
              onClick={() => onPlayPronunciation(result?.word || word)}
              className="p-1.5 rounded-md text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800 hover:text-indigo-600 dark:hover:text-indigo-400 transition-colors"
              aria-label={`播放 ${word} 发音`}
            >
              <Volume2 className="h-4 w-4" />
            </button>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-slate-200"
            aria-label="关闭查词窗口"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="p-5 max-h-[70vh] overflow-y-auto space-y-4">
          {loading ? (
            <div className="py-10 flex flex-col items-center justify-center gap-3 text-slate-500 dark:text-slate-400">
              <Loader2 className="h-6 w-6 animate-spin text-indigo-600 dark:text-indigo-400" />
              <p className="text-sm">正在结合原句语境解析 “{word}”...</p>
            </div>
          ) : error ? (
            <div className="p-4 rounded-xl bg-rose-500/10 border border-rose-500/25 text-sm text-rose-700 dark:text-rose-300">
              {error}
            </div>
          ) : result ? (
            <>
              <div className="space-y-1.5">
                <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
                  {result.partOfSpeech} · 语境释义
                </p>
                <p className="text-base font-semibold text-slate-900 dark:text-slate-50">
                  {result.meaningZh}
                </p>
                <p className="text-sm text-slate-600 dark:text-slate-300">
                  {result.meaningEn}
                </p>
              </div>

              {result.contextualNote && (
                <div className="p-3.5 rounded-xl bg-slate-50 dark:bg-[#171B28] border border-slate-200/70 dark:border-slate-800 text-xs leading-relaxed text-slate-700 dark:text-slate-300">
                  <span className="font-semibold text-slate-900 dark:text-slate-100">本句用法：</span>
                  {result.contextualNote}
                </div>
              )}

              {result.collocations?.length > 0 && (
                <div className="space-y-1.5">
                  <p className="text-xs font-semibold text-slate-600 dark:text-slate-400">
                    高频搭配
                  </p>
                  <p className="text-sm text-slate-800 dark:text-slate-200">
                    {result.collocations.join(' · ')}
                  </p>
                </div>
              )}

              {result.examples?.length > 0 && (
                <div className="space-y-2.5 pt-2 border-t border-slate-100 dark:border-slate-800">
                  <p className="text-xs font-semibold text-slate-600 dark:text-slate-400">
                    口语例句
                  </p>
                  {result.examples.map((ex, i) => (
                    <div key={i} className="space-y-0.5 text-sm">
                      <p className="text-slate-900 dark:text-slate-100">{ex.en}</p>
                      <p className="text-xs text-slate-500 dark:text-slate-400">{ex.zh}</p>
                    </div>
                  ))}
                </div>
              )}
            </>
          ) : null}
        </div>

        <div className="px-5 py-3.5 bg-slate-50 dark:bg-[#171B28] border-t border-slate-200/80 dark:border-slate-800 flex items-center justify-between gap-3">
          <p className="text-xs text-slate-500 dark:text-slate-400 truncate">
            原句：{contextSentence}
          </p>
          {result && (
            <button
              type="button"
              disabled={isDisabled}
              onClick={() => onSaveWord(result, contextSentence)}
              className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
                isDisabled
                  ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 cursor-default'
                  : 'bg-indigo-600 hover:bg-indigo-700 text-white'
              }`}
            >
              {isDisabled ? (
                <>
                  <BookmarkCheck className="h-3.5 w-3.5" />
                  已在生词本
                </>
              ) : alreadySaved && canAppendContext ? (
                <>
                  <BookmarkPlus className="h-3.5 w-3.5" />
                  追加新语境
                </>
              ) : (
                <>
                  <BookmarkPlus className="h-3.5 w-3.5" />
                  加入生词本
                </>
              )}
            </button>
          )}
        </div>
      </div>
    </div>
  );
};
