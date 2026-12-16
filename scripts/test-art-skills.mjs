import assert from 'node:assert/strict'
import { readFileSync, existsSync } from 'node:fs'
import test from 'node:test'

const overview = new URL('../.pi/skills/2d-art/SKILL.md', import.meta.url)
test('Static art supports a local recolor without a paid retry', () => {
  const text = read('2d-static')
  for (const entry of ['generate_2d_asset', 'type=static', 'action=refs', 'action=generate',
    'action=process', 'action=check', 'cancel', 'confirm', 'cached']) {
    assert.ok(text.includes(entry), entry)
  }
  for (const term of ['action=recolor', 'mode=map', 'mode=hue', 'mode=gradient']) {
    assert.ok(text.includes(term), term)
  }
  const calls = examples(text)
  assert.ok(text.includes('](../2d-item/SKILL.md)'))
  for (const action of ['refs', 'process', 'recolor', 'check']) {
    assert.ok(calls.some(p => p.action === action && p.type === 'static' && p.reference === '<reference_png>'), action)
  }
  const call = calls.find(p => p.action === 'recolor')
  assert.equal(call?.mode, 'map')
  assert.deepEqual(call.map, { '<source_color>': '<target_color>' })
  assert.equal(calls.find(p => p.action === 'check').source, '<finished_png>')
  assert.ok(call.mask && call.reference && !call.source)
})
test('Recolor examples keep two versions of the same reference', () => {
  for (const [type, stem] of [['static', 'slot'], ['item', 'star']]) {
    const versions = examples(read('2d-' + type)).filter(p => p.action === 'recolor' && p.out)
    assert.deepEqual(versions.map(p => p.out), [1, 2].map(v => 'your_mods/<mod_directory_name>/.preview/' + stem + '_v' + v + '.png'))
    assert.equal(versions[0].reference, versions[1].reference)
    assert.notDeepEqual(versions[0].map ?? versions[0].targetColor, versions[1].map ?? versions[1].targetColor)
  }
})
test('Generated static images include a comparison and visual review', () => {
  const text = read('2d-static').toLowerCase()
  assert.match(text, /original[^.]*image 1/)
  assert.match(text, /palette[^.]*image 2/)
  assert.match(text, /pose=true[^\n]*image 2[^\n]*palette[^\n]*image 3/)
  for (const term of ['mask', 'playerref', 'automatically prepares',
    'comparison preview', 'pixel scale', 'manually edited', 'unselected', 'restore', 'next']) {
    assert.ok(text.includes(term), term)
  }
})

