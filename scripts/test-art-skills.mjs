import assert from 'node:assert/strict'
import { readFileSync, existsSync } from 'node:fs'
import test from 'node:test'

const overview = new URL('../.pi/skills/2d-art/SKILL.md', import.meta.url)
test('Art overview routes a local recolor without a paid retry', () => {
  const text = readFileSync(overview, 'utf8')
  assert.match(text, /^---\r?\nname: 2d-art\r?\ndescription: .+/)
  for (const entry of ['generate_2d_asset', 'type=static', 'action=refs', 'action=generate',
    'action=process', 'action=check', 'cancel', 'confirmation', 'cached', 'native size']) {
    assert.ok(text.includes(entry), entry)
  }
  for (const term of ['action=recolor', 'mode=map', 'mode=hue', 'mode=gradient']) {
    assert.ok(text.includes(term), term)
  }
  const call = examples(text).find(p => p.action === 'recolor')
  assert.equal(call?.mode, 'map')
  assert.deepEqual(call.map, { '<source_color>': '<target_color>' })
  assert.equal(examples(text).find(p => p.action === 'check').source, '<finished_png>')
  assert.ok(call.mask && call.reference && !call.source)
  for (const [, href] of text.matchAll(/\]\(([^)#]+)/g)) assert.ok(existsSync(new URL(href, overview)), href)
})
test('Generated static images include a comparison and visual review', () => {
  const text = readFileSync(overview, 'utf8')
  for (const term of ['image 1', 'image 2', 'image 3', 'origin', 'mask', 'unselected', 'restore', '## Process and review',
    'automatically prepares', 'comparison preview', 'silhouette', 'shading', 'pixel scale',
    'transparency', 'animation consistency', 'NEXT', 'manually edited PNG']) {
    assert.ok(text.includes(term), term)
  }
  assert.doesNotMatch(text, /champion|zodiac|godot/i)
})

import register from '../.pi/extensions/generate-2d-asset.ts'
import { layout } from '../.pi/lib/art-layout.ts'
const routes = {
  item: ['item_sheet', 'star', 22, 208],
  npc: ['npc', 'slime', 32, 52],
  'town-npc': ['town_npc', 'guide', 40, 1456],
  projectile: ['projectile', 'bunny', 48, 320],
  equipment: ['equipment', 'coat', 360, 224],
  hair: ['hair', 'hair', 40, 784],
  'player-skin': ['player_skin', 'skin', 40, 1118]
}
const examples = text => [...text.matchAll(/```json\r?\n([\s\S]*?)\r?\n```/g)].map(m => JSON.parse(m[1]))
const read = name => readFileSync(new URL('../' + name + '/SKILL.md', overview), 'utf8')
for (const name of ['art', ...Object.keys(routes)]) {
  test('Art placeholders are documented locally in 2d-' + name, () => {
    const skill = read('2d-' + name)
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
    assert.ok(read('2d-art').includes('../2d-' + name + '/SKILL.md'))
    const skill = read('2d-' + name)
    assert.ok(skill.includes('name: 2d-' + name) && skill.includes('../2d-art/SKILL.md'))
    const call = examples(skill).find(p => p.sheet?.template === template)
    assert.equal(call.type, type)
    const { cells } = layout(type, call.sheet, width, height)
    for (const m of call.sheet.mapping ?? []) assert.ok(cells[m.to])
    if (['equipment','hair','player_skin'].includes(type)) assert.ok(call.sheet.layers.length >= 2)
    assert.doesNotMatch(skill, /champion|zodiac|Godot/i)
  })
}
test('Documented art calls use registered fields and omit provider boilerplate', () => {
  assert.ok(read('mod-creator').includes('../2d-art/SKILL.md'))
  let fields
  register({ registerTool(tool) { fields = tool.parameters.properties ?? tool.parameters } })
  const calls = ['art', ...Object.keys(routes)].flatMap(n => examples(read('2d-' + n)))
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
  assert.ok(still && !('canvas' in still))
  assert.ok(read('2d-item').includes('comparison preview'))
  const retry = examples(read('2d-art')).find(p => p.action === 'process' && !p.video)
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
