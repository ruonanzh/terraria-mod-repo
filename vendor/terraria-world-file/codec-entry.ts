import { isDeepStrictEqual } from 'node:util'
import BinaryReader from 'codec-source/BinaryReader'
import BinarySaver from 'codec-source/BinarySaver'
import FileReader, { type WorldProperties } from 'codec-source/FileReader'
import sections, { type Section } from 'codec-source/sections'

const maxWorldBytes = 512 * 1024 * 1024
const sectionNames = Object.keys(sections) as Section.Name[]
const originals = new WeakMap<Section.DataMap, {
  buffer: ArrayBuffer
  tiles: Section.Data<'worldTiles'>['tiles']
  width: number
  height: number
}>()

export async function readWld(bytes: Uint8Array): Promise<Section.DataMap> {
  if (!(bytes instanceof Uint8Array)) throw new TypeError('Expected WLD bytes')
  if (bytes.length > maxWorldBytes) throw new RangeError('World file exceeds 512 MiB')
  const buffer = Uint8Array.from(bytes).buffer
  const data = (await new FileReader().loadBuffer(buffer)).parse()
  const { tiles } = data.worldTiles
  originals.set(data, { buffer, tiles, width: tiles.width, height: tiles.height })
  return data
}

export function writeWld(data: Section.DataMap): Uint8Array {
  const source = originals.get(data)
  if (!source) throw new TypeError('Expected a decoded WLD world')
  const bytes = new Uint8Array(source.buffer)
  const inputView = new DataView(source.buffer)
  const version = inputView.getInt32(0, true)
  const pointerCount = inputView.getInt16(24, true)
  const names = sectionNames.filter((name) => version >= 225 || (name !== 'bestiary' && name !== 'creativePowers'))
  if (Reflect.ownKeys(data).length !== names.length || names.some((name) => !Object.hasOwn(data, name))) {
    throw new TypeError('Unexpected WLD sections')
  }
  const pointers = [0]
  for (let i = 0; i < names.length - 1; i++) pointers.push(inputView.getInt32(26 + i * 4, true))
  pointers.push(bytes.length)

  const reader = new BinaryReader().loadBuffer(source.buffer)
  reader.setSection(0, pointers[1])
  const format = sections.fileFormatHeader.parse(reader)
  const { header, fileFormatHeader, worldTiles } = data
  const tiles = worldTiles.tiles
  const { width, height } = source
  if (
    tiles !== source.tiles || tiles.width !== width || tiles.height !== height || tiles.count !== width * height ||
    Reflect.ownKeys(worldTiles).length !== 1 ||
    header.maxTilesX !== width || header.maxTilesY !== height ||
    !isDeepStrictEqual({ ...format, revision: fileFormatHeader.revision, favorite: fileFormatHeader.favorite }, { ...fileFormatHeader }) ||
    !Number.isInteger(fileFormatHeader.revision) || fileFormatHeader.revision < 0 || fileFormatHeader.revision > 0xffffffff ||
    typeof fileFormatHeader.favorite !== 'boolean'
  ) {
    throw new RangeError('Unsupported WLD format or dimensions edit')
  }
  for (const name of ['blockId', 'wallId', 'flags', 'frameX', 'frameY', 'blockColor', 'wallColor', 'liquidAmount', 'liquidType'] as const) {
    const expected = ['blockId', 'wallId', 'flags'].includes(name) ? Uint16Array :
      name === 'frameX' || name === 'frameY' ? Int16Array : Uint8Array
    if (!(tiles[name] instanceof expected) || tiles[name].length !== width * height) {
      throw new RangeError(`Invalid WLD tile storage ${name}`)
    }
  }
  const world: WorldProperties = { version, pointers, importants: format.importants, width, height, mapName: header.mapName, worldId: header.worldId }

  const saver = new BinarySaver()
  saver.saveBytes(bytes.subarray(0, pointers[1]))
  const newOffsets = [saver.getPosition()]
  for (let i = 1; i < names.length; i++) {
    const name = names[i]
    const start = pointers[i]
    const end = pointers[i + 1]
    reader.setSection(start, end)
    if (name === 'worldTiles') {
      sections.worldTiles.saveWithSource(saver, worldTiles, world, bytes, reader)
    } else {
      const section = sections[name] as Section.IO
      const original = section.parse(reader, world)
      let current = data[name]
      if (name === 'chests') {
        current = {
          ...data.chests,
          chests: data.chests.chests.map((chest) => {
            if (!chest.items) return chest
            return { ...chest, items: Array.from(chest.items, (item) => item ?? null) }
          }),
        }
      }
      if (name === 'footer') {
        const before = original as Section.Data<'footer'>
        if (!isDeepStrictEqual(data.footer, before)) {
          if (!data.footer.signoff1 || data.footer.signoff2 !== header.mapName || data.footer.signoff3 !== header.worldId) {
            throw new RangeError('WLD footer must match the world name and ID')
          }
        } else if (before.signoff2 !== header.mapName || before.signoff3 !== header.worldId) {
          // Preserve the original footer unless the corresponding header value changed.
          reader.setSection(pointers[1], pointers[2])
          const oldHeader = sections.header.parse(reader, world)
          if (oldHeader.mapName !== header.mapName || oldHeader.worldId !== header.worldId) {
            current = Object.assign(structuredClone(before), { signoff1: true, signoff2: header.mapName, signoff3: header.worldId })
          }
        }
      }
      if (isDeepStrictEqual({ ...original }, { ...current })) {
        saver.saveBytes(bytes.subarray(start, end))
      } else {
        const baseline = new BinarySaver()
        section.save(baseline, original, name === 'footer'
          ? { ...world, mapName: (original as Section.Data<'footer'>).signoff2, worldId: (original as Section.Data<'footer'>).signoff3 }
          : world)
        const originalBytes = new Uint8Array(baseline.getBuffer(), 0, baseline.getPosition())
        if (originalBytes.length !== end - start || originalBytes.some((value, index) => value !== bytes[start + index])) {
          throw new RangeError(`Unsupported WLD encoding in edited section ${name}`)
        }
        const writtenStart = saver.getPosition()
        section.save(saver, current, world)
        const check = new BinaryReader().loadBuffer(saver.getBuffer())
        check.setSection(writtenStart, saver.getPosition())
        const roundTrip = section.parse(check, world)
        if (check.getPosition() !== saver.getPosition() || !isDeepStrictEqual({ ...roundTrip }, { ...current })) {
          throw new RangeError(`Unsupported WLD edit in section ${name}`)
        }
      }
    }
    newOffsets.push(saver.getPosition())
  }

  saver.trimBuffer()
  const output = saver.getBuffer()
  const outputView = new DataView(output)
  outputView.setUint32(12, fileFormatHeader.revision, true)
  const flags = inputView.getBigUint64(16, true)
  outputView.setBigUint64(16, (flags & ~1n) | BigInt(fileFormatHeader.favorite), true)
  const knownOffsets = names.length - 1
  const changedOffsets = newOffsets.some((value, index) => value !== pointers[index + 1])
  for (let i = 0; i < pointerCount; i++) {
    if (i < knownOffsets) {
      outputView.setInt32(26 + i * 4, newOffsets[i], true)
    } else if (changedOffsets && inputView.getInt32(26 + i * 4, true) !== 0) {
      throw new RangeError('Unsupported WLD edits with additional section pointers')
    }
  }
  return new Uint8Array(output)
}
