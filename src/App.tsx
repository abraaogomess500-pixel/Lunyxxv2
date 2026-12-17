import { useCallback, useEffect, useRef, useState } from 'react';
import { onAuthStateChanged, signInWithPopup, signOut, type User } from 'firebase/auth';
import { Coins, Gift, Menu } from 'lucide-react';
import { auth, googleProvider } from './firebase';
import { AgeVerificationModal } from './components/AgeVerificationModal';
import { ChatComposer } from './components/ChatComposer';
import { InviteAndCreditsModal } from './components/InviteAndCreditsModal';
import { LuxCodeCanvas } from './components/LuxCodeCanvas';
import { LuxSidebarDrawer } from './components/LuxSidebarDrawer';
import { MessageList } from './components/MessageList';
import {
  applyDailyResetIfNeeded,
  claimThreeFriendReward,
  createUserProfileAndReferral,
  deleteChatSession,
  fetchChatSessions,
  fetchReferrals,
  fetchUserProfile,
  loadLocalMemorySummary,
  loadLocalMessages,
  loadServerMessages,
  persistCrossChatMemory,
  saveChatSessionMeta,
  saveLocalMessages,
  saveServerMessage,
  updateUserProfileSettings,
  type ChatSessionSummary,
  type ReferralSummary,
  type UserProfile,
} from './services/userService';
import {
  appendMemorySummary,
  buildCrossChatMemoryContext,
} from './utils/agentThinking';
import {
  buildApiMessages,
  parseSseLine,
  validateUserInput,
  type ChatMessage,
} from './utils/chat';
import {
  CREDIT_COST_PER_MESSAGE,
  INVITEE_BONUS_CREDITS,
  needsDailyReset,
  normalizeInviteCode,
} from './utils/creditsAndAge';
import { resolveModelRoute } from './utils/modelRouter';
import { runOpenManusOfflineChat } from './utils/openManusEngine';
import smokeTechBg from './assets/images/lux_smoke_tech_bg_1797250249934.jpg';

const SMOKE_TECH_BG = smokeTechBg;

function generateId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `${Date.now()}-${Math.random().toString(36).slice(2, 9)}`;
}

function readInviteParamFromUrl(): string {
  try {
    const params = new URLSearchParams(window.location.search);
    return normalizeInviteCode(params.get('convite') ?? params.get('invite') ?? '');
  } catch {
    return '';
  }
}

