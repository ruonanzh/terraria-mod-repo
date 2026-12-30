// Generated from TEdit/terraria-world-file-ts at c59e20816cadc960c664dfe711e25af5dff74410. See LICENSE and README.md.

// src/BinaryReader.ts
var decoder = new TextDecoder();
var BinaryReader = class {
  get offset() {
    return this._offset;
  }
  set offset(offset) {
    if (!Number.isInteger(offset) || offset < 0 || offset > this.end) {
      throw new RangeError("Read exceeds world section bounds");
    }
    this._offset = offset;
  }
  loadBuffer(buffer) {
    this.view = new DataView(buffer);
    this._offset = 0;
    this.end = buffer.byteLength;
    return this;
  }
  readInt8() {
    this.offset += 1;
    return this.view.getInt8(this.offset - 1);
  }
  readUInt8() {
    this.offset += 1;
    return this.view.getUint8(this.offset - 1);
  }
  readInt16() {
    this.offset += 2;
    return this.view.getInt16(this.offset - 2, true);
  }
  readUInt16() {
    this.offset += 2;
    return this.view.getUint16(this.offset - 2, true);
  }
  readInt32() {
    this.offset += 4;
    return this.view.getInt32(this.offset - 4, true);
  }
  readUInt32() {
    this.offset += 4;
    return this.view.getUint32(this.offset - 4, true);
  }
  readInt64() {
    this.offset += 8;
    return this.view.getBigInt64(this.offset - 8, true);
  }
  readUInt64() {
    this.offset += 8;
    return this.view.getBigUint64(this.offset - 8, true);
  }
  readFloat32() {
    this.offset += 4;
    return this.view.getFloat32(this.offset - 4, true);
  }
  readFloat64() {
    this.offset += 8;
    return this.view.getFloat64(this.offset - 8, true);
  }
  readBoolean() {
    return Boolean(this.readUInt8());
  }
  readBytes(length) {
    if (!Number.isInteger(length) || length < 0) {
      throw new RangeError("Invalid byte count");
    }
    const start = this.offset;
    this.offset += length;
    return new Uint8Array(this.view.buffer, start, length).slice();
  }
  readString(length) {
    if (length === void 0) {
      length = this.readStringLength();
    }
    if (length > this.end - this.offset) {
      throw new RangeError("String length exceeds world section bounds");
    }
    return decoder.decode(this.readBytes(length));
  }
  readStringLength() {
    let length = 0;
    for (let shift = 0; shift <= 28; shift += 7) {
      const byte = this.readUInt8();
      if (shift === 28 && byte > 7) {
        throw new RangeError("Invalid encoded string length");
      }
      length |= (byte & 127) << shift;
      if ((byte & 128) === 0)
        return length;
    }
    throw new RangeError("Invalid encoded string length");
  }
  readArray(length, valueReader) {
    if (!Number.isInteger(length) || length < 0 || length > this.end - this.offset) {
      throw new RangeError("Invalid array length for world section");
    }
    const values = [];
    for (let i = 0; i < length; i++)
      values.push(valueReader());
    return values;
  }
  readArrayUntil(predicate, valueReader) {
    return Array.from((function* () {
      while (predicate()) {
        yield valueReader();
      }
    })());
  }
  readBits(length) {
    let bytes = [];
    for (let i = length; i > 0; i = i - 8) {
      bytes.push(this.readUInt8());
    }
    let bitValues = [];
    for (let i = 0, j = 0; i < length; i++, j++) {
      if (j == 8) {
        j = 0;
      }
      bitValues[i] = Boolean(bytes[~~(i / 8)] & 1 << j);
    }
    return bitValues;
  }
  getPosition() {
    return this.offset;
  }
  skipBytes(count) {
    this.offset += count;
  }
  getLength() {
    return this.view.byteLength;
  }
  setSection(start, end) {
    if (!Number.isInteger(start) || !Number.isInteger(end) || start < 0 || start > end || end > this.view.byteLength) {
      throw new RangeError("Invalid world section bounds");
    }
    this.end = end;
    this.offset = start;
  }
};

// src/section/FileFormatHeader.ts
var FileFormatHeaderData = class {
};
var FileFormatHeaderIO = class {
  parse(reader) {
    const data = new FileFormatHeaderData();
    data.version = reader.readInt32();
    data.magicNumber = reader.readString(7);
    data.fileType = reader.readUInt8();
    data.revision = reader.readUInt32();
    data.favorite = Boolean(reader.readInt64());
    data.pointers = reader.readArray(reader.readInt16(), () => reader.readInt32());
    data.importants = reader.readBits(reader.readUInt16());
    return data;
  }
};

