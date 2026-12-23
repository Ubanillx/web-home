import { randomUUID } from 'node:crypto'
import { mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs'
import { basename, dirname, join, resolve } from 'node:path'
import { assistantUrl, defaultSites } from '@/config/defaultSites'
import { isDirectory, type SharedDirectory } from '@/config/sites'

function directoryFile() {
  const cwd = process.cwd()
  const standalone = basename(cwd) === 'standalone' && basename(dirname(cwd)) === '.next'
  const root = standalone ? resolve(cwd, '../..') : cwd
  return join(process.env.NAV_DATA_DIR || join(root, 'data'), 'directory.json')
}

function writeDirectory(directory: SharedDirectory) {
  const file = directoryFile()
  const temp = file + '.' + randomUUID()
  mkdirSync(dirname(file), { recursive: true })
  try {
    writeFileSync(temp, JSON.stringify(directory), { flag: 'wx', mode: 0o600, flush: true })
    renameSync(temp, file)
  } finally {
    rmSync(temp, { force: true })
  }
}

export function readDirectory(): SharedDirectory {
  let raw: string
  try {
    raw = readFileSync(directoryFile(), 'utf8')
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error
    const initial: SharedDirectory = { revision: 0, sites: defaultSites }
    writeDirectory(initial)
    return initial
  }
  const directory: unknown = JSON.parse(raw)
  if (!isDirectory(directory)) throw new Error('Invalid shared directory')
  return directory
}

// The standalone service runs one Node process. Keep compare and replace synchronous.
export function updateDirectory(change: unknown) {
  if (!change || typeof change !== 'object' || !('revision' in change)) return { status: 400 }
  const current = readDirectory()
  if (change.revision !== current.revision) return { status: 409, directory: current }
  const next = { ...current, revision: current.revision + 1 }
  if ('restore' in change && change.restore === true) {
    // Keep the published embed link configured on this server out of the source tree.
    const assistant = current.sites.find((site) => site.url.startsWith(assistantUrl + '#token='))
    next.sites = defaultSites.map((site) =>
      site.url === assistantUrl && assistant ? { ...site, url: assistant.url } : site,
    )
  } else if ('sites' in change && Array.isArray(change.sites)) next.sites = change.sites
  else return { status: 400 }
  if (!isDirectory(next)) return { status: 400 }
  writeDirectory(next)
  return { status: 200, directory: next }
}
