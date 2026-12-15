import React, { useMemo, useState } from 'react';
import {
  FileAudio,
  Film,
  Headphones,
  Loader2,
  Plus,
  Search,
  Sparkles,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import type { MediaItem, MediaKind } from '../../types/enjoy';
import {
  formatTimestamp,
  parseSrtToSegments,
  splitTextIntoSegments,
} from '../../engine/assessment';
import { blobToBase64, requestAudioTranscription } from '../../services/api';
import { saveBlobRecord } from '../../services/blobDb';

interface LibraryViewProps {
  mediaLibrary: MediaItem[];
  onOpenStudio: (mediaId: string) => void;
  onAddMedia: (item: MediaItem) => void;
  onDeleteMedia: (mediaId: string) => void;
  importModalOpen: boolean;
  onSetImportModalOpen: (open: boolean) => void;
}

const FILTER_TABS: { id: 'all' | MediaKind; label: string }[] = [
  { id: 'all', label: '全部素材' },
  { id: 'video', label: '视频' },
  { id: 'audio', label: '音频' },
  { id: 'craft', label: 'Craft 创作' },
];

export const LibraryView: React.FC<LibraryViewProps> = ({
  mediaLibrary,
  onOpenStudio,
  onAddMedia,
  onDeleteMedia,
  importModalOpen,
  onSetImportModalOpen,
}) => {
  const [filter, setFilter] = useState<'all' | MediaKind>('all');
  const [searchQuery, setSearchQuery] = useState('');

  // Import Modal State
  const [importTab, setImportTab] = useState<'file' | 'text'>('file');
  const [customTitle, setCustomTitle] = useState('');
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [srtText, setSrtText] = useState('');
  const [pasteEnglish, setPasteEnglish] = useState('');
  const [pasteChinese, setPasteChinese] = useState('');
  const [isImporting, setIsImporting] = useState(false);
  const [importError, setImportError] = useState<string | null>(null);

  const filteredItems = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return mediaLibrary.filter((item) => {
      if (filter !== 'all' && item.kind !== filter) return false;
      if (!q) return true;
      return (
        item.title.toLowerCase().includes(q) ||
        (item.subtitle || '').toLowerCase().includes(q) ||
        item.sourceLabel.toLowerCase().includes(q)
      );
    });
  }, [mediaLibrary, filter, searchQuery]);

  const handleSrtFileChange = async (file: File | null) => {
    if (!file) return;
    const text = await file.text();
    setSrtText(text);
  };

  const probeMediaDuration = (file: File): Promise<number> => {
    return new Promise((resolve) => {
      const url = URL.createObjectURL(file);
      const el = document.createElement(file.type.startsWith('video/') ? 'video' : 'audio');
      el.preload = 'metadata';
      el.onloadedmetadata = () => {
        const dur = Number.isFinite(el.duration) && el.duration > 0 ? el.duration : 30;
        URL.revokeObjectURL(url);
        resolve(dur);
      };
      el.onerror = () => {
        URL.revokeObjectURL(url);
        resolve(30);
      };
      el.src = url;
    });
  };

  const handleImportSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setImportError(null);

    if (importTab === 'text') {
      const english = pasteEnglish.trim();
      if (!english) {
        setImportError('请粘贴至少一句英文内容。');
        return;
      }
      const segments = splitTextIntoSegments(english, pasteChinese, `txt-${Date.now()}`);
      const dur = segments.reduce((acc, s) => Math.max(acc, s.endSec), 5);
      const newMedia: MediaItem = {
        id: `media-text-${Date.now()}`,
        title: customTitle.trim() || english.slice(0, 32),
        subtitle: '自定义英文精练素材',
        sourceLabel: '文本导入',
        kind: 'audio',
        language: 'EN',
        durationSec: Math.ceil(dur),
        voiceName: 'Kore',
        lastSegmentIndex: 0,
        lastMode: 'shadowing',
        updatedAt: new Date().toISOString(),
        segments,
      };
      onAddMedia(newMedia);
      onSetImportModalOpen(false);
      setCustomTitle('');
      setPasteEnglish('');
      setPasteChinese('');
      onOpenStudio(newMedia.id);
      return;
    }

    // Local audio / video file import
    if (!selectedFile) {
      setImportError('请先选择本地音频或视频文件（支持 mp3 / wav / m4a / mp4 / webm）。');
      return;
    }

    setIsImporting(true);
    try {
      const isVideo = selectedFile.type.startsWith('video/');
      const durationSec = await probeMediaDuration(selectedFile);
      const objectUrl = URL.createObjectURL(selectedFile);
      const mediaBlobKey = `media-blob-${Date.now()}`;
      await saveBlobRecord(mediaBlobKey, selectedFile);

      let segments = srtText.trim()
        ? parseSrtToSegments(srtText, `srt-${Date.now()}`)
        : [];

      if (segments.length === 0) {
        if (selectedFile.size > 18 * 1024 * 1024) {
          throw new Error(
            '文件超过 18MB，建议同时附带 .srt 字幕文件以获得即时导入体验。'
          );
        }
        const base64 = await blobToBase64(selectedFile);
        const transcribed = await requestAudioTranscription(
          base64,
          selectedFile.type || 'audio/mp3',
          durationSec
        );
        segments = transcribed.segments;
      }

      const newMedia: MediaItem = {
        id: `media-local-${Date.now()}`,
        title: customTitle.trim() || selectedFile.name,
        subtitle: isVideo ? '本地视频 · 已离线持久化' : '本地音频 · 已离线持久化',
        sourceLabel: isVideo ? '本地视频' : '本地音频',
        kind: isVideo ? 'video' : 'audio',
        language: 'EN',
        durationSec: Math.ceil(durationSec),
        audioUrl: isVideo ? undefined : objectUrl,
        videoUrl: isVideo ? objectUrl : undefined,
        mediaBlobKey,
        lastSegmentIndex: 0,
        lastMode: 'shadowing',
        updatedAt: new Date().toISOString(),
        segments,
      };

      onAddMedia(newMedia);
      onSetImportModalOpen(false);
      setSelectedFile(null);
      setSrtText('');
      setCustomTitle('');
      onOpenStudio(newMedia.id);
    } catch (err) {
      setImportError(err instanceof Error ? err.message : '导入或 AI 转写失败，请重试。');
    } finally {
      setIsImporting(false);
    }
  };

  return (
    <div className="max-w-6xl mx-auto px-5 sm:px-8 py-8 space-y-6">
      {/* Header Row */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-slate-50">
            资料库
          </h1>
          <p className="text-sm text-slate-500 dark:text-slate-400 mt-1">
            统一管理你的音视频、剧集切片与 Craft 创作素材，无字幕时可由 AI 自动转写对齐。
          </p>
        </div>

        <button
          type="button"
          onClick={() => onSetImportModalOpen(true)}
          className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-sm font-semibold transition-colors whitespace-nowrap shrink-0"
        >
          <Plus className="h-4 w-4" />
          导入本地素材 / 文本
        </button>
      </div>

      {/* Filter Tabs + Search Bar */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div
          className="flex items-center p-1 rounded-lg bg-slate-100 dark:bg-slate-800/90 self-start"
          role="tablist"
          aria-label="按素材类型筛选"
        >
          {FILTER_TABS.map((tab) => {
            const active = filter === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => setFilter(tab.id)}
                className={`px-3.5 py-1.5 rounded-md text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
                  active
                    ? 'bg-white dark:bg-[#1A1F2E] text-slate-900 dark:text-slate-100 shadow-xs'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
                }`}
              >
                {tab.label}
              </button>
            );
          })}
        </div>

        <div className="relative w-full sm:w-72">
          <Search className="h-4 w-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <label htmlFor="library-search" className="sr-only">
            搜索资料库
          </label>
          <input
            id="library-search"
            type="search"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="搜索标题或来源..."
            className="w-full pl-9 pr-3.5 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#131620] text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-indigo-500/25 focus:border-indigo-500"
          />
        </div>
      </div>

      {/* Media Grid */}
      {filteredItems.length === 0 ? (
        <div className="py-16 text-center rounded-xl border border-dashed border-slate-200 dark:border-slate-800 space-y-3">
          <p className="text-sm font-semibold text-slate-700 dark:text-slate-300">
            没有找到匹配的素材
          </p>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            尝试切换筛选条件，或导入你自己的音视频与英文文本。
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5">
          {filteredItems.map((item) => {
            const assessedCount = item.segments.filter(
              (s) => (s.assessments?.length || 0) > 0
            ).length;
            return (
              <div
                key={item.id}
                className="group rounded-xl border border-slate-200/90 dark:border-slate-800 bg-white dark:bg-[#131620] overflow-hidden flex flex-col justify-between hover:border-indigo-300 dark:hover:border-indigo-500/50 transition-colors"
              >
                <button
                  type="button"
                  onClick={() => onOpenStudio(item.id)}
                  className="text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-indigo-500"
                >
                  <div className="aspect-[16/9] relative bg-slate-900 overflow-hidden">
                    {item.coverUrl ? (
                      <img
                        src={item.coverUrl}
                        alt={item.title}
                        referrerPolicy="no-referrer"
                        className="w-full h-full object-cover group-hover:scale-[1.03] transition-transform duration-300"
                      />
                    ) : (
                      <div className="w-full h-full flex flex-col items-center justify-center bg-gradient-to-br from-slate-800 via-indigo-950 to-slate-900 text-indigo-200 gap-2">
                        {item.kind === 'video' ? (
                          <Film className="h-8 w-8 opacity-80" />
                        ) : item.kind === 'craft' ? (
                          <Sparkles className="h-8 w-8 opacity-80" />
                        ) : (
                          <Headphones className="h-8 w-8 opacity-80" />
                        )}
                      </div>
                    )}
                    <div className="absolute inset-0 bg-gradient-to-t from-black/70 via-transparent to-transparent" />
                    <span className="absolute bottom-2.5 right-3 font-mono-tabular text-xs font-medium text-white">
                      {formatTimestamp(item.durationSec)}
                    </span>
                  </div>

                  <div className="p-4 space-y-1.5">
                    <h2 className="text-base font-bold text-slate-900 dark:text-slate-100 truncate group-hover:text-indigo-600 dark:group-hover:text-indigo-400 transition-colors">
                      {item.title}
                    </h2>
                    {item.subtitle && (
                      <p className="text-xs text-slate-500 dark:text-slate-400 truncate">
                        {item.subtitle}
                      </p>
                    )}
                    <p className="text-xs text-slate-500 dark:text-slate-400 tabular-nums pt-1">
                      {item.sourceLabel} · {item.segments.length} 句 · 已评分 {assessedCount} 句
                    </p>
                  </div>
                </button>

                <div className="px-4 py-3 border-t border-slate-100 dark:border-slate-800/80 flex items-center justify-between">
                  <button
                    type="button"
                    onClick={() => onOpenStudio(item.id)}
                    className="text-xs font-semibold text-indigo-600 dark:text-indigo-400 hover:underline"
                  >
                    打开工作室练习
                  </button>
                  {mediaLibrary.length > 1 && (
                    <button
                      type="button"
                      onClick={() => onDeleteMedia(item.id)}
                      className="p-1.5 rounded-md text-slate-400 hover:text-rose-600 dark:hover:text-rose-400 hover:bg-rose-500/10 transition-colors"
                      aria-label={`删除素材 ${item.title}`}
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Import Modal */}
      {importModalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/50 backdrop-blur-[1px]"
          role="dialog"
          aria-modal="true"
          aria-label="导入学习素材"
        >
          <div className="w-full max-w-lg rounded-2xl bg-white dark:bg-[#131620] border border-slate-200 dark:border-slate-800 shadow-2xl overflow-hidden">
            <div className="flex items-center justify-between px-6 py-4 border-b border-slate-200/80 dark:border-slate-800">
              <h2 className="text-base font-bold text-slate-900 dark:text-slate-50">
                导入素材到 Enjoy 工作室
              </h2>
              <button
                type="button"
                onClick={() => onSetImportModalOpen(false)}
                className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-slate-200"
                aria-label="关闭导入弹窗"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <form onSubmit={handleImportSubmit} className="p-6 space-y-5">
              {/* Mode Switch */}
              <div className="flex p-1 rounded-lg bg-slate-100 dark:bg-slate-800">
                <button
                  type="button"
                  onClick={() => setImportTab('file')}
                  className={`flex-1 py-2 rounded-md text-xs font-semibold transition-colors ${
                    importTab === 'file'
                      ? 'bg-white dark:bg-[#1A1F2E] text-slate-900 dark:text-slate-100 shadow-xs'
                      : 'text-slate-600 dark:text-slate-400'
                  }`}
                >
                  本地音视频 + AI 自动转写
                </button>
                <button
                  type="button"
                  onClick={() => setImportTab('text')}
                  className={`flex-1 py-2 rounded-md text-xs font-semibold transition-colors ${
                    importTab === 'text'
                      ? 'bg-white dark:bg-[#1A1F2E] text-slate-900 dark:text-slate-100 shadow-xs'
                      : 'text-slate-600 dark:text-slate-400'
                  }`}
                >
                  粘贴英文文本生成跟读
                </button>
              </div>

              <div className="space-y-1.5">
                <label
                  htmlFor="import-title"
                  className="block text-xs font-semibold text-slate-700 dark:text-slate-300"
                >
                  素材名称（可选）
                </label>
                <input
                  id="import-title"
                  type="text"
                  value={customTitle}
                  onChange={(e) => setCustomTitle(e.target.value)}
                  placeholder="留空则自动使用文件名或首句"
                  className="w-full px-3.5 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#171B28] text-sm text-slate-900 dark:text-slate-100"
                />
              </div>

              {importTab === 'file' ? (
                <div className="space-y-4">
                  <div className="space-y-1.5">
                    <label
                      htmlFor="import-media-file"
                      className="block text-xs font-semibold text-slate-700 dark:text-slate-300"
                    >
                      选择音频或视频文件（支持 MP3 / WAV / MP4 / WebM）
                    </label>
                    <label
                      htmlFor="import-media-file"
                      className="flex flex-col items-center justify-center gap-2 p-5 rounded-xl border border-dashed border-slate-300 dark:border-slate-700 bg-slate-50/70 dark:bg-[#171B28] hover:border-indigo-400 cursor-pointer transition-colors"
                    >
                      {selectedFile ? (
                        <>
                          <FileAudio className="h-6 w-6 text-indigo-600 dark:text-indigo-400" />
                          <span className="text-sm font-medium text-slate-800 dark:text-slate-200">
                            {selectedFile.name}
                          </span>
                          <span className="text-xs text-slate-500 tabular-nums">
                            {(selectedFile.size / (1024 * 1024)).toFixed(2)} MB
                          </span>
                        </>
                      ) : (
                        <>
                          <Upload className="h-6 w-6 text-slate-400" />
                          <span className="text-xs text-slate-600 dark:text-slate-400">
                            点击选择本地音视频，无字幕将调用 Gemini 自动转写并逐句对齐
                          </span>
                        </>
                      )}
                    </label>
                    <input
                      id="import-media-file"
                      type="file"
                      accept="audio/*,video/*"
                      onChange={(e) => setSelectedFile(e.target.files?.[0] || null)}
                      className="sr-only"
                    />
                  </div>

                  <div className="space-y-1.5">
                    <label
                      htmlFor="import-srt-file"
                      className="block text-xs font-semibold text-slate-700 dark:text-slate-300"
                    >
                      附带 .srt / .vtt 字幕（可选，留空则启用 AI 转写）
                    </label>
                    <input
                      id="import-srt-file"
                      type="file"
                      accept=".srt,.vtt,.txt"
                      onChange={(e) => handleSrtFileChange(e.target.files?.[0] || null)}
                      className="block w-full text-xs text-slate-500 file:mr-3 file:py-1.5 file:px-3 file:rounded-md file:border-0 file:text-xs file:font-semibold file:bg-slate-100 file:text-slate-700 dark:file:bg-slate-800 dark:file:text-slate-200"
                    />
                  </div>
                </div>
              ) : (
                <div className="space-y-3">
                  <div className="space-y-1.5">
                    <label
                      htmlFor="import-english-text"
                      className="block text-xs font-semibold text-slate-700 dark:text-slate-300"
                    >
                      英文原文（按标点自动切分为逐句跟读片段）
                    </label>
                    <textarea
                      id="import-english-text"
                      rows={4}
                      value={pasteEnglish}
                      onChange={(e) => setPasteEnglish(e.target.value)}
                      placeholder="Paste English sentences or podcast transcript here..."
                      className="w-full px-3.5 py-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#171B28] text-sm text-slate-900 dark:text-slate-100"
                    />
                  </div>
                  <div className="space-y-1.5">
                    <label
                      htmlFor="import-chinese-text"
                      className="block text-xs font-semibold text-slate-700 dark:text-slate-300"
                    >
                      中文译文（可选）
                    </label>
                    <textarea
                      id="import-chinese-text"
                      rows={2}
                      value={pasteChinese}
                      onChange={(e) => setPasteChinese(e.target.value)}
                      placeholder="可选：贴入对应中文翻译，方便双语对照"
                      className="w-full px-3.5 py-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#171B28] text-sm text-slate-900 dark:text-slate-100"
                    />
                  </div>
                </div>
              )}

              {importError && (
                <p className="text-xs text-rose-600 dark:text-rose-400">{importError}</p>
              )}

              <div className="flex items-center justify-end gap-2.5 pt-2">
                <button
                  type="button"
                  onClick={() => onSetImportModalOpen(false)}
                  className="px-4 py-2 rounded-lg text-xs font-semibold text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
                >
                  取消
                </button>
                <button
                  type="submit"
                  disabled={isImporting}
                  className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold disabled:opacity-50"
                >
                  {isImporting && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                  {isImporting ? '正在导入并对齐字幕...' : '导入并进入工作室'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