// src/section/Header.ts
var HeaderData = class {
};
var HeaderIO = class {
  parse(reader, world) {
    const isV140 = world.version >= 225;
    const isV144 = world.version >= 269;
    const data = new HeaderData();
    data.mapName = reader.readString();
    data.seedText = reader.readString();
    data.worldGeneratorVersion = reader.readBytes(8);
    data.guid = reader.readBytes(16);
    data.worldId = reader.readInt32();
    data.leftWorld = reader.readInt32();
    data.rightWorld = reader.readInt32();
    data.topWorld = reader.readInt32();
    data.bottomWorld = reader.readInt32();
    data.maxTilesY = reader.readInt32();
    data.maxTilesX = reader.readInt32();
    data.gameMode = Number(isV140 && reader.readInt32());
    data.drunkWorld = isV140 && reader.readBoolean();
    data.getGoodWorld = world.version >= 227 && reader.readBoolean();
    data.getTenthAnniversaryWorld = world.version >= 238 && reader.readBoolean();
    data.dontStarveWorld = world.version >= 239 && reader.readBoolean();
    data.notTheBeesWorld = world.version >= 241 && reader.readBoolean();
    data.remixWorld = world.version >= 249 && reader.readBoolean();
    data.noTrapsWorld = world.version >= 266 && reader.readBoolean();
    data.zenithWorld = world.version >= 267 && reader.readBoolean();
    data.skyblockWorld = world.version >= 302 && reader.readBoolean();
    data.expertMode = !isV140 && reader.readBoolean();
    data.creationTime = reader.readBytes(8);
    data.lastPlayed = world.version >= 284 ? reader.readBytes(8) : new Uint8Array(8);
    data.moonType = reader.readUInt8();
    data.treeX = [reader.readInt32(), reader.readInt32(), reader.readInt32()];
    data.treeStyle = [reader.readInt32(), reader.readInt32(), reader.readInt32(), reader.readInt32()];
    data.caveBackX = [reader.readInt32(), reader.readInt32(), reader.readInt32()];
    data.caveBackStyle = [reader.readInt32(), reader.readInt32(), reader.readInt32(), reader.readInt32()];
    data.iceBackStyle = reader.readInt32();
    data.jungleBackStyle = reader.readInt32();
    data.hellBackStyle = reader.readInt32();
    data.spawnTileX = reader.readInt32();
    data.spawnTileY = reader.readInt32();
    data.worldSurface = reader.readFloat64();
    data.rockLayer = reader.readFloat64();
    data.tempTime = reader.readFloat64();
    data.tempDayTime = reader.readBoolean();
    data.tempMoonPhase = reader.readInt32();
    data.tempBloodMoon = reader.readBoolean();
    data.tempEclipse = reader.readBoolean();
    data.dungeonX = reader.readInt32();
    data.dungeonY = reader.readInt32();
    data.crimson = reader.readBoolean();
    data.downedBoss1 = reader.readBoolean();
    data.downedBoss2 = reader.readBoolean();
    data.downedBoss3 = reader.readBoolean();
    data.downedQueenBee = reader.readBoolean();
    data.downedMechBoss1 = reader.readBoolean();
    data.downedMechBoss2 = reader.readBoolean();
    data.downedMechBoss3 = reader.readBoolean();
    data.downedMechBossAny = reader.readBoolean();
    data.downedPlantBoss = reader.readBoolean();
    data.downedGolemBoss = reader.readBoolean();
    data.downedSlimeKing = reader.readBoolean();
    data.savedGoblin = reader.readBoolean();
    data.savedWizard = reader.readBoolean();
    data.savedMech = reader.readBoolean();
    data.downedGoblins = reader.readBoolean();
    data.downedClown = reader.readBoolean();
    data.downedFrost = reader.readBoolean();
    data.downedPirates = reader.readBoolean();
    data.shadowOrbSmashed = reader.readBoolean();
    data.spawnMeteor = reader.readBoolean();
    data.shadowOrbCount = reader.readUInt8();
    data.altarCount = reader.readInt32();
    data.hardMode = reader.readBoolean();
    data.afterPartyOfDoom = world.version >= 257 && reader.readBoolean();
    data.invasionDelay = reader.readInt32();
    data.invasionSize = reader.readInt32();
    data.invasionType = reader.readInt32();
    data.invasionX = reader.readFloat64();
    data.slimeRainTime = reader.readFloat64();
    data.sundialCooldown = reader.readUInt8();
    data.tempRaining = reader.readBoolean();
    data.tempRainTime = reader.readInt32();
    data.tempMaxRain = reader.readFloat32();
    data.oreTier1 = reader.readInt32();
    data.oreTier2 = reader.readInt32();
    data.oreTier3 = reader.readInt32();
    data.setBG0 = reader.readUInt8();
    data.setBG1 = reader.readUInt8();
    data.setBG2 = reader.readUInt8();
    data.setBG3 = reader.readUInt8();
    data.setBG4 = reader.readUInt8();
    data.setBG5 = reader.readUInt8();
    data.setBG6 = reader.readUInt8();
    data.setBG7 = reader.readUInt8();
    data.cloudBGActive = reader.readInt32();
    data.numClouds = reader.readInt16();
    data.windSpeed = reader.readFloat32();
    data.anglerWhoFinishedToday = reader.readArray(reader.readInt32(), () => reader.readString());
    data.savedAngler = reader.readBoolean();
    data.anglerQuest = reader.readInt32();
    data.savedStylist = reader.readBoolean();
    data.savedTaxCollector = reader.readBoolean();
    data.savedGolfer = isV140 && reader.readBoolean();
    data.invasionSizeStart = reader.readInt32();
    data.tempCultistDelay = reader.readInt32();
    data.killCount = reader.readArray(reader.readInt16(), () => reader.readInt32());
    data.claimableBanners = world.version >= 289 ? reader.readArray(reader.readInt16(), () => reader.readUInt16()) : [];
    data.fastForwardTimeToDawn = reader.readBoolean();
    data.downedFishron = reader.readBoolean();
    data.downedMartians = reader.readBoolean();
    data.downedAncientCultist = reader.readBoolean();
    data.downedMoonlord = reader.readBoolean();
    data.downedHalloweenKing = reader.readBoolean();
    data.downedHalloweenTree = reader.readBoolean();
    data.downedChristmasIceQueen = reader.readBoolean();
    data.downedChristmasSantank = reader.readBoolean();
    data.downedChristmasTree = reader.readBoolean();
    data.downedTowerSolar = reader.readBoolean();
    data.downedTowerVortex = reader.readBoolean();
    data.downedTowerNebula = reader.readBoolean();
    data.downedTowerStardust = reader.readBoolean();
    data.TowerActiveSolar = reader.readBoolean();
    data.TowerActiveVortex = reader.readBoolean();
    data.TowerActiveNebula = reader.readBoolean();
    data.TowerActiveStardust = reader.readBoolean();
    data.LunarApocalypseIsUp = reader.readBoolean();
    data.tempPartyManual = reader.readBoolean();
    data.tempPartyGenuine = reader.readBoolean();
    data.tempPartyCooldown = reader.readInt32();
    data.tempPartyCelebratingNPCs = reader.readArray(reader.readInt32(), () => reader.readInt32());
    data.Temp_Sandstorm_Happening = reader.readBoolean();
    data.Temp_Sandstorm_TimeLeft = reader.readInt32();
    data.Temp_Sandstorm_Severity = reader.readFloat32();
    data.Temp_Sandstorm_IntendedSeverity = reader.readFloat32();
    data.savedBartender = reader.readBoolean();
    data.DD2Event_DownedInvasionT1 = reader.readBoolean();
    data.DD2Event_DownedInvasionT2 = reader.readBoolean();
    data.DD2Event_DownedInvasionT3 = reader.readBoolean();
    data.setBG8 = Number(isV140 && reader.readUInt8());
    data.setBG9 = Number(isV140 && reader.readUInt8());
    data.setBG10 = Number(isV140 && reader.readUInt8());
    data.setBG11 = Number(isV140 && reader.readUInt8());
    data.setBG12 = Number(isV140 && reader.readUInt8());
    data.combatBookWasUsed = isV140 && reader.readBoolean();
    data.lanternNightCooldown = Number(isV140 && reader.readInt32());
    data.lanternNightGenuine = isV140 && reader.readBoolean();
    data.lanternNightManual = isV140 && reader.readBoolean();
    data.lanternNightNextNightIsGenuine = isV140 && reader.readBoolean();
    data.treeTopsVariations = isV140 ? reader.readArray(reader.readInt32(), () => reader.readInt32()) : [];
    data.forceHalloweenForToday = isV140 && reader.readBoolean();
    data.forceXMasForToday = isV140 && reader.readBoolean();
    data.savedOreTierCopper = Number(isV140 && reader.readInt32());
    data.savedOreTierIron = Number(isV140 && reader.readInt32());
    data.savedOreTierSilver = Number(isV140 && reader.readInt32());
    data.savedOreTierGold = Number(isV140 && reader.readInt32());
    data.boughtCat = isV140 && reader.readBoolean();
    data.boughtDog = isV140 && reader.readBoolean();
    data.boughtBunny = isV140 && reader.readBoolean();
    data.downedEmpressOfLight = isV140 && reader.readBoolean();
    data.downedQueenSlime = isV140 && reader.readBoolean();
    data.downedDeerclops = world.version >= 240 && reader.readBoolean();
    data.unlockedSlimeBlueSpawn = isV144 && reader.readBoolean();
    data.unlockedMerchantSpawn = isV144 && reader.readBoolean();
    data.unlockedDemolitionistSpawn = isV144 && reader.readBoolean();
    data.unlockedPartyGirlSpawn = isV144 && reader.readBoolean();
    data.unlockedDyeTraderSpawn = isV144 && reader.readBoolean();
    data.unlockedTruffleSpawn = isV144 && reader.readBoolean();
    data.unlockedArmsDealerSpawn = isV144 && reader.readBoolean();
    data.unlockedNurseSpawn = isV144 && reader.readBoolean();
    data.unlockedPrincessSpawn = isV144 && reader.readBoolean();
    data.combatBookVolumeTwoWasUsed = isV144 && reader.readBoolean();
    data.peddlersSatchelWasUsed = isV144 && reader.readBoolean();
    data.unlockedSlimeGreenSpawn = isV144 && reader.readBoolean();
    data.unlockedSlimeOldSpawn = isV144 && reader.readBoolean();
    data.unlockedSlimePurpleSpawn = isV144 && reader.readBoolean();
    data.unlockedSlimeRainbowSpawn = isV144 && reader.readBoolean();
    data.unlockedSlimeRedSpawn = isV144 && reader.readBoolean();
    data.unlockedSlimeYellowSpawn = isV144 && reader.readBoolean();
    data.unlockedSlimeCopperSpawn = isV144 && reader.readBoolean();
    data.fastForwardTimeToDusk = isV144 && reader.readBoolean();
    data.moondialCooldown = Number(isV144 && reader.readUInt8());
    if (world.version >= 287) {
      data.forceHalloweenForever = reader.readBoolean();
      data.forceXMasForever = reader.readBoolean();
    } else {
      data.forceHalloweenForever = false;
      data.forceXMasForever = false;
    }
    if (world.version >= 288) {
      data.vampireSeed = reader.readBoolean();
    }
    if (world.version >= 296) {
      data.infectedSeed = reader.readBoolean();
    }
    if (world.version >= 291) {
      data.tempMeteorShowerCount = reader.readInt32();
      data.tempCoinRain = reader.readInt32();
    } else {
      data.tempMeteorShowerCount = 0;
      data.tempCoinRain = 0;
    }
    if (world.version >= 297) {
      data.teamBasedSpawnsSeed = reader.readBoolean();
      const teamSpawnCount = reader.readUInt8();
      data.teamSpawns = reader.readArray(teamSpawnCount, () => ({
        x: reader.readInt16(),
        y: reader.readInt16()
      }));
    } else {
      data.teamBasedSpawnsSeed = false;
      data.teamSpawns = [];
    }
    data.dualDungeonsSeed = world.version >= 304 && reader.readBoolean();
    data.moreLightningSeed = world.version >= 323 && reader.readBoolean();
    data.noLightningSeed = world.version >= 323 && reader.readBoolean();
    data.noSpidersSeed = world.version >= 328 && reader.readBoolean();
    if (world.version >= 299 && world.version < 313) {
      reader.skipBytes(4);
    }
    if (world.version >= 299) {
      data.worldManifestData = reader.readString();
    } else {
      data.worldManifestData = "";
    }
    return data;
  }
};

