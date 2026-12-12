import React, { createContext, useContext, useState, useEffect, useCallback, ReactNode } from 'react';

interface DealsLoadingContextType {
  isGlobalLoading: boolean;
  isHydrating: boolean;
  setGlobalLoading: (loading: boolean) => void;
  isSectionLoading: (sectionId: string) => boolean;
  setSectionLoading: (sectionId: string, loading: boolean) => void;
  triggerLazyFetch: (sectionId?: string, durationMs?: number) => Promise<void>;
}

const DealsLoadingContext = createContext<DealsLoadingContextType | undefined>(undefined);

export const useDealsLoading = (): DealsLoadingContextType => {
  const context = useContext(DealsLoadingContext);
  if (!context) {
    throw new Error('useDealsLoading must be used within a DealsLoadingProvider');
  }
  return context;
};

interface DealsLoadingProviderProps {
  children: ReactNode;
  isHydrating?: boolean;
}

export const DealsLoadingProvider: React.FC<DealsLoadingProviderProps> = ({
  children,
  isHydrating = false,
}) => {
  const [manualGlobalLoading, setManualGlobalLoading] = useState<boolean>(false);
  const [sectionLoadingMap, setSectionLoadingMap] = useState<Record<string, boolean>>({
    'verified-deals': false,
    'trending-deals': false,
    'black-friday': false,
    'new-arrivals': false,
    'search-deals': false,
    'brand-deals': false,
    'category-deals': false,
    'related-deals': false,
    'saved-deals': false,
    'recent-alerts': false,
  });

  const isGlobalLoading = Boolean(isHydrating) || manualGlobalLoading;

  const isSectionLoading = useCallback(
    (sectionId: string): boolean => {
      if (isGlobalLoading) return true;
      return Boolean(sectionLoadingMap[sectionId]);
    },
    [isGlobalLoading, sectionLoadingMap]
  );

  const setSectionLoading = useCallback((sectionId: string, loading: boolean) => {
    setSectionLoadingMap((prev) => ({
      ...prev,
      [sectionId]: loading,
    }));
  }, []);

  const triggerLazyFetch = useCallback(
    (sectionId?: string, durationMs: number = 320): Promise<void> => {
      return new Promise((resolve) => {
        if (sectionId) {
          setSectionLoadingMap((prev) => ({ ...prev, [sectionId]: true }));
          setTimeout(() => {
            setSectionLoadingMap((prev) => ({ ...prev, [sectionId]: false }));
            resolve();
          }, durationMs);
        } else {
          setManualGlobalLoading(true);
          setTimeout(() => {
            setManualGlobalLoading(false);
            resolve();
          }, durationMs);
        }
      });
    },
    []
  );

  return (
    <DealsLoadingContext.Provider
      value={{
        isGlobalLoading,
        isHydrating: Boolean(isHydrating),
        setGlobalLoading: setManualGlobalLoading,
        isSectionLoading,
        setSectionLoading,
        triggerLazyFetch,
      }}
    >
      {children}
    </DealsLoadingContext.Provider>
  );
};
