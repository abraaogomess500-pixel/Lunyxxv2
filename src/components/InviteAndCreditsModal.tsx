import { useEffect, useState } from 'react';
import { Check, Copy, Gift, Users, X } from 'lucide-react';
import type { ReferralSummary, UserProfile } from '../services/userService';
import {
  canClaimInviteReward,
  CREDIT_COST_PER_MESSAGE,
  DAILY_RESET_CREDITS,
  formatCountdownToMidnight,
  INVITE_REWARD_CREDITS,
  INVITEE_BONUS_CREDITS,
  INVITES_REQUIRED_FOR_REWARD,
  LUNYX_CREDIT_COST_PER_MESSAGE,
} from '../utils/creditsAndAge';

interface InviteAndCreditsModalProps {
  open: boolean;
  profile: UserProfile;
  referrals: ReferralSummary[];
  onClose: () => void;
  onClaimReward: () => Promise<void>;
}

export function InviteAndCreditsModal({
  open,
  profile,
  referrals,
  onClose,
  onClaimReward,
}: InviteAndCreditsModalProps) {
  const [copiedType, setCopiedType] = useState<'code' | 'link' | null>(null);
  const [claiming, setClaiming] = useState(false);
  const [error, setError] = useState('');
  const [nowMs, setNowMs] = useState(() => Date.now());

  useEffect(() => {
    if (!open) return;
    setNowMs(Date.now());
    const id = window.setInterval(() => setNowMs(Date.now()), 30000);
    return () => window.clearInterval(id);
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  if (!open) return null;

  const inviteLink = `${window.location.origin}/?convite=${encodeURIComponent(
    profile.inviteCode
  )}`;
  const countdown = formatCountdownToMidnight(profile.nextResetAtMs, nowMs);
  const referralCount = referrals.length;
  const progressCount = Math.min(INVITES_REQUIRED_FOR_REWARD, referralCount);
  const rewardReady = canClaimInviteReward(referralCount, profile.inviteRewardClaimed);

  const handleCopy = async (text: string, kind: 'code' | 'link') => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedType(kind);
      window.setTimeout(() => setCopiedType(null), 1800);
    } catch {
      // Clipboard API unavailable
    }
  };

  const handleClaim = async () => {
    setError('');
    setClaiming(true);
    try {
      await onClaimReward();
    } catch (err) {
      setError(
        err instanceof Error && err.message
          ? err.message
          : 'Não foi possível resgatar o bônus agora.'
      );
    } finally {
      setClaiming(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 px-4 py-6 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-labelledby="credits-modal-title"
    >
      <div className="w-full max-w-[480px] rounded-2xl border border-white/15 bg-[#0B0D12] p-6 shadow-[0_24px_64px_rgba(0,0,0,0.9)]">
        <div className="flex items-center justify-between gap-4">
          <h2
            id="credits-modal-title"
            className="text-lg font-semibold tracking-tight text-white"
          >
            Créditos e Convites
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Fechar janela de créditos e convites"
            className="inline-flex h-10 w-10 items-center justify-center rounded-xl text-[#94A3B8] transition-colors hover:bg-white/10 hover:text-white"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        {/* Credits Summary */}
        <div className="mt-4 rounded-xl border border-white/12 bg-white/[0.04] p-4">
          <div className="flex items-baseline justify-between gap-4">
            <span className="text-xs font-medium text-[#94A3B8]">Saldo disponível</span>
            <span className="text-2xl font-semibold tabular-nums text-white">
              {profile.credits.toLocaleString('pt-BR')} créditos
            </span>
          </div>
          <div className="mt-2 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-[#94A3B8]">
            <span>
              {CREDIT_COST_PER_MESSAGE} créditos (chat normal) · {LUNYX_CREDIT_COST_PER_MESSAGE}{' '}
              créditos (Lunyx 2.0)
            </span>
            <span aria-hidden="true">·</span>
            <span>
              Reinício diário para {DAILY_RESET_CREDITS} créditos à 00:00 (em {countdown})
            </span>
          </div>
        </div>

        {/* 3 Friends Invite System */}
        <div className="mt-4 rounded-xl border border-white/12 bg-white/[0.03] p-4">
          <div className="flex items-start justify-between gap-3">
            <div>
              <div className="flex items-center gap-2 text-sm font-semibold text-white">
                <Gift className="h-4 w-4 text-[#E2E8F0]" aria-hidden="true" />
                <span>Convide 3 amigos e ganhe +{INVITE_REWARD_CREDITS} créditos</span>
              </div>
              <p className="mt-1 text-xs leading-relaxed text-[#94A3B8]">
                Cada novo usuário que entrar com seu link ou chave de convite recebe{' '}
                <span className="text-[#E2E8F0]">+{INVITEE_BONUS_CREDITS} créditos</span> de
                bônus. Ao completar 3 amigos, você ganha +{INVITE_REWARD_CREDITS}.
              </p>
            </div>
            <span className="shrink-0 font-mono text-xs font-semibold tabular-nums text-[#E2E8F0]">
              {progressCount}/{INVITES_REQUIRED_FOR_REWARD}
            </span>
          </div>

          {/* Progress Bar */}
          <div className="mt-3 h-2 w-full overflow-hidden rounded-full bg-white/10">
            <div
              className="h-full rounded-full bg-gradient-to-r from-[#94A3B8] to-white transition-all duration-300"
              style={{
                width: `${(progressCount / INVITES_REQUIRED_FOR_REWARD) * 100}%`,
              }}
            />
          </div>

          {/* Invite Key + Link */}
          <div className="mt-4 space-y-2.5">
            <div className="flex items-center justify-between gap-2 rounded-xl border border-white/12 bg-[#07090C] px-3 py-2">
              <div className="min-w-0">
                <div className="text-[11px] text-[#94A3B8]">Sua chave de convite</div>
                <div className="truncate font-mono text-sm font-semibold text-white">
                  {profile.inviteCode}
                </div>
              </div>
              <button
                type="button"
                onClick={() => handleCopy(profile.inviteCode, 'code')}
                className="inline-flex min-h-[36px] shrink-0 items-center gap-1.5 rounded-lg border border-white/15 bg-white/10 px-3 py-1.5 text-xs font-medium text-white transition-colors hover:bg-white/20 whitespace-nowrap"
              >
                {copiedType === 'code' ? (
                  <>
                    <Check className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Copiada</span>
                  </>
                ) : (
                  <>
                    <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Copiar chave</span>
                  </>
                )}
              </button>
            </div>

            <div className="flex items-center justify-between gap-2 rounded-xl border border-white/12 bg-[#07090C] px-3 py-2">
              <div className="min-w-0">
                <div className="text-[11px] text-[#94A3B8]">Link de convite</div>
                <div className="truncate text-xs text-[#CBD5E1]">{inviteLink}</div>
              </div>
              <button
                type="button"
                onClick={() => handleCopy(inviteLink, 'link')}
                className="inline-flex min-h-[36px] shrink-0 items-center gap-1.5 rounded-lg border border-white/15 bg-white/10 px-3 py-1.5 text-xs font-medium text-white transition-colors hover:bg-white/20 whitespace-nowrap"
              >
                {copiedType === 'link' ? (
                  <>
                    <Check className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Copiado</span>
                  </>
                ) : (
                  <>
                    <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Copiar link</span>
                  </>
                )}
              </button>
            </div>
          </div>

          {referrals.length > 0 ? (
            <div className="mt-3.5 border-t border-white/10 pt-3">
              <div className="flex items-center gap-1.5 text-xs font-medium text-[#CBD5E1]">
                <Users className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Amigos convidados</span>
              </div>
              <ul className="mt-1.5 space-y-1 text-xs text-[#94A3B8]">
                {referrals.slice(0, 5).map((r) => (
                  <li key={r.inviteeUid} className="flex items-center justify-between">
                    <span className="truncate">{r.inviteeName}</span>
                    <span className="shrink-0 text-[#CBD5E1]">+{INVITEE_BONUS_CREDITS} bônus</span>
                  </li>
                ))}
              </ul>
            </div>
          ) : null}

          {error ? (
            <p
              role="alert"
              className="mt-3 rounded-lg border border-red-400/35 bg-red-950/60 px-3 py-2 text-xs text-red-200"
            >
              {error}
            </p>
          ) : null}

          <div className="mt-4">
            {profile.inviteRewardClaimed ? (
              <div className="rounded-xl border border-white/15 bg-white/5 px-4 py-2.5 text-center text-xs font-medium text-[#CBD5E1]">
                Recompensa de +{INVITE_REWARD_CREDITS} créditos já resgatada
              </div>
            ) : (
              <button
                type="button"
                disabled={!rewardReady || claiming}
                onClick={handleClaim}
                className="inline-flex min-h-[42px] w-full items-center justify-center rounded-xl bg-gradient-to-b from-white to-[#CBD5E1] px-4 py-2 text-xs font-semibold text-[#050608] transition-opacity hover:opacity-95 disabled:cursor-not-allowed disabled:bg-white/10 disabled:bg-none disabled:text-[#64748B]"
              >
                {claiming
                  ? 'Resgatando...'
                  : rewardReady
                    ? `Resgatar +${INVITE_REWARD_CREDITS} créditos`
                    : `Faltam ${INVITES_REQUIRED_FOR_REWARD - progressCount} amigo(s) para resgatar`}
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
