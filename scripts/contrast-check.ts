/**
 * WCAG AA normal-text contrast checks for the new palette's primary pairs.
 * This checks token pairs, not every possible UI combination.
 */
import assert from 'node:assert/strict'
const css = await Bun.file(new URL('../client/src/ui/v2.css', import.meta.url)).text()
const blocks = [...css.replace(/\/\*[\s\S]*?\*\//g, '').matchAll(/([^{}]+)\{([^{}]+)\}/g)]
const tokens = (selector: string) => Object.fromEntries(
  [...blocks.find((block) => block[1]!.trim() === selector)![2]!.matchAll(/(--[\w-]+):\s*(#[\da-f]{6})\s*;/gi)]
    .map((match) => [match[1]!, match[2]!])
)
const light = tokens(':root[data-ui="v2"]')
const dark = { ...light, ...tokens('[data-ui="v2"][data-theme="dark"]') }
function luminance(hex: string) {
  const channels = hex.slice(1).match(/../g)!.map((value) => {
    const srgb = parseInt(value, 16) / 255
    return srgb <= .04045 ? srgb / 12.92 : ((srgb + .055) / 1.055) ** 2.4
  })
  return channels[0]! * .2126 + channels[1]! * .7152 + channels[2]! * .0722
}
for (const [theme, palette] of [['light', light], ['dark', dark]] as const) {
  for (const surface of ['--kc-bg', '--kc-surface', '--kc-surface-2']) {
    for (const text of ['--kc-text', '--kc-text-muted', '--kc-text-subtle', '--kc-brand-text']) {
      const values = [luminance(palette[text]!), luminance(palette[surface]!)].sort((a, b) => b - a)
      const ratio = (values[0]! + .05) / (values[1]! + .05)
      assert.ok(ratio >= 4.5, `${theme} ${text} on ${surface}: ${ratio.toFixed(2)} < 4.5`)
    }
  }
  const buttonContrast = (luminance(palette['--kc-text-on-candy']!) + .05) / (luminance(palette['--kc-brand-fill']!) + .05)
  assert.ok(buttonContrast >= 4.5, `${theme} primary button contrast`)
}
console.log('PASS: 26 core light/dark v2 text/surface pairs meet WCAG AA (4.5:1)')
