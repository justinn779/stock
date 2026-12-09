import { createContext, useContext, useEffect, useMemo, useState } from 'react';
import type { ReactNode } from 'react';
import { COLOR_CONVENTIONS, STORAGE_KEY, type ColorConvention } from '../colorConvention';

interface ColorConventionContextValue {
  convention: ColorConvention;
  setConvention: (c: ColorConvention) => void;
  colors: { up: string; down: string };
}

const ColorConventionContext = createContext<ColorConventionContextValue | null>(null);

function readStored(): ColorConvention {
  try {
    return localStorage.getItem(STORAGE_KEY) === 'intl' ? 'intl' : 'tw';
  } catch {
    return 'tw';
  }
}

export function ColorConventionProvider({ children }: { children: ReactNode }) {
  const [convention, setConvention] = useState<ColorConvention>(readStored);

  useEffect(() => {
    document.documentElement.setAttribute('data-up-down', convention);
    try {
      localStorage.setItem(STORAGE_KEY, convention);
    } catch {
      // localStorage 不可用（例如私密瀏覽模式）就不保存，不影響當次使用
    }
  }, [convention]);

  const value = useMemo(
    () => ({ convention, setConvention, colors: COLOR_CONVENTIONS[convention] }),
    [convention],
  );

  return <ColorConventionContext.Provider value={value}>{children}</ColorConventionContext.Provider>;
}

export function useColorConvention(): ColorConventionContextValue {
  const ctx = useContext(ColorConventionContext);
  if (!ctx) {
    throw new Error('useColorConvention 必須在 ColorConventionProvider 內使用');
  }
  return ctx;
}
