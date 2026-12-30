import {
  AppWindow,
  ArrowLeftRight,
  Ban,
  Car,
  GalleryHorizontal,
  House,
  Images,
  LayoutGrid,
  MonitorSmartphone,
  Palette,
  PanelTop,
  Radio,
  RadioTower,
  RefreshCw,
  RotateCw,
  Search,
  Shield,
  ShieldCheck,
  SlidersHorizontal,
  Smartphone,
  Snowflake,
  Store,
  TestTubeDiagonal,
  Volume2,
  Zap,
  type LucideIcon,
} from 'lucide-react'
import type { ActionSpec } from '../shared/model.ts'

const extras = ['extraKey', 'extraType', 'extraVal'] as const
const component = ['package', 'class'] as const
const fallback = ['fallbackPackage', 'fallbackClass'] as const
const rootIntent = [...component, 'intentAction', ...extras] as const

function action(
  id: string,
  display: string,
  icon: LucideIcon,
  description: string,
  fields: readonly Exclude<keyof ActionSpec, 'type'>[] = [],
) {
  return { id, display, icon, description, fields }
}

export const actionGroups = [
  {
    name: 'Shortcuts',
    items: [
      action('preset', 'Built-in shortcut', Zap, 'Run a launcher command by name.', ['cmd', 'extraVal']),
      action('goto_page', 'Page navigation', GalleryHorizontal, 'Go to a page by ID, number, next or prev.', [
        'cmd',
      ]),
      action('car_cmd', 'Vehicle control', Car, 'Send a command to the car or media player.', [
        'cmd',
        'extraVal',
      ]),
      action('none', 'No action', Ban, 'Ignore taps on this layer.'),
    ],
  },
  {
    name: 'Apps and screens',
    items: [
      action('launch', 'Launch application', AppWindow, 'Open an Android package or activity.', [
        ...component,
        'intentAction',
        ...fallback,
      ]),
      action('launch_search', 'Find application', Search, 'Find an app by name, ID or package.', [
        'cmd',
        ...component,
        ...fallback,
      ]),
      action(
        'launch_projection',
        'Phone projection',
        MonitorSmartphone,
        'Open Android Auto or CarPlay.',
        component,
      ),
      action('open_drawer', 'App drawer', LayoutGrid, 'Show all available apps.'),
      action('launch_stock', 'Stock home', House, 'Open the original vehicle home screen.'),
      action('launch_climate', 'Climate control', Snowflake, 'Open the climate settings.'),
      action('open_car_controls', 'Car controls', SlidersHorizontal, 'Show the live vehicle controls panel.'),
    ],
  },
  {
    name: 'Themes and appearance',
    items: [
      action('open_themes', 'Manage themes', Palette, 'Open installed themes or the store tab.', ['cmd']),
      action('open_theme_store', 'Theme Store', Store, 'Browse themes online.'),
      action('reload_pack', 'Reload theme', RefreshCw, 'Load the active theme again.'),
      action('toggle_bar', 'Toggle status bar', PanelTop, 'Show or hide the top system bar.'),
      action('toggle_bg', 'Cycle background', Images, 'Switch to the next background effect.'),
      action('cycle_sound', 'Cycle click sound', Volume2, 'Switch to the next tap sound.'),
    ],
  },
  {
    name: 'Switcher and diagnostics',
    items: [
      action(
        'open_switcher',
        'Launcher switcher',
        ArrowLeftRight,
        'Show launcher status and recovery options.',
      ),
      action('switcher_cmd', 'Switcher command', RotateCw, 'Send a command to the launcher switcher.', [
        'cmd',
      ]),
      action(
        'open_stock_tester',
        'Stock button tester',
        TestTubeDiagonal,
        'Test the original vehicle shortcuts.',
      ),
      action('sxm_info', 'Radio diagnostics', Radio, 'Show radio and SiriusXM information.'),
    ],
  },
  {
    name: 'Android intents',
    items: [
      action('broadcast', 'Send broadcast', RadioTower, 'Send an Android intent to a receiver.', [
        'intentAction',
        'package',
        ...extras,
      ]),
      action(
        'root_broadcast',
        'Root broadcast',
        Shield,
        'Send a broadcast with root privileges.',
        rootIntent,
      ),
      action(
        'root_start',
        'Start activity as root',
        Smartphone,
        'Open an Android activity with root privileges.',
        rootIntent,
      ),
      action(
        'root_service',
        'Start service as root',
        ShieldCheck,
        'Start a background service with root privileges.',
        rootIntent,
      ),
    ],
  },
]

const actions = new Map(actionGroups.flatMap((group) => group.items).map((entry) => [entry.id, entry]))

export function actionTypeLabel(type: string) {
  return actions.get(type)?.display ?? type
}

export function fieldsForAction(type = 'none') {
  return actions.get(type)?.fields ?? []
}
