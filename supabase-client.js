/* Supabase JS UMD istemcisini güvenli şekilde başlatır. */
(function () {
  'use strict';
  const cfg = window.BISIKLET_SUPABASE_CONFIG || {};
  if (!window.supabase || typeof window.supabase.createClient !== 'function') {
    window.BisikletCloud = { client: null, error: 'Supabase istemci kitaplığı yüklenemedi.' };
    return;
  }
  if (!cfg.url || !cfg.publishableKey || !cfg.publishableKey.startsWith('sb_publishable_')) {
    window.BisikletCloud = { client: null, error: 'Supabase URL veya Publishable Key eksik.' };
    return;
  }
  try {
    const client = window.supabase.createClient(cfg.url, cfg.publishableKey, {
      auth: {
        persistSession: true,
        autoRefreshToken: true,
        detectSessionInUrl: true
      }
    });
    window.BisikletCloud = { client, error: null };
  } catch (error) {
    window.BisikletCloud = { client: null, error: error && error.message ? error.message : 'Supabase başlatılamadı.' };
  }
})();
