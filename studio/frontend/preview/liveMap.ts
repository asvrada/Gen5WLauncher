import type { LayoutNode } from '../../shared/model.ts'
import type { Box } from './layout.ts'
import type { Media, Raster } from './media.ts'
import type { Sensors } from './telemetry.ts'

export function mapLook(node: LayoutNode, source: string, day: boolean) {
  const requested = node.mapSource?.trim().toLowerCase()
  if (source !== 'car' && source !== 'phone') return
  if ((requested === 'phone' || requested === 'car') && requested !== source) return
  const style = node.style ?? {}
  return source === 'car'
    ? {
        source,
        mask: style.mapMaskCar || style.mapMask,
        matrix: day ? (style.carDayColorMatrix ?? style.carColorMatrix) : style.carColorMatrix,
      }
    : { source, mask: style.mapMask, matrix: day ? style.phoneDayColorMatrix : style.phoneColorMatrix }
}

function tint(ctx: CanvasRenderingContext2D, matrix: number[]) {
  if (!Array.isArray(matrix) || matrix.length !== 20 || !matrix.every(Number.isFinite)) return
  const pixels = ctx.getImageData(0, 0, ctx.canvas.width, ctx.canvas.height)
  const data = pixels.data
  for (let i = 0; i < data.length; i += 4) {
    const r = data[i],
      g = data[i + 1],
      b = data[i + 2],
      a = data[i + 3]
    for (let row = 0; row < 4; row++) {
      const j = row * 5
      data[i + row] =
        r * matrix[j] + g * matrix[j + 1] + b * matrix[j + 2] + a * matrix[j + 3] + matrix[j + 4]
    }
  }
  ctx.putImageData(pixels, 0, 0)
}

function sample(source: string, day: boolean, mask?: Raster, matrix?: number[]) {
  const canvas = document.createElement('canvas')
  canvas.width = 640
  canvas.height = 380
  const ctx = canvas.getContext('2d')!
  const route = day ? '#2563eb' : '#38bdf8'
  ctx.fillStyle = day ? '#eaeef2' : '#141f2e'
  ctx.fillRect(0, 0, 640, 380)
  ctx.fillStyle = day ? '#c4e5c8' : '#15342c'
  ctx.fillRect(72, 73, 145, 93)
  ctx.fillRect(420, 220, 145, 106)
  ctx.lineJoin = 'round'
  ctx.lineCap = 'round'
  function line(path: string, color: string, width: number) {
    ctx.strokeStyle = color
    ctx.lineWidth = width
    ctx.stroke(new Path2D(path))
  }
  line('M520 -20 Q400 80 540 165 T550 400', day ? '#add6f2' : '#0e2a4a', 50)
  const minor = day ? '#ffffff' : '#2a3c54'
  for (let x = 75; x < 640; x += 72) line('M' + x + ' 0 l-20 380', minor, 4)
  for (let y = 22; y < 380; y += 48) line('M0 ' + y + ' l640 16', minor, 4)
  const road = 'M-10 340 L160 240 L285 240 L355 163 L510 163 L652 66'
  line(road, day ? '#da9426' : '#784a16', 17)
  line(road, day ? '#f9b438' : '#d68a2a', 13)
  const path = 'M320 202 L355 163 L425 163 L432 82 L575 86'
  line(path, route + '62', 23)
  line(path, route, 10)
  ctx.fillStyle = route
  const arrow = new Path2D('M338 182 L311 194 L320 203 L329 212 Z')
  ctx.fill(arrow)
  line('M338 182 L311 194 L320 203 L329 212 Z', '#ffffff', 3)
  ctx.fillStyle = '#0d1829dc'
  ctx.beginPath()
  ctx.roundRect(18, 18, 136, 37, 10)
  ctx.fill()
  ctx.fillStyle = '#ffffff'
  ctx.font = 'bold 17px sans-serif'
  ctx.fillText(source === 'phone' ? 'Phone map' : 'Car navigation', 29, 43)
  if (matrix) tint(ctx, matrix)
  if (mask) {
    ctx.globalCompositeOperation = 'destination-in'
    ctx.drawImage(mask, 0, 0, canvas.width, canvas.height)
  }
  return canvas
}

// Layout boxes change with the theme or simulation. A mask can finish loading between frames.
const samples = new WeakMap<Box, { mask?: Raster; canvas: HTMLCanvasElement }>()

export function liveMap(media: Media, box: Box, sim: Sensors) {
  const day = sim.values['car.day_mode'] === '1'
  const look = mapLook(box.node, sim.values['map.source'], day)
  if (!look) return
  const mask = look.mask ? media.image(look.mask) : undefined
  let cached = samples.get(box)
  if (!cached || cached.mask !== mask) {
    cached = { mask, canvas: sample(look.source, day, mask, look.matrix) }
    samples.set(box, cached)
  }
  return cached.canvas
}
