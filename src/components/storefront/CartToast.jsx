import React, { useEffect } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { CheckCircle2, X } from 'lucide-react';
import { useUiStore } from '../../store/useUiStore';

export default function CartToast() {
  const { toast, hideToast } = useUiStore();

  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(hideToast, 3200);
    return () => clearTimeout(t);
  }, [toast, hideToast]);

  return (
    <div className="fixed bottom-20 md:bottom-6 left-1/2 -translate-x-1/2 z-50 pointer-events-none px-4 w-full max-w-sm">
      <AnimatePresence>
        {toast && (
          <motion.div
            key={toast.id}
            initial={{ opacity: 0, y: 20, scale: 0.96 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 12, scale: 0.96 }}
            transition={{ duration: 0.22 }}
            role="status"
            aria-live="polite"
            className="pointer-events-auto bg-brand-900 text-white rounded-full shadow-lift border border-brand-700 px-4 py-2.5 flex items-center justify-between gap-3 text-xs"
          >
            <div className="flex items-center gap-2 min-w-0">
              <CheckCircle2 className="w-4 h-4 text-marigold-400 flex-shrink-0" />
              <span className="font-semibold truncate">{toast.message}</span>
            </div>
            <div className="flex items-center gap-2 flex-shrink-0">
              {toast.actionLabel && toast.onAction && (
                <button
                  type="button"
                  onClick={() => {
                    toast.onAction();
                    hideToast();
                  }}
                  className="px-2.5 py-1 rounded-full bg-marigold-400 text-black font-bold hover:bg-marigold-300 transition-colors"
                >
                  {toast.actionLabel}
                </button>
              )}
              <button
                type="button"
                onClick={hideToast}
                aria-label="Dismiss notification"
                className="p-0.5 text-white/60 hover:text-white"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
