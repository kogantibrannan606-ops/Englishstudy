import React, { useState } from 'react';
import { ArrowRight, BookOpen, Headphones, Loader2, Volume2 } from 'lucide-react';
import type { Course, Ebook, MediaItem } from '../../types/enjoy';
import { fetchTtsAudioUrl } from '../../services/api';
import { splitTextIntoSegments } from '../../engine/assessment';

interface CoursesReadingViewProps {
  courses: Course[];
  ebooks: Ebook[];
  onSendToStudio: (media: MediaItem) => void;
  onLookupWord: (word: string, contextSentence: string, sourceTitle: string) => void;
}

export const CoursesReadingView: React.FC<CoursesReadingViewProps> = ({
  courses,
  ebooks,
  onSendToStudio,
  onLookupWord,
}) => {
  const [section, setSection] = useState<'courses' | 'ebooks'>('courses');
  const [selectedCourseId, setSelectedCourseId] = useState(courses[0]?.id || '');
  const [selectedEbookId, setSelectedEbookId] = useState(ebooks[0]?.id || '');
  const [playingId, setPlayingId] = useState<string | null>(null);
  const [readSpeed, setReadSpeed] = useState<number>(0.9);

  const activeCourse =
    courses.find((c) => c.id === selectedCourseId) || courses[0];
  const activeEbook =
    ebooks.find((b) => b.id === selectedEbookId) || ebooks[0];

  const speakText = async (id: string, text: string) => {
    setPlayingId(id);
    try {
      const url = await fetchTtsAudioUrl(text, 'Kore');
      const audio = new Audio(url);
      audio.playbackRate = readSpeed;
      audio.onended = () => setPlayingId(null);
      audio.onerror = () => setPlayingId(null);
      await audio.play();
    } catch {
      if ('speechSynthesis' in window) {
        window.speechSynthesis.cancel();
        const utter = new SpeechSynthesisUtterance(text);
        utter.lang = 'en-US';
        utter.rate = readSpeed;
        utter.onend = () => setPlayingId(null);
        utter.onerror = () => setPlayingId(null);
        window.speechSynthesis.speak(utter);
      } else {
        setPlayingId(null);
      }
    }
  };

  const launchCourseLessonInStudio = (course: Course, lessonIdx: number) => {
    const lesson = course.lessons[lessonIdx];
    if (!lesson) return;
    const dur = lesson.segments.reduce((acc, s) => Math.max(acc, s.endSec), 10);
    onSendToStudio({
      id: `media-course-${lesson.id}-${Date.now()}`,
      title: `${course.title.split('·')[0].trim()} · ${lesson.title}`,
      subtitle: lesson.subtitle,
      sourceLabel: '精选课程',
      kind: 'course',
      language: 'EN',
      durationSec: Math.ceil(dur),
      coverUrl: course.coverUrl,
      voiceName: 'Kore',
      lastSegmentIndex: 0,
      lastMode: 'shadowing',
      updatedAt: new Date().toISOString(),
      segments: lesson.segments,
    });
  };

  const launchEbookInStudio = (ebook: Ebook) => {
    const combinedEn = ebook.paragraphs.map((p) => p.en).join(' ');
    const combinedZh = ebook.paragraphs.map((p) => p.zh).join(' ');
    const segments = splitTextIntoSegments(combinedEn, combinedZh, `eb-${ebook.id}`);
    const dur = segments.reduce((acc, s) => Math.max(acc, s.endSec), 12);
    onSendToStudio({
      id: `media-ebook-${ebook.id}-${Date.now()}`,
      title: `${ebook.title} · 精读跟读`,
      subtitle: ebook.chapterTitle,
      sourceLabel: '电子书精读',
      kind: 'audio',
      language: 'EN',
      durationSec: Math.ceil(dur),
      coverUrl: ebook.coverUrl,
      voiceName: 'Zephyr',
      lastSegmentIndex: 0,
      lastMode: 'shadowing',
      updatedAt: new Date().toISOString(),
      segments,
    });
  };

  const renderClickableEnglish = (text: string, sourceTitle: string) => {
    return text.split(/(\s+)/).map((part, idx) => {
      if (/^\s+$/.test(part)) return <React.Fragment key={idx}>{part}</React.Fragment>;
      const clean = part.replace(/^[^a-zA-Z']+|[^a-zA-Z']+$/g, '');
      if (!clean) return <span key={idx}>{part}</span>;
      return (
        <button
          key={idx}
          type="button"
          onClick={() => onLookupWord(clean, text, sourceTitle)}
          className="inline rounded px-0.5 -mx-0.5 hover:bg-indigo-500/15 hover:text-indigo-700 dark:hover:text-indigo-300 transition-colors cursor-pointer"
        >
          {part}
        </button>
      );
    });
  };

  return (
    <div className="max-w-6xl mx-auto px-5 sm:px-8 py-8 space-y-8">
      {/* Header & Section Switch */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-slate-50">
            精选课程与电子书精读
          </h1>
          <p className="text-sm text-slate-500 dark:text-slate-400 mt-1">
            实用场景课程逐句跟读，以及经典英文电子书与《人人都能用英语》边听边读。
          </p>
        </div>

        <div
          className="flex items-center p-1 rounded-lg bg-slate-100 dark:bg-slate-800/90 self-start"
          role="tablist"
          aria-label="课程与精读切换"
        >
          <button
            type="button"
            role="tab"
            aria-selected={section === 'courses'}
            onClick={() => setSection('courses')}
            className={`px-4 py-1.5 rounded-md text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
              section === 'courses'
                ? 'bg-white dark:bg-[#1A1F2E] text-indigo-600 dark:text-indigo-300 shadow-xs'
                : 'text-slate-600 dark:text-slate-400'
            }`}
          >
            精选课程
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={section === 'ebooks'}
            onClick={() => setSection('ebooks')}
            className={`px-4 py-1.5 rounded-md text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
              section === 'ebooks'
                ? 'bg-white dark:bg-[#1A1F2E] text-indigo-600 dark:text-indigo-300 shadow-xs'
                : 'text-slate-600 dark:text-slate-400'
            }`}
          >
            电子书 · 边听边读
          </button>
        </div>
      </div>

      {section === 'courses' && activeCourse ? (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* Course List (4 cols) */}
          <div className="lg:col-span-4 space-y-3">
            {courses.map((course) => {
              const isSelected = course.id === activeCourse.id;
              return (
                <button
                  key={course.id}
                  type="button"
                  onClick={() => setSelectedCourseId(course.id)}
                  className={`w-full text-left p-4 rounded-xl border transition-colors space-y-1.5 ${
                    isSelected
                      ? 'border-indigo-400 dark:border-indigo-500 bg-indigo-50/50 dark:bg-indigo-500/10'
                      : 'border-slate-200/90 dark:border-slate-800 bg-white dark:bg-[#131620] hover:border-slate-300 dark:hover:border-slate-700'
                  }`}
                >
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    {course.category} · {course.level}
                  </p>
                  <h2 className="text-sm font-bold text-slate-900 dark:text-slate-100">
                    {course.title}
                  </h2>
                  <p className="text-xs text-slate-500 dark:text-slate-400 line-clamp-2 leading-relaxed">
                    {course.description}
                  </p>
                </button>
              );
            })}
          </div>

          {/* Active Course Chapters & Sentences (8 cols) */}
          <div className="lg:col-span-8 space-y-5">
            {activeCourse.lessons.map((lesson, lIdx) => (
              <div
                key={lesson.id}
                className="rounded-xl border border-slate-200/90 dark:border-slate-800 bg-white dark:bg-[#131620] overflow-hidden"
              >
                <div className="px-6 py-4 border-b border-slate-200/80 dark:border-slate-800 flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <h3 className="text-base font-bold text-slate-900 dark:text-slate-100">
                      {lesson.title}
                    </h3>
                    <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 tabular-nums">
                      {lesson.subtitle} · 共 {lesson.segments.length} 句实战例句
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => launchCourseLessonInStudio(activeCourse, lIdx)}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold whitespace-nowrap shrink-0"
                  >
                    <Headphones className="h-3.5 w-3.5" />
                    整章送入工作室跟读
                  </button>
                </div>

                <ul className="divide-y divide-slate-100 dark:divide-slate-800/80">
                  {lesson.segments.map((seg) => (
                    <li
                      key={seg.id}
                      className="px-6 py-4 flex items-start justify-between gap-4"
                    >
                      <div className="space-y-1 min-w-0">
                        <p className="text-sm sm:text-base font-medium text-slate-900 dark:text-slate-100">
                          {renderClickableEnglish(seg.text, activeCourse.title)}
                        </p>
                        <p className="text-xs text-slate-500 dark:text-slate-400">
                          {seg.translation}
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => speakText(seg.id, seg.text)}
                        className="p-2 rounded-lg border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:text-indigo-600 dark:hover:text-indigo-400 hover:bg-slate-50 dark:hover:bg-slate-800 shrink-0"
                        aria-label={`朗读例句：${seg.text}`}
                      >
                        {playingId === seg.id ? (
                          <Loader2 className="h-4 w-4 animate-spin text-indigo-600" />
                        ) : (
                          <Volume2 className="h-4 w-4" />
                        )}
                      </button>
                    </li>
                  ))}
                </ul>
              </div>
            ))}
          </div>
        </div>
      ) : activeEbook ? (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* E-Book Shelf (4 cols) */}
          <div className="lg:col-span-4 space-y-3">
            {ebooks.map((book) => {
              const isSelected = book.id === activeEbook.id;
              return (
                <button
                  key={book.id}
                  type="button"
                  onClick={() => setSelectedEbookId(book.id)}
                  className={`w-full text-left p-4 rounded-xl border transition-colors flex gap-4 items-center ${
                    isSelected
                      ? 'border-indigo-400 dark:border-indigo-500 bg-indigo-50/50 dark:bg-indigo-500/10'
                      : 'border-slate-200/90 dark:border-slate-800 bg-white dark:bg-[#131620] hover:border-slate-300 dark:hover:border-slate-700'
                  }`}
                >
                  <div className="w-14 h-20 rounded-md overflow-hidden bg-slate-200 dark:bg-slate-800 shrink-0">
                    {book.coverUrl ? (
                      <img
                        src={book.coverUrl}
                        alt={book.title}
                        referrerPolicy="no-referrer"
                        className="w-full h-full object-cover"
                      />
                    ) : (
                      <div className="w-full h-full flex items-center justify-center">
                        <BookOpen className="h-5 w-5 text-slate-400" />
                      </div>
                    )}
                  </div>
                  <div className="min-w-0 space-y-1">
                    <h2 className="text-sm font-bold text-slate-900 dark:text-slate-100 truncate">
                      {book.title}
                    </h2>
                    <p className="text-xs text-slate-500 dark:text-slate-400 truncate">
                      {book.author}
                    </p>
                    <p className="text-xs font-mono-tabular text-indigo-600 dark:text-indigo-400">
                      已读 {book.progressPercent}%
                    </p>
                  </div>
                </button>
              );
            })}
          </div>

          {/* Synchronized Editorial Reader (8 cols) */}
          <article className="lg:col-span-8 rounded-xl border border-slate-200/90 dark:border-slate-800 bg-white dark:bg-[#131620] overflow-hidden">
            <div className="px-6 py-4 border-b border-slate-200/80 dark:border-slate-800 flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="text-lg font-bold text-slate-900 dark:text-slate-50">
                  {activeEbook.title}
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  {activeEbook.chapterTitle} · 点击任意英文单词即刻语境查词
                </p>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() =>
                    setReadSpeed((s) => (s === 0.75 ? 0.9 : s === 0.9 ? 1.0 : 0.75))
                  }
                  className="px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 font-mono-tabular text-xs font-semibold text-slate-700 dark:text-slate-200"
                  aria-label={`当前朗读倍速 ${readSpeed} 倍`}
                >
                  {readSpeed}×
                </button>
                <button
                  type="button"
                  onClick={() => launchEbookInStudio(activeEbook)}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold whitespace-nowrap"
                >
                  送入工作室跟读
                  <ArrowRight className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>

            <div className="p-6 sm:p-8 space-y-8">
              {activeEbook.paragraphs.map((para) => (
                <div key={para.id} className="space-y-2.5">
                  <div className="flex items-start justify-between gap-4">
                    <p className="font-editorial text-lg sm:text-[19px] leading-relaxed text-slate-900 dark:text-slate-100">
                      {renderClickableEnglish(para.en, activeEbook.title)}
                    </p>
                    <button
                      type="button"
                      onClick={() => speakText(para.id, para.en)}
                      className="p-2 rounded-lg text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800 hover:text-indigo-600 dark:hover:text-indigo-400 shrink-0 mt-0.5"
                      aria-label="边听边读当前段落"
                    >
                      {playingId === para.id ? (
                        <Loader2 className="h-4 w-4 animate-spin text-indigo-600" />
                      ) : (
                        <Volume2 className="h-4 w-4" />
                      )}
                    </button>
                  </div>
                  <p className="text-sm leading-relaxed text-slate-600 dark:text-slate-400">
                    {para.zh}
                  </p>
                  {para.note && (
                    <p className="text-xs text-slate-500 dark:text-slate-400 bg-slate-50 dark:bg-[#171B28] px-3.5 py-2 rounded-lg">
                      精读批注：{para.note}
                    </p>
                  )}
                </div>
              ))}
            </div>
          </article>
        </div>
      ) : null}
    </div>
  );
};
