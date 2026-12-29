import { useEffect, useRef, useState } from 'react'
import { Check, Film } from 'lucide-react'
import c from '../presets.ts'
import { api, dataURL, type Pack } from '../api.ts'
import { find } from '../tree.ts'
import type { AssetTarget, Studio } from '../useStudio.ts'
import { animationFolders, animationInfo, imageSource, Media } from '../preview/media.ts'

const isFont = (path: string) => /\.(otf|ttf)$/i.test(path)
const isVideo = (path: string) => /\.(mp4|m4v|webm)$/i.test(path)
const isGif = (path: string) => /\.gif$/i.test(path)

function isAnimation(path: string) {
  return (
    path === 'anim' || (path.startsWith('anim/') && !isGif(path) && !isVideo(path) && !/\.svg$/i.test(path))
  )
}

function assetChoices(assets: string[], kind?: AssetTarget['kind']) {
  const files = assets.filter((path) => !isAnimation(path) && path.includes('/'))
  switch (kind) {
    case 'font':
      return [...c.fontPresets.filter(Boolean), ...files.filter(isFont)]
    case 'frames':
      return animationFolders(assets)
    case 'animation':
      return [...animationFolders(assets), ...files.filter(isGif)]
    case 'gif':
      return files.filter(isGif)
    case 'video':
      return files.filter(isVideo)
    case 'mask':
      return files.filter((path) => /\.png$/i.test(path))
    case 'raster':
    case 'image':
      return files.filter(
        (path) => /\.(png|jpe?g|webp|gif)$/i.test(path) || (kind === 'image' && /\.svg$/i.test(path)),
      )
    default:
      return [...animationFolders(assets), ...files]
  }
}

function assetUrl(key: string, file: string) {
  return '/api/packs/' + key + '/asset?path=' + encodeURIComponent(file)
}

function FontSample({ pack, path }: { pack: Pack; path: string }) {
  const text = useRef<HTMLSpanElement>(null)
  useEffect(() => {
    if (!isFont(path)) return
    const media = new Media((file) => assetUrl(pack.key, file), pack.assets)
    text.current!.style.fontFamily = media.font(path)
    return () => media.close()
  }, [pack, path])
  const family = path.startsWith('sans-serif') ? 'system-ui, sans-serif' : path
  return (
    <span
      ref={text}
      aria-hidden
      className="text-3xl py-2"
      style={{
        fontFamily: isFont(path) ? undefined : family,
        fontWeight: path === 'sans-serif-thin' ? 100 : path === 'sans-serif-light' ? 300 : 400,
        transform: path === 'sans-serif-condensed' ? 'scaleX(.8)' : undefined,
      }}
    >
      Aa 123
    </span>
  )
}

function Thumbnail({ pack, path }: { pack: Pack; path: string }) {
  const image = useRef<HTMLImageElement>(null)
  const { key, assets } = pack
  useEffect(() => {
    const target = image.current!
    const controller = new AbortController()
    const { signal } = controller
    const asset = (file: string) => assetUrl(key, file)
    async function load() {
      let file = path
      if (isAnimation(path)) {
        const { frames } = await animationInfo(path, assets, asset, signal)
        if (!frames.length) return
        file += '/' + frames[0]
      }
      const src = await imageSource(file, asset, signal)
      if (!signal.aborted) target.src = src
    }
    const observer = new IntersectionObserver(([entry]) => {
      if (!entry.isIntersecting) return
      observer.disconnect()
      load().catch(() => {})
    })
    observer.observe(target)
    return () => {
      observer.disconnect()
      controller.abort()
    }
  }, [key, assets, path])
  return <img ref={image} loading="lazy" className="object-contain h-16 w-full" alt="" />
}

