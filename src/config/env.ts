const rawEnv = import.meta.env;

const explicitAppEnv = rawEnv.VITE_APP_ENV?.trim();
export const APP_ENV = explicitAppEnv || (rawEnv.MODE === 'production' ? 'production' : 'development');
export const IS_PRODUCTION = APP_ENV === 'production';

const projectIdFromEnv = rawEnv.VITE_SUPABASE_PROJECT_ID?.trim() || '';
const urlFromEnv = rawEnv.VITE_SUPABASE_URL?.trim() || '';

export const SUPABASE_URL =
  urlFromEnv || (projectIdFromEnv ? `https://${projectIdFromEnv}.supabase.co` : '');

export const SUPABASE_PUBLISHABLE_KEY =
  rawEnv.VITE_SUPABASE_PUBLISHABLE_KEY?.trim() ||
  rawEnv.VITE_SUPABASE_ANON_KEY?.trim() ||
  '';

export const SUPABASE_PROJECT_REF = (() => {
  if (projectIdFromEnv) return projectIdFromEnv;
  if (!SUPABASE_URL) return '';
  try {
    const hostname = new URL(SUPABASE_URL).hostname;
    return hostname.split('.')[0] || '';
  } catch {
    return '';
  }
})();

export const isSupabaseConfigured = Boolean(SUPABASE_URL && SUPABASE_PUBLISHABLE_KEY);

if (!isSupabaseConfigured && typeof console !== 'undefined') {
  console.warn(
    `[MiBuks Env] Missing Supabase publishable key for "${APP_ENV}". ` +
      `Set VITE_SUPABASE_URL and VITE_SUPABASE_PUBLISHABLE_KEY in .env.${APP_ENV}.`
  );
}
