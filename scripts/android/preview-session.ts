import type { StudioPreview } from '../../studio/backend/app.ts'
import { snapshot } from '../../studio/backend/packs-files.ts'
import { zipSync } from 'fflate'
import { record, maxText } from '../../studio/backend/packs-archive.ts'
import { layoutFrom } from '../../studio/backend/packs-layout.ts'
import type { AndroidPreview } from '../../studio/shared/android-preview.ts'
import type { LayoutNode } from '../../studio/shared/model.ts'

export function emulatorSerial(list: string, selected?: string) {
  const available = list.split(/\r?\n/).flatMap((line) => {
    const match = /^(emulator-\d+)\s+device\b/.exec(line)
    return match ? [match[1]] : []
  })
  if (selected && !available.includes(selected))
    throw Error('Expected a running emulator (emulator-NNNN) for the argument or ANDROID_SERIAL.')
  if (!available.length) throw Error('Start an Android emulator (API 28+) and retry.')
  if (!selected && available.length > 1) throw Error('Set ANDROID_SERIAL to one of: ' + available.join(', '))
  return selected || available[0]
}

type Publish = (name: 'pack.zip' | 'state.json', bytes: Buffer) => Promise<void>

// A pack change or upload gets a fresh assetVersion. Layout edits and sensor changes reuse the
// already extracted files, even when they arrive while the initial transfer is still in progress.
export function previewSession(publish: Publish): StudioPreview {
  return (api, workspace) => {
    let currentAssets = ''
    let pending: AndroidPreview | undefined
    let running: Promise<void> | undefined

    async function drain() {
      try {
        while (pending) {
          const state = pending
          pending = undefined
          const assets = JSON.stringify([state.key, state.assetVersion])
          if (assets !== currentAssets) {
            const pack = snapshot(workspace, state.key)
            await publish('pack.zip', Buffer.from(zipSync(Object.fromEntries(pack.assets), { level: 0 })))
            currentAssets = assets
          }
          if (pending) continue
          // Android pagers tag each child with its layout id, including button-only pages.
          const pages: Record<string, boolean> = Object.create(null)
          function visit(node: LayoutNode) {
            if (node.layout === 'pager') {
              const children = node.children ?? []
              const index = Math.max(0, Math.min(state.pages[node.id] ?? 0, children.length - 1))
              if (children.length) pages[children[index].id] = true
            }
            node.children?.forEach(visit)
          }
          visit(state.layout.root)
          const { layout, telemetry } = state
          await publish('state.json', Buffer.from(JSON.stringify({ assets, layout, telemetry, pages })))
        }
      } finally {
        running = undefined
      }
    }

    api.post<{ Body: AndroidPreview }>('/api/android-preview', { bodyLimit: maxText }, async (req) => {
      const body = req.body
      record(body)
      if (typeof body.key !== 'string' || typeof body.assetVersion !== 'string')
        throw Error('Missing preview theme or asset version.')
      if (
        !Object.values(record(body.pages)).every(Number.isSafeInteger) ||
        !Object.values(record(body.telemetry)).every((v) => typeof v === 'string')
      )
        throw Error('Invalid preview page or sensor value.')
      pending = { ...body, layout: layoutFrom(body.layout) }
      await (running ??= Promise.resolve().then(drain))
      return { ok: true }
    })
  }
}
