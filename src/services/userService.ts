import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  increment,
  limit,
  query,
  serverTimestamp,
  setDoc,
  Timestamp,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from '../firebase';
import type { ChatMessage } from '../utils/chat';
import { MAX_MEMORY_SUMMARY_CHARS } from '../utils/agentThinking';
import {
  CREDIT_COST_PER_MESSAGE,
  INVITE_REWARD_CREDITS,
  INVITEE_BONUS_CREDITS,
  INITIAL_CREDITS,
  computeDailyResetCredits,
  generateInviteCode,
  getNextMidnightDate,
  isAdult,
  isValidInviteCodeFormat,
  needsDailyReset,
  normalizeInviteCode,
} from '../utils/creditsAndAge';
import { validateAgentPrompt, validateNickname } from '../utils/profileSettings';
import {
  DEFAULT_OLLAMA_MODEL,
  normalizeOllamaModel,
} from '../utils/ollama';

export interface UserProfile {
  uid: string;
  displayName: string;
  email: string;
  birthDate: string;
  ageVerified: boolean;
  credits: number;
  nextResetAtMs: number;
  inviteCode: string;
  referredByUid: string;
  inviteRewardClaimed: boolean;
  claimedReferralUids: string[];
  nickname: string;
  agentPrompt: string;
  ollamaModel: string;
  memorySummary: string;
}

export interface ReferralSummary {
  inviteeUid: string;
  inviteeName: string;
  createdAtMs: number;
}

export interface ChatSessionSummary {
  id: string;
  title: string;
  updatedAtMs: number;
}

const LOCAL_CHAT_PREFIX = 'lux_code_chat_v1_';
const LOCAL_MEMORY_PREFIX = 'lux_code_memory_v1_';

function sanitizeId(raw: string, fallback: string): string {
  const clean = raw.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 128);
  return clean || fallback;
}

function parseUserDoc(uid: string, raw: Record<string, unknown>): UserProfile {
  const nextResetRaw = raw.nextResetAt;
  let nextResetAtMs = getNextMidnightDate().getTime();
  if (nextResetRaw instanceof Timestamp) {
    nextResetAtMs = nextResetRaw.toMillis();
  }

  return {
    uid: typeof raw.uid === 'string' ? raw.uid : uid,
    displayName: typeof raw.displayName === 'string' ? raw.displayName : 'Usuário',
    email: typeof raw.email === 'string' ? raw.email : '',
    birthDate: typeof raw.birthDate === 'string' ? raw.birthDate : '',
    ageVerified: raw.ageVerified === true,
    credits: typeof raw.credits === 'number' ? raw.credits : 0,
    nextResetAtMs,
    inviteCode: typeof raw.inviteCode === 'string' ? raw.inviteCode : '',
    referredByUid: typeof raw.referredByUid === 'string' ? raw.referredByUid : '',
    inviteRewardClaimed: raw.inviteRewardClaimed === true,
    claimedReferralUids: Array.isArray(raw.claimedReferralUids)
      ? raw.claimedReferralUids.filter((x): x is string => typeof x === 'string')
      : [],
    nickname: typeof raw.nickname === 'string' ? raw.nickname : '',
    agentPrompt: typeof raw.agentPrompt === 'string' ? raw.agentPrompt : '',
    ollamaModel: normalizeOllamaModel(
      typeof raw.ollamaModel === 'string' ? raw.ollamaModel : DEFAULT_OLLAMA_MODEL
    ),
    memorySummary:
      typeof raw.memorySummary === 'string'
        ? raw.memorySummary.slice(0, MAX_MEMORY_SUMMARY_CHARS)
        : '',
  };
}

export async function fetchUserProfile(uid: string): Promise<UserProfile | null> {
  const path = `users/${uid}`;
  try {
    const snap = await getDoc(doc(db, 'users', uid));
    if (!snap.exists()) {
      return null;
    }
    return parseUserDoc(uid, snap.data() as Record<string, unknown>);
  } catch (err) {
    handleFirestoreError(err, OperationType.GET, path);
  }
}

