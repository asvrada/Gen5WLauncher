import type { AnimSpeedSpec, LayoutNode } from '../../shared/model.ts'
import { clamp } from './layout.ts'
import type { Sensors } from './telemetry.ts'

export function speedSource(node: LayoutNode) {
  if (node.style?.animSpeedKey?.trim()) return 'style'
  if (node.animSpeedKey?.trim()) return 'layer'
  if (node.animation?.animSpeedKey?.trim()) return 'animation'
  return 'style'
}

function speedUnit(text?: string) {
  if (/^mi(les?)?$|(?<![a-z/])(?:mph|mi\/hr?)(?![a-z/])/i.test(text?.trim() ?? '')) return 'mph'
  if (/^kms?$|(?<![a-z/])(?:kmh|km\/hr?|kph)(?![a-z/])/i.test(text?.trim() ?? '')) return 'kmh'
}

function reading(key: string, sim: Sensors) {
  const values = sim.values
  if (!['speed_mph', 'speed_kmh', 'speed', 'car.speed'].includes(key))
    return parseFloat(values[key] ?? sim.read(key).raw)

  const unit =
    speedUnit(values['car.speed_unit']) ?? speedUnit(values['speed.unit']) ?? speedUnit(values.speed_unit)
  const target = key === 'speed_mph' ? 'mph' : key === 'speed_kmh' ? 'kmh' : undefined
  const keys = target
    ? [key, 'speed', 'car.speed', target === 'mph' ? 'speed_kmh' : 'speed_mph']
    : [key, key === 'speed' ? 'car.speed' : 'speed', 'speed_mph', 'speed_kmh']
  for (const source of keys) {
    const raw = values[source]
    const n = parseFloat(raw)
    if (!Number.isFinite(n)) continue
    const suffix = speedUnit(raw)
    if (!target) {
      if (source !== 'speed' || suffix || unit) return n
      const distance = speedUnit(values['distance.unit'])
      return distance ? (distance === 'mph' ? n * 0.621371 : n) : sim.read('speed').value
    }
    const native = source === 'speed_mph' ? 'mph' : source === 'speed_kmh' ? 'kmh' : undefined
    const car = source === 'car.speed' ? speedUnit(values['distance.unit']) : undefined
    const actual = suffix ?? native ?? unit ?? car ?? 'kmh'
    if (actual === target) return n
    return n * (target === 'mph' ? 0.621371 : 1.609344)
  }
  return NaN
}

export function linkedFps(spec: AnimSpeedSpec | undefined, sim: Sensors, staticFps?: number) {
  const fallback = staticFps && staticFps > 0 ? clamp(staticFps, 1, 30) : undefined
  if (!spec) return fallback
  const key = spec.animSpeedKey?.trim()
  const range = spec.animSpeedRange
  if (!key || range?.length !== 2 || !range.every(Number.isFinite) || range[1] <= range[0]) return fallback
  const min = clamp(spec.animMinFps ?? 0, 0, 30)
  const max = Math.max(min, clamp(spec.animMaxFps ?? 30, 1, 30))
  const value = reading(key, sim)
  const fraction = Number.isFinite(value) ? clamp((value - range[0]) / (range[1] - range[0]), 0, 1) : 0
  const fps = min + fraction * (max - min)
  return fps <= 0.05 ? 0 : fps
}

export function nodeFps(node: LayoutNode, sim: Sensors) {
  const source = speedSource(node)
  return linkedFps(source === 'layer' ? node : node[source], sim, node.style?.bgAnimFps)
}
