import React, { useState, useEffect, memo } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { Search, Settings, Plus, X, Globe, Image as ImageIcon, Mic } from 'lucide-react';
import { useChat } from '../contexts/ChatContext';

export const CommandPalette = memo(({
  isOpen,
  onClose,
  onOpenSettings,
  onOpenImageMode,
  onOpenVoice,
  onToggleSearch,
}: {
  isOpen: boolean;
  onClose: () => void;
  onOpenSettings?: () => void;
  onOpenImageMode?: () => void;
  onOpenVoice?: () => void;
  onToggleSearch?: () => void;
}) => {
  const [query, setQuery] = useState('');
  const { sessions, createNewSession, setCurrentSessionId } = useChat();

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key === 'k') {
        e.preventDefault();
        if (isOpen) onClose();
      }
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, onClose]);

  const lowerQuery = query.trim().toLowerCase();
  const filteredSessions = lowerQuery
    ? sessions.filter((s) => s.title.toLowerCase().includes(lowerQuery))
    : sessions;

  const quickActions = [
    {
      id: 'new-chat',
      label: 'New Awakening',
      icon: Plus,
      run: () => createNewSession(),
    },
    ...(onOpenImageMode
      ? [{ id: 'image-studio', label: 'Open Image Studio', icon: ImageIcon, run: onOpenImageMode }]
      : []),
    ...(onOpenVoice
      ? [{ id: 'live-voice', label: 'Start Live Voice', icon: Mic, run: onOpenVoice }]
      : []),
    ...(onToggleSearch
      ? [{ id: 'web-search', label: 'Toggle Web Search', icon: Globe, run: onToggleSearch }]
      : []),
    ...(onOpenSettings
      ? [{ id: 'settings', label: 'Open Settings', icon: Settings, run: onOpenSettings }]
      : []),
  ].filter((a) => !lowerQuery || a.label.toLowerCase().includes(lowerQuery));

  return (
    <AnimatePresence>
      {isOpen && (
        <>
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={onClose}
            className="fixed inset-0 bg-black/60 backdrop-blur-md z-[100]"
          />
          <motion.div
            initial={{ opacity: 0, scale: 0.96, y: -16 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.96, y: -16 }}
            transition={{ type: 'spring', damping: 30, stiffness: 400, mass: 0.8 }}
            className="fixed left-1/2 -translate-x-1/2 w-[calc(100%-1.5rem)] max-w-lg bg-white/95 dark:bg-[#0d1019]/95 backdrop-blur-2xl border border-slate-200 dark:border-white/10 shadow-2xl rounded-2xl z-[101] overflow-hidden"
            style={{ top: 'calc(var(--android-safe-top, env(safe-area-inset-top, 0px)) + 3rem)' }}
          >
            <div className="flex items-center px-4 border-b border-slate-200/60 dark:border-white/10">
              <Search className="w-4 h-4 text-slate-400 shrink-0" />
              <input
                autoFocus
                type="text"
                placeholder="Search timelines or quick actions..."
                aria-label="Search sessions or commands"
                className="w-full bg-transparent p-3.5 text-sm text-slate-900 dark:text-white outline-none placeholder:text-slate-400"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
              />
              <button
                onClick={onClose}
                aria-label="Close command palette"
                className="tactile-btn p-1.5 hover:bg-slate-200 dark:hover:bg-white/10 rounded-lg"
              >
                <X className="w-4 h-4 text-slate-500 dark:text-slate-400" />
              </button>
            </div>
            <div className="max-h-80 overflow-y-auto p-2 loki-scroll">
              {quickActions.length > 0 && (
                <div className="mb-2">
                  <div className="px-3 py-1 text-[10px] font-bold uppercase tracking-widest text-slate-400">
                    Actions
                  </div>
                  {quickActions.map((action) => (
                    <button
                      key={action.id}
                      onClick={() => {
                        action.run();
                        onClose();
                      }}
                      className="tactile-btn w-full flex items-center gap-3 p-2.5 hover:bg-cyan-500/10 rounded-xl text-sm text-slate-800 dark:text-white transition-colors"
                    >
                      <action.icon className="w-4 h-4 text-cyan-500 shrink-0" />
                      <span>{action.label}</span>
                    </button>
                  ))}
                </div>
              )}

              {filteredSessions.length > 0 && (
                <div>
                  <div className="px-3 py-1 text-[10px] font-bold uppercase tracking-widest text-slate-400">
                    Timelines
                  </div>
                  {filteredSessions.map((session) => (
                    <button
                      key={session.id}
                      onClick={() => {
                        setCurrentSessionId(session.id);
                        onClose();
                      }}
                      className="tactile-btn w-full text-left p-2.5 hover:bg-slate-100 dark:hover:bg-white/5 rounded-xl text-sm text-slate-700 dark:text-slate-300 transition-colors truncate"
                    >
                      {session.title}
                    </button>
                  ))}
                </div>
              )}
            </div>
          </motion.div>
        </>
      )}
    </AnimatePresence>
  );
});
