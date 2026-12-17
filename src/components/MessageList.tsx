import { useEffect, useState } from 'react';
import { AlertCircle, Check, ChevronDown, ChevronRight, RotateCcw, Sparkles } from 'lucide-react';
import { formatThinkingDuration } from '../utils/agentThinking';
import type { ChatMessage } from '../utils/chat';
import { FormattedMessage } from './FormattedMessage';

interface MessageListProps {
  messages: ChatMessage[];
  onRetry?: () => void;
}

function ThinkingIndicator({
  activeStage,
  stages,
}: {
  activeStage?: string;
  stages?: string[];
}) {
  const [elapsedMs, setElapsedMs] = useState(300);

  useEffect(() => {
    const started = Date.now();
    const timer = window.setInterval(() => {
      setElapsedMs(Math.max(300, Date.now() - started));
    }, 200);
    return () => window.clearInterval(timer);
  }, []);

  const currentStage = activeStage || 'Pensando..';
  const previousStages = (stages ?? []).filter((s) => s !== currentStage);

  return (
    <div
      className="flex flex-col gap-2 py-2 text-xs text-[#94A3B8]"
      aria-label="Processando raciocínio da IA"
    >
      <div className="flex items-center gap-2">
        <Sparkles className="h-3.5 w-3.5 animate-pulse text-[#CBD5E1]" aria-hidden="true" />
        <span className="font-medium text-[#E2E8F0]">{currentStage}</span>
      </div>
      <div className="flex items-center gap-1.5 font-mono text-[11px] text-[#94A3B8]">
        <span>{formatThinkingDuration(elapsedMs)}</span>
        <span className="inline-flex gap-1" aria-hidden="true">
          <span className="h-1 w-1 rounded-full bg-[#CBD5E1] animate-bounce [animation-delay:-0.24s]" />
          <span className="h-1 w-1 rounded-full bg-[#CBD5E1] animate-bounce [animation-delay:-0.12s]" />
          <span className="h-1 w-1 rounded-full bg-[#CBD5E1] animate-bounce" />
        </span>
      </div>
      {previousStages.length > 0 ? (
        <div className="flex flex-wrap gap-x-3 gap-y-1 text-[11px] text-[#94A3B8]/80">
          {previousStages.map((step, idx) => (
            <span key={`${step}-${idx}`} className="inline-flex items-center gap-1">
              <Check className="h-3 w-3 text-[#CBD5E1]" aria-hidden="true" />
              <span>{step}</span>
            </span>
          ))}
        </div>
      ) : null}
    </div>
  );
}

function CompletedThinkingSummary({
  thinkingMs,
  stages,
}: {
  thinkingMs?: number;
  stages?: string[];
}) {
  const [expanded, setExpanded] = useState(false);
  const stageList = stages ?? [];
  const label = thinkingMs ? formatThinkingDuration(thinkingMs) : 'Memória atualizada';

  return (
    <div className="pt-0.5">
      <button
        type="button"
        onClick={() => stageList.length > 0 && setExpanded((prev) => !prev)}
        aria-expanded={stageList.length > 0 ? expanded : undefined}
        className="inline-flex items-center gap-1.5 font-mono text-[11px] text-[#94A3B8]/85 transition-colors hover:text-[#E2E8F0]"
      >
        {stageList.length > 0 ? (
          expanded ? (
            <ChevronDown className="h-3 w-3" aria-hidden="true" />
          ) : (
            <ChevronRight className="h-3 w-3" aria-hidden="true" />
          )
        ) : null}
        <span>
          {label} · Memória atualizada
        </span>
      </button>

      {expanded && stageList.length > 0 ? (
        <div className="mt-1.5 flex flex-wrap gap-x-3 gap-y-1 rounded-lg border border-white/10 bg-white/[0.03] px-3 py-2 text-[11px] text-[#CBD5E1]">
          {stageList.map((step, idx) => (
            <span key={`${step}-${idx}`} className="inline-flex items-center gap-1">
              <Check className="h-3 w-3 text-white/70" aria-hidden="true" />
              <span>{step}</span>
            </span>
          ))}
        </div>
      ) : null}
    </div>
  );
}

export function MessageList({ messages, onRetry }: MessageListProps) {
  return (
    <div
      className="flex flex-col gap-6 py-5"
      data-testid="message-list"
      aria-live="polite"
    >
      {messages.map((msg, index) => {
        const isLast = index === messages.length - 1;

        if (msg.role === 'user') {
          return (
            <div key={msg.id} className="flex justify-end">
              <div className="max-w-[82%] rounded-2xl rounded-br-sm border border-white/15 bg-white/10 px-4 py-2.5 text-[15px] leading-[1.6] tracking-[0.005em] text-[#F8FAFC] shadow-[0_4px_20px_rgba(0,0,0,0.35)] backdrop-blur-sm whitespace-pre-wrap break-words">
                {msg.text}
              </div>
            </div>
          );
        }

        if (msg.status === 'error') {
          return (
            <div
              key={msg.id}
              role="alert"
              className="flex flex-col gap-3 rounded-xl border border-red-400/35 bg-red-950/60 px-4 py-3 text-sm text-red-100 backdrop-blur-sm sm:flex-row sm:items-center sm:justify-between"
            >
              <div className="flex items-start gap-2.5">
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-red-300" aria-hidden="true" />
                <span>{msg.text}</span>
              </div>
              {isLast && onRetry ? (
                <button
                  type="button"
                  onClick={onRetry}
                  className="inline-flex min-h-[36px] w-fit shrink-0 items-center gap-1.5 rounded-lg border border-white/20 bg-white/10 px-3 py-1.5 text-xs font-medium text-white transition-colors hover:bg-white/20 whitespace-nowrap focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white"
                >
                  <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Tentar novamente</span>
                </button>
              ) : null}
            </div>
          );
        }

        const isWaitingFirstToken = msg.status === 'streaming' && !msg.text;

        return (
          <div key={msg.id} className="min-w-0 space-y-1.5">
            {msg.modelLabel ? (
              <div className="text-[11px] font-medium tracking-wide text-[#94A3B8]">
                {msg.modelLabel}
              </div>
            ) : null}
            {isWaitingFirstToken ? (
              <ThinkingIndicator
                activeStage={msg.activeStage}
                stages={msg.thinkingStages}
              />
            ) : (
              <>
                {msg.status === 'done' && (msg.thinkingMs || msg.thinkingStages?.length) ? (
                  <CompletedThinkingSummary
                    thinkingMs={msg.thinkingMs}
                    stages={msg.thinkingStages}
                  />
                ) : null}
                <FormattedMessage content={msg.text} />
              </>
            )}
          </div>
        );
      })}
    </div>
  );
}
