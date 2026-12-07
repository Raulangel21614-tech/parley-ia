// Configuración pública del frontend.
// La clave pública de Supabase (publishable / anon) es pública por diseño: la base de datos solo
// permite LECTURA con ella (Row Level Security). NUNCA pongas aquí la clave secreta (secret / service_role).
window.APP_CONFIG = {
  SUPABASE_URL: "",          // p.ej. "https://abcdefgh.supabase.co"
  SUPABASE_ANON_KEY: "",     // Supabase > Project Settings > API Keys > publishable (sb_publishable_…) o anon public
  VAPID_PUBLIC_KEY: "",      // clave PÚBLICA VAPID (la privada va en GitHub Secrets)
  // Fórmula de comisión de Kalshi (taker): ceil(coef × C × P × (1−P)) en centavos.
  KALSHI_FEE_COEF: 0.07
};
