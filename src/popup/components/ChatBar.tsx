import { useState, useEffect, useCallback } from 'react';
import { sendMessageWithResponse, addMessageListener } from '@/lib/messaging';
import type { BgContextMsg } from '@/lib/messaging';
import type { ProblemContext } from '@/types';

interface ChatBarProps {
  onOpenChat: (sessionId: string) => void;
}

export function SendIcon() {
  return (
    <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M12 19V5M5 12l7-7 7 7" />
    </svg>
  );
}

export function ChatBar({ onOpenChat }: ChatBarProps) {
  const [message, setMessage] = useState('');
  const [context, setContext] = useState<ProblemContext | null>(null);
  const [sending, setSending] = useState(false);

  useEffect(() => {
    sendMessageWithResponse<'POPUP_GET_CONTEXT', BgContextMsg>({ type: 'POPUP_GET_CONTEXT' })
      .then((res) => setContext(res.context))
      .catch(() => setContext(null));

    return addMessageListener('BG_CONTEXT_UPDATED', (msg) => {
      setContext(msg.context);
    });
  }, []);

  const handleSend = useCallback(async () => {
    const trimmed = message.trim();
    if (!trimmed || sending) return;
    setSending(true);
    try {
      const res = await sendMessageWithResponse<'POPUP_OPEN_CHAT', { sessionId: string }>(
        { type: 'POPUP_OPEN_CHAT', initialMessage: trimmed },
      );
      setMessage('');
      onOpenChat(res.sessionId);
    } finally {
      setSending(false);
    }
  }, [message, sending, onOpenChat]);

  return (
    <form
      className="border-t border-theme-border px-3 py-2.5 bg-theme-base shrink-0"
      onSubmit={(e) => {
        e.preventDefault();
        void handleSend();
      }}
    >
      {context && (
        <p className="text-xs text-theme-muted mb-1.5 truncate m-0">
          On the page: <span className="font-semibold text-theme-text">{context.title}</span>
        </p>
      )}
      <div className="flex gap-2">
        <input
          type="text"
          value={message}
          onChange={(e) => setMessage(e.target.value)}
          aria-label="Ask Blink"
          placeholder={context ? 'Ask Blink about this problem' : 'Ask Blink anything'}
          disabled={sending}
          className="field flex-1 min-w-0 px-3 py-2 text-sm disabled:opacity-60"
        />
        <button
          type="submit"
          aria-label="Send"
          disabled={!message.trim() || sending}
          className="btn btn-primary w-10 px-0 shrink-0"
        >
          <SendIcon />
        </button>
      </div>
    </form>
  );
}
