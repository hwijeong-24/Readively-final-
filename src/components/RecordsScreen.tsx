import React, { useEffect, useState } from 'react';
import { User } from 'firebase/auth';
import {
  ArrowLeft,
  BookOpen,
  Calendar,
  ClipboardList,
  GraduationCap,
  Heart,
  Lock,
  Search,
  Sparkles,
  User as UserIcon,
} from 'lucide-react';
import { LearningRecordItem } from '../types';
import {
  subscribeMyLearningRecords,
  subscribeAllLearningRecords,
} from '../firebase';

interface RecordsScreenProps {
  mode: 'my' | 'teacher';
  user: User;
  studentName: string;
  isTeacher: boolean;
  onBackToCover: () => void;
  onSwitchTab: (tab: 'cover' | 'records' | 'teacher') => void;
}

export const RecordsScreen: React.FC<RecordsScreenProps> = ({
  mode,
  user,
  studentName,
  isTeacher,
  onBackToCover,
  onSwitchTab,
}) => {
  const [records, setRecords] = useState<LearningRecordItem[]>([]);
  const [loading, setLoading] = useState<boolean>(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [searchTerm, setSearchTerm] = useState<string>('');

  const effectiveMode: 'my' | 'teacher' = mode === 'teacher' && isTeacher ? 'teacher' : 'my';

  useEffect(() => {
    setLoading(true);
    setErrorMsg(null);

    if (effectiveMode === 'teacher') {
      const unsubscribe = subscribeAllLearningRecords(
        (items) => {
          setRecords(items);
          setLoading(false);
        },
        (err) => {
          setErrorMsg(err.message || 'Failed to load learning records.');
          setLoading(false);
        }
      );
      return () => unsubscribe();
    } else {
      const unsubscribe = subscribeMyLearningRecords(
        user.uid,
        (items) => {
          setRecords(items);
          setLoading(false);
        },
        (err) => {
          setErrorMsg(err.message || 'Failed to load your records.');
          setLoading(false);
        }
      );
      return () => unsubscribe();
    }
  }, [effectiveMode, user.uid]);

  const filteredRecords =
    effectiveMode === 'teacher' && searchTerm.trim()
      ? records.filter((r) =>
          r.studentName.toLowerCase().includes(searchTerm.trim().toLowerCase())
        )
      : records;

  return (
    <div className="flex-1 flex flex-col max-w-lg mx-auto w-full px-3 py-3 sm:px-4">
      {/* Top Navigation Tabs */}
      <div className="flex items-center gap-1.5 bg-amber-100/70 p-1 rounded-2xl border border-amber-200/80 mb-3">
        <button
          type="button"
          onClick={() => onSwitchTab('cover')}
          className="flex-1 py-2 px-2.5 rounded-xl text-xs font-bold text-slate-600 hover:text-slate-900 hover:bg-white/60 transition-all cursor-pointer flex items-center justify-center gap-1"
        >
          <BookOpen className="w-3.5 h-3.5" />
          <span>Story</span>
        </button>
        <button
          type="button"
          onClick={() => onSwitchTab('records')}
          className={`flex-1 py-2 px-2.5 rounded-xl text-xs font-bold transition-all cursor-pointer flex items-center justify-center gap-1 ${
            effectiveMode === 'my'
              ? 'bg-white text-amber-900 shadow-xs border border-amber-200'
              : 'text-slate-600 hover:text-slate-900 hover:bg-white/60'
          }`}
        >
          <ClipboardList className="w-3.5 h-3.5" />
          <span>My Records</span>
        </button>
        {isTeacher && (
          <button
            type="button"
            onClick={() => onSwitchTab('teacher')}
            className={`flex-1 py-2 px-2.5 rounded-xl text-xs font-bold transition-all cursor-pointer flex items-center justify-center gap-1 ${
              effectiveMode === 'teacher'
                ? 'bg-indigo-600 text-white shadow-xs'
                : 'text-indigo-700 hover:bg-indigo-50'
            }`}
          >
            <GraduationCap className="w-3.5 h-3.5" />
            <span>Teacher View</span>
          </button>
        )}
      </div>

      {/* Screen Header */}
      <div className="flex items-center justify-between pb-3 border-b border-amber-200/70 mb-3">
        <div>
          <h1 className="text-xl font-extrabold text-slate-900 font-story flex items-center gap-2">
            {effectiveMode === 'teacher' ? (
              <>
                <GraduationCap className="w-5 h-5 text-indigo-600" />
                <span>Teacher View</span>
              </>
            ) : (
              <>
                <ClipboardList className="w-5 h-5 text-amber-600" />
                <span>My Records</span>
              </>
            )}
          </h1>
          <p className="text-xs text-slate-500 font-korean mt-0.5">
            {effectiveMode === 'teacher'
              ? '전체 학생 학습 기록 (읽기 전용)'
              : `${studentName}님의 학습 기록`}
          </p>
        </div>

        {effectiveMode === 'teacher' && (
          <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-indigo-50 text-indigo-800 border border-indigo-200 text-[11px] font-bold">
            <Lock className="w-3 h-3" />
            <span>Read-Only</span>
          </span>
        )}
      </div>

      {/* Search Bar in Teacher View */}
      {effectiveMode === 'teacher' && (
        <div className="relative mb-3">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            placeholder="Search by student name... (학생 이름 검색)"
            className="w-full pl-9 pr-3 py-2 rounded-xl bg-white border border-slate-200 text-xs sm:text-sm text-slate-800 focus:outline-none focus:ring-2 focus:ring-indigo-400/30 focus:border-indigo-400"
          />
        </div>
      )}

      {/* Records List */}
      <div className="flex-1 overflow-y-auto space-y-3 pb-3">
        {loading ? (
          <div className="bg-white rounded-2xl p-8 border border-amber-100 text-center text-xs text-slate-500 font-korean">
            학습 기록을 불러오는 중이에요...
          </div>
        ) : errorMsg ? (
          <div className="bg-rose-50 rounded-2xl p-4 border border-rose-200 text-center text-xs text-rose-700 font-korean">
            기록을 불러오지 못했어요. 권한과 로그인 상태를 확인해주세요.
          </div>
        ) : filteredRecords.length === 0 ? (
          <div className="bg-white rounded-3xl p-8 border border-amber-200/70 text-center space-y-2">
            <Sparkles className="w-8 h-8 text-amber-400 mx-auto" />
            <p className="text-sm font-bold text-slate-800 font-story">
              {effectiveMode === 'teacher' ? 'No learning records yet.' : 'No saved records yet!'}
            </p>
            <p className="text-xs text-slate-500 font-korean">
              {effectiveMode === 'teacher'
                ? '아직 완료된 학생 학습 기록이 없어요.'
                : '이야기를 끝까지 읽고 완료하면 나의 학습 기록이 여기에 저장돼요!'}
            </p>
          </div>
        ) : (
          filteredRecords.map((record) => (
            <div
              key={record.id}
              className={`bg-white rounded-2xl p-4 border shadow-xs space-y-3 ${
                effectiveMode === 'teacher' ? 'border-indigo-100' : 'border-amber-200/80'
              }`}
            >
              {/* Student Name & Date */}
              <div className="flex items-center justify-between gap-2 pb-2 border-b border-slate-100">
                <div className="flex items-center gap-2 min-w-0">
                  <div
                    className={`w-8 h-8 rounded-full flex items-center justify-center shrink-0 ${
                      effectiveMode === 'teacher'
                        ? 'bg-indigo-100 text-indigo-700'
                        : 'bg-amber-100 text-amber-700'
                    }`}
                  >
                    <UserIcon className="w-4 h-4" />
                  </div>
                  <div className="min-w-0">
                    <p className="text-sm font-extrabold text-slate-900 truncate">
                      {record.studentName}
                    </p>
                  </div>
                </div>
                <div className="flex items-center gap-1 text-xs font-semibold text-slate-500 shrink-0">
                  <Calendar className="w-3.5 h-3.5 text-slate-400" />
                  <span className="tabular-nums">{record.dateDisplay}</span>
                </div>
              </div>

              {/* Inference Score & Reading Accuracy */}
              <div className="grid grid-cols-2 gap-2">
                <div className="bg-amber-50/70 rounded-xl p-2.5 border border-amber-100">
                  <span className="text-[11px] font-semibold text-amber-800 block font-korean">
                    추론 점수 (Inference)
                  </span>
                  <span className="text-base font-black text-amber-700 tabular-nums">
                    {record.inferenceScore} / {record.inferenceTotal}
                  </span>
                </div>
                <div className="bg-emerald-50/70 rounded-xl p-2.5 border border-emerald-100">
                  <span className="text-[11px] font-semibold text-emerald-800 block font-korean">
                    첫 시도 읽기 정확도
                  </span>
                  <span className="text-base font-black text-emerald-700 tabular-nums">
                    {record.readingFirstTryCount} / {record.readingTotalSentences}
                  </span>
                </div>
              </div>

              {/* Word Bank */}
              {(() => {
                const uniqueWords = Array.from(
                  new Map(
                    (record.wordBank ?? [])
                      .map((w) => w.trim())
                      .filter(Boolean)
                      .map((w) => [w.toLowerCase(), w] as const)
                  ).values()
                );
                return (
                  <div>
                    <span className="text-[11px] font-bold text-slate-500 block mb-1 font-korean">
                      Word Bank (단어장)
                    </span>
                    {uniqueWords.length > 0 ? (
                      <div className="flex flex-wrap gap-1.5">
                        {uniqueWords.map((word) => (
                          <span
                            key={word.toLowerCase()}
                            className="px-2.5 py-0.5 rounded-lg bg-amber-100/90 text-amber-900 text-xs font-bold font-story"
                          >
                            {word}
                          </span>
                        ))}
                      </div>
                    ) : (
                      <p className="text-xs text-slate-400">No saved words</p>
                    )}
                  </div>
                );
              })()}

              {/* Feeling Sentence */}
              <div className="bg-slate-50 rounded-xl p-2.5 border border-slate-100">
                <span className="text-[11px] font-bold text-slate-500 flex items-center gap-1 mb-0.5">
                  <Heart className="w-3 h-3 text-rose-500 fill-rose-500" />
                  <span>Feeling Sentence</span>
                </span>
                <p className="text-sm font-bold text-slate-800 font-story leading-snug">
                  "{record.feelingSentence}"
                </p>
              </div>
            </div>
          ))
        )}
      </div>

      {/* Bottom Back Button */}
      <div className="pt-2 border-t border-slate-100">
        <button
          type="button"
          onClick={onBackToCover}
          className="w-full py-3 px-4 rounded-2xl bg-white hover:bg-slate-50 border border-slate-200 text-slate-700 font-bold text-sm flex items-center justify-center gap-1.5 shadow-xs transition-colors cursor-pointer"
        >
          <ArrowLeft className="w-4 h-4" />
          <span>Back to Cover (표지로 돌아가기)</span>
        </button>
      </div>
    </div>
  );
};
