export const INITIAL_CREDITS = 1300;
export const DAILY_RESET_CREDITS = 300;
export const CREDIT_COST_PER_MESSAGE = 2;
export const LUNYX_CREDIT_COST_PER_MESSAGE = 10;
export const INVITE_REWARD_CREDITS = 500;
export const INVITEE_BONUS_CREDITS = 200;
export const INVITES_REQUIRED_FOR_REWARD = 3;
export const MIN_AGE_YEARS = 18;

export function calculateAgeYears(
  birthDateIso: string,
  referenceDate: Date = new Date()
): number | null {
  const match = birthDateIso.trim().match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!match) return null;

  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);

  if (month < 1 || month > 12 || day < 1 || day > 31) {
    return null;
  }

  const candidate = new Date(Date.UTC(year, month - 1, day));
  if (
    candidate.getUTCFullYear() !== year ||
    candidate.getUTCMonth() !== month - 1 ||
    candidate.getUTCDate() !== day
  ) {
    return null;
  }

  const refYear = referenceDate.getFullYear();
  const refMonth = referenceDate.getMonth() + 1;
  const refDay = referenceDate.getDate();

  let age = refYear - year;
  if (refMonth < month || (refMonth === month && refDay < day)) {
    age -= 1;
  }

  return age >= 0 && age <= 130 ? age : null;
}

export function isAdult(
  birthDateIso: string,
  referenceDate: Date = new Date()
): boolean {
  const age = calculateAgeYears(birthDateIso, referenceDate);
  return age !== null && age >= MIN_AGE_YEARS;
}

export function getNextMidnightDate(referenceDate: Date = new Date()): Date {
  const next = new Date(referenceDate);
  next.setHours(24, 0, 0, 0);
  if (next.getTime() <= referenceDate.getTime()) {
    next.setDate(next.getDate() + 1);
    next.setHours(0, 0, 0, 0);
  }
  return next;
}

export function needsDailyReset(
  nextResetAtMs: number,
  nowMs: number = Date.now()
): boolean {
  return Number.isFinite(nextResetAtMs) && nowMs >= nextResetAtMs;
}

export function computeDailyResetCredits(currentCredits: number): number {
  if (!Number.isFinite(currentCredits) || currentCredits < 0) {
    return DAILY_RESET_CREDITS;
  }
  return currentCredits < DAILY_RESET_CREDITS
    ? DAILY_RESET_CREDITS
    : Math.floor(currentCredits);
}

export function generateInviteCode(uid: string, salt: number = 0): string {
  const cleanUid = uid.replace(/[^a-zA-Z0-9]/g, '').toUpperCase();
  let hash = 2166136261 ^ salt;
  for (let i = 0; i < cleanUid.length; i++) {
    hash ^= cleanUid.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  const alphabet = '23456789ABCDEFGHJKLMNPQRSTUVWXYZ';
  let suffix = '';
  let value = hash >>> 0;
  for (let i = 0; i < 6; i++) {
    suffix += alphabet[value % alphabet.length];
    value = Math.floor(value / alphabet.length) ^ ((i + 1) * 7919);
    value = value >>> 0;
  }
  return `LUX-${suffix}`;
}

export function normalizeInviteCode(raw: string): string {
  return raw
    .trim()
    .toUpperCase()
    .replace(/[^A-Z0-9-]/g, '');
}

export function isValidInviteCodeFormat(code: string): boolean {
  return /^[A-Z0-9-]{4,24}$/.test(code);
}

export function canClaimInviteReward(
  referralCount: number,
  alreadyClaimed: boolean
): boolean {
  return !alreadyClaimed && referralCount >= INVITES_REQUIRED_FOR_REWARD;
}

export function formatCountdownToMidnight(
  nextResetAtMs: number,
  nowMs: number = Date.now()
): string {
  const diffMs = Math.max(0, nextResetAtMs - nowMs);
  const totalMinutes = Math.ceil(diffMs / 60000);
  const hours = Math.floor(totalMinutes / 60);
  const minutes = totalMinutes % 60;
  return `${String(hours).padStart(2, '0')}h ${String(minutes).padStart(2, '0')}m`;
}