// src/types.ts
var TileFlag = {
  IS_BLOCK_ACTIVE: 1 << 0,
  WIRE_RED: 1 << 1,
  WIRE_BLUE: 1 << 2,
  WIRE_GREEN: 1 << 3,
  WIRE_YELLOW: 1 << 4,
  ACTUATOR: 1 << 5,
  ACTUATED: 1 << 6,
  INVISIBLE_BLOCK: 1 << 7,
  INVISIBLE_WALL: 1 << 8,
  FULL_BRIGHT_BLOCK: 1 << 9,
  FULL_BRIGHT_WALL: 1 << 10,
  SLOPE_SHIFT: 11,
  SLOPE_MASK: 7 << 11
  // 3 bits for slope (values 0-5)
};
var CreativePowerType = /* @__PURE__ */ ((CreativePowerType2) => {
  CreativePowerType2[CreativePowerType2["FreezeTime"] = 0] = "FreezeTime";
  CreativePowerType2[CreativePowerType2["ModifyTimeRate"] = 8] = "ModifyTimeRate";
  CreativePowerType2[CreativePowerType2["FreezeRainPower"] = 9] = "FreezeRainPower";
  CreativePowerType2[CreativePowerType2["FreezeWindDirectionAndStrength"] = 10] = "FreezeWindDirectionAndStrength";
  CreativePowerType2[CreativePowerType2["DifficultySliderPower"] = 12] = "DifficultySliderPower";
  CreativePowerType2[CreativePowerType2["StopBiomeSpreadPower"] = 13] = "StopBiomeSpreadPower";
  return CreativePowerType2;
})(CreativePowerType || {});

