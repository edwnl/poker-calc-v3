/** Keeps a choice in this browser for a year. The server can read it too. */
export function remember(name: string, value: string) {
  const age = value ? 31_536_000 : 0;
  // biome-ignore lint/suspicious/noDocumentCookie: Safari needs the plain API
  document.cookie = `${name}=${value}; path=/; max-age=${age}; samesite=lax`;
}
