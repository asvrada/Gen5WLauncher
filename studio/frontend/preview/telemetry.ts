import type { LayoutNode, ThemeTokens } from '../../shared/model.ts'
import { visible } from './visibility.ts'
import { activePage, clamp } from './layout.ts'
import catalog from '../presets.ts'
import { mapLook } from './liveMap.ts'

export const sensorDefinitions = new Map(
  catalog.telemetrySensors.filter((entry) => !entry.isHeader).map((entry) => [entry.key, entry]),
)

const defaults: Record<string, string> = { 'seat_vent.rear_left': '0', 'seat_vent.rear_right': '0' }
for (const { key, sample } of sensorDefinitions.values()) if (sample !== undefined) defaults[key] = sample

const aliases: Record<string, string> = {
  hv_soc: 'hv.soc',
  hv_ready: 'hv.ready',
  hv_utility_mode: 'hv.utility_mode',
  aux12v_soc: 'battery12v.soc',
  gear_park: 'gear.park',
  'car.speed': 'speed',
  fuel_range: 'fuel.range',
  map_source: 'map.source',
  map_active: 'map.active',
  car_day_mode: 'car.day_mode',
  driving_restricted: 'driving.restricted',
  climate_temp_driver: 'climate.driver_temp',
  climate_temp_passenger: 'climate.passenger_temp',
  climate_fan: 'climate.fan_speed',
  volume: 'audio.volume',
  hv_range: 'hv.range',
  'media.state': 'media.playing',
  'media.has_art': 'media.playing',
}
function canonical(key: string) {
  if (key.startsWith('media_')) key = key.replace('_', '.')
  key = key
    .replace(/^(hv\.range|fuel\.range|speed|odometer)_(mi|km|mph|kmh)$/, '$1')
    .replace(/^(outside_temp|hv\.battery_temp_min|engine\.oil_temp|engine\.coolant_temp)_[cf]$/, '$1')
  return Object.hasOwn(aliases, key) ? aliases[key] : key
}
const temps = new Set([
  'outside_temp',
  'engine.oil_temp',
  'engine.coolant_temp',
  'hv.battery_temp_min',
  'climate.driver_temp',
  'climate.passenger_temp',
])
const paused: Record<string, string> = {
  'media.title': 'Not Playing',
  'media.artist': 'Tap to open media',
  'media.album': '',
  'media.source': 'Media',
  'media.progress': '0',
  'media.elapsed': '0:00',
  'media.duration': '--:--',
}
const toF = (v: number) => v * 1.8 + 32,
  toC = (v: number) => (v - 32) / 1.8
