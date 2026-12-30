import {
  Clock,
  Component,
  Eye,
  FileImage,
  GalleryHorizontal,
  Gauge,
  Grid2X2,
  Image,
  LayoutPanelTop,
  Map,
  MousePointerClick,
  Sun,
  Move,
  Palette,
  Play,
  SquarePadding,
  SwatchBook,
  Type,
  Wallpaper,
  type LucideIcon,
} from 'lucide-react'
import type { WidgetCapabilities } from '../shared/widgets.ts'
import type { AnimSpeedSpec, LayoutNode, Theme } from '../shared/model.ts'

type Sources = {
  dayBackground: Theme['background']
  day: NonNullable<LayoutNode['day']>
  dayStyle: NonNullable<LayoutNode['style']>
  layer: LayoutNode
  theme: Theme
} & Pick<Theme, 'background' | 'tokens'> &
  Required<Pick<LayoutNode, 'style' | 'action' | 'animation' | 'indicator'>>
export type Section = keyof Sources
type Group = {
  [S in Section]: {
    source: S
    title: string
    icon: LucideIcon
    open?: boolean
    rows: (keyof Sources[S] | [keyof Sources[S], keyof Sources[S]])[]
  }
}[Section]

type SpeedField = keyof AnimSpeedSpec
export const speedRows: (SpeedField | [SpeedField, SpeedField])[] = [
  'animSpeedKey',
  'animSpeedRange',
  ['animMinFps', 'animMaxFps'],
]

const themeGroups: Group[] = [
  {
    source: 'theme',
    title: 'Theme details',
    icon: LayoutPanelTop,
    open: true,
    rows: [
      'name',
      'id',
      'author',
      'category',
      'description',
      ['version', 'revision'],
      'minAppVersion',
      'compatibleVersions',
      ['referenceWidth', 'referenceHeight'],
    ],
  },
  {
    source: 'background',
    title: 'Background',
    icon: Wallpaper,
    rows: [
      'type',
      'primaryColor',
      'secondaryColor',
      'accentColor',
      'secondaryAccentColor',
      'dimColor',
      'bitmapAsset',
      'framesDir',
      'gifAsset',
      ['fps', 'speed'],
      ...speedRows,
    ],
  },
  {
    source: 'dayBackground',
    title: 'Day background',
    icon: Sun,
    rows: [
      'primaryColor',
      'secondaryColor',
      'accentColor',
      'secondaryAccentColor',
      'dimColor',
      'bitmapAsset',
      'framesDir',
      'gifAsset',
      ...speedRows,
    ],
  },
  {
    source: 'tokens',
    title: 'Tokens',
    icon: SwatchBook,
    rows: [
      ['speedUnit', 'tempUnit'],
      'soundMode',
      'showSystemBar',
      'cornerRadiusPx',
      'accentColor',
      'okColor',
      'warnColor',
      'dangerColor',
    ],
  },
]

function layerGroups(panel: boolean, icons = true): Group[] {
  return [
    panel
      ? {
          source: 'layer',
          title: 'Panel',
          icon: LayoutPanelTop,
          open: true,
          rows: ['id', 'layout', 'pageTitle'],
        }
      : {
          source: 'layer',
          title: 'Widget',
          icon: Component,
          open: true,
          rows: ['id', 'kind', 'title', 'subtitle'],
        },
    {
      source: 'layer',
      title: 'Position & size',
      icon: Move,
      open: true,
      rows: [['horizontalAlign', 'verticalAlign'], 'bounds', ['width', 'height']],
    },
    { source: 'layer', title: 'Spacing', icon: SquarePadding, rows: ['marginPx', 'paddingPx'] },
    {
      source: 'layer',
      title: 'Grid & flex',
      icon: Grid2X2,
      rows: panel
        ? [['columns', 'rows'], 'gapPx', ['colSpan', 'rowSpan'], 'flexWeight']
        : [['colSpan', 'rowSpan'], 'flexWeight'],
    },
    {
      source: 'style',
      title: 'Appearance',
      icon: Palette,
      rows: [
        ['opacity', 'transparent'],
        'bgColor',
        'bgEndColor',
        'gradientAngle',
        'accentColor',
        'pressedColor',
        'borderColor',
        ['borderWidthPx', 'cornerRadiusPx'],
        'paddingPx',
      ],
    },
    {
      source: 'style',
      title: 'Typography',
      icon: Type,
      rows: [
        'fontFamily',
        ['fontWeight', 'fontItalic'],
        ['titleSizePx', 'subtitleSizePx'],
        ['textAlign', 'verticalAlign'],
        'textColor',
        'subTextColor',
      ],
    },
    {
      source: 'style',
      title: 'Icon & background',
      icon: Image,
      rows: [
        'iconTint',
        'iconSizePx',
        'bgBitmapAsset',
        'bgAnimAsset',
        ['bgAnimFps', 'bgDimAlpha'],
        ...speedRows,
      ],
    },
    ...(panel ? panelGroups : widgetGroups(icons)),
    {
      source: 'dayStyle',
      title: 'Day appearance',
      icon: Sun,
      rows: [
        'bgColor',
        'bgEndColor',
        'pressedColor',
        'borderColor',
        'accentColor',
        'textColor',
        'subTextColor',
        'iconTint',
        'bgBitmapAsset',
        'bgAnimAsset',
        'bgDimAlpha',
        ...speedRows,
      ],
    },
    { source: 'layer', title: 'Visibility', icon: Eye, rows: ['visibleWhen', 'hideMode'] },
    {
      source: 'action',
      title: 'Action',
      icon: MousePointerClick,
      rows: ['type'],
    },
    {
      source: 'animation',
      title: 'Animation',
      icon: Play,
      rows: ['pressScale', ['enterDelayMs', 'enterDurationMs'], 'idleEffect', ['idleSpeed', 'idleIntensity']],
    },
    {
      source: 'indicator',
      title: 'Page indicator',
      icon: GalleryHorizontal,
      rows: [
        ['mode', 'align'],
        'activeFillColor',
        'inactiveFillColor',
        'activeBorderColor',
        'inactiveBorderColor',
        'activeTextColor',
        'inactiveTextColor',
        'fontFamily',
        ['fontWeight', 'fontItalic'],
        'textSizePx',
        ['cornerRadiusPx', 'borderWidthPx'],
        'gapPx',
        ['padXPx', 'padYPx'],
        ['dotWidthPx', 'dotHeightPx'],
        'activeDotWidthPx',
      ],
    },
  ]
}

