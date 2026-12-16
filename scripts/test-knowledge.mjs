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
    ['tml', 'body', 'UpdateEquips'],
    ['tml', 'search', 'ClosedVoidBag = 5325'],
    ['tml', 'search', 'VoidLens = 4131'],
    ['tml', 'body', 'TryItemSwap']
  ])
  assert.equal(calls[2].target, 'Terraria.Player')
  assert.equal(calls[5].target, 'Terraria.UI.ItemSlot')
  for (const term of ['inventory[0..57]', 'bank4.item[0..39]', 'WorksInVoidBag', 'another 4131']) {
    assert.ok(guide.includes(term), term)
  }
  const traps = read('docs/traps.md')
  assert.match(traps, /storage window/i)
  assert.match(traps, /4131.*5325/)
  assert.match(traps, /TryItemSwap/)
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

test('Stack limit proposals address first-load loss before touching saves', () => {
  const creator = read('.pi/skills/mod-creator/SKILL.md')
  assert.match(creator, /Before proposing.*stack limit.*tml.md#lowering-a-stack-limit/i)
  const row = read('reference/tmodloader-wiki/INDEX.md').split('\n').find(line => line.includes('AppliesToEntity'))
  assert.match(row, /tml.md#lowering-a-stack-limit/)
  const guide = read('docs/tml.md').split('## Lowering a stack limit')[1]
  for (const term of ['first load', 'worlds and players', 'before enabling', 'chests', 'disposable', 'unchanged', 'real saves', 'traps.md']) {
    assert.ok(guide.includes(term), term)
  }
  const evidence = read('docs/traps.md')
  for (const term of ['LoadWorld_LastMinuteFixes', 'FixLoadedData', 'FixAgainstExploit', '12 to 10', '10 and 2', '31 dirt', 'removal']) {
    assert.ok(evidence.includes(term), term)
  }
})
