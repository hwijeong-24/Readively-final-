/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState, useEffect, useRef } from 'react';
import { onAuthStateChanged, User } from 'firebase/auth';
import { Home } from 'lucide-react';
import { EmotionType, WordDefinition, WordBankItem, ReadingFeedback } from './types';
import { STORY_PAGES, INFERENCE_QUESTIONS, EMOTION_OPTIONS } from './data/storyData';
import { Header } from './components/Header';
import { CoverScreen } from './components/CoverScreen';
import { StoryPageScreen } from './components/StoryPageScreen';
import { QuestionScreen } from './components/QuestionScreen';
import { ResultScreen } from './components/ResultScreen';
import { StoryRebuilderScreen } from './components/StoryRebuilderScreen';
import { FinalScreen } from './components/FinalScreen';
import { BookCatalogScreen } from './components/BookCatalogScreen';
import { RecordsScreen } from './components/RecordsScreen';
import { WordModal } from './components/WordModal';
import { WordBankModal } from './components/WordBankModal';
import { stopSpeaking } from './utils/speech';
import {
  auth,
  isTeacherUser,
  signInWithGoogle,
  signOutUser,
  getCachedStudentName,
  getUserProfileName,
  saveUserProfileName,
  createLearningRecord,
  updateLearningRecordFeeling,
} from './firebase';

const STORAGE_KEY = 'readively_state_v3';
const CURRENT_STORY_ID = 'max-the-brave';

type ScreenType =
  | 'cover'
  | 'story'
  | 'question'
  | 'result'
  | 'rebuilder'
  | 'final'
  | 'catalog'
  | 'records'
  | 'teacher';

