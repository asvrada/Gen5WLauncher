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

async function customActions(page: Page) {
  await page.getByRole('button', { name: 'Browse actions', exact: true }).click()
  const dialog = page.getByRole('dialog', { name: 'Browse actions' })
  await dialog.getByRole('button', { name: 'Custom actions' }).click()
  return dialog
}

async function readShortcut(page: Page) {
  await page.getByTitle('Edit layout.json').click()
  const { root } = JSON.parse(await page.getByLabel('Document').inputValue())
  await page.keyboard.press('Escape')
  return root.children[0]
}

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
  await expect(page.getByRole('combobox', { name: 'Action type' })).toHaveCount(0)
  await expect(page.getByText('unlisted', { exact: true })).toBeVisible()
  const dialog = await customActions(page)
  await dialog.getByRole('button', { name: 'Page navigation', exact: true }).click()
  await expect(page.getByLabel('Command', { exact: true })).toHaveValue('custom')
  await expect(page.getByLabel('Package', { exact: true })).toHaveCount(0)
  await customActions(page)
  await dialog.getByRole('button', { name: 'Send broadcast', exact: true }).click()
  await expect(page.getByLabel('Intent Action', { exact: true })).toBeVisible()
  await expect(page.getByLabel('Command', { exact: true })).toHaveCount(0)
  await page.getByTitle('Undo', { exact: true }).click()
  await expect(page.getByLabel('Command', { exact: true })).toHaveValue('custom')
  await page.getByTitle('Undo', { exact: true }).click()
  expect((await readShortcut(page)).action).toEqual({ type: 'unlisted', cmd: 'custom' })
})

test('custom actions include every launcher type and change only the type in layout.json', async ({
  page,
}) => {
  await page.setViewportSize({ width: 960, height: 640 })
  const layer = {
    id: 'shortcut',
    kind: 'tile',
    title: 'My shortcut',
    icon: 'icons/ev.svg',
    telemetryKey: 'speed',
    action: {
      type: 'launch',
      cmd: 'custom',
      package: 'com.example.app',
      extraKey: 'index',
      extraVal: '2',
      extraType: 'int',
    },
  }
  await open(page, [layer])
  await page.getByText('Action', { exact: true }).click()
  const dialog = await customActions(page)
  const actions = dialog.getByRole('region', { name: 'Actions' })
  const types = [
    'none',
    'preset',
    'goto_page',
    'car_cmd',
    'switcher_cmd',
    'open_themes',
    'launch',
    'launch_search',
    'launch_projection',
    'broadcast',
    'root_broadcast',
    'root_start',
    'root_service',
    'launch_climate',
    'launch_stock',
    'sxm_info',
    'open_drawer',
    'open_theme_store',
    'open_switcher',
    'open_stock_tester',
    'open_car_controls',
    'toggle_bar',
    'cycle_sound',
    'toggle_bg',
    'reload_pack',
  ]
  await expect(actions.getByRole('button')).toHaveCount(types.length)
  for (const type of types) await expect(actions.getByText(type, { exact: true })).toBeVisible()
  await dialog.getByLabel('Search actions').fill('root_service')
  await expect(actions.getByRole('button', { name: 'Start service as root' })).toBeVisible()
  await page.keyboard.press('ArrowDown')
  await page.keyboard.press('Enter')
  await expect(dialog).toBeHidden()
  const { type, ...rest } = layer.action
  expect(await readShortcut(page)).toMatchObject({ ...layer, action: { ...rest, type: 'root_service' } })
  await customActions(page)
  await dialog.getByRole('button', { name: 'No action', exact: true }).click()
  expect((await readShortcut(page)).action).toEqual({ ...rest, type: 'none' })
  await customActions(page)
  await dialog.getByRole('button', { name: 'Reset to default' }).click()
  expect((await readShortcut(page)).action).toEqual(rest)
})
