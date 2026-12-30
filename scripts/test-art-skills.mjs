import assert from 'node:assert/strict'
import { readFileSync, existsSync } from 'node:fs'
import test from 'node:test'

const overview = new URL('../.pi/skills/2d-art/SKILL.md', import.meta.url)
test('Static art separates paid jobs and offline operations', () => {
  const text=read('2d-static')
  for(const word of ['process_2d_asset','generate_2d_asset','map','hue','gradient','mask','cached PNG offline','Confirm each paid request'])assert.ok(text.includes(word),word)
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
import register from '../.pi/extensions/generate-2d-asset.ts'
import previewArt from '../.pi/extensions/preview-2d-asset.ts'
import findAsset from '../.pi/extensions/find-game-asset.ts'
import processArt from '../.pi/extensions/process-2d-asset.ts'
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
})

test('Art overview covers design approval, integration and review', () => {
  const text = read('2d-art').toLowerCase()
  assert.match(text, /player's confirmation before implementation or paid generation/)
  assert.match(read('2d-projectile'), /player's approval for poses 0, 4, 6 and 7/)
  assert.match(read('2d-town-npc'), /player's approval for one representative pose/)
  for (const term of ['request', 'design', 'confirm', 'paid', 'cancel', 'resource pack', 'modder/assets',
    'original dimensions', 'silhouette', 'animation', 'restore', 'validate_mod']) {
    assert.ok(text.includes(term), term)
  }
  const review = read('2d-static').toLowerCase()
  for (const term of ['shading','pixel scale','transparency']) assert.ok(review.includes(term), term)
})
test('Item art explains shared textures', () => {
  const text = read('2d-item')
  const shared = text.split('## Shared textures')[1].split('\n## ')[0].trim()
  assert.match(shared, /Inventory icons, world drops and held items may share the same texture/)
  assert.match(shared, /all three places/)
  assert.doesNotMatch(shared, /SKILL[.]md|[.]cs\b/)
})
test('Item art distinguishes replacements from searches for new references', () => {
  const reference = read('2d-item').split('## Find a reference')[1]?.split('\n## ')[0]
  assert.ok(reference)
  assert.match(reference, /replacement.*original.*dimensions.*layout/i)
  const [replacement, newItem] = reference.split(/For a new item/i)
  for (const section of [replacement, newItem]) {
    assert.ok(examples(section).some(call => call.action === 'search' && call.type === 'Item'))
    assert.ok(examples(section).some(call => call.action === 'extract' && call.key))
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
  assert.match(read('2d-art'), /only existing artwork or player images/i)
  for (const name of ['art', 'item', 'npc', 'projectile', 'sheet', 'town-npc', 'tile'])
    assert.match(read('2d-' + name), /approved client test/i, name)
})
test('Static edits reuse the selected file',()=>assert.match(read('2d-art'),/same selected PNG/))
test('Item generation shows only the paid generation step', () => {
  const sections = read('2d-item').split(/^## /m)
  const generation = sections.find(s => /^Item art generation\s*$/im.test(s))
  assert.ok(generation, 'Missing item art generation guidance')
  const calls = examples(generation)
  assert.ok(calls.length > 0, 'Missing image generation example')
  for (const call of calls) {
    assert.equal(call.action, 'generate')
    assert.equal(call.type, 'image')
  }
  assert.match(generation, /\bgenerate_2d_asset\b/)
  assert.match(generation, /\bonly\b[^.]*\bexplicit(?:ly)?\b[^.]*\brequests?\b/i)
  assert.match(generation, /\bpaid\s+(?:confirmation|approval)\b/i)
  assert.doesNotMatch(generation, /process_2d_asset|\bfinish\b/i)
})
test('Card requests use the preview tool on selected PNGs',()=>{
 for (const name of ['2d-art','2d-sheet','2d-static','2d-item'])
  for (const p of examples(read(name))) assert.equal(p.preview,undefined)
 const previews=examples(read('2d-item')).filter(p=>!p.action)
 for(const type of ['item','food','animated_item'])assert.ok(previews.some(p=>p.type===type&&p.key&&p.source))
 assert.ok(previews.some(p=>p.type==='item'&&!p.key&&p.source))
})
test('Item cards distinguish simulation from client checks',()=>{
 const text=read('2d-item')
 assert.match(text,/Report client observations separately from simulations/)
})
test('Sheet scripts preserve gaps and check real sampling',()=>{
 const text=read('2d-sheet')
 for(const term of ['stride','22 by 24','two gap rows','decodePng','encodePng','assemble','back to front']) assert.ok(text.includes(term),term)
})
test('Tile and chair layouts retain their distinct strides and heights',()=>{
 const text=read('2d-tile')
 assert.match(text,/16 columns and 15 rows/)
 assert.match(text,/row heights are 16 and 18/)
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
 assert.ok(read('2d-'+name).includes('2d-sheet'))
 })
}
test('All examples use public tool parameters',()=>{
 const tools={}
 for(const load of [register,processArt,findAsset,previewArt])load({registerTool(t){tools[t.name]=t.parameters}})
 for(const name of ['art',...pages]){
  const text=read('2d-'+name)
  for(const m of text.matchAll(/```json\r?\n([\s\S]*?)\r?\n```/g)){
   const call=JSON.parse(m[1])
   const label=text.slice(0,m.index).trimEnd().split(/\r?\n/).at(-1).match(/^`(\w+)`$/)?.[1]
   if(['art','static','sheet','item'].includes(name))assert.ok(tools[label],name+' example needs a registered tool name')
   const schema=tools[label ?? (call.type?'generate_2d_asset':'process_2d_asset')]
   for(const key of Object.keys(call))assert.ok(Object.hasOwn(schema.properties??schema,key),key)
   for(const key of schema.required??[])assert.ok(Object.hasOwn(call,key),key)
   if(call.action==='generate')assert.ok(call.reference&&call.prompt&&call.out)
   if(schema===tools.process_2d_asset)assert.ok(call.source && (call.action==='preview' || call.out))
   assert.doesNotMatch(call.prompt??'',/Match the framing|Maintain the character design|Keep the baseline/)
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
 const jobs=examples(read('2d-town-npc'))
 assert.deepEqual(jobs.map(j=>j.action),['generate','resume','finish'])
 assert.equal(jobs[0].out,jobs[1].out)
 assert.equal(jobs[1].taskId,jobs[2].taskId)
 assert.deepEqual(jobs[2].frames,[21,23,25])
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
