import { readFileSync } from 'node:fs'
import { unzipSync } from 'fflate'
import { expect, test } from '@playwright/test'
import sharp from 'sharp'

for (const gifAsset of [undefined, 'media/blue.gif']) {
  test(
    'GIF wallpaper renders from ' + (gifAsset ? 'gifAsset before framesDir' : 'framesDir alone'),
    async ({ page }) => {
      const gif = async (background: string) =>
        (
          await sharp({ create: { width: 2, height: 2, channels: 3, background } })
            .gif()
            .toBuffer()
        ).toString('base64')
      const files = { 'media/red.gif': await gif('#ff0000'), 'media/blue.gif': await gif('#0000ff') }
      const layout = {
        id: 'gif-test',
        name: 'GIF test',
        tokens: { showSystemBar: false },
        background: { type: 'animated_gif', framesDir: 'media/red.gif', gifAsset, dimColor: '#00000000' },
        root: { id: 'root', layout: 'freeform', style: { transparent: true }, children: [] },
      }
      const result = await page.request.post('/api/packs/import', {
        data: { files: { ...files, 'layout.json': Buffer.from(JSON.stringify(layout)).toString('base64') } },
      })
      expect(result.ok(), await result.text()).toBeTruthy()
      const { key } = await result.json()
      await page.addInitScript((key) => localStorage.setItem('recent', key), key)
      await page.goto('/')
      const canvas = page.locator('canvas[data-preview]')
      await expect
        .poll(() =>
          canvas.evaluate((c: HTMLCanvasElement) =>
            Array.from(c.getContext('2d')!.getImageData(50, 50, 1, 1).data),
          ),
        )
        .toEqual(gifAsset ? [0, 0, 255, 255] : [255, 0, 0, 255])
      await page.getByText('Export', { exact: true }).click()
      const download = page.waitForEvent('download')
      await page.getByText('ThemePack ZIP', { exact: true }).click()
      const exported = unzipSync(readFileSync(await (await download).path()))
      expect(Object.keys(exported).filter((path) => path.endsWith('.gif'))).toEqual([
        gifAsset || 'media/red.gif',
      ])
    },
  )
}
