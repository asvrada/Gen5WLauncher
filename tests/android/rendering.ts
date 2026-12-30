import { expect, type Page } from '@playwright/test'
import { mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import sharp from 'sharp'

type Probe = [x: number, y: number, color: string]

// PreviewActivity centers and scales the launcher's 1920 x 720 surface to the emulator.
async function sample(png: Buffer, points: Probe[]) {
  const {
    data,
    info: { width, height },
  } = await sharp(png).removeAlpha().raw().toBuffer({ resolveWithObject: true })
  const scale = Math.min(width / 1920, height / 720)
  return points.map(([x, y]) => {
    const left = Math.round(width / 2 + (x - 960) * scale)
    const top = Math.round(height / 2 + (y - 360) * scale)
    const offset = 3 * (top * width + left)
    return data.toString('hex', offset, offset + 3)
  })
}

export async function compareRendering(page: Page, android: () => Buffer) {
  const canvas = page.locator('canvas[data-preview]')
  const captures = process.env.GEN5W_PREVIEW_SCREENSHOTS
  async function compare(name: string, points: Probe[]) {
    const expected = points.map(([, , color]) => color)
    const studio = async () =>
      Buffer.from(await canvas.evaluate((c: HTMLCanvasElement) => c.toDataURL().split(',')[1]), 'base64')
    for (const [label, capture] of [
      ['studio', studio],
      ['android', android],
    ] as const) {
      await expect
        .poll(
          async () => {
            const png = await capture()
            if (captures) {
              mkdirSync(captures, { recursive: true })
              writeFileSync(join(captures, name + '-' + label + '.png'), png)
            }
            return sample(png, points)
          },
          { message: name + ' in ' + label, timeout: 15000 },
        )
        .toEqual(expected)
    }
    console.log(name + ' matched on Studio and Android: ' + expected.join(', '))
  }
  const bg = '12172d'
  const wallpaper = { type: 'solid', primaryColor: '#FF' + bg, dimColor: '#00000000' }
  async function scene(root: object, background: object = wallpaper) {
    await page.getByTitle('Edit layout.json').click()
    const field = page.getByLabel('Document')
    const theme = JSON.parse(await field.inputValue())
    await field.fill(
      JSON.stringify({
        ...theme,
        background,
        root: { id: 'root', type: 'panel', style: { transparent: true }, ...root },
      }),
    )
    await page.getByRole('button', { name: 'Apply JSON' }).click()
    await expect(field).toBeHidden()
  }
  const red = 'df3245',
    blue = '257be6',
    green = '13b480'
  const tile = (id: string, rgb: string) => ({
    id,
    type: 'widget',
    kind: 'text',
    title: id,
    style: { bgColor: '#FF' + rgb, cornerRadiusPx: 0, borderWidthPx: 0 },
  })
  await scene({
    layout: 'flex_col',
    gapPx: 20,
    children: [tile('One', red), tile('Two', blue)].map((n) => ({ ...n, width: 500, height: 180 })),
  })
  await page.getByRole('button', { name: 'Layer', exact: true }).click()
  await page.getByLabel('Layout', { exact: true }).selectOption('freeform')
  await compare('freeform', [
    [350, 90, red],
    [350, 260, blue],
    [700, 260, bg],
  ])

  await scene({
    layout: 'grid',
    columns: 3,
    rows: 3,
    gapPx: 0,
    children: [
      { ...tile('A', red), rowSpan: 2 },
      { ...tile('B', blue), width: 240, height: 120, horizontalAlign: 'right', verticalAlign: 'bottom' },
      { ...tile('C', green), colSpan: 2 },
    ],
  })
  await compare('grid', [
    [300, 350, red],
    [750, 80, bg],
    [1150, 175, blue],
    [820, 350, green],
    [1650, 350, green],
  ])

  await scene({
    layout: 'freeform',
    children: [
      { id: 'map', type: 'widget', kind: 'live_map', mapSource: 'car', bounds: [0, 0, 400, 240] },
      { ...tile('Offline', red), bounds: [500, 0, 500, 240], visibleWhen: '!map.active' },
      {
        ...tile('Conditioning', green),
        bounds: [1000, 0, 600, 240],
        visibleWhen: "hv.conditioning == 'OFF'",
      },
    ],
  })
  await compare('visibility', [
    [800, 100, red],
    [1400, 100, green],
  ])
  await scene(
    { layout: 'freeform', children: [] },
    { type: 'animated_gif', framesDir: 'media/fallback.gif', dimColor: '#00000000' },
  )
  await compare('gif', [[960, 360, 'ff0000']])
}
