import React, {
  useState,
  useRef,
  useEffect,
  memo,
  useMemo,
  useCallback,
} from "react";
import { motion, AnimatePresence } from "framer-motion";
import { useVirtualizer } from "@tanstack/react-virtual";
import { NetworkStatusIndicator } from "./components/NetworkStatusIndicator";

import { ChatInput, ChatInputHandle } from "./components/ChatInput";
import { useAwakening } from "./hooks/useAwakening";
import { AvatarShockwave } from "./components/AvatarShockwave";
import WebGLShockwave from "./components/WebGLShockwave";
import { MessageBubble } from "./components/MessageBubble";
import { AwakenedBackground } from "./components/AwakenedBackground";
import { CommandPalette } from "./components/CommandPalette";
import { SettingsModal } from "./components/SettingsModal";
import { useDeepCompareMemo } from "./hooks/useDeepCompareMemo";
import { AppsModal } from "./components/AppsModal";
import { WelcomeModal } from "./components/WelcomeModal";
import { useSettings } from "./contexts/SettingsContext";
import { useAuth } from "./contexts/AuthContext";
import { SignInOverlay } from "./components/SignInOverlay";
import { useChat } from "./contexts/ChatContext";
import { InfinityLogo, HeaderInfinityLogo } from "./components/Logos";
import { TimelineItem } from "./components/TimelineItem";
import { format, isToday } from "date-fns";
import { TaskWidget } from "./features/tasks/components/TaskWidget";
import { AssistantOverlay } from "./components/AssistantOverlay";
import {
  Plus,
  MessageSquare,
  Settings,
  Trash2,
  PanelLeftClose,
  PanelLeftOpen,
  User as UserIcon,
  Sun,
  Moon,
  X,
  Image as ImageIcon,
  Palette,
  Sliders,
  MoreVertical,
  Pin,
  PinOff,
  Edit2,
  Check,
  Search,
  FileText,
  Download,
  Type,
  Volume2,
  Rocket,
  LogOut,
  LogIn,
  ArrowDown,
} from "lucide-react";

const EMPTY_ARRAY: any[] = [];
declare global {
  interface Window {
    aistudio?: {
      hasSelectedApiKey: () => Promise<boolean>;
      openSelectKey: () => Promise<void>;
    };
  }
}

