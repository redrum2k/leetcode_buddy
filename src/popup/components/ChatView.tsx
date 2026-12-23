import { useState, useEffect, useRef, useCallback } from 'react';
import { Message } from './Message';
import { SendIcon } from './ChatBar';
import { Blink, prefersReducedMotion } from '../ui';
import { OFFER_CODE_MARKER } from '@/lib/ai/systemPrompt';
import { MAX_HINT_LEVEL, hintRequestText } from '@/lib/ai/learnerContext';
import type { Mood } from '@/companion/mood';
import type { ChatSession, ChatMessage } from '@/types';

interface PortInInit { type: 'INIT'; sessionId: string }
interface PortInSend { type: 'SEND'; sessionId: string; content: string; hintLevel?: number }
interface PortInSendCopilot { type: 'SEND_COPILOT'; sessionId: string; content: string }
interface PortInNewConversation { type: 'NEW_CONVERSATION'; currentSessionId: string }
type PortIn = PortInInit | PortInSend | PortInSendCopilot | PortInNewConversation;

interface PortOutSession { type: 'SESSION'; session: ChatSession }
interface PortOutChunk { type: 'AI_CHUNK'; chunk: string }
interface PortOutDone { type: 'AI_DONE' }
interface PortOutError { type: 'AI_ERROR'; error: string }
interface PortOutCodeWritten { type: 'CODE_WRITTEN' }
interface PortOutCodeWriteFailed { type: 'CODE_WRITE_FAILED'; reason: string }
type PortOut =
  | PortOutSession | PortOutChunk | PortOutDone | PortOutError
  | PortOutCodeWritten | PortOutCodeWriteFailed;

type CodeWriteStatus = 'idle' | 'writing' | 'done' | 'failed';

const STARTERS = ['Where should I start?', "What's wrong with my code?", 'Is there a faster approach?'];
const HINT_NAMES = ['', 'a nudge', 'the approach', 'pseudocode'];

interface ChatViewProps {
  sessionId: string;
  onClose: () => void;
  mood: Mood;
}

