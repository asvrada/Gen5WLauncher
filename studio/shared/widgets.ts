import type { LayoutNode } from './model.ts'

export type WidgetCapabilities = {
  properties?: 'clock' | 'map'
  dynamic?: readonly ('title' | 'subtitle' | 'badgeText')[]
  image?: boolean
  icons?: boolean
  breakApart?: 'EV hero' | 'Action tile' | 'Quick action' | 'flex_col'
}

const text = ['title', 'subtitle'] as const
const widgets: Record<string, WidgetCapabilities> = {
  spacer: { icons: false },
  divider: { icons: false },
  page_indicator: { icons: false },
  telemetry_badge: { icons: false },
  ring_gauge: { icons: false },
  switcher_status: { icons: false },
  text: { dynamic: text, icons: false },
  sensor: { dynamic: text, icons: false },
  label: { dynamic: text, icons: false },
  progress_bar: { dynamic: ['title'], icons: false },
  tile: { dynamic: [...text, 'badgeText'], breakApart: 'Action tile' },
  action_pill: { dynamic: text, breakApart: 'Quick action' },
  ev_hero: { breakApart: 'EV hero' },
  soc_ring: { breakApart: 'flex_col', icons: false },
  telemetry_gauge: { breakApart: 'flex_col', icons: false },
  icon: { image: true },
  image: { image: true },
  album_art: { image: true },
  clock: { properties: 'clock', icons: false },
  live_map: { properties: 'map' },
}

export function widgetCapabilities(node: LayoutNode): WidgetCapabilities {
  if (node.type === 'panel' || node.layout) return { icons: false }
  const kind = node.kind?.toLowerCase() ?? 'tile'
  return Object.hasOwn(widgets, kind) ? widgets[kind] : {}
}