export async function resolveInviteCodeOwner(
  rawCode: string,
  currentUid: string
): Promise<{ valid: true; code: string; ownerUid: string } | { valid: false; reason: string }> {
  const code = normalizeInviteCode(rawCode);
  if (!code) {
    return { valid: false, reason: 'Informe um código de convite.' };
  }
  if (!isValidInviteCodeFormat(code)) {
    return { valid: false, reason: 'Formato de código inválido.' };
  }

  const path = `inviteCodes/${code}`;
  try {
    const snap = await getDoc(doc(db, 'inviteCodes', code));
    if (!snap.exists()) {
      return { valid: false, reason: 'Código de convite não encontrado.' };
    }
    const data = snap.data() as { ownerUid?: string };
    if (!data.ownerUid || data.ownerUid === currentUid) {
      return { valid: false, reason: 'Você não pode usar o seu próprio código de convite.' };
    }
    return { valid: true, code, ownerUid: data.ownerUid };
  } catch (err) {
    handleFirestoreError(err, OperationType.GET, path);
  }
}

async function allocateUniqueInviteCode(uid: string): Promise<string> {
  for (let salt = 0; salt < 6; salt++) {
    const candidate = generateInviteCode(uid, salt);
    const snap = await getDoc(doc(db, 'inviteCodes', candidate));
    if (!snap.exists()) {
      return candidate;
    }
  }
  return `LUX-${Date.now().toString(36).toUpperCase().slice(-6)}`;
}

export async function createUserProfileAndReferral(params: {
  uid: string;
  displayName: string;
  email: string;
  birthDate: string;
  inviteCodeInput?: string;
}): Promise<UserProfile> {
  if (!isAdult(params.birthDate)) {
    throw new Error('O acesso ao Lux Code é permitido apenas para maiores de 18 anos.');
  }

  let referredByUid = '';
  let usedInviteCode = '';
  const cleanInvite = normalizeInviteCode(params.inviteCodeInput ?? '');

  if (cleanInvite) {
    const resolved = await resolveInviteCodeOwner(cleanInvite, params.uid);
    if (!resolved.valid) {
      throw new Error(resolved.reason);
    }
    referredByUid = resolved.ownerUid;
    usedInviteCode = resolved.code;
  }

  const cleanName = params.displayName.trim().slice(0, 120) || 'Usuário';
  const cleanEmail = params.email.trim().slice(0, 200);
  const myInviteCode = await allocateUniqueInviteCode(params.uid);
  const nextMidnight = getNextMidnightDate();
  const initialCredits = referredByUid
    ? INITIAL_CREDITS + INVITEE_BONUS_CREDITS
    : INITIAL_CREDITS;

  const batch = writeBatch(db);

  batch.set(doc(db, 'inviteCodes', myInviteCode), {
    code: myInviteCode,
    ownerUid: params.uid,
    createdAt: serverTimestamp(),
  });

  if (referredByUid && usedInviteCode) {
    batch.set(doc(db, 'referrals', params.uid), {
      inviterUid: referredByUid,
      inviteeUid: params.uid,
      inviteeName: cleanName,
      code: usedInviteCode,
      createdAt: serverTimestamp(),
    });
  }

  const defaultNickCheck = validateNickname(cleanName.split(' ')[0] ?? '');
  const initialNickname = defaultNickCheck.valid ? defaultNickCheck.value : '';

  batch.set(doc(db, 'users', params.uid), {
    uid: params.uid,
    displayName: cleanName,
    email: cleanEmail,
    birthDate: params.birthDate,
    ageVerified: true,
    credits: initialCredits,
    nextResetAt: Timestamp.fromDate(nextMidnight),
    inviteCode: myInviteCode,
    referredByUid,
    inviteRewardClaimed: false,
    claimedReferralUids: [],
    nickname: initialNickname,
    agentPrompt: '',
    ollamaModel: DEFAULT_OLLAMA_MODEL,
    memorySummary: '',
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });

  try {
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `users/${params.uid}`);
  }

  return {
    uid: params.uid,
    displayName: cleanName,
    email: cleanEmail,
    birthDate: params.birthDate,
    ageVerified: true,
    credits: initialCredits,
    nextResetAtMs: nextMidnight.getTime(),
    inviteCode: myInviteCode,
    referredByUid,
    inviteRewardClaimed: false,
    claimedReferralUids: [],
    nickname: initialNickname,
    agentPrompt: '',
    ollamaModel: DEFAULT_OLLAMA_MODEL,
    memorySummary: '',
  };
}

