import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { resolveTheme, THEME_CLASSES, THEMES } from './themes';

describe('resolveTheme', () => {
    it('keeps themes that still exist', () => {
        for (const theme of THEMES) expect(resolveTheme(theme)).toBe(theme);
    });

    it.each(['finance', 'dungeon', 'forest', 'ocean', 'crimson', 'royal', '', null, undefined, 7])('falls back to Rarity for %s', saved => {
        expect(resolveTheme(saved)).toBe('rarity');
    });

    it('puts dark Rarity on top of Rarity', () => {
        expect(THEME_CLASSES['rarity-dark']).toEqual(['theme-rarity', 'theme-rarity-dark']);
    });

    it('has styles for every theme', () => {
        const css = readFileSync('src/app/globals.css', 'utf8');
        for (const theme of THEMES) expect(css).toContain(`.theme-${theme} {`);
    });
});