export default function App() {
  const [authReady, setAuthReady] = useState(false);
  const [user, setUser] = useState<User | null>(null);
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [profileLoading, setProfileLoading] = useState(false);
  const [authError, setAuthError] = useState('');
  const [signingIn, setSigningIn] = useState(false);

  const [referrals, setReferrals] = useState<ReferralSummary[]>([]);
  const [creditsModalOpen, setCreditsModalOpen] = useState(false);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [pendingInviteCode] = useState(() => readInviteParamFromUrl());

  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [activeChatId, setActiveChatId] = useState<string>('default');
  const [chatSessions, setChatSessions] = useState<ChatSessionSummary[]>([]);
  const [input, setInput] = useState('');
  const [isStreaming, setIsStreaming] = useState(false);
  const [bgFailed, setBgFailed] = useState(false);

  const abortControllerRef = useRef<AbortController | null>(null);
  const messagesEndRef = useRef<HTMLDivElement | null>(null);
  const scrollContainerRef = useRef<HTMLElement | null>(null);
  const shouldAutoScrollRef = useRef(true);
  const nextOrderIndexRef = useRef(0);
  const activeChatIdRef = useRef(activeChatId);
  activeChatIdRef.current = activeChatId;

  const hasMessages = messages.length > 0;
  const isActivated = Boolean(user && profile?.ageVerified);

  const handleScroll = () => {
    const el = scrollContainerRef.current;
    if (!el) return;
    const distanceToBottom = el.scrollHeight - el.scrollTop - el.clientHeight;
    shouldAutoScrollRef.current = distanceToBottom < 96;
  };

  useEffect(() => {
    if (shouldAutoScrollRef.current && hasMessages) {
      messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
    }
  }, [messages, hasMessages]);

  useEffect(() => {
    return () => {
      abortControllerRef.current?.abort();
    };
  }, []);

  // Auth readiness listener
  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, (firebaseUser) => {
      setUser(firebaseUser);
      setAuthReady(true);
      if (!firebaseUser) {
        setProfile(null);
        setReferrals([]);
        setMessages([]);
        setChatSessions([]);
        setActiveChatId('default');
        setDrawerOpen(false);
        nextOrderIndexRef.current = 0;
      }
    });
    return unsubscribe;
  }, []);

  // Load profile, check daily 00:00 reset, load chat sessions & initial conversation
  useEffect(() => {
    if (!authReady || !user) return;
    let cancelled = false;

    const hydrateUserAccount = async () => {
      setProfileLoading(true);
      setAuthError('');
      try {
        let loadedProfile = await fetchUserProfile(user.uid);
        if (cancelled) return;

        if (loadedProfile) {
          loadedProfile = await applyDailyResetIfNeeded(loadedProfile);
          if (cancelled) return;

          const localMem = loadLocalMemorySummary(user.uid);
          if (!loadedProfile.memorySummary && localMem) {
            loadedProfile = { ...loadedProfile, memorySummary: localMem };
          }
          setProfile(loadedProfile);

          const [loadedRefs, sessions] = await Promise.all([
            fetchReferrals(user.uid),
            fetchChatSessions(user.uid),
          ]);
          if (cancelled) return;

          setReferrals(loadedRefs);
          setChatSessions(sessions);

          const initialChatId = sessions.length > 0 ? sessions[0].id : 'default';
          setActiveChatId(initialChatId);
          activeChatIdRef.current = initialChatId;

          const cachedMsgs = loadLocalMessages(user.uid, initialChatId);
          if (cachedMsgs.length > 0) {
            setMessages(cachedMsgs);
            nextOrderIndexRef.current = cachedMsgs.length;
          }

          const serverMsgs = await loadServerMessages(user.uid, initialChatId);
          if (cancelled) return;

          if (serverMsgs.length > 0) {
            setMessages(serverMsgs);
            saveLocalMessages(user.uid, initialChatId, serverMsgs);
            nextOrderIndexRef.current = serverMsgs.length;
          } else if (cachedMsgs.length > 0) {
            setMessages(cachedMsgs);
            nextOrderIndexRef.current = cachedMsgs.length;
          } else {
            setMessages([]);
            nextOrderIndexRef.current = 0;
          }
        } else {
          setProfile(null);
        }
      } catch (err) {
        if (!cancelled) {
          setAuthError(
            err instanceof Error && err.message
              ? 'Não foi possível carregar sua conta agora. Tente novamente.'
              : 'Erro ao carregar dados.'
          );
        }
      } finally {
        if (!cancelled) {
          setProfileLoading(false);
        }
      }
    };

    void hydrateUserAccount();
    return () => {
      cancelled = true;
    };
  }, [authReady, user]);

  // Automatic 00:00 reset watcher while app is open
  useEffect(() => {
    if (!profile) return;
    const interval = window.setInterval(() => {
      if (needsDailyReset(profile.nextResetAtMs)) {
        void applyDailyResetIfNeeded(profile).then((updated) => {
          setProfile(updated);
        });
      }
    }, 30000);
    return () => window.clearInterval(interval);
  }, [profile]);

  // Persist valid chat messages to device storage automatically
  useEffect(() => {
    if (!user || !profile?.ageVerified) return;
    saveLocalMessages(user.uid, activeChatId, messages);
  }, [user, profile?.ageVerified, activeChatId, messages]);

  const handleGoogleSignIn = useCallback(async () => {
    setAuthError('');
    setSigningIn(true);
    try {
      await signInWithPopup(auth, googleProvider);
    } catch (err) {
      const code = (err as { code?: string })?.code ?? '';
      if (code === 'auth/popup-closed-by-user') {
        setAuthError('Login cancelado. Clique em Entrar com Google para continuar.');
      } else {
        setAuthError('Não foi possível entrar com o Google agora. Tente novamente.');
      }
    } finally {
      setSigningIn(false);
    }
  }, []);

  const handleSignOut = useCallback(async () => {
    abortControllerRef.current?.abort();
    setCreditsModalOpen(false);
    setDrawerOpen(false);
    await signOut(auth);
  }, []);

  const handleSaveSettings = useCallback(
    async (updates: {
      nickname?: string;
      agentPrompt?: string;
      ollamaModel?: string;
    }) => {
      if (!user || !profile) return;
      const saved = await updateUserProfileSettings(user.uid, updates);
      setProfile((prev) =>
        prev
          ? {
              ...prev,
              ...(saved.nickname !== undefined ? { nickname: saved.nickname } : {}),
              ...(saved.agentPrompt !== undefined
                ? { agentPrompt: saved.agentPrompt }
                : {}),
              ...(saved.ollamaModel !== undefined
                ? { ollamaModel: saved.ollamaModel }
                : {}),
            }
          : prev
      );
    },
    [user, profile]
  );

  const handleCompleteAgeVerification = useCallback(
    async ({ birthDate, inviteCodeInput }: { birthDate: string; inviteCodeInput: string }) => {
      if (!user) return;
      const created = await createUserProfileAndReferral({
        uid: user.uid,
        displayName: user.displayName || user.email?.split('@')[0] || 'Usuário',
        email: user.email || '',
        birthDate,
        inviteCodeInput,
      });
      setProfile(created);
      const loadedRefs = await fetchReferrals(user.uid);
      setReferrals(loadedRefs);
    },
    [user]
  );

  const handleOpenCreditsModal = useCallback(async () => {
    setCreditsModalOpen(true);
    if (user && profile) {
      try {
        const [freshProfile, freshRefs] = await Promise.all([
          applyDailyResetIfNeeded(profile),
          fetchReferrals(user.uid),
        ]);
        setProfile(freshProfile);
        setReferrals(freshRefs);
      } catch {
        // Keep current cached state if refresh fails temporarily
      }
    }
  }, [user, profile]);

  const handleClaimInviteReward = useCallback(async () => {
    if (!user || !profile) return;
    const bonus = await claimThreeFriendReward(user.uid, referrals);
    setProfile((prev) =>
      prev
        ? {
            ...prev,
            credits: prev.credits + bonus,
            inviteRewardClaimed: true,
          }
        : prev
    );
  }, [user, profile, referrals]);

  const updateCrossChatMemoryAfterTurn = useCallback(
    (uid: string, currentSummary: string, userText: string, modelText: string) => {
      const nextSummary = appendMemorySummary(currentSummary, userText, modelText);
      if (nextSummary === currentSummary) return;
      setProfile((prev) => (prev ? { ...prev, memorySummary: nextSummary } : prev));
      void persistCrossChatMemory(uid, nextSummary).catch(() => {});
    },
    []
  );

  const streamReply = useCallback(
    async (
      baseMessages: ChatMessage[],
      assistantId: string,
      chatIdForTurn: string,
      userMsgToPersist?: { msg: ChatMessage; orderIndex: number }
    ) => {
      if (!user || !profile) return;

      const controller = new AbortController();
      abortControllerRef.current = controller;
      setIsStreaming(true);

      const latestUserText =
        baseMessages[baseMessages.length - 1]?.text ?? userMsgToPersist?.msg.text ?? '';
      const memoryContext = buildCrossChatMemoryContext({
        memorySummary: profile.memorySummary,
        sessions: chatSessions,
        activeChatId: chatIdForTurn,
      });

      const pushStage = (stageName: string) => {
        setMessages((prev) =>
          prev.map((m) => {
            if (m.id !== assistantId) return m;
            const prevStages = m.thinkingStages ?? [];
            const nextStages = prevStages.includes(stageName)
              ? prevStages
              : [...prevStages, stageName];
            return {
              ...m,
              activeStage: stageName,
              thinkingStages: nextStages,
            };
          })
        );
      };

      try {
        const freshProfile = await applyDailyResetIfNeeded(profile);
        if (freshProfile.credits !== profile.credits) {
          setProfile(freshProfile);
        }

        if (userMsgToPersist) {
          void saveServerMessage(
            user.uid,
            chatIdForTurn,
            userMsgToPersist.msg,
            userMsgToPersist.orderIndex
          );
          void saveChatSessionMeta(user.uid, chatIdForTurn, userMsgToPersist.msg.text).then(() =>
            fetchChatSessions(user.uid).then(setChatSessions).catch(() => {})
          );
        }

        const apiMessages = buildApiMessages(baseMessages);
        const idToken = await user.getIdToken();
        const routeDecision = resolveModelRoute(latestUserText, freshProfile.credits);

        if (!routeDecision) {
          // Automatic OpenManus Off-line fallback when credits are exhausted
          let accumulated = '';
          let resolvedLabel = 'OpenManus Lite · Off-line';

          const result = await runOpenManusOfflineChat({
            messages: apiMessages,
            latestMessage: latestUserText,
            nickname: freshProfile.nickname,
            agentPrompt: freshProfile.agentPrompt,
            memoryContext,
            idToken,
            signal: controller.signal,
            onStage: pushStage,
            onModelLabel: (label) => {
              resolvedLabel = label;
              setMessages((prev) =>
                prev.map((m) =>
                  m.id === assistantId ? { ...m, modelLabel: label } : m
                )
              );
            },
            onDelta: (delta) => {
              accumulated += delta;
              setMessages((prev) =>
                prev.map((m) =>
                  m.id === assistantId
                    ? {
                        ...m,
                        text: accumulated,
                        status: 'streaming',
                        modelLabel: resolvedLabel,
                      }
                    : m
                )
              );
            },
          });

          const finalText =
            result.text ||
            accumulated ||
            'Não foi possível gerar resposta Off-line neste dispositivo. Tente novamente.';
          const finalStatus = result.text || accumulated ? 'done' : 'error';

          setMessages((prev) =>
            prev.map((m) =>
              m.id === assistantId
                ? {
                    ...m,
                    text: finalText,
                    status: finalStatus,
                    modelLabel: result.modelLabel || resolvedLabel,
                    thinkingMs: result.thinkingMs,
                  }
                : m
            )
          );

          if (finalStatus === 'done') {
            const assistantOrder = nextOrderIndexRef.current++;
            void saveServerMessage(
              user.uid,
              chatIdForTurn,
              { id: assistantId, role: 'model', text: finalText, status: 'done' },
              assistantOrder
            );
            updateCrossChatMemoryAfterTurn(
              user.uid,
              freshProfile.memorySummary,
              latestUserText,
              finalText
            );
          }
          return;
        }

        // Primary Engine: Server-side Gemini (Lux Lite / Lunyx 2.0)
        const response = await fetch('/api/chat', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${idToken}`,
          },
          body: JSON.stringify({
            messages: apiMessages,
            memoryContext,
          }),
          signal: controller.signal,
        });

        if (!response.ok || !response.body) {
          let errMsg = 'Não foi possível obter resposta do Gemini.';
          try {
            const errJson = (await response.json()) as { error?: string };
            if (errJson.error) errMsg = errJson.error;
          } catch {
            // Keep default message
          }
          throw new Error(errMsg);
        }

        const reader = response.body.getReader();
        const decoder = new TextDecoder();
        let buffer = '';
        let accumulated = '';
        let finalStatus: 'done' | 'error' = 'done';
        let activeLabel: string = routeDecision.modelLabel;
        let finalThinkingMs: number | undefined;

        while (true) {
          const { done, value } = await reader.read();
          if (done) break;

          buffer += decoder.decode(value, { stream: true });
          const lines = buffer.split('\n');
          buffer = lines.pop() ?? '';

          for (const line of lines) {
            const parsed = parseSseLine(line);
            if (!parsed) continue;

            if (parsed.error) {
              accumulated = parsed.error;
              finalStatus = 'error';
              break;
            }
            if (parsed.modelLabel) {
              activeLabel = parsed.modelLabel;
              setMessages((prev) =>
                prev.map((m) =>
                  m.id === assistantId ? { ...m, modelLabel: activeLabel } : m
                )
              );
            }
            if (parsed.stage) {
              pushStage(parsed.stage);
            }
            if (parsed.text) {
              accumulated += parsed.text;
              setMessages((prev) =>
                prev.map((m) =>
                  m.id === assistantId
                    ? {
                        ...m,
                        text: accumulated,
                        status: 'streaming',
                        modelLabel: activeLabel,
                      }
                    : m
                )
              );
            }
            if (typeof parsed.creditsRemaining === 'number') {
              const updatedCredits = parsed.creditsRemaining;
              setProfile((prev) =>
                prev ? { ...prev, credits: updatedCredits } : prev
              );
            }
            if (typeof parsed.thinkingMs === 'number') {
              finalThinkingMs = parsed.thinkingMs;
            }
          }
        }

        const finalText =
          accumulated ||
          (finalStatus === 'error'
            ? 'Erro ao conversar com o Gemini.'
            : 'Sem resposta no momento. Tente novamente.');

        setMessages((prev) =>
          prev.map((m) =>
            m.id === assistantId
              ? {
                  ...m,
                  text: finalText,
                  status: finalStatus,
                  modelLabel: activeLabel,
                  ...(finalThinkingMs ? { thinkingMs: finalThinkingMs } : {}),
                }
              : m
          )
        );

        if (finalStatus === 'done') {
          const assistantOrder = nextOrderIndexRef.current++;
          void saveServerMessage(
            user.uid,
            chatIdForTurn,
            { id: assistantId, role: 'model', text: finalText, status: 'done' },
            assistantOrder
          );
          updateCrossChatMemoryAfterTurn(
            user.uid,
            freshProfile.memorySummary,
            latestUserText,
            finalText
          );
        }
      } catch (err) {
        if ((err as { name?: string })?.name === 'AbortError') {
          setMessages((prev) =>
            prev.map((m) =>
              m.id === assistantId
                ? {
                    ...m,
                    text: m.text || 'Resposta interrompida.',
                    status: 'done',
                  }
                : m
            )
          );
          return;
        }

        const errMessage =
          err instanceof Error && err.message
            ? err.message
            : 'Erro ao processar sua mensagem. Tente novamente.';

        setMessages((prev) =>
          prev.map((m) =>
            m.id === assistantId
              ? {
                  ...m,
                  text: errMessage,
                  status: 'error',
                }
              : m
          )
        );
      } finally {
        if (abortControllerRef.current === controller) {
          abortControllerRef.current = null;
        }
        setIsStreaming(false);
      }
    },
    [user, profile, chatSessions, updateCrossChatMemoryAfterTurn]
  );

  const handleSend = useCallback(() => {
    if (isStreaming || !isActivated || !profile) return;
    const checked = validateUserInput(input);
    if (!checked.valid) return;

    const currentChatId = activeChatIdRef.current;
    const initialRoute = resolveModelRoute(checked.text, profile.credits);
    const userMsg: ChatMessage = {
      id: generateId(),
      role: 'user',
      text: checked.text,
      status: 'done',
    };
    const userOrder = nextOrderIndexRef.current++;
    const assistantId = generateId();
    const assistantPlaceholder: ChatMessage = {
      id: assistantId,
      role: 'model',
      text: '',
      status: 'streaming',
      activeStage: 'Pensando..',
      thinkingStages: ['Pensando..'],
      modelLabel: initialRoute?.modelLabel ?? 'OpenManus · Off-line',
    };

    const nextBase = [...messages, userMsg];
    shouldAutoScrollRef.current = true;
    setInput('');
    setMessages([...nextBase, assistantPlaceholder]);

    void streamReply(nextBase, assistantId, currentChatId, {
      msg: userMsg,
      orderIndex: userOrder,
    });
  }, [input, isStreaming, isActivated, profile, messages, streamReply]);

  const handleStop = useCallback(() => {
    abortControllerRef.current?.abort();
  }, []);

  const handleRetry = useCallback(() => {
    if (isStreaming || messages.length === 0) return;
    const withoutLastError =
      messages[messages.length - 1]?.status === 'error'
        ? messages.slice(0, -1)
        : messages;

    const lastUserText =
      withoutLastError.filter((m) => m.role === 'user').slice(-1)[0]?.text ?? '';
    const initialRoute = profile
      ? resolveModelRoute(lastUserText, profile.credits)
      : null;

    const assistantId = generateId();
    const assistantPlaceholder: ChatMessage = {
      id: assistantId,
      role: 'model',
      text: '',
      status: 'streaming',
      activeStage: 'Pensando..',
      thinkingStages: ['Pensando..'],
      modelLabel: initialRoute?.modelLabel ?? 'OpenManus · Off-line',
    };

    shouldAutoScrollRef.current = true;
    setMessages([...withoutLastError, assistantPlaceholder]);
    void streamReply(withoutLastError, assistantId, activeChatIdRef.current);
  }, [isStreaming, messages, profile, streamReply]);

  const handleNewChat = useCallback(async () => {
    abortControllerRef.current?.abort();
    const nextChatId = `chat-${Date.now()}`;
    setActiveChatId(nextChatId);
    activeChatIdRef.current = nextChatId;
    setMessages([]);
    setInput('');
    setIsStreaming(false);
    nextOrderIndexRef.current = 0;
  }, []);

  const handleSelectChatSession = useCallback(
    async (chatId: string) => {
      if (!user || chatId === activeChatIdRef.current) return;
      abortControllerRef.current?.abort();
      setIsStreaming(false);
      setInput('');
      setActiveChatId(chatId);
      activeChatIdRef.current = chatId;

      const localMsgs = loadLocalMessages(user.uid, chatId);
      setMessages(localMsgs);
      nextOrderIndexRef.current = localMsgs.length;

      try {
        const serverMsgs = await loadServerMessages(user.uid, chatId);
        if (activeChatIdRef.current !== chatId) return;
        if (serverMsgs.length > 0) {
          setMessages(serverMsgs);
          saveLocalMessages(user.uid, chatId, serverMsgs);
          nextOrderIndexRef.current = serverMsgs.length;
        }
      } catch {
        // Keep cached messages on transient error
      }
    },
    [user]
  );

  const handleDeleteChatSession = useCallback(
    async (chatId: string) => {
      if (!user) return;
      await deleteChatSession(user.uid, chatId);
      const remaining = chatSessions.filter((s) => s.id !== chatId);
      setChatSessions(remaining);

      if (activeChatIdRef.current === chatId) {
        abortControllerRef.current?.abort();
        setIsStreaming(false);
        if (remaining.length > 0) {
          await handleSelectChatSession(remaining[0].id);
        } else {
          const freshId = `chat-${Date.now()}`;
          setActiveChatId(freshId);
          activeChatIdRef.current = freshId;
          setMessages([]);
          nextOrderIndexRef.current = 0;
        }
      }
    },
    [user, chatSessions, handleSelectChatSession]
  );

  const outOfCredits = Boolean(profile && profile.credits < CREDIT_COST_PER_MESSAGE);

  return (
    <div className="relative flex h-dvh flex-col overflow-hidden bg-[#050608] text-[#F8FAFC]">
      {/* Realistic black, white & silver smoke + technology backdrop */}
      <div className="pointer-events-none fixed inset-0 z-0" aria-hidden="true">
        {!bgFailed ? (
          <img
            src={SMOKE_TECH_BG}
            alt=""
            referrerPolicy="no-referrer"
            onError={() => setBgFailed(true)}
            className={`h-full w-full object-cover transition-opacity duration-500 ${
              hasMessages ? 'opacity-45' : 'opacity-90'
            }`}
          />
        ) : (
          <div className="h-full w-full bg-[radial-gradient(ellipse_at_top_left,_rgba(226,232,240,0.12),_transparent_52%),radial-gradient(ellipse_at_bottom_right,_rgba(148,163,184,0.1),_transparent_55%),#050608]" />
        )}
        <div
          className={`absolute inset-0 transition-colors duration-300 ${
            hasMessages
              ? 'bg-gradient-to-b from-[#050608]/80 via-[#050608]/75 to-[#050608]/95'
              : 'bg-[radial-gradient(circle_at_center,rgba(5,6,8,0.18)_0%,rgba(5,6,8,0.68)_75%,rgba(5,6,8,0.92)_100%)]'
          }`}
        />
      </div>

      {/* Top Bar when authenticated & activated */}
      {isActivated && profile ? (
        <header className="relative z-10 shrink-0 border-b border-white/10 bg-[#050608]/65 backdrop-blur-md">
          <div className="mx-auto flex w-full max-w-[760px] items-center justify-between gap-4 px-4 py-2.5 sm:px-6">
            <button
              type="button"
              onClick={() => setDrawerOpen(true)}
              aria-label="Abrir menu lateral da Lux Code"
              className="inline-flex min-h-[40px] items-center gap-2 rounded-xl px-2 py-1.5 text-left transition-colors hover:bg-white/10 shrink-0"
            >
              <Menu className="h-4 w-4 text-[#CBD5E1]" aria-hidden="true" />
              <span className="bg-gradient-to-r from-white via-[#E2E8F0] to-[#94A3B8] bg-clip-text text-sm font-semibold tracking-tight text-transparent whitespace-nowrap">
                Lux Code
              </span>
              <span className="hidden text-[11px] font-medium text-[#94A3B8] sm:inline whitespace-nowrap">
                · Gemini (Lux Lite &amp; Lunyx 2.0)
              </span>
            </button>

            <button
              type="button"
              onClick={handleOpenCreditsModal}
              aria-label="Abrir painel de créditos e convites"
              className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border border-white/15 bg-white/[0.06] px-3 py-1.5 text-xs font-medium text-[#F8FAFC] transition-colors hover:bg-white/10 whitespace-nowrap shrink-0 tabular-nums"
            >
              <Coins className="h-3.5 w-3.5 text-[#CBD5E1]" aria-hidden="true" />
              <span>{profile.credits.toLocaleString('pt-BR')} créditos</span>
            </button>
          </div>
        </header>
      ) : null}

      {/* Main Content */}
      {!authReady || (user && profileLoading) ? (
        <main className="relative z-10 flex flex-1 items-center justify-center">
          <div className="text-sm text-[#94A3B8]">Carregando Lux Code...</div>
        </main>
      ) : user && !profile ? (
        <AgeVerificationModal
          userName={user.displayName || user.email?.split('@')[0] || 'Usuário'}
          initialInviteCode={pendingInviteCode}
          onComplete={handleCompleteAgeVerification}
          onSignOut={() => void handleSignOut()}
        />
      ) : (
        <main
          ref={scrollContainerRef}
          onScroll={handleScroll}
          className={`relative z-10 flex-1 ${
            hasMessages ? 'overflow-y-auto' : 'overflow-hidden'
          }`}
        >
          {hasMessages ? (
            <div className="mx-auto w-full max-w-[740px] px-4 sm:px-6">
              <MessageList messages={messages} onRetry={handleRetry} />
              <div ref={messagesEndRef} className="h-4" />
            </div>
          ) : (
            <LuxCodeCanvas />
          )}
        </main>
      )}

      {/* Bottom Bar */}
      {authReady && (!user || isActivated) ? (
        <footer className="relative z-10 shrink-0 bg-gradient-to-t from-[#050608] via-[#050608]/85 to-transparent pb-6 pt-3">
          <div className="mx-auto w-full max-w-[740px] px-4 sm:px-6">
            {!user ? (
              <div className="flex flex-col items-center justify-between gap-3 rounded-2xl border border-white/15 bg-[#0D0F14]/90 px-4 py-3.5 shadow-[0_8px_32px_rgba(0,0,0,0.65)] backdrop-blur-md sm:flex-row">
                <div className="text-center sm:text-left">
                  <p className="text-sm font-medium text-white">
                    Faça Login com o Google para ter acesso a Melhores recursos e Desempenho!
                  </p>
                  <p className="mt-0.5 text-xs text-[#94A3B8]">
                    {pendingInviteCode
                      ? `Convite ${pendingInviteCode} aplicado · 1.300 + ${INVITEE_BONUS_CREDITS} créditos · Gemini`
                      : 'Gemini · Lux Lite & Lunyx 2.0 · Parceria com o Google'}
                  </p>
                  {authError ? (
                    <p role="alert" className="mt-1.5 text-xs text-red-300">
                      {authError}
                    </p>
                  ) : null}
                </div>
                <button
                  type="button"
                  disabled={signingIn}
                  onClick={() => void handleGoogleSignIn()}
                  className="inline-flex min-h-[44px] shrink-0 items-center justify-center rounded-xl bg-gradient-to-b from-white to-[#CBD5E1] px-5 py-2.5 text-sm font-semibold text-[#050608] shadow-[0_0_20px_rgba(255,255,255,0.2)] transition-opacity hover:opacity-95 disabled:opacity-60 whitespace-nowrap"
                >
                  {signingIn ? 'Conectando...' : 'Entrar com Google'}
                </button>
              </div>
            ) : (
              <div className="space-y-2">
                {outOfCredits ? (
                  <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-white/12 bg-[#0D0F14]/90 px-3.5 py-2 text-xs text-[#CBD5E1] backdrop-blur-md">
                    <span>
                      Créditos esgotados — modo{' '}
                      <strong className="text-white">OpenManus Off-line ativo</strong>{' '}
                      (sem gastar créditos)
                    </span>
                    <button
                      type="button"
                      onClick={() => void handleOpenCreditsModal()}
                      className="inline-flex items-center gap-1.5 font-medium text-white underline decoration-white/35 underline-offset-4 hover:decoration-white"
                    >
                      <Gift className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>Convidar 3 amigos (+500)</span>
                    </button>
                  </div>
                ) : null}

                <ChatComposer
                  value={input}
                  onChange={setInput}
                  onSubmit={handleSend}
                  onStop={handleStop}
                  isStreaming={isStreaming}
                  autoFocus
                  placeholder={
                    outOfCredits
                      ? 'Converse com a Lux (OpenManus Off-line ativo)...'
                      : 'Converse com a Lux (Gemini · Lux Lite & Lunyx 2.0)...'
                  }
                />
              </div>
            )}
          </div>
        </footer>
      ) : null}

      {isActivated && profile ? (
        <>
          <LuxSidebarDrawer
            open={drawerOpen}
            profile={profile}
            photoUrl={user?.photoURL}
            hasMessages={hasMessages}
            chatSessions={chatSessions}
            activeChatId={activeChatId}
            onClose={() => setDrawerOpen(false)}
            onSaveSettings={handleSaveSettings}
            onOpenCredits={() => void handleOpenCreditsModal()}
            onNewChat={handleNewChat}
            onSelectChatSession={handleSelectChatSession}
            onDeleteChatSession={handleDeleteChatSession}
            onSignOut={handleSignOut}
          />
          <InviteAndCreditsModal
            open={creditsModalOpen}
            profile={profile}
            referrals={referrals}
            onClose={() => setCreditsModalOpen(false)}
            onClaimReward={handleClaimInviteReward}
          />
        </>
      ) : null}
    </div>
  );
}