// src/TileData.ts
var TileData = class {
  constructor(width, height) {
    this.width = width;
    this.height = height;
    this.count = width * height;
    this.blockId = new Uint16Array(this.count);
    this.frameX = new Int16Array(this.count);
    this.frameY = new Int16Array(this.count);
    this.blockColor = new Uint8Array(this.count);
    this.wallId = new Uint16Array(this.count);
    this.wallColor = new Uint8Array(this.count);
    this.liquidAmount = new Uint8Array(this.count);
    this.liquidType = new Uint8Array(this.count);
    this.flags = new Uint16Array(this.count);
  }
  index(x, y) {
    return x * this.height + y;
  }
  hasBlock(i) {
    return (this.flags[i] & TileFlag.IS_BLOCK_ACTIVE) !== 0;
  }
  getSlope(i) {
    return (this.flags[i] & TileFlag.SLOPE_MASK) >> TileFlag.SLOPE_SHIFT;
  }
  getTile(x, y) {
    if (!Number.isInteger(x) || !Number.isInteger(y) || x < 0 || x >= this.width || y < 0 || y >= this.height) {
      throw new RangeError("Invalid tile coordinates");
    }
    const i = this.index(x, y);
    const f = this.flags[i];
    const tile = {};
    if (f & TileFlag.IS_BLOCK_ACTIVE) {
      tile.blockId = this.blockId[i];
      if (this.frameX[i] !== 0)
        tile.frameX = this.frameX[i];
      if (this.frameY[i] !== 0)
        tile.frameY = this.frameY[i];
      if (this.blockColor[i] !== 0)
        tile.blockColor = this.blockColor[i];
      const slope = (f & TileFlag.SLOPE_MASK) >> TileFlag.SLOPE_SHIFT;
      if (slope)
        tile.slope = slope;
      if (f & TileFlag.ACTUATOR)
        tile.actuator = true;
      if (f & TileFlag.ACTUATED)
        tile.actuated = true;
      if (f & TileFlag.INVISIBLE_BLOCK)
        tile.invisibleBlock = true;
      if (f & TileFlag.FULL_BRIGHT_BLOCK)
        tile.fullBrightBlock = true;
    }
    if (this.wallId[i] !== 0) {
      tile.wallId = this.wallId[i];
      if (this.wallColor[i] !== 0)
        tile.wallColor = this.wallColor[i];
      if (f & TileFlag.INVISIBLE_WALL)
        tile.invisibleWall = true;
      if (f & TileFlag.FULL_BRIGHT_WALL)
        tile.fullBrightWall = true;
    }
    if (this.liquidAmount[i] !== 0) {
      tile.liquidAmount = this.liquidAmount[i];
      tile.liquidType = this.liquidType[i];
    }
    if (f & TileFlag.WIRE_RED)
      tile.wireRed = true;
    if (f & TileFlag.WIRE_BLUE)
      tile.wireBlue = true;
    if (f & TileFlag.WIRE_GREEN)
      tile.wireGreen = true;
    if (f & TileFlag.WIRE_YELLOW)
      tile.wireYellow = true;
    return tile;
  }
  copyTile(srcIdx, dstIdx) {
    this.blockId[dstIdx] = this.blockId[srcIdx];
    this.frameX[dstIdx] = this.frameX[srcIdx];
    this.frameY[dstIdx] = this.frameY[srcIdx];
    this.blockColor[dstIdx] = this.blockColor[srcIdx];
    this.wallId[dstIdx] = this.wallId[srcIdx];
    this.wallColor[dstIdx] = this.wallColor[srcIdx];
    this.liquidAmount[dstIdx] = this.liquidAmount[srcIdx];
    this.liquidType[dstIdx] = this.liquidType[srcIdx];
    this.flags[dstIdx] = this.flags[srcIdx];
  }
};

