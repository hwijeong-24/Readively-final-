export interface WordDefinition {
  word: string;
  matchText?: string;
  korean: string;
  phonetic?: string;
  meaningEn: string;
  exampleSentence: string;
  iconName: string;
}

export interface StorySentence {
  id: string;
  text: string;
  practiceWords?: string[];
}

export interface StoryPage {
  pageNumber: number;
  image: string;
  imageAlt: string;
  counterpointNote: string;
  sentences: StorySentence[];
  underlinedWords: WordDefinition[];
}

export interface InferenceQuestion {
  id: string;
  afterPage: number;
  question: string;
  questionKr: string;
  type: 'feeling' | 'prediction';
  questionUnderlinedWord: WordDefinition;
  choices: string[];
  correctIndex: number;
  hint: string;
  hintKr: string;
  explanation: string;
  explanationKr: string;
}

export type ReadingSituation = 'success' | 'almost' | 'many_differ' | 'no_speech';

export interface ReadingFeedback {
  situation?: ReadingSituation;
  diffWord?: string;
  practiceWords: string[];
  feedbackMessage: string;
  koreanTip: string;
  rating: number;
  allWordsMatched: boolean;
  studentTranscript: string;
  timestamp: number;
}

export interface WordBankItem extends WordDefinition {
  addedAt: number;
  pageNumber: number;
}

export interface StoryStage {
  id: string;
  stageName: 'Beginning' | 'Development' | 'Turn' | 'Ending';
  stageNameKr: string;
  title: string;
  summary: string;
  image: string;
  pageNumbers: number[];
}

export type EmotionType = 'happy' | 'sad' | 'surprised' | 'interested';

export interface EmotionOption {
  type: EmotionType;
  emoji: string;
  label: string;
  labelKr: string;
  becauseOptions: string[];
}

export interface LearningRecordItem {
  id: string;
  studentUid: string;
  studentName: string;
  dateDisplay: string;
  inferenceScore: number;
  inferenceTotal: number;
  readingFirstTryCount: number;
  readingTotalSentences: number;
  wordsToPractice: string[];
  feelingSentence: string;
  createdAtMs: number;
}

