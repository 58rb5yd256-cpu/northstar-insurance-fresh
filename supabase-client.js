/* Northstar Supabase browser client. Publishable keys are intended for public clients; protect data with RLS. */
(function () {
  if (!window.supabase || typeof window.supabase.createClient !== 'function') {
    console.error('Supabase browser library did not load.');
    return;
  }
  const SUPABASE_URL = 'https://ioltypshmepcjqddgndv.supabase.co';
  const SUPABASE_PUBLISHABLE_KEY = 'sb_publishable_AQo_1WEpeUi4l7xZ50FeJQ_m-KSl9dv';
  window.northstarSupabase = window.supabase.createClient(SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY, {
    auth: {
      persistSession: true,
      autoRefreshToken: true,
      detectSessionInUrl: true,
      storage: window.localStorage
    }
  });
})();
