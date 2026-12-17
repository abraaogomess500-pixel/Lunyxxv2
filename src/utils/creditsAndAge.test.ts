import test from 'node:test';
import assert from 'node:assert/strict';
import {
  calculateAgeYears,
  canClaimInviteReward,
  computeDailyResetCredits,
  formatCountdownToMidnight,
  generateInviteCode,
  getNextMidnightDate,
  isAdult,
  isValidInviteCodeFormat,
  needsDailyReset,
  normalizeInviteCode,
} from './creditsAndAge';

test('calculateAgeYears and isAdult enforce exact 18+ birthday boundary', () => {
  const ref = new Date(2026, 11, 14); // 2026-12-14
  assert.equal(calculateAgeYears('2008-12-14', ref), 18);
  assert.equal(isAdult('2008-12-14', ref), true);

  assert.equal(calculateAgeYears('2008-12-15', ref), 17);
  assert.equal(isAdult('2008-12-15', ref), false);

  assert.equal(calculateAgeYears('2000-02-30', ref), null);
  assert.equal(isAdult('invalid', ref), false);
});

test('getNextMidnightDate, needsDailyReset, and computeDailyResetCredits handle 00:00 rollover', () => {
  const now = new Date(2026, 11, 14, 23, 30, 0);
  const midnight = getNextMidnightDate(now);
  assert.equal(midnight.getFullYear(), 2026);
  assert.equal(midnight.getMonth(), 11);
  assert.equal(midnight.getDate(), 15);
  assert.equal(midnight.getHours(), 0);
  assert.equal(midnight.getMinutes(), 0);

  assert.equal(needsDailyReset(midnight.getTime(), now.getTime()), false);
  assert.equal(needsDailyReset(midnight.getTime(), midnight.getTime()), true);

  assert.equal(computeDailyResetCredits(0), 300);
  assert.equal(computeDailyResetCredits(120), 300);
  assert.equal(computeDailyResetCredits(850), 850);
});

test('generateInviteCode, normalizeInviteCode, and canClaimInviteReward validate invite rewards', () => {
  const code = generateInviteCode('firebaseUid12345');
  assert.ok(isValidInviteCodeFormat(code));
  assert.ok(code.startsWith('LUX-'));

  assert.equal(normalizeInviteCode('  lux-abc123  '), 'LUX-ABC123');
  assert.equal(canClaimInviteReward(2, false), false);
  assert.equal(canClaimInviteReward(3, false), true);
  assert.equal(canClaimInviteReward(3, true), false);
});

test('formatCountdownToMidnight renders zero-padded hours and minutes', () => {
  const start = new Date(2026, 11, 14, 18, 15, 0).getTime();
  const target = new Date(2026, 11, 15, 0, 0, 0).getTime();
  assert.equal(formatCountdownToMidnight(target, start), '05h 45m');
});
