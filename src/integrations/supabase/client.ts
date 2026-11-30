import { createClient } from '@supabase/supabase-js';
import type { Database } from './types';
import { SUPABASE_PUBLISHABLE_KEY, SUPABASE_URL, isSupabaseConfigured } from '@/config/env';

// Custom storage adapter that delegates to localStorage or sessionStorage
// based on the user's "Remember Me" preference.
const REMEMBER_ME_KEY = "mibuks_remember_me";

function getActiveStorage(): Storage {
  const remember = localStorage.getItem(REMEMBER_ME_KEY);
  return remember === "false" ? sessionStorage : localStorage;
}

export function setRememberMe(value: boolean) {
  if (value) {
    localStorage.setItem(REMEMBER_ME_KEY, "true");
  } else {
    localStorage.setItem(REMEMBER_ME_KEY, "false");
  }
}

const adaptiveStorage = {
  getItem: (key: string) => {
    return getActiveStorage().getItem(key);
  },
  setItem: (key: string, value: string) => {
    getActiveStorage().setItem(key, value);
  },
  removeItem: (key: string) => {
    // Clean from both to prevent stale sessions
    localStorage.removeItem(key);
    sessionStorage.removeItem(key);
  },
};

// Import the supabase client like this:
// import { supabase } from "@/integrations/supabase/client";

const clientUrl = isSupabaseConfigured ? SUPABASE_URL : 'https://unconfigured.supabase.co';
const clientKey = isSupabaseConfigured ? SUPABASE_PUBLISHABLE_KEY : 'unconfigured-supabase-key';

export const supabase = createClient<Database>(clientUrl, clientKey, {
  auth: {
    storage: adaptiveStorage,
    persistSession: true,
    autoRefreshToken: true,
  }
});
