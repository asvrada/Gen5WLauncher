import { useId, useRef, useState } from 'react'
import {
  AlignStartVertical,
  AlignCenterVertical,
  AlignEndVertical,
  AlignStartHorizontal,
  AlignCenterHorizontal,
  AlignEndHorizontal,
  Braces,
  FileImage,
  Film,
  FolderOpen,
  Image,
  Italic,
  TextAlignCenter,
  TextAlignEnd,
  TextAlignStart,
  Type,
  ChevronRight,
  Gauge,
  LayoutGrid,
  Layers,
  type LucideIcon,
} from 'lucide-react'
import type { LayoutNode, Theme } from '../shared/model.ts'
import { panelProperties, themeGroups, widgetProperties, type Section } from './inspectorGroups.ts'
import c from './presets.ts'
import type { AssetTarget, ValueTarget } from './useStudio.ts'
import {
  find,
  layouts,
  parent,
  walk,
  move,
  moveTargets,
  separateWidget,
  replaceLayer,
  wrapInPanel,
} from './tree.ts'

type Attr = string | number | number[] | boolean | undefined
type Edit = (change: (theme: Theme) => void, id?: string) => void
type Segment = [value: string | boolean, title: string, icon: LucideIcon]
const segments: Record<string, Segment[]> = {
  horizontalAlign: [
    ['left', 'Align left', AlignStartVertical],
    ['center', 'Align center', AlignCenterVertical],
    ['right', 'Align right', AlignEndVertical],
  ],
  verticalAlign: [
    ['top', 'Align top', AlignStartHorizontal],
    ['center', 'Align middle', AlignCenterHorizontal],
    ['bottom', 'Align bottom', AlignEndHorizontal],
  ],
  textAlign: [
    ['left', 'Align text left', TextAlignStart],
    ['center', 'Align text center', TextAlignCenter],
    ['right', 'Align text right', TextAlignEnd],
  ],
  textVerticalAlign: [
    ['top', 'Align text top', AlignStartHorizontal],
    ['center', 'Align text middle', AlignCenterHorizontal],
    ['bottom', 'Align text bottom', AlignEndHorizontal],
  ],
  align: [
    ['left', 'Align indicator left', AlignStartVertical],
    ['center', 'Align indicator center', AlignCenterVertical],
    ['right', 'Align indicator right', AlignEndVertical],
  ],
  fontItalic: [
    [false, 'Upright', Type],
    [true, 'Italic', Italic],
  ],
}
type AssetField = [kind: AssetTarget['kind'], icon: LucideIcon]
const assetFields: Partial<Record<Section, Record<string, AssetField>>> = {
  layer: {
    icon: ['image', Image],
    animIcon: ['animation', Film],
    bitmapAsset: ['image', FileImage],
  },
  style: {
    fontFamily: ['font', Type],
    bgBitmapAsset: ['raster', FileImage],
    bgAnimAsset: ['animation', Film],
  },
  indicator: { fontFamily: ['font', Type] },
  background: {
    bitmapAsset: ['raster', FileImage],
    framesDir: ['frames', FolderOpen],
    gifAsset: ['gif', Film],
    videoAsset: ['video', Film],
  },
}
const booleans = 'transparent showText wrapText swipeEnabled showDots showSystemBar'.split(' ')
const numbers =
  'revision referenceWidth referenceHeight width height flexWeight columns rows colSpan rowSpan minValue maxValue maxLines opacity gradientAngle bgAnimFps bgDimAlpha extraIntValue pressScale enterDelayMs enterDurationMs idleSpeed idleIntensity speed fps'.split(
    ' ',
  )
