import { useEffect, useRef, type FormEvent, type KeyboardEvent } from 'react';
import { ArrowUp, Square } from 'lucide-react';

interface ChatComposerProps {
  value: string;
  onChange: (next: string) => void;
  onSubmit: () => void;
  onStop: () => void;
  isStreaming: boolean;
  autoFocus?: boolean;
  placeholder?: string;
}

export function ChatComposer({
  value,
  onChange,
  onSubmit,
  onStop,
  isStreaming,
  autoFocus = true,
  placeholder = 'Escreva sua mensagem...',
}: ChatComposerProps) {
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);

  useEffect(() => {
    const el = textareaRef.current;
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = `${Math.min(el.scrollHeight, 180)}px`;
  }, [value]);

  useEffect(() => {
    if (autoFocus) {
      textareaRef.current?.focus();
    }
  }, [autoFocus]);

  const canSend = value.trim().length > 0 && !isStreaming;

  const handleFormSubmit = (e: FormEvent) => {
    e.preventDefault();
    if (isStreaming) {
      onStop();
      return;
    }
    if (canSend) {
      onSubmit();
    }
  };

  const handleKeyDown = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      if (!isStreaming && value.trim().length > 0) {
        onSubmit();
      }
    }
  };

  return (
    <form
      onSubmit={handleFormSubmit}
      className="flex items-end gap-2 rounded-2xl border border-white/15 bg-[#0D0F14]/90 p-2 pl-4 shadow-[0_8px_32px_rgba(0,0,0,0.65)] backdrop-blur-md transition-colors focus-within:border-[#CBD5E1]/50"
    >
      <textarea
        ref={textareaRef}
        rows={1}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        onKeyDown={handleKeyDown}
        placeholder={placeholder}
        aria-label="Mensagem"
        className="max-h-[180px] min-h-[40px] flex-1 resize-none bg-transparent py-2 text-[15px] leading-[1.5] text-[#F8FAFC] placeholder:text-[#94A3B8] focus:outline-none"
      />
      {isStreaming ? (
        <button
          type="button"
          onClick={onStop}
          aria-label="Parar resposta"
          className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-gradient-to-b from-white to-[#CBD5E1] text-[#050608] shadow-[0_0_16px_rgba(255,255,255,0.22)] transition-opacity hover:opacity-90 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white"
        >
          <Square className="h-4 w-4 fill-current" aria-hidden="true" />
        </button>
      ) : (
        <button
          type="submit"
          disabled={!canSend}
          aria-label="Enviar mensagem"
          className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-gradient-to-b from-white to-[#CBD5E1] text-[#050608] shadow-[0_0_18px_rgba(255,255,255,0.22)] transition-all hover:brightness-105 disabled:cursor-not-allowed disabled:bg-white/10 disabled:bg-none disabled:text-[#64748B] disabled:shadow-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white"
        >
          <ArrowUp className="h-4 w-4 stroke-[2.25]" aria-hidden="true" />
        </button>
      )}
    </form>
  );
}