// src/section/WorldTiles.ts
var WorldTilesData = class {
};
var WorldTilesIO = class {
  parse(reader, world) {
    const data = new WorldTilesData();
    this.RLE = 0;
    const tiles = new TileData(world.width, world.height);
    data.tiles = tiles;
    for (let x = 0; x < world.width; x++) {
      for (let y = 0; y < world.height; y++) {
        const i = x * world.height + y;
        this.parseTileData(reader, world, tiles, i);
        if (this.RLE < 0 || this.RLE >= world.height - y) {
          throw new RangeError(`Invalid tile run length at ${x},${y}`);
        }
        while (this.RLE) {
          y++;
          tiles.copyTile(i, x * world.height + y);
          this.RLE--;
        }
      }
    }
    return data;
  }
  parseTileData(reader, world, tiles, i) {
    let tileFlags = 0;
    const flags1 = reader.readUInt8();
    let flags2 = 0, flags3 = 0, flags4 = 0;
    if (flags1 & 1 /* FLAG_2_EXISTS */) {
      flags2 = reader.readUInt8();
      if (flags2 & 1 /* FLAG_3_EXISTS */) {
        flags3 = reader.readUInt8();
        if (flags3 & 1 /* FLAG_4_EXISTS */) {
          flags4 = reader.readUInt8();
        }
      }
    }
    if (flags1 & 62 /* IS_NOT_EMPTY */) {
      if (flags1 & 2 /* BLOCK_ID_1 */) {
        tileFlags |= TileFlag.IS_BLOCK_ACTIVE;
        if (flags1 & 32 /* BLOCK_ID_2 */) {
          tiles.blockId[i] = reader.readUInt16();
        } else {
          tiles.blockId[i] = reader.readUInt8();
        }
        if (world.importants[tiles.blockId[i]]) {
          tiles.frameX[i] = reader.readInt16();
          tiles.frameY[i] = reader.readInt16();
          if (tiles.blockId[i] == 144) {
            tiles.frameY[i] = 0;
          }
        }
        if (flags3 & 8 /* BLOCK_COLOR_ID */) {
          tiles.blockColor[i] = reader.readUInt8();
        }
      }
      if (flags1 & 4 /* WALL_ID_1 */) {
        tiles.wallId[i] = reader.readUInt8();
        if (flags3 & 16 /* WALL_COLOR_ID */) {
          tiles.wallColor[i] = reader.readUInt8();
        }
      }
      const liquidType = (flags1 & 24 /* LIQUID_ID */) >> 3 /* LIQUID_ID_OFFSET */;
      if (liquidType) {
        tiles.liquidAmount[i] = reader.readUInt8();
        if (flags3 & 128 /* IS_SHIMMER_LIQUID */) {
          tiles.liquidType[i] = 4 /* Shimmer */;
        } else {
          tiles.liquidType[i] = liquidType;
        }
      }
    }
    if (flags2) {
      if (flags2 & 126 /* IS_NOT_EMPTY */) {
        if (flags2 & 2 /* IS_RED_WIRE */)
          tileFlags |= TileFlag.WIRE_RED;
        if (flags2 & 4 /* IS_BLUE_WIRE */)
          tileFlags |= TileFlag.WIRE_BLUE;
        if (flags2 & 8 /* IS_GREEN_WIRE */)
          tileFlags |= TileFlag.WIRE_GREEN;
        const slope = (flags2 & 112 /* SLOPE_ID */) >> 4 /* SLOPE_ID_OFFSET */;
        if (slope) {
          tileFlags |= slope << TileFlag.SLOPE_SHIFT;
        }
      }
      if (flags3) {
        if (flags3 & 126 /* IS_NOT_EMPTY */) {
          if (flags3 & 2 /* IS_ACTUATOR */)
            tileFlags |= TileFlag.ACTUATOR;
          if (flags3 & 4 /* IS_ACTUATED */)
            tileFlags |= TileFlag.ACTUATED;
          if (flags3 & 32 /* IS_YELLOW_WIRE */)
            tileFlags |= TileFlag.WIRE_YELLOW;
          if (flags3 & 64 /* WALL_ID_2 */) {
            reader.skipBytes(1);
            tiles.wallId[i] = 256 + tiles.wallId[i];
          }
        }
        if (flags4) {
          if (flags4 & 2 /* IS_INVISIBLE_BLOCK */)
            tileFlags |= TileFlag.INVISIBLE_BLOCK;
          if (flags4 & 4 /* IS_INVISIBLE_WALL */)
            tileFlags |= TileFlag.INVISIBLE_WALL;
          if (flags4 & 8 /* IS_FULL_BRIGHT_BLOCK */)
            tileFlags |= TileFlag.FULL_BRIGHT_BLOCK;
          if (flags4 & 16 /* IS_FULL_BRIGHT_WALL */)
            tileFlags |= TileFlag.FULL_BRIGHT_WALL;
        }
      }
    }
    tiles.flags[i] = tileFlags;
    switch (flags1 & 192 /* RLE */) {
      case 64 /* RLE_1 */:
        this.RLE = reader.readUInt8();
        break;
      case 128 /* RLE_2 */:
        this.RLE = reader.readInt16();
        break;
    }
  }
};

