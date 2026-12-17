import { useState } from 'react';
import { Check, Copy, Download, FileCode2 } from 'lucide-react';
import {
  parseInlineSegments,
  parseMarkdownBlocks,
  type InlineSegment,
} from '../utils/chat';
import { inferExtensionForLanguage } from '../utils/agentThinking';

function triggerFileDownload(filename: string, content: string): void {
  const safeName = filename.split('/').pop() || filename || 'arquivo.txt';
  const blob = new Blob([content], { type: 'text/plain;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = safeName;
  document.body.appendChild(anchor);
  anchor.click();
  document.body.removeChild(anchor);
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function InlineText({ text }: { text: string }) {
  const segments: InlineSegment[] = parseInlineSegments(text);
  return (
    <>
      {segments.map((seg, idx) => {
        if (seg.type === 'bold') {
          return (
            <strong key={idx} className="font-semibold text-white">
              {seg.text}
            </strong>
          );
        }
        if (seg.type === 'italic') {
          return (
            <em key={idx} className="italic text-[#E2E8F0]">
              {seg.text}
            </em>
          );
        }
        if (seg.type === 'code') {
          return (
            <code
              key={idx}
              className="rounded border border-white/10 bg-white/10 px-1.5 py-0.5 font-mono text-[13.5px] text-[#F8FAFC]"
            >
              {seg.text}
            </code>
          );
        }
        return <span key={idx}>{seg.text}</span>;
      })}
    </>
  );
}

function CodeBlock({
  language,
  filename,
  code,
}: {
  language: string;
  filename?: string;
  code: string;
}) {
  const [copied, setCopied] = useState(false);

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(code);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      // Clipboard API unavailable
    }
  };

  const downloadName =
    filename || `codigo.${inferExtensionForLanguage(language || 'txt')}`;

  return (
    <div className="my-3 overflow-hidden rounded-xl border border-white/15 bg-[#0B0D12]/95">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/10 px-3.5 py-2 text-xs text-[#94A3B8]">
        <div className="flex min-w-0 items-center gap-2">
          {filename ? (
            <FileCode2 className="h-3.5 w-3.5 shrink-0 text-[#CBD5E1]" aria-hidden="true" />
          ) : null}
          <span className="truncate font-mono text-[#E2E8F0]">
            {filename || language || 'código'}
          </span>
          {filename && language ? (
            <span className="text-[11px] font-mono text-[#94A3B8]">({language})</span>
          ) : null}
        </div>
        <div className="flex items-center gap-1.5">
          {filename ? (
            <button
              type="button"
              onClick={() => triggerFileDownload(downloadName, code)}
              aria-label={`Baixar arquivo ${filename}`}
              className="inline-flex min-h-[28px] items-center gap-1.5 rounded-md border border-white/15 bg-white/[0.06] px-2.5 py-1 text-xs font-medium text-white transition-colors hover:bg-white/15 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#E2E8F0]"
            >
              <Download className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Baixar</span>
            </button>
          ) : null}
          <button
            type="button"
            onClick={handleCopy}
            aria-label={filename ? `Copiar ${filename}` : 'Copiar código'}
            className="inline-flex min-h-[28px] items-center gap-1.5 rounded-md px-2 py-1 text-xs font-medium text-[#CBD5E1] transition-colors hover:bg-white/10 hover:text-white focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#E2E8F0]"
          >
            {copied ? (
              <>
                <Check className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Copiado</span>
              </>
            ) : (
              <>
                <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Copiar</span>
              </>
            )}
          </button>
        </div>
      </div>
      <pre className="overflow-x-auto p-3.5 font-mono text-[13.5px] leading-relaxed text-[#F1F5F9]">
        <code>{code}</code>
      </pre>
    </div>
  );
}

export function FormattedMessage({ content }: { content: string }) {
  const blocks = parseMarkdownBlocks(content);
  const deliveredFiles = blocks.filter(
    (b): b is Extract<typeof b, { type: 'code' }> & { filename: string } =>
      b.type === 'code' && Boolean(b.filename)
  );

  return (
    <div className="space-y-3 text-[15.5px] leading-[1.68] tracking-[0.005em] text-[#E2E8F0]">
      {blocks.map((block, idx) => {
        if (block.type === 'heading') {
          if (block.level === 1) {
            return (
              <h2 key={idx} className="pt-1 text-lg font-semibold tracking-tight text-white">
                <InlineText text={block.text} />
              </h2>
            );
          }
          if (block.level === 2) {
            return (
              <h3 key={idx} className="pt-1 text-base font-semibold tracking-tight text-white">
                <InlineText text={block.text} />
              </h3>
            );
          }
          return (
            <h4 key={idx} className="pt-0.5 text-[15px] font-semibold text-white">
              <InlineText text={block.text} />
            </h4>
          );
        }

        if (block.type === 'code') {
          return (
            <CodeBlock
              key={idx}
              language={block.language}
              filename={block.filename}
              code={block.code}
            />
          );
        }

        if (block.type === 'list') {
          const ListTag = block.ordered ? 'ol' : 'ul';
          return (
            <ListTag
              key={idx}
              className={`space-y-1.5 pl-5 ${
                block.ordered ? 'list-decimal' : 'list-disc'
              } marker:text-[#94A3B8]`}
            >
              {block.items.map((item, itemIdx) => (
                <li key={itemIdx} className="pl-1">
                  <InlineText text={item} />
                </li>
              ))}
            </ListTag>
          );
        }

        const lines = block.text.split('\n');
        return (
          <p key={idx} className="whitespace-pre-wrap break-words">
            {lines.map((line, lineIdx) => (
              <span key={lineIdx}>
                <InlineText text={line} />
                {lineIdx < lines.length - 1 ? <br /> : null}
              </span>
            ))}
          </p>
        );
      })}

      {deliveredFiles.length > 0 ? (
        <div className="mt-3 rounded-xl border border-white/12 bg-white/[0.04] p-3">
          <div className="mb-2 text-xs font-semibold text-white">
            Arquivos criados e entregues no chat ({deliveredFiles.length})
          </div>
          <div className="flex flex-wrap gap-2">
            {deliveredFiles.map((file, fIdx) => (
              <button
                key={`${file.filename}-${fIdx}`}
                type="button"
                onClick={() => triggerFileDownload(file.filename, file.code)}
                className="inline-flex min-h-[34px] items-center gap-1.5 rounded-lg border border-white/15 bg-[#0D1017] px-3 py-1.5 text-xs font-medium text-[#E2E8F0] transition-colors hover:border-white/30 hover:text-white"
              >
                <Download className="h-3.5 w-3.5 text-[#CBD5E1]" aria-hidden="true" />
                <span className="font-mono">{file.filename}</span>
              </button>
            ))}
          </div>
        </div>
      ) : null}
    </div>
  );
}
