import type { Theme } from './model.ts'

export type AndroidPreview = {
  key: string
  assetVersion: string
  layout: Theme
  telemetry: Record<string, string>
  pages: Record<string, number>
}
