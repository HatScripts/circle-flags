'use strict'

require('./build/font/color.js')
const codepoints = require('./font/circle-flags.json')

module.exports = {
  inputDir: './flags',
  outputDir: './font',
  fontTypes: ['woff2', 'woff'],
  assetTypes: ['css', 'scss', 'json', 'ts'],
  name: 'circle-flags',
  codepoints,
  prefix: 'circle-flag',
  selector: '.circle-flag',
  fontsUrl: './fonts',
  formatOptions: {
    json: {
      indent: 2
    },
    ts: {
      types: ['literalId']
    }
  },
  // Use our custom Handlebars templates
  templates: {
    css: './build/font/css.hbs',
    scss: './build/font/scss.hbs'
  },
  pathOptions: {
    json: './font/circle-flags.json',
    css: './font/circle-flags.css',
    scss: './font/circle-flags.scss',
    woff: './font/fonts/circle-flags.woff',
    woff2: './font/fonts/circle-flags.woff2',
    ts: './font/circle-flags.ts'
  }
}
