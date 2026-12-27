'use strict'

// Adds color to fantasticon, which only makes single-color fonts.
//
// It replaces two of fantasticon's steps:
// - SVG font: every flag becomes a stack of single-color glyphs. Fonts have no equivalent of the SVG
//   `<mask>`, so each shape is cut to the circle here.
// - TTF: fantasticon's own step, plus the color tables (COLR version 0 and CPAL).
//
// All other steps, including WOFF2 and WOFF, are fantasticon's own.

const { createHash } = require('node:crypto')
const fs = require('node:fs')
const generators = require('@twbs/fantasticon/lib/generators/asset-types').default
const paper = require('paper/dist/paper-core')

const SIZE = 512
const MASK = '<mask id="a"><circle cx="256" cy="256" r="256" fill="#fff"/></mask>'

paper.setup(new paper.Size(SIZE, SIZE))

const circle = new paper.Path.Circle({ center: [SIZE / 2, SIZE / 2], radius: SIZE / 2, insert: false })

function createShape(tag, attrs) {
  const number = name => Number(attrs[name] ?? 0)
  const insert = false

  switch (tag) {
    case 'path':
      return new paper.CompoundPath({ pathData: attrs.d, insert })
    case 'circle':
      return new paper.Path.Circle({ center: [number('cx'), number('cy')], radius: number('r'), insert })
    case 'ellipse':
      return new paper.Path.Ellipse({ center: [number('cx'), number('cy')], radius: [number('rx'), number('ry')], insert })
    case 'rect': {
      const rx = Number(attrs.rx ?? attrs.ry ?? 0)
      const ry = Number(attrs.ry ?? attrs.rx ?? 0)
      return new paper.Path.Rectangle({
        point: [number('x'), number('y')],
        size: [number('width'), number('height')],
        radius: [rx, ry],
        insert
      })
    }
    default:
      throw new Error(`unsupported element <${tag}>`)
  }
}

function parseColor(color) {
  const match = /^#(?:([\da-f]{3})|([\da-f]{6}))$/i.exec(color)
  if (!match) throw new Error(`unsupported color "${color}"`)
  return (match[2] ?? [...match[1]].map(digit => digit + digit).join('')).toLowerCase()
}

