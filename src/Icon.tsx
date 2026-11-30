const icons = {
  gauge: 'M4 19h16a9 9 0 1 0-16 0Z M12 15l4-5 M6 13h1 M11 7v1',
  fuel: 'M3 21h11 M5 21V4h8v17 M7 7h4v4H7z M13 14h2a2 2 0 0 1 2 2v2a2 2 0 0 0 4 0v-7l-4-5 M21 12h-2a2 2 0 0 1-2-2V9',
  tool: 'M20.7 7a5 5 0 0 1-6.5 5L7 19.3A2 2 0 0 1 4.1 16.5l7.4-7.1a5 5 0 0 1 5-6.3L14 5.6l.9 2.5 2.5.9L20.7 7Z',
  tax: 'M6 4h12v16l-3-2-3 2-3-2-3 2z M9 8h6 M9 12h6',
  upgrade: 'M5 12l7-7 7 7 M12 5v14',
  back: 'M20 12H4m7-7-7 7 7 7',
  chevron: 'm9 6 6 6-6 6',
  plus: 'M12 5v14M5 12h14'
}

export function Icon({ name }: { name: keyof typeof icons }) {
  return <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8"
    strokeLinecap="round" strokeLinejoin="round"><path d={icons[name]}/></svg>
}
