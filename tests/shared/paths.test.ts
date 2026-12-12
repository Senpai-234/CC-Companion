import { describe, expect, it } from 'vitest'
import { folderName, normalizeProjectPath } from '../../src/shared/paths'

describe('normalizeProjectPath', () => {
  it.each([
    ['C:\\Users\\Juli\\Projekt\\', 'c:/users/juli/projekt'],
    ['c:/Users/Juli/Projekt', 'c:/users/juli/projekt'],
    ['/c/Users/Juli/Projekt', 'c:/users/juli/projekt'],
    ['/d', 'd:/'],
    ['C:\\', 'c:/'],
    ['C:', 'c:/'],
    ['C:\\Users\\Jürgen\\Übung', 'c:/users/jürgen/übung'],
    ['\\\\server\\share\\Ordner\\', '//server/share/ordner'],
    ['  C:\\a\\\\b  ', 'c:/a/b']
  ])('%s -> %s', (input, expected) => {
    expect(normalizeProjectPath(input)).toBe(expected)
  })
})

describe('folderName', () => {
  it('returns the last segment', () => {
    expect(folderName('C:\\Users\\Juli\\CC-Companion\\')).toBe('CC-Companion')
    expect(folderName('c:/dev/app')).toBe('app')
  })
})