import register from '../.pi/extensions/generate-2d-asset.ts'
import { layout } from '../.pi/lib/art-layout.ts'
const routes = {
  npc: ['npc', 'slime', 32, 52],
  'town-npc': ['town_npc', 'guide', 40, 1456],
  projectile: ['projectile', 'bunny', 48, 320],
  equipment: ['equipment', 'coat', 360, 224],
  hair: ['hair', 'hair', 40, 784],
  'player-skin': ['player_skin', 'skin', 40, 1118]
}
const examples = text => [...text.matchAll(/```json\r?\n([\s\S]*?)\r?\n```/g)].map(m => JSON.parse(m[1]))
const read = name => readFileSync(new URL('../' + name + '/SKILL.md', overview), 'utf8')
const pages = ['static', 'sheet', 'tile', 'item', ...Object.keys(routes)]
function checkPage(name) {
  const text = read(name)
  assert.equal(text.match(/^---\r?\nname: ([\w-]+)\r?\ndescription: .+/)?.[1], name)
  assert.doesNotMatch(text, /champion|zodiac|godot/i)
  for (const [, href] of text.matchAll(/\]\(([^)#]+)/g)) {
    const target = new URL(href, new URL('../' + name + '/SKILL.md', overview))
    if (target.protocol === 'file:') assert.ok(existsSync(target), href)
  }
  return text
}
test('Art overview delegates examples to specialized pages', () => {
  const text = checkPage('2d-art')
  assert.doesNotMatch(text, /```json/i)
  for (const name of [...pages.map(n => '2d-' + n), 'mod-creator', 'mod-page']) {
    assert.ok(text.includes('](../' + name + '/SKILL.md)'), name)
  }
})
test('Art overview covers design approval, integration and review', () => {
  const text = read('2d-art').toLowerCase()
  assert.match(text, /player's confirmation before implementation or paid generation/)
  assert.match(read('2d-projectile'), /player's approval for poses 0, 4, 6 and 7/)
  assert.match(read('2d-town-npc'), /player's approval for one representative pose/)
  for (const term of ['request', 'design', 'confirm', 'paid', 'cancel', 'resource pack', 'tmodloader',
    'native size', 'silhouette', 'shading', 'pixel scale', 'transparency', 'animation', 'restore', 'validate_mod']) {
    assert.ok(text.includes(term), term)
  }
})
test('Item art links related sprites and explains vanilla extraction', () => {
  const text = read('2d-item')
  for (const name of ['projectile', 'equipment', 'tile']) {
    assert.ok(text.includes('](../2d-' + name + '/SKILL.md)'), name)
  }
  for (const term of ['find_game_asset', 'vanilla', 'extract', 'Images/Item_75']) {
    assert.ok(text.includes(term), term)
  }
})
test('Item review covers in-game visuals and stays within art scope', () => {
  const text = read('2d-item').toLowerCase()
  for (const term of ['inventory', 'world', 'held', 'resource pack', 'tmodloader']) {
    assert.ok(text.includes(term), term)
  }
  assert.doesNotMatch(text, /\b(crafting|recipes?|stacking|locali[sz]\w*|player saves?|save files?)\b/)
})
for (const name of ['mod-creator', '2d-art']) {
  test(name + ' routes new and changed items to item art even for reused textures', () => {
    assert.match(read(name), /^(?=.*\.\.\/2d-item\/SKILL\.md)(?=.*new or changed items)(?=.*reuse game art).*$/m)
  })
}
test('Static image guidance distinguishes item cards', () => {
  assert.match(read('2d-static'), /type=item` for a static item/)
})
test('Reused food keeps its three states and food type through the final check', () => {
  const text = read('2d-item')
  const section = heading => text.split(/^## /m).find(s => s.startsWith(heading))
  const routing = section('Which views change?')
  assert.match(routing, /type=food.*inventory, hand and platter/)
  assert.match(routing, /reused hamburger PNG contains all three states/)
  assert.match(routing, /complete PNG with `type=food`/)
  assert.match(routing, /reuse a PNG.*action=check.*final file\. Use the same item type for the final check/)
  const checks = heading => examples(section(heading)).filter(p => p.action === 'check')
  assert.deepEqual(checks('Static item').map(p => p.type), ['item'])
  assert.deepEqual(checks('Food states').map(p => [p.type, p.source]), [['food', '<finished_food_sheet_png>']])
})
test('Item examples request automatic cards for reused images, animations and food', () => {
  const text = read('2d-item')
  const calls = examples(text)
  for (const [type, action] of [['item', 'check'], ['item_sheet', 'assemble'], ['food', 'check']]) {
    const call = calls.find(p => p.type === type && p.action === action)
    assert.ok(call, type + ' ' + action)
    assert.equal(call.itemPreview, undefined)
    if (type !== 'item_sheet') assert.equal(call.sheet, undefined)
  }
  assert.match(text, /item itself changes frames/)
  assert.match(text, /companion has a separate sprite/)
  assert.match(text, /Send the preview and item card link to the player/)
})
test('Item cards distinguish simulated previews from in-game visibility', () => {
  const text = read('2d-item').toLowerCase()
  assert.match(text, /item cards include the inventory slot and world drop automatically/)
  assert.match(text, /itempreview` only.*held.*grip/)
  assert.match(text, /held` to `true`.*both directions/)
  assert.match(text, /grip.*top left/)
  assert.doesNotMatch(text, /compose any needed scenes separately/)
  assert.match(text, /\bcard\b/)
  assert.match(text, /simulat|mock[- ]?up|approximation/)
  assert.match(text, /in[- ]game|in terraria|running game/)
  assert.match(text, /visib|hidden|shown|appear|display|drawn/)
})
test('Sheet guidance covers mapping, frames and preview layers', () => {
  const text = read('2d-sheet')
  for (const term of ['mapping', 'frame', 'layers', 'crop', 'offset', 'source', 'check']) {
    assert.ok(text.includes(term), term)
  }
  const calls = examples(text)
  assert.ok(calls.some(p => p.action === 'assemble' && p.sheet?.mapping?.length))
  for (const call of calls.filter(p => p.sheet?.mapping)) {
    const route = [['item_sheet', 'star', 22, 208], ...Object.values(routes)].find(([, template]) => template === call.sheet.template)
    assert.ok(route, call.sheet.template)
    const { cells } = layout(call.type, call.sheet, route[2], route[3])
    const destinations = new Set()
    for (const piece of call.sheet.mapping) {
      assert.ok(cells[piece.to] && !destinations.has(piece.to))
      destinations.add(piece.to)
      if (piece.from !== undefined) assert.ok(cells[piece.from] && !piece.crop)
    }
  }
})
test('Tile and furniture examples sample the original sheets and preserve other styles', () => {
  const text = read('2d-tile')
  assert.match(text, /unchanged|untouched|preserve/i)
  const calls = examples(text)
  for (const [template, width, height, count, last] of [
    ['tile', 288, 270, 240, [270,252,16,16]], ['furniture', 72, 2038, 4, [18,18,16,18]]
  ]) {
    const call = calls.find(p => p.sheet?.template === template && p.action === 'refs')
    assert.ok(call, template)
    const { cells } = layout(call.type, call.sheet, width, height)
    assert.equal(cells.length, count)
    assert.deepEqual(cells.at(-1), last)
  }
})
for (const name of pages) {
  test('Art placeholders are documented locally in 2d-' + name, () => {
    const skill = checkPage('2d-' + name)
    if (name !== 'static') assert.doesNotMatch(skill, /\bbuilds?\b|\b\d+\.\d+\.\d+\.\d+\b|27049944/i, name)
    assert.ok(skill.includes('](../2d-art/SKILL.md)'))
    const lines = skill.split(/\r?\n/)
    const header = lines.indexOf('| Placeholder | Value |')
    assert.ok(header >= 0, 'Missing placeholder table')
    assert.match(lines[header + 1], /^\| *:?-+:? *\| *:?-+:? *\|$/)
    const documented = []
    for (const line of lines.slice(header + 2)) {
      if (!line.startsWith('|')) break
      const row = line.match(/^\| *`([^`]+)` *\| *(.+)\|$/)
      assert.ok(row?.[2].trim(), line)
      documented.push(row[1])
    }
    const calls = examples(skill)
    assert.ok(calls.length)
    const used = JSON.stringify(calls).match(/(?:your_mods\/)?<[a-z][a-z0-9_]*>/g)
    assert.deepEqual(documented.sort(), [...new Set(used)].sort())
    assert.doesNotMatch(skill, /your_mods\/Spring/)
    for (const p of calls) {
      assert.equal(p.modDir, 'your_mods/<mod_directory_name>')
      const tokens = [p.reference, p.source, p.mask, p.playerRef, p.name]
      if (typeof p.palette === 'string') tokens.push(p.palette)
      for (const entry of p.sheet?.mapping ?? []) {
        assert.ok(Number.isInteger(entry.to))
        tokens.push(entry.source)
      }
      for (const layer of p.sheet?.layers ?? []) {
        if (layer.frame !== undefined) assert.ok(Number.isInteger(layer.frame))
        tokens.push(layer.source, layer.tint)
      }
      for (const value of tokens) if (value !== undefined) assert.match(value, /^<[a-z][a-z0-9_]*>$/)
    }
  })
}
for (const [name, [type, template, width, height]] of Object.entries(routes)) {
  test('Art route and usable sheet example for ' + name, () => {
    const skill = read('2d-' + name)
    const call = examples(skill).find(p => p.sheet?.template === template)
    assert.equal(call.type, type)
    const { cells } = layout(type, call.sheet, width, height)
    for (const m of call.sheet.mapping ?? []) assert.ok(cells[m.to])
    if (['equipment','hair','player_skin'].includes(type)) assert.ok(call.sheet.layers.length >= 2)
  })
}
test('Documented art calls use registered fields and omit provider boilerplate', () => {
  assert.ok(read('mod-creator').includes('../2d-art/SKILL.md'))
  let fields
  register({ registerTool(tool) { fields = tool.parameters.properties ?? tool.parameters } })
  assert.ok(!Object.hasOwn(fields.sheet.properties ?? fields.sheet.inner, 'build'))
  assert.ok(!fields.sheet.required?.includes('build'))
  const calls = pages.flatMap(n => examples(read('2d-' + n)))
  for (const p of calls) {
    for (const key of Object.keys(p)) assert.ok(Object.hasOwn(fields, key), key)
    if (p.sheet) {
      const sheet = fields.sheet.properties ?? fields.sheet.inner
      for (const key of Object.keys(p.sheet)) assert.ok(Object.hasOwn(sheet, key), key)
      const size = { tile: [288,270], furniture: [72,2038], skin_coat: [360,224], food: [20,60] }[p.sheet.template]
      if (size) layout(p.type, p.sheet, ...size)
    }
    assert.ok(p.reference && p.modDir && p.type && p.action)
    assert.doesNotMatch(p.prompt ?? '', /Match the framing|Maintain the character design|Keep the baseline/)
    if (p.action === 'generate') assert.ok(p.name && p.prompt && p.palette)
    if (p.action === 'check') assert.ok(p.source && !p.sheet?.mapping)
  }
  for (const template of ['tile','furniture']) assert.ok(calls.some(p => p.sheet?.template === template))
  assert.ok(calls.some(p => p.pose && p.playerRef))
  const still = examples(read('2d-item')).find(p => p.action === 'generate')
  assert.ok(still?.type === 'item' && !('canvas' in still) && !('itemPreview' in still))
  assert.ok(read('2d-item').includes('comparison preview'))
  const retry = examples(read('2d-static')).find(p => p.action === 'process' && !p.video)
  assert.equal(retry.reference, still.reference)
  assert.equal(still.reference, '<reference_png>')
  assert.equal(retry.source, '<raw_png>')
  assert.ok(retry.name && retry.name !== still.name)
  assert.ok(!('geometry' in retry))
  const jobs = calls.filter(p => p.video)
  assert.deepEqual(jobs.map(p => p.video), ['submit', 'resume', 'process'])
  for (const job of jobs) {
    assert.equal(job.name, '<video_job_name>')
    assert.equal(job.reference, jobs[0].reference)
  }
  assert.deepEqual(jobs[2].frames, [21, 23, 25])
})

test('Vendor instructions match cached video selection and sheet previews', async () => {
  const { VIDEO_FRAME_COUNT } = await import('../.pi/lib/battle-video-decode.ts')
  const usage = readFileSync(new URL('../vendor/ffmpeg/README.md', import.meta.url), 'utf8')
  for (const term of ['type=town_npc', 'action=process', 'video=process', VIDEO_FRAME_COUNT + ' frames', 'tail-check.png', 'APNG']) {
    assert.ok(usage.includes(term), term)
  }
  assert.doesNotMatch(usage, /type=battle_video|\bGIF\b/i)
  assert.match(readFileSync(new URL('../vendor/unfake/README.md', import.meta.url), 'utf8'), /^# unfake pixel art/)
})
test('Animated items can be made and delivered from the item skill alone', () => {
  const text = read('2d-item')
  const calls = examples(text).filter(p => p.type === 'item_sheet' && !p.sheet)
  assert.deepEqual(calls.map(p => p.action), ['animate', 'assemble', 'check'])
  const [effect, assembly, check] = calls
  assert.equal(effect.animation, 'glow')
  assert.equal(effect.reference, '<finished_png>')
  assert.ok(assembly.sources.length >= 2 && assembly.duration > 0)
  assert.equal(check.source, '<finished_sheet_png>')
  assert.equal(check.frames, assembly.sources.length)
  assert.equal(check.duration, assembly.duration)
  for (const term of ['twinkle', 'shine', 'pulse', 'strength', 'ticksPerFrame', 'DrawAnimationVertical',
    'AnimatesAsSoul', 'animation preview', 'Art Card', 'finished PNG', '../2d-sheet/SKILL.md']) {
    assert.ok(text.includes(term), term)
  }
})
test('The registered item animation options preserve video frame selection', () => {
  let tool
  register({ registerTool(value) { tool = value } })
  const fields = tool.parameters.properties ?? tool.parameters
  for (const key of ['animation', 'sources', 'strength', 'duration', 'frames', 'world']) {
    assert.ok(Object.hasOwn(fields, key), key)
  }
  const frames = fields.frames.inner ?? fields.frames
  const choices = Object.values(frames.anyOf ?? frames).map(c => c.inner ?? c)
  assert.ok(choices.some(c => c.minimum === 2 && c.maximum === 64))
  assert.ok(choices.some(c => c.minItems === 1 && c.maxItems === 32))
  assert.ok(tool.promptGuidelines.some(line => line.includes('2d-item') && line.includes('item_sheet')))
})
