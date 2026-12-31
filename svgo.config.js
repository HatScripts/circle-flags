// Safari draws a mask blurry, so use a clipPath instead: https://bugs.webkit.org/show_bug.cgi?id=125289
const maskToClipPath = {
  name: 'maskToClipPath',
  fn: () => ({
    element: {
      enter: ({ name, attributes }, parent) => {
        if (name === 'mask' || parent.name === 'mask') delete attributes.fill
        if (attributes.mask) {
          attributes['clip-path'] = attributes.mask
          delete attributes.mask
        }
      },
      exit: node => {
        if (node.name === 'mask') node.name = 'clipPath'
      }
    }
  })
}

module.exports = {
  multipass: true,
  floatPrecision: 1,
  plugins: [
    maskToClipPath,
    {
      name: 'removeAttrs',
      params: {
        attrs:
          '(color|data|fill-rule|font|maskUnits|opacity|paint|stroke|text).*'
      }
    },
    'convertStyleToAttrs',
    'cleanupListOfValues',
    'removeRasterImages',
    'sortAttrs',
    'removeStyleElement',
    'removeScripts',
    'removeDoctype',
    'removeXMLProcInst',
    'removeComments',
    'removeMetadata',
    'removeEditorsNSData',
    'cleanupAttrs',
    'mergeStyles',
    'inlineStyles',
    'minifyStyles',
    'cleanupIds',
    'removeUselessDefs',
    'cleanupNumericValues',
    'convertColors',
    'removeUnknownsAndDefaults',
    'removeNonInheritableGroupAttrs',
    'removeUselessStrokeAndFill',
    'cleanupEnableBackground',
    'removeHiddenElems',
    'removeEmptyText',
    'convertShapeToPath',
    'convertEllipseToCircle',
    'moveElemsAttrsToGroup',
    'moveGroupAttrsToElems',
    'collapseGroups',
    'convertPathData',
    'convertTransform',
    'removeEmptyAttrs',
    'removeEmptyContainers',
    'mergePaths',
    'removeUnusedNS',
    'sortDefsChildren',
    'removeTitle',
    'removeDesc'
  ]
}
