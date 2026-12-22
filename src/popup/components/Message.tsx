import { memo } from 'react';
import ReactMarkdown from 'react-markdown';
import remarkMath from 'remark-math';
import rehypeKatex from 'rehype-katex';
import 'katex/dist/katex.min.css';
import { Blink } from '../ui';
import type { ChatMessage } from '@/types';

/** Removes the offer marker (complete, or half-arrived while streaming) from what is shown. */
export function stripMarker(content: string): string {
  return content.replace(/\n?\[\[[a-z-]*\]{0,2}\s*$/, '').replace(/\n?\[\s*$/, '');
}

function ThinkingDots() {
  return (
    <div className="flex gap-1 py-1.5 px-0.5" role="status" aria-label="Blink is thinking">
      {[0, 1, 2].map((i) => (
        <span
          key={i}
          className="w-1.5 h-1.5 rounded-full animate-pulse"
          style={{ background: 'var(--color-lit)', animationDelay: `${i * 160}ms` }}
        />
      ))}
    </div>
  );
}

const Markdown = memo(function Markdown({ content }: { content: string }) {
  return (
    <ReactMarkdown remarkPlugins={[remarkMath]} rehypePlugins={[rehypeKatex]}>
      {content}
    </ReactMarkdown>
  );
});

interface MessageProps {
  msg: ChatMessage;
  /** Waiting for the first words. */
  waiting?: boolean;
  /** Words are still arriving. */
  streaming?: boolean;
}

export function Message({ msg, waiting, streaming }: MessageProps) {
  if (msg.role === 'user') {
    return (
      <div className="flex justify-end mb-3 rise">
        <div className="max-w-[82%] rounded-2xl rounded-br-md px-3 py-2 bg-theme-elevated text-sm whitespace-pre-wrap break-words">
          {msg.content}
        </div>
      </div>
    );
  }
  return (
    <div className="flex items-start gap-2 mb-3 rise">
      <Blink size={30} still className="mt-0.5" />
      <div
        className={`min-w-0 max-w-[88%] rounded-2xl rounded-tl-md px-3 py-2 bg-theme-surface border border-theme-border text-sm leading-relaxed break-words ${
          streaming && !waiting ? 'caret' : ''
        }`}
      >
        {waiting ? (
          <ThinkingDots />
        ) : (
          <div className="markdown-body">
            <Markdown content={stripMarker(msg.content)} />
          </div>
        )}
      </div>
    </div>
  );
}
