import { initializeApp } from 'firebase/app';
import {
  getAuth,
  GoogleAuthProvider,
  signInWithPopup,
  signOut,
  User,
} from 'firebase/auth';
import {
  getFirestore,
  doc,
  getDoc,
  getDocs,
  getDocFromServer,
  setDoc,
  updateDoc,
  writeBatch,
  collection,
  query,
  where,
  orderBy,
  onSnapshot,
  serverTimestamp,
  Timestamp,
} from 'firebase/firestore';
import firebaseConfig from '../firebase-applet-config.json';
import { LearningRecordItem } from './types';

export const TEACHER_EMAIL = 'nuribom@g.skku.edu';

const app = initializeApp(firebaseConfig);
export const db = getFirestore(app, firebaseConfig.firestoreDatabaseId);
export const auth = getAuth(app);
export const googleProvider = new GoogleAuthProvider();
googleProvider.setCustomParameters({ prompt: 'select_account' });

export enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

export interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId?: string | null;
    email?: string | null;
    emailVerified?: boolean | null;
    isAnonymous?: boolean | null;
    tenantId?: string | null;
    providerInfo?: {
      providerId?: string | null;
      email?: string | null;
    }[];
  };
}

export function handleFirestoreError(
  error: unknown,
  operationType: OperationType,
  path: string | null
): never {
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: auth.currentUser?.uid,
      email: auth.currentUser?.email,
      emailVerified: auth.currentUser?.emailVerified,
      isAnonymous: auth.currentUser?.isAnonymous,
      tenantId: auth.currentUser?.tenantId,
      providerInfo:
        auth.currentUser?.providerData?.map((provider) => ({
          providerId: provider.providerId,
          email: provider.email,
        })) || [],
    },
    operationType,
    path,
  };
  console.error('Firestore Error: ', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

async function testConnection() {
  try {
    await getDocFromServer(doc(db, 'test', 'connection'));
  } catch (error) {
    if (error instanceof Error && error.message.includes('the client is offline')) {
      console.error('Please check your Firebase configuration.');
    }
  }
}
testConnection();

export function isTeacherUser(user: User | null): boolean {
  if (!user || !user.emailVerified || !user.email) return false;
  return user.email.toLowerCase() === TEACHER_EMAIL;
}

export async function signInWithGoogle(): Promise<User> {
  const result = await signInWithPopup(auth, googleProvider);
  return result.user;
}

export async function signOutUser(): Promise<void> {
  await signOut(auth);
}

const PROFILE_CACHE_PREFIX = 'readively_student_name_';

export function getCachedStudentName(uid: string): string | null {
  try {
    const safeUid = uid.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 128);
    return localStorage.getItem(`${PROFILE_CACHE_PREFIX}${safeUid}`);
  } catch {
    return null;
  }
}

function setCachedStudentName(uid: string, name: string) {
  try {
    const safeUid = uid.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 128);
    localStorage.setItem(`${PROFILE_CACHE_PREFIX}${safeUid}`, name);
  } catch {}
}

export async function getUserProfileName(uid: string): Promise<string | null> {
  const safeUid = uid.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 128);
  const path = `userProfiles/${safeUid}`;
  try {
    const snap = await getDoc(doc(db, 'userProfiles', safeUid));
    if (snap.exists()) {
      const data = snap.data();
      if (typeof data.displayName === 'string' && data.displayName.trim()) {
        const name = data.displayName.trim().slice(0, 100);
        setCachedStudentName(safeUid, name);
        return name;
      }
    }
    return null;
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, path);
  }
}

export async function saveUserProfileName(uid: string, displayName: string): Promise<string> {
  const safeUid = uid.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 128);
  const sanitizedName = displayName.trim().slice(0, 100);
  if (!sanitizedName) {
    throw new Error('Display name cannot be empty');
  }
  const path = `userProfiles/${safeUid}`;
  try {
    await setDoc(doc(db, 'userProfiles', safeUid), {
      uid: safeUid,
      displayName: sanitizedName,
      updatedAt: serverTimestamp(),
    });
    setCachedStudentName(safeUid, sanitizedName);
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }

  // Also sync any existing learning records belonging to this student so My Records and Teacher View match
  try {
    const q = query(collection(db, 'learningRecords'), where('studentUid', '==', safeUid));
    const snap = await getDocs(q);
    if (!snap.empty) {
      const batch = writeBatch(db);
      let hasUpdates = false;
      snap.docs.forEach((docSnap) => {
        if (docSnap.data().studentName !== sanitizedName) {
          batch.update(docSnap.ref, { studentName: sanitizedName });
          hasUpdates = true;
        }
      });
      if (hasUpdates) {
        await batch.commit();
      }
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, 'learningRecords');
  }

  return sanitizedName;
}

