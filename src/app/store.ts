import { create } from 'zustand';
import { cabinPictures } from '@/data/cabins';
import type { CarId } from '@/data/cars';
import { defaultConfiguration, fromHash, readSaved, type Configuration } from '@/data/configuration';
import type { View } from '@/features/showroom/engine/showroom';
import { bearingFromYaw, START_YAW } from '@/features/showroom/engine/bearing';
import { copy, type Copy, type Language } from '@/shared/i18n';

type Status = { kind: 'loading'; ratio: number } | { kind: 'ready' } | { kind: 'failed' };

interface ShowroomState {
  configuration: Configuration;
  view: View;
  language: Language;
  status: Status;
  /** Degrees around the car, or around the cabin. */
  bearing: number;
  /** 1 is the whole car, or the plain view from the seat. */
  zoom: number;
  thumbnails: Partial<Record<CarId, Record<string, string>>>;
  dialog: 'save' | 'drive' | null;
  choose: (part: Partial<Configuration>) => void;
  setView: (view: View) => void;
  toggleLanguage: () => void;
  open: (dialog: ShowroomState['dialog']) => void;
}

const LANGUAGE = 'showroom.language';
/** Storage can be missing altogether, for example when cookies are blocked. */
const storage = (): Storage | null => { try { return window.localStorage; } catch { return null; } };
const initialLanguage = (): Language => { try { return storage()?.getItem(LANGUAGE) === 'vi' ? 'vi' : 'en'; } catch { return 'en'; } };

export const useShowroom = create<ShowroomState>()((set, get) => ({
  configuration: fromHash(location.hash) ?? readSaved(storage() ?? { getItem: () => null }) ?? defaultConfiguration,
  view: 'exterior',
  language: initialLanguage(),
  status: { kind: 'loading', ratio: 0 },
  bearing: bearingFromYaw(START_YAW),
  zoom: 1,
  thumbnails: cabinPictures,
  dialog: null,
  choose: (part) => set({ configuration: { ...get().configuration, ...part } }),
  setView: (view) => set({ view }),
  toggleLanguage: () => {
    const language = get().language === 'en' ? 'vi' : 'en';
    try { storage()?.setItem(LANGUAGE, language); } catch { /* the choice still holds for this visit */ }
    set({ language });
  },
  open: (dialog) => set({ dialog }),
}));

export const useCopy = (): Copy => useShowroom((s) => copy[s.language]);
