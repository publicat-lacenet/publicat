// Només al servidor. Un build local o una previsualització no poden activar la baixa.
export function videoExpirationEnabled() {
  return process.env.NODE_ENV === 'production' &&
    process.env.VERCEL_ENV === 'production' &&
    process.env.CRON_VIDEO_EXPIRATION_ENABLED === 'true';
}
