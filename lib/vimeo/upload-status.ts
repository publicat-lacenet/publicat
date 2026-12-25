import { createHmac, hkdfSync, timingSafeEqual } from 'node:crypto';

// El client rep només una autorització temporal per consultar la seva pujada.
// La signatura és independent del token de baixa i queda lligada a l’usuari i al centre.
const lifetime = 24 * 60 * 60;

function sign(videoId: string, userId: string, centerId: string | null, expiry: number) {
  const credential = process.env.VIMEO_ACCESS_TOKEN;
  if (!credential) throw new Error('Falta la credencial de pujada');
  const key = hkdfSync('sha256', credential, 'publicat', 'vimeo-upload-status-v1', 32);
  return createHmac('sha256', Buffer.from(key))
    .update(JSON.stringify([videoId, userId, centerId, expiry]))
    .digest('base64url');
}

export function issueUploadProof(videoId: string, userId: string, centerId: string | null) {
  const expiry = Math.floor(Date.now() / 1000) + lifetime;
  return expiry + '.' + sign(videoId, userId, centerId, expiry);
}

export function canReadUpload(
  proof: string | null, videoId: string, userId: string, centerId: string | null
) {
  if (!proof || !/^[1-9]\d{0,18}$/.test(videoId)) return false;
  const match = /^(\d{10})\.([A-Za-z0-9_-]{43})$/.exec(proof);
  if (!match) return false;
  const expiry = Number(match[1]);
  const now = Math.floor(Date.now() / 1000);
  if (expiry <= now || expiry > now + lifetime) return false;
  return timingSafeEqual(Buffer.from(match[2]), Buffer.from(sign(videoId, userId, centerId, expiry)));
}
