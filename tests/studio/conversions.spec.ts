import { expect, test, type Page } from '@playwright/test'
import { unzipSync } from 'fflate'
import { readFileSync } from 'node:fs'
import type { LayoutNode } from '../../studio/shared/model.ts'

async function open(page: Page, children: LayoutNode[]) {
  const created = await page.request.post('/api/packs', {
    data: {
      layout: {
        root: { id: 'root', layout: 'freeform', children },
      },
    },
  })
  expect(created.ok()).toBeTruthy()
  const { key } = await created.json()
  await page.addInitScript((id) => localStorage.setItem('recent', id), key)
  await page.goto('/')
  await page.getByTitle(children[0].id, { exact: true }).click()
}

test('converting to freeform exports parent-relative bounds and undoes in one step', async ({ page }) => {
  await open(page, [
    {
      id: 'stack',
      layout: 'flex_col',
      bounds: [120, 40, 800, 450],
      paddingPx: [12, 16, 24, 20],
      gapPx: 12,
      children: [
        {
          id: 'one',
          kind: 'text',
          hideMode: 'collapse',
          visibleWhen: 'speed > 200',
          width: 150,
          height: 60,
          marginPx: [5, 10, 0, 4],
        },
        { id: 'two', kind: 'text', width: 150, height: 60 },
      ],
    },
  ])
  const layout = page.getByLabel('Layout', { exact: true })
  await layout.selectOption('freeform')
  await page.getByTitle('Undo', { exact: true }).click()
  await expect(layout).toHaveValue('flex_col')
  await page.getByTitle('Edit layout.json').click()
  const before = JSON.parse(await page.getByLabel('Document').inputValue())
  expect(before.root.children[0].children[0].bounds).toBeUndefined()
  await page.keyboard.press('Escape')
  await page.getByTitle('Redo', { exact: true }).click()
  await expect(layout).toHaveValue('freeform')
  await page.getByText('Export', { exact: true }).click()
  const pending = page.waitForEvent('download')
  await page.getByText('ThemePack ZIP', { exact: true }).click()
  const zip = unzipSync(readFileSync(await (await pending).path()))
  const result = JSON.parse(new TextDecoder().decode(zip['layout.json']))
  expect(result.root.children[0].children).toMatchObject([
    { bounds: [0, 0, 150, 60] },
    { bounds: [0, 86, 150, 60] },
  ])
})

test('clock has no Break apart, and action properties follow the launcher type', async ({ page }) => {
  await open(page, [
    { id: 'time', kind: 'clock', clockFormat: 'HH:mm', action: { type: 'unlisted', cmd: 'custom' } },
  ])
  await page.getByText('Content', { exact: true }).click()
  await expect(page.getByRole('button', { name: 'Choose Icon', exact: true })).toHaveCount(0)
  await expect(page.getByText('Day image', { exact: true })).toHaveCount(0)
  await page.getByText('Organize layer').click()
  await expect(page.getByRole('button', { name: 'Break apart' })).toHaveCount(0)
  await page.getByText('Action', { exact: true }).click()
  const type = page.getByLabel('Type', { exact: true })
  await expect(type).toHaveValue('unlisted')
  await expect(type.locator('option[value="intent"]')).toHaveCount(0)
  await type.selectOption('goto_page')
  await expect(page.getByLabel('Command', { exact: true })).toBeVisible()
  await expect(page.getByLabel('Package', { exact: true })).toHaveCount(0)
  await type.selectOption('broadcast')
  await expect(page.getByLabel('Intent Action', { exact: true })).toBeVisible()
  await expect(page.getByLabel('Command', { exact: true })).toHaveCount(0)
})
