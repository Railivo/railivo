import 'server-only';
import { cookies } from 'next/headers';

export type Theme = 'light' | 'dark';

/** The cookie that remembers each browser's choice; a display preference, nothing private. */
export const THEME_COOKIE = 'railivo-theme';

/** The signed-in areas' theme for this browser: light unless dark was chosen. */
export async function currentTheme(): Promise<Theme> {
  return (await cookies()).get(THEME_COOKIE)?.value === 'dark' ? 'dark' : 'light';
}
