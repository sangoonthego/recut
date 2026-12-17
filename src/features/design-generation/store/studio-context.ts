import { createContext, useContext } from 'react';
import { useStore, type StoreApi } from 'zustand';
import { useDesignGenerationStore, type DesignGenerationStoreState } from './useDesignGenerationStore';

export const StudioContext = createContext<StoreApi<DesignGenerationStoreState>>(useDesignGenerationStore);

export function useStudio<T>(selector: (state: DesignGenerationStoreState) => T): T {
  return useStore(useContext(StudioContext), selector);
}
