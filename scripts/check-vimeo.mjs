// Sense client de Supabase. L'única petició admesa és la lectura dels permisos.
import { checkVimeoCredentials, VimeoFailure, vimeoDeletionEnabled } from '../lib/vimeo/deletion.ts'

// La publicació amb baixes actives només pot continuar si es verifiquen les dues credencials.
if (process.argv.includes('--production') && !vimeoDeletionEnabled()) process.exit(0)

const fetchOriginal = globalThis.fetch
globalThis.fetch = (url, options) => {
  if (url !== 'https://api.vimeo.com/oauth/verify' || options?.method !== 'GET' ||
      options.redirect !== 'error') throw Error('Consulta no permesa')
  return fetchOriginal(url, options)
}

try {
  const result = await checkVimeoCredentials()
  console.log('Mateix compte de Vimeo verificat. La credencial de pujada no permet eliminar.')
  console.log('Permisos de la credencial de baixa · ' + result.deleteScopes.join(', '))
  console.log('Eliminació ' + (vimeoDeletionEnabled() ? 'activada' : 'desactivada'))
} catch (error) {
  console.error(error instanceof VimeoFailure ? error.message : 'No s’han pogut verificar les credencials')
  process.exitCode = 1
} finally {
  globalThis.fetch = fetchOriginal
}