// Returns the visible shapes of a flag, bottom to top, as [{ color, path }], in font coordinates (y points up).
function svgToLayers(svg) {
  if (!svg.includes(MASK) || !svg.includes('viewBox="0 0 512 512"')) {
    throw new Error('expected a 512x512 SVG with the standard circle mask')
  }

  const layers = []

  const fills = ['#000'] // the fill that shapes inherit, for each open group

  for (const [, closing, tag, source] of svg.replace(MASK, '').matchAll(/<(\/?)([a-z]\w*)([^>]*)>/gi)) {
    const attrs = Object.fromEntries([...source.matchAll(/([\w:-]+)="([^"]*)"/g)].map(match => match.slice(1)))

    if (tag === 'svg') continue
    if (tag === 'g') {
      if (closing) {
        fills.pop()
        continue
      }
      if (Object.keys(attrs).some(name => name !== 'mask' && name !== 'fill')) throw new Error('unsupported attributes on <g>')
      fills.push(attrs.fill ?? fills.at(-1))
      continue
    }
    if (closing) continue
    for (const name of ['stroke', 'style', 'opacity', 'fill-opacity', 'fill-rule', 'clip-path', 'mask']) {
      if (name in attrs) throw new Error(`unsupported attribute "${name}"`)
    }
    const fill = attrs.fill ?? fills.at(-1)
    if (fill === 'none') continue

    let shape = createShape(tag, attrs)
    if (attrs.transform) {
      const scale = /^scale\((-?[\d.]+)[ ,](-?[\d.]+)\)$/.exec(attrs.transform)
      if (!scale) throw new Error(`unsupported transform "${attrs.transform}"`)
      shape.scale(Number(scale[1]), Number(scale[2]), [0, 0])
    }

    shape.fillRule = 'nonzero'
    shape = shape.intersect(circle, { insert: false })
    if (Math.abs(shape.area) < 1) continue

    shape.scale(1, -1, [0, 0])
    shape.translate([0, SIZE])
    layers.push({ color: parseColor(fill), path: shape.pathData })
  }

  if (layers.length === 0) throw new Error('no visible shapes')
  return layers
}

function checksum(buffer) {
  let sum = 0
  for (let i = 0; i < buffer.length; i += 4) sum = (sum + buffer.readUInt32BE(i)) >>> 0
  return sum
}

function readTables(ttf) {
  const tables = new Map()
  for (let i = 0; i < ttf.readUInt16BE(4); i++) {
    const record = 12 + i * 16
    const offset = ttf.readUInt32BE(record + 8)
    const length = ttf.readUInt32BE(record + 12)
    tables.set(ttf.toString('latin1', record, record + 4), Buffer.from(ttf.subarray(offset, offset + length)))
  }
  return tables
}

function writeTables(tables) {
  const count = tables.size
  const log = Math.floor(Math.log2(count))
  const header = Buffer.alloc(12 + count * 16)
  header.writeUInt32BE(0x00010000, 0)
  header.writeUInt16BE(count, 4)
  header.writeUInt16BE(16 << log, 6)
  header.writeUInt16BE(log, 8)
  header.writeUInt16BE((count - (1 << log)) * 16, 10)

  const parts = [header]
  let offset = header.length
  let headOffset = 0

  for (const [i, tag] of [...tables.keys()].sort().entries()) {
    const data = tables.get(tag)
    const padded = Buffer.concat([data, Buffer.alloc(-data.length & 3)])
    if (tag === 'head') {
      padded.writeUInt32BE(0, 8) // checkSumAdjustment counts as 0 in every checksum
      headOffset = offset
    }
    const record = 12 + i * 16
    header.write(tag, record, 'latin1')
    header.writeUInt32BE(checksum(padded), record + 4)
    header.writeUInt32BE(offset, record + 8)
    header.writeUInt32BE(data.length, record + 12)
    parts.push(padded)
    offset += padded.length
  }

  const font = Buffer.concat(parts)
  font.writeUInt32BE((0xB1B0AFBA - checksum(font)) >>> 0, headOffset + 8)
  return font
}

// https://learn.microsoft.com/typography/opentype/spec/colr
function createColr(flags) {
  // Flags with the same drawing point to the same layers
  const drawings = new Map()
  const layers = []
  for (const flag of flags) {
    if (drawings.has(flag)) continue
    drawings.set(flag, layers.length)
    layers.push(...flag)
  }

  const layersOffset = 14 + flags.length * 6
  const table = Buffer.alloc(layersOffset + layers.length * 4)
  table.writeUInt16BE(flags.length, 2)
  table.writeUInt32BE(14, 4)
  table.writeUInt32BE(layersOffset, 8)
  table.writeUInt16BE(layers.length, 12)

  for (const [i, flag] of flags.entries()) {
    table.writeUInt16BE(1 + i, 14 + i * 6) // glyph 0 is .notdef
    table.writeUInt16BE(drawings.get(flag), 16 + i * 6)
    table.writeUInt16BE(flag.length, 18 + i * 6)
  }
  for (const [i, { shape, color }] of layers.entries()) {
    table.writeUInt16BE(1 + flags.length + shape, layersOffset + i * 4)
    table.writeUInt16BE(color, layersOffset + i * 4 + 2)
  }
  return table
}

// https://learn.microsoft.com/typography/opentype/spec/cpal
function createCpal(colors) {
  const table = Buffer.alloc(14 + colors.length * 4)
  table.writeUInt16BE(colors.length, 2)
  table.writeUInt16BE(1, 4)
  table.writeUInt16BE(colors.length, 6)
  table.writeUInt32BE(14, 8)
  for (const [i, color] of colors.entries()) {
    table.writeUInt32BE(Buffer.from(`${color}ff`, 'hex').readUInt32BE(), 14 + i * 4)
    table.subarray(14 + i * 4, 17 + i * 4).reverse() // colors are stored as BGRA
  }
  return table
}

const results = new WeakMap()
const generateTtf = generators.ttf.generate

generators.svg.generate = async options => {
  const { name, assets, codepoints } = options
  const shapes = new Map() // shapes that several flags use, such as stripes, are stored once
  const colors = new Map()
  const drawings = new Map()
  const indexOf = (map, key) => map.get(key) ?? map.set(key, map.size).get(key)

  const flags = Object.values(assets).map(({ relativePath, absolutePath }) => {
    const file = fs.realpathSync(absolutePath)
    if (!drawings.has(file)) {
      try {
        drawings.set(file, svgToLayers(fs.readFileSync(file, 'utf8')).map(({ color, path }) => ({
          shape: indexOf(shapes, path),
          color: indexOf(colors, color)
        })))
      } catch (error) {
        throw new Error(`${relativePath}: ${error.message}`)
      }
    }
    return drawings.get(file)
  })

  // A flag's own glyph is a plain circle: only software without color font support draws it
  const glyphs = [
    ...Object.keys(assets).map(id => `<glyph glyph-name="${id}" unicode="&#x${codepoints[id].toString(16)};" d="${circle.pathData}"/>`),
    ...[...shapes.keys()].map(path => `<glyph d="${path}"/>`)
  ]
  const tables = { COLR: createColr(flags), CPAL: createCpal([...colors.keys()]) }
  results.set(options, { tables, glyphCount: glyphs.length + 1 })

  const font = `<svg xmlns="http://www.w3.org/2000/svg"><defs><font id="${name}" horiz-adv-x="${SIZE}">` +
    `<font-face font-family="${name}" units-per-em="${SIZE}" ascent="${SIZE}" descent="0"/>` +
    `<missing-glyph horiz-adv-x="0"/>${glyphs.join('')}</font></defs></svg>` +
    `<!-- ${createHash('md5').update(tables.COLR).update(tables.CPAL).digest('hex')} -->`

  // For the SCSS template. fantasticon uses the same hash in the CSS.
  options.fontHash = createHash('md5').update(font).digest('hex')
  return font
}

generators.ttf.generate = async (options, svg) => {
  const { tables, glyphCount } = results.get(options)
  const ttf = readTables(await generateTtf(options, svg))
  if (ttf.get('maxp').readUInt16BE(4) !== glyphCount) throw new Error('unexpected glyph count')
  for (const [tag, table] of Object.entries(tables)) ttf.set(tag, table)
  return writeTables(ttf)
}
