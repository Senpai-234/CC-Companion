/**
 * Normalizes a folder path so the same folder always maps to the same string
 * (spec section 6): forward slashes, lower case, no trailing slash,
 * Git Bash form `/c/Users/...` -> `c:/users/...`.
 * Windows paths are case-insensitive, so lower-casing is safe there.
 */
export function normalizeProjectPath(input: string): string {
  let p = input.trim().replace(/\\/g, '/')
  // Git Bash / MSYS: /c/Users -> c:/Users
  const gitBash = /^\/([a-zA-Z])(\/|$)/.exec(p)
  if (gitBash) p = `${gitBash[1]}:/${p.slice(3)}`
  // Collapse duplicate slashes, but keep a leading // of UNC paths.
  const unc = p.startsWith('//')
  p = p.replace(/\/{2,}/g, '/')
  if (unc) p = `/${p}`
  p = p.toLocaleLowerCase('en-US')
  // Strip trailing slash except for a drive root like "c:/".
  if (p.length > 1 && p.endsWith('/') && !/^[a-z]:\/$/.test(p)) p = p.slice(0, -1)
  if (/^[a-z]:$/.test(p)) p = `${p}/`
  return p
}

/** Last path segment, used as the default project name. */
export function folderName(path: string): string {
  const parts = path.replace(/\\/g, '/').split('/').filter(Boolean)
  return parts.at(-1) ?? path
}