export default function App() {
  const { isLoggedIn, isGuest } = useAuth();
  const [showSignInOverlay, setShowSignInOverlay] = useState(false);
  const [activeModal, setActiveModal] = useState<string | null>(null);
  const [isAssistantMode, setIsAssistantMode] = useState<boolean | null>(null);
  const [isAvatarActive, setIsAvatarActive] = useState(false);
  const [isBooting, setIsBooting] = useState(true);
  const [isConfirmingClear, setIsConfirmingClear] = useState(false);
  const [isSidebarOpen, setIsSidebarOpen] = useState(() =>
    typeof window !== "undefined" ? window.innerWidth >= 768 : false,
  );
  const [timelineSearchQuery, setTimelineSearchQuery] = useState("");
  const [showWelcome, setShowWelcome] = useState(() => {
    return typeof window !== "undefined"
      ? !localStorage.getItem("loki_hasSeenWelcome")
      : false;
  });
  const isSettingsOpen = activeModal === "settings";
  const isAppsOpen = activeModal === "apps";
  const isCommandPaletteOpen = activeModal === "commands";
  const openModal = useCallback((modalName: string) => {
    setActiveModal(modalName);
  }, []);
  const closeModal = useCallback(() => {
    setActiveModal(null);
  }, []);

  const {
    theme,
    resolvedTheme,
    setTheme,
    bgStyle,
    setBgStyle,
    commanderName,
    setCommanderName,
    avatarUrl,
    setAvatarUrl,
    modelMode,
    setModelMode,
    tone,
    setTone,
    isAwakened,
    setIsAwakened,
    systemInstruction,
    setSystemInstruction,
    temperature,
    setTemperature,
    topP,
    setTopP,
    topK,
    setTopK,
    enterToSend,
    setEnterToSend,
    bubbleStyle,
    setBubbleStyle,
    fontSize,
    setFontSize,
    fontStyle,
    setFontStyle,
    soundEnabled,
    setSoundEnabled,
    messageAnimation,
    setMessageAnimation,
    autoScroll,
    setAutoScroll,
    typingSpeed,
    setTypingSpeed,
    showAvatars,
    setShowAvatars,
    responseLength,
    setResponseLength,
    accentColor,
    setAccentColor,
    messageDensity,
    setMessageDensity,
    thinkingMode,
    setThinkingMode,
    searchGrounding,
    setSearchGrounding,
    imageSize,
    setImageSize,
    liveAudioEnabled,
    setLiveAudioEnabled,
    animationSpeed,
    setAnimationSpeed,
    borderRadius,
    setBorderRadius,
    textReveal,
    setTextReveal,
    appWidth,
    setAppWidth,
    glowIntensity,
    setGlowIntensity,
    effectInputBox,
    effectMessageBubbles,
    effectSidebar,
    effectBackground,
    effectAvatar,
    sidebarPosition,
    chatAlignment,
    blurIntensity,
    timestampFormat,
    soundTheme,
    codeTheme,
    avatarShape,
    messageShadow,
    resetSettings,
  } = useSettings();

  const { awakening, triggerAwakening: originalTriggerAwakening, handleAwakeningResponse } = useAwakening(
    isAwakened,
    setIsAwakened,
  );

  const triggerAwakening = useCallback((e: React.MouseEvent) => {
    if (!isLoggedIn && !isGuest) {
      setShowSignInOverlay(true);
      return;
    }
    originalTriggerAwakening(e);
  }, [isLoggedIn, isGuest, originalTriggerAwakening]);

  const {
    sessions,
    currentSessionId,
    isLoading,
    createNewSession,
    deleteSession,
    deleteMessage,
    clearAllSessions,
    clearSessionMessages,
    setCurrentSessionId,
    sendMessage,
    regenerateMessage,
    stopGeneration,
    togglePinSession,
    renameSession,
    setSessionModelMode,
    saveSessionDraft,
  } = useChat();

  const messagesEndRef = useRef<HTMLDivElement>(null);
  const scrollContainerRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<ChatInputHandle>(null);

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key === "k") {
        e.preventDefault();
        if (isCommandPaletteOpen) {
          closeModal();
        } else {
          openModal("commands");
        }
      }
      if ((e.metaKey || e.ctrlKey) && e.key === "n") {
        e.preventDefault();
        createNewSession(modelMode);
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [
    createNewSession,
    isCommandPaletteOpen,
    openModal,
    closeModal,
    modelMode,
  ]);

  const [showSkip, setShowSkip] = useState(false);
  const [showScrollToBottom, setShowScrollToBottom] = useState(false);


  useEffect(() => {
    const checkAssistantMode = async () => {
      // Check URL search params
      const params = new URLSearchParams(window.location.search);
      if (params.get("assistant") === "true" || params.get("source") === "assistant") {
        setIsAssistantMode(true);
        setIsBooting(false);
        return;
      }

      setIsAssistantMode(false);
    };
    checkAssistantMode();
  }, []);

  useEffect(() => {
    const urlParams = new URLSearchParams(window.location.search);
    const hasQuickAction = Boolean(
      urlParams.get("action") ||
      urlParams.get("command") ||
      urlParams.get("share") === "true"
    );

    if (hasQuickAction) {
      setIsBooting(false);
      return;
    }

    const timer = setTimeout(() => {
      setIsBooting(false);
      if (window.AndroidNative) {
        window.AndroidNative.showToast("Loki X Prime is running native!");
      }
    }, 4000);

    const skipTimer = setTimeout(() => {
      setShowSkip(true);
    }, 1500);

    return () => {
      clearTimeout(timer);
      clearTimeout(skipTimer);
    };
  }, []);

  // Handle PWA/TWA/Android widget shortcuts, deep links, and share target
  useEffect(() => {
    const urlParams = new URLSearchParams(window.location.search);
    let shouldCleanUrl = false;

    if (urlParams.get("settings") === "true") {
      openModal("settings");
      shouldCleanUrl = true;
    }

    const action = urlParams.get("action");
    if (action) {
      shouldCleanUrl = true;
      setTimeout(() => {
        if (action === "voice") {
          inputRef.current?.openVoiceLive?.();
        } else if (action === "image") {
          inputRef.current?.setImageMode?.(true);
          inputRef.current?.focus();
        } else if (action === "ask") {
          inputRef.current?.focus();
        }
        window.AndroidNative?.hapticTap?.();
      }, 150);
    }

    const command = urlParams.get("command");
    if (command) {
      shouldCleanUrl = true;
      setTimeout(() => {
        inputRef.current?.setInput(command);
        inputRef.current?.focus();
      }, 150);
    }

    const shareText = urlParams.get("text");
    const shareUrl = urlParams.get("url");
    if (shareText || shareUrl) {
      const initialMessage = [shareText, shareUrl].filter(Boolean).join("\n");
      shouldCleanUrl = true;
      setTimeout(() => {
        if (initialMessage && inputRef.current) {
          inputRef.current.setInput(initialMessage);
          inputRef.current.focus();
        }
      }, 150);
    }

    if (shouldCleanUrl) {
      window.history.replaceState({}, document.title, window.location.pathname);
    }
  }, [openModal]);

  useEffect(() => {
    // Auto-close sidebar on mobile initially
    if (window.innerWidth < 768) {
      setIsSidebarOpen(false);
    }
  }, []);

  const currentSession = sessions.find((s) => s.id === currentSessionId);

  // ⚡ BOLT OPTIMIZATION:
  // Dexie's useLiveQuery creates new array references for draftAttachments on every DB update.
  // We use useDeepCompareMemo to stabilize the reference before passing it to the heavily
  // memoized ChatInput, preventing expensive O(N) child re-renders during text streaming.
  const memoizedDraftAttachments = useDeepCompareMemo(() => {
    return currentSession?.draftAttachments || EMPTY_ARRAY;
  }, [currentSession?.draftAttachments]);

  // Search and sort timelines
  const sortedAndFilteredSessions = React.useMemo(() => {
    let result = [...sessions];

    // ⚡ Bolt: Trim and lowercase search query ONCE outside the filter loop
    // to avoid O(N) string allocations during search.
    const trimmedQuery = timelineSearchQuery.trim();
    if (trimmedQuery) {
      const lowerQuery = trimmedQuery.toLowerCase();
      result = result.filter((s) => s.title.toLowerCase().includes(lowerQuery));
    }

    // Sort by pinned status first
    result.sort((a, b) => {
      if (a.isPinned && !b.isPinned) return -1;
      if (!a.isPinned && b.isPinned) return 1;
      return 0; // Maintain recent updatedAt order from DB
    });

    return result;
  }, [sessions, timelineSearchQuery]);

  // Scroll to bottom when messages change
  useEffect(() => {
    if (autoScroll) {
      messagesEndRef.current?.scrollIntoView({
        behavior: "auto",
        block: "end",
      });
    }
  }, [currentSession?.messages.length, currentSessionId, autoScroll]);

  // Use IntersectionObserver to toggle scroll-to-bottom button
  useEffect(() => {
    const target = messagesEndRef.current;
    if (!target) return;

    const observer = new IntersectionObserver(
      (entries) => {
        const entry = entries[0];
        // Show scroll-to-bottom if the end ref is not intersecting
        setShowScrollToBottom(!entry.isIntersecting);
      },
      {
        root: scrollContainerRef.current,
        threshold: 0,
      }
    );

    observer.observe(target);

    return () => {
      observer.unobserve(target);
      observer.disconnect();
    };
  }, [currentSession?.messages.length, currentSessionId]);

  const handleSetModelMode = useCallback((mode: string) => {
    setModelMode(mode as any);
    if (currentSessionId) {
      setSessionModelMode(currentSessionId, mode);
    }
  }, [currentSessionId, setModelMode, setSessionModelMode]);

  const handleSendMessage = useCallback(
    async (
      text: string,
      isImageMode?: boolean,
      audioUrl?: boolean | string,
      attachments?: { data: string; mimeType: string }[],
    ) => {
      if (!isLoggedIn && !isGuest) {
        setShowSignInOverlay(true);
        return;
      }

      await sendMessage(
        text,
        isImageMode,
        typeof audioUrl === "string" ? audioUrl : undefined,
        attachments,
      );
      if (window.innerWidth >= 768) {
        setTimeout(() => {
          inputRef.current?.focus();
        }, 10);
      }
    },
    [sendMessage, isLoggedIn, isGuest],
  );

  const handleDeleteSession = useCallback(
    (e: React.MouseEvent, id: string) => {
      e.preventDefault();
      e.stopPropagation();
      deleteSession(id);
    },
    [deleteSession],
  );

  const handleExportChat = () => {
    if (!currentSession || currentSession.messages.length === 0) return;
    const dataStr =
      "data:text/json;charset=utf-8," +
      encodeURIComponent(JSON.stringify(currentSession.messages, null, 2));
    const downloadAnchorNode = document.createElement("a");
    downloadAnchorNode.setAttribute("href", dataStr);
    downloadAnchorNode.setAttribute(
      "download",
      `loki_chat_export_${new Date().toISOString().split("T")[0]}.json`,
    );
    document.body.appendChild(downloadAnchorNode);
    downloadAnchorNode.click();
    downloadAnchorNode.remove();
  };

  const handleCreateNewSession = useCallback(() => {
    createNewSession(modelMode);
    if (window.innerWidth < 768) {
      setIsSidebarOpen(false);
    }
  }, [createNewSession, modelMode]);

  const handleSessionClick = useCallback(
    (id: string) => {
      setCurrentSessionId(id);
      if (window.innerWidth < 768) {
        setIsSidebarOpen(false);
      }
    },
    [setCurrentSessionId, setIsSidebarOpen],
  );

  const formatDate = useCallback((date: Date) => {
    if (isToday(date)) {
      return format(date, "HH:mm");
    }
    return format(date, "MMM d, HH:mm");
  }, []);

  const toggleTheme = () => setTheme(theme === "dark" ? "light" : "dark");

   const onEditMessageAction = useCallback((text: string) => {
    if (inputRef.current) {
      inputRef.current.setInput(text);
      inputRef.current.focus();
    }
  }, []);

  const handleDeleteMessage = useCallback((id: string) => {
    if (currentSessionId) {
      deleteMessage(currentSessionId, id);
    }
  }, [currentSessionId, deleteMessage]);

  const rowVirtualizer = useVirtualizer({
    count: currentSession?.messages.length || 0,
    getScrollElement: () => scrollContainerRef.current,
    estimateSize: () => 100, // Reasonable fallback, will adjust dynamically
  });

  const renderedMessages = (
    <div
      style={{
        height: `${rowVirtualizer.getTotalSize()}px`,
        width: '100%',
        position: 'relative',
      }}
    >
      {rowVirtualizer.getVirtualItems().map((virtualRow) => {
        const message = currentSession?.messages[virtualRow.index];
        if (!message) return null;

        return (
          <div
            key={virtualRow.key}
            data-index={virtualRow.index}
            ref={rowVirtualizer.measureElement}
            style={{
              position: 'absolute',
              top: 0,
              left: 0,
              width: '100%',
              transform: `translateY(${virtualRow.start}px)`,
            }}
          >
            <MessageBubble
              message={message}
              commanderName={commanderName}
              avatarUrl={avatarUrl}
              onEdit={message.role === "user" ? onEditMessageAction : undefined}
              onDelete={handleDeleteMessage}
              onRegenerate={
                message.role === "model" && currentSessionId
                  ? () => regenerateMessage(currentSessionId, message.id)
                  : undefined
              }
              formatDate={formatDate}
              bubbleStyle={bubbleStyle}
              fontSize={fontSize}
              messageAnimation={messageAnimation}
              textReveal={textReveal}
              animationSpeed={animationSpeed}
              accentColor={accentColor}
              messageDensity={messageDensity}
              showAvatars={showAvatars}
              isAwakened={isAwakened || effectMessageBubbles}
              chatAlignment={chatAlignment}
              blurIntensity={blurIntensity}
              timestampFormat={timestampFormat}
              codeTheme={codeTheme}
              avatarShape={avatarShape}
              messageShadow={messageShadow}
              resolvedTheme={resolvedTheme}
            />
          </div>
        );
      })}
    </div>
  );

  if (isBooting) {
    return (
      <div
        className={`fixed inset-0 w-full h-full z-[9999] flex flex-col justify-between items-center transition-opacity duration-700 pb-12 pt-24 ${resolvedTheme === "light" ? "bg-[#ffffff]" : "bg-[#08080c]"}`}
        style={{
          paddingTop:
            "calc(5rem + var(--android-safe-top, env(safe-area-inset-top, 0px)))",
          paddingBottom:
            "calc(2.5rem + var(--android-safe-bottom, env(safe-area-inset-bottom, 0px)))",
        }}
      >
        <div className="flex flex-col items-center justify-center gap-8 w-full max-w-[300px] my-auto mx-auto">
          <div className="w-full max-w-[240px] aspect-[2/1] relative flex justify-center items-center">
            <InfinityLogo />
          </div>
          <div className="w-full h-[2px] bg-white/5 overflow-hidden rounded-sm">
            <div className="h-full bg-white animate-[fill-progress_1.5s_ease-in-out_forwards]" />
          </div>
          <p className="text-[#6b6b80] tracking-[6px] text-sm animate-[pulse-text_1.5s_infinite] font-montserrat font-bold uppercase">
            INITIALIZING SYSTEM
          </p>
        </div>
        <div className="mt-auto mb-8">
          <h1
            className="text-2xl sm:text-3xl font-black tracking-[0.3em] font-montserrat uppercase animate-[rgb-text_4s_linear_infinite] drop-shadow-[0_0_15px_rgba(0,242,255,0.8)]"
            style={{
              backgroundImage:
                "linear-gradient(to right, #ff0000, #ff7f00, #ffff00, #00ff00, #00f0ff, #bd00ff, #ff00ff, #ff0000)",
              backgroundSize: "200% auto",
              color: "white",
              WebkitTextFillColor: "transparent",
              WebkitBackgroundClip: "text",
              backgroundClip: "text",
            }}
          >
            LOKI X PRIME
          </h1>
        </div>
      </div>
    );
  }

  const fontClass =
    fontStyle === "sans"
      ? "font-sans"
      : fontStyle === "serif"
        ? "font-serif"
        : "font-mono";

  const radiusVar =
    borderRadius === "sharp"
      ? "0px"
      : borderRadius === "pill"
        ? "9999px"
        : "16px";

  const appWidthClass =
    appWidth === "narrow"
      ? "max-w-2xl"
      : appWidth === "wide"
        ? "max-w-6xl"
        : "max-w-4xl";
  const glowOpacity =
    glowIntensity === "low" ? "0.2" : glowIntensity === "high" ? "0.8" : "0.5";

  if (isAssistantMode === null) {
    // Render an invisible layer while we check if it's assistant mode
    // to prevent the entire main app from flashing into view briefly
    return <div style={{ backgroundColor: 'transparent', width: '100%', height: '100%' }} />;
  }

  if (isAssistantMode) {
    if (typeof document !== "undefined") {
      document.documentElement.style.background = "transparent";
      document.body.style.background = "transparent";
    }
    return (
      <div className={`app-wrapper ${theme} ${fontClass}`} style={{ background: "transparent" }}>
        <AssistantOverlay
          onClose={() => {
            if (window.AndroidNative?.closeAssistant) {
              window.AndroidNative.closeAssistant();
            } else {
              setIsAssistantMode(false);
            }
          }}
          onExpand={() => {
            if (window.AndroidNative?.openFullApp) {
              window.AndroidNative.openFullApp();
            } else {
              setIsAssistantMode(false);
            }
          }}
        />
      </div>
    );
  }

  return (
    <motion.div
      initial={{ opacity: 0, scale: 0.95 }}
      animate={{ opacity: 1, scale: 1 }}
      transition={{
        duration: 0.6,
        ease: [0.25, 1, 0.5, 1], // Custom sleek easing
        opacity: { duration: 0.8 }
      }}
      className={`app-wrapper ${theme} ${isAwakened ? "awakened-mode" : ""} ${fontClass}`}
    >
      <CommandPalette
        isOpen={isCommandPaletteOpen}
        onClose={closeModal}
        onOpenSettings={() => openModal("settings")}
        onOpenImageMode={() => {
          inputRef.current?.setImageMode?.(true);
          inputRef.current?.focus();
        }}
        onOpenVoice={() => inputRef.current?.openVoiceLive?.()}
      />
      <NetworkStatusIndicator />
      {/* 1. Background Layer (Fixed, never moves) */}
      <AwakenedBackground
        isAwakened={isAwakened || effectBackground}
        bgStyle={bgStyle}
        theme={resolvedTheme}
      />

      {/* 2. Awakening Overlays */}
      {awakening && (
        <div
          className="fixed inset-0 z-[100000] pointer-events-none flex justify-center items-center"
          style={{
            paddingTop: "var(--android-safe-top, env(safe-area-inset-top, 0px))",
            paddingBottom: "var(--android-safe-bottom, env(safe-area-inset-bottom, 0px))",
          }}
        >
          {/* Shockwave rendered strictly behind the avatar container */}
          {awakening.phase === "shockwave" && <WebGLShockwave />}

          <div
            className={`avatar-awakening flex justify-center items-center ${awakening.phase === "moving-out" ? "avatar-moving-out" : "avatar-moving-in"}`}
            style={
              {
                "--start-x": `${awakening.startX}px`,
                "--start-y": `${awakening.startY}px`,
                width: awakening.width,
                height: awakening.height,
                zIndex: 999,
              } as any
            }
          >
            <div className="absolute -inset-[2px] sm:-inset-[3px] rounded-full z-[1] opacity-100 animate-spin-aura bg-cyan-500/50 shadow-[0_0_15px_rgba(0,242,255,0.5)]"></div>
            <img
              src={
                "/Picsart-26-02-28-11-29-26-443.jpg"
              }
              className="absolute inset-0 w-full h-full rounded-full object-cover z-[2] border-2 border-white dark:border-[#08080c]"
              alt="Commander"
            />
          </div>
        </div>
      )}

      {/* Apps Modal */}
      <AppsModal
        isOpen={isAppsOpen}
        onClose={closeModal}
        commanderName={commanderName}
      />

      {/* Settings Modal - Full Screen Refined */}
      <SettingsModal
        isOpen={isSettingsOpen}
        onClose={closeModal}
        onExportChat={handleExportChat}
        onClearAllChats={clearAllSessions}
      />

      {/* Welcome Modal for First-time Users */}
      <WelcomeModal
        isOpen={showWelcome}
        onClose={() => setShowWelcome(false)}
      />

      {/* 3. Main Content Layer (Flex Row/Column) */}
      <div
        className={`flex-1 flex min-h-0 z-10 relative ${isSidebarOpen ? (sidebarPosition === "right" ? "md:pr-72" : "md:pl-72") : ""} ${sidebarPosition === "right" ? "flex-row-reverse" : "flex-row"} transition-all duration-300`}
      >
        {/* Sidebar Overlay for Mobile */}
        <AnimatePresence>
          {isSidebarOpen && (
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.2 }}
              className="fixed inset-0 bg-slate-900/85 dark:bg-black/85 z-40 md:hidden gpu-accelerate"
              onClick={() => setIsSidebarOpen(false)}
            />
          )}
        </AnimatePresence>

        {/* Sidebar */}
        <motion.div
          initial={false}
          animate={{
            x: isSidebarOpen
              ? 0
              : sidebarPosition === "right"
                ? "100%"
                : "-100%",
          }}
          transition={{
            type: "spring",
            damping: 30,
            stiffness: 400,
            mass: 0.8,
          }}
          className={`fixed inset-y-0 ${sidebarPosition === "right" ? "right-0 border-l" : "left-0 border-r"} z-50 w-72 bg-[#f8fafc] dark:bg-[#0a0a0a] shadow-2xl border-y-0 border-slate-200/30 dark:border-white/5 flex flex-col transform-gpu gpu-accelerate`}
        >
          <div
            className="p-4 flex items-center justify-between border-b border-slate-200/50 dark:border-white/5 shrink-0"
            style={{
              paddingTop:
                "calc(0.9rem + var(--android-safe-top, env(safe-area-inset-top, 0px)))",
            }}
          >
            <div
              className={`flex items-center gap-2 font-montserrat font-bold ${isAwakened && theme === "light" ? "text-slate-900" : "text-slate-900 dark:text-white"}`}
            >
              <span className="text-cyan-600 dark:text-[#00f2ff]">TIME</span>{" "}
              LINES
            </div>
            <button
              onClick={() => setIsSidebarOpen(false)}
              aria-label="Close Sidebar"
              className={`p-2 rounded-lg transition-colors ${isAwakened && theme === "light" ? "hover:bg-slate-200 text-slate-600" : "hover:bg-slate-200 dark:hover:bg-white/10 text-slate-600 dark:text-white"}`}
            >
              <PanelLeftClose className="w-5 h-5" />
            </button>
          </div>

          <div className="px-4 py-4">
            <motion.button
              whileTap={{ scale: 0.97 }}
              whileHover={{ filter: "brightness(1.2)" }}
              type="button"
              onClick={handleCreateNewSession}
              className="w-full flex items-center justify-center gap-3 bg-gradient-to-r from-cyan-600 to-blue-600 hover:from-cyan-500 hover:to-blue-500 text-white px-4 py-3 rounded-lg transition-all shadow-[0_0_15px_rgba(0,242,255,0.2)] hover:shadow-[0_0_25px_rgba(0,242,255,0.4)] font-bold text-xs border border-white/20 uppercase tracking-widest gpu-accelerate"
            >
              <Plus className="w-4 h-4" />
              NEW AWAKENING
            </motion.button>
          </div>

          <div
            className="flex-1 overflow-y-auto px-3 py-2 space-y-1 loki-scroll touch-pan-y transform-gpu overscroll-contain"
            style={{
              WebkitOverflowScrolling: "touch",
              transform: "translateZ(0)",
              willChange: "transform",
              paddingBottom:
                "calc(0.5rem + var(--android-safe-bottom, env(safe-area-inset-bottom, 0px)))",
            }}
          >
            <div className="text-[0.65rem] font-bold text-slate-500 dark:text-[#6b6b80] uppercase tracking-[0.3em] mb-3 px-4 mt-2">
              Recent Timelines
            </div>

            <div className="px-3 mb-3 relative">
              <Search className="absolute left-6 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-slate-400 dark:text-slate-500" />
              <input
                aria-label="Search timelines"
                type="text"
                placeholder="Search timelines..."
                value={timelineSearchQuery}
                onChange={(e) => setTimelineSearchQuery(e.target.value)}
                className={`w-full pl-9 pr-3 py-2 text-xs rounded-lg transition-all border outline-none
                  ${
                    isAwakened || effectSidebar
                      ? "bg-black/20 border-white/10 text-white placeholder-slate-400 focus:border-cyan-500/50 focus:bg-black/40"
                      : "bg-white/50 dark:bg-black/20 border-slate-200 dark:border-white/5 text-slate-700 dark:text-slate-300 placeholder-slate-400 focus:border-cyan-500/30 focus:bg-white dark:focus:bg-black/40 shadow-sm"
                  }
                `}
              />
            </div>

            {(!isLoggedIn && !isGuest) ? (
              <motion.div
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                className="text-center text-slate-500 dark:text-[#6b6b80] text-sm py-12 px-6 font-medium"
              >
                <p className="mb-4">Please sign in to the app</p>
                <button
                  onClick={() => setShowSignInOverlay(true)}
                  className="px-4 py-2 bg-gradient-to-r from-cyan-500 to-blue-600 text-white font-bold rounded-lg shadow-md hover:shadow-lg transition-all"
                >
                  Sign In
                </button>
              </motion.div>
            ) : (
              <>
                <AnimatePresence>
                  {sortedAndFilteredSessions.map((session, index) => (
                    <TimelineItem
                      key={session.id}
                      session={session}
                      index={index}
                      isActive={currentSessionId === session.id}
                      isAwakened={isAwakened}
                      effectSidebar={effectSidebar}
                      onClick={handleSessionClick}
                      onDelete={handleDeleteSession}
                      onPin={togglePinSession}
                      onRename={renameSession}
                    />
                  ))}
                </AnimatePresence>
                {sortedAndFilteredSessions.length === 0 && (
                  <motion.div
                    initial={{ opacity: 0 }}
                    animate={{ opacity: 1 }}
                    className="text-center text-slate-500 dark:text-[#6b6b80] text-sm py-12 px-6 font-medium"
                  >
                    {sessions.length === 0
                      ? "No timelines yet. Initiate an awakening."
                      : "No matching timelines found."}
                  </motion.div>
                )}
              </>
            )}
          </div>

          <div
            className="p-4 border-t border-slate-200/50 dark:border-white/5 space-y-2 mt-auto"
            style={{
              paddingBottom:
                "calc(0.9rem + var(--android-safe-bottom, env(safe-area-inset-bottom, 0px)))",
            }}
          >
            {sessions.length > 0 && (
              isConfirmingClear ? (
                <div className="flex items-center gap-2">
                  <button
                    onClick={() => {
                      clearAllSessions();
                      setIsConfirmingClear(false);
                    }}
                    className="tactile-btn flex-1 px-3 py-2 text-xs font-bold rounded-lg bg-rose-600 text-white hover:bg-rose-500"
                  >
                    CONFIRM CLEAR
                  </button>
                  <button
                    onClick={() => setIsConfirmingClear(false)}
                    className="tactile-btn px-3 py-2 text-xs font-bold rounded-lg bg-slate-200 dark:bg-white/10 text-slate-700 dark:text-slate-200"
                  >
                    Cancel
                  </button>
                </div>
              ) : (
                <motion.button
                  whileTap={{ scale: 0.97 }}
                  whileHover={{ filter: "brightness(1.1)" }}
                  onClick={() => setIsConfirmingClear(true)}
                  className="flex items-center gap-3 w-full px-4 py-2.5 text-xs font-bold text-rose-500 hover:text-rose-600 dark:hover:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-500/10 rounded-lg transition-all border border-transparent"
                >
                  <Trash2 className="w-4 h-4" />
                  CLEAR ALL TIMELINES
                </motion.button>
              )
            )}
            <motion.button
              whileTap={{ scale: 0.97 }}
              whileHover={{ filter: "brightness(1.2)" }}
              onClick={() => openModal("apps")}
              className="flex items-center gap-3 w-full px-4 py-2.5 text-xs font-bold text-slate-600 dark:text-[#888] hover:text-cyan-600 dark:hover:text-cyan-400 hover:bg-white/50 dark:hover:bg-white/5 rounded-lg transition-all border border-transparent hover:border-slate-200/50 dark:hover:border-white/5"
            >
              <Rocket className="w-4 h-4" />
              TRY OUR APPS
            </motion.button>
            <motion.button
              whileTap={{ scale: 0.97 }}
              whileHover={{ filter: "brightness(1.2)" }}
              onClick={() => openModal("settings")}
              className="flex items-center gap-3 w-full px-4 py-2.5 text-xs font-bold text-slate-600 dark:text-[#888] hover:text-slate-900 dark:hover:text-white hover:bg-white/50 dark:hover:bg-white/5 rounded-lg transition-all border border-transparent hover:border-slate-200/50 dark:hover:border-white/5"
            >
              <Settings className="w-4 h-4" />
              SYSTEM SETTINGS
            </motion.button>
          </div>
        </motion.div>

        {/* Main Content */}
        <div
          className={`flex-1 flex flex-col min-w-0 relative h-full ${isAwakened ? "awakened-mode" : ""} ${isAwakened && resolvedTheme === "dark" ? "dark" : ""}`}
        >
          {/* Header */}
          <header
            className={`absolute top-0 left-0 right-0 flex items-center justify-between px-3 sm:px-8 border-b border-slate-200/80 dark:border-white/[0.08] backdrop-blur-xl premium-shadow z-30 shrink-0 ${resolvedTheme === "light" ? (isAwakened ? "bg-white/90" : "bg-white/85") : "bg-[#08080c]/88 text-white"}`}
            style={{
              paddingTop: "var(--android-safe-top, env(safe-area-inset-top, 0px))",
              height:
                "calc(var(--header-height, 3.75rem) + var(--android-safe-top, env(safe-area-inset-top, 0px)))",
            }}
          >
            <div className="flex items-center gap-2 sm:gap-4 flex-1">
              {!isSidebarOpen && (
                <button
                  onClick={() => setIsSidebarOpen(true)}
                  aria-label="Open Sidebar"
                  className="tactile-btn p-2 sm:p-2.5 hover:bg-slate-200/80 dark:hover:bg-white/10 rounded-xl text-slate-600 dark:text-white"
                >
                  <PanelLeftOpen className="w-5 h-5 sm:w-6 sm:h-6" />
                </button>
              )}
            </div>

            <div className="flex items-center justify-center shrink-0">
              {isLoading &&
              currentSession?.messages[currentSession.messages.length - 1]
                ?.role === "model" &&
              currentSession?.messages[currentSession.messages.length - 2]
                ?.isImage ? (
                <div className="flex flex-col items-center justify-center animate-in fade-in zoom-in duration-500">
                  <div className="flex items-center gap-2 sm:gap-3 font-montserrat font-bold text-base sm:text-xl tracking-[1px] sm:tracking-[4px] text-cyan-400 drop-shadow-[0_0_10px_rgba(0,242,255,0.8)]">
                    <div className="w-6 h-3 sm:w-10 sm:h-5">
                      <HeaderInfinityLogo />
                    </div>
                    <span className="animate-pulse">GENERATING</span>
                    <span className="flex gap-1">
                      <span
                        className="w-1 h-1 sm:w-1.5 sm:h-1.5 bg-cyan-400 rounded-full animate-bounce"
                        style={{ animationDelay: "0ms" }}
                      ></span>
                      <span
                        className="w-1 h-1 sm:w-1.5 sm:h-1.5 bg-cyan-400 rounded-full animate-bounce"
                        style={{ animationDelay: "150ms" }}
                      ></span>
                      <span
                        className="w-1 h-1 sm:w-1.5 sm:h-1.5 bg-cyan-400 rounded-full animate-bounce"
                        style={{ animationDelay: "300ms" }}
                      ></span>
                    </span>
                  </div>
                </div>
              ) : (
                <h1 className="flex items-center gap-2 sm:gap-4 font-montserrat font-bold text-lg sm:text-2xl tracking-[1px] sm:tracking-[4px] text-slate-900 dark:text-[#e0e0e0]">
                  <span>LOKI</span>
                  <div className="w-8 h-4 sm:w-14 sm:h-8">
                    <HeaderInfinityLogo />
                  </div>
                  <span className="text-[0.55rem] sm:text-[0.75rem] tracking-[1px] sm:tracking-[3px] font-black px-1.5 py-0.5 sm:px-3 sm:py-1.5 rounded-lg border border-cyan-500/50 dark:border-[#00f2ff]/50 text-cyan-600 dark:text-[#00f2ff] shadow-[0_0_12px_rgba(0,242,255,0.3)] dark:shadow-[0_0_20px_rgba(0,242,255,0.4)] bg-cyan-500/10">
                    PRIME
                  </span>
                </h1>
              )}
            </div>

            <div className="flex items-center justify-end gap-2 sm:gap-6 flex-1">
              {(isLoggedIn || isGuest) ? (
                <div
                  className={`relative w-10 h-10 sm:w-12 sm:h-12 rounded-full cursor-pointer flex justify-center items-center hover:scale-110 transition-transform ${awakening ? "opacity-0" : "opacity-100"}`}
                  title={commanderName}
                  onClick={triggerAwakening}
                  onMouseDown={() => setIsAvatarActive(true)}
                  onMouseUp={() => setIsAvatarActive(false)}
                  onMouseLeave={() => setIsAvatarActive(false)}
                  onTouchStart={() => setIsAvatarActive(true)}
                  onTouchEnd={() => setIsAvatarActive(false)}
                >
                  <AvatarShockwave isActive={isAvatarActive} />
                  {(isAwakened || effectAvatar) && (
                    <div
                      className="absolute -inset-[2px] sm:-inset-[3px] rounded-full z-[1] opacity-100 animate-spin-aura"
                      style={{
                        background:
                          "conic-gradient(from 0deg, #ff0000, #ff7f00, #ffff00, #00ff00, #00f0ff, #bd00ff, #ff00ff, #ff0000)",
                        boxShadow: "0 0 15px rgba(255, 255, 255, 0.3)",
                      }}
                    ></div>
                  )}
                  <div className="w-full h-full rounded-full overflow-hidden z-[2] border-2 border-white dark:border-[#08080c] relative">
                    <img
                      src="/Picsart-26-02-28-11-29-26-443.jpg"
                      className="w-full h-full object-cover"
                      alt="Commander"
                    />
                  </div>
                </div>
              ) : (
                <button
                  onClick={() => setShowSignInOverlay(true)}
                  className="tactile-btn px-4 py-2 bg-gradient-to-r from-cyan-500 to-blue-600 text-white text-sm font-bold rounded-xl shadow-[0_0_15px_rgba(0,242,255,0.35)] hover:shadow-[0_0_24px_rgba(0,242,255,0.55)]"
                >
                  Sign Up
                </button>
              )}
            </div>
          </header>

          {/* Chat Area - Scrollable */}
          <div
            ref={scrollContainerRef}
            className="flex-1 overflow-x-hidden overflow-y-auto overscroll-contain loki-scroll relative w-full transform-gpu"
            style={{
              WebkitOverflowScrolling: "touch",
              transform: "translateZ(0)",
              willChange: "transform",
            }}
          >
            {/* Inner spacer for floating header */}
            <div
              style={{
                height:
                  "calc(var(--header-height, 3.75rem) + 10px + var(--android-safe-top, env(safe-area-inset-top, 0px)))",
                width: "100%",
                flexShrink: 0,
              }}
            ></div>

            <div
              className={`w-full ${appWidthClass} mx-auto px-3 sm:px-6 min-h-full flex flex-col ${!currentSession || currentSession.messages.length === 0 ? "justify-center items-center pb-36 sm:pb-40" : "pt-4 space-y-6 sm:space-y-8"}`}
              style={
                !currentSession || currentSession.messages.length === 0
                  ? {
                      minHeight:
                        "calc(100% - (var(--header-height, 3.75rem) + 10px + var(--android-safe-top, env(safe-area-inset-top, 0px))))",
                    }
                  : {}
              }
            >
              {!currentSession || currentSession.messages.length === 0 ? (
                <motion.div
                  initial={{ opacity: 0, y: 24 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ duration: 0.55, ease: [0.16, 1, 0.3, 1] }}
                  className="flex flex-col items-center justify-center text-center gap-6 sm:gap-7 w-full max-w-2xl mx-auto py-4 select-none"
                >
                  <div
                    className={`relative flex justify-center items-center transition-all duration-700 ${isAwakened ? "w-full max-w-[360px] sm:max-w-[520px] aspect-[2/1]" : "w-full max-w-[160px] sm:max-w-[220px] aspect-[2/1]"}`}
                  >
                    {isAwakened ? (
                      <div className="relative w-full h-full awakened-logo-container flex items-center justify-center">
                        <div className="absolute inset-0 awakened-logo-aura"></div>
                        <div className="absolute inset-0 awakened-logo-shine"></div>
                        <img
                          src="/Picsart_26-03-05_20-52-27-601.png"
                          alt="Loki Prime Logo"
                          className="w-full h-full object-contain relative z-10 awakened-logo-image"
                        />
                      </div>
                    ) : (
                      <InfinityLogo />
                    )}
                  </div>

                  <div className="relative space-y-1.5 px-2">
                    <p
                      className={`text-slate-500 dark:text-[#7c8299] tracking-[3px] sm:tracking-[6px] text-[0.62rem] sm:text-[0.7rem] font-montserrat font-bold uppercase transition-all duration-700 ${isAwakened ? (resolvedTheme === "light" ? "text-cyan-600 animate-pulse" : "text-cyan-300 animate-pulse") : ""}`}
                      style={
                        isAwakened
                          ? { textShadow: "0 0 15px rgba(0,242,255,0.6)" }
                          : {}
                      }
                    >
                      {isAwakened
                        ? "SYSTEM AWAKENED. AWAITING INPUT."
                        : `WELCOME BACK, ${commanderName.toUpperCase()}.`}
                    </p>
                    <h2 className="text-xl sm:text-3xl font-bold tracking-tight text-slate-900 dark:text-white">
                      What should we create today?
                    </h2>
                  </div>

                  {/* Quick-Start Action Cards */}
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 sm:gap-3 w-full px-1">
                    {[
                      {
                        label: "Code & UI",
                        hint: "Build fast",
                        icon: Rocket,
                        accent: "text-cyan-500 bg-cyan-500/12 border-cyan-500/20",
                        onClick: () => {
                          inputRef.current?.setInput("Build a modern responsive UI for ");
                          inputRef.current?.focus();
                          window.AndroidNative?.hapticTap?.();
                        },
                      },
                      {
                        label: "Image Studio",
                        hint: "Create visuals",
                        icon: ImageIcon,
                        accent: "text-purple-500 bg-purple-500/12 border-purple-500/20",
                        onClick: () => {
                          inputRef.current?.setImageMode?.(true);
                          inputRef.current?.focus();
                          window.AndroidNative?.hapticTap?.();
                        },
                      },
                      {
                        label: "Live Voice",
                        hint: "Talk naturally",
                        icon: Volume2,
                        accent: "text-emerald-500 bg-emerald-500/12 border-emerald-500/20",
                        onClick: () => {
                          inputRef.current?.openVoiceLive?.();
                          window.AndroidNative?.hapticTap?.();
                        },
                      },
                      {
                        label: "Brainstorm",
                        hint: "Fresh ideas",
                        icon: Palette,
                        accent: "text-amber-500 bg-amber-500/12 border-amber-500/20",
                        onClick: () => {
                          inputRef.current?.setInput("Give me 5 creative ideas for ");
                          inputRef.current?.focus();
                          window.AndroidNative?.hapticTap?.();
                        },
                      },
                    ].map((card) => (
                      <button
                        key={card.label}
                        type="button"
                        onClick={card.onClick}
                        className="tactile-btn group flex flex-col items-start gap-2.5 p-3.5 rounded-2xl text-left bg-white/80 dark:bg-white/[0.04] hover:bg-white dark:hover:bg-white/[0.08] border border-slate-200/80 dark:border-white/[0.08] hover:border-cyan-500/35 shadow-sm hover:shadow-md transition-all"
                      >
                        <div className={`w-8 h-8 rounded-xl border flex items-center justify-center ${card.accent}`}>
                          <card.icon className="w-4 h-4" />
                        </div>
                        <div className="space-y-0.5">
                          <div className="text-xs sm:text-[13px] font-semibold text-slate-900 dark:text-white leading-tight">
                            {card.label}
                          </div>
                          <div className="text-[10px] sm:text-[11px] text-slate-500 dark:text-slate-400">
                            {card.hint}
                          </div>
                        </div>
                      </button>
                    ))}
                  </div>
                </motion.div>
              ) : (
                <>
                  {renderedMessages}
                  <div ref={messagesEndRef} className="h-32 sm:h-40 shrink-0" />
                </>
              )}
            </div>
          </div>

          {/* Scroll to Bottom Button Container */}
          <div className={`absolute bottom-32 left-0 right-0 w-full ${appWidthClass} mx-auto z-30 pointer-events-none`}>
            <AnimatePresence>
              {showScrollToBottom &&
                currentSession &&
                currentSession.messages.length > 0 && (
                  <motion.button
                    initial={{ opacity: 0, y: 20, scale: 0.8 }}
                    animate={{ opacity: 1, y: 0, scale: 1 }}
                    exit={{ opacity: 0, y: 20, scale: 0.8 }}
                    onClick={() => {
                      messagesEndRef.current?.scrollIntoView({
                        behavior: "smooth",
                        block: "end",
                      });
                    }}
                    className="absolute bottom-4 right-4 sm:right-8 p-3 rounded-full flex items-center justify-center bg-cyan-600/90 backdrop-blur-md text-white shadow-[0_0_15px_rgba(0,242,255,0.4)] hover:shadow-[0_0_25px_rgba(0,242,255,0.6)] hover:bg-cyan-500 transition-all duration-300 border-2 border-cyan-400/50 pointer-events-auto"
                    aria-label="Scroll to bottom"
                    title="Scroll to bottom"
                  >
                    <ArrowDown className="w-5 h-5" aria-hidden="true" />
                  </motion.button>
                )}
            </AnimatePresence>
          </div>

          {/* Input Area - Floating (Absolute) */}
          <div
            className={`absolute bottom-0 left-0 right-0 z-20 w-full ${appWidthClass} mx-auto input-keyboard-safe-area pointer-events-none`}
            style={{
              paddingTop: "8px",
            }}
          >
            <div className="pointer-events-auto">
              <ChatInput
                ref={inputRef}
                isAwakened={isAwakened}
                isLoading={isLoading}
                modelMode={currentSession?.modelMode || modelMode}
                setModelMode={handleSetModelMode}
                onSendMessage={handleSendMessage}
                onDeleteSession={handleDeleteSession}
                currentSessionId={currentSessionId}
                onStopGeneration={stopGeneration}
                enterToSend={enterToSend}
                draftText={currentSession?.draftText || ""}
                draftAttachments={memoizedDraftAttachments}
                saveSessionDraft={saveSessionDraft}
              />
            </div>
          </div>
        </div>
      </div>
      <AnimatePresence>
        {showSignInOverlay && <SignInOverlay onClose={() => setShowSignInOverlay(false)} />}
      </AnimatePresence>
    </motion.div>
  );
}
