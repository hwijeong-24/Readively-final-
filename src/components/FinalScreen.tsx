import React from 'react';
import { RotateCcw, BookOpen, Home, CheckCircle, Award } from 'lucide-react';
import { sounds } from '../utils/soundEffects';
import { StoryIllustration } from './StoryIllustration';

interface FinalScreenProps {
  badgeCount: number;
  recordSaved?: boolean;
  onReadAgain: () => void;
  onOpenBookCatalog: () => void;
  onGoHome: () => void;
}

export const FinalScreen: React.FC<FinalScreenProps> = ({
  badgeCount,
  recordSaved = false,
  onReadAgain,
  onOpenBookCatalog,
  onGoHome,
}) => {
  return (
    <div className="flex-1 flex flex-col justify-between max-w-lg mx-auto w-full px-4 py-6 text-center">
      {/* Top Badge Tag */}
      <div className="flex justify-end pt-1">
        <div className="flex items-center gap-1.5 px-3 py-1 rounded-full bg-amber-100 border border-amber-300 text-amber-900 font-bold text-sm shadow-xs">
          <span>🏅</span>
          <span className="tabular-nums font-extrabold">{badgeCount} Badges</span>
        </div>
      </div>

      {/* Completion Badge & Celebration */}
      <div className="my-auto py-3 space-y-3.5">
        <div className="w-full max-w-[260px] sm:max-w-[300px] aspect-[4/3] mx-auto rounded-3xl overflow-hidden shadow-md border-2 border-amber-300">
          <StoryIllustration pageNumber="result" aspectRatio="4/3" />
        </div>

        {/* Completion Badge Card */}
        <div className="inline-flex items-center gap-2 px-4 py-2 rounded-2xl bg-gradient-to-r from-amber-100 to-yellow-100 border-2 border-amber-300 shadow-sm">
          <div className="w-8 h-8 rounded-full bg-amber-500 text-white flex items-center justify-center shadow-xs">
            <Award className="w-5 h-5" />
          </div>
          <div className="text-left">
            <span className="text-[11px] font-extrabold uppercase tracking-wider text-amber-700 block">
              Completion Badge
            </span>
            <span className="text-sm font-black text-amber-950 font-story">
              🏅 Super Reader!
            </span>
          </div>
        </div>

        <h1 className="text-3xl font-black text-slate-900 font-story">
          Super Reader!
        </h1>
        <p className="text-base font-bold text-amber-800 font-korean max-w-xs mx-auto">
          이야기 책 한 권을 끝까지 완독하여 배지를 획득했어요!
        </p>

        {recordSaved && (
          <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-emerald-50 border border-emerald-200 text-emerald-700 text-xs font-bold font-korean">
            <CheckCircle className="w-3.5 h-3.5" />
            <span>학습 기록이 My Records에 저장되었어요!</span>
          </div>
        )}
      </div>

      {/* Three Action Buttons: Read again, Choose a new book, Home */}
      <div className="space-y-2.5 pb-4">
        <button
          onClick={() => {
            sounds.playPageFlip();
            onReadAgain();
          }}
          className="w-full py-3.5 px-6 rounded-2xl bg-amber-500 hover:bg-amber-600 active:scale-98 text-white font-extrabold text-base sm:text-lg flex items-center justify-center gap-2.5 shadow-xl shadow-amber-500/25 transition-all font-story cursor-pointer"
        >
          <RotateCcw className="w-5 h-5" />
          <span>
            Read again <span className="font-korean text-sm font-bold">(다시 읽기)</span>
          </span>
        </button>

        <button
          onClick={() => {
            sounds.playPageFlip();
            onOpenBookCatalog();
          }}
          className="w-full py-3.5 px-6 rounded-2xl bg-indigo-600 hover:bg-indigo-700 active:scale-98 text-white font-extrabold text-base sm:text-lg flex items-center justify-center gap-2.5 shadow-xl shadow-indigo-600/25 transition-all font-story cursor-pointer"
        >
          <BookOpen className="w-5 h-5" />
          <span>
            Choose a new book{' '}
            <span className="font-korean text-sm font-bold">(새로운 책 고르기)</span>
          </span>
        </button>

        <button
          onClick={() => {
            sounds.playPageFlip();
            onGoHome();
          }}
          className="w-full py-3.5 px-6 rounded-2xl bg-white hover:bg-slate-50 active:scale-98 text-slate-800 border-2 border-slate-200 font-extrabold text-base sm:text-lg flex items-center justify-center gap-2.5 shadow-xs transition-all font-story cursor-pointer"
        >
          <Home className="w-5 h-5 text-slate-600" />
          <span>
            Home <span className="font-korean text-sm font-bold">(처음 화면 · My Records)</span>
          </span>
        </button>
      </div>
    </div>
  );
};

