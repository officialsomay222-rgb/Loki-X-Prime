import React, { useState, useRef, useEffect } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import {
  ArrowUp,
  ChevronUp,
  Copy,
  Check,
  Globe,
  Image as ImageIcon,
  Loader2,
  Mic,
  Plus,
  Sparkles,
  Square,
  Volume2,
  X,
} from 'lucide-react';
import { MessageBubble } from './MessageBubble';
import { useChat } from '../contexts/ChatContext';
import { useSettings } from '../contexts/SettingsContext';
import { speakText, transcribeAudio } from '../services/geminiService';

/**
 * God-Level Floating Transparent Assistant:
 * - 100% transparent backdrop (shows home screen / other app underneath)
 * - Separate floating Response Card with Copy, Speak (TTS), New Chat, Open & Close
 * - Exact 6px gap between Response Card and pure pill-shaped input bar
 * - Compact Quick Chips (Web Search toggle, Image toggle, Summarize, Translate)
 * - Real in-pill Voice Recording via MediaRecorder -> /api/transcribe (Groq Whisper) -> auto-send
 * - Shares exact IndexedDB / useChat() state with the main Loki X Prime app!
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
    createNewSession,
  } = useChat();
  const { commanderName, avatarUrl } = useSettings();

  const [text, setText] = useState('');
  const [webSearchOn, setWebSearchOn] = useState(false);
  const [imageModeOn, setImageModeOn] = useState(false);
  const [isRecording, setIsRecording] = useState(false);
  const [isTranscribing, setIsTranscribing] = useState(false);
  const [voiceError, setVoiceError] = useState<string | null>(null);
  const [isCopied, setIsCopied] = useState(false);
  const [isSpeaking, setIsSpeaking] = useState(false);

  const inputRef = useRef<HTMLInputElement>(null);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const streamRef = useRef<MediaStream | null>(null);

  const currentSession = sessions.find((s) => s.id === currentSessionId);
  const recentMessages = currentSession?.messages || [];
  const latestMessage =
    recentMessages.length > 0 ? recentMessages[recentMessages.length - 1] : null;
  const isAssistantMessage = latestMessage?.role === 'model';

  // Auto-focus pill on open (or auto-start voice if launched via ?action=voice)
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const launchAction = params.get('action');
    const t = setTimeout(() => {
      if (launchAction === 'voice') {
        void startVoiceRecording();
      } else {
        inputRef.current?.focus();
      }
    }, 220);

    return () => {
      clearTimeout(t);
      cleanupRecording();
    };
  }, []);

  const cleanupRecording = () => {
    try {
      if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
        mediaRecorderRef.current.stop();
      }
    } catch {
      // ignore
    }
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((track) => track.stop());
      streamRef.current = null;
    }
  };

  const handleDismiss = () => {
    cleanupRecording();
    if (window.AndroidNative?.closeAssistant) {
      window.AndroidNative.closeAssistant();
    } else {
      onClose();
    }
  };

  const handleExpand = () => {
    cleanupRecording();
    window.AndroidNative?.hapticTap?.();
    if (onExpand) {
      onExpand();
    } else if (window.AndroidNative?.openFullApp) {
      window.AndroidNative.openFullApp();
    } else {
      onClose();
    }
  };

  const dispatchMessage = (promptText: string, forceImage?: boolean) => {
    const trimmed = promptText.trim();
    if (!trimmed || isLoading) return;
    window.AndroidNative?.hapticTap?.();
    setVoiceError(null);
    const useImage = forceImage ?? imageModeOn;
    sendMessage(trimmed, useImage, undefined, undefined, {
      forceSearchGrounding: !useImage && webSearchOn,
    });
    setText('');
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      dispatchMessage(text);
    }
  };

  const startVoiceRecording = async () => {
    if (isRecording || isTranscribing) return;
    setVoiceError(null);
    window.AndroidNative?.hapticTap?.();

    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      setVoiceError('Microphone not available here.');
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      streamRef.current = stream;
      chunksRef.current = [];

      const mimeType = MediaRecorder.isTypeSupported('audio/webm;codecs=opus')
        ? 'audio/webm;codecs=opus'
        : MediaRecorder.isTypeSupported('audio/webm')
          ? 'audio/webm'
          : '';
      const recorder = mimeType
        ? new MediaRecorder(stream, { mimeType })
        : new MediaRecorder(stream);

      mediaRecorderRef.current = recorder;

      recorder.ondataavailable = (ev) => {
        if (ev.data && ev.data.size > 0) chunksRef.current.push(ev.data);
      };

      recorder.onstop = async () => {
        const blob = new Blob(chunksRef.current, { type: recorder.mimeType || 'audio/webm' });
        if (streamRef.current) {
          streamRef.current.getTracks().forEach((t) => t.stop());
          streamRef.current = null;
        }
        setIsRecording(false);

        if (blob.size < 500) return;

        setIsTranscribing(true);
        try {
          const base64 = await new Promise<string>((resolve, reject) => {
            const reader = new FileReader();
            reader.onloadend = () => {
              const res = String(reader.result || '');
              const parts = res.split(',');
              resolve(parts[1] || '');
            };
            reader.onerror = () => reject(new Error('Failed to read audio'));
            reader.readAsDataURL(blob);
          });

          const transcript = await transcribeAudio(base64, blob.type || 'audio/webm');
          if (transcript && transcript.trim()) {
            dispatchMessage(transcript.trim());
          } else {
            setVoiceError("Didn't catch that. Try again.");
          }
        } catch (err: any) {
          setVoiceError(err?.message || 'Voice transcription failed');
        } finally {
          setIsTranscribing(false);
        }
      };

      recorder.start();
      setIsRecording(true);
    } catch {
      setVoiceError('Allow microphone permission to speak.');
      setIsRecording(false);
    }
  };

  const stopVoiceRecording = () => {
    window.AndroidNative?.hapticTap?.();
    try {
      if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
        mediaRecorderRef.current.stop();
      }
    } catch {
      setIsRecording(false);
    }
  };

  const handleCopyReply = () => {
    if (!latestMessage?.content) return;
    navigator.clipboard.writeText(latestMessage.content).then(() => {
      setIsCopied(true);
      window.AndroidNative?.hapticTap?.();
      setTimeout(() => setIsCopied(false), 1800);
    }).catch(() => {});
  };

  const handleSpeakReply = async () => {
    if (!latestMessage?.content || isSpeaking) return;
    setIsSpeaking(true);
    try {
      await speakText(latestMessage.content);
    } finally {
      setIsSpeaking(false);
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
      <div className="absolute inset-0 bg-transparent" onClick={handleDismiss} />

      {/* Stack: Response Card + Quick Chips + EXACT 6px gap + Pure Pill Input */}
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
              className="pointer-events-auto w-full rounded-[24px] bg-[#0b0e16]/94 backdrop-blur-2xl border border-cyan-400/25 shadow-[0_14px_40px_rgba(0,0,0,0.72),0_0_26px_rgba(0,242,255,0.14)] overflow-hidden"
            >
              {/* Response Card Header */}
              <div className="flex items-center justify-between px-3.5 pt-2.5 pb-2 border-b border-white/[0.08]">
                <div className="flex items-center gap-1.5 text-[11px] font-semibold tracking-wider uppercase text-cyan-300">
                  <Sparkles className="w-3.5 h-3.5" />
                  <span>Loki Prime</span>
                  <span
                    className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse ml-0.5"
                    title="Synced with main app"
                  />
                </div>
                <div className="flex items-center gap-1">
                  {latestMessage?.content && !latestMessage.isImage && (
                    <>
                      <button
                        type="button"
                        onClick={handleCopyReply}
                        aria-label="Copy reply"
                        className="tactile-btn w-7 h-7 rounded-full flex items-center justify-center text-slate-300 hover:text-white hover:bg-white/10"
                      >
                        {isCopied ? (
                          <Check className="w-3.5 h-3.5 text-emerald-400" />
                        ) : (
                          <Copy className="w-3.5 h-3.5" />
                        )}
                      </button>
                      <button
                        type="button"
                        onClick={handleSpeakReply}
                        aria-label="Speak reply"
                        className={`tactile-btn w-7 h-7 rounded-full flex items-center justify-center hover:bg-white/10 ${isSpeaking ? 'text-cyan-300' : 'text-slate-300 hover:text-white'}`}
                      >
                        <Volume2 className={`w-3.5 h-3.5 ${isSpeaking ? 'animate-pulse' : ''}`} />
                      </button>
                    </>
                  )}
                  <button
                    type="button"
                    onClick={() => {
                      window.AndroidNative?.hapticTap?.();
                      createNewSession();
                    }}
                    title="New chat"
                    aria-label="New chat"
                    className="tactile-btn w-7 h-7 rounded-full flex items-center justify-center text-slate-300 hover:text-white hover:bg-white/10"
                  >
                    <Plus className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={handleExpand}
                    className="tactile-btn inline-flex items-center gap-0.5 px-2.5 h-7 rounded-full text-[11px] font-medium text-slate-100 bg-white/10 hover:bg-white/15"
                  >
                    <span>Open</span>
                    <ChevronUp className="w-3 h-3" />
                  </button>
                  <button
                    type="button"
                    onClick={handleDismiss}
                    aria-label="Close assistant"
                    className="tactile-btn w-7 h-7 rounded-full flex items-center justify-center text-slate-400 hover:text-white hover:bg-white/10"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>

              {/* Response Card Body */}
              <div className="max-h-[42vh] overflow-y-auto px-3 py-2.5 loki-scroll">
                {isLoading && !isAssistantMessage ? (
                  <div className="flex items-center gap-3 py-2 px-1 text-cyan-300 text-sm font-medium">
                    <div className="w-4 h-4 rounded-full border-2 border-cyan-400 border-t-transparent animate-spin shrink-0" />
                    <span>{imageModeOn ? 'Creating image...' : webSearchOn ? 'Searching web...' : 'Thinking...'}</span>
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

        {/* Inline Voice Error Toast */}
        <AnimatePresence>
          {voiceError && (
            <motion.div
              initial={{ opacity: 0, y: 6 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: 6 }}
              className="pointer-events-auto self-center px-3 py-1 rounded-full bg-rose-950/90 border border-rose-400/30 text-rose-200 text-[11px] font-medium"
            >
              {voiceError}
            </motion.div>
          )}
        </AnimatePresence>

        {/* Quick Chips Strip (only visible when not actively recording) */}
        {!isRecording && (
          <div className="pointer-events-auto flex items-center gap-1.5 overflow-x-auto px-1 loki-scroll">
            <button
              type="button"
              onClick={() => {
                setWebSearchOn((v) => !v);
                if (!webSearchOn) setImageModeOn(false);
                window.AndroidNative?.hapticTap?.();
              }}
              className={`tactile-btn shrink-0 inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-[11px] font-semibold backdrop-blur-xl border ${
                webSearchOn
                  ? 'bg-cyan-500/25 border-cyan-400/60 text-cyan-200 shadow-[0_0_12px_rgba(0,242,255,0.25)]'
                  : 'bg-[#0d1019]/82 border-white/12 text-slate-300 hover:border-cyan-400/40'
              }`}
            >
              <Globe className="w-3 h-3" />
              <span>Web</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setImageModeOn((v) => !v);
                if (!imageModeOn) setWebSearchOn(false);
                window.AndroidNative?.hapticTap?.();
              }}
              className={`tactile-btn shrink-0 inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-[11px] font-semibold backdrop-blur-xl border ${
                imageModeOn
                  ? 'bg-purple-500/25 border-purple-400/60 text-purple-200 shadow-[0_0_12px_rgba(168,85,247,0.25)]'
                  : 'bg-[#0d1019]/82 border-white/12 text-slate-300 hover:border-purple-400/40'
              }`}
            >
              <ImageIcon className="w-3 h-3" />
              <span>Image</span>
            </button>
            <button
              type="button"
              onClick={() => dispatchMessage('Aaj ki top India news short bullet points mein batao', false)}
              className="tactile-btn shrink-0 px-3 py-1.5 rounded-full text-[11px] font-medium backdrop-blur-xl bg-[#0d1019]/82 border border-white/12 text-slate-300 hover:border-white/30"
            >
              News
            </button>
            <button
              type="button"
              onClick={() => {
                setText('Translate to simple Hindi/English: ');
                inputRef.current?.focus();
              }}
              className="tactile-btn shrink-0 px-3 py-1.5 rounded-full text-[11px] font-medium backdrop-blur-xl bg-[#0d1019]/82 border border-white/12 text-slate-300 hover:border-white/30"
            >
              Translate
            </button>
          </div>
        )}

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
          className={`pointer-events-auto w-full h-[54px] rounded-full bg-[#0d1019]/95 backdrop-blur-2xl border flex items-center gap-2 pl-2.5 pr-2 transition-all ${
            isRecording
              ? 'border-rose-400/70 shadow-[0_10px_32px_rgba(244,63,94,0.32),0_0_24px_rgba(244,63,94,0.28)]'
              : imageModeOn
                ? 'border-purple-400/60 shadow-[0_10px_32px_rgba(0,0,0,0.72),0_0_24px_rgba(168,85,247,0.22)]'
                : 'border-cyan-400/38 shadow-[0_10px_32px_rgba(0,0,0,0.75),0_0_24px_rgba(0,242,255,0.2)]'
          }`}
        >
          {/* Left Loki Orb (tap to open full app) */}
          <button
            type="button"
            onClick={handleExpand}
            title="Open Full App"
            aria-label="Open Full App"
            className={`tactile-btn shrink-0 w-9 h-9 rounded-full border flex items-center justify-center ${
              isRecording
                ? 'bg-rose-500/20 border-rose-400/50 text-rose-300 animate-pulse'
                : imageModeOn
                  ? 'bg-purple-500/20 border-purple-400/40 text-purple-300'
                  : 'bg-gradient-to-br from-cyan-400/20 to-sky-500/20 border-cyan-400/35 text-cyan-300'
            }`}
          >
            {isTranscribing ? (
              <Loader2 className="w-4 h-4 animate-spin" />
            ) : (
              <Sparkles className="w-4 h-4" />
            )}
          </button>

          {/* Center: Live Waveform when Recording, else Pill Text Field */}
          {isRecording ? (
            <div className="flex-1 flex items-center gap-1.5 px-2">
              <span className="text-xs font-semibold text-rose-300 mr-1">Listening</span>
              {[0, 1, 2, 3, 4, 5].map((bar) => (
                <span
                  key={bar}
                  className="w-1 rounded-full bg-rose-400 waveform-bar-playing"
                  style={{
                    height: `${10 + (bar % 3) * 6}px`,
                    animationDelay: `${bar * 0.11}s`,
                  }}
                />
              ))}
            </div>
          ) : (
            <input
              ref={inputRef}
              type="text"
              value={text}
              onChange={(e) => setText(e.target.value)}
              onKeyDown={handleKeyDown}
              disabled={isTranscribing}
              placeholder={
                isTranscribing
                  ? 'Transcribing...'
                  : imageModeOn
                    ? 'Describe image...'
                    : webSearchOn
                      ? 'Search web with Loki...'
                      : 'Ask Loki...'
              }
              className="flex-1 min-w-0 bg-transparent border-0 outline-none text-[15px] text-white placeholder:text-slate-400 font-medium px-1"
            />
          )}

          {/* Right Action: Stop / Send / Voice Mic */}
          {isLoading ? (
            <button
              type="button"
              onClick={stopGeneration}
              aria-label="Stop"
              className="tactile-btn shrink-0 w-9 h-9 rounded-full bg-rose-500/20 border border-rose-400/40 text-rose-300 flex items-center justify-center"
            >
              <Square className="w-3.5 h-3.5 fill-current" />
            </button>
          ) : isRecording ? (
            <button
              type="button"
              onClick={stopVoiceRecording}
              aria-label="Stop recording and send"
              className="tactile-btn shrink-0 w-9 h-9 rounded-full bg-rose-500 text-white flex items-center justify-center shadow-[0_0_16px_rgba(244,63,94,0.45)]"
            >
              <Square className="w-3.5 h-3.5 fill-current" />
            </button>
          ) : text.trim().length > 0 ? (
            <button
              type="button"
              onClick={() => dispatchMessage(text)}
              aria-label="Send"
              className={`tactile-btn shrink-0 w-9 h-9 rounded-full flex items-center justify-center shadow-lg ${
                imageModeOn
                  ? 'bg-gradient-to-br from-purple-400 to-fuchsia-500 text-white'
                  : 'bg-gradient-to-br from-cyan-400 to-sky-500 text-[#05080d]'
              }`}
            >
              <ArrowUp className="w-4 h-4 stroke-[2.5]" />
            </button>
          ) : (
            <button
              type="button"
              onClick={startVoiceRecording}
              disabled={isTranscribing}
              aria-label="Voice input"
              title="Tap to speak"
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
