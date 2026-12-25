import { copyFile, mkdir } from 'node:fs/promises'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..')
// Fontsource separa el llatí bàsic (inclòs el català) del suplement latin-ext.
const filename = 'inter-latin-400-normal.woff'
const source = resolve(root, 'node_modules/@fontsource/inter/files', filename)
const destination = resolve(root, 'public/fonts', filename)

await mkdir(dirname(destination), { recursive: true })
await copyFile(source, destination)
