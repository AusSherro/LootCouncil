'use client';

import React, { createContext, useContext, useEffect, useState } from 'react';
import { useToast } from '@/components/Toast';
import { useProfile } from '@/components/ProfileProvider';
import { DEFAULT_THEME, resolveTheme, THEME_CLASSES, type Theme } from '@/lib/themes';
import { setDefaultCurrency } from '@/lib/utils';

interface Settings {
    id: string;
    budgetName: string;
    currency: string;
    dateFormat: string;
    startOfWeek: number;
    theme: Theme;
}

interface SettingsContextType {
    settings: Settings | null;
    loading: boolean;
    updateSettings: (newSettings: Partial<Settings>) => Promise<void>;
}

const defaultSettings: Settings = {
    id: 'default',
    budgetName: 'My Budget',
    currency: 'AUD',
    dateFormat: 'DD/MM/YYYY',
    startOfWeek: 1,
    theme: DEFAULT_THEME,
};

const SettingsContext = createContext<SettingsContextType>({
    settings: defaultSettings,
    loading: true,
    updateSettings: async () => {},
});

export function useSettings() {
    return useContext(SettingsContext);
}

// Apply theme to document
function applyTheme(theme: Theme) {
    const root = document.documentElement;

    // Remove any previously applied theme-* class to prevent conflicting variables.
    for (const className of Array.from(root.classList)) {
        if (className.startsWith('theme-')) {
            root.classList.remove(className);
        }
    }

    // Add the new theme's classes
    root.classList.add(...THEME_CLASSES[theme]);
    
    // Also store in localStorage for instant load on next visit
    localStorage.setItem('loot-council-theme', theme);
}

export function SettingsProvider({ children }: { children: React.ReactNode }) {
    const [settings, setSettings] = useState<Settings | null>(null);
    const [loading, setLoading] = useState(true);
    const { showToast } = useToast();
    const { activeProfile } = useProfile();

    // Load settings when profile changes
    useEffect(() => {
        async function loadSettings() {
            if (!activeProfile) return;
            try {
                const res = await fetch(`/api/settings?profileId=${activeProfile.id}`);
                if (res.ok) {
                    const data = await res.json();
                    const theme = resolveTheme(data.theme);
                    setSettings({ ...data, theme });
                    setDefaultCurrency(data.currency);
                    applyTheme(theme);
                } else {
                    setSettings(defaultSettings);
                    setDefaultCurrency(defaultSettings.currency);
                    applyTheme(defaultSettings.theme);
                }
            } catch (error) {
                console.error('Failed to load settings:', error);
                setSettings(defaultSettings);
                setDefaultCurrency(defaultSettings.currency);
                applyTheme(defaultSettings.theme);
            } finally {
                setLoading(false);
            }
        }
        loadSettings();
    }, [activeProfile]);

    const updateSettings = async (newSettings: Partial<Settings>) => {
        if (!settings || !activeProfile) return;

        const merged = { ...settings, ...newSettings };
        
        try {
            const res = await fetch(`/api/settings?profileId=${activeProfile.id}`, {
                method: 'PUT',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify(merged),
            });

            if (res.ok) {
                const data = await res.json();
                setSettings(data);
                setDefaultCurrency(data.currency);

                if (newSettings.theme) {
                    applyTheme(newSettings.theme);
                }
            } else {
                showToast('Failed to save settings. Please try again.', 'error');
            }
        } catch (error) {
            console.error('Failed to save settings:', error);
            showToast('Failed to save settings. Please try again.', 'error');
        }
    };

    return (
        <SettingsContext.Provider value={{ settings, loading, updateSettings }}>
            {children}
        </SettingsContext.Provider>
    );
}