export function ChatView({ sessionId, onClose, mood }: ChatViewProps) {
  const [session, setSession] = useState<ChatSession | null>(null);
  const [streamingContent, setStreamingContent] = useState('');
  const [isStreaming, setIsStreaming] = useState(false);
  const [isWaitingForFirst, setIsWaitingForFirst] = useState(false);
  const [input, setInput] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [currentSessionId, setCurrentSessionId] = useState(sessionId);
  // "Write it for me" applies to one message, then switches itself off again.
  const [writeMode, setWriteMode] = useState(false);
  const [lastWasCopilot, setLastWasCopilot] = useState(false);
  const [offerDismissedAt, setOfferDismissedAt] = useState(-1);
  const [codeWriteStatus, setCodeWriteStatus] = useState<CodeWriteStatus>('idle');
  const [codeWriteError, setCodeWriteError] = useState('');

  const portRef = useRef<chrome.runtime.Port | null>(null);
  const fullContentRef = useRef('');
  const queueRef = useRef('');
  const displayRef = useRef('');
  const typeIntervalRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const apiDoneRef = useRef(false);
  const copilotRef = useRef(false);
  const bottomRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);

  const sendPort = useCallback((msg: PortIn) => {
    portRef.current?.postMessage(msg);
  }, []);

  useEffect(() => {
    const port = chrome.runtime.connect({ name: 'ai-chat' });
    portRef.current = port;

    const resetStream = () => {
      fullContentRef.current = '';
      displayRef.current = '';
      queueRef.current = '';
      apiDoneRef.current = false;
    };

    const finish = () => {
      if (typeIntervalRef.current !== null) {
        clearInterval(typeIntervalRef.current);
        typeIntervalRef.current = null;
      }
      const content = fullContentRef.current;
      if (content) {
        const assistantMsg: ChatMessage = { role: 'assistant', content, timestamp: Date.now() };
        setSession((prev) => (prev ? { ...prev, messages: [...prev.messages, assistantMsg] } : null));
      }
      resetStream();
      setStreamingContent('');
      setIsStreaming(false);
      setIsWaitingForFirst(false);
      if (copilotRef.current && content) setCodeWriteStatus((s) => (s === 'idle' ? 'writing' : s));
    };

    port.onMessage.addListener((msg: PortOut) => {
      if (msg.type === 'SESSION') {
        setSession(msg.session);
        setCurrentSessionId(msg.session.id);
        const msgs = msg.session.messages;
        if (msgs.length > 0 && msgs[msgs.length - 1].role === 'user') {
          resetStream();
          setIsWaitingForFirst(true);
          setIsStreaming(true);
          setStreamingContent('');
        }
      }
      if (msg.type === 'AI_CHUNK') {
        setIsWaitingForFirst(false);
        fullContentRef.current += msg.chunk;
        if (prefersReducedMotion()) {
          // No typewriter: show text as it arrives.
          displayRef.current = fullContentRef.current;
          setStreamingContent(displayRef.current);
          return;
        }
        queueRef.current += msg.chunk;
        if (typeIntervalRef.current === null) {
          typeIntervalRef.current = setInterval(() => {
            if (queueRef.current === '') {
              if (apiDoneRef.current) finish();
              return;
            }
            // Catch up faster when the reply is far ahead of what is shown.
            const take = Math.max(1, Math.ceil(queueRef.current.length / 24));
            displayRef.current += queueRef.current.slice(0, take);
            queueRef.current = queueRef.current.slice(take);
            setStreamingContent(displayRef.current);
          }, 16);
        }
      }
      if (msg.type === 'AI_DONE') {
        apiDoneRef.current = true;
        if (typeIntervalRef.current === null) finish();
      }
      if (msg.type === 'AI_ERROR') {
        // An error can follow a partial reply that was kept; show both.
        if (!apiDoneRef.current) {
          if (typeIntervalRef.current !== null) {
            clearInterval(typeIntervalRef.current);
            typeIntervalRef.current = null;
          }
          resetStream();
          setStreamingContent('');
          setIsStreaming(false);
          setIsWaitingForFirst(false);
        }
        setError(msg.error);
        setCodeWriteStatus('idle');
      }
      if (msg.type === 'CODE_WRITTEN') setCodeWriteStatus('done');
      if (msg.type === 'CODE_WRITE_FAILED') {
        setCodeWriteStatus('failed');
        setCodeWriteError(msg.reason);
      }
    });

    port.onDisconnect.addListener(() => { portRef.current = null; });
    port.postMessage({ type: 'INIT', sessionId } as PortIn);
    inputRef.current?.focus();
    return () => {
      port.disconnect();
      if (typeIntervalRef.current !== null) clearInterval(typeIntervalRef.current);
    };
  }, [sessionId]);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: prefersReducedMotion() ? 'auto' : 'smooth', block: 'end' });
  }, [session?.messages.length, streamingContent, codeWriteStatus, error]);

  const allMessages = session?.messages ?? [];
  const problemTitle = session?.problemContext?.title;
  const hintLevel = session?.hintLevel ?? 0;

  const beginTurn = useCallback((content: string) => {
    setError(null);
    setIsWaitingForFirst(true);
    setIsStreaming(true);
    setStreamingContent('');
    setCodeWriteStatus('idle');
    const userMsg: ChatMessage = { role: 'user', content, timestamp: Date.now() };
    setSession((prev) => (prev ? { ...prev, messages: [...prev.messages, userMsg] } : null));
  }, []);

  const send = useCallback(
    (content: string, opts: { copilot?: boolean; hintLevel?: number } = {}) => {
      if (!content || isStreaming || !portRef.current) return;
      beginTurn(content);
      copilotRef.current = Boolean(opts.copilot);
      setLastWasCopilot(Boolean(opts.copilot));
      if (opts.copilot) {
        sendPort({ type: 'SEND_COPILOT', sessionId: currentSessionId, content });
      } else {
        if (opts.hintLevel !== undefined) {
          setSession((prev) => (prev ? { ...prev, hintLevel: opts.hintLevel } : null));
        }
        sendPort({ type: 'SEND', sessionId: currentSessionId, content, hintLevel: opts.hintLevel });
      }
    },
    [isStreaming, beginTurn, sendPort, currentSessionId],
  );

  const handleSend = useCallback(() => {
    const content = input.trim();
    if (!content) return;
    setInput('');
    send(content, { copilot: writeMode });
    setWriteMode(false);
  }, [input, writeMode, send]);

  const handleHint = useCallback(() => {
    const next = Math.min(MAX_HINT_LEVEL, hintLevel + 1);
    send(hintRequestText(next), { hintLevel: next });
  }, [hintLevel, send]);

  const handleNewConversation = useCallback(() => {
    if (!portRef.current) return;
    setError(null);
    setWriteMode(false);
    setOfferDismissedAt(-1);
    setCodeWriteStatus('idle');
    sendPort({ type: 'NEW_CONVERSATION', currentSessionId });
  }, [currentSessionId, sendPort]);

  // Blink itself decides when the student is asking for code, and says so with a marker.
  const last = allMessages[allMessages.length - 1];
  const showOffer =
    !isStreaming &&
    last?.role === 'assistant' &&
    last.content.includes(OFFER_CODE_MARKER) &&
    offerDismissedAt !== allMessages.length;

  const isEmpty = allMessages.length === 0 && !isStreaming && !error;

  return (
    <div className="flex flex-col flex-1 min-h-0 bg-theme-base sheet-enter">
      <div className="flex items-center justify-between gap-2 px-3 py-2 border-b border-theme-border shrink-0">
        <p className="text-sm font-bold truncate m-0 min-w-0">
          {problemTitle ?? 'Chat with Blink'}
        </p>
        <div className="flex items-center gap-1 shrink-0">
          <button onClick={handleNewConversation} disabled={isStreaming} className="btn px-2.5 py-1 text-xs">
            New chat
          </button>
          <button onClick={onClose} aria-label="Close chat" title="Close chat" className="btn px-2 py-1 text-xs">
            <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" aria-hidden="true">
              <path d="M6 6l12 12M18 6L6 18" />
            </svg>
          </button>
        </div>
      </div>

      <div className="flex-1 overflow-y-auto px-3 py-3" aria-live="polite" aria-busy={isStreaming}>
        {isEmpty && (
          <div className="flex flex-col items-center justify-center h-full gap-3 text-center rise">
            <Blink mood={mood === 'doze' ? 'idle' : mood} size={96} />
            <p className="text-sm text-theme-muted max-w-[30ch] m-0">
              {problemTitle
                ? `I can see ${problemTitle} and your code. I'll ask questions rather than hand you the answer.`
                : 'Open a LeetCode problem and I can see it and your code.'}
            </p>
            <div className="flex flex-col gap-1.5 w-full max-w-[17rem]">
              {STARTERS.map((s) => (
                <button key={s} className="btn justify-start font-semibold" onClick={() => send(s)}>
                  {s}
                </button>
              ))}
            </div>
          </div>
        )}

        {allMessages.map((msg, i) => (
          <Message key={`${currentSessionId}-${i}`} msg={msg} />
        ))}

        {isStreaming && (
          <Message
            msg={{ role: 'assistant', content: streamingContent, timestamp: 0 }}
            waiting={isWaitingForFirst && !streamingContent}
            streaming
          />
        )}

        {showOffer && (
          <div className="ml-10 mb-3 flex flex-wrap gap-2 rise">
            <button
              className="btn btn-primary"
              onClick={() => send('Yes, please write it into my editor.', { copilot: true })}
            >
              Write it into my editor
            </button>
            <button className="btn" onClick={() => setOfferDismissedAt(allMessages.length)}>
              Keep guiding me
            </button>
          </div>
        )}

        {lastWasCopilot && codeWriteStatus === 'writing' && (
          <p className="ml-10 mb-2 text-xs text-theme-muted m-0" role="status">Writing to your editor…</p>
        )}
        {lastWasCopilot && codeWriteStatus === 'done' && (
          <p className="ml-10 mb-2 text-xs font-semibold text-theme-good m-0 rise" role="status">
            Written to your editor. Undo in the editor (Ctrl/Cmd+Z) brings your code back.
          </p>
        )}
        {lastWasCopilot && codeWriteStatus === 'failed' && (
          <p className="ml-10 mb-2 text-xs font-semibold text-theme-bad m-0 rise" role="alert">
            Couldn't write to the editor: {codeWriteError} The code is in the message above; your editor is unchanged.
          </p>
        )}

        {error && (
          <div className="tint-bad rounded-xl px-3 py-2 text-sm mb-3 rise" role="alert">
            {error}
          </div>
        )}

        <div ref={bottomRef} />
      </div>

      <div className="border-t border-theme-border px-3 pt-2 pb-2.5 shrink-0 bg-theme-base">
        <div className="flex items-center gap-1.5 mb-2">
          <button
            className="btn px-2.5 py-1 text-xs"
            onClick={handleHint}
            disabled={isStreaming || hintLevel >= MAX_HINT_LEVEL || !session}
            title={
              hintLevel >= MAX_HINT_LEVEL
                ? 'You have had all three hints for this conversation'
                : `Hints get more specific each time. Next: ${HINT_NAMES[hintLevel + 1]}`
            }
          >
            {hintLevel >= MAX_HINT_LEVEL ? 'All 3 hints used' : `Hint ${hintLevel + 1} of 3: ${HINT_NAMES[hintLevel + 1]}`}
          </button>
          <button
            className={`btn px-2.5 py-1 text-xs ${writeMode ? 'btn-primary' : ''}`}
            aria-pressed={writeMode}
            onClick={() => {
              setWriteMode((v) => !v);
              inputRef.current?.focus();
            }}
            disabled={isStreaming}
            title="Blink writes the code into your editor for the next message only"
          >
            Write it for me
          </button>
        </div>
        <div className="flex gap-2 items-end">
          <textarea
            ref={inputRef}
            value={input}
            onChange={(e) => setInput(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && !e.shiftKey) {
                e.preventDefault();
                handleSend();
              }
            }}
            aria-label={writeMode ? 'Tell Blink what to write' : 'Message Blink'}
            placeholder={writeMode ? 'What should I write? It replaces your editor (undoable)' : 'Ask Blink (Shift+Enter for a new line)'}
            rows={1}
            className="field flex-1 min-w-0 px-3 py-2 text-sm resize-none min-h-[2.375rem] max-h-[7rem] leading-5"
            onInput={(e) => {
              const el = e.currentTarget;
              el.style.height = 'auto';
              el.style.height = Math.min(el.scrollHeight, 112) + 'px';
            }}
            disabled={isStreaming}
          />
          <button
            onClick={handleSend}
            aria-label="Send"
            disabled={!input.trim() || isStreaming}
            className="btn btn-primary w-10 h-[2.375rem] px-0 shrink-0"
          >
            <SendIcon />
          </button>
        </div>
      </div>
    </div>
  );
}
