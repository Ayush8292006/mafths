import { create } from 'zustand';

/** Small UI-only state shared across storefront components */
export const useUiStore = create((set) => ({
  offersOpen: false,
  openOffers: () => set({ offersOpen: true }),
  closeOffers: () => set({ offersOpen: false }),

  // Global toast notifications (e.g. "Added to bag" with "View bag" action)
  toast: null, // { id, message, actionLabel?, onAction? }
  showToast: (message, actionLabel = null, onAction = null) =>
    set({ toast: { id: Date.now(), message, actionLabel, onAction } }),
  hideToast: () => set({ toast: null }),
}));
