const otherTypes = ['video/mp4', 'video/quicktime', 'video/x-matroska', 'video/webm'];
const aviTypes = ['video/x-msvideo', 'video/avi', 'video/msvideo'];

export const videoFileAccept = [...otherTypes, ...aviTypes, '.avi'].join(',');

// El selector i l'arrossegament poden donar tipus diferents al mateix AVI.
// La signatura identifica el contenidor, però Vimeo ha de poder processar el còdec.
export async function uploadMediaType(file: File): Promise<string | null> {
  const type = file.type.trim().toLowerCase();
  const aviName = /\.avi$/i.test(file.name);
  const aviType = aviTypes.includes(type);
  if (!aviName && !aviType) return otherTypes.includes(type) ? type : null;

  if (!aviType && type !== '' && type !== 'application/octet-stream') return null;
  if (file.size <= 12) return null;
  const header = new DataView(await file.slice(0, 12).arrayBuffer());
  // RIFF, quatre bytes de mida, AVI seguit d'un espai.
  return header.getUint32(0) === 0x52494646 && header.getUint32(8) === 0x41564920
    ? 'video/x-msvideo' : null;
}