const choices: Record<string, string[]> = {
  layout: layouts,
  kind: c.widgetKinds,
  category: c.themeCategories,
  speedUnit: ['mph', 'kmh'],
  tempUnit: ['F', 'C'],
  soundMode: ['system', 'soft', 'off'],
  orientation: ['horizontal', 'vertical'],
  scaleType: ['fit', 'cover'],
  idleEffect: c.idleEffects,
  mode: ['dots', 'numbers', 'pills', 'none'],
  hideMode: ['hidden', 'collapse'],
  fontWeight: ['normal', 'bold', 'light', 'medium'],
  extraType: ['string', 'int', 'boolean', 'float'],
}
const fieldLabels: Record<string, string> = {
  width: 'Layout Width',
  height: 'Layout Height',
  cmd: 'Command',
  bgColor: 'Fill Color',
  bgEndColor: 'Gradient End',
  bgBitmapAsset: 'Background Image',
  bgAnimAsset: 'Animated Background',
  bgAnimFps: 'Frame Rate (fps)',
  bgDimAlpha: 'Dim Opacity',
  animIcon: 'Animated Icon',
  framesDir: 'Frame Folder',
  gifAsset: 'GIF Asset',
  colSpan: 'Column Span',
  enterDelayMs: 'Delay (ms)',
  enterDurationMs: 'Duration (ms)',
}
const label = (k: string) =>
  fieldLabels[k] ??
  k
    .replace(/([A-Z])/g, ' $1')
    .replace(/^./, (a) => a.toUpperCase())
    .replace(/ Px$/, ' (px)')

type DynamicField = Exclude<ValueTarget['field'], 'telemetryKey'>
const textWidgets = ['text', 'sensor', 'label', 'action_pill', 'tile']
const dynamicWidgets: Record<DynamicField, string[]> = {
  title: [...textWidgets, 'progress_bar'],
  subtitle: textWidgets,
  badgeText: ['tile'],
}

function BrowseButton({
  icon: Icon,
  label,
  value,
  onClick,
}: {
  icon: LucideIcon
  label: string
  value?: string
  onClick: () => void
}) {
  return (
    <button
      className="browse-catalog"
      aria-label={label}
      aria-haspopup="dialog"
      title={value || label}
      onClick={onClick}
    >
      <Icon aria-hidden />
      <span className="truncate">{value || label}</span>
      <ChevronRight className="ml-auto" aria-hidden />
    </button>
  )
}

function DynamicTextField({
  name,
  value,
  set,
  browseValues,
}: {
  name: DynamicField
  value: string
  set: (text: string) => void
  browseValues: (target: ValueTarget) => void
}) {
  const id = useId()
  const input = useRef<HTMLInputElement>(null)
  const visited = useRef(false)
  const title = 'Insert dynamic value in ' + label(name)
  return (
    <div className="field">
      <label htmlFor={id}>{label(name)}</label>
      <div className="flex items-center gap-1">
        <input
          id={id}
          ref={input}
          value={value}
          placeholder="Default"
          onFocus={() => {
            visited.current = true
          }}
          onChange={(e) => set(e.target.value)}
        />
        <button
          className="insert-value"
          title={title}
          aria-label={title}
          aria-haspopup="dialog"
          onClick={() => {
            const field = input.current!
            const start = visited.current ? field.selectionStart! : value.length
            const end = visited.current ? field.selectionEnd! : value.length
            browseValues({ field: name, input: field, start, end })
          }}
        >
          <Braces aria-hidden />
        </button>
      </div>
    </div>
  )
}

