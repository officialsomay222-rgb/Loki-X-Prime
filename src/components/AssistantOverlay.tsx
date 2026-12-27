import React, { useState, useRef, useEffect } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { ArrowUp, ChevronUp, Mic, Square, Sparkles, X } from 'lucide-react';
import { MessageBubble } from './MessageBubble';
import { useChat } from '../contexts/ChatContext';
import { useSettings } from '../contexts/SettingsContext';

/**
 * Floating transparent Assistant UI:
 * - 100% transparent backdrop (shows home screen / other app underneath)
 * - Separate floating Response Card above the pill
 * - Exact 6px gap between Response Card and Input Pill
 * - Pure pill-shaped input (rounded-full) — completely separate from main app's ChatInput
 */
export const AssistantOverlay = ({
  onClose,
  onExpand,
}: {
  onClose: () => void;
  onExpand?: () => void;
}) => {
  const {
    sessions,
    currentSessionId,
    isLoading,
    sendMessage,
    stopGeneration,
  } = useChat();
  const { commanderName, avatarUrl } = useSettings();

  const [text, setText] = useState('');
  const inputRef = useRef<HTMLInputElement>(null);

  const currentSession = sessions.find((s) => s.id === currentSessionId);
  const recentMessages = currentSession?.messages || [];
  const latestMessage =
    recentMessages.length > 0 ? recentMessages[recentMessages.length - 1] : null;
  const isAssistantMessage = latestMessage?.role === 'model';

  // Auto-focus pill input on open for instant typing
  useEffect(() => {
    const t = setTimeout(() => {
      inputRef.current?.focus();
    }, 180);
    return () => clearTimeout(t);
  }, []);

  const handleDismiss = () => {
    if (window.AndroidNative?.closeAssistant) {
      window.AndroidNative.closeAssistant();
    } else {
      onClose();
    }
  };

  const handleExpand = () => {
    window.AndroidNative?.hapticTap?.();
    if (onExpand) {
      onExpand();
    } else if (window.AndroidNative?.openFullApp) {
      window.AndroidNative.openFullApp();
    } else {
      onClose();
    }
  };

  const handleSend = () => {
    const trimmed = text.trim();
    if (!trimmed || isLoading) return;
    window.AndroidNative?.hapticTap?.();
    sendMessage(trimmed);
    setText('');
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      handleSend();
    }
  };

  const handleDragEnd = (_event: any, info: any) => {
    if (info.offset.y < -50) {
      handleExpand();
    } else if (info.offset.y > 60) {
      handleDismiss();
    }
  };

  const showResponseCard = isLoading || (isAssistantMessage && Boolean(latestMessage));

  return (
    <div className="fixed inset-0 z-50 flex flex-col items-center justify-end bg-transparent px-3 pb-1">
      {/* 100% transparent tap-outside dismiss area */}
      <div
        className="absolute inset-0 bg-transparent"
        onClick={handleDismiss}
      />

      {/* Stack: Separate Response Card + EXACT 6px gap + Pure Pill Input */}
      <div className="relative z-10 w-full max-w-xl flex flex-col items-stretch gap-[6px] pointer-events-none">
        {/* 1. Separate Floating Response Card */}
        <AnimatePresence mode="popLayout">
          {showResponseCard && (
            <motion.div
              key="assistant-response-card"
              drag="y"
              dragConstraints={{ top: -20, bottom: 80 }}
              dragElastic={0.18}
              onDragEnd={handleDragEnd}
              initial={{ opacity: 0, y: 18, scale: 0.96 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: 14, scale: 0.96 }}
              transition={{ type: 'spring', damping: 28, stiffness: 340 }}
              className="pointer-events-auto w-full rounded-[24px] bg-[#0b0e16]/94 backdrop-blur-2xl border border-cyan-400/25 shadow-[0_14px_40px_rgba(0,0,0,0.68),0_0_24px_rgba(0,242,255,0.12)] overflow-hidden"
            >
              {/* Response Card Header */}
              <div className="flex items-center justify-between px-4 pt-2.5 pb-1.5 border-b border-white/[0.07]">
                <div className="flex items-center gap-1.5 text-[11px] font-semibold tracking-wider uppercase text-cyan-300">
                  <Sparkles className="w-3.5 h-3.5" />
                  <span>Loki Prime</span>
                  <span
                    className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse ml-0.5"
                    title="Synced with main app"
                  />
                </div>
                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    onClick={handleExpand}
                    className="tactile-btn inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-medium text-slate-200 hover:text-white bg-white/10 hover:bg-white/15"
                  >
                    <span>Open</span>
                    <ChevronUp className="w-3 h-3" />
                  </button>
                  <button
                    type="button"
                    onClick={handleDismiss}
                    aria-label="Close assistant"
                    className="tactile-btn w-6 h-6 rounded-full flex items-center justify-center text-slate-400 hover:text-white hover:bg-white/10"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>

              {/* Response Card Body */}
              <div className="max-h-[40vh] overflow-y-auto px-3.5 py-2.5 loki-scroll">
                {isLoading && !isAssistantMessage ? (
                  <div className="flex items-center gap-3 py-2 text-cyan-300 text-sm font-medium">
                    <div className="w-4 h-4 rounded-full border-2 border-cyan-400 border-t-transparent animate-spin shrink-0" />
                    <span>Thinking...</span>
                  </div>
                ) : (
                  latestMessage && (
                    <MessageBubble
                      message={latestMessage}
                      commanderName={commanderName || 'Owner'}
                      avatarUrl={avatarUrl || ''}
                      onEdit={() => {}}
                      onDelete={() => {}}
                      formatDate={(d) =>
                        d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
                      }
                      bubbleStyle="glass"
                      fontSize="medium"
                      messageAnimation={true}
                      textReveal="fade"
                      animationSpeed="normal"
                      accentColor="cyan"
                      messageDensity="compact"
                      showAvatars={false}
                    />
                  )
                )}
              </div>
            </motion.div>
          )}
        </AnimatePresence>

        {/* 2. Pure Pill-Shaped Assistant Input Bar (NOT a boxy card!) */}
        <motion.div
          drag="y"
          dragConstraints={{ top: -20, bottom: 80 }}
          dragElastic={0.18}
          onDragEnd={handleDragEnd}
          initial={{ opacity: 0, y: 24, scale: 0.95 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          exit={{ opacity: 0, y: 20, scale: 0.95 }}
          transition={{ type: 'spring', damping: 28, stiffness: 360 }}
          className="pointer-events-auto w-full h-[54px] rounded-full bg-[#0d1019]/95 backdrop-blur-2xl border border-cyan-400/35 shadow-[0_10px_32px_rgba(0,0,0,0.72),0_0_22px_rgba(0,242,255,0.18)] flex items-center gap-2 pl-2.5 pr-2"
        >
          {/* Left Loki Sparkle Badge (tap to expand full app) */}
          <button
            type="button"
            onClick={handleExpand}
            title="Open Full App"
            aria-label="Open Full App"
            className="tactile-btn shrink-0 w-9 h-9 rounded-full bg-gradient-to-br from-cyan-400/20 to-sky-500/20 border border-cyan-400/30 flex items-center justify-center text-cyan-300"
          >
            <Sparkles className="w-4 h-4" />
          </button>

          {/* Pill Text Field */}
          <input
            ref={inputRef}
            type="text"
            value={text}
            onChange={(e) => setText(e.target.value)}
            onKeyDown={handleKeyDown}
            placeholder="Ask Loki..."
            className="flex-1 min-w-0 bg-transparent border-0 outline-none text-[15px] text-white placeholder:text-slate-400 font-medium px-1"
          />

          {/* Right Action: Stop / Send / Mic */}
          {isLoading ? (
            <button
              type="button"
              onClick={stopGeneration}
              aria-label="Stop"
              className="tactile-btn shrink-0 w-9 h-9 rounded-full bg-rose-500/20 border border-rose-400/40 text-rose-300 flex items-center justify-center"
            >
              <Square className="w-3.5 h-3.5 fill-current" />
            </button>
          ) : text.trim().length > 0 ? (
            <button
              type="button"
              onClick={handleSend}
              aria-label="Send"
              className="tactile-btn shrink-0 w-9 h-9 rounded-full bg-gradient-to-br from-cyan-400 to-sky-500 text-[#05080d] flex items-center justify-center shadow-[0_0_16px_rgba(0,242,255,0.35)]"
            >
              <ArrowUp className="w-4 h-4 stroke-[2.5]" />
            </button>
          ) : (
            <button
              type="button"
              onClick={handleExpand}
              aria-label="Voice / Open Loki"
              title="Open Voice in Full App"
              className="tactile-btn shrink-0 w-9 h-9 rounded-full bg-white/10 hover:bg-white/15 border border-white/15 text-white flex items-center justify-center"
            >
              <Mic className="w-4 h-4" />
            </button>
          )}
        </motion.div>
      </div>
    </div>
  );
};
