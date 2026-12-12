import React, { createContext, useContext, useState, useEffect, useCallback, useRef } from 'react';
import {
  fetchSavedDealsFromSupabase,
  syncSavedDealsToSupabase,
} from '../lib/supabaseService';

interface SavedDealsContextType {
  savedDealIds: string[];
  isSaved: (dealId: string) => boolean;
  toggleSave: (dealId: string) => void;
  removeSaved: (dealId: string) => void;
  clearSaved: () => void;
  savedCount: number;
}

const SavedDealsContext = createContext<SavedDealsContextType>({
  savedDealIds: [],
  isSaved: () => false,
  toggleSave: () => {},
  removeSaved: () => {},
  clearSaved: () => {},
  savedCount: 0,
});

export const SavedDealsProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [savedDealIds, setSavedDealIds] = useState<string[]>([]);
  const hydratedRef = useRef(false);

  // Hydrate saved deals strictly from Supabase on mount
  useEffect(() => {
    let mounted = true;
    fetchSavedDealsFromSupabase().then((remoteIds) => {
      if (!mounted) return;
      setSavedDealIds(Array.isArray(remoteIds) ? remoteIds : []);
      hydratedRef.current = true;
    });
    return () => {
      mounted = false;
    };
  }, []);

  // Persist to Supabase whenever savedDealIds updates
  useEffect(() => {
    if (hydratedRef.current) {
      syncSavedDealsToSupabase(savedDealIds).catch(() => {});
    }
  }, [savedDealIds]);

  const isSaved = useCallback(
    (dealId: string) => savedDealIds.includes(dealId),
    [savedDealIds]
  );

  const toggleSave = useCallback((dealId: string) => {
    setSavedDealIds((prev) =>
      prev.includes(dealId) ? prev.filter((id) => id !== dealId) : [...prev, dealId]
    );
  }, []);

  const removeSaved = useCallback((dealId: string) => {
    setSavedDealIds((prev) => prev.filter((id) => id !== dealId));
  }, []);

  const clearSaved = useCallback(() => {
    setSavedDealIds([]);
  }, []);

  return (
    <SavedDealsContext.Provider
      value={{
        savedDealIds,
        isSaved,
        toggleSave,
        removeSaved,
        clearSaved,
        savedCount: savedDealIds.length,
      }}
    >
      {children}
    </SavedDealsContext.Provider>
  );
};

export const useSavedDeals = () => useContext(SavedDealsContext);
