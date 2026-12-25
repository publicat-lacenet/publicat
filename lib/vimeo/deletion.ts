import { readDeletionToken } from './credentials.mjs';

// Només servidor. No es pot utilitzar la credencial de pujada per fer un DELETE.
export function vimeoDeletionEnabled() {
  // Primera publicació de les proteccions. Cap variable antiga pot activar baixes en producció.
  return process.env.NODE_ENV !== 'production' && process.env.VIMEO_DELETE_ENABLED === 'true';
}

export class VimeoFailure extends Error {
  readonly retryable: boolean;
  readonly stopBatch: boolean;

  constructor(message: string, retryable = false, stopBatch = false) {
    super(message);
    this.retryable = retryable;
    this.stopBatch = stopBatch;
  }
}

async function request(path: string, token: string, method: 'GET' | 'DELETE' = 'GET') {
  let response: Response;
  try {
    response = await fetch('https://api.vimeo.com' + path, {
      method, redirect: 'error', cache: 'no-store', signal: AbortSignal.timeout(6000),
      headers: { Authorization: 'Bearer ' + token, Accept: 'application/vnd.vimeo.*+json;version=3.4' },
    });
  } catch {
    // Si s'ha enviat un DELETE i es perd la resposta, no repetir-lo a cegues.
    throw new VimeoFailure('Vimeo no ha respost', method === 'GET', true);
  }
  if (response.status !== (method === 'DELETE' ? 204 : 200)) {
    const retryable = response.status === 429 || (method === 'GET' && response.status >= 500);
    throw new VimeoFailure('Vimeo ha retornat HTTP ' + response.status, retryable,
      response.status === 401 || response.status === 403 || response.status >= 500);
  }
  return response;
}

async function permissions(token: string) {
  const info = await (await request('/oauth/verify', token)).json();
  const owner = info?.user?.uri;
  if (typeof owner !== 'string' || !/^\/users\/[1-9]\d*$/.test(owner) || typeof info?.scope !== 'string') {
    throw new VimeoFailure('Vimeo no ha confirmat la identitat i els permisos');
  }
  return { owner, scopes: new Set<string>(info.scope.trim().split(/\s+/)) };
}

async function verifiedCredentials() {
  const token = await readDeletionToken();
  const upload = process.env.VIMEO_ACCESS_TOKEN?.trim();
  if (!token || !upload || token === upload) {
    throw new VimeoFailure('Cal una credencial d’eliminació independent');
  }
  const { owner, scopes } = await permissions(token);
  if (scopes.size !== 3 || !['public', 'private', 'delete'].every(s => scopes.has(s))) {
    throw new VimeoFailure('Cal revisar els permisos de la credencial d’eliminació');
  }
  const primary = await permissions(upload);
  if (!primary.scopes.has('upload') || !primary.scopes.has('private') || primary.scopes.has('delete')) {
    throw new VimeoFailure('Cal revisar els permisos de la credencial de pujada');
  }
  if (primary.owner !== owner) {
    throw new VimeoFailure('No s’ha pogut confirmar el mateix compte de Vimeo');
  }

  return { owner, token, upload };
}

// Diagnòstic de només lectura. No retorna identificadors, secrets ni cap funció de baixa.
export async function checkVimeoCredentials() {
  await verifiedCredentials();
  return { sameAccount: true, uploadCanDelete: false, deleteScopes: ['public', 'private', 'delete'] };
}

export async function verifyDeletionAccount() {
  if (!vimeoDeletionEnabled()) throw new VimeoFailure('Eliminació de Vimeo desactivada');
  const { owner, token, upload } = await verifiedCredentials();

  return async (id: string, isSafe: () => Promise<boolean>) => {
    if (!/^[1-9]\d{0,18}$/.test(id)) throw new VimeoFailure('Identificador de Vimeo invàlid');
    const path = '/videos/' + id;
    const video = await (await request(path + '?fields=uri,user.uri', token)).json();
    if (video?.uri !== path || video?.user?.uri !== owner) {
      throw new VimeoFailure('No s’ha pogut confirmar la titularitat del vídeo');
    }
    if (!vimeoDeletionEnabled() || await readDeletionToken() !== token ||
        process.env.VIMEO_ACCESS_TOKEN?.trim() !== upload) {
      throw new VimeoFailure('La configuració de Vimeo ha canviat', false, true);
    }
    if (!await isSafe() || !vimeoDeletionEnabled()) {
      throw new VimeoFailure('No s’ha pogut descartar que el vídeo encara s’utilitzi');
    }
    await request(path, token, 'DELETE');
  };
}