function dedupeWords(words: string[]): string[] {
  const seen = new Set<string>();
  const result: string[] = [];
  for (const raw of words) {
    const clean = String(raw).trim().slice(0, 60);
    if (!clean) continue;
    const key = clean.toLowerCase();
    if (!seen.has(key)) {
      seen.add(key);
      result.push(clean);
      if (result.length >= 50) break;
    }
  }
  return result;
}

function sanitizeLearningRecordPayload(
  input: Omit<LearningRecordItem, 'id' | 'createdAtMs'>
) {
  const studentUid = input.studentUid.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 128);
  const studentName = (input.studentName || 'Student').trim().slice(0, 100) || 'Student';
  const dateDisplay = (input.dateDisplay || new Date().toLocaleDateString('en-CA'))
    .trim()
    .slice(0, 40);
  const inferenceTotal = Math.max(1, Math.min(50, Math.floor(input.inferenceTotal)));
  const inferenceScore = Math.max(0, Math.min(inferenceTotal, Math.floor(input.inferenceScore)));
  const readingTotalSentences = Math.max(
    1,
    Math.min(100, Math.floor(input.readingTotalSentences))
  );
  const readingFirstTryCount = Math.max(
    0,
    Math.min(readingTotalSentences, Math.floor(input.readingFirstTryCount))
  );
  const wordBank = dedupeWords(input.wordBank || []);
  const feelingSentence =
    (input.feelingSentence || 'I felt happy because I finished the story!')
      .trim()
      .slice(0, 300) || 'I felt happy because I finished the story!';

  return {
    studentUid,
    studentName,
    dateDisplay,
    inferenceScore,
    inferenceTotal,
    readingFirstTryCount,
    readingTotalSentences,
    wordBank,
    feelingSentence,
  };
}

export async function createLearningRecord(
  recordId: string,
  input: Omit<LearningRecordItem, 'id' | 'createdAtMs'>
): Promise<void> {
  const safeId = recordId.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 128);
  const path = `learningRecords/${safeId}`;
  const sanitized = sanitizeLearningRecordPayload(input);
  try {
    await setDoc(doc(db, 'learningRecords', safeId), {
      ...sanitized,
      createdAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function updateLearningRecordFeeling(
  recordId: string,
  feelingSentence: string
): Promise<void> {
  const safeId = recordId.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 128);
  const path = `learningRecords/${safeId}`;
  const sanitizedSentence = feelingSentence.trim().slice(0, 300);
  if (!sanitizedSentence) return;
  try {
    await updateDoc(doc(db, 'learningRecords', safeId), {
      feelingSentence: sanitizedSentence,
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

function mapDocToRecord(docId: string, data: Record<string, any>): LearningRecordItem {
  const ts = data.createdAt instanceof Timestamp ? data.createdAt.toMillis() : 0;
  return {
    id: docId,
    studentUid: String(data.studentUid || ''),
    studentName: String(data.studentName || 'Student'),
    dateDisplay: String(data.dateDisplay || ''),
    inferenceScore: Number(data.inferenceScore ?? 0),
    inferenceTotal: Number(data.inferenceTotal ?? 5),
    readingFirstTryCount: Number(data.readingFirstTryCount ?? 0),
    readingTotalSentences: Number(data.readingTotalSentences ?? 18),
    wordBank: Array.isArray(data.wordBank) ? dedupeWords(data.wordBank.map(String)) : undefined,
    feelingSentence: String(data.feelingSentence || ''),
    createdAtMs: ts,
  };
}

export function subscribeMyLearningRecords(
  uid: string,
  onRecords: (records: LearningRecordItem[]) => void,
  onError?: (err: Error) => void
): () => void {
  const path = 'learningRecords';
  const q = query(collection(db, path), where('studentUid', '==', uid));
  return onSnapshot(
    q,
    (snapshot) => {
      const items = snapshot.docs
        .map((d) => mapDocToRecord(d.id, d.data()))
        .sort((a, b) => b.createdAtMs - a.createdAtMs);
      onRecords(items);
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.LIST, path);
      } catch (wrapped) {
        onError?.(wrapped instanceof Error ? wrapped : new Error(String(wrapped)));
      }
    }
  );
}

export function subscribeAllLearningRecords(
  onRecords: (records: LearningRecordItem[]) => void,
  onError?: (err: Error) => void
): () => void {
  const path = 'learningRecords';
  const q = query(collection(db, path), orderBy('createdAt', 'desc'));
  return onSnapshot(
    q,
    (snapshot) => {
      const items = snapshot.docs
        .map((d) => mapDocToRecord(d.id, d.data()))
        .sort((a, b) => b.createdAtMs - a.createdAtMs);
      onRecords(items);
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.LIST, path);
      } catch (wrapped) {
        onError?.(wrapped instanceof Error ? wrapped : new Error(String(wrapped)));
      }
    }
  );
}
