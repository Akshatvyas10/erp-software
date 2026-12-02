import { createContext, useContext } from 'react';
import { type RoyalTheme } from '@/lib/royalThemes';

export interface ThemeContextType {
  activeTheme: RoyalTheme;
  themeId: string;
  setTheme: (id: string) => void;
  availableThemes: RoyalTheme[];
}

export const ThemeContext = createContext<ThemeContextType | undefined>(undefined);

export const useRoyalTheme = (): ThemeContextType => {
  const context = useContext(ThemeContext);
  if (!context) {
    throw new Error('useRoyalTheme must be used within a ThemeProvider');
  }
  return context;
};

