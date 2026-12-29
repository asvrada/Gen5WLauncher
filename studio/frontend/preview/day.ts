import type { LayoutNode, Theme } from '../../shared/model.ts'

const animation = ['animSpeedKey', 'animMinFps', 'animMaxFps', 'animSpeedRange']
const backdrop = [
  'primaryColor',
  'secondaryColor',
  'accentColor',
  'secondaryAccentColor',
  'dimColor',
  'bitmapAsset',
  'posterAsset',
  'framesDir',
  'animAsset',
  'gifAsset',
  'videoAsset',
  ...animation,
]
const appearance = [
  'bgColor',
  'bgEndColor',
  'gradientEndColor',
  'pressedColor',
  'borderColor',
  'accentColor',
  'textColor',
  'subTextColor',
  'iconTint',
  'bgBitmapAsset',
  'bgAnimAsset',
  'animAsset',
  'bgDimAlpha',
  'mapMask',
  'mapMaskCar',
  ...animation,
]

// The launcher keeps layout and background type fixed across looks.
function overrides(day: Record<string, unknown>, keys: string[]) {
  const result: Record<string, unknown> = {}
  for (const key of keys) {
    const value = day[key]
    if (typeof value === 'string' && value.trim()) result[key] = value.trim()
    if (Number.isFinite(value) || Array.isArray(value)) result[key] = value
  }
  return result
}

function dayNode(node: LayoutNode): LayoutNode {
  const { day } = node
  const next = { ...node, children: node.children?.map(dayNode) }
  if (!day) return next
  Object.assign(next, overrides(day, ['icon', 'bitmapAsset']))
  if (day.style) {
    const overlay = overrides(day.style, appearance)
    const style = { ...node.style, ...overlay }
    if (overlay.bgBitmapAsset && !overlay.bgAnimAsset && !overlay.animAsset) delete style.bgAnimAsset
    else style.bgAnimAsset ??= style.animAsset
    style.bgEndColor ??= style.gradientEndColor
    next.style = style
  }
  return next
}

export function dayTheme(theme: Theme): Theme {
  const bg = theme.background
  const background = { ...bg, ...overrides(bg.day ?? {}, backdrop) }
  background.bitmapAsset ??= background.posterAsset
  background.framesDir ??= background.animAsset
  return { ...theme, background, root: dayNode(theme.root) }
}
