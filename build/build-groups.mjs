#!/usr/bin/env node

// Builds smaller fonts from the same configuration as the main one (.fantasticonrc.js).
//
//   node build/build-groups.mjs                                      one font per group, in font/
//   node build/build-groups.mjs --flags br,us,language/en --out dir  a font with only these flags

import fs from 'node:fs'
import { createRequire } from 'node:module'
import os from 'node:os'
import path from 'node:path'
import process from 'node:process'
import { fileURLToPath } from 'node:url'
import { parseArgs } from 'node:util'
import { generateFonts } from '@twbs/fantasticon'

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..')
process.chdir(root)
const config = createRequire(import.meta.url)('../.fantasticonrc.js')

const GROUPS = ['countries', 'subdivisions', 'languages', 'other']

// Names that do not follow the pattern of their group
const EXCEPTIONS = {
  easter_island: 'subdivisions',
  'tz-zanzibar': 'subdivisions',
  'ru-dpr': 'other',
  'ru-lpr': 'other',
  'ua-bpr': 'other',
  'ua-kpr': 'other',
  'mq-old': 'other'
}

function getGroup(name) {
  if (Object.hasOwn(EXCEPTIONS, name)) return EXCEPTIONS[name]
  if (name.startsWith('language/')) return 'languages'
  if (/^[a-z]{2}$/.test(name)) return 'countries'
  if (/^[a-z]{2}-[a-z\d]{1,3}$/.test(name)) return 'subdivisions'
  return 'other'
}

const getId = name => name.replaceAll('/', '-')

async function build(name, flags, out) {
  // fantasticon reads a whole directory, so give it one with only these flags
  const inputDir = fs.mkdtempSync(path.join(os.tmpdir(), 'circle-flags-'))
  try {
    for (const flag of flags) {
      const file = path.join(inputDir, `${flag}.svg`)
      fs.mkdirSync(path.dirname(file), { recursive: true })
      fs.symlinkSync(fs.realpathSync(path.join(config.inputDir, `${flag}.svg`)), file)
    }
    fs.mkdirSync(path.join(out, 'fonts'), { recursive: true })

    await generateFonts({
      ...config,
      name,
      inputDir,
      outputDir: out,
      assetTypes: ['css', 'scss'],
      codepoints: Object.fromEntries(flags.map(flag => [getId(flag), config.codepoints[getId(flag)]])),
      pathOptions: {
        css: path.join(out, `${name}.css`),
        scss: path.join(out, `${name}.scss`),
        woff: path.join(out, 'fonts', `${name}.woff`),
        woff2: path.join(out, 'fonts', `${name}.woff2`)
      }
    }, true)
    console.log(`${name}: ${flags.length} flags`)
  } finally {
    fs.rmSync(inputDir, { recursive: true })
  }
}

const { values } = parseArgs({
  options: {
    flags: { type: 'string' },
    name: { type: 'string', default: 'circle-flags-custom' },
    out: { type: 'string' }
  }
})
const allFlags = fs.readdirSync(config.inputDir, { recursive: true })
  .filter(file => file.endsWith('.svg'))
  .map(file => file.slice(0, -'.svg'.length).split(path.sep).join('/'))
  .sort()

if (values.flags === undefined) {
  for (const group of GROUPS) {
    await build(`circle-flags-${group}`, allFlags.filter(flag => getGroup(flag) === group), config.outputDir)
  }
} else {
  const flags = [...new Set(values.flags.split(',').map(flag => flag.trim()).filter(Boolean))]
  const unknown = flags.filter(flag => !allFlags.includes(flag))
  if (unknown.length > 0 || flags.length === 0 || !values.out) {
    console.error(unknown.length > 0 ? `Unknown flags: ${unknown.join(', ')}` : 'Use --flags br,us --out directory')
    process.exit(1)
  }
  await build(values.name, flags, path.resolve(process.env.INIT_CWD ?? root, values.out))
}