export function Assets({ s }: { s: Studio }) {
  const [mode, change] = useState('raw')
  const [filter, search] = useState('')
  const pack = s.pack!
  const target = s.assetTarget
  const [custom, setCustom] = useState(target?.value ?? '')
  const assets = assetChoices(pack.assets, target?.kind)
  const query = filter.trim().toLowerCase()
  const matches = assets.filter((path) => path.toLowerCase().includes(query))
  function choose(path?: string) {
    target!.set(path)
    s.open(undefined)
  }
  function apply(path: string, target: string, fps = 16) {
    s.edit((t) => {
      const node = find(t.root, s.node!.id)!
      if (target === 'wallpaper') {
        if (isAnimation(path)) Object.assign(t.background, { type: 'animated_frames', framesDir: path, fps })
        else if (isGif(path)) Object.assign(t.background, { type: 'animated_gif', gifAsset: path })
        else Object.assign(t.background, { type: 'bitmap', bitmapAsset: path })
      } else if (target === 'card') {
        node.style ??= {}
        if (isAnimation(path) || isGif(path)) Object.assign(node.style, { bgAnimAsset: path, bgAnimFps: fps })
        else node.style.bgBitmapAsset = path
      } else if (target === 'font') {
        node.style ??= {}
        node.style.fontFamily = path
      } else {
        node.icon = path
        if (!path.endsWith('.svg')) node.bitmapAsset = path
        else delete node.bitmapAsset
      }
    })
    s.open(undefined)
  }
  const gallery = (
    <>
      <input
        ref={(input) => {
          if (input && target) input.autofocus = true
        }}
        placeholder="Search assets"
        aria-label="Search assets"
        value={filter}
        onChange={(e) => search(e.target.value)}
      />
      <div className="grid grid-cols-3 gap-2 mt-3">
        {matches.map((path) => {
          const font = isFont(path) || target?.kind === 'font'
          const preview = font ? (
            <FontSample pack={pack} path={path} />
          ) : isVideo(path) ? (
            <Film aria-hidden />
          ) : (
            <Thumbnail pack={pack} path={path} />
          )
          if (target)
            return (
              <button
                key={path}
                className="asset-choice"
                title={path}
                aria-current={target.value === path}
                onClick={() => choose(path)}
              >
                {preview}
                <span className="truncate w-full">{path}</span>
                {target.value === path && <Check aria-hidden />}
              </button>
            )
          const actions = font
            ? ['font']
            : isAnimation(path)
              ? ['wallpaper', 'card']
              : ['icon', 'wallpaper', 'card']
          return (
            <article key={path} className="min-w-0">
              {preview}
              <p className="truncate" title={path}>
                {path}
              </p>
              <div className="row wrap">
                {actions.map((k) => (
                  <button key={k} onClick={() => apply(path, k)}>
                    {k}
                  </button>
                ))}
              </div>
            </article>
          )
        })}
      </div>
      {!matches.length && (
        <p>
          {assets.length
            ? 'No matching assets.'
            : target?.kind === 'video'
              ? 'No video files available. Use Assets to convert a video to frames, then choose a frame folder.'
              : target
                ? 'No compatible assets. Import files in Assets or enter a custom value.'
                : 'No assets yet. Import a file to get started.'}
        </p>
      )}
    </>
  )
  if (target)
    return (
      <>
        <form
          className="row mb-3"
          onSubmit={(e) => {
            e.preventDefault()
            choose(custom || undefined)
          }}
        >
          <input
            aria-label="Custom value"
            placeholder={target.kind === 'font' ? 'Font name or path' : 'Custom asset path'}
            value={custom}
            onChange={(e) => setCustom(e.target.value)}
          />
          <button className="primary" disabled={custom === target.value}>
            Apply
          </button>
          <button type="button" disabled={!target.value} onClick={() => choose()}>
            Use default
          </button>
        </form>
        {gallery}
      </>
    )
  return (
    <>
      <form
        onSubmit={(e) => {
          e.preventDefault()
          const data = new FormData(e.currentTarget)
          const file = data.get('file') as File
          void s.run(async () => {
            const result = await api<{ path: string; assets: string[] }>('packs/' + pack.key + '/asset', {
              ...Object.fromEntries(data),
              file: undefined,
              name: file.name,
              data: await dataURL(file),
              mode,
              ...Object.fromEntries(
                ['width', 'height', 'fps', 'quality', 'maxFrames']
                  .filter((k) => data.has(k))
                  .map((k) => [k, Number(data.get(k))]),
              ),
            })
            s.setPack({ ...pack, assets: result.assets })
            if (mode === 'wallpaper' || mode === 'frames')
              apply(result.path, 'wallpaper', Number(data.get('fps')) || 16)
            else {
              search(result.path)
              s.notifyDialog('Added ' + result.path)
            }
          })
        }}
      >
        <div className="row">
          <select aria-label="Import mode" value={mode} onChange={(e) => change(e.target.value)}>
            <option value="raw">Original image, SVG or font</option>
            <option value="image">Resize image</option>
            <option value="wallpaper">Set wallpaper</option>
            <option value="frames">GIF or video to frames</option>
          </select>
          <input required type="file" name="file" />
        </div>
        {mode !== 'raw' && (
          <div key={mode} className="row">
            {Object.entries(
              mode === 'frames'
                ? { width: 960, height: 360, fps: 16, quality: 82, maxFrames: 96 }
                : mode === 'image'
                  ? { width: 960 }
                  : { width: 1920, height: 720, quality: 88 },
            ).map(([key, val]) => (
              <label key={key}>
                {key}
                <input name={key} required min="1" type="number" defaultValue={val} />
              </label>
            ))}
          </div>
        )}
        {mode === 'frames' && <p>Video conversion uses FFmpeg from your PATH.</p>}
        <div className="row my-3">
          <button className="primary">Import asset</button>
          <button
            type="button"
            onClick={() => {
              if (confirm('Save this theme and permanently delete its unused assets?'))
                void s.run(async () => {
                  const revision = await s.save()
                  const r = await api<{ deleted: number }>('packs/' + pack.key + '/clean', { revision })
                  await s.load(pack.key)
                  s.notifyDialog('Removed ' + r.deleted + ' unused files.')
                })
            }}
          >
            Clean unused files
          </button>
        </div>
      </form>
      {gallery}
    </>
  )
}
