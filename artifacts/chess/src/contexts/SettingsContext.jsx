import { createContext, useContext, useState, useEffect, useCallback } from 'react';
import api from '../services/api';
import { setHapticEnabled } from '../utils/haptics';
import { useUser } from './UserContext';
import { getInitialLocale } from '../i18n/locales';

export const DEFAULT_SETTINGS = {
  // Language
  language: getInitialLocale(),

  // Display
  showCoordinates: true,
  highlightMoves: true,
  enableDrawing: true,
  boardTheme: 'green',
  pieceSet: 'default',

  // Gameplay
  autoQueen: true,
  confirmMoves: false,
  showHints: true,
  enablePremoves: true,

  // Sound
  soundEnabled: true,
  soundVolume: 80,

  // Haptics
  hapticEnabled: true,

  // Debug
  debugMode: false,
};

const SettingsContext = createContext(null);

export function SettingsProvider({ children }) {
  const { user, token, isOnline } = useUser();
  const [settings, setSettings] = useState(DEFAULT_SETTINGS);
  const [isLoaded, setIsLoaded] = useState(false);

  // Load settings from database for logged-in users
  useEffect(() => {
    let isMounted = true;

    const loadSettings = async () => {
      setIsLoaded(false);
      if (!user || !isOnline) {
        if (isMounted) {
          setSettings(DEFAULT_SETTINGS);
          setIsLoaded(true);
        }
        return;
      }

      try {
        const response = await api.getUserSettings(user.username, token);
        if (isMounted) {
          const merged = { ...DEFAULT_SETTINGS, ...(response?.settings || {}) };
          setSettings(merged);
        }
      } catch (e) {
        console.error('[SettingsContext] Failed to load settings:', e);
        if (isMounted) {
          setSettings(DEFAULT_SETTINGS);
        }
      } finally {
        if (isMounted) {
          setIsLoaded(true);
        }
      }
    };

    loadSettings();

    return () => {
      isMounted = false;
    };
  }, [user, token, isOnline]);

  // Save settings to database whenever they change
  useEffect(() => {
    if (!isLoaded) return;

    setHapticEnabled(settings.hapticEnabled);

    if (!user || !isOnline) {
      return;
    }

    const saveSettings = async () => {
      try {
        await api.updateUserSettings(user.username, settings, token);
      } catch (e) {
        console.error('[SettingsContext] Failed to save settings:', e);
      }
    };

    saveSettings();
  }, [settings, isLoaded, user, token, isOnline]);

  const updateSettings = useCallback((updates) => {
    setSettings(prev => ({ ...prev, ...updates }));
  }, []);

  const resetSettings = useCallback(() => {
    setSettings(DEFAULT_SETTINGS);
  }, []);

  const value = {
    settings,
    updateSettings,
    resetSettings,
    isLoaded,
  };

  return (
    <SettingsContext.Provider value={value}>
      {children}
    </SettingsContext.Provider>
  );
}

// Components rendered outside the provider (unit tests, isolated stories) keep
// working with the default settings instead of throwing, mirroring useI18n.
const FALLBACK_VALUE = Object.freeze({
  settings: DEFAULT_SETTINGS,
  updateSettings: () => {},
  resetSettings: () => {},
  isLoaded: true,
});

export function useSettings() {
  return useContext(SettingsContext) || FALLBACK_VALUE;
}

export default SettingsContext;