export async function applyDailyResetIfNeeded(
  profile: UserProfile
): Promise<UserProfile> {
  if (!needsDailyReset(profile.nextResetAtMs)) {
    return profile;
  }

  const nextMidnight = getNextMidnightDate();
  const nextCredits = computeDailyResetCredits(profile.credits);
  const path = `users/${profile.uid}`;

  try {
    await updateDoc(doc(db, 'users', profile.uid), {
      credits: nextCredits,
      nextResetAt: Timestamp.fromDate(nextMidnight),
      updatedAt: serverTimestamp(),
    });
    return {
      ...profile,
      credits: nextCredits,
      nextResetAtMs: nextMidnight.getTime(),
    };
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function deductMessageCredit(uid: string): Promise<void> {
  const path = `users/${uid}`;
  try {
    await updateDoc(doc(db, 'users', uid), {
      credits: increment(-CREDIT_COST_PER_MESSAGE),
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function updateUserProfileSettings(
  uid: string,
  updates: {
    nickname?: string;
    agentPrompt?: string;
    ollamaModel?: string;
  }
): Promise<{
  nickname?: string;
  agentPrompt?: string;
  ollamaModel?: string;
}> {
  const payload: Record<string, unknown> = {
    updatedAt: serverTimestamp(),
  };
  const result: {
    nickname?: string;
    agentPrompt?: string;
    ollamaModel?: string;
  } = {};

  if (updates.nickname !== undefined) {
    const check = validateNickname(updates.nickname);
    if (!check.valid) {
      throw new Error(check.reason);
    }
    payload.nickname = check.value;
    result.nickname = check.value;
  }

  if (updates.agentPrompt !== undefined) {
    const check = validateAgentPrompt(updates.agentPrompt);
    if (!check.valid) {
      throw new Error(check.reason);
    }
    payload.agentPrompt = check.value;
    result.agentPrompt = check.value;
  }

  if (updates.ollamaModel !== undefined) {
    const normalized = normalizeOllamaModel(updates.ollamaModel);
    payload.ollamaModel = normalized;
    result.ollamaModel = normalized;
  }

  const path = `users/${uid}`;
  try {
    await updateDoc(doc(db, 'users', uid), payload);
    return result;
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export function loadLocalMemorySummary(uid: string): string {
  try {
    return (window.localStorage.getItem(`${LOCAL_MEMORY_PREFIX}${uid}`) ?? '').slice(
      0,
      MAX_MEMORY_SUMMARY_CHARS
    );
  } catch {
    return '';
  }
}

export function saveLocalMemorySummary(uid: string, summary: string): void {
  try {
    window.localStorage.setItem(
      `${LOCAL_MEMORY_PREFIX}${uid}`,
      summary.slice(0, MAX_MEMORY_SUMMARY_CHARS)
    );
  } catch {
    // Ignore storage quota errors
  }
}

export async function persistCrossChatMemory(uid: string, nextSummary: string): Promise<void> {
  const bounded = nextSummary.trim().slice(0, MAX_MEMORY_SUMMARY_CHARS);
  saveLocalMemorySummary(uid, bounded);
  const path = `users/${uid}`;
  try {
    await updateDoc(doc(db, 'users', uid), {
      memorySummary: bounded,
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function fetchReferrals(uid: string): Promise<ReferralSummary[]> {
  const path = 'referrals';
  try {
    const q = query(
      collection(db, 'referrals'),
      where('inviterUid', '==', uid),
      limit(20)
    );
    const snap = await getDocs(q);
    return snap.docs.map((d) => {
      const data = d.data() as Record<string, unknown>;
      const createdRaw = data.createdAt;
      return {
        inviteeUid: typeof data.inviteeUid === 'string' ? data.inviteeUid : d.id,
        inviteeName: typeof data.inviteeName === 'string' ? data.inviteeName : 'Amigo',
        createdAtMs:
          createdRaw instanceof Timestamp ? createdRaw.toMillis() : Date.now(),
      };
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, path);
  }
}

export async function claimThreeFriendReward(
  uid: string,
  referrals: ReferralSummary[]
): Promise<number> {
  const uniqueUids = Array.from(new Set(referrals.map((r) => r.inviteeUid))).slice(0, 3);
  if (uniqueUids.length < 3) {
    throw new Error('Convide 3 amigos para liberar o bônus de +500 créditos.');
  }

  const path = `users/${uid}`;
  try {
    await updateDoc(doc(db, 'users', uid), {
      credits: increment(INVITE_REWARD_CREDITS),
      inviteRewardClaimed: true,
      claimedReferralUids: uniqueUids,
      updatedAt: serverTimestamp(),
    });
    return INVITE_REWARD_CREDITS;
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export function loadLocalMessages(uid: string, chatId: string = 'default'): ChatMessage[] {
  const safeChatId = sanitizeId(chatId, 'default');
  try {
    const raw = window.localStorage.getItem(`${LOCAL_CHAT_PREFIX}${uid}_${safeChatId}`);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (item): item is ChatMessage =>
        Boolean(item) &&
        typeof item === 'object' &&
        typeof (item as ChatMessage).id === 'string' &&
        ((item as ChatMessage).role === 'user' || (item as ChatMessage).role === 'model') &&
        typeof (item as ChatMessage).text === 'string'
    );
  } catch {
    return [];
  }
}

export function saveLocalMessages(
  uid: string,
  chatId: string = 'default',
  messages: ChatMessage[]
): void {
  const safeChatId = sanitizeId(chatId, 'default');
  try {
    const clean = messages
      .filter((m) => m.status !== 'error' && m.text.trim().length > 0)
      .slice(-100);
    window.localStorage.setItem(
      `${LOCAL_CHAT_PREFIX}${uid}_${safeChatId}`,
      JSON.stringify(clean)
    );
  } catch {
    // Ignore storage quota issues gracefully
  }
}

export function clearLocalMessages(uid: string, chatId: string = 'default'): void {
  const safeChatId = sanitizeId(chatId, 'default');
  try {
    window.localStorage.removeItem(`${LOCAL_CHAT_PREFIX}${uid}_${safeChatId}`);
  } catch {
    // Ignore
  }
}

export async function fetchChatSessions(uid: string): Promise<ChatSessionSummary[]> {
  const path = `users/${uid}/chatSessions`;
  try {
    const q = query(
      collection(db, 'users', uid, 'chatSessions'),
      where('ownerUid', '==', uid),
      limit(50)
    );
    const snap = await getDocs(q);
    const sessions = snap.docs.map((d) => {
      const data = d.data() as Record<string, unknown>;
      const updatedRaw = data.updatedAt;
      return {
        id: d.id,
        title: typeof data.title === 'string' && data.title.trim() ? data.title.trim() : 'Conversa',
        updatedAtMs: updatedRaw instanceof Timestamp ? updatedRaw.toMillis() : Date.now(),
      };
    });
    sessions.sort((a, b) => b.updatedAtMs - a.updatedAtMs);
    return sessions;
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, path);
  }
}

export async function saveChatSessionMeta(
  uid: string,
  chatId: string,
  title: string
): Promise<void> {
  const safeChatId = sanitizeId(chatId, 'default');
  const path = `users/${uid}/chatSessions/${safeChatId}`;
  const cleanTitle = title.replace(/\s+/g, ' ').trim().slice(0, 80) || 'Nova Conversa';
  const sessionRef = doc(db, 'users', uid, 'chatSessions', safeChatId);

  try {
    const existingSnap = await getDoc(sessionRef);
    if (!existingSnap.exists()) {
      await setDoc(sessionRef, {
        id: safeChatId,
        ownerUid: uid,
        title: cleanTitle,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } else {
      const existingData = existingSnap.data() as { title?: unknown };
      const preservedTitle =
        typeof existingData.title === 'string' && existingData.title.trim()
          ? existingData.title.trim().slice(0, 80)
          : cleanTitle;
      await updateDoc(sessionRef, {
        title: preservedTitle,
        updatedAt: serverTimestamp(),
      });
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, path);
  }
}

export async function deleteChatSession(uid: string, chatId: string): Promise<void> {
  const safeChatId = sanitizeId(chatId, 'default');
  const sessionPath = `users/${uid}/chatSessions/${safeChatId}`;
  try {
    const msgQuery = query(
      collection(db, 'users', uid, 'chats', safeChatId, 'messages'),
      where('ownerUid', '==', uid),
      limit(200)
    );
    const msgSnap = await getDocs(msgQuery);

    const batch = writeBatch(db);
    for (const d of msgSnap.docs) {
      batch.delete(d.ref);
    }

    if (safeChatId === 'default') {
      const legacyQuery = query(
        collection(db, 'users', uid, 'messages'),
        where('ownerUid', '==', uid),
        limit(200)
      );
      const legacySnap = await getDocs(legacyQuery);
      for (const d of legacySnap.docs) {
        batch.delete(d.ref);
      }
    }

    const sessionRef = doc(db, 'users', uid, 'chatSessions', safeChatId);
    const sessionSnap = await getDoc(sessionRef);
    if (sessionSnap.exists()) {
      batch.delete(sessionRef);
    } else {
      // Ensure no orphaned meta doc remains
      await deleteDoc(sessionRef).catch(() => {});
    }

    await batch.commit();
    clearLocalMessages(uid, safeChatId);
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, sessionPath);
  }
}

export async function loadServerMessages(
  uid: string,
  chatId: string = 'default'
): Promise<ChatMessage[]> {
  const safeChatId = sanitizeId(chatId, 'default');
  const path = `users/${uid}/chats/${safeChatId}/messages`;
  try {
    const q = query(
      collection(db, 'users', uid, 'chats', safeChatId, 'messages'),
      where('ownerUid', '==', uid),
      limit(200)
    );
    const snap = await getDocs(q);
    let docs = snap.docs;

    if (docs.length === 0 && safeChatId === 'default') {
      const legacyQ = query(
        collection(db, 'users', uid, 'messages'),
        where('ownerUid', '==', uid),
        limit(200)
      );
      const legacySnap = await getDocs(legacyQ);
      docs = legacySnap.docs;
    }

    const mapped = docs.map((d) => {
      const data = d.data() as Record<string, unknown>;
      return {
        orderIndex: typeof data.orderIndex === 'number' ? data.orderIndex : 0,
        msg: {
          id: typeof data.id === 'string' ? data.id : d.id,
          role: data.role === 'model' ? ('model' as const) : ('user' as const),
          text: typeof data.text === 'string' ? data.text : '',
          status: 'done' as const,
        },
      };
    });

    mapped.sort((a, b) => a.orderIndex - b.orderIndex);
    return mapped.map((entry) => entry.msg);
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, path);
  }
}

export async function saveServerMessage(
  uid: string,
  chatId: string = 'default',
  message: ChatMessage,
  orderIndex: number
): Promise<void> {
  const safeChatId = sanitizeId(chatId, 'default');
  const cleanText = message.text.trim().slice(0, 24000);
  if (!cleanText) return;
  const safeId = sanitizeId(message.id, `msg-${Date.now()}`);
  const path = `users/${uid}/chats/${safeChatId}/messages/${safeId}`;
  try {
    await setDoc(doc(db, 'users', uid, 'chats', safeChatId, 'messages', safeId), {
      id: safeId,
      ownerUid: uid,
      role: message.role,
      text: cleanText,
      orderIndex,
      createdAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, path);
  }
}
