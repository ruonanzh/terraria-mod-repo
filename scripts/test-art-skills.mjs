import assert from 'node:assert/strict'
import { readFileSync, existsSync, readdirSync } from 'node:fs'
import { createRequire, registerHooks } from 'node:module'
import { pathToFileURL } from 'node:url'
import test from 'node:test'

const overview = new URL('../.pi/skills/2d-art/SKILL.md', import.meta.url)
test('Static art distinguishes whole-sheet masks from cropped output', () => {
  const text=read('2d-static')
  for (const word of ['process_2d_asset', 'map', 'hue', 'gradient', 'mask', 'crop', 'source']) assert.ok(text.includes(word), word)
  assert.match(text, /mask.*alpha/i)
  assert.match(text, /crop.*(?:rectangle|region)/i)
  assert.ok(examples(read('2d-tile')).some(p => p.action === 'recolor' && p.mask && !p.crop))
})
test('Versioned recolors use a common source and different destinations',()=>{
 for(const page of ['static','item']){
  const colors=examples(read('2d-'+page)).filter(p=>p.action==='recolor')
  assert.ok(colors.length>=2)
  assert.equal(colors[0].source,colors[1].source)
  assert.equal(colors[0].out.replace('_v1','_v2'),colors[1].out)
  assert.notEqual(colors[0].out,colors[1].out)
  assert.notDeepEqual(colors[0].map??colors[0].targetColor??colors[0].gradient,colors[1].map??colors[1].targetColor??colors[1].gradient)
 }
})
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
test('mount examples recolor both wolf sheets and preview the assembled pack', () => {
  const calls = examples(read('2d-mount'))
  const keys = ['Images/Extra_253', 'Images/Extra_254']
  assert.ok(calls.some(c => c.action === 'batch' && keys.every(k => c.keys.includes(k))))
  const layers = keys.map(k => calls.find(c => c.action === 'recolor' && c.out.endsWith('/pack/Content/'+k+'.png')))
  assert.ok(layers.every(Boolean))
  assert.notEqual(layers[0].source, layers[1].source)
  assert.deepEqual(layers[0].gradient, layers[1].gradient)
  assert.ok(calls.some(c => c.type === 'mount' && c.source === layers[0].out))
})
const pages = ['static', 'sheet', 'tile', 'item', 'ui', 'environment', ...Object.keys(routes)]
function checkPage(name) {
  const text = read(name)
  assert.equal(text.match(/^---\r?\nname: ([\w-]+)\r?\ndescription: .+/)?.[1], name)
  assert.doesNotMatch(text, /champion|zodiac|godot|\b(EquipLoader|ExamplePerson)\b/i)
  const prose = text.replace(/^```md\r?\n[\s\S]*?^```$/gm, "")
  for (const [, href] of prose.matchAll(/\]\(([^)#]+)/g)) {
    const target = new URL(href, new URL('../' + name + '/SKILL.md', overview))
    if (target.protocol === 'file:') assert.ok(existsSync(target), href)
  }
  return text
}
test('Art overview links to the game data and specialized pages', () => {
  const text = checkPage('2d-art')
  assert.ok(text.includes("docs/game-data/INDEX.md"))
  for (const name of [...pages.map(n => '2d-' + n), 'mod-creator', 'mod-page']) {
    assert.ok(text.includes('](../' + name + '/SKILL.md)'), name)
  }
})
test('Image examples cover optional comparison and ordinary previews', () => {
  const images = examples(read('2d-art')).filter(p => p.type === 'image' && !p.action)
  assert.ok(images.some(p => p.compareKey?.startsWith('Images/') && p.source))
  assert.ok(images.some(p => !p.compareKey && p.source.includes('/pack/Content/Images/')))
  assert.ok(images.every(p => !p.key))
  const calls = examples(read('2d-static'))
  const finished = calls.find(p => p.action === 'outline')
  assert.ok(calls.some(p => p.type === 'image' && p.source === finished.out))
})

test('Art approval covers the design, video first frame and paid requests without fixed pose gates', () => {
  const text = read('2d-art')
  assert.match(text, /design.*confirm|confirm.*design/i)
  assert.match(text, /(?:approv|confirm).*first frame|first frame.*(?:approv|confirm)/i)
  assert.match(text, /(?:confirm|approv).*each paid|each paid.*(?:confirm|approv)/i)
  assert.match(text, /generate_2d_asset.*request.*AI/i)
  assert.match(text, /cancel/i)
  for (const name of pages)
    assert.doesNotMatch(read('2d-' + name), /(?:approval|confirm).*poses? \d/i)
})
test('Item art explains shared textures', () => {
  assert.match(read('2d-item'), /inventory.*world.*held.*share.*texture/i)
})
test('Item art distinguishes replacements from searches for new references', () => {
  const text = read('2d-item')
  assert.match(text, /replacement.*original.*dimensions.*layout/i)
  const calls = examples(text)
  for (const field of ['query', 'key']) {
    const items = calls.filter(p => field === 'query' ? p.action === 'search' && p.type === 'Item' : p.action === 'extract')
    assert.ok(new Set(items.map(p => p[field]).filter(Boolean)).size >= 2)
  }
})
test('Item review covers in-game visuals and stays within art scope', () => {
  const text = read('2d-item').toLowerCase()
  for (const term of ['inventory', 'world', 'held', 'pack/content/images/', 'modder/assets']) {
    assert.ok(text.includes(term), term)
  }
  assert.doesNotMatch(text, /\b(crafting|recipes?|stacking|locali[sz]\w*|player saves?|save files?)\b/)
})
test('The coding and art guides route item textures to item art', () => {
  for (const name of ['mod-creator', 'terraria-modder', '2d-art'])
    assert.ok(read(name).includes('](../2d-item/SKILL.md)'), name)
  assert.match(read('2d-art'), /new or changed items.*reuse game art/)
})
test('Plans use existing art and client checks require approval', () => {
  assert.match(read('mod-page'), /do not create artwork for the proposal/i)
  assert.match(read('2d-art'), /existing artwork.*(?:images|attachments)/i)
  assert.match(read('mod-creator'), /game test.*(?:requests|approves)/i)
})
test('Static edits reuse the selected file',()=>assert.match(read('2d-art'),/same selected PNG/))
test('Item generation shows only the paid generation step', () => {
  const text = read('2d-item')
  const calls = examples(text)
  assert.ok(calls.some(p => p.action === 'generate' && p.type === 'image'))
  assert.ok(!calls.some(p => p.action === 'finish'))
  assert.ok(text.includes('../2d-art/SKILL.md'))
})
test('Card requests use the preview tool on selected PNGs',()=>{
 for (const name of ['2d-art','2d-sheet','2d-static','2d-item'])
  for (const p of examples(read(name))) assert.equal(p.preview,undefined)
 const previews=examples(read('2d-item')).filter(p=>!p.action)
 for(const type of ['item','food','animated_item'])assert.ok(previews.some(p=>p.type===type&&p.key&&p.source))
 assert.ok(previews.some(p=>p.type==='item'&&!p.key&&p.source))
})
test('Delivery distinguishes offline previews from client observations',()=>{
 assert.match(read('how-to-speak'),/offline.*client/i)
 assert.match(read('mod-creator'),/validation.*loading.*behavior/i)
})
test('Sheet scripts preserve gaps and check real sampling',()=>{
 const text=read('2d-sheet')
 for(const term of ['stride','22 by 24','two gap rows','decodePng','encodePng','assemble','back to front']) assert.ok(text.includes(term),term)
})
test('Tile and chair layouts retain their distinct strides and heights',()=>{
 const text=read('2d-tile')
 assert.match(text,/16 columns and 15 rows/)
 assert.match(text,/rows?.*16 and 18/)
 assert.equal(layout('static',{template:'tile',columns:16,rows:15,step:[18,18],sample:[16,16]},288,270).cells.length,240)
})
for (const name of pages) {
 test('Current tool vocabulary in 2d-'+name,()=>{
 const skill=checkPage('2d-'+name)
 assert.ok(skill.includes('](../2d-art/SKILL.md)'))
 assert.doesNotMatch(skill,/action=(refs|assemble|process|check)|type=(item|static|food)|video=(submit|resume|process)/)
 })
}
for(const [name,[type,template,width,height]] of Object.entries(routes)){
 test('Local sheet layouts remain available for '+name,()=>{
 assert.ok(layout(type,{template},width,height).cells.length)
 assert.ok(examples(read('2d-'+name)).length, name)
 })
}
test('Every JSON example names a registered tool and uses its public parameters', async (t) => {
  const skills = new URL('../.pi/skills/', import.meta.url)
  const extensions = new URL('../extensions/', skills)
  // A standalone checkout has only the dev harness stubs. In Desktop, also check values and types.
  let check
  const desktop = new URL('../../pi-desktop/', import.meta.url)
  if (existsSync(new URL('node_modules/typebox/package.json', desktop))) {
    const resolve = createRequire(new URL('package.json', desktop)).resolve
    const typebox = pathToFileURL(resolve('typebox')).href
    check = (await import(pathToFileURL(resolve('typebox/value')).href)).Check
    const hook = registerHooks({
      resolve(id, ctx, next) {
        return id === 'typebox' ? { shortCircuit: true, url: typebox } : next(id, ctx)
      }
    })
    t.after(() => hook.deregister())
  }
  const tools = new Map()
  for (const file of readdirSync(extensions).filter(file => file.endsWith('.ts'))) {
    const { default: register } = await import(new URL(file, extensions))
    register({ registerTool(tool) { tools.set(tool.name, tool.parameters) }, registerCommand() {} })
  }
  for (const dir of readdirSync(skills, { withFileTypes: true })) {
    if (!dir.isDirectory()) continue
    const text = read(dir.name)
    for (const m of text.matchAll(/^```json\r?\n([\s\S]*?)\r?\n```/gm)) {
      const before = text.slice(0, m.index)
      const where = dir.name + ':' + before.split('\n').length
      const label = before.trimEnd().split('\n').at(-1).match(/^`(\w+)`$/)?.[1]
      const schema = tools.get(label)
      assert.ok(schema, where + ' needs the registered tool name directly above the example')
      const call = JSON.parse(m[1])
      for (const key of Object.keys(call))
        assert.ok(Object.hasOwn(schema.properties ?? schema, key), where + ' unknown ' + key)
      if (check) assert.ok(check(schema, call), where + ' invalid parameters for ' + label)
      if (label === 'generate_2d_asset' && call.action === 'generate')
        assert.ok(call.reference && call.prompt && call.out, where)
      if (label === 'process_2d_asset') assert.ok(call.source && call.out, where)
      assert.doesNotMatch(call.prompt ?? '', /Match the framing|Maintain the character design|Keep the baseline/)
    }
  }
})

test('Animation examples include known and custom layouts',()=>{
 const calls=examples(read('2d-sheet')).filter(p=>p.type==='animation')
 assert.ok(calls.some(p=>p.key && p.actions && !p.frames))
 assert.ok(calls.some(p=>!p.key && p.frames && p.duration))
 assert.ok(examples(read('2d-sheet')).some(p=>p.type==='on_ground' && p.frame===0))
})

test('Vendor instructions match cached video selection and sheet previews', async () => {
  const { VIDEO_FRAME_COUNT } = await import('../.pi/lib/battle-video-decode.ts')
  const usage = readFileSync(new URL('../vendor/ffmpeg/README.md', import.meta.url), 'utf8')
  for (const term of ['type=video', 'action=finish', 'taskId', VIDEO_FRAME_COUNT + ' frames', 'tail-check.png', 'APNG']) {
    assert.ok(usage.includes(term), term)
  }
  assert.doesNotMatch(usage, /type=battle_video|\bGIF\b/i)
  assert.match(readFileSync(new URL('../vendor/unfake/README.md', import.meta.url), 'utf8'), /^# unfake pixel art/)
})
test('A replacement uses the item key instead of a second set of frame counts or timings',()=>{
 const effect=examples(read('2d-item')).find(p=>p.action==='animate')
 assert.equal(effect.animation,'twinkle')
 assert.equal(effect.key,'Images/Item_75')
 assert.equal(effect.frames,undefined)
 assert.equal(effect.duration,undefined)
 assert.ok(effect.out.endsWith('.png'))
})
test('Video submission, recovery and selection share one task',()=>{
 const jobs = examples(read('2d-sheet')).filter(p => p.type === 'video')
 const submit = jobs.find(p => p.action === 'generate')
 assert.ok(submit?.out)
 const resume = jobs.find(p => p.action === 'resume' && p.out === submit.out)
 assert.ok(resume?.taskId)
 const finish = jobs.find(p => p.action === 'finish' && p.taskId === resume.taskId)
 assert.ok(finish?.frames?.length)
 assert.ok(finish.frames.every((f,i,a) => Number.isInteger(f) && f >= 0 && (!i || f > a[i-1])))
})
test('PNG examples distinguish inspecting an attachment from saving it in the bound project', () => {
 const calls = examples(read('2d-art')).filter(p=>p.source==='<player_attachment_path>' && p.type==='image')
 assert.ok(calls.some(p=>!p.out))
 assert.ok(calls.some(p=>/^your_mods\/[^/]+\/\.preview\/.+\.png$/.test(p.out)))
 assert.match(read('mod-creator'),/2d-art\/SKILL.md#use-player-images/)
})
test('Comparison previews cover complete sheets and representative frames and use resource keys', () => {
 const calls=examples(read('2d-sheet'))
 assert.ok(calls.some(p=>p.action==='preview' && p.keys && !p.singleFrame))
 assert.ok(calls.some(p=>p.action==='preview' && p.type && p.singleFrame))
 assert.ok(calls.some(p=>p.action==='info' && p.key))
 assert.ok(calls.some(p=>p.action==='batch' && p.keys))
})
