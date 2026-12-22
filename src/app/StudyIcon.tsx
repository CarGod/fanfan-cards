const shapes = {
  search: 'M16 16l5 5M18 10.5a7.5 7.5 0 1 1-15 0 7.5 7.5 0 0 1 15 0Z',
  books: 'M3 4h4v16H3ZM7 4h4v16H7ZM14 5l4-1 4 15-4 1ZM4 8h2m2 8h2',
  cards: 'M5 5 2 6l4 15h11M8 2h8l5 5v11H8ZM16 2v5h5m-10 4h6m-6 3h4',
  done: 'm6 12 4 4L21 5M13 3a9 9 0 1 0 8 8',
  moon: 'M20.9 13.3A9 9 0 1 1 10.7 3.1a7.2 7.2 0 0 0 10.2 10.2Z',
  sun: 'M17 12a5 5 0 1 0-10 0 5 5 0 1 0 10 0ZM12 2v2m0 16v2M2 12h2m16 0h2M5 5l1.5 1.5m11 11L19 19M5 19l1.5-1.5m11-11L19 5',
  detail: 'm9 5 7 7-7 7',
  export: 'M12 3v12m-5-5 5 5 5-5M4 15v5h16v-5',
}

export function StudyIcon({ name, size = 16 }: { name: keyof typeof shapes; size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden="true">
      {size > 24 && <circle cx="12" cy="12" r="12" fill="var(--primary-soft)" />}
      <path d={shapes[name]} stroke={size > 24 ? 'var(--primary-ink)' : 'currentColor'}
        strokeWidth={size > 24 ? 1.3 : 1.8} strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  )
}
