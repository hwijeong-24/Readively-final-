import React, { useState, useEffect } from 'react';
import { User } from 'firebase/auth';
import {
  BookOpen,
  Sparkles,
  Mic,
  Search,
  Smile,
  LogIn,
  LogOut,
  ClipboardList,
  GraduationCap,
  Pencil,
  Check,
  X,
} from 'lucide-react';
import { STORY_TITLE, STORY_TITLE_KR, STORY_SUBTITLE, STORY_AUTHOR } from '../data/storyData';
import { sounds } from '../utils/soundEffects';
import { StoryIllustration } from './StoryIllustration';

interface CoverScreenProps {
  user: User | null;
  authLoading: boolean;
  isTeacher: boolean;
  studentName: string;
  hasSavedName: boolean;
  profileLoading: boolean;
  onSaveName: (name: string) => Promise<void>;
  onSignIn: () => Promise<void>;
  onSignOut: () => Promise<void>;
  onOpenBook: () => void;
  onOpenMyRecords: () => void;
  onOpenTeacherView: () => void;
  wordBankCount: number;
}

export const CoverScreen: React.FC<CoverScreenProps> = ({
  user,
  authLoading,
  isTeacher,
  studentName,
  hasSavedName,
  profileLoading,
  onSaveName,
  onSignIn,
  onSignOut,
  onOpenBook,
  onOpenMyRecords,
  onOpenTeacherView,
}) => {
  const [signingIn, setSigningIn] = useState<boolean>(false);
  const [authError, setAuthError] = useState<string | null>(null);
  const [isEditingName, setIsEditingName] = useState<boolean>(false);
  const [nameInput, setNameInput] = useState<string>(studentName);
  const [savingName, setSavingName] = useState<boolean>(false);
  const [nameError, setNameError] = useState<string | null>(null);
  const [nameSavedNotice, setNameSavedNotice] = useState<boolean>(false);

  // Sync editable name box when user signs in or profile finishes loading
  useEffect(() => {
    if (!user) {
      setIsEditingName(false);
      setNameInput('');
      setNameSavedNotice(false);
      return;
    }
    setNameInput(studentName);
    if (!profileLoading) {
      setIsEditingName(!hasSavedName);
    }
  }, [user?.uid, studentName, hasSavedName, profileLoading]);

  const handleOpen = () => {
    if (!user) return;
    sounds.playPageFlip();
    onOpenBook();
  };

  const handleGoogleSignIn = async () => {
    setAuthError(null);
    setSigningIn(true);
    try {
      await onSignIn();
    } catch {
      setAuthError('Google sign-in could not be completed. Please try again.');
    } finally {
      setSigningIn(false);
    }
  };

  const handleSaveNameSubmit = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    const trimmed = nameInput.trim();
    if (!trimmed) {
      setNameError('Please enter your name.');
      return;
    }
    setNameError(null);
    setSavingName(true);
    try {
      await onSaveName(trimmed);
      setIsEditingName(false);
      setNameSavedNotice(true);
      setTimeout(() => setNameSavedNotice(false), 2500);
    } catch {
      setNameError('Could not save your name. Please try again.');
    } finally {
      setSavingName(false);
    }
  };

  return (
    <div className="flex-1 flex flex-col justify-between p-4 sm:p-6 max-w-md mx-auto w-full">
      {/* Top Navigation Tabs (when signed in) + Banner Tag */}
      <div className="space-y-2.5 pt-1">
        {user && (
          <div className="flex items-center gap-1.5 bg-amber-100/70 p-1 rounded-2xl border border-amber-200/80">
            <button
              type="button"
              className="flex-1 py-2 px-2.5 rounded-xl text-xs font-bold bg-white text-amber-900 shadow-xs border border-amber-200 flex items-center justify-center gap-1 cursor-default"
            >
              <BookOpen className="w-3.5 h-3.5" />
              <span>Story</span>
            </button>
            <button
              type="button"
              onClick={onOpenMyRecords}
              className="flex-1 py-2 px-2.5 rounded-xl text-xs font-bold text-slate-600 hover:text-slate-900 hover:bg-white/60 transition-all cursor-pointer flex items-center justify-center gap-1"
            >
              <ClipboardList className="w-3.5 h-3.5" />
              <span>My Records</span>
            </button>
            {isTeacher && (
              <button
                type="button"
                onClick={onOpenTeacherView}
                className="flex-1 py-2 px-2.5 rounded-xl text-xs font-bold text-indigo-700 hover:bg-indigo-50 transition-all cursor-pointer flex items-center justify-center gap-1"
              >
                <GraduationCap className="w-3.5 h-3.5" />
                <span>Teacher View</span>
              </button>
            )}
          </div>
        )}

        <div className="text-center">
          <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-amber-100 text-amber-800 text-xs font-semibold">
            <Sparkles className="w-3.5 h-3.5 text-amber-600" />
            <span className="font-korean">초등 5-6학년 영어 그림책</span>
          </div>
        </div>
      </div>

      {/* Book Cover Container */}
      <div className="my-auto py-3 flex flex-col items-center">
        <div className="relative group w-full max-w-[260px] sm:max-w-[290px] aspect-[3/4] rounded-3xl overflow-hidden shadow-2xl border-4 border-amber-200/80 bg-amber-100">
          <StoryIllustration pageNumber="cover" aspectRatio="3/4" />
          {/* Spine ribbon effect */}
          <div className="absolute top-0 left-0 bottom-0 w-3 bg-gradient-to-r from-amber-900/30 to-transparent pointer-events-none" />
          {/* Overlay Tag */}
          <div className="absolute bottom-3 left-3 right-3 bg-white/90 backdrop-blur-xs p-3 rounded-2xl shadow-lg border border-amber-200/60 text-center">
            <h1 className="text-xl font-extrabold text-amber-900 font-story leading-tight">
              {STORY_TITLE}
            </h1>
            <p className="text-sm font-bold text-amber-700 font-korean mt-0.5">
              {STORY_TITLE_KR}
            </p>
            <p className="text-[11px] text-slate-500 mt-1">
              By {STORY_AUTHOR} • {STORY_SUBTITLE}
            </p>
          </div>
        </div>

        {/* 3 Step Learning Steps info */}
        <div className="grid grid-cols-3 gap-2 w-full mt-3.5 text-center">
          <div className="bg-white/80 p-2 rounded-xl border border-amber-100 shadow-xs">
            <div className="w-7 h-7 rounded-lg bg-rose-100 text-rose-600 flex items-center justify-center mx-auto mb-1">
              <Mic className="w-3.5 h-3.5" />
            </div>
            <span className="text-[11px] font-bold text-slate-800 block font-korean">소리 내어 읽기</span>
            <span className="text-[10px] text-slate-500">Read Aloud</span>
          </div>
          <div className="bg-white/80 p-2 rounded-xl border border-amber-100 shadow-xs">
            <div className="w-7 h-7 rounded-lg bg-amber-100 text-amber-600 flex items-center justify-center mx-auto mb-1">
              <Search className="w-3.5 h-3.5" />
            </div>
            <span className="text-[11px] font-bold text-slate-800 block font-korean">그림 단서 추론</span>
            <span className="text-[10px] text-slate-500">Picture Inference</span>
          </div>
          <div className="bg-white/80 p-2 rounded-xl border border-amber-100 shadow-xs">
            <div className="w-7 h-7 rounded-lg bg-emerald-100 text-emerald-600 flex items-center justify-center mx-auto mb-1">
              <Smile className="w-3.5 h-3.5" />
            </div>
            <span className="text-[11px] font-bold text-slate-800 block font-korean">느낌 나누기</span>
            <span className="text-[10px] text-slate-500">Express Feelings</span>
          </div>
        </div>
      </div>

      {/* Sign In & Student Name Editor & Primary Action Buttons */}
      <div className="pb-3 space-y-2.5">
        {!user ? (
          <div className="space-y-1.5">
            <button
              type="button"
              onClick={handleGoogleSignIn}
              disabled={authLoading || signingIn}
              className="w-full py-3.5 px-5 rounded-2xl bg-white hover:bg-slate-50 active:scale-98 text-slate-800 font-bold text-sm sm:text-base flex items-center justify-center gap-2.5 border-2 border-amber-300 shadow-md transition-all cursor-pointer disabled:opacity-60 disabled:cursor-not-allowed"
            >
              <LogIn className="w-5 h-5 text-amber-600" />
              <span>{signingIn ? 'Signing in...' : 'Sign in with Google'}</span>
            </button>
            {authError && (
              <p className="text-center text-xs text-rose-600 font-medium">{authError}</p>
            )}
          </div>
        ) : (
          <div className="bg-white/95 border border-amber-200 rounded-2xl p-3 shadow-xs space-y-2">
            <div className="flex items-center justify-between gap-2">
              <div className="min-w-0">
                <span className="text-[10px] font-bold uppercase tracking-wider text-amber-700 block">
                  {isTeacher ? 'Teacher Signed In' : 'Student Signed In'}
                </span>
                {!isEditingName && (
                  <div className="flex items-center gap-1.5">
                    <span className="text-sm font-extrabold text-slate-900 truncate block">
                      {studentName}
                    </span>
                    {nameSavedNotice && (
                      <span className="inline-flex items-center gap-0.5 text-[11px] font-bold text-emerald-600">
                        <Check className="w-3 h-3" />
                        <span>Saved</span>
                      </span>
                    )}
                  </div>
                )}
              </div>
              <div className="flex items-center gap-1.5 shrink-0">
                {!isEditingName && (
                  <button
                    type="button"
                    onClick={() => {
                      setNameInput(studentName);
                      setNameError(null);
                      setIsEditingName(true);
                    }}
                    className="px-2.5 py-1.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-bold flex items-center gap-1 transition-colors cursor-pointer"
                  >
                    <Pencil className="w-3 h-3" />
                    <span>Edit name</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={onOpenMyRecords}
                  className="px-2.5 py-1.5 rounded-xl bg-amber-100 hover:bg-amber-200 text-amber-900 text-xs font-bold flex items-center gap-1 transition-colors cursor-pointer"
                >
                  <ClipboardList className="w-3.5 h-3.5" />
                  <span>My Records</span>
                </button>
                <button
                  type="button"
                  onClick={onSignOut}
                  aria-label="Sign out"
                  title="로그아웃"
                  className="p-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-600 transition-colors cursor-pointer"
                >
                  <LogOut className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>

            {isEditingName && (
              <form onSubmit={handleSaveNameSubmit} className="space-y-1.5 pt-1 border-t border-amber-100">
                <label className="text-[11px] font-bold text-slate-600 block font-korean">
                  기록에 표시할 이름을 확인하거나 수정하세요
                </label>
                <div className="flex items-center gap-1.5">
                  <input
                    type="text"
                    value={nameInput}
                    onChange={(e) => {
                      setNameInput(e.target.value);
                      if (nameError) setNameError(null);
                    }}
                    maxLength={100}
                    placeholder="Enter your name"
                    className="flex-1 min-w-0 px-3 py-2 rounded-xl bg-amber-50/60 border border-amber-300 text-sm font-bold text-slate-900 focus:outline-none focus:ring-2 focus:ring-amber-400/40 focus:border-amber-500"
                  />
                  <button
                    type="submit"
                    disabled={savingName || !nameInput.trim()}
                    className="px-3.5 py-2 rounded-xl bg-amber-500 hover:bg-amber-600 text-white text-xs font-bold shadow-xs transition-colors cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed shrink-0"
                  >
                    {savingName ? 'Saving...' : 'Save name'}
                  </button>
                  {hasSavedName && (
                    <button
                      type="button"
                      onClick={() => {
                        setNameInput(studentName);
                        setNameError(null);
                        setIsEditingName(false);
                      }}
                      aria-label="Cancel editing name"
                      className="p-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-500 transition-colors cursor-pointer shrink-0"
                    >
                      <X className="w-4 h-4" />
                    </button>
                  )}
                </div>
                {nameError && (
                  <p className="text-xs text-rose-600 font-medium">{nameError}</p>
                )}
              </form>
            )}
          </div>
        )}

        <button
          onClick={handleOpen}
          disabled={!user || authLoading}
          className={`w-full py-4 px-6 rounded-2xl font-extrabold text-lg flex items-center justify-center gap-3 transition-all font-story ${
            user && !authLoading
              ? 'bg-amber-500 hover:bg-amber-600 active:scale-98 text-white shadow-xl shadow-amber-500/30 cursor-pointer'
              : 'bg-slate-200 text-slate-400 cursor-not-allowed shadow-none'
          }`}
        >
          <BookOpen className="w-6 h-6" />
          <span>Open the book <span className="font-korean text-base font-bold">(책 펼치기)</span></span>
        </button>

        {!user && (
          <p className="text-center text-xs text-amber-800 font-semibold font-korean">
            Google 로그인 후 책을 펼칠 수 있어요!
          </p>
        )}

        <p className="text-center text-xs text-slate-500 font-korean">
          그림 속 숨은 단서를 찾으며 재미있게 읽어보세요!
        </p>
        <p className="text-center text-[11px] text-slate-400 leading-snug">
          Your voice is processed to turn it into text and is not recorded or saved.
        </p>
      </div>
    </div>
  );
};
