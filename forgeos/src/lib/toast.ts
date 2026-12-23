import { create } from 'zustand';
import { haptic } from './haptics';

export interface ToastAction {
  label: string;
  run: () => void;
}

export interface Toast {
  id: number;
  message: string;
  type: 'success' | 'info' | 'error';
  action?: ToastAction;
}

interface ToastState {
  toasts: Toast[];
  celebrating: number; // increments to trigger a confetti burst
  push: (message: string, type?: Toast['type'], action?: ToastAction) => void;
  dismiss: (id: number) => void;
  celebrate: () => void;
}

const SHOW_MS = 2600;
/** Something to press needs time to be noticed, read and reached. */
const SHOW_WITH_ACTION_MS = 6000;
/** More than this at once is a wall, not a message. */
const MAX_VISIBLE = 3;

let n = 0;

export const useToast = create<ToastState>((set, get) => ({
  toasts: [],
  celebrating: 0,
  push: (message, type = 'success', action) => {
    const id = ++n;
    set({ toasts: [...get().toasts, { id, message, type, action }].slice(-MAX_VISIBLE) });
    setTimeout(() => get().dismiss(id), action ? SHOW_WITH_ACTION_MS : SHOW_MS);
  },
  dismiss: (id) => set({ toasts: get().toasts.filter((t) => t.id !== id) }),
  celebrate: () => set({ celebrating: get().celebrating + 1 }),
}));

/** Show a smooth in-app toast (replaces window.alert), with an optional button. */
export const toast = (message: string, type: Toast['type'] = 'success', action?: ToastAction) => useToast.getState().push(message, type, action);

/** Fire a one-off confetti burst from anywhere. */
export const celebrate = () => {
  haptic('success');
  useToast.getState().celebrate();
};
