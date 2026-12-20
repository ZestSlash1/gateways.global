// Share the same local-path constraint between the client and callback.
export function loginDestination(value: string | null) {
  if (!value?.startsWith('/') || value.startsWith('//') || value.includes('\\')) return '/'
  if (Array.from(value).some(ch => ch.charCodeAt(0) < 32)) return '/'
  const url = new URL(value, 'https://dispatch.invalid')
  if (url.origin !== 'https://dispatch.invalid' || url.pathname.startsWith('//')) return '/'
  return url.pathname + url.search + url.hash
}
