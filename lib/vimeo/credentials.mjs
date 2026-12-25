// Exclusiu del servidor. Mai no es posa el secret de Windows a process.env.
import { execFile } from 'node:child_process'
import { access } from 'node:fs/promises'
import path from 'node:path'
import { promisify } from 'node:util'

const run = promisify(execFile)
const decrypt = String.raw`
$ErrorActionPreference = 'Stop'
$ProgressPreference = 'SilentlyContinue'
try {
  $file = Join-Path $env:LOCALAPPDATA 'Publicat-Lacenet\vimeo-delete.dpapi'
  $secure = ConvertTo-SecureString -String ((Get-Content -LiteralPath $file -Raw).Trim())
  [Console]::Out.Write([System.Net.NetworkCredential]::new('', $secure).Password)
} catch { exit 1 } finally { if ($secure) { $secure.Dispose() } }
`

function source() {
  const mode = process.env.VIMEO_DELETE_SOURCE || 'environment'
  if (mode === 'environment') return mode
  if (mode === 'windows-dpapi' && process.platform === 'win32' && !process.env.VERCEL &&
      process.env.LOCALAPPDATA && process.env.SystemRoot && !process.env.VIMEO_DELETE_TOKEN?.trim()) {
    return mode
  }
  return null
}

// El panell només comprova la presència. No desxifra la credencial.
export async function deletionCredentialPresent() {
  const mode = source()
  const upload = process.env.VIMEO_ACCESS_TOKEN?.trim()
  if (!mode || !upload) return false
  if (mode === 'environment') {
    const token = process.env.VIMEO_DELETE_TOKEN?.trim()
    return !!token && token !== upload
  }
  try {
    await access(path.join(process.env.LOCALAPPDATA, 'Publicat-Lacenet', 'vimeo-delete.dpapi'))
    return true
  } catch {
    return false
  }
}

export async function readDeletionToken() {
  const mode = source()
  if (mode === 'environment') return process.env.VIMEO_DELETE_TOKEN?.trim()
  if (mode !== 'windows-dpapi') return undefined
  try {
    const { SystemRoot, LOCALAPPDATA, USERPROFILE } = process.env
    const exe = path.join(SystemRoot, 'System32', 'WindowsPowerShell', 'v1.0', 'powershell.exe')
    const { stdout } = await run(exe, ['-NoLogo', '-NoProfile', '-NonInteractive', '-Command', decrypt], {
      env: { SystemRoot, LOCALAPPDATA, USERPROFILE }, cwd: SystemRoot, windowsHide: true,
      encoding: 'utf8', timeout: 8000, maxBuffer: 2048,
    })
    return /^[a-zA-Z0-9]{20,256}$/.test(stdout) ? stdout : undefined
  } catch {
    // Un error d'execució pot contenir stdout. No el propaguem ni el registrem.
    return undefined
  }
}
