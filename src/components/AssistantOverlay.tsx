import React from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { ChevronUp, Sparkles } from 'lucide-react';
import { ChatInput } from './ChatInput';
import { MessageBubble } from './MessageBubble';
import { useChat } from '../contexts/ChatContext';
import { useSettings } from '../contexts/SettingsContext';

export const AssistantOverlay = ({ onClose }: { onClose: () => void }) => {
  const {
    sessions,
    currentSessionId,
    isLoading,
    sendMessage,
    stopGeneration,
    setSessionModelMode,
  } = useChat();
  const { commanderName, avatarUrl } = useSettings();

  const currentSession = sessions.find((s) => s.id === currentSessionId);
  const modelMode = currentSession?.modelMode || 'fast';

  const recentMessages = currentSession?.messages || [];
  const latestMessage =
    recentMessages.length > 0 ? recentMessages[recentMessages.length - 1] : null;
  const isAssistantMessage = latestMessage?.role === 'model';

  const handleDragEnd = (_event: any, info: any) => {
    if (info.offset.y < -50) {
      window.AndroidNative?.hapticTap?.();
      onClose();
    } else if (info.offset.y > 60) {
      onClose();
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center">
      {/* Subtle scrim so background stays visible */}
      <motion.div
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        exit={{ opacity: 0 }}
        className="absolute inset-0 bg-black/35 backdrop-blur-[2px]"
        onClick={onClose}
      />

      <motion.div
        drag="y"
        dragConstraints={{ top: -20, bottom: 120 }}
        dragElastic={0.18}
        onDragEnd={handleDragEnd}
        initial={{ y: '100%', opacity: 0.8 }}
        animate={{ y: 0, opacity: 1 }}
        exit={{ y: '100%', opacity: 0.7 }}
        transition={{ type: 'spring', damping: 28, stiffness: 320 }}
        className="relative w-full max-w-2xl mx-2 sm:mx-4 mb-2 sm:mb-4 bg-[#0b0d14]/88 backdrop-blur-2xl rounded-[32px] p-3.5 sm:p-5 pointer-events-auto border border-cyan-400/25 shadow-[0_-12px_50px_rgba(0,0,0,0.65),0_0_32px_rgba(0,242,255,0.12)] flex flex-col gap-3"
        style={{
          paddingBottom: 'max(env(safe-area-inset-bottom, 0px), 1rem)',
        }}
      >
        {/* Drag Handle & Sync Header */}
        <div className="flex flex-col items-center gap-1.5">
          <div className="w-12 h-1 bg-white/30 rounded-full cursor-grab active:cursor-grabbing" />
          <div className="flex items-center justify-between w-full px-1.5">
            <div className="flex items-center gap-1.5 text-[11px] font-semibold tracking-wider uppercase text-cyan-300/90">
              <Sparkles className="w-3.5 h-3.5" />
              <span>Loki Assistant</span>
              <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse ml-0.5" title="Synced with main chat" />
            </div>
            <button
              type="button"
              onClick={onClose}
              className="tactile-btn inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-medium text-slate-300 hover:text-white bg-white/5 hover:bg-white/10 border border-white/10"
            >
              <span>Full Chat</span>
              <ChevronUp className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>

        {/* Live Response Area (Single Source of Truth with Main App) */}
        <AnimatePresence mode="popLayout">
          {isLoading && !isAssistantMessage && (
            <motion.div
              key="pill-thinking"
              initial={{ opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.96 }}
              className="px-3 py-3 rounded-2xl bg-cyan-500/10 border border-cyan-500/20 text-cyan-300 text-sm font-medium flex items-center gap-3"
            >
              <div className="w-4 h-4 rounded-full border-2 border-cyan-400 border-t-transparent animate-spin shrink-0" />
              <span>Thinking...</span>
            </motion.div>
          )}

          {isAssistantMessage && latestMessage && (
            <motion.div
              key={latestMessage.id}
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              className="max-h-[38vh] overflow-y-auto w-full px-1 loki-scroll"
            >
              <MessageBubble
                message={latestMessage}
                commanderName={commanderName || 'Owner'}
                avatarUrl={avatarUrl || ''}
                onEdit={() => {}}
                onDelete={() => {}}
                formatDate={(d) => d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                bubbleStyle="glass"
                fontSize="medium"
                messageAnimation={true}
                textReveal="fade"
                animationSpeed="normal"
                accentColor="cyan"
                messageDensity="comfortable"
                showAvatars={true}
              />
            </motion.div>
          )}
        </AnimatePresence>

        {/* Synced Input Pill */}
        <div className="w-full">
          <ChatInput
            onSendMessage={sendMessage}
            onStopGeneration={stopGeneration}
            isLoading={isLoading}
            modelMode={modelMode}
            setModelMode={(mode) => {
              if (currentSessionId) {
                setSessionModelMode(currentSessionId, mode);
              }
            }}
            onDeleteSession={() => {}}
            currentSessionId={currentSessionId}
            enterToSend={true}
          />
        </div>
      </motion.div>
    </div>
  );
};
