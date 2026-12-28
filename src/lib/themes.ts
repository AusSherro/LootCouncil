/** The themes people can pick. Each has a `.theme-<id>` block in globals.css. */
export const THEMES = ['rarity', 'kawaii'] as const;
export type Theme = (typeof THEMES)[number];

export const DEFAULT_THEME: Theme = 'rarity';

/**
 * A saved theme can name one that has since been removed, or be missing.
 * Those get the default, so an old profile, backup or browser never loads unstyled.
 */
export function resolveTheme(saved: unknown): Theme {
    return THEMES.find(theme => theme === saved) ?? DEFAULT_THEME;
}
