const paths = {check:'<path d="M5 12.5l4.5 4.5L19 7.5"/>',
  link:'<path d="M10 14a4.5 4.5 0 0 0 6.4 0l3-3A4.5 4.5 0 0 0 13 4.600l-1 1M14 10a4.500 4.500 0 0 0-6.400 0l-3 3A4.500 4.500 0 0 0 11 19.400l1-1"/>',
  bell:'<path d="M6 10a6 6 0 1 1 12 0c0 5 2 6 2 7H4c0-1 2-2 2-7M10 20.500h4"/>',
  cal:'<rect x="4" y="5.500" width="16" height="15" rx="2.500"/><path d="M4 10.500h16M8.500 3v4M15.500 3v4"/>',
  diff:'<path d="M5 9h14M5 15h14M15.500 4l-7 16"/>',
  org:'<path d="M5 20.500V5l8-2v17.500M13 9h6v11.500M3 20.500h18M8.500 8.500h1M8.500 12.500h1M8.500 16.500h1"/>',
  msg:'<path d="M4 5.500h16v11H11l-5 4v-4H4z"/>',
  arrow:'<path d="M5 12h14M13 6l6 6-6 6"/>',
  copy:'<rect x="8.500" y="8.500" width="12" height="12" rx="2.500"/><path d="M15.500 8.500v-5h-12v12h5"/>',
  warn:'<path d="M12 4L2.800 20h18.400zM12 10v4.500M12 17.300v.1"/>',
  doc:'<path d="M6 3h8l4 4v14H6zM9 12h6M9 16h6"/>',
  search:'<circle cx="10.500" cy="10.500" r="6.500"/><path d="M15.500 15.500L21 21"/>',
  spark:'<path d="M12 3l2.200 6.800L21 12l-6.800 2.200L12 21l-2.200-6.800L3 12l6.800-2.200z"/>',
  x:'<path d="M6 6l12 12M18 6L6 18"/>',
  ext:'<path d="M9 5H5v14h14v-4M13 5h6v6M19 5l-9 9"/>'} as const;

export type IconName = keyof typeof paths;

export function Icon({ name }: { name: IconName }) {
  return <svg className="i" viewBox="0 0 24 24" aria-hidden="true" dangerouslySetInnerHTML={{ __html: paths[name] }} />;
}