// src/section/Signs.ts
var SignsData = class {
};
var SignsIO = class {
  parse(reader) {
    const data = new SignsData();
    data.signs = reader.readArray(reader.readInt16(), () => this.parseSign(reader));
    return data;
  }
  parseSign(reader) {
    return {
      text: reader.readString(),
      position: {
        x: reader.readInt32(),
        y: reader.readInt32()
      }
    };
  }
};

// src/section/Chests.ts
var ChestsData = class {
};
var ChestsIO = class {
  parse(reader, world) {
    const data = new ChestsData();
    const totalChests = reader.readInt16();
    const globalMaxItems = world.version < 294 ? reader.readInt16() : 40;
    data.chests = reader.readArray(totalChests, () => this.parseChest(reader, world, globalMaxItems));
    return data;
  }
  parseChest(reader, world, globalMaxItems) {
    const data = {
      position: {
        x: reader.readInt32(),
        y: reader.readInt32()
      },
      name: reader.readString()
    };
    const maxItems = world.version >= 294 ? reader.readInt32() : globalMaxItems;
    if (world.version >= 294) {
      data.maxItems = maxItems;
    }
    data.items = reader.readArray(maxItems, () => this.parseItem(reader)).map((item) => item.stack ? item : null);
    if (!data.name) {
      delete data.name;
    }
    if (!data.items) {
      delete data.items;
    }
    return data;
  }
  parseItem(reader) {
    const stack = reader.readInt16();
    return {
      stack,
      id: Number(stack && reader.readInt32()),
      prefix: Number(stack && reader.readUInt8())
    };
  }
};

// src/section/NPCs.ts
var NPCsData = class {
};
var NPCsIO = class {
  parse(reader, world) {
    const data = new NPCsData();
    const shimmeredNPCIds = world.version > 268 ? reader.readArray(reader.readInt32(), () => reader.readInt32()) : [];
    data.townNPCs = reader.readArrayUntil(() => reader.readBoolean(), () => this.parseNPC(reader, world, shimmeredNPCIds));
    data.pillars = reader.readArrayUntil(() => reader.readBoolean(), () => this.parsePillar(reader));
    return data;
  }
  parseNPC(reader, world, shimmeredNPCIds) {
    const NPC = {
      id: reader.readInt32(),
      name: reader.readString(),
      position: {
        x: reader.readFloat32(),
        y: reader.readFloat32()
      },
      homeless: reader.readBoolean(),
      homePosition: {
        x: reader.readInt32(),
        y: reader.readInt32()
      }
    };
    if (world.version >= 225 && reader.readBits(1)[0]) {
      NPC.variationIndex = reader.readInt32();
    }
    if (world.version >= 315) {
      NPC.homelessDespawn = reader.readBoolean();
    }
    if (shimmeredNPCIds.includes(NPC.id)) {
      NPC.shimmered = true;
    }
    return NPC;
  }
  parsePillar(reader) {
    return {
      id: reader.readInt32(),
      position: {
        x: reader.readFloat32(),
        y: reader.readFloat32()
      }
    };
  }
};

// src/section/Footer.ts
var FooterData = class {
};
var FooterIO = class {
  parse(reader, world) {
    const data = new FooterData();
    data.signoff1 = reader.readBoolean();
    data.signoff2 = reader.readString();
    data.signoff3 = reader.readInt32();
    return data;
  }
};

// src/section/CreativePowers.ts
var CreativePowersData = class {
};
var CreativePowersIO = class {
  parse(reader) {
    const data = new CreativePowersData();
    const powers = reader.readArrayUntil(() => reader.readBoolean(), () => this.parseCreativePower(reader));
    for (const [powerType, value] of powers) {
      const powerName = CreativePowerType[powerType], powerNameUncapitalized = powerName.charAt(0).toLowerCase() + powerName.slice(1);
      data[powerNameUncapitalized] = value;
    }
    return data;
  }
  parseCreativePower(reader) {
    const type = reader.readUInt16();
    switch (type) {
      case 0 /* FreezeTime */:
        return [type, reader.readBoolean()];
      case 8 /* ModifyTimeRate */:
        return [type, reader.readFloat32()];
      case 9 /* FreezeRainPower */:
        return [type, reader.readBoolean()];
      case 10 /* FreezeWindDirectionAndStrength */:
        return [type, reader.readBoolean()];
      case 12 /* DifficultySliderPower */:
        return [type, reader.readFloat32()];
      case 13 /* StopBiomeSpreadPower */:
        return [type, reader.readBoolean()];
      default:
        return [type, 0];
    }
  }
};

