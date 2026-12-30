import type { BackgroundSpec } from './model.ts'

const types: Record<string, string> = {
  png: 'image/png',
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  gif: 'image/gif',
  svg: 'image/svg+xml',
  webp: 'image/webp',
  otf: 'font/otf',
  ttf: 'font/ttf',
  json: 'application/json',
}

export function assetMime(path: string) {
  const dot = path.lastIndexOf('.')
  if (dot < 0) return
  const ext = path.slice(dot + 1).toLowerCase()
  return Object.hasOwn(types, ext) ? types[ext] : undefined
}
export const isFont = (path: string) => !!assetMime(path)?.startsWith('font/')
export const isGif = (path: string) => assetMime(path) === 'image/gif'
export const isSvg = (path: string) => assetMime(path) === 'image/svg+xml'
export const isRaster = (path: string) => !!assetMime(path)?.startsWith('image/') && !isSvg(path)

export const backgroundFields = ['bitmapAsset', 'videoAsset', 'gifAsset', 'framesDir'] as const
export function backgroundAssets(
  type: string,
  look: Partial<BackgroundSpec>,
): Pick<BackgroundSpec, (typeof backgroundFields)[number]> {
  switch (type.toLowerCase()) {
    case 'image':
    case 'bitmap':
      return { bitmapAsset: look.bitmapAsset }
    case 'gif':
    case 'animated_gif':
      return look.gifAsset ? { gifAsset: look.gifAsset } : { framesDir: look.framesDir }
    case 'video':
      return {
        bitmapAsset: look.bitmapAsset,
        ...(look.videoAsset ? { videoAsset: look.videoAsset } : { framesDir: look.framesDir }),
      }
    case 'animated_frames':
    case 'frames':
    case 'frame_loop':
    case 'sequence':
      return { framesDir: look.framesDir }
    default:
      return {}
  }
}

export function isFrameName(file: unknown): file is string {
  return typeof file === 'string' && !/[/\\]/.test(file) && isRaster(file) && !isGif(file)
}

export function animationFolders(assets: readonly string[]) {
  const folders = new Set<string>()
  for (const path of assets) {
    if (!path.startsWith('anim/')) continue
    const folder = path.slice(0, path.lastIndexOf('/'))
    const file = path.slice(folder.length + 1)
    if (file === 'frames.json' || isFrameName(file)) folders.add(folder)
  }
  return [...folders]
}
