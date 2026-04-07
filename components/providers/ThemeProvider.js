'use client';

import { createContext, useContext, useEffect, useState } from 'react';

const ThemeContext = createContext(null);

function getResolvedTheme(theme) {
  if (theme !== 'system') {
    return theme;
  }

  if (typeof window === 'undefined') {
    return 'dark';
  }

  return window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
}

export function ThemeProvider({ children }) {
  const [theme, setTheme] = useState('system');
  const [resolvedTheme, setResolvedTheme] = useState('dark');

  useEffect(() => {
    const storedTheme = window.localStorage.getItem('inventory-platform-theme');
    const nextTheme = storedTheme || 'system';

    setTheme(nextTheme);
    setResolvedTheme(getResolvedTheme(nextTheme));
  }, []);

  useEffect(() => {
    const mediaQuery = window.matchMedia('(prefers-color-scheme: dark)');

    const applyTheme = (nextTheme) => {
      const nextResolvedTheme = getResolvedTheme(nextTheme);
      document.documentElement.classList.toggle('dark', nextResolvedTheme === 'dark');
      setResolvedTheme(nextResolvedTheme);
    };

    applyTheme(theme);

    const handleChange = () => {
      if (theme === 'system') {
        applyTheme('system');
      }
    };

    mediaQuery.addEventListener('change', handleChange);
    window.localStorage.setItem('inventory-platform-theme', theme);

    return () => {
      mediaQuery.removeEventListener('change', handleChange);
    };
  }, [theme]);

  return (
    <ThemeContext.Provider
      value={{
        theme,
        resolvedTheme,
        setTheme,
        toggleTheme: () =>
          setTheme((currentTheme) =>
            getResolvedTheme(currentTheme) === 'dark' ? 'light' : 'dark'
          ),
      }}
    >
      {children}
    </ThemeContext.Provider>
  );
}

export function useTheme() {
  const context = useContext(ThemeContext);

  if (!context) {
    throw new Error('useTheme must be used within a ThemeProvider');
  }

  return context;
}
