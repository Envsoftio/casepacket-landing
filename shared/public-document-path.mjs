// These routes are public documents even though their slugs are only known at request time.
export function isGuideDocument(path) {
  return /^\/guides(?:\/[a-z0-9]+(?:-[a-z0-9]+)*)?\/?$/.test(path)
}