export function sensors(
  tokens: ThemeTokens,
  overrides: Record<string, string>,
  root?: LayoutNode,
  pages: Record<string, number> = {},
) {
  const values = { ...defaults, ...overrides }
  for (const [key, value] of Object.entries(overrides)) {
    const k = canonical(key)
    if (k === key) continue
    if (/_(mph|mi)$/.test(key)) values[k] = String(Number(value) / 0.621371)
    else if (/_f$/.test(key)) values[k] = String(toC(Number(value)))
    else values[k] = value
  }
  const carUnit = values['climate.temp_unit']?.toUpperCase()
  const celsius = (carUnit === 'C' || carUnit === 'F' ? carUnit : tokens.tempUnit?.toUpperCase()) === 'C',
    mph = tokens.speedUnit === 'mph'
  for (const corner of ['fl', 'fr', 'rl', 'rr']) values['door.lock.' + corner] ??= values['door.lock_state']
  values['trunk.ptg_state'] ??= values['trunk.open']
  const mapFeed = values['map.source']
  function acceptsFeed(node: LayoutNode): boolean {
    if (node.kind === 'live_map') return !!mapLook(node, mapFeed, false)
    if (node.layout === 'pager') {
      const page = activePage(node, pages)
      return !!page && acceptsFeed(page)
    }
    return !!node.children?.some(acceptsFeed)
  }
  if (root && !acceptsFeed(root)) values['map.source'] = 'none'
  values['map.active'] = values['map.source'] === 'none' ? '0' : '1'
  values['gear.position'] ??= values['gear.park'] === '1' ? 'P' : 'D'
  values.moving ??= String(Number(values['gear.park'] === '0' && +values.speed > 0))
  values['hv.plug_state'] ??= values.charging
  values['climate.temp_unit'] = celsius ? 'C' : 'F'
  values['hev.unit'] ??= mph ? 'MPG_US' : 'km/L'
  if (values['media.playing'] === '0') Object.assign(values, paused)
  function read(key: string, unit = '') {
    const k = canonical(key)
    const raw = Object.hasOwn(values, k) ? values[k] : ''
    let value = raw === '' ? NaN : Number(raw)
    const sensor =
      sensorDefinitions.get(k) ??
      (k.startsWith('seat_vent.') ? sensorDefinitions.get('seat_vent.driver') : undefined)
    const suffix = unit || sensor?.defaultUnit || ''
    let display = raw + suffix,
      lo = sensor?.gaugeMin ?? sensor?.defaultMin ?? 0,
      hi = sensor?.gaugeMax ?? sensor?.defaultMax ?? 100
    if (k === 'gear_speed' && !raw)
      display = +values['gear.park'] ? 'PARK' : +values.speed > 0 ? read('speed').display : 'DRIVE'
    else if (temps.has(k)) {
      const climate = k.startsWith('climate')
      ;[lo, hi] = climate
        ? celsius
          ? [17, 27]
          : [62, 82]
        : k === 'outside_temp'
          ? celsius
            ? [-30, 50]
            : [-20, 120]
          : celsius
            ? [-20, 60]
            : [0, 140]
      if (k.startsWith('engine.')) [lo, hi] = celsius ? [0, 150] : [32, 300]
      if (!celsius) value = toF(value)
      const suffix = (unit || '°C').replace(/[cf]$/i, celsius ? 'C' : 'F')
      if (climate && /^(hi|lo|off|--)$/i.test(raw)) display = raw.toUpperCase()
      else
        display = Number.isFinite(value)
          ? (climate && celsius ? Math.round(value * 2) / 2 : Math.round(value)) + suffix
          : raw || '--'
    } else if (['speed', 'odometer', 'hv.range', 'fuel.range'].includes(k)) {
      const imperial = /_(mph|mi)$/.test(key)
        ? true
        : /_(kmh|km)$/.test(key)
          ? false
          : /mph|^mi$/i.test(unit)
            ? true
            : /km/i.test(unit)
              ? false
              : mph
      if (imperial) value *= 0.621371
      if (k === 'speed') hi = imperial ? 120 : 180
      else if (k === 'odometer') hi = imperial ? 100000 : 160000
      else if (k === 'fuel.range') hi = imperial ? 450 : 720
      else hi = imperial ? 350 : 550
      display =
        Math.round(value) +
        ' ' +
        (unit || (k === 'speed' ? (imperial ? 'mph' : 'km/h') : imperial ? 'mi' : 'km'))
    } else if (k === 'engine.boost_psi') {
      const bar = unit.toLowerCase() === 'bar'
      const kpa = unit.toLowerCase() === 'kpa'
      value *= bar ? 0.0689476 : kpa ? 6.89476 : 1
      hi = bar ? 2 : kpa ? 175 : hi
      display = value.toFixed(bar ? 2 : 1) + ' ' + suffix
    } else if (k === 'engine.g_lat' || k === 'engine.g_long') {
      display = value.toFixed(2) + ' ' + suffix
    } else if (k === 'engine.rpm' || k === 'engine.power_hp' || k === 'engine.torque_lbft') {
      display = Math.round(value) + ' ' + suffix
    } else if (k === 'fuel.avg_economy') {
      const suffix = unit || values['fuel.avg_economy_unit']
      display = suffix ? raw + ' ' + suffix : raw
    } else if (['hev.average', 'hev.secondary'].includes(k)) {
      const u = unit || (mph ? 'mpg' : 'km/L')
      if (/l\/?100/i.test(u)) {
        value = value > 0 ? 235.215 / value : 0
        hi = 20
      } else if (/km\/?l/i.test(u)) {
        value *= 0.425144
        hi = 30
      } else hi = 60
      display = value.toFixed(1) + ' ' + u
    } else if (sensor?.states && !(unit && (k.startsWith('seat_') || k === 'climate.auto_level'))) {
      display = sensor.states[value] ?? raw
    } else if (k === 'climate.fan_speed' && !unit) display = value > 0 ? 'Lvl ' + raw : 'OFF'
    else if (k === 'charging.remain_min') display = value > 0 ? raw + (unit || 'm') : '--'
    else if (suffix && (k.endsWith('_psi') || k.startsWith('energy.'))) display = raw + ' ' + suffix
    return { raw: k === 'gear_speed' ? display : raw, display, value, lo, hi }
  }
  function format(n: LayoutNode, text?: string) {
    let temp = temps.has(canonical(n.telemetryKey ?? ''))
    const result = (text ?? '').replace(/\{([^{}]*)\}/g, (_, key: string) => {
      const k = key.trim() === 'value' ? n.telemetryKey : key.trim()
      if (!k) return ''
      if (temps.has(canonical(k))) temp = true
      return read(k, k === n.telemetryKey ? n.unit : undefined).display || '--'
    })
    return temp ? result.replace(/(?:°[CF])+/gi, celsius ? '°C' : '°F') : result
  }
  function gauge(n: LayoutNode) {
    const k = n.telemetryKey || 'hv.soc'
    const sensor = read(k, n.unit)
    let min = n.minValue ?? sensor.lo,
      max = n.maxValue ?? sensor.hi
    const key = canonical(k)
    const fahrenheitThreshold = key.startsWith('climate.') ? 42 : key.startsWith('engine.') ? 180 : 75
    if (temps.has(key) && celsius === max > fahrenheitThreshold) {
      min = celsius ? toC(min) : toF(min)
      max = celsius ? toC(max) : toF(max)
    }
    return {
      label: sensor.display,
      fraction:
        max > min && Number.isFinite(sensor.value) ? clamp((sensor.value - min) / (max - min), 0, 1) : 0,
    }
  }
  function isVisible(n: LayoutNode) {
    return visible(n.visibleWhen, (key) => {
      const s = read(key)
      return s.raw && s.raw !== '--' ? s : undefined
    })
  }
  return { read, format, gauge, isVisible, values, mapFeed }
}
export type Sensors = ReturnType<typeof sensors>
