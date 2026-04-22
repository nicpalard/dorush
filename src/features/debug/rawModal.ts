// Store Zustand pour la modale "raw payload".
// Un seul modal global, monté en haut de l'arbre. Chaque bouton pousse une entité.

import { create } from 'zustand'

export interface RawModalEntry {
  title: string
  subtitle?: string
  data: unknown
}

interface RawModalState {
  entry: RawModalEntry | null
  open: (entry: RawModalEntry) => void
  close: () => void
}

export const useRawModal = create<RawModalState>((set) => ({
  entry: null,
  open: (entry) => set({ entry }),
  close: () => set({ entry: null }),
}))
