import React from 'react';
import { WifiOff } from 'lucide-react';
import { useNetworkStatus } from '../hooks/useNetworkStatus';
import { motion, AnimatePresence } from 'framer-motion';

export const NetworkStatusIndicator: React.FC = () => {
  const { connected } = useNetworkStatus();

  return (
    <AnimatePresence>
      {!connected && (
        <motion.div
          initial={{ y: -50, opacity: 0 }}
          animate={{ y: 0, opacity: 1 }}
          exit={{ y: -50, opacity: 0 }}
          transition={{ duration: 0.28, ease: 'easeOut' }}
          className="fixed top-0 left-0 right-0 z-[100] flex justify-center pointer-events-none px-4"
          style={{ paddingTop: 'calc(var(--android-safe-top, env(safe-area-inset-top, 0px)) + 10px)' }}
        >
          <div className="bg-rose-500/92 text-white px-4 py-1.5 rounded-full shadow-lg shadow-rose-500/25 flex items-center gap-2 backdrop-blur-xl border border-rose-300/40 pointer-events-auto">
            <WifiOff className="w-3.5 h-3.5 animate-pulse" />
            <span className="text-xs font-semibold tracking-wide">Offline Mode — Reconnecting...</span>
          </div>
        </motion.div>
      )}
    </AnimatePresence>
  );
};
