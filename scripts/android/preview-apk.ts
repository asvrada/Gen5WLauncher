import { buildPreview } from './build-preview.ts'

const args = process.argv.slice(2)
if (args.length > 1 || (args.length && args[0] !== '--release'))
  throw Error('Usage: npm run build:preview-apk -- [--release]')
console.log('Built Android preview:', await buildPreview(undefined, args.length ? 'release' : 'development'))
