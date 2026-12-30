import { Fragment, useRef, useState } from 'react'
import { Check, Search, SearchX, type LucideIcon } from 'lucide-react'

type Entry = { isHeader: boolean; display: string }
type Category = { name: string; icon?: LucideIcon; section?: string }
type Group<T> = Category & { items: T[] }

export function groupCatalog<T extends Entry>(entries: T[], category: (name: string) => Category) {
  const groups: Group<T>[] = []
  let group: Group<T> = { name: '', items: [] }
  for (const entry of entries) {
    if (entry.isHeader) {
      if (group.items.length) groups.push(group)
      group = { ...category(entry.display.replace(/─/g, '').trim()), items: [] }
    } else group.items.push(entry)
  }
  if (group.items.length) groups.push(group)
  return groups
}

type Option = { code: string; description?: string; current: boolean; icon?: LucideIcon; reading?: string }

export function CatalogBrowser<T extends { display: string }>({
  item,
  groups,
  placeholder,
  keywords,
  searchCategories = false,
  option,
  onChoose,
}: {
  item: string
  groups: Group<T>[]
  placeholder: string
  keywords: (entry: T) => string[]
  searchCategories?: boolean
  option: (entry: T) => Option
  onChoose: (entry: T) => void
}) {
  const label = item[0].toUpperCase() + item.slice(1)
  const [query, search] = useState('')
  const [category, select] = useState('')
  const resultList = useRef<HTMLElement>(null)
  const term = query.trim().toLowerCase()
  const matches = groups.map((group) => {
    const items = group.items.filter((entry) =>
      [entry.display, ...keywords(entry)].some((text) => text.toLowerCase().includes(term)),
    )
    if (searchCategories && !items.length && group.name.toLowerCase().includes(term)) return group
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
      <div className="row catalog-search">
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
      <div className="catalog-browser">
        <nav aria-label={label + ' categories'}>
          {filter('', total)}
          {matches.map(
            ({ name, section, items, icon }, index) =>
              name && (
                <Fragment key={name}>
                  {section && section !== matches[index - 1]?.section && <h3>{section}</h3>}
                  {filter(name, items.length, icon)}
                </Fragment>
              ),
          )}
        </nav>
        <section
          ref={resultList}
          className="catalog-results"
          aria-label={label + 's'}
          key={category + ':' + term}
        >
          {results.map((group) => (
            <div key={group.name}>
              {group.name && <h3>{group.name}</h3>}
              <div className="catalog-grid">
                {group.items.map((entry) => {
                  const { code, description, current, icon: Icon, reading } = option(entry)
                  return (
                    <button
                      key={entry.display + ':' + code}
                      aria-label={reading === undefined ? entry.display : undefined}
                      aria-description={description}
                      aria-current={current}
                      onClick={() => onChoose(entry)}
                    >
                      {Icon && <Icon aria-hidden />}
                      <span>
                        {entry.display}
                        {description && <span className="catalog-description">{description}</span>}
                        <code>{code}</code>
                      </span>
                      {reading !== undefined ? (
                        <span className="reading">{reading}</span>
                      ) : (
                        current && <Check className="ml-auto" aria-hidden />
                      )}
                    </button>
                  )
                })}
              </div>
            </div>
          ))}
          {!count && (
            <div className="catalog-empty">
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
