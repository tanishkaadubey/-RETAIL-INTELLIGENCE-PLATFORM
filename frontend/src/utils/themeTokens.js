import { useThemeStore } from '../store/themeStore';

export const BRAND_COLORS = {
  electricBlue: '#2563EB',
  violet: '#8B5CF6',
  cyan: '#06B6D4',
  emerald: '#10B981',
  amber: '#F59E0B',
  coral: '#F43F5E',
  lime: '#A3E635',
  orange: '#F97316',
};

export const VIBRANT_PALETTE = [
  BRAND_COLORS.electricBlue,
  BRAND_COLORS.violet,
  BRAND_COLORS.cyan,
  BRAND_COLORS.emerald,
  BRAND_COLORS.amber,
  BRAND_COLORS.coral,
  BRAND_COLORS.orange,
  BRAND_COLORS.lime,
];

/**
 * Return theme-aware colors for Recharts axes, grids, cursors, and tooltips.
 */
export function useChartTheme() {
  const theme = useThemeStore((state) => state.theme);
  const isDark = theme === 'dark';

  return {
    isDark,
    gridStroke: isDark ? '#2e3446' : '#e2e8f0',
    axisStroke: isDark ? '#3b4257' : '#cbd5e1',
    tickFill: isDark ? '#94a3b8' : '#64748b',
    labelFill: isDark ? '#cbd5e1' : '#334155',
    cursorFill: isDark ? 'rgba(51, 65, 85, 0.35)' : '#f1f5f9',
    tooltipBg: isDark ? '#1a1d27' : '#ffffff',
    tooltipBorder: isDark ? '#2e3446' : '#e2e8f0',
    maskFill: isDark ? '#1a1d27' : '#ffffff',
  };
}
