import { useState } from 'react'
import {
  Armchair,
  BatteryCharging,
  Car,
  Fuel,
  Gauge,
  Music,
  Snowflake,
  Volume2,
  type LucideIcon,
} from 'lucide-react'
import catalog from '../presets.ts'
import { sensors } from '../preview/telemetry.ts'
import { find } from '../tree.ts'
import type { Studio, ValueTarget } from '../useStudio.ts'
import { CatalogBrowser } from './CatalogBrowser.tsx'

type Sensor = (typeof catalog.telemetrySensors)[number]
type Group = { name: string; icon: LucideIcon; items: Sensor[] }

const categories: Record<string, [string, LucideIcon]> = {
  'EV BATTERY, RANGE & CHARGING': ['EV battery, range & charging', BatteryCharging],
  'HYBRID / HEV FUEL ECONOMY': ['Hybrid fuel economy', Fuel],
  'SPEED, DRIVE, GEAR & PEDALS': ['Speed, drive, gear & pedals', Gauge],
  'CLIMATE & HVAC (TEMPS, FAN & MODES)': ['Climate & HVAC', Snowflake],
  'SEATS, STEERING WHEEL & DEFOGGER': ['Seats, steering & defogger', Armchair],
  'DOORS, LOCKS, TRUNK/HATCH & WINDOWS': ['Doors, locks & windows', Car],
  'NOW PLAYING & MEDIA METADATA': ['Now playing & media', Music],
  'AUDIO, TIRES, 12V & ENERGY DRAW': ['Audio, tires & energy', Volume2],
}

function groupSensors(includeArtwork: boolean) {
  const groups: Group[] = []
  for (const sensor of catalog.telemetrySensors) {
    if (sensor.isHeader) {
      const heading = sensor.display.replace(/─/g, '').trim()
      const [name, icon] = categories[heading] ?? [heading, Gauge]
      groups.push({ name, icon, items: [] })
    } else if (sensor.key && (includeArtwork || sensor.key !== 'media.art'))
      groups[groups.length - 1].items.push(sensor)
  }
  return groups
}

const imageSensors = groupSensors(true)
const readings = groupSensors(false)

export function DynamicValues({ s, target }: { s: Studio; target: ValueTarget }) {
  const node = s.node!
  const binding = target.field === 'telemetryKey'
  const image = node.kind === 'image' || node.kind === 'icon' || node.kind === 'album_art'
  const sim = sensors(s.theme!.tokens, s.telemetry)
  const [custom, setCustom] = useState(node.telemetryKey ?? '')

  function choose(key: string) {
    const token = '{' + key + '}'
    s.edit((theme) => {
      const layer = find(theme.root, node.id)!
      if (target.field === 'telemetryKey') {
        const sensor = catalog.telemetrySensors.find((entry) => entry.key === key)
        layer.telemetryKey = key
        if (sensor) {
          layer.minValue = sensor.defaultMin
          layer.maxValue = sensor.defaultMax
          layer.unit = sensor.defaultUnit
        }
      } else {
        const text = layer[target.field] ?? ''
        layer[target.field] = text.slice(0, target.start) + token + text.slice(target.end)
      }
    })
    s.open(undefined)
    if (target.field !== 'telemetryKey') {
      const next = target.start + token.length
      requestAnimationFrame(() => {
        target.input.focus()
        target.input.setSelectionRange(next, next)
      })
    }
  }

  return (
    <>
      <CatalogBrowser
        item="sensor"
        placeholder="Search by name, sensor key or category"
        groups={binding && image ? imageSensors : readings}
        keywords={(sensor) => [sensor.display, '{' + sensor.key + '}']}
        render={({ key, display, defaultUnit }) => {
          const unit = binding ? defaultUnit : node.telemetryKey === key ? node.unit : undefined
          const preview = sim.read(key, unit).display
          return (
            <button key={key} aria-current={binding && node.telemetryKey === key} onClick={() => choose(key)}>
              <span>
                {display}
                <code>{binding ? key : '{' + key + '}'}</code>
              </span>
              <span className="reading">{key === 'media.art' ? 'Image' : preview || '—'}</span>
            </button>
          )
        }}
      />
      <div className="row sensor-footer">
        {binding ? (
          <>
            <button disabled={!node.telemetryKey} onClick={() => choose('')}>
              Clear binding
            </button>
            <input
              aria-label="Custom sensor key"
              placeholder="Custom sensor key"
              value={custom}
              onChange={(e) => setCustom(e.target.value)}
            />
            <button
              disabled={!custom.trim() || custom.trim() === node.telemetryKey}
              onClick={() => choose(custom.trim())}
            >
              Use key
            </button>
          </>
        ) : (
          <span>Choose a sensor to insert its value at the cursor.</span>
        )}
        <span className="ml-auto">Preview values come from Sensors.</span>
      </div>
    </>
  )
}
