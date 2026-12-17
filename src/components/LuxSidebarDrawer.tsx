import { useEffect, useState } from 'react';
import {
  Check,
  ChevronDown,
  ChevronRight,
  Coins,
  History,
  LogOut,
  MessageSquarePlus,
  Trash2,
  User as UserIcon,
  X,
} from 'lucide-react';
import type { UserProfile } from '../services/userService';
import {
  NICKNAME_MAX_LENGTH,
  validateNickname,
} from '../utils/profileSettings';

export interface ChatSessionSummary {
  id: string;
  title: string;
  updatedAtMs: number;
}

interface LuxSidebarDrawerProps {
  open: boolean;
  profile: UserProfile;
  photoUrl?: string | null;
  hasMessages: boolean;
  chatSessions: ChatSessionSummary[];
  activeChatId: string;
  onClose: () => void;
  onSaveSettings: (updates: { nickname?: string }) => Promise<void>;
  onOpenCredits: () => void;
  onNewChat: () => Promise<void>;
  onSelectChatSession: (chatId: string) => Promise<void>;
  onDeleteChatSession: (chatId: string) => Promise<void>;
  onSignOut: () => Promise<void>;
}

export function LuxSidebarDrawer({
  open,
  profile,
  photoUrl,
  hasMessages,
  chatSessions,
  activeChatId,
  onClose,
  onSaveSettings,
  onOpenCredits,
  onNewChat,
  onSelectChatSession,
  onDeleteChatSession,
  onSignOut,
}: LuxSidebarDrawerProps) {
  const [profileExpanded, setProfileExpanded] = useState(false);
  const [nicknameInput, setNicknameInput] = useState(profile.nickname);
  const [nicknameError, setNicknameError] = useState('');
  const [nicknameSaving, setNicknameSaving] = useState(false);
  const [nicknameSaved, setNicknameSaved] = useState(false);

  const [confirmSignOutOpen, setConfirmSignOutOpen] = useState(false);
  const [confirmNewChatOpen, setConfirmNewChatOpen] = useState(false);
  const [deleteTargetChatId, setDeleteTargetChatId] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setNicknameInput(profile.nickname);
    setNicknameError('');
    setNicknameSaved(false);
    setConfirmSignOutOpen(false);
    setConfirmNewChatOpen(false);
    setDeleteTargetChatId(null);
  }, [open, profile.nickname]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (confirmSignOutOpen) setConfirmSignOutOpen(false);
        else if (confirmNewChatOpen) setConfirmNewChatOpen(false);
        else if (deleteTargetChatId) setDeleteTargetChatId(null);
        else onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose, confirmSignOutOpen, confirmNewChatOpen, deleteTargetChatId]);

  if (!open) return null;

  const effectiveNickname = profile.nickname || profile.displayName.split(' ')[0] || 'Usuário';

  const handleSaveNickname = async (e: React.FormEvent) => {
    e.preventDefault();
    setNicknameError('');
    setNicknameSaved(false);

    const check = validateNickname(nicknameInput);
    if (!check.valid) {
      setNicknameError(check.reason);
      return;
    }

    setNicknameSaving(true);
    try {
      await onSaveSettings({ nickname: check.value });
      setNicknameInput(check.value);
      setNicknameSaved(true);
      window.setTimeout(() => setNicknameSaved(false), 2000);
    } catch (err) {
      setNicknameError(
        err instanceof Error && err.message
          ? err.message
          : 'Não foi possível salvar seu apelido.'
      );
    } finally {
      setNicknameSaving(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex"
      role="dialog"
      aria-modal="true"
      aria-label="Menu lateral do Lux Code"
    >
      {/* Backdrop */}
      <button
        type="button"
        aria-label="Fechar menu lateral"
        onClick={onClose}
        className="fixed inset-0 bg-black/70 backdrop-blur-sm"
      />

      {/* Left Drawer Panel */}
      <aside className="relative z-10 flex h-full w-full max-w-[360px] flex-col border-r border-white/15 bg-[#090B0F] shadow-[16px_0_48px_rgba(0,0,0,0.85)]">
        {/* Drawer Header */}
        <div className="flex items-center justify-between border-b border-white/10 px-5 py-4">
          <div className="min-w-0">
            <div className="bg-gradient-to-r from-white via-[#E2E8F0] to-[#94A3B8] bg-clip-text text-base font-semibold tracking-tight text-transparent">
              Lux Code
            </div>
            <div className="text-[11px] text-[#94A3B8]">
              Gemini · Lunyx 2.0 &amp; Lux Lite
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Fechar menu"
            className="inline-flex h-10 w-10 items-center justify-center rounded-xl text-[#94A3B8] transition-colors hover:bg-white/10 hover:text-white"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        {/* Scrollable Content */}
        <div className="flex-1 space-y-4 overflow-y-auto px-5 py-5">
          {/* Account & Editable Nickname */}
          <section aria-label="Conta e apelido">
            <button
              type="button"
              onClick={() => setProfileExpanded((prev) => !prev)}
              aria-expanded={profileExpanded}
              className="flex w-full items-center justify-between gap-3 rounded-2xl border border-white/12 bg-white/[0.04] p-3.5 text-left transition-colors hover:bg-white/[0.07]"
            >
              <div className="flex min-w-0 items-center gap-3">
                {photoUrl ? (
                  <img
                    src={photoUrl}
                    alt=""
                    referrerPolicy="no-referrer"
                    className="h-10 w-10 shrink-0 rounded-full border border-white/20 object-cover"
                  />
                ) : (
                  <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full border border-white/20 bg-white/10 text-sm font-semibold text-white">
                    {effectiveNickname.slice(0, 1).toUpperCase()}
                  </div>
                )}
                <div className="min-w-0">
                  <div className="truncate text-sm font-semibold text-white">
                    {effectiveNickname}
                  </div>
                  <div className="truncate text-xs text-[#94A3B8]">{profile.email}</div>
                  <div className="mt-0.5 text-[11px] text-[#CBD5E1]">
                    {profile.nickname
                      ? `Apelido ativo: ${profile.nickname}`
                      : 'Toque para definir seu apelido'}
                  </div>
                </div>
              </div>
              {profileExpanded ? (
                <ChevronDown className="h-4 w-4 shrink-0 text-[#94A3B8]" aria-hidden="true" />
              ) : (
                <ChevronRight className="h-4 w-4 shrink-0 text-[#94A3B8]" aria-hidden="true" />
              )}
            </button>

            {profileExpanded ? (
              <form
                onSubmit={(e) => void handleSaveNickname(e)}
                className="mt-2.5 rounded-2xl border border-white/12 bg-[#0D1017] p-4"
              >
                <div className="flex items-center justify-between gap-2">
                  <label
                    htmlFor="lux-nickname-input"
                    className="flex items-center gap-1.5 text-xs font-medium text-[#E2E8F0]"
                  >
                    <UserIcon className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Editar apelido</span>
                  </label>
                  <span className="font-mono text-[11px] tabular-nums text-[#94A3B8]">
                    {nicknameInput.trim().length}/{NICKNAME_MAX_LENGTH}
                  </span>
                </div>

                <input
                  id="lux-nickname-input"
                  type="text"
                  maxLength={NICKNAME_MAX_LENGTH}
                  value={nicknameInput}
                  onChange={(e) => {
                    setNicknameInput(e.target.value);
                    if (nicknameError) setNicknameError('');
                  }}
                  placeholder="Seu apelido"
                  className="mt-2 min-h-[42px] w-full rounded-xl border border-white/15 bg-[#050608] px-3 py-2 text-sm text-white placeholder-[#64748B] focus:border-white/40 focus:outline-none"
                />

                <p className="mt-1.5 text-[11px] leading-relaxed text-[#94A3B8]">
                  A Lux chamará você por este apelido. Máximo 12 letras, sem números,
                  símbolos ou termos impróprios.
                </p>

                {nicknameError ? (
                  <p
                    role="alert"
                    className="mt-2 rounded-lg border border-red-400/35 bg-red-950/60 px-2.5 py-1.5 text-xs text-red-200"
                  >
                    {nicknameError}
                  </p>
                ) : null}

                <button
                  type="submit"
                  disabled={nicknameSaving}
                  className="mt-3 inline-flex min-h-[40px] w-full items-center justify-center gap-1.5 rounded-xl bg-gradient-to-b from-white to-[#CBD5E1] px-4 py-2 text-xs font-semibold text-[#050608] transition-opacity hover:opacity-95 disabled:opacity-60"
                >
                  {nicknameSaved ? (
                    <>
                      <Check className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>Apelido salvo</span>
                    </>
                  ) : nicknameSaving ? (
                    'Salvando...'
                  ) : (
                    'Salvar apelido'
                  )}
                </button>
              </form>
            ) : null}
          </section>

          {/* Persistent Chat History */}
          <section aria-label="Histórico de conversas">
            <div className="mb-2 flex items-center justify-between gap-2 px-1">
              <h3 className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-[#CBD5E1]">
                <History className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Histórico (Memória Total)</span>
              </h3>
              <span className="font-mono text-[11px] text-[#94A3B8]">
                {chatSessions.length} salvos
              </span>
            </div>

            <div className="space-y-1.5 max-h-[220px] overflow-y-auto pr-1">
              {chatSessions.length === 0 ? (
                <div className="rounded-xl border border-white/10 bg-white/[0.02] p-3 text-center text-xs text-[#94A3B8]">
                  Nenhum histórico salvo ainda.
                </div>
              ) : (
                chatSessions.map((s) => {
                  const isActive = s.id === activeChatId;
                  return (
                    <div
                      key={s.id}
                      className={`group flex items-center justify-between gap-2 rounded-xl border px-3 py-2.5 text-xs transition-colors ${
                        isActive
                          ? 'border-white/30 bg-white/10 text-white'
                          : 'border-white/10 bg-white/[0.03] text-[#CBD5E1] hover:bg-white/[0.06] hover:text-white'
                      }`}
                    >
                      <button
                        type="button"
                        onClick={() => {
                          onClose();
                          void onSelectChatSession(s.id);
                        }}
                        className="flex-1 truncate text-left font-medium"
                      >
                        {s.title}
                      </button>
                      <button
                        type="button"
                        onClick={() => setDeleteTargetChatId(s.id)}
                        aria-label={`Excluir conversa ${s.title}`}
                        className="opacity-80 sm:opacity-0 sm:group-hover:opacity-100 sm:group-focus-within:opacity-100 focus-visible:opacity-100 transition-opacity p-1.5 text-[#94A3B8] hover:text-red-300 rounded"
                      >
                        <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                      </button>
                    </div>
                  );
                })
              )}
            </div>
          </section>
        </div>

        {/* Footer Actions inside Left Drawer */}
        <div className="space-y-2 border-t border-white/10 p-4">
          <button
            type="button"
            onClick={() => {
              onClose();
              onOpenCredits();
            }}
            className="flex min-h-[42px] w-full items-center gap-2.5 rounded-xl border border-white/12 bg-white/[0.04] px-3.5 py-2 text-xs font-medium text-[#E2E8F0] transition-colors hover:bg-white/10"
          >
            <Coins className="h-4 w-4 text-[#CBD5E1]" aria-hidden="true" />
            <span>Créditos e Convites ({profile.credits.toLocaleString('pt-BR')})</span>
          </button>

          {hasMessages ? (
            <button
              type="button"
              onClick={() => setConfirmNewChatOpen(true)}
              className="flex min-h-[42px] w-full items-center gap-2.5 rounded-xl border border-white/12 bg-white/[0.04] px-3.5 py-2 text-xs font-medium text-[#E2E8F0] transition-colors hover:bg-white/10"
            >
              <MessageSquarePlus className="h-4 w-4 text-[#CBD5E1]" aria-hidden="true" />
              <span>Nova conversa</span>
            </button>
          ) : null}

          <button
            type="button"
            onClick={() => setConfirmSignOutOpen(true)}
            className="flex min-h-[42px] w-full items-center gap-2.5 rounded-xl border border-red-400/20 bg-red-950/25 px-3.5 py-2 text-xs font-medium text-red-200 transition-colors hover:bg-red-950/45"
          >
            <LogOut className="h-4 w-4" aria-hidden="true" />
            <span>Sair da conta</span>
          </button>
        </div>
      </aside>

      {/* Confirmation Modal for New Chat */}
      {confirmNewChatOpen ? (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4" role="dialog" aria-modal="true" aria-label="Confirmar nova conversa">
          <div className="fixed inset-0 bg-black/80 backdrop-blur-sm" onClick={() => setConfirmNewChatOpen(false)} />
          <div className="relative z-10 w-full max-w-md rounded-2xl border border-white/15 bg-[#0D1017] p-6 shadow-2xl">
            <h3 className="text-base font-semibold text-white">Iniciar Nova Conversa?</h3>
            <p className="mt-2 text-xs leading-relaxed text-[#94A3B8]">
              Esta conversa continuará salva no seu histórico e a Lux continuará lembrando de tudo nas próximas conversas.
            </p>
            <div className="mt-5 flex gap-3">
              <button
                type="button"
                onClick={() => setConfirmNewChatOpen(false)}
                className="flex-1 rounded-xl border border-white/15 bg-white/10 px-4 py-2.5 text-xs font-semibold text-white hover:bg-white/15"
              >
                Cancelar
              </button>
              <button
                type="button"
                onClick={() => {
                  setConfirmNewChatOpen(false);
                  onClose();
                  void onNewChat();
                }}
                className="flex-1 rounded-xl bg-gradient-to-b from-white to-[#CBD5E1] px-4 py-2.5 text-xs font-semibold text-[#050608] hover:opacity-95"
              >
                Confirmar
              </button>
            </div>
          </div>
        </div>
      ) : null}

      {/* Confirmation Modal for Delete Specific Chat */}
      {deleteTargetChatId ? (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4" role="dialog" aria-modal="true" aria-label="Confirmar exclusão de conversa">
          <div className="fixed inset-0 bg-black/80 backdrop-blur-sm" onClick={() => setDeleteTargetChatId(null)} />
          <div className="relative z-10 w-full max-w-md rounded-2xl border border-white/15 bg-[#0D1017] p-6 shadow-2xl">
            <h3 className="text-base font-semibold text-white">Excluir Histórico de Conversa?</h3>
            <p className="mt-2 text-xs leading-relaxed text-[#94A3B8]">
              Tem certeza que deseja excluir esta conversa do histórico? Esta ação não pode ser desfeita.
            </p>
            <div className="mt-5 flex gap-3">
              <button
                type="button"
                onClick={() => setDeleteTargetChatId(null)}
                className="flex-1 rounded-xl border border-white/15 bg-white/10 px-4 py-2.5 text-xs font-semibold text-white hover:bg-white/15"
              >
                Cancelar
              </button>
              <button
                type="button"
                onClick={async () => {
                  const target = deleteTargetChatId;
                  setDeleteTargetChatId(null);
                  await onDeleteChatSession(target);
                }}
                className="flex-1 rounded-xl bg-red-600 px-4 py-2.5 text-xs font-semibold text-white hover:bg-red-500"
              >
                Excluir
              </button>
            </div>
          </div>
        </div>
      ) : null}

      {/* Confirmation Modal for Sign Out */}
      {confirmSignOutOpen ? (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4" role="dialog" aria-modal="true" aria-label="Confirmar saída da conta">
          <div className="fixed inset-0 bg-black/80 backdrop-blur-sm" onClick={() => setConfirmSignOutOpen(false)} />
          <div className="relative z-10 w-full max-w-md rounded-2xl border border-white/15 bg-[#0D1017] p-6 shadow-2xl">
            <h3 className="text-base font-semibold text-white">Deseja Sair da Conta?</h3>
            <p className="mt-2 text-xs leading-relaxed text-[#94A3B8]">
              Você será desconectado da Lux Code. Suas conversas e créditos salvos continuarão na sua conta Google.
            </p>
            <div className="mt-5 flex gap-3">
              <button
                type="button"
                onClick={() => setConfirmSignOutOpen(false)}
                className="flex-1 rounded-xl border border-white/15 bg-white/10 px-4 py-2.5 text-xs font-semibold text-white hover:bg-white/15"
              >
                Cancelar
              </button>
              <button
                type="button"
                onClick={() => {
                  setConfirmSignOutOpen(false);
                  onClose();
                  void onSignOut();
                }}
                className="flex-1 rounded-xl bg-red-600 px-4 py-2.5 text-xs font-semibold text-white hover:bg-red-500"
              >
                Sair da conta
              </button>
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
}