function Field({
  name,
  value,
  set,
  options,
  section,
}: {
  name: string
  value: Attr
  set: (v: Attr) => void
  options?: string[]
  section: Section
}) {
  const id = useId()
  const current = String(value ?? '')
  const common = { id, 'aria-label': label(name) }
  const number = numbers.includes(name) || name.endsWith('Px')
  const vec = ['bounds', 'paddingPx', 'marginPx'].includes(name)
  const color = /Color$|Tint$/.test(name)
  const buttons = segments[section === 'style' && name === 'verticalAlign' ? 'textVerticalAlign' : name]
  if (buttons && (!current || buttons.some(([option]) => value === option))) {
    const axis = section === 'layer' ? (name === 'horizontalAlign' ? 'Horizontal' : 'Vertical') : undefined
    return (
      <div className="field" role="group" aria-label={axis ? axis + ' alignment' : label(name)}>
        <span>{axis ?? label(name)}</span>
        <div className="alignment">
          {buttons.map(([option, title, Icon]) => {
            const active = value === option
            return (
              <button
                key={title}
                aria-label={title}
                aria-pressed={active}
                title={active ? title + ' · Click to reset' : title}
                onClick={() => set(active ? undefined : option)}
              >
                <Icon aria-hidden />
              </button>
            )
          })}
        </div>
      </div>
    )
  }
  if (buttons) options = buttons.map(([option]) => String(option))
  if (vec) {
    const bounds = name === 'bounds'
    const sides = bounds ? ['X', 'Y', 'W', 'H'] : ['Left', 'Top', 'Right', 'Bottom']
    return (
      <fieldset className="vector">
        <legend>{bounds ? 'Freeform bounds' : label(name)}</legend>
        <div className="property-pair">
          {sides.map((key, i) => (
            <label key={key}>
              {key}
              <input
                aria-label={label(name) + ' ' + key}
                type="number"
                placeholder="–"
                value={Array.isArray(value) ? (value[i] ?? '') : ''}
                onChange={(e) => {
                  const v = Array.isArray(value) ? [...value] : bounds ? [0, 0, 200, 100] : [0, 0, 0, 0]
                  v[i] = Number(e.target.value)
                  set(v)
                }}
              />
            </label>
          ))}
        </div>
      </fieldset>
    )
  }
  return (
    <div className={name === 'description' ? 'field stacked' : 'field'}>
      <label htmlFor={id}>{name === 'id' ? 'ID' : label(name)}</label>
      {booleans.includes(name) ? (
        <select
          {...common}
          value={current}
          onChange={(e) => set(e.target.value === '' ? undefined : e.target.value === 'true')}
        >
          <option value="">Default</option>
          <option value="true">On</option>
          <option value="false">Off</option>
        </select>
      ) : options ? (
        <select {...common} value={current} onChange={(e) => set(e.target.value || undefined)}>
          <option value="">Default</option>
          {Array.from(new Set([current, ...options]))
            .filter(Boolean)
            .map((x) => (
              <option key={x}>{x}</option>
            ))}
        </select>
      ) : (
        <div className="flex items-center gap-1">
          {color && (
            <input
              type="color"
              aria-label={'Pick ' + label(name)}
              value={/^#([\da-f]{2})?[\da-f]{6}$/i.test(current) ? '#' + current.slice(-6) : '#000000'}
              onChange={(e) =>
                set('#' + (current.length === 9 ? current.slice(1, 3) : 'FF') + e.target.value.slice(1))
              }
            />
          )}
          <input
            {...common}
            title={name === 'description' ? current : undefined}
            value={current}
            type={number ? 'number' : 'text'}
            step="any"
            placeholder="Default"
            onChange={(e) =>
              set(number ? (e.target.value === '' ? undefined : Number(e.target.value)) : e.target.value)
            }
          />
        </div>
      )}
    </div>
  )
}
export function Inspector({
  theme,
  node,
  edit,
  select,
  showTheme,
  browsePresets,
  browse,
}: {
  theme: Theme
  node: LayoutNode
  edit: Edit
  select: (id: string) => void
  showTheme: boolean
  browsePresets: () => void
  browse: (target: ValueTarget | AssetTarget) => void
}) {
  const [error, fail] = useState('')
  const container = parent(theme.root, node.id)
  const groups = showTheme ? themeGroups : node.layout ? panelProperties : widgetProperties
  function target(t: Theme, key: Section, create = false) {
    if (key === 'theme') return t
    if (key === 'background' || key === 'tokens') return t[key]
    const n = create ? find(t.root, node.id)! : node
    if (key === 'layer') return n
    if (create && !n[key]) Object.assign(n, { [key]: key === 'action' ? { type: 'none' } : {} })
    return n[key] ?? {}
  }
  function field(s: Section, name: string) {
    if (name === 'telemetryKey') {
      return (
        <div className="field stacked">
          <span>Telemetry Key</span>
          <BrowseButton
            icon={Gauge}
            label="Choose sensor"
            value={node.telemetryKey}
            onClick={() => browse({ field: name })}
          />
        </div>
      )
    }
    const v = (target(theme, s) as Record<string, Attr>)[name]
    const options =
      name === 'type'
        ? s === 'background'
          ? [...c.backgroundTypes, 'video']
          : [
              ...new Set([
                ...c.actionPresets.map((a) => a.actionType),
                'launch',
                'intent',
                'root_start',
                'root_service',
              ]),
            ]
        : choices[name]
    function change(value: Attr) {
      fail('')
      if (name === 'id' && s === 'layer') {
        if (typeof value !== 'string' || !value || find(theme.root, value)) {
          fail('Choose a unique layer ID.')
          return
        }
      }
      edit(
        (t) => {
          const obj = target(t, s, true)
          if (value === undefined) Reflect.deleteProperty(obj, name)
          else
            Reflect.set(
              obj,
              name,
              name === 'compatibleVersions'
                ? String(value)
                    .split(',')
                    .map((x) => x.trim())
                : value,
            )
          if (name === 'id' && s === 'layer') {
            for (const layer of walk(t.root))
              if (layer.action?.type === 'goto_page' && layer.action.cmd === node.id)
                layer.action.cmd = String(value)
          }
        },
        name === 'id' && s === 'layer' ? String(value) : undefined,
      )
    }
    const asset = assetFields[s]?.[name]
    if (asset) {
      const [kind, Icon] = asset
      const title = 'Choose ' + label(name)
      const value = String(v ?? '')
      return (
        <div className="field stacked">
          <span>{label(name)}</span>
          <BrowseButton
            icon={Icon}
            label={title}
            value={value || 'Default'}
            onClick={() => browse({ kind, label: title, value, set: change })}
          />
        </div>
      )
    }
    if (
      s === 'layer' &&
      (name === 'title' || name === 'subtitle' || name === 'badgeText') &&
      dynamicWidgets[name].includes(node.kind ?? 'tile')
    ) {
      return (
        <DynamicTextField
          key={node.id}
          name={name}
          value={node[name] ?? ''}
          set={change}
          browseValues={browse}
        />
      )
    }
    return (
      <>
        {name === 'visibleWhen' && (
          <select
            aria-label="Visibility preset"
            value=""
            onChange={(e) => change(c.visibilityPresets[Number(e.target.value)].expression)}
          >
            <option value="" disabled>
              Visibility preset…
            </option>
            {c.visibilityPresets.map((p, i) => (
              <option key={i} value={i}>
                {p.display}
              </option>
            ))}
          </select>
        )}
        <Field section={s} name={name} value={v} options={options} set={change} />
      </>
    )
  }
  return (
    <div className="inspector">
      {error && <p role="alert">{error}</p>}
      {groups.map(({ source: s, title, icon: Icon, open, rows }) => (
        <details key={title} className="property-section" open={open}>
          <summary>
            <Icon aria-hidden />
            {title}
            <ChevronRight aria-hidden />
          </summary>
          {s === 'action' && (
            <>
              <BrowseButton icon={LayoutGrid} label="Browse presets" onClick={browsePresets} />
              {node.action?.type === 'launch_search' && (
                <details>
                  <summary>App search help</summary>
                  <p className="whitespace-pre-line">{c.appSearchHelpText}</p>
                </details>
              )}
            </>
          )}
          {rows.map((row) =>
            Array.isArray(row) ? (
              <div className="property-pair" key={row[0]}>
                {field(s, row[0])}
                {field(s, row[1])}
              </div>
            ) : (
              <div key={row}>{field(s, row)}</div>
            ),
          )}
        </details>
      ))}
      {!showTheme && container && (
        <details className="property-section">
          <summary>
            <Layers aria-hidden />
            Organize layer
            <ChevronRight aria-hidden />
          </summary>
          <label className="field">
            Move to panel
            <select
              value={container.id}
              onChange={(e) => {
                edit((t) => move(t.root, node.id, e.target.value))
                select(e.target.value)
              }}
            >
              {moveTargets(theme.root, node).map((p) => (
                <option key={p.id}>{p.id}</option>
              ))}
            </select>
          </label>
          <div className="row wrap">
            <button
              onClick={() => {
                const group = wrapInPanel(node)
                edit((t) => replaceLayer(t.root, node.id, group), group.id)
              }}
            >
              Wrap in panel
            </button>
            {!node.layout && (
              <button
                onClick={() => {
                  const group = separateWidget(node)
                  edit((t) => replaceLayer(t.root, node.id, group))
                }}
              >
                Break apart
              </button>
            )}
          </div>
        </details>
      )}
    </div>
  )
}
