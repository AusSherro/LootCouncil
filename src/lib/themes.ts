/** The themes people can pick. Each has a `.theme-<id>` block in globals.css. */
export const THEMES = ['rarity', 'rarity-dark', 'kawaii'] as const;
export type Theme = (typeof THEMES)[number];

export const DEFAULT_THEME: Theme = 'rarity';

/**
 * A saved theme can name one that has since been removed, or be missing.
 * Those get the default, so an old profile, backup or browser never loads unstyled.
 */
export function resolveTheme(saved: unknown): Theme {
    return THEMES.find(theme => theme === saved) ?? DEFAULT_THEME;
}

/** Classes for <html>. Dark Rarity sits on top of Rarity and only changes its colours. */
export const THEME_CLASSES: Record<Theme, string[]> = {
    rarity: ['theme-rarity'],
    'rarity-dark': ['theme-rarity', 'theme-rarity-dark'],
    kawaii: ['theme-kawaii'],
};

/** Themes that colour budget groups by loot tier */
export const hasLootTiers = (theme: Theme | undefined) => theme === 'rarity' || theme === 'rarity-dark';
