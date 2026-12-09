export type ColorConvention = 'tw' | 'intl';

/**
 * 漲跌色只有這一套，全站（K 線、自選股、總經、基本面成長率）共用。
 * CSS 變數（--up-color/--down-color）控制一般文字／背景色；
 * recharts 的 SVG fill 屬性不吃 CSS 變數，圖表元件要用這裡匯出的實際色碼。
 */
export const COLOR_CONVENTIONS: Record<ColorConvention, { up: string; down: string }> = {
  tw: { up: '#F25C54', down: '#3FD483' },
  intl: { up: '#3FD483', down: '#F25C54' },
};

export const STORAGE_KEY = 'stockwash:color-convention';
