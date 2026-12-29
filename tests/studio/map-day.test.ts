import { strict as assert } from 'node:assert'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import { dayTheme } from '../../studio/frontend/preview/day.ts'
import { mapLook } from '../../studio/frontend/preview/liveMap.ts'
import type { Theme } from '../../studio/shared/model.ts'

test('day overrides change nested visuals and leave layout, empty overrides, and night assets alone', () => {
  const theme: Theme = JSON.parse(readFileSync('android/app/assets/packs/default/layout.json', 'utf8'))
  theme.background.type = 'animated_frames'
  theme.background.day = { framesDir: 'anim/day', type: 'solid', primaryColor: ' ' }
  theme.root = {
    id: 'page',
    layout: 'freeform',
    style: { bgAnimAsset: 'anim/night', bgDimAlpha: 90 },
    day: { style: { bgBitmapAsset: 'img/day.png', bgDimAlpha: 0 } },
    children: [
      {
        id: 'image',
        kind: 'image',
        icon: 'icons/night.svg',
        bitmapAsset: 'img/night.png',
        style: { textColor: '#010101', titleSizePx: 42 },
        day: { icon: ' ', bitmapAsset: 'img/day.png', style: { textColor: '#eeeeee', titleSizePx: 12 } },
      },
    ],
  }
  const day = dayTheme(theme)
  assert.equal(day.background.type, 'animated_frames')
  assert.equal(day.background.framesDir, 'anim/day')
  assert.equal(day.background.primaryColor, theme.background.primaryColor)
  assert.equal(day.root.style?.bgAnimAsset, undefined)
  assert.equal(day.root.style?.bgDimAlpha, 0)
  assert.equal(day.root.style?.bgBitmapAsset, 'img/day.png')
  const image = day.root.children![0]
  assert.equal(image.icon, 'icons/night.svg')
  assert.equal(image.bitmapAsset, 'img/day.png')
  assert.equal(image.style?.textColor, '#eeeeee')
  assert.equal(image.style?.titleSizePx, 42)
  assert.equal(theme.root.children![0].bitmapAsset, 'img/night.png')
  assert.equal(theme.root.style?.bgAnimAsset, 'anim/night')
})

test('map source filtering and day tint selection follow the widget and car settings', () => {
  const style = {
    mapMask: 'shared.png',
    phoneDayColorMatrix: Array(20).fill(1),
    carColorMatrix: Array(20).fill(2),
  }
  const node = { id: 'map', kind: 'live_map', style }
  assert.equal(mapLook(node, 'none', false), undefined)
  assert.equal(mapLook({ ...node, mapSource: 'phone' }, 'car', false), undefined)
  assert.equal(mapLook(node, 'phone', false)?.matrix, undefined)
  assert.deepEqual(mapLook(node, 'phone', true)?.matrix, style.phoneDayColorMatrix)
  assert.equal(mapLook(node, 'car', true)?.mask, 'shared.png')
  assert.deepEqual(mapLook(node, 'car', true)?.matrix, style.carColorMatrix)
})