export default function App() {
  const [user, setUser] = useState<User | null>(null);
  const [authLoading, setAuthLoading] = useState<boolean>(true);
  const [savedStudentName, setSavedStudentName] = useState<string>('');
  const [hasSavedName, setHasSavedName] = useState<boolean>(false);
  const [profileLoading, setProfileLoading] = useState<boolean>(false);
  const [showHomeConfirmModal, setShowHomeConfirmModal] = useState<boolean>(false);
  const [screen, setScreen] = useState<ScreenType>('cover');
  const [currentPageNum, setCurrentPageNum] = useState<number>(1);
  const [currentQuestionId, setCurrentQuestionId] = useState<string>('q1');

  // Persistence State
  const [readSentenceIds, setReadSentenceIds] = useState<Set<string>>(new Set());
  const [attemptedSentenceIds, setAttemptedSentenceIds] = useState<Set<string>>(new Set());
  const [firstTryCorrectSentenceIds, setFirstTryCorrectSentenceIds] = useState<Set<string>>(
    new Set()
  );
  const [activeRecordId, setActiveRecordId] = useState<string | null>(null);
  const [selectedEmotion, setSelectedEmotion] = useState<EmotionType>('happy');
  const [selectedBecause, setSelectedBecause] = useState<string>(
    EMOTION_OPTIONS[0].becauseOptions[0]
  );
  const [sentenceFeedbacks, setSentenceFeedbacks] = useState<Record<string, ReadingFeedback>>({});
  const [savedWords, setSavedWords] = useState<WordBankItem[]>([]);
  const [sessionSavedWords, setSessionSavedWords] = useState<WordBankItem[]>([]);
  const [questionAnswers, setQuestionAnswers] = useState<
    Record<string, { selectedIndex: number; isCorrect: boolean }>
  >({});
  const [completedStoryIds, setCompletedStoryIds] = useState<string[]>([]);
  const [sessionCompleted, setSessionCompleted] = useState<boolean>(false);
  const [badgeCount, setBadgeCount] = useState<number>(1);
  const [soundEnabled, setSoundEnabled] = useState<boolean>(true);

  const savingRecordRef = useRef<boolean>(false);

  // Modal States
  const [activeWordPopup, setActiveWordPopup] = useState<WordDefinition | null>(null);
  const [wordBankModalSource, setWordBankModalSource] = useState<'all' | 'session' | null>(null);

  const isTeacher = isTeacherUser(user);

  // Listen to Firebase Auth state and load saved student profile name
  useEffect(() => {
    let active = true;
    const unsubscribe = onAuthStateChanged(auth, async (firebaseUser) => {
      if (!active) return;
      setUser(firebaseUser);
      setAuthLoading(false);

      if (!firebaseUser) {
        setSavedStudentName('');
        setHasSavedName(false);
        setProfileLoading(false);
        return;
      }

      const defaultGoogleName =
        firebaseUser.displayName || firebaseUser.email?.split('@')[0] || 'Student';
      const cached = getCachedStudentName(firebaseUser.uid);
      if (cached) {
        setSavedStudentName(cached);
        setHasSavedName(true);
      } else {
        setSavedStudentName(defaultGoogleName);
        setHasSavedName(false);
      }

      setProfileLoading(true);
      try {
        const remoteName = await getUserProfileName(firebaseUser.uid);
        if (!active) return;
        if (remoteName) {
          setSavedStudentName(remoteName);
          setHasSavedName(true);
        } else if (!cached) {
          setSavedStudentName(defaultGoogleName);
          setHasSavedName(false);
        }
      } catch (err) {
        console.warn('Failed to fetch user profile name:', err);
      } finally {
        if (active) setProfileLoading(false);
      }
    });
    return () => {
      active = false;
      unsubscribe();
    };
  }, []);

  // Gate non-cover screens behind Google login and Teacher View behind teacher email
  useEffect(() => {
    if (authLoading) return;
    if (!user && screen !== 'cover') {
      setScreen('cover');
    } else if (screen === 'teacher' && !isTeacher) {
      setScreen('cover');
    }
  }, [authLoading, user, isTeacher, screen]);

  // Load from localStorage on mount
  useEffect(() => {
    try {
      const saved = localStorage.getItem(STORAGE_KEY);
      if (saved) {
        const parsed = JSON.parse(saved);
        if (parsed.readSentenceIds) setReadSentenceIds(new Set(parsed.readSentenceIds));
        if (parsed.attemptedSentenceIds)
          setAttemptedSentenceIds(new Set(parsed.attemptedSentenceIds));
        if (parsed.firstTryCorrectSentenceIds)
          setFirstTryCorrectSentenceIds(new Set(parsed.firstTryCorrectSentenceIds));
        if (parsed.activeRecordId) setActiveRecordId(parsed.activeRecordId);
        if (parsed.selectedEmotion) setSelectedEmotion(parsed.selectedEmotion);
        if (parsed.selectedBecause) setSelectedBecause(parsed.selectedBecause);
        if (parsed.sentenceFeedbacks) setSentenceFeedbacks(parsed.sentenceFeedbacks);
        if (parsed.savedWords) setSavedWords(parsed.savedWords);
        if (parsed.sessionSavedWords) setSessionSavedWords(parsed.sessionSavedWords);
        if (parsed.questionAnswers) setQuestionAnswers(parsed.questionAnswers);
        if (parsed.currentPageNum) setCurrentPageNum(parsed.currentPageNum);
        if (parsed.screen) setScreen(parsed.screen);
        if (parsed.currentQuestionId) setCurrentQuestionId(parsed.currentQuestionId);
        if (parsed.completedStoryIds) setCompletedStoryIds(parsed.completedStoryIds);
        if (typeof parsed.sessionCompleted === 'boolean')
          setSessionCompleted(parsed.sessionCompleted);
        if (typeof parsed.badgeCount === 'number') setBadgeCount(parsed.badgeCount);
      }
    } catch (e) {
      console.warn('Failed to restore saved progress:', e);
    }
  }, []);

  // Save to localStorage whenever critical states change
  useEffect(() => {
    try {
      const stateToSave = {
        readSentenceIds: Array.from(readSentenceIds),
        attemptedSentenceIds: Array.from(attemptedSentenceIds),
        firstTryCorrectSentenceIds: Array.from(firstTryCorrectSentenceIds),
        activeRecordId,
        selectedEmotion,
        selectedBecause,
        sentenceFeedbacks,
        savedWords,
        sessionSavedWords,
        questionAnswers,
        currentPageNum,
        screen,
        currentQuestionId,
        completedStoryIds,
        sessionCompleted,
        badgeCount,
      };
      localStorage.setItem(STORAGE_KEY, JSON.stringify(stateToSave));
    } catch (e) {
      console.warn('Failed to save progress to localStorage:', e);
    }
  }, [
    readSentenceIds,
    attemptedSentenceIds,
    firstTryCorrectSentenceIds,
    activeRecordId,
    selectedEmotion,
    selectedBecause,
    sentenceFeedbacks,
    savedWords,
    sessionSavedWords,
    questionAnswers,
    currentPageNum,
    screen,
    currentQuestionId,
    completedStoryIds,
    sessionCompleted,
    badgeCount,
  ]);

  // Derived Values
  const currentPage = STORY_PAGES.find((p) => p.pageNumber === currentPageNum) || STORY_PAGES[0];
  const currentQuestion =
    INFERENCE_QUESTIONS.find((q) => q.id === currentQuestionId) || INFERENCE_QUESTIONS[0];
  const questionForPage = INFERENCE_QUESTIONS.find((q) => q.afterPage === currentPageNum);
  const savedWordSet = new Set(savedWords.map((w) => w.word.toLowerCase()));

  // Count total sentences
  const totalSentencesCount = STORY_PAGES.reduce((acc, p) => acc + p.sentences.length, 0);
  const sentencesReadCount = readSentenceIds.size;

  // Correct questions count (only first-try correct counts towards score)
  const correctQuestionsCount = Object.values(questionAnswers).filter((a) => a.isCorrect).length;

  // Sentence read handler (tracks first-try reading accuracy)
  const handleSentenceRead = (
    sentenceId: string,
    feedback: ReadingFeedback,
    markAsRead: boolean = true
  ) => {
    if (markAsRead) {
      setReadSentenceIds((prev) => new Set([...prev, sentenceId]));
    }

    setAttemptedSentenceIds((prevAttempted) => {
      const isFirstAttempt = !prevAttempted.has(sentenceId);
      if (isFirstAttempt && feedback.situation === 'success') {
        setFirstTryCorrectSentenceIds((prevCorrect) => new Set([...prevCorrect, sentenceId]));
      }
      return isFirstAttempt ? new Set([...prevAttempted, sentenceId]) : prevAttempted;
    });

    setSentenceFeedbacks((prev) => ({
      ...prev,
      [sentenceId]: feedback,
    }));
  };

  // Toggle word in Word Bank
  const handleToggleWordBank = (wordDef: WordDefinition) => {
    const targetWord = wordDef.word.toLowerCase();
    const isAlreadySaved = savedWordSet.has(targetWord);
    if (isAlreadySaved) {
      setSavedWords((prev) => prev.filter((w) => w.word.toLowerCase() !== targetWord));
      setSessionSavedWords((prev) => prev.filter((w) => w.word.toLowerCase() !== targetWord));
    } else {
      const newItem: WordBankItem = {
        ...wordDef,
        addedAt: Date.now(),
        pageNumber: currentPageNum,
      };
      setSavedWords((prev) => [newItem, ...prev]);
      setSessionSavedWords((prev) => [
        newItem,
        ...prev.filter((w) => w.word.toLowerCase() !== targetWord),
      ]);
    }
  };

  // Remove word directly from Word Bank modal
  const handleRemoveWordFromBank = (word: string) => {
    const targetWord = word.toLowerCase();
    setSavedWords((prev) => prev.filter((w) => w.word.toLowerCase() !== targetWord));
    setSessionSavedWords((prev) => prev.filter((w) => w.word.toLowerCase() !== targetWord));
  };

  // Answer inference question
  const handleAnswerQuestion = (questionId: string, selectedIndex: number, isCorrect: boolean) => {
    setQuestionAnswers((prev) => {
      if (prev[questionId]) return prev;
      return {
        ...prev,
        [questionId]: { selectedIndex, isCorrect },
      };
    });
  };

  // Mark reading session as completed, increment badge once per session, save Firestore learning record, and open Badge screen
  const handleFinishAndGetBadge = (feelingSentenceOverride?: string) => {
    if (!sessionCompleted) {
      setSessionCompleted(true);
      setBadgeCount((prev) => prev + 1);
      if (!completedStoryIds.includes(CURRENT_STORY_ID)) {
        setCompletedStoryIds((prev) => [...prev, CURRENT_STORY_ID]);
      }
    }

    const activeOption =
      EMOTION_OPTIONS.find((e) => e.type === selectedEmotion) || EMOTION_OPTIONS[0];
    const feelingSentence =
      feelingSentenceOverride || `I felt ${activeOption.label} because ${selectedBecause}`;

    if (user && !activeRecordId && !savingRecordRef.current) {
      savingRecordRef.current = true;
      const recordId = `rec_${user.uid.slice(0, 12)}_${Date.now()}`;
      const dateDisplay = new Date().toLocaleDateString('en-CA');
      const studentName =
        savedStudentName || user.displayName || user.email?.split('@')[0] || 'Student';

      const uniqueWordBank = Array.from(
        new Map(
          [...sessionSavedWords]
            .reverse()
            .map((item) => item.word.trim())
            .filter(Boolean)
            .map((word) => [word.toLowerCase(), word] as const)
        ).values()
      );

      setActiveRecordId(recordId);
      createLearningRecord(recordId, {
        studentUid: user.uid,
        studentName,
        dateDisplay,
        inferenceScore: correctQuestionsCount,
        inferenceTotal: INFERENCE_QUESTIONS.length,
        readingFirstTryCount: firstTryCorrectSentenceIds.size,
        readingTotalSentences: totalSentencesCount,
        wordBank: uniqueWordBank,
        feelingSentence,
      }).catch((err) => {
        console.warn('Failed to save learning record:', err);
      });
    }

    setScreen('final');
  };

  const handleFeelingSentenceChange = (sentence: string) => {
    if (!user || !activeRecordId) return;
    updateLearningRecordFeeling(activeRecordId, sentence).catch((err) => {
      console.warn('Failed to update feeling sentence:', err);
    });
  };

  // Navigation: Next Page button on Story Page
  const handleNextPageFromStory = () => {
    if (questionForPage) {
      setCurrentQuestionId(questionForPage.id);
      setScreen('question');
    } else {
      if (currentPageNum < STORY_PAGES.length) {
        setCurrentPageNum((prev) => prev + 1);
      } else {
        setScreen('result');
      }
    }
  };

  // Navigation: Previous Page button on Story Page
  const handlePrevPageFromStory = () => {
    if (currentPageNum > 1) {
      setCurrentPageNum((prev) => prev - 1);
    }
  };

  // Navigation: Previous button on Question screen
  const handlePrevFromQuestion = () => {
    setScreen('story');
  };

  // Navigation: Continue button on Question screen
  const handleContinueFromQuestion = () => {
    if (currentPageNum < STORY_PAGES.length) {
      setCurrentPageNum((prev) => prev + 1);
      setScreen('story');
    } else {
      setScreen('result');
    }
  };

  const resetReadingSession = () => {
    setCurrentPageNum(1);
    setReadSentenceIds(new Set());
    setAttemptedSentenceIds(new Set());
    setFirstTryCorrectSentenceIds(new Set());
    setActiveRecordId(null);
    setSessionCompleted(false);
    setSessionSavedWords([]);
    savingRecordRef.current = false;
    setSelectedEmotion('happy');
    setSelectedBecause(EMOTION_OPTIONS[0].becauseOptions[0]);
    setSentenceFeedbacks({});
    setQuestionAnswers({});
  };

  // Restart current story from Cover screen (used by catalog)
  const handleRestartStory = () => {
    resetReadingSession();
    setScreen('cover');
  };

  // Read again from Badge screen -> Page 1 of the same story
  const handleReadAgainFromBadge = () => {
    stopSpeaking();
    resetReadingSession();
    setCurrentPageNum(1);
    setScreen('story');
  };

  // Home from Badge screen -> Cover screen
  const handleGoHomeFromBadge = () => {
    stopSpeaking();
    resetReadingSession();
    setScreen('cover');
  };

  // Home Button Confirmation handler (resets reading progress, preserves cumulative badges & completed stories)
  const handleConfirmHome = () => {
    setShowHomeConfirmModal(false);
    stopSpeaking();
    resetReadingSession();
    setScreen('cover');
  };

  const handleSignOut = async () => {
    stopSpeaking();
    await signOutUser();
    setScreen('cover');
  };

  return (
    <div className="min-h-screen flex flex-col bg-amber-50/30 text-slate-900 font-sans">
      {/* Top Header */}
      <Header
        currentPage={currentPageNum}
        totalPages={STORY_PAGES.length}
        isCover={screen === 'cover'}
        isResult={screen === 'result' || screen === 'final'}
        isQuestion={screen === 'question'}
        isRebuilder={screen === 'rebuilder'}
        isCatalog={screen === 'catalog'}
        isRecords={screen === 'records'}
        isTeacherView={screen === 'teacher' && isTeacher}
        wordBankCount={savedWords.length}
        badgeCount={badgeCount}
        soundEnabled={soundEnabled}
        onOpenWordBank={() => setWordBankModalSource('all')}
        onToggleSound={() => setSoundEnabled((prev) => !prev)}
        onOpenHomeConfirm={() => setShowHomeConfirmModal(true)}
      />

      {/* Main Content Screens */}
      <main className="flex-1 flex flex-col items-center justify-center">
        {screen === 'cover' && (
          <CoverScreen
            user={user}
            authLoading={authLoading}
            isTeacher={isTeacher}
            studentName={
              savedStudentName ||
              user?.displayName ||
              user?.email?.split('@')[0] ||
              'Student'
            }
            hasSavedName={hasSavedName}
            profileLoading={profileLoading}
            onSaveName={async (newName) => {
              if (!user) return;
              const saved = await saveUserProfileName(user.uid, newName);
              setSavedStudentName(saved);
              setHasSavedName(true);
            }}
            onSignIn={async () => {
              await signInWithGoogle();
            }}
            onSignOut={handleSignOut}
            onOpenBook={() => {
              if (!user) return;
              if (sessionCompleted) {
                resetReadingSession();
              }
              setScreen('story');
              setCurrentPageNum(1);
            }}
            onOpenMyRecords={() => {
              if (!user) return;
              setScreen('records');
            }}
            onOpenTeacherView={() => {
              if (user && isTeacher) {
                setScreen('teacher');
              }
            }}
            wordBankCount={savedWords.length}
          />
        )}

        {(screen === 'records' || screen === 'teacher') && user && (
          <RecordsScreen
            mode={screen === 'teacher' && isTeacher ? 'teacher' : 'my'}
            user={user}
            studentName={
              savedStudentName ||
              user.displayName ||
              user.email?.split('@')[0] ||
              'Student'
            }
            isTeacher={isTeacher}
            onBackToCover={() => setScreen('cover')}
            onSwitchTab={(tab) => {
              if (tab === 'teacher' && !isTeacher) return;
              setScreen(tab);
            }}
          />
        )}

        {screen === 'story' && user && (
          <StoryPageScreen
            page={currentPage}
            totalPages={STORY_PAGES.length}
            readSentenceIds={readSentenceIds}
            sentenceFeedbacks={sentenceFeedbacks}
            savedWordMap={savedWordSet}
            soundEnabled={soundEnabled}
            onSentenceRead={handleSentenceRead}
            onSelectWord={(word) => setActiveWordPopup(word)}
            onNextPage={handleNextPageFromStory}
            onPrevPage={handlePrevPageFromStory}
          />
        )}

        {screen === 'question' && user && (
          <QuestionScreen
            question={currentQuestion}
            page={currentPage}
            answeredResult={questionAnswers[currentQuestion.id] || null}
            savedWordMap={savedWordSet}
            onAnswerQuestion={handleAnswerQuestion}
            onSelectWord={(word) => setActiveWordPopup(word)}
            onPrevPage={handlePrevFromQuestion}
            onContinue={handleContinueFromQuestion}
          />
        )}

        {screen === 'result' && user && (
          <ResultScreen
            score={correctQuestionsCount}
            totalQuestions={INFERENCE_QUESTIONS.length}
            savedWords={sessionSavedWords}
            sentencesReadCount={sentencesReadCount}
            totalSentencesCount={totalSentencesCount}
            badgeCount={badgeCount}
            recordSaved={Boolean(activeRecordId)}
            selectedEmotion={selectedEmotion}
            selectedBecause={selectedBecause}
            onSelectEmotion={(emotion, defaultBecause) => {
              setSelectedEmotion(emotion);
              setSelectedBecause(defaultBecause);
            }}
            onSelectBecause={setSelectedBecause}
            onFeelingSentenceChange={handleFeelingSentenceChange}
            onOpenWordBank={() => setWordBankModalSource('session')}
            onOpenStoryRebuilder={() => setScreen('rebuilder')}
            onFinishAndGetBadge={handleFinishAndGetBadge}
          />
        )}

        {screen === 'rebuilder' && user && (
          <StoryRebuilderScreen
            onBackToResult={() => setScreen('result')}
            onFinishRebuilder={() => setScreen('result')}
          />
        )}

        {screen === 'final' && user && (
          <FinalScreen
            badgeCount={badgeCount}
            recordSaved={Boolean(activeRecordId)}
            onReadAgain={handleReadAgainFromBadge}
            onOpenBookCatalog={() => setScreen('catalog')}
            onGoHome={handleGoHomeFromBadge}
          />
        )}

        {screen === 'catalog' && user && (
          <BookCatalogScreen
            badgeCount={badgeCount}
            onBackToFinal={() => setScreen('final')}
            onSelectCurrentBook={handleRestartStory}
          />
        )}
      </main>

      {/* Word Definition Popup Modal */}
      <WordModal
        word={activeWordPopup}
        isInBank={activeWordPopup ? savedWordSet.has(activeWordPopup.word.toLowerCase()) : false}
        onToggleBank={handleToggleWordBank}
        onClose={() => setActiveWordPopup(null)}
      />

      {/* Word Bank Drawer/Modal */}
      {wordBankModalSource && (
        <WordBankModal
          savedWords={wordBankModalSource === 'session' ? sessionSavedWords : savedWords}
          onRemoveWord={handleRemoveWordFromBank}
          onClose={() => setWordBankModalSource(null)}
        />
      )}

      {/* Home Button Confirmation Popup */}
      {showHomeConfirmModal && (
        <div className="fixed inset-0 z-50 bg-black/40 backdrop-blur-xs flex items-center justify-center p-4 animate-in fade-in duration-200">
          <div className="bg-white rounded-3xl p-6 max-w-xs w-full shadow-2xl border border-amber-200 text-center space-y-4 animate-in zoom-in-95 duration-200">
            <div className="w-12 h-12 rounded-full bg-amber-100 text-amber-700 flex items-center justify-center mx-auto">
              <Home className="w-6 h-6" />
            </div>
            <p className="text-base font-bold text-slate-800 font-korean leading-snug">
              처음 화면으로 돌아갈까요? 읽던 내용은 사라져요.
            </p>
            <div className="flex gap-2.5 pt-1">
              <button
                onClick={handleConfirmHome}
                className="flex-1 py-3 px-4 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold text-sm transition-colors cursor-pointer font-korean"
              >
                돌아가기
              </button>
              <button
                onClick={() => setShowHomeConfirmModal(false)}
                className="flex-1 py-3 px-4 rounded-xl bg-amber-500 hover:bg-amber-600 text-white font-bold text-sm shadow-md shadow-amber-500/25 transition-colors cursor-pointer font-korean"
              >
                계속 읽기
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
