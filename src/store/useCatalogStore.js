import { create } from 'zustand';
import { api } from '../lib/api';

export const useCatalogStore = create((set, get) => ({
  categories: [],
  categoriesLoaded: false,
  categoriesLoading: false,
  categoriesError: null,
  fetchCategories: async () => {
    if (get().categoriesLoaded || get().categoriesLoading) return;
    set({ categoriesLoading: true, categoriesError: null });
    try {
      const data = await api.get('/catalog/categories');
      set({ categories: Array.isArray(data) ? data : [], categoriesLoaded: true, categoriesLoading: false });
    } catch (err) {
      set({ categoriesError: err?.message || 'Failed to load categories', categoriesLoading: false });
    }
  },

  vendors: [],
  vendorsLoaded: false,
  vendorsLoading: false,
  vendorsError: null,
  fetchVendors: async () => {
    if (get().vendorsLoaded || get().vendorsLoading) return;
    set({ vendorsLoading: true, vendorsError: null });
    try {
      const data = await api.get('/catalog/vendors');
      set({ vendors: Array.isArray(data) ? data : [], vendorsLoaded: true, vendorsLoading: false });
    } catch (err) {
      set({ vendorsError: err?.message || 'Failed to load vendors', vendorsLoading: false });
    }
  },
}));
