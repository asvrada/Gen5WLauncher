import { Fragment, useRef, useState, type ReactNode } from 'react'
import { Search, SearchX, type LucideIcon } from 'lucide-react'

type Group<T> = { name: string; items: T[]; live?: boolean; icon?: LucideIcon }

export function CatalogBrowser<T>({
  item,
  groups,
  placeholder,
  keywords,
  render,
}: {
  item: 'sensor' | 'preset'
  groups: Group<T>[]
  placeholder: string
  keywords: (entry: T) => string[]
  render: (entry: T) => ReactNode
}) {
  const label = item === 'preset' ? 'Preset' : 'Sensor'
  const [query, search] = useState('')
  const [category, select] = useState('')
  const resultList = useRef<HTMLElement>(null)
  const term = query.trim().toLowerCase()
  const matches = groups.map((group) => {
    const items = group.items.filter((entry) =>
      keywords(entry).some((text) => text.toLowerCase().includes(term)),
    )
    if (item === 'sensor' && !items.length && group.name.toLowerCase().includes(term)) return group
    return { ...group, items }
  })
  const results = matches.filter((group) => group.items.length && (!category || category === group.name))
  const total = matches.reduce((sum, group) => sum + group.items.length, 0)
  const count = category ? (results[0]?.items.length ?? 0) : total

  function filter(name: string, total: number, Icon?: LucideIcon) {
    return (
      <button
        aria-label={name || 'All ' + item + 's'}
        aria-pressed={category === name}
        disabled={!!name && !total}
        onClick={() => select(name)}
      >
        {Icon && <Icon aria-hidden />}
        {name || 'All ' + item + 's'}
        <span className="ml-auto">{total}</span>
      </button>
    )
  }

  return (
    <>
      <div className="row preset-search">
        <Search aria-hidden />
        <input
          ref={(input) => {
            if (input) input.autofocus = true
          }}
          aria-label={'Search ' + item + 's'}
          placeholder={placeholder}
          value={query}
          onKeyDown={(event) => {
            if (event.key === 'ArrowDown' && !event.nativeEvent.isComposing) {
              event.preventDefault()
              resultList.current?.querySelector('button')?.focus()
            }
          }}
          onChange={(event) => search(event.target.value)}
        />
        <span role="status">
          {count} {item}
          {count !== 1 && 's'}
        </span>
      </div>
      <div className="preset-browser">
        <nav aria-label={label + ' categories'}>
          {filter('', total)}
          {matches.map(
            ({ name, live, items, icon }, index) =>
              name && (
                <Fragment key={name}>
                  {live && !matches[index - 1]?.live && <h3>Live car controls</h3>}
                  {filter(name, items.length, icon)}
                </Fragment>
              ),
          )}
        </nav>
        <section
          ref={resultList}
          className="preset-results"
          aria-label={label + 's'}
          key={category + ':' + term}
        >
          {results.map((group) => (
            <div key={group.name}>
              {group.name && <h3>{group.name}</h3>}
              <div className="preset-grid">{group.items.map(render)}</div>
            </div>
          ))}
          {!count && (
            <div className="preset-empty">
              <SearchX size={28} aria-hidden />
              <h3>No matching {item}s</h3>
              <button
                onClick={() => {
                  search('')
                  select('')
                }}
              >
                Reset filters
              </button>
            </div>
          )}
        </section>
      </div>
    </>
  )
}