// src/section/Bestiary.ts
var BestiaryData = class {
};
var BestiaryIO = class {
  parse(reader, world) {
    const data = new BestiaryData();
    data.NPCKills = Object.fromEntries(reader.readArray(reader.readInt32(), () => [reader.readString(), reader.readInt32()]));
    data.NPCSights = reader.readArray(reader.readInt32(), () => reader.readString());
    data.NPCChats = reader.readArray(reader.readInt32(), () => reader.readString());
    return data;
  }
};

// src/section/TownManager.ts
var TownManagerData = class {
};
var TownManagerIO = class {
  parse(reader, world) {
    const data = new TownManagerData();
    data.rooms = reader.readArray(reader.readInt32(), () => this.parseTownRoom(reader));
    return data;
  }
  parseTownRoom(reader) {
    return {
      NPCId: reader.readInt32(),
      position: {
        x: reader.readInt32(),
        y: reader.readInt32()
      }
    };
  }
};

// src/section/WeightedPressurePlates.ts
var WeightedPressurePlatesData = class {
};
var WeightedPressurePlatesIO = class {
  parse(reader, world) {
    const data = new WeightedPressurePlatesData();
    data.weightedPressurePlates = reader.readArray(reader.readInt32(), () => this.parseWeightedPressurePlate(reader));
    return data;
  }
  parseWeightedPressurePlate(reader) {
    return {
      position: {
        x: reader.readInt32(),
        y: reader.readInt32()
      }
    };
  }
};

// src/section/TileEntities.ts
var TileEntitiesData = class {
};
var TileEntitiesIO = class {
  parse(reader, world) {
    const data = new TileEntitiesData();
    data.entities = reader.readArray(reader.readInt32(), () => this.parseEntity(reader, world));
    return data;
  }
  parseEntity(reader, world) {
    const entity = {
      type: reader.readUInt8(),
      id: reader.readInt32(),
      position: {
        x: reader.readInt16(),
        y: reader.readInt16()
      }
    };
    switch (entity.type) {
      case 0 /* TrainingDummy */:
        return this.parseTrainingDummy(reader, entity);
      case 1 /* ItemFrame */:
        return this.parseItemFrame(reader, entity);
      case 2 /* LogicSensor */:
        return this.parseLogicSensor(reader, entity);
      case 3 /* DisplayDoll */:
        return this.parseDisplayDoll(reader, entity, world);
      case 4 /* WeaponsRack */:
        return this.parseWeaponsRack(reader, entity);
      case 5 /* HatRack */:
        return this.parseHatRack(reader, entity);
      case 6 /* FoodPlatter */:
        return this.parseFoodPlatter(reader, entity);
      case 7 /* Pylon */:
        return entity;
      case 8 /* DeadCellsDisplayJar */:
        return this.parseDeadCellsDisplayJar(reader, entity);
      case 9 /* KiteAnchor */:
        return this.parseKiteAnchor(reader, entity);
      case 10 /* CritterAnchor */:
        return this.parseCritterAnchor(reader, entity);
    }
  }
  parseTrainingDummy(reader, entity) {
    return {
      ...entity,
      type: 0 /* TrainingDummy */,
      npc: reader.readInt16()
    };
  }
  parseItemFrame(reader, entity) {
    return {
      ...entity,
      type: 1 /* ItemFrame */,
      item: this.parseItem(reader)
    };
  }
  parseLogicSensor(reader, entity) {
    return {
      ...entity,
      type: 2 /* LogicSensor */,
      logicCheck: reader.readUInt8(),
      on: reader.readBoolean()
    };
  }
  parseDisplayDoll(reader, entity, world) {
    const itemSlotBits = reader.readBits(8);
    const dyeSlotBits = reader.readBits(8);
    let pose;
    if (world.version >= 307) {
      pose = reader.readUInt8();
    }
    let extraSlotBits = [false, false, false];
    if (world.version >= 308) {
      const extraByte = reader.readUInt8();
      extraSlotBits = [Boolean(extraByte & 1), Boolean(extraByte & 2), Boolean(extraByte & 4)];
    }
    let v311ExtraItem = false;
    if (world.version === 311) {
      v311ExtraItem = extraSlotBits[1];
      extraSlotBits[1] = false;
    }
    const maxSlots = world.version >= 308 ? 9 : 8;
    const items = Array.from({ length: 9 }, () => null);
    const dyes = Array.from({ length: 9 }, () => null);
    const misc = [null];
    for (let i = 0; i < maxSlots; i++) {
      const hasItem = i < 8 ? itemSlotBits[i] : extraSlotBits[1];
      if (hasItem) {
        items[i] = this.parseItem(reader);
      }
    }
    for (let i = 0; i < maxSlots; i++) {
      const hasDye = i < 8 ? dyeSlotBits[i] : extraSlotBits[2];
      if (hasDye) {
        dyes[i] = this.parseItem(reader);
      }
    }
    if (extraSlotBits[0]) {
      misc[0] = this.parseItem(reader);
    }
    if (v311ExtraItem) {
      items[8] = this.parseItem(reader);
    }
    const result = {
      ...entity,
      type: 3 /* DisplayDoll */,
      items,
      dyes
    };
    if (pose !== void 0) {
      result.pose = pose;
    }
    if (world.version >= 308) {
      result.misc = misc;
    }
    return result;
  }
  parseWeaponsRack(reader, entity) {
    return {
      ...entity,
      type: 4 /* WeaponsRack */,
      item: this.parseItem(reader)
    };
  }
  parseHatRack(reader, entity) {
    const numSlots = 2;
    const slots = reader.readBits(8);
    const items = [];
    for (let i = 0; i < numSlots; i++) {
      items.push(slots[i] ? this.parseItem(reader) : null);
    }
    const dyes = [];
    for (let i = 0; i < numSlots; i++) {
      dyes.push(slots[i + numSlots] ? this.parseItem(reader) : null);
    }
    return {
      ...entity,
      type: 5 /* HatRack */,
      items,
      dyes
    };
  }
  parseFoodPlatter(reader, entity) {
    return {
      ...entity,
      type: 6 /* FoodPlatter */,
      item: this.parseItem(reader)
    };
  }
  parseDeadCellsDisplayJar(reader, entity) {
    return {
      ...entity,
      type: 8 /* DeadCellsDisplayJar */,
      item: this.parseItem(reader)
    };
  }
  parseKiteAnchor(reader, entity) {
    return {
      ...entity,
      type: 9 /* KiteAnchor */,
      itemId: reader.readInt16()
    };
  }
  parseCritterAnchor(reader, entity) {
    return {
      ...entity,
      type: 10 /* CritterAnchor */,
      itemId: reader.readInt16()
    };
  }
  parseItem(reader) {
    return {
      id: reader.readInt16(),
      prefix: reader.readUInt8(),
      stack: reader.readInt16()
    };
  }
};

