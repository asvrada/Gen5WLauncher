import { expect, test } from '@playwright/test'
import sharp from 'sharp'

test('edit a live map, simulate its sources and switch looks without changing the saved night theme', async ({
  page,
}) => {
  const layout = {
    name: 'Map test',
    id: 'map-test',
    tokens: { showSystemBar: false },
    background: { type: 'solid', primaryColor: '#FF112233', dimColor: '#00000000' },
    root: { id: 'root', layout: 'freeform', style: { transparent: true }, children: [] },
  }
  const png = async (background: string) =>
    (
      await sharp({ create: { width: 2, height: 2, channels: 4, background } })
        .png()
        .toBuffer()
    ).toString('base64')
  const upload = await page.request.post('/api/packs/import', {
    data: {
      files: {
        'layout.json': Buffer.from(JSON.stringify(layout)).toString('base64'),
        'img/mask.png': await png('#00000000'),
        'img/fallback.png': await png('#ff00ff'),
      },
    },
  })
  expect(upload.ok(), await upload.text()).toBeTruthy()
  const { key } = await upload.json()
  await page.addInitScript((id) => localStorage.setItem('recent', id), key)
  await page.goto('/')
  const button = (name: string) => page.getByRole('button', { name, exact: true })
  const pixel = (x: number) =>
    page
      .locator('canvas[data-preview]')
      .evaluate(
        (el, x) => Array.from((el as HTMLCanvasElement).getContext('2d')!.getImageData(x, 180, 1, 1).data),
        x,
      )
  const source = async (value: string) => {
    await page.getByTitle('Simulate vehicle data').click()
    await page.getByLabel('Simulated map source').selectOption(value)
    await button('Close').click()
  }
  await button('Theme').click()
  await page.getByText('Day background', { exact: true }).click()
  await page.getByLabel('Day Primary Color', { exact: true }).fill('#FF445566')
  await button('Add').click()
  await button('live map').click()
  await button('Choose Fallback Image').click()
  await page.getByTitle('img/fallback.png', { exact: true }).click()
  await page.getByText('Map masks and tints').click()
  await button('Choose Car Map Mask (PNG)').click()
  await page.getByTitle('img/mask.png', { exact: true }).click()
  await page.getByLabel('Phone night tint').selectOption('emerald_ev')
  const matrix = page.getByLabel('Phone night color matrix')
  await matrix.fill('1, 2')
  await matrix.blur()
  await expect(matrix).toHaveAttribute('aria-invalid', 'true')
  const red = [0, 0, 0, 0, 255, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 1, 0]
  await matrix.fill(red.join(' '))
  await matrix.blur()
  await expect.poll(() => pixel(120)).toEqual([255, 0, 0, 255])
  await source('car')
  await expect.poll(() => pixel(120)).toEqual([17, 34, 51, 255])
  await button('Day preview').click()
  await expect.poll(() => pixel(120)).toEqual([68, 85, 102, 255])
  await source('none')
  await expect.poll(() => pixel(120)).toEqual([255, 0, 255, 255])
  await source('phone')
  await page.getByLabel('Map Source', { exact: true }).selectOption('car')
  await expect.poll(() => pixel(120)).toEqual([255, 0, 255, 255])
  await page.getByTitle('Edit layout.json').click()
  const saved = JSON.parse(await page.getByLabel('Document').inputValue())
  expect(saved.background).toMatchObject({ primaryColor: '#FF112233', day: { primaryColor: '#FF445566' } })
  expect(saved.root.children[0]).toMatchObject({
    kind: 'live_map',
    mapSource: 'car',
    action: { type: 'preset', cmd: 'map' },
    scaleType: 'cover',
    bitmapAsset: 'img/fallback.png',
    style: { mapMaskCar: 'img/mask.png', phoneColorMatrix: red },
  })
})
