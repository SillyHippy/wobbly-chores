/** Same marks as server/src/codeIcons.ts. Unicode already used in the app. */
export const CODE_ICONS = [
  { key: 'cushion', emoji: '🛋️', label: 'Cushion' },
  { key: 'plant', emoji: '🪴', label: 'Plant' },
  { key: 'window', emoji: '🪟', label: 'Window' },
  { key: 'book', emoji: '📚', label: 'Book' },
  { key: 'star', emoji: '⭐', label: 'Star' },
  { key: 'key', emoji: '🔑', label: 'Key' },
  { key: 'moon', emoji: '🌙', label: 'Moon' },
  { key: 'sun', emoji: '☀️', label: 'Sun' },
  { key: 'leaf', emoji: '🍃', label: 'Leaf' },
  { key: 'lamp', emoji: '💡', label: 'Lamp' },
  { key: 'sock', emoji: '🧦', label: 'Sock' },
  { key: 'cup', emoji: '🥤', label: 'Cup' },
] as const

export type CodeIconKey = (typeof CODE_ICONS)[number]['key']

export function codeIcon(key: string | null | undefined) {
  return CODE_ICONS.find((icon) => icon.key === key) ?? CODE_ICONS.find((icon) => icon.key === 'star')!
}
