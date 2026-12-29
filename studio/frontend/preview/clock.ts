import type { LayoutNode } from '../../shared/model.ts'

const shortMonth = new Intl.DateTimeFormat('en-US', { month: 'short' })
const longMonth = new Intl.DateTimeFormat('en-US', { month: 'long' })
const shortDay = new Intl.DateTimeFormat('en-US', { weekday: 'short' })
const longDay = new Intl.DateTimeFormat('en-US', { weekday: 'long' })
const pad = (n: number, length = 2) => String(n).padStart(length, '0')

function formatPattern(now: Date, pattern: string) {
  let text = ''
  const hours = now.getHours()
  for (const [token] of pattern.matchAll(/''|'(?:''|[^'])*'|([a-zA-Z])\1*|./gs)) {
    const width = token.length
    switch (token[0]) {
      case "'":
        if (width === 1) return
        text += token === "''" ? "'" : token.slice(1, -1).replaceAll("''", "'")
        break
      case 'y':
        text += width === 2 ? pad(now.getFullYear() % 100) : pad(now.getFullYear(), Math.max(4, width))
        break
      case 'M':
        text +=
          width <= 2 ? pad(now.getMonth() + 1, width) : (width === 3 ? shortMonth : longMonth).format(now)
        break
      case 'E':
        text += (width <= 3 ? shortDay : longDay).format(now)
        break
      case 'd':
        text += pad(now.getDate(), width)
        break
      case 'D': {
        const midnight = Date.UTC(now.getFullYear(), now.getMonth(), now.getDate())
        text += pad((midnight - Date.UTC(now.getFullYear(), 0, 1)) / 86400000 + 1, width)
        break
      }
      case 'u':
        text += now.getDay() || 7
        break
      case 'H':
        text += pad(hours, width)
        break
      case 'h':
        text += pad(hours % 12 || 12, width)
        break
      case 'K':
        text += pad(hours % 12, width)
        break
      case 'k':
        text += pad(hours || 24, width)
        break
      case 'm':
        text += pad(now.getMinutes(), width)
        break
      case 's':
        text += pad(now.getSeconds(), width)
        break
      case 'S':
        text += pad(now.getMilliseconds(), 3).slice(0, width).padEnd(width, '0')
        break
      case 'a':
        text += hours < 12 ? 'AM' : 'PM'
        break
      case 'z':
      case 'Z': {
        const offset = Math.abs(now.getTimezoneOffset())
        text +=
          (now.getTimezoneOffset() > 0 ? '-' : '+') + pad(Math.floor(offset / 60)) + ':' + pad(offset % 60)
        break
      }
      default:
        if (/[a-zA-Z]/.test(token)) return
        text += token
    }
  }
  return text
}

export function clockLines(node: LayoutNode, now: Date) {
  const pattern = node.clockFormat?.trim()
  const time = (pattern && formatPattern(now, pattern)) || formatPattern(now, 'h:mm a')!
  const date = pattern || node.showDate === false ? '' : formatPattern(now, 'EEE, MMM d')!.toUpperCase()
  return { time: node.clockUppercase ? time.toUpperCase() : time, date }
}
