import {
  AppWindow,
  Armchair,
  BatteryCharging,
  Car,
  CircleUser,
  Disc3,
  Fan,
  House,
  LayoutGrid,
  MonitorSmartphone,
  Music,
  Navigation,
  Play,
  Power,
  Radio,
  Settings,
  SkipBack,
  SkipForward,
  Snowflake,
  Store,
  Thermometer,
  Volume2,
  Wind,
  Zap,
  type LucideIcon,
} from 'lucide-react'
import catalog from '../presets.ts'
import { find } from '../tree.ts'
import type { Studio } from '../useStudio.ts'
import { CatalogBrowser, groupCatalog } from './CatalogBrowser.tsx'

type Preset = (typeof catalog.actionPresets)[number]

const icons: Record<string, LucideIcon> = {
  'icons/apps.svg': LayoutGrid,
  'icons/ev.svg': Zap,
  'icons/climate.svg': Snowflake,
  'icons/projection.svg': MonitorSmartphone,
  'icons/navi.svg': Navigation,
  'icons/stock.svg': AppWindow,
  'icons/power.svg': Power,
  'icons/settings.svg': Settings,
  'icons/home.svg': House,
  'icons/play.svg': Play,
  'icons/skip_next.svg': SkipForward,
  'icons/skip_prev.svg': SkipBack,
  'icons/disc.svg': Disc3,
  'icons/radio.svg': Radio,
  'icons/media.svg': Music,
  'icons/store.svg': Store,
  'icons/car.svg': Car,
  'icons/temp.svg': Thermometer,
  'icons/defrost.svg': Wind,
  'icons/fan.svg': Fan,
  'icons/user.svg': CircleUser,
  'icons/seat.svg': Armchair,
  'icons/steering.svg': Car,
  'icons/volume.svg': Volume2,
  'icons/battery.svg': BatteryCharging,
}

const groups = groupCatalog(catalog.actionPresets, (header) => ({
  section: header.startsWith('LIVE CAR CONTROLS') ? 'Live car controls' : undefined,
  name: header
    .replace(/^LIVE CAR CONTROLS — /, '')
    .toLowerCase()
    .replace(/\b(ev|ac|hvac)\b/g, (word) => word.toUpperCase())
    .replace(/^./, (letter) => letter.toUpperCase()),
}))

export function ActionPresets({ s }: { s: Studio }) {
  const action = s.node?.action

  function apply(preset: Preset) {
    s.edit((theme) => {
      const node = find(theme.root, s.node!.id)!
      node.action = { type: preset.actionType, cmd: preset.cmd }
      if (preset.defaultIcon) node.icon = preset.defaultIcon
      if (preset.defaultTitle) node.title = preset.defaultTitle
      if (preset.defaultSubtitle) node.subtitle = preset.defaultSubtitle
      if (preset.defaultSensorKey) node.telemetryKey = preset.defaultSensorKey
    })
    s.open(undefined)
  }

  return (
    <CatalogBrowser
      item="preset"
      placeholder="Search by name, command or type"
      groups={groups}
      keywords={(preset) => [preset.cmd, preset.actionType]}
      option={(preset) => ({
        code: preset.cmd || preset.actionType,
        icon: icons[preset.defaultIcon] ?? LayoutGrid,
        current: action?.type === preset.actionType && (action.cmd ?? '') === preset.cmd,
      })}
      onChoose={apply}
    />
  )
}