// src/sections.ts
var sections = {
  fileFormatHeader: new FileFormatHeaderIO(),
  header: new HeaderIO(),
  worldTiles: new WorldTilesIO(),
  chests: new ChestsIO(),
  signs: new SignsIO(),
  NPCs: new NPCsIO(),
  tileEntities: new TileEntitiesIO(),
  weightedPressurePlates: new WeightedPressurePlatesIO(),
  townManager: new TownManagerIO(),
  bestiary: new BestiaryIO(),
  creativePowers: new CreativePowersIO(),
  footer: new FooterIO()
};
var sections_default = sections;

// src/TerrariaWorldFileError.ts
var TerrariaWorldFileError = class extends Error {
  constructor(message, options) {
    super(message, options);
    this.name = "TerrariaWorldParserError";
  }
};

// src/FileReader.ts
var FileReader = class {
  async loadFile(loader, file) {
    return this.loadBuffer(await loader(file));
  }
  async loadBuffer(buffer) {
    this.reader = new BinaryReader().loadBuffer(buffer);
    return this;
  }
  parse() {
    if (!this.reader)
      throw new TerrariaWorldFileError("Load a world file before parsing");
    const world = this.parseWorldProperties();
    const data = {};
    let pointerIndex = 0;
    for (const [sectionName, sectionIO] of Object.entries(sections_default)) {
      if (world.version < 225 && ["bestiary", "creativePowers"].includes(sectionName)) {
        continue;
      }
      const end = world.pointers[pointerIndex + 1];
      this.reader.setSection(world.pointers[pointerIndex], end);
      Object.assign(data, { [sectionName]: sectionIO.parse(this.reader, world) });
      if (this.reader.getPosition() !== end) {
        throw new TerrariaWorldFileError(`Section ${sectionName} parsing ended at wrong point`);
      }
      pointerIndex++;
    }
    return data;
  }
  parseWorldProperties() {
    const length = this.reader.getLength();
    this.reader.setSection(0, length);
    const version = this.reader.readInt32();
    const magicNumber = this.reader.readString(7);
    const fileType = this.reader.readUInt8();
    if (magicNumber !== "relogic" || fileType !== 2) {
      throw new TerrariaWorldFileError("Wrong file type");
    }
    if (version < 194 || version > 329) {
      throw new TerrariaWorldFileError(`Unsupported world file version ${version}`);
    }
    this.reader.skipBytes(12);
    const sectionCount = version < 225 ? 9 : 11;
    const pointerCount = this.reader.readInt16();
    if (pointerCount < sectionCount || pointerCount * 4 > length - this.reader.getPosition()) {
      throw new TerrariaWorldFileError("Invalid section pointer table");
    }
    const offsets = this.reader.readArray(pointerCount, () => this.reader.readInt32()).slice(0, sectionCount);
    const bitTableStart = this.reader.getPosition();
    let minimumOffset = bitTableStart + 2;
    for (const offset of offsets) {
      if (offset < minimumOffset || offset >= length) {
        throw new TerrariaWorldFileError("Invalid world section pointer");
      }
      minimumOffset = offset + 1;
    }
    this.reader.setSection(bitTableStart, offsets[0]);
    const importants = this.reader.readBits(this.reader.readUInt16());
    if (this.reader.getPosition() !== offsets[0]) {
      throw new TerrariaWorldFileError("Invalid world header section pointer");
    }
    this.reader.setSection(offsets[0], offsets[1]);
    const mapName = this.reader.readString();
    this.reader.readString();
    this.reader.skipBytes(24);
    const worldId = this.reader.readInt32();
    this.reader.skipBytes(16);
    const height = this.reader.readInt32();
    const width = this.reader.readInt32();
    if (![8400, 6400, 4200].includes(width) || ![2400, 1800, 1200].includes(height)) {
      throw new TerrariaWorldFileError(`Unsupported world dimensions ${width}x${height}`);
    }
    return { version, pointers: [0, ...offsets, length], importants, height, width, mapName, worldId };
  }
};
export {
  FileReader
};
