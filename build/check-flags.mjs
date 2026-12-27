#!/usr/bin/env node

// Checks that font/circle-flags.json lists the same flags as the flags directory

import fs from 'node:fs'
import process from 'node:process'

const fontFlags = Object.keys(JSON.parse(fs.readFileSync(new URL('../font/circle-flags.json', import.meta.url), 'utf8')))
const svgFlags = fs.readdirSync(new URL('../flags/', import.meta.url), { recursive: true })
  .filter(file => file.endsWith('.svg'))
  .map(file => file.slice(0, -'.svg'.length).replaceAll(/[/\\]/g, '-'))

const onlyInFont = fontFlags.filter(flag => !svgFlags.includes(flag))
const onlyInSvg = svgFlags.filter(flag => !fontFlags.includes(flag))

if (onlyInFont.length === 0 && onlyInSvg.length === 0) {
  console.log('Success, found no differences!')
} else {
  if (onlyInFont.length > 0) console.error(`Only in the font: ${onlyInFont.join(', ')}`)
  if (onlyInSvg.length > 0) console.error(`Only in flags/, run "npm run font": ${onlyInSvg.join(', ')}`)
  process.exitCode = 1
}
