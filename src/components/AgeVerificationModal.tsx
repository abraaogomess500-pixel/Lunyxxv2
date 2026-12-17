import { useState, type FormEvent } from 'react';
import { ShieldCheck } from 'lucide-react';
import { isAdult, normalizeInviteCode } from '../utils/creditsAndAge';

interface AgeVerificationModalProps {
  userName: string;
  initialInviteCode: string;
  onComplete: (params: { birthDate: string; inviteCodeInput: string }) => Promise<void>;
  onSignOut: () => void;
}

export function AgeVerificationModal({
  userName,
  initialInviteCode,
  onComplete,
  onSignOut,
}: AgeVerificationModalProps) {
  const [birthDate, setBirthDate] = useState('');
  const [inviteCodeInput, setInviteCodeInput] = useState(initialInviteCode);
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError('');

    if (!birthDate) {
      setError('Informe sua data de nascimento.');
      return;
    }

    if (!isAdult(birthDate)) {
      setError('O acesso ao Lux Code é permitido apenas para maiores de 18 anos.');
      return;
    }

    setSubmitting(true);
    try {
      await onComplete({
        birthDate,
        inviteCodeInput: normalizeInviteCode(inviteCodeInput),
      });
    } catch (err) {
      setError(
        err instanceof Error && err.message
          ? err.message
          : 'Não foi possível concluir seu cadastro. Tente novamente.'
      );
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="relative z-20 flex flex-1 items-center justify-center px-4 py-8">
      <div className="w-full max-w-[440px] rounded-2xl border border-white/15 bg-[#0B0D12]/90 p-6 shadow-[0_24px_64px_rgba(0,0,0,0.85)] backdrop-blur-xl sm:p-7">
        <div className="flex items-center gap-2.5 text-[#E2E8F0]">
          <ShieldCheck className="h-5 w-5 text-white" aria-hidden="true" />
          <h1 className="text-xl font-semibold tracking-tight text-white">
            Verificação de idade (18+)
          </h1>
        </div>

        <p className="mt-2.5 text-sm leading-relaxed text-[#94A3B8]">
          Olá, <span className="text-[#F8FAFC]">{userName}</span>. Para liberar seus{' '}
          <span className="font-medium text-white">1.300 créditos iniciais</span> e salvar sua
          memória de chat, confirme que você tem 18 anos ou mais.
        </p>

        <form onSubmit={handleSubmit} className="mt-5 space-y-4">
          <div>
            <label
              htmlFor="birth-date"
              className="block text-xs font-medium text-[#CBD5E1]"
            >
              Data de nascimento
            </label>
            <input
              id="birth-date"
              type="date"
              required
              value={birthDate}
              onChange={(e) => setBirthDate(e.target.value)}
              className="mt-1.5 w-full rounded-xl border border-white/15 bg-[#11141B] px-3.5 py-2.5 text-sm text-white focus:border-[#CBD5E1] focus:outline-none"
            />
          </div>

          <div>
            <label
              htmlFor="invite-code"
              className="block text-xs font-medium text-[#CBD5E1]"
            >
              Chave de convite (opcional · +200 créditos de bônus)
            </label>
            <input
              id="invite-code"
              type="text"
              value={inviteCodeInput}
              onChange={(e) => setInviteCodeInput(e.target.value.toUpperCase())}
              placeholder="Ex.: LUX-A1B2C3"
              maxLength={24}
              className="mt-1.5 w-full rounded-xl border border-white/15 bg-[#11141B] px-3.5 py-2.5 font-mono text-sm uppercase text-white placeholder:text-[#64748B] focus:border-[#CBD5E1] focus:outline-none"
            />
          </div>

          {error ? (
            <p
              role="alert"
              className="rounded-xl border border-red-400/35 bg-red-950/60 px-3.5 py-2.5 text-xs leading-relaxed text-red-200"
            >
              {error}
            </p>
          ) : null}

          <div className="flex flex-col gap-2.5 pt-1">
            <button
              type="submit"
              disabled={submitting}
              className="inline-flex min-h-[44px] w-full items-center justify-center rounded-xl bg-gradient-to-b from-white to-[#CBD5E1] px-4 py-2.5 text-sm font-semibold text-[#050608] shadow-[0_0_24px_rgba(255,255,255,0.18)] transition-opacity hover:opacity-95 disabled:opacity-60"
            >
              {submitting ? 'Ativando conta...' : 'Confirmar 18+ e entrar'}
            </button>
            <button
              type="button"
              onClick={onSignOut}
              disabled={submitting}
              className="inline-flex min-h-[40px] w-full items-center justify-center rounded-xl px-4 py-2 text-xs font-medium text-[#94A3B8] transition-colors hover:bg-white/5 hover:text-white"
            >
              Trocar conta Google
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