const panelGroups: Group[] = [
  { source: 'layer', title: 'Paging', icon: GalleryHorizontal, rows: [['swipeEnabled', 'showDots']] },
]
function widgetGroups(icons: boolean): Group[] {
  const images: Group[] = icons
    ? [{ source: 'day', title: 'Day image', icon: Sun, rows: ['icon', 'bitmapAsset'] }]
    : []
  return [
    {
      source: 'layer',
      title: 'Content',
      icon: FileImage,
      rows: [
        'badgeText',
        ...(icons ? (['icon', 'animIcon', 'bitmapAsset', 'scaleType'] as const) : []),
        ['showText', 'wrapText'],
        'maxLines',
      ],
    },
    ...images,
    {
      source: 'layer',
      title: 'Data source',
      icon: Gauge,
      rows: ['telemetryKey', ['minValue', 'maxValue'], 'unit', 'orientation'],
    },
  ]
}

const extras = ['extraKey', 'extraType', 'extraVal'] as const
const component = ['package', 'class'] as const
const fallback = ['fallbackPackage', 'fallbackClass'] as const
const rootIntent = [...component, 'intentAction', ...extras] as const
const actionFields: Record<string, readonly (keyof Sources['action'])[]> = {
  none: [],
  preset: ['cmd', 'extraVal'],
  goto_page: ['cmd'],
  car_cmd: ['cmd', 'extraVal'],
  switcher_cmd: ['cmd'],
  open_themes: ['cmd'],
  launch: [...component, 'intentAction', ...fallback],
  launch_search: ['cmd', ...component, ...fallback],
  launch_projection: component,
  broadcast: ['intentAction', 'package', ...extras],
  root_broadcast: rootIntent,
  root_start: rootIntent,
  root_service: rootIntent,
  launch_climate: [],
  launch_stock: [],
  sxm_info: [],
  open_drawer: [],
  open_theme_store: [],
  open_switcher: [],
  open_stock_tester: [],
  open_car_controls: [],
  toggle_bar: [],
  cycle_sound: [],
  toggle_bg: [],
  reload_pack: [],
}
export const actionTypes = Object.keys(actionFields)
export function fieldsForAction(type = 'none') {
  return Object.hasOwn(actionFields, type) ? actionFields[type] : []
}

const panelProperties = layerGroups(true)
const widgetProperties = layerGroups(false)
const textProperties = layerGroups(false, false)

const clockProperties: Group[] = [
  {
    source: 'layer',
    title: 'Clock settings',
    icon: Clock,
    open: true,
    rows: ['clockFormat', 'clockUppercase', 'showDate'],
  },
  ...textProperties,
]

const mapProperties: Group[] = [
  {
    source: 'layer',
    title: 'Live map',
    icon: Map,
    open: true,
    rows: ['mapSource', 'bitmapAsset', 'icon', 'scaleType'],
  },
  {
    source: 'style',
    title: 'Map masks and tints',
    icon: Palette,
    rows: [
      'mapMask',
      'mapMaskCar',
      'phoneColorMatrix',
      'phoneDayColorMatrix',
      'carColorMatrix',
      'carDayColorMatrix',
    ],
  },
  {
    source: 'dayStyle',
    title: 'Day map masks',
    icon: Sun,
    rows: ['mapMask', 'mapMaskCar'],
  },
  ...widgetProperties.filter((group) => group.title !== 'Content'),
]

export function propertyGroups(showTheme: boolean, node: LayoutNode, capabilities: WidgetCapabilities) {
  if (showTheme) return themeGroups
  if (node.layout) return panelProperties
  if (capabilities.properties === 'clock') return clockProperties
  if (capabilities.properties === 'map') return mapProperties
  return capabilities.icons === false ? textProperties : widgetProperties
}
