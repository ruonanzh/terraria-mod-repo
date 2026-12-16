import assert from 'node:assert/strict'
import { readFileSync, existsSync } from 'node:fs'
import test from 'node:test'

const read = file => readFileSync(new URL('../' + file, import.meta.url), 'utf8')
test('Creator reaches the offline hook investigation and task map', () => {
  for (const file of ['.pi/skills/mod-creator/SKILL.md', 'docs/INDEX.md']) {
    assert.ok(read(file).includes('tml.md'), file)
  }
  const guide = read('docs/tml.md')
  assert.match(guide, /tmodloader-wiki\/INDEX.md/)
  const calls = [...guide.matchAll(/`(\{.*?\})`/g)].map(match => JSON.parse(match[1]))
  assert.deepEqual(calls.map(c => [c.source, c.action, c.member ?? c.target]), [
    ['tml', 'decompile', 'UpdateInventory'],
    ['tml', 'search', 'ItemLoader.UpdateInventory('],
    ['tml', 'body', 'UpdateEquips']
  ])
  assert.equal(calls[2].target, 'Terraria.Player')
  assert.match(guide, /WorksInVoidBag/)
})
test('Gameplay topics have local checks and pinned upstream examples', () => {
  const map = read('reference/tmodloader-wiki/INDEX.md')
  for (const term of ['AddRecipes', 'AppliesToEntity', 'GetChat', 'ModifyShop', 'UpdateUI', 'FindReplacementTrack']) {
    const row = map.split('\n').find(line => line.includes(term))
    assert.equal(row?.split('|').length, 7, term)
    if (term !== 'FindReplacementTrack') assert.match(row, /34c42cdbe34c8f7c4eff72d318710768acd31928\/ExampleMod\//)
  }
  for (const file of ['docs/INDEX.md', 'docs/tml.md', 'docs/traps.md', 'reference/tmodloader-wiki/INDEX.md']) {
    for (const [, href] of read(file).matchAll(/\]\((?!https:)([^)#]+)/g)) {
      assert.ok(existsSync(new URL(href, new URL('../' + file, import.meta.url))), href)
    }
  }
})
