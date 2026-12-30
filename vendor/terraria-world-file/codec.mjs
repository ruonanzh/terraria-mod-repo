// Generated from TEdit/terraria-world-file-ts at c59e20816cadc960c664dfe711e25af5dff74410. See LICENSE and README.md.

// codec-entry.ts
import { isDeepStrictEqual } from "node:util";

// src/BinaryReader.ts
var decoder = new TextDecoder();
var BinaryReader = class {
  view;
  _offset;
  end;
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
      if ((byte & 128) === 0) return length;
    }
    throw new RangeError("Invalid encoded string length");
  }
  readArray(length, valueReader) {
    if (!Number.isInteger(length) || length < 0 || length > this.end - this.offset) {
      throw new RangeError("Invalid array length for world section");
    }
    const values = [];
    for (let i = 0; i < length; i++) values.push(valueReader());
    return values;
  }
  readArrayUntil(predicate, valueReader) {
    return Array.from(
      (function* () {
        while (predicate()) {
          yield valueReader();
        }
      })()
    );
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

// src/BinarySaver.ts
var BinarySaver = class {
  view = new DataView(new ArrayBuffer(4 * 1024 * 1024));
  _offset = 0;
  progress = 0;
  progressCallback;
  get offset() {
    return this._offset;
  }
  set offset(offset) {
    if (offset > 512 * 1024 * 1024) throw new RangeError("World file exceeds 512 MiB");
    if (offset + 8 > this.view.byteLength) {
      const size = Math.min(512 * 1024 * 1024 + 8, Math.max(offset + 8, this.view.byteLength * 2));
      this.view = new DataView(this.view.buffer.transfer(size));
    }
    this._offset = offset;
  }
  getBuffer() {
    return this.view.buffer;
  }
  trimBuffer() {
    this.view = new DataView(this.view.buffer.transfer(this.getPosition()));
  }
  saveInt8(value) {
    this.view.setInt8(this.offset, value);
    this.offset += 1;
  }
  saveUInt8(value) {
    this.view.setUint8(this.offset, value);
    this.offset += 1;
  }
  saveInt16(value) {
    this.view.setInt16(this.offset, value, true);
    this.offset += 2;
  }
  saveUInt16(value) {
    this.view.setUint16(this.offset, value, true);
    this.offset += 2;
  }
  saveInt32(value) {
    this.view.setInt32(this.offset, value, true);
    this.offset += 4;
  }
  saveUInt32(value) {
    this.view.setUint32(this.offset, value, true);
    this.offset += 4;
  }
  saveInt64(value) {
    this.view.setBigInt64(this.offset, value, true);
    this.offset += 8;
  }
  saveUInt64(value) {
    this.view.setBigUint64(this.offset, value, true);
    this.offset += 8;
  }
  saveFloat32(value) {
    this.view.setFloat32(this.offset, value, true);
    this.offset += 4;
  }
  saveFloat64(value) {
    this.view.setFloat64(this.offset, value, true);
    this.offset += 8;
  }
  saveBoolean(value) {
    this.saveUInt8(Number(value));
  }
  saveBytes(bytes) {
    const start = this.offset;
    this.offset += bytes.length;
    new Uint8Array(this.view.buffer).set(bytes, start);
  }
  saveString(text, saveLength = true) {
    const stringBytes = new TextEncoder().encode(text);
    if (saveLength) {
      let length = stringBytes.length, length7BitBytes = [], byte;
      do {
        byte = length & 127;
        length >>= 7;
        if (length) {
          byte |= 128;
        }
        length7BitBytes.push(byte);
      } while (length);
      this.saveBytes(length7BitBytes);
    }
    this.saveBytes(stringBytes);
  }
  saveArray(array, lengthSaver, valueSaver) {
    if (lengthSaver) {
      lengthSaver(array.length);
    }
    array.forEach((e) => valueSaver(e));
  }
  saveBits(bitValues) {
    this.saveBytes(
      Array.from(
        { length: Math.ceil(bitValues.length / 8) },
        (_, i) => bitValues.slice(i * 8, ++i * 8).reduce((byte, bit, index) => byte | Number(bit) << index, 0)
      )
    );
  }
  getPosition() {
    return this.offset;
  }
  skipBytes(count) {
    this.offset += count;
  }
  jumpTo(offset) {
    this.offset = offset;
  }
};

// src/section/FileFormatHeader.ts
var FileFormatHeaderData = class {
  version;
  magicNumber;
  fileType;
  revision;
  favorite;
  pointers;
  importants;
};
var FileFormatHeaderIO = class {
  parse(reader) {
    const data = new FileFormatHeaderData();
    data.version = reader.readInt32();
    data.magicNumber = reader.readString(7);
    data.fileType = reader.readUInt8();
    data.revision = reader.readUInt32();
    data.favorite = Boolean(reader.readUInt64() & 1n);
    data.pointers = reader.readArray(reader.readInt16(), () => reader.readInt32());
    data.importants = reader.readBits(reader.readUInt16());
    return data;
  }
  save(saver, data, world) {
    saver.saveInt32(data.version);
    saver.saveString("relogic", false);
    saver.saveUInt8(data.fileType);
    saver.saveUInt32(data.revision);
    saver.saveInt64(BigInt(data.favorite));
    saver.skipBytes(world.version >= 225 ? 46 : 42);
    saver.saveUInt16(data.importants.length);
    saver.saveBits(data.importants);
  }
};

// src/section/Header.ts
var HeaderData = class {
  mapName;
  seedText;
  worldGeneratorVersion;
  guid;
  worldId;
  leftWorld;
  rightWorld;
  topWorld;
  bottomWorld;
  maxTilesY;
  maxTilesX;
  gameMode;
  drunkWorld;
  getGoodWorld;
  getTenthAnniversaryWorld;
  dontStarveWorld;
  notTheBeesWorld;
  remixWorld;
  noTrapsWorld;
  zenithWorld;
  expertMode;
  creationTime;
  moonType;
  treeX;
  treeStyle;
  caveBackX;
  caveBackStyle;
  iceBackStyle;
  jungleBackStyle;
  hellBackStyle;
  spawnTileX;
  spawnTileY;
  worldSurface;
  rockLayer;
  tempTime;
  tempDayTime;
  tempMoonPhase;
  tempBloodMoon;
  tempEclipse;
  dungeonX;
  dungeonY;
  crimson;
  downedBoss1;
  downedBoss2;
  downedBoss3;
  downedQueenBee;
  downedMechBoss1;
  downedMechBoss2;
  downedMechBoss3;
  downedMechBossAny;
  downedPlantBoss;
  downedGolemBoss;
  downedSlimeKing;
  savedGoblin;
  savedWizard;
  savedMech;
  downedGoblins;
  downedClown;
  downedFrost;
  downedPirates;
  shadowOrbSmashed;
  spawnMeteor;
  shadowOrbCount;
  altarCount;
  hardMode;
  afterPartyOfDoom;
  invasionDelay;
  invasionSize;
  invasionType;
  invasionX;
  slimeRainTime;
  sundialCooldown;
  tempRaining;
  tempRainTime;
  tempMaxRain;
  oreTier1;
  oreTier2;
  oreTier3;
  setBG0;
  setBG1;
  setBG2;
  setBG3;
  setBG4;
  setBG5;
  setBG6;
  setBG7;
  cloudBGActive;
  numClouds;
  windSpeed;
  anglerWhoFinishedToday;
  savedAngler;
  anglerQuest;
  savedStylist;
  savedTaxCollector;
  savedGolfer;
  invasionSizeStart;
  tempCultistDelay;
  killCount;
  fastForwardTimeToDawn;
  downedFishron;
  downedMartians;
  downedAncientCultist;
  downedMoonlord;
  downedHalloweenKing;
  downedHalloweenTree;
  downedChristmasIceQueen;
  downedChristmasSantank;
  downedChristmasTree;
  downedTowerSolar;
  downedTowerVortex;
  downedTowerNebula;
  downedTowerStardust;
  TowerActiveSolar;
  TowerActiveVortex;
  TowerActiveNebula;
  TowerActiveStardust;
  LunarApocalypseIsUp;
  tempPartyManual;
  tempPartyGenuine;
  tempPartyCooldown;
  tempPartyCelebratingNPCs;
  Temp_Sandstorm_Happening;
  Temp_Sandstorm_TimeLeft;
  Temp_Sandstorm_Severity;
  Temp_Sandstorm_IntendedSeverity;
  savedBartender;
  DD2Event_DownedInvasionT1;
  DD2Event_DownedInvasionT2;
  DD2Event_DownedInvasionT3;
  setBG8;
  setBG9;
  setBG10;
  setBG11;
  setBG12;
  combatBookWasUsed;
  lanternNightCooldown;
  lanternNightGenuine;
  lanternNightManual;
  lanternNightNextNightIsGenuine;
  treeTopsVariations;
  forceHalloweenForToday;
  forceXMasForToday;
  savedOreTierCopper;
  savedOreTierIron;
  savedOreTierSilver;
  savedOreTierGold;
  boughtCat;
  boughtDog;
  boughtBunny;
  downedEmpressOfLight;
  downedQueenSlime;
  downedDeerclops;
  unlockedSlimeBlueSpawn;
  unlockedMerchantSpawn;
  unlockedDemolitionistSpawn;
  unlockedPartyGirlSpawn;
  unlockedDyeTraderSpawn;
  unlockedTruffleSpawn;
  unlockedArmsDealerSpawn;
  unlockedNurseSpawn;
  unlockedPrincessSpawn;
  combatBookVolumeTwoWasUsed;
  peddlersSatchelWasUsed;
  unlockedSlimeGreenSpawn;
  unlockedSlimeOldSpawn;
  unlockedSlimePurpleSpawn;
  unlockedSlimeRainbowSpawn;
  unlockedSlimeRedSpawn;
  unlockedSlimeYellowSpawn;
  unlockedSlimeCopperSpawn;
  fastForwardTimeToDusk;
  moondialCooldown;
  lastPlayed;
  skyblockWorld;
  forceHalloweenForever;
  forceXMasForever;
  vampireSeed;
  infectedSeed;
  tempMeteorShowerCount;
  tempCoinRain;
  teamBasedSpawnsSeed;
  teamSpawns;
  dualDungeonsSeed;
  moreLightningSeed;
  noLightningSeed;
  noSpidersSeed;
  worldManifestData;
  claimableBanners;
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
  save(saver, data, world) {
    saver.saveString(data.mapName);
    saver.saveString(data.seedText);
    saver.saveBytes(data.worldGeneratorVersion);
    saver.saveBytes(data.guid);
    saver.saveInt32(data.worldId);
    saver.saveInt32(data.leftWorld);
    saver.saveInt32(data.rightWorld);
    saver.saveInt32(data.topWorld);
    saver.saveInt32(data.bottomWorld);
    saver.saveInt32(data.maxTilesY);
    saver.saveInt32(data.maxTilesX);
    if (world.version >= 225) {
      saver.saveInt32(data.gameMode);
      saver.saveBoolean(data.drunkWorld);
      if (world.version >= 227) {
        saver.saveBoolean(data.getGoodWorld);
      }
      if (world.version >= 238) {
        saver.saveBoolean(data.getTenthAnniversaryWorld);
      }
      if (world.version >= 239) {
        saver.saveBoolean(data.dontStarveWorld);
      }
      if (world.version >= 241) {
        saver.saveBoolean(data.notTheBeesWorld);
      }
      if (world.version >= 249) {
        saver.saveBoolean(data.remixWorld);
      }
      if (world.version >= 266) {
        saver.saveBoolean(data.noTrapsWorld);
      }
      if (world.version >= 267) {
        saver.saveBoolean(data.zenithWorld);
      }
      if (world.version >= 302) {
        saver.saveBoolean(data.skyblockWorld);
      }
    } else {
      saver.saveBoolean(data.expertMode);
    }
    saver.saveBytes(data.creationTime);
    if (world.version >= 284) {
      saver.saveBytes(data.lastPlayed);
    }
    saver.saveUInt8(data.moonType);
    saver.saveInt32(data.treeX[0]);
    saver.saveInt32(data.treeX[1]);
    saver.saveInt32(data.treeX[2]);
    saver.saveInt32(data.treeStyle[0]);
    saver.saveInt32(data.treeStyle[1]);
    saver.saveInt32(data.treeStyle[2]);
    saver.saveInt32(data.treeStyle[3]);
    saver.saveInt32(data.caveBackX[0]);
    saver.saveInt32(data.caveBackX[1]);
    saver.saveInt32(data.caveBackX[2]);
    saver.saveInt32(data.caveBackStyle[0]);
    saver.saveInt32(data.caveBackStyle[1]);
    saver.saveInt32(data.caveBackStyle[2]);
    saver.saveInt32(data.caveBackStyle[3]);
    saver.saveInt32(data.iceBackStyle);
    saver.saveInt32(data.jungleBackStyle);
    saver.saveInt32(data.hellBackStyle);
    saver.saveInt32(data.spawnTileX);
    saver.saveInt32(data.spawnTileY);
    saver.saveFloat64(data.worldSurface);
    saver.saveFloat64(data.rockLayer);
    saver.saveFloat64(data.tempTime);
    saver.saveBoolean(data.tempDayTime);
    saver.saveInt32(data.tempMoonPhase);
    saver.saveBoolean(data.tempBloodMoon);
    saver.saveBoolean(data.tempEclipse);
    saver.saveInt32(data.dungeonX);
    saver.saveInt32(data.dungeonY);
    saver.saveBoolean(data.crimson);
    saver.saveBoolean(data.downedBoss1);
    saver.saveBoolean(data.downedBoss2);
    saver.saveBoolean(data.downedBoss3);
    saver.saveBoolean(data.downedQueenBee);
    saver.saveBoolean(data.downedMechBoss1);
    saver.saveBoolean(data.downedMechBoss2);
    saver.saveBoolean(data.downedMechBoss3);
    saver.saveBoolean(data.downedMechBossAny);
    saver.saveBoolean(data.downedPlantBoss);
    saver.saveBoolean(data.downedGolemBoss);
    saver.saveBoolean(data.downedSlimeKing);
    saver.saveBoolean(data.savedGoblin);
    saver.saveBoolean(data.savedWizard);
    saver.saveBoolean(data.savedMech);
    saver.saveBoolean(data.downedGoblins);
    saver.saveBoolean(data.downedClown);
    saver.saveBoolean(data.downedFrost);
    saver.saveBoolean(data.downedPirates);
    saver.saveBoolean(data.shadowOrbSmashed);
    saver.saveBoolean(data.spawnMeteor);
    saver.saveUInt8(data.shadowOrbCount);
    saver.saveInt32(data.altarCount);
    saver.saveBoolean(data.hardMode);
    if (world.version >= 257) {
      saver.saveBoolean(data.afterPartyOfDoom);
    }
    saver.saveInt32(data.invasionDelay);
    saver.saveInt32(data.invasionSize);
    saver.saveInt32(data.invasionType);
    saver.saveFloat64(data.invasionX);
    saver.saveFloat64(data.slimeRainTime);
    saver.saveUInt8(data.sundialCooldown);
    saver.saveBoolean(data.tempRaining);
    saver.saveInt32(data.tempRainTime);
    saver.saveFloat32(data.tempMaxRain);
    saver.saveInt32(data.oreTier1);
    saver.saveInt32(data.oreTier2);
    saver.saveInt32(data.oreTier3);
    saver.saveUInt8(data.setBG0);
    saver.saveUInt8(data.setBG1);
    saver.saveUInt8(data.setBG2);
    saver.saveUInt8(data.setBG3);
    saver.saveUInt8(data.setBG4);
    saver.saveUInt8(data.setBG5);
    saver.saveUInt8(data.setBG6);
    saver.saveUInt8(data.setBG7);
    saver.saveInt32(data.cloudBGActive);
    saver.saveInt16(data.numClouds);
    saver.saveFloat32(data.windSpeed);
    saver.saveInt32(data.anglerWhoFinishedToday.length);
    data.anglerWhoFinishedToday.forEach((e) => saver.saveString(e));
    saver.saveBoolean(data.savedAngler);
    saver.saveInt32(data.anglerQuest);
    saver.saveBoolean(data.savedStylist);
    saver.saveBoolean(data.savedTaxCollector);
    if (world.version >= 225) {
      saver.saveBoolean(data.savedGolfer);
    }
    saver.saveInt32(data.invasionSizeStart);
    saver.saveInt32(data.tempCultistDelay);
    saver.saveInt16(data.killCount.length);
    data.killCount.forEach((e) => saver.saveInt32(e));
    if (world.version >= 289) {
      saver.saveInt16(data.claimableBanners.length);
      data.claimableBanners.forEach((e) => saver.saveUInt16(e));
    }
    saver.saveBoolean(data.fastForwardTimeToDawn);
    saver.saveBoolean(data.downedFishron);
    saver.saveBoolean(data.downedMartians);
    saver.saveBoolean(data.downedAncientCultist);
    saver.saveBoolean(data.downedMoonlord);
    saver.saveBoolean(data.downedHalloweenKing);
    saver.saveBoolean(data.downedHalloweenTree);
    saver.saveBoolean(data.downedChristmasIceQueen);
    saver.saveBoolean(data.downedChristmasSantank);
    saver.saveBoolean(data.downedChristmasTree);
    saver.saveBoolean(data.downedTowerSolar);
    saver.saveBoolean(data.downedTowerVortex);
    saver.saveBoolean(data.downedTowerNebula);
    saver.saveBoolean(data.downedTowerStardust);
    saver.saveBoolean(data.TowerActiveSolar);
    saver.saveBoolean(data.TowerActiveVortex);
    saver.saveBoolean(data.TowerActiveNebula);
    saver.saveBoolean(data.TowerActiveStardust);
    saver.saveBoolean(data.LunarApocalypseIsUp);
    saver.saveBoolean(data.tempPartyManual);
    saver.saveBoolean(data.tempPartyGenuine);
    saver.saveInt32(data.tempPartyCooldown);
    saver.saveInt32(data.tempPartyCelebratingNPCs.length);
    data.tempPartyCelebratingNPCs.forEach((e) => saver.saveInt32(e));
    saver.saveBoolean(data.Temp_Sandstorm_Happening);
    saver.saveInt32(data.Temp_Sandstorm_TimeLeft);
    saver.saveFloat32(data.Temp_Sandstorm_Severity);
    saver.saveFloat32(data.Temp_Sandstorm_IntendedSeverity);
    saver.saveBoolean(data.savedBartender);
    saver.saveBoolean(data.DD2Event_DownedInvasionT1);
    saver.saveBoolean(data.DD2Event_DownedInvasionT2);
    saver.saveBoolean(data.DD2Event_DownedInvasionT3);
    if (world.version >= 225) {
      saver.saveUInt8(data.setBG8);
      saver.saveUInt8(data.setBG9);
      saver.saveUInt8(data.setBG10);
      saver.saveUInt8(data.setBG11);
      saver.saveUInt8(data.setBG12);
      saver.saveBoolean(data.combatBookWasUsed);
      saver.saveInt32(data.lanternNightCooldown);
      saver.saveBoolean(data.lanternNightGenuine);
      saver.saveBoolean(data.lanternNightManual);
      saver.saveBoolean(data.lanternNightNextNightIsGenuine);
      saver.saveInt32(data.treeTopsVariations.length);
      data.treeTopsVariations.forEach((e) => saver.saveInt32(e));
      saver.saveBoolean(data.forceHalloweenForToday);
      saver.saveBoolean(data.forceXMasForToday);
      saver.saveInt32(data.savedOreTierCopper);
      saver.saveInt32(data.savedOreTierIron);
      saver.saveInt32(data.savedOreTierSilver);
      saver.saveInt32(data.savedOreTierGold);
      saver.saveBoolean(data.boughtCat);
      saver.saveBoolean(data.boughtDog);
      saver.saveBoolean(data.boughtBunny);
      saver.saveBoolean(data.downedEmpressOfLight);
      saver.saveBoolean(data.downedQueenSlime);
    }
    if (world.version >= 240) {
      saver.saveBoolean(data.downedDeerclops);
    }
    if (world.version >= 269) {
      saver.saveBoolean(data.unlockedSlimeBlueSpawn);
      saver.saveBoolean(data.unlockedMerchantSpawn);
      saver.saveBoolean(data.unlockedDemolitionistSpawn);
      saver.saveBoolean(data.unlockedPartyGirlSpawn);
      saver.saveBoolean(data.unlockedDyeTraderSpawn);
      saver.saveBoolean(data.unlockedTruffleSpawn);
      saver.saveBoolean(data.unlockedArmsDealerSpawn);
      saver.saveBoolean(data.unlockedNurseSpawn);
      saver.saveBoolean(data.unlockedPrincessSpawn);
      saver.saveBoolean(data.combatBookVolumeTwoWasUsed);
      saver.saveBoolean(data.peddlersSatchelWasUsed);
      saver.saveBoolean(data.unlockedSlimeGreenSpawn);
      saver.saveBoolean(data.unlockedSlimeOldSpawn);
      saver.saveBoolean(data.unlockedSlimePurpleSpawn);
      saver.saveBoolean(data.unlockedSlimeRainbowSpawn);
      saver.saveBoolean(data.unlockedSlimeRedSpawn);
      saver.saveBoolean(data.unlockedSlimeYellowSpawn);
      saver.saveBoolean(data.unlockedSlimeCopperSpawn);
      saver.saveBoolean(data.fastForwardTimeToDusk);
      saver.saveUInt8(data.moondialCooldown);
    }
    if (world.version >= 287) {
      saver.saveBoolean(data.forceHalloweenForever);
      saver.saveBoolean(data.forceXMasForever);
    }
    if (world.version >= 288) {
      saver.saveBoolean(data.vampireSeed);
    }
    if (world.version >= 296) {
      saver.saveBoolean(data.infectedSeed);
    }
    if (world.version >= 291) {
      saver.saveInt32(data.tempMeteorShowerCount);
      saver.saveInt32(data.tempCoinRain);
    }
    if (world.version >= 297) {
      saver.saveBoolean(data.teamBasedSpawnsSeed);
      saver.saveUInt8(data.teamSpawns.length);
      data.teamSpawns.forEach((spawn) => {
        saver.saveInt16(spawn.x);
        saver.saveInt16(spawn.y);
      });
    }
    if (world.version >= 304) {
      saver.saveBoolean(data.dualDungeonsSeed);
    }
    if (world.version >= 323) {
      saver.saveBoolean(data.moreLightningSeed);
      saver.saveBoolean(data.noLightningSeed);
    }
    if (world.version >= 328) {
      saver.saveBoolean(data.noSpidersSeed);
    }
    if (world.version >= 299 && world.version < 313) {
      saver.saveUInt32(0);
    }
    if (world.version >= 299) {
      saver.saveString(data.worldManifestData ?? "");
    }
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
var tileFields = {
  blockId: [0, 65535],
  frameX: [-32768, 32767],
  frameY: [-32768, 32767],
  blockColor: [0, 255],
  wallId: [0, 65535],
  wallColor: [0, 255],
  liquidAmount: [0, 255],
  liquidType: [0, 4],
  slope: [0, 5],
  wireRed: null,
  wireBlue: null,
  wireGreen: null,
  wireYellow: null,
  actuator: null,
  actuated: null,
  invisibleBlock: null,
  invisibleWall: null,
  fullBrightBlock: null,
  fullBrightWall: null
};
var TileData = class {
  width;
  height;
  count;
  blockId;
  frameX;
  frameY;
  blockColor;
  wallId;
  wallColor;
  liquidAmount;
  liquidType;
  flags;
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
  setSlope(i, slope) {
    this.flags[i] = this.flags[i] & ~TileFlag.SLOPE_MASK | slope << TileFlag.SLOPE_SHIFT;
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
      if (this.frameX[i] !== 0) tile.frameX = this.frameX[i];
      if (this.frameY[i] !== 0) tile.frameY = this.frameY[i];
      if (this.blockColor[i] !== 0) tile.blockColor = this.blockColor[i];
      const slope = (f & TileFlag.SLOPE_MASK) >> TileFlag.SLOPE_SHIFT;
      if (slope) tile.slope = slope;
      if (f & TileFlag.ACTUATOR) tile.actuator = true;
      if (f & TileFlag.ACTUATED) tile.actuated = true;
      if (f & TileFlag.INVISIBLE_BLOCK) tile.invisibleBlock = true;
      if (f & TileFlag.FULL_BRIGHT_BLOCK) tile.fullBrightBlock = true;
    }
    if (this.wallId[i] !== 0) {
      tile.wallId = this.wallId[i];
      if (this.wallColor[i] !== 0) tile.wallColor = this.wallColor[i];
      if (f & TileFlag.INVISIBLE_WALL) tile.invisibleWall = true;
      if (f & TileFlag.FULL_BRIGHT_WALL) tile.fullBrightWall = true;
    }
    if (this.liquidAmount[i] !== 0) {
      tile.liquidAmount = this.liquidAmount[i];
      tile.liquidType = this.liquidType[i];
    }
    if (f & TileFlag.WIRE_RED) tile.wireRed = true;
    if (f & TileFlag.WIRE_BLUE) tile.wireBlue = true;
    if (f & TileFlag.WIRE_GREEN) tile.wireGreen = true;
    if (f & TileFlag.WIRE_YELLOW) tile.wireYellow = true;
    return tile;
  }
  setTile(x, y, tile) {
    if (!Number.isInteger(x) || !Number.isInteger(y) || x < 0 || x >= this.width || y < 0 || y >= this.height) {
      throw new RangeError("Invalid tile coordinates");
    }
    for (const [name, value] of Object.entries(tile)) {
      if (!Object.hasOwn(tileFields, name)) throw new TypeError(`Unknown tile field ${name}`);
      if (value === void 0) continue;
      const bounds = tileFields[name];
      if (bounds ? typeof value !== "number" || !Number.isInteger(value) || value < bounds[0] || value > bounds[1] : typeof value !== "boolean") {
        throw new RangeError(`Invalid tile field ${name}`);
      }
    }
    if (tile.blockId === void 0 && (tile.frameX || tile.frameY || tile.blockColor || tile.slope || tile.actuator || tile.actuated || tile.invisibleBlock || tile.fullBrightBlock)) {
      throw new RangeError("Block fields require an active block");
    }
    const i = this.index(x, y);
    let f = 0;
    if (tile.blockId !== void 0) {
      f |= TileFlag.IS_BLOCK_ACTIVE;
      this.blockId[i] = tile.blockId;
      this.frameX[i] = tile.frameX ?? 0;
      this.frameY[i] = tile.frameY ?? 0;
      this.blockColor[i] = tile.blockColor ?? 0;
      if (tile.slope) f |= tile.slope << TileFlag.SLOPE_SHIFT;
      if (tile.actuator) f |= TileFlag.ACTUATOR;
      if (tile.actuated) f |= TileFlag.ACTUATED;
      if (tile.invisibleBlock) f |= TileFlag.INVISIBLE_BLOCK;
      if (tile.fullBrightBlock) f |= TileFlag.FULL_BRIGHT_BLOCK;
    } else {
      this.blockId[i] = 0;
      this.frameX[i] = 0;
      this.frameY[i] = 0;
      this.blockColor[i] = 0;
    }
    this.wallId[i] = tile.wallId ?? 0;
    this.wallColor[i] = tile.wallColor ?? 0;
    if (tile.invisibleWall) f |= TileFlag.INVISIBLE_WALL;
    if (tile.fullBrightWall) f |= TileFlag.FULL_BRIGHT_WALL;
    this.liquidAmount[i] = tile.liquidAmount ?? 0;
    this.liquidType[i] = tile.liquidType ?? 0;
    if (tile.wireRed) f |= TileFlag.WIRE_RED;
    if (tile.wireBlue) f |= TileFlag.WIRE_BLUE;
    if (tile.wireGreen) f |= TileFlag.WIRE_GREEN;
    if (tile.wireYellow) f |= TileFlag.WIRE_YELLOW;
    this.flags[i] = f;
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
  tilesEqual(a, b, other = this) {
    return this.blockId[a] === other.blockId[b] && this.frameX[a] === other.frameX[b] && this.frameY[a] === other.frameY[b] && this.blockColor[a] === other.blockColor[b] && this.wallId[a] === other.wallId[b] && this.wallColor[a] === other.wallColor[b] && this.liquidAmount[a] === other.liquidAmount[b] && this.liquidType[a] === other.liquidType[b] && this.flags[a] === other.flags[b];
  }
};

// src/section/WorldTiles.ts
var WorldTilesData = class {
  tiles;
};
var WorldTilesIO = class {
  RLE;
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
  save(saver, data, world) {
    const tiles = data.tiles;
    const worldTilesCount = world.width * world.height;
    for (let x = 0; x < world.width; x++) {
      for (let y = 0; y < world.height; ) {
        const i = x * world.height + y;
        this.RLE = 0;
        let nextY = y + 1;
        while (nextY < world.height && tiles.tilesEqual(i, x * world.height + nextY)) {
          if (world.version >= 232) {
            const blockId = tiles.blockId[i];
            if (blockId == 520 || blockId == 423) {
              break;
            }
          }
          this.RLE++;
          nextY++;
        }
        this.saveTileData(saver, world, tiles, i);
        y = nextY;
        if (saver.progressCallback && (x * world.height + y) / worldTilesCount * 100 > saver.progress + 1 && saver.progress != 100) {
          saver.progressCallback(++saver.progress);
        }
      }
    }
  }
  saveWithSource(saver, data, world, source, reader) {
    const { tiles } = data;
    const original = new TileData(1, 1);
    const encoded = new BinarySaver();
    for (let x = 0; x < world.width; x++) {
      for (let y = 0; y < world.height; ) {
        const start = reader.getPosition();
        this.parseTileData(reader, world, original, 0);
        const end = reader.getPosition();
        const run = this.RLE;
        const runWidth = (source[start] & 192 /* RLE */) >>> 6;
        const payloadEnd = end - runWidth;
        const limit = y + run + 1;
        let checkedOriginal = false;
        for (let row = y; row < limit; ) {
          const i = x * world.height + row;
          let next = row + 1;
          while (next < limit && tiles.tilesEqual(i, x * world.height + next)) next++;
          this.RLE = next - row - 1;
          if (tiles.tilesEqual(i, 0, original)) {
            if (row === y && next === limit) {
              saver.saveBytes(source.subarray(start, end));
            } else {
              const runBits = this.RLE > 255 ? 128 /* RLE_2 */ : this.RLE ? 64 /* RLE_1 */ : 0;
              saver.saveUInt8(source[start] & ~192 /* RLE */ | runBits);
              saver.saveBytes(source.subarray(start + 1, payloadEnd));
              if (runBits === 128 /* RLE_2 */) saver.saveInt16(this.RLE);
              if (runBits === 64 /* RLE_1 */) saver.saveUInt8(this.RLE);
            }
          } else {
            if (!checkedOriginal) {
              const editedRun = this.RLE;
              this.RLE = 0;
              encoded.jumpTo(0);
              this.saveTileData(encoded, world, original, 0);
              const originalPayload = new Uint8Array(encoded.getBuffer(), 0, encoded.getPosition());
              if (originalPayload.length !== payloadEnd - start || originalPayload[0] !== (source[start] & ~192 /* RLE */) || originalPayload.subarray(1).some((value, index) => value !== source[start + 1 + index])) {
                throw new RangeError(`Unsupported tile encoding at ${x},${row}`);
              }
              this.RLE = editedRun;
              checkedOriginal = true;
            }
            this.checkTile(world, tiles, i, x, row);
            this.saveTileData(saver, world, tiles, i);
          }
          row = next;
        }
        y = limit;
      }
    }
    if (reader.getPosition() !== world.pointers[3]) throw new RangeError("Invalid world tile section length");
  }
  checkTile(world, tiles, i, x, y) {
    const flags = tiles.flags[i];
    const hasBlock = tiles.hasBlock(i);
    const important = world.importants[tiles.blockId[i]];
    const wallFlags = TileFlag.INVISIBLE_WALL | TileFlag.FULL_BRIGHT_WALL;
    const liquid = tiles.liquidType[i];
    if (flags >= 1 << 14 || tiles.getSlope(i) > 5 || hasBlock && tiles.blockId[i] >= world.importants.length || !hasBlock && (tiles.blockId[i] || tiles.blockColor[i]) || (!hasBlock || !important) && (tiles.frameX[i] || tiles.frameY[i]) || !tiles.wallId[i] && tiles.wallColor[i] || (tiles.liquidAmount[i] ? liquid < 1 || liquid > 4 : liquid !== 0) || world.version < 269 && (liquid === 4 || flags & (wallFlags | TileFlag.INVISIBLE_BLOCK | TileFlag.FULL_BRIGHT_BLOCK))) {
      throw new RangeError(`Unsupported tile edit at ${x},${y}`);
    }
  }
  parseTileData(reader, world, tiles, i) {
    tiles.blockId[i] = tiles.frameX[i] = tiles.frameY[i] = tiles.blockColor[i] = 0;
    tiles.wallId[i] = tiles.wallColor[i] = tiles.liquidAmount[i] = tiles.liquidType[i] = 0;
    this.RLE = 0;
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
        if (flags2 & 2 /* IS_RED_WIRE */) tileFlags |= TileFlag.WIRE_RED;
        if (flags2 & 4 /* IS_BLUE_WIRE */) tileFlags |= TileFlag.WIRE_BLUE;
        if (flags2 & 8 /* IS_GREEN_WIRE */) tileFlags |= TileFlag.WIRE_GREEN;
        const slope = (flags2 & 112 /* SLOPE_ID */) >> 4 /* SLOPE_ID_OFFSET */;
        if (slope) {
          tileFlags |= slope << TileFlag.SLOPE_SHIFT;
        }
      }
      if (flags3) {
        if (flags3 & 126 /* IS_NOT_EMPTY */) {
          if (flags3 & 2 /* IS_ACTUATOR */) tileFlags |= TileFlag.ACTUATOR;
          if (flags3 & 4 /* IS_ACTUATED */) tileFlags |= TileFlag.ACTUATED;
          if (flags3 & 32 /* IS_YELLOW_WIRE */) tileFlags |= TileFlag.WIRE_YELLOW;
          if (flags3 & 64 /* WALL_ID_2 */) {
            tiles.wallId[i] |= reader.readUInt8() << 8;
          }
        }
        if (flags4) {
          if (flags4 & 2 /* IS_INVISIBLE_BLOCK */) tileFlags |= TileFlag.INVISIBLE_BLOCK;
          if (flags4 & 4 /* IS_INVISIBLE_WALL */) tileFlags |= TileFlag.INVISIBLE_WALL;
          if (flags4 & 8 /* IS_FULL_BRIGHT_BLOCK */) tileFlags |= TileFlag.FULL_BRIGHT_BLOCK;
          if (flags4 & 16 /* IS_FULL_BRIGHT_WALL */) tileFlags |= TileFlag.FULL_BRIGHT_WALL;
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
      case 192 /* RLE */:
        throw new RangeError("Invalid tile run length encoding");
    }
  }
  saveTileData(saver, world, tiles, i) {
    const tileFlags = tiles.flags[i];
    const hasBlock = tileFlags & TileFlag.IS_BLOCK_ACTIVE;
    const blockId = tiles.blockId[i];
    const wallId = tiles.wallId[i];
    const liquidAmount = tiles.liquidAmount[i];
    const liquidType = tiles.liquidType[i];
    const blockColor = tiles.blockColor[i];
    const wallColor = tiles.wallColor[i];
    const slope = (tileFlags & TileFlag.SLOPE_MASK) >> TileFlag.SLOPE_SHIFT;
    let flags1 = 0, flags2 = 0, flags3 = 0, flags4 = 0;
    if (this.RLE) {
      flags1 |= this.RLE > 255 ? 128 /* RLE_2 */ : 64 /* RLE_1 */;
    }
    if (hasBlock) {
      flags1 |= 2 /* BLOCK_ID_1 */;
      if (blockId > 255) {
        flags1 |= 32 /* BLOCK_ID_2 */;
      }
    }
    if (wallId) {
      flags1 |= 4 /* WALL_ID_1 */;
      if (wallId > 255) {
        flags3 |= 64 /* WALL_ID_2 */;
      }
    }
    if (liquidAmount) {
      if (liquidType == 4) {
        flags1 |= 8 /* IS_WATER */;
        flags3 |= 128 /* IS_SHIMMER_LIQUID */;
      } else {
        flags1 |= liquidType << 3 /* LIQUID_ID_OFFSET */;
      }
    }
    if (slope) {
      flags2 |= slope << 4 /* SLOPE_ID_OFFSET */;
    }
    flags2 |= tileFlags & TileFlag.WIRE_RED ? 2 /* IS_RED_WIRE */ : 0;
    flags2 |= tileFlags & TileFlag.WIRE_BLUE ? 4 /* IS_BLUE_WIRE */ : 0;
    flags2 |= tileFlags & TileFlag.WIRE_GREEN ? 8 /* IS_GREEN_WIRE */ : 0;
    flags3 |= tileFlags & TileFlag.WIRE_YELLOW ? 32 /* IS_YELLOW_WIRE */ : 0;
    flags3 |= tileFlags & TileFlag.ACTUATOR ? 2 /* IS_ACTUATOR */ : 0;
    flags3 |= tileFlags & TileFlag.ACTUATED ? 4 /* IS_ACTUATED */ : 0;
    flags3 |= blockColor ? 8 /* BLOCK_COLOR_ID */ : 0;
    flags3 |= wallColor ? 16 /* WALL_COLOR_ID */ : 0;
    flags4 |= tileFlags & TileFlag.INVISIBLE_BLOCK ? 2 /* IS_INVISIBLE_BLOCK */ : 0;
    flags4 |= tileFlags & TileFlag.INVISIBLE_WALL ? 4 /* IS_INVISIBLE_WALL */ : 0;
    flags4 |= tileFlags & TileFlag.FULL_BRIGHT_BLOCK ? 8 /* IS_FULL_BRIGHT_BLOCK */ : 0;
    flags4 |= tileFlags & TileFlag.FULL_BRIGHT_WALL ? 16 /* IS_FULL_BRIGHT_WALL */ : 0;
    if (flags4) {
      saver.saveUInt8(flags1 | 1 /* FLAG_2_EXISTS */);
      saver.saveUInt8(flags2 | 1 /* FLAG_3_EXISTS */);
      saver.saveUInt8(flags3 | 1 /* FLAG_4_EXISTS */);
      saver.saveUInt8(flags4);
    } else if (flags3) {
      saver.saveUInt8(flags1 | 1 /* FLAG_2_EXISTS */);
      saver.saveUInt8(flags2 | 1 /* FLAG_3_EXISTS */);
      saver.saveUInt8(flags3);
    } else if (flags2) {
      saver.saveUInt8(flags1 | 1 /* FLAG_2_EXISTS */);
      saver.saveUInt8(flags2);
    } else {
      saver.saveUInt8(flags1);
    }
    if (hasBlock) {
      if (blockId > 255) {
        saver.saveUInt16(blockId);
      } else {
        saver.saveUInt8(blockId);
      }
      if (world.importants[blockId]) {
        saver.saveInt16(tiles.frameX[i]);
        saver.saveInt16(tiles.frameY[i]);
      }
      if (blockColor) {
        saver.saveUInt8(blockColor);
      }
    }
    if (wallId) {
      saver.saveUInt8(wallId & 255);
      if (wallColor) {
        saver.saveUInt8(wallColor);
      }
    }
    if (liquidAmount) {
      saver.saveUInt8(liquidAmount);
    }
    if (flags3 & 64 /* WALL_ID_2 */) {
      saver.saveUInt8(wallId >>> 8);
    }
    if (this.RLE > 255) {
      saver.saveUInt16(this.RLE);
    } else if (this.RLE) {
      saver.saveUInt8(this.RLE);
    }
  }
};

// src/section/Signs.ts
var SignsData = class {
  signs;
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
  save(saver, data, world) {
    saver.saveInt16(data.signs.length);
    data.signs.forEach((sign) => {
      saver.saveString(sign.text);
      saver.saveInt32(sign.position.x);
      saver.saveInt32(sign.position.y);
    });
  }
};

// src/section/Chests.ts
var ChestsData = class {
  chests;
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
  save(saver, data, world) {
    saver.saveInt16(data.chests.length);
    if (world.version < 294) {
      saver.saveInt16(40);
    }
    data.chests.forEach((chest) => {
      saver.saveInt32(chest.position.x);
      saver.saveInt32(chest.position.y);
      if (chest.name) {
        saver.saveString(chest.name);
      } else {
        saver.saveUInt8(0);
      }
      const maxItems = world.version >= 294 ? chest.maxItems ?? 40 : 40;
      if (world.version >= 294) {
        saver.saveInt32(maxItems);
      }
      for (let i = 0; i < maxItems; i++) {
        const item = chest.items?.[i];
        if (item == null) {
          saver.saveInt16(0);
        } else {
          saver.saveInt16(item.stack);
          saver.saveInt32(item.id);
          saver.saveUInt8(item.prefix);
        }
      }
    });
  }
};

// src/section/NPCs.ts
var NPCsData = class {
  townNPCs;
  pillars;
};
var NPCsIO = class {
  parse(reader, world) {
    const data = new NPCsData();
    const shimmeredNPCIds = world.version > 268 ? reader.readArray(reader.readInt32(), () => reader.readInt32()) : [];
    data.townNPCs = reader.readArrayUntil(
      () => reader.readBoolean(),
      () => this.parseNPC(reader, world, shimmeredNPCIds)
    );
    data.pillars = reader.readArrayUntil(
      () => reader.readBoolean(),
      () => this.parsePillar(reader)
    );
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
  save(saver, data, world) {
    if (world.version > 268) {
      saver.saveArray(
        data.townNPCs.filter((NPC) => NPC.shimmered),
        (length) => saver.saveInt32(length),
        (e) => saver.saveInt32(e.id)
      );
    }
    data.townNPCs.forEach((NPC) => {
      saver.saveBoolean(true);
      saver.saveInt32(NPC.id);
      saver.saveString(NPC.name);
      saver.saveFloat32(NPC.position.x);
      saver.saveFloat32(NPC.position.y);
      saver.saveBoolean(NPC.homeless);
      saver.saveInt32(NPC.homePosition.x);
      saver.saveInt32(NPC.homePosition.y);
      if (world.version >= 225) {
        if (NPC.variationIndex !== void 0) {
          saver.saveUInt8(1);
          saver.saveInt32(NPC.variationIndex);
        } else {
          saver.saveUInt8(0);
        }
      }
      if (world.version >= 315) {
        saver.saveBoolean(NPC.homelessDespawn ?? false);
      }
    });
    saver.saveBoolean(false);
    data.pillars.forEach((NPC) => {
      saver.saveBoolean(true);
      saver.saveInt32(NPC.id);
      saver.saveFloat32(NPC.position.x);
      saver.saveFloat32(NPC.position.y);
    });
    saver.saveBoolean(false);
  }
};

// src/section/Footer.ts
var FooterData = class {
  signoff1;
  signoff2;
  signoff3;
};
var FooterIO = class {
  parse(reader, world) {
    const data = new FooterData();
    data.signoff1 = reader.readBoolean();
    data.signoff2 = reader.readString();
    data.signoff3 = reader.readInt32();
    return data;
  }
  save(saver, data, world) {
    saver.saveBoolean(true);
    saver.saveString(world.mapName);
    saver.saveInt32(world.worldId);
  }
};

// src/section/CreativePowers.ts
var CreativePowersData = class {
  freezeTime;
  modifyTimeRate;
  freezeRainPower;
  freezeWindDirectionAndStrength;
  difficultySliderPower;
  stopBiomeSpreadPower;
};
var CreativePowersIO = class {
  parse(reader) {
    const data = new CreativePowersData();
    const powers = reader.readArrayUntil(
      () => reader.readBoolean(),
      () => this.parseCreativePower(reader)
    );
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
  save(saver, data, world) {
    saver.saveBoolean(true);
    saver.saveInt16(0 /* FreezeTime */);
    saver.saveBoolean(data.freezeTime);
    saver.saveBoolean(true);
    saver.saveInt16(8 /* ModifyTimeRate */);
    saver.saveFloat32(data.modifyTimeRate);
    saver.saveBoolean(true);
    saver.saveInt16(9 /* FreezeRainPower */);
    saver.saveBoolean(data.freezeRainPower);
    saver.saveBoolean(true);
    saver.saveInt16(10 /* FreezeWindDirectionAndStrength */);
    saver.saveBoolean(data.freezeWindDirectionAndStrength);
    saver.saveBoolean(true);
    saver.saveInt16(12 /* DifficultySliderPower */);
    saver.saveFloat32(data.difficultySliderPower);
    saver.saveBoolean(true);
    saver.saveInt16(13 /* StopBiomeSpreadPower */);
    saver.saveBoolean(data.stopBiomeSpreadPower);
    saver.saveBoolean(false);
  }
};

// src/section/Bestiary.ts
var BestiaryData = class {
  NPCKills;
  NPCSights;
  NPCChats;
};
var BestiaryIO = class {
  parse(reader, world) {
    const data = new BestiaryData();
    data.NPCKills = Object.fromEntries(
      reader.readArray(reader.readInt32(), () => [reader.readString(), reader.readInt32()])
    );
    data.NPCSights = reader.readArray(reader.readInt32(), () => reader.readString());
    data.NPCChats = reader.readArray(reader.readInt32(), () => reader.readString());
    return data;
  }
  save(saver, data, world) {
    saver.saveArray(
      Object.entries(data.NPCKills),
      (length) => saver.saveInt32(length),
      ([name, count]) => {
        saver.saveString(name);
        saver.saveInt32(count);
      }
    );
    saver.saveArray(
      data.NPCSights,
      (length) => saver.saveInt32(length),
      (e) => saver.saveString(e)
    );
    saver.saveArray(
      data.NPCChats,
      (length) => saver.saveInt32(length),
      (e) => saver.saveString(e)
    );
  }
};

// src/section/TownManager.ts
var TownManagerData = class {
  rooms;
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
  save(saver, data, world) {
    saver.saveArray(
      data.rooms,
      (length) => saver.saveInt32(length),
      (room) => {
        saver.saveInt32(room.NPCId);
        saver.saveInt32(room.position.x);
        saver.saveInt32(room.position.y);
      }
    );
  }
};

// src/section/WeightedPressurePlates.ts
var WeightedPressurePlatesData = class {
  weightedPressurePlates;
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
  save(saver, data, world) {
    saver.saveArray(
      data.weightedPressurePlates,
      (length) => saver.saveInt32(length),
      (pressurePlate) => {
        saver.saveInt32(pressurePlate.position.x);
        saver.saveInt32(pressurePlate.position.y);
      }
    );
  }
};

// src/section/TileEntities.ts
var TileEntitiesData = class {
  entities;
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
      default:
        throw new RangeError(`Unsupported tile entity type ${entity.type}`);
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
  save(saver, data, world) {
    saver.saveArray(
      data.entities,
      (length) => saver.saveInt32(length),
      (entity) => this.saveTileEntity(saver, entity, world)
    );
  }
  saveTileEntity(saver, entity, world) {
    saver.saveUInt8(entity.type);
    saver.saveInt32(entity.id);
    saver.saveInt16(entity.position.x);
    saver.saveInt16(entity.position.y);
    switch (entity.type) {
      case 0 /* TrainingDummy */:
        saver.saveInt16(entity.npc);
        break;
      case 1 /* ItemFrame */:
      case 4 /* WeaponsRack */:
      case 6 /* FoodPlatter */:
        this.saveItem(saver, entity.item);
        break;
      case 2 /* LogicSensor */:
        saver.saveUInt8(entity.logicCheck);
        saver.saveBoolean(entity.on);
        break;
      case 3 /* DisplayDoll */:
        this.saveDisplayDoll(saver, entity, world);
        break;
      case 5 /* HatRack */: {
        const hatSlotBits = [
          ...entity.items.map((s) => s !== null),
          ...entity.dyes.map((s) => s !== null)
        ];
        saver.saveBits(hatSlotBits);
        for (const itemSlot of entity.items) {
          if (itemSlot !== null) this.saveItem(saver, itemSlot);
        }
        for (const dyeSlot of entity.dyes) {
          if (dyeSlot !== null) this.saveItem(saver, dyeSlot);
        }
        break;
      }
      case 8 /* DeadCellsDisplayJar */:
        this.saveItem(saver, entity.item);
        break;
      case 10 /* CritterAnchor */:
      case 9 /* KiteAnchor */:
        saver.saveInt16(entity.itemId);
        break;
    }
  }
  saveDisplayDoll(saver, entity, world) {
    const itemBits = entity.items.slice(0, 8).map((s) => s !== null);
    saver.saveBits(itemBits);
    const dyeBits = entity.dyes.slice(0, 8).map((s) => s !== null);
    saver.saveBits(dyeBits);
    if (world.version >= 307) {
      saver.saveUInt8(entity.pose ?? 0);
    }
    if (world.version >= 308) {
      let extraByte = 0;
      if (entity.misc?.[0] !== null && entity.misc?.[0] !== void 0) extraByte |= 1;
      if (entity.items[8] !== null && entity.items[8] !== void 0) extraByte |= 2;
      if (entity.dyes[8] !== null && entity.dyes[8] !== void 0) extraByte |= 4;
      saver.saveUInt8(extraByte);
    }
    const maxSlots = world.version >= 308 ? 9 : 8;
    for (let i = 0; i < maxSlots; i++) {
      if (entity.items[i] !== null && entity.items[i] !== void 0) {
        this.saveItem(saver, entity.items[i]);
      }
    }
    for (let i = 0; i < maxSlots; i++) {
      if (entity.dyes[i] !== null && entity.dyes[i] !== void 0) {
        this.saveItem(saver, entity.dyes[i]);
      }
    }
    if (world.version >= 308 && entity.misc) {
      for (let i = 0; i < entity.misc.length; i++) {
        if (entity.misc[i] !== null && entity.misc[i] !== void 0) {
          this.saveItem(saver, entity.misc[i]);
        }
      }
    }
  }
  saveItem(saver, item) {
    if (item !== null) {
      saver.saveInt16(item.id);
      saver.saveUInt8(item.prefix);
      saver.saveInt16(item.stack);
    }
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
  reader;
  async loadFile(loader, file) {
    return this.loadBuffer(await loader(file));
  }
  async loadBuffer(buffer) {
    this.reader = new BinaryReader().loadBuffer(buffer);
    return this;
  }
  parse() {
    if (!this.reader) throw new TerrariaWorldFileError("Load a world file before parsing");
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

// codec-entry.ts
var maxWorldBytes = 512 * 1024 * 1024;
var sectionNames = Object.keys(sections_default);
var originals = /* @__PURE__ */ new WeakMap();
async function readWld(bytes) {
  if (!(bytes instanceof Uint8Array)) throw new TypeError("Expected WLD bytes");
  if (bytes.length > maxWorldBytes) throw new RangeError("World file exceeds 512 MiB");
  const buffer = Uint8Array.from(bytes).buffer;
  const data = (await new FileReader().loadBuffer(buffer)).parse();
  const { tiles } = data.worldTiles;
  originals.set(data, { buffer, tiles, width: tiles.width, height: tiles.height });
  return data;
}
function writeWld(data) {
  const source = originals.get(data);
  if (!source) throw new TypeError("Expected a decoded WLD world");
  const bytes = new Uint8Array(source.buffer);
  const inputView = new DataView(source.buffer);
  const version = inputView.getInt32(0, true);
  const pointerCount = inputView.getInt16(24, true);
  const names = sectionNames.filter((name) => version >= 225 || name !== "bestiary" && name !== "creativePowers");
  if (Reflect.ownKeys(data).length !== names.length || names.some((name) => !Object.hasOwn(data, name))) {
    throw new TypeError("Unexpected WLD sections");
  }
  const pointers = [0];
  for (let i = 0; i < names.length - 1; i++) pointers.push(inputView.getInt32(26 + i * 4, true));
  pointers.push(bytes.length);
  const reader = new BinaryReader().loadBuffer(source.buffer);
  reader.setSection(0, pointers[1]);
  const format = sections_default.fileFormatHeader.parse(reader);
  const { header, fileFormatHeader, worldTiles } = data;
  const tiles = worldTiles.tiles;
  const { width, height } = source;
  if (tiles !== source.tiles || tiles.width !== width || tiles.height !== height || tiles.count !== width * height || Reflect.ownKeys(worldTiles).length !== 1 || header.maxTilesX !== width || header.maxTilesY !== height || !isDeepStrictEqual({ ...format, revision: fileFormatHeader.revision, favorite: fileFormatHeader.favorite }, { ...fileFormatHeader }) || !Number.isInteger(fileFormatHeader.revision) || fileFormatHeader.revision < 0 || fileFormatHeader.revision > 4294967295 || typeof fileFormatHeader.favorite !== "boolean") {
    throw new RangeError("Unsupported WLD format or dimensions edit");
  }
  for (const name of ["blockId", "wallId", "flags", "frameX", "frameY", "blockColor", "wallColor", "liquidAmount", "liquidType"]) {
    const expected = ["blockId", "wallId", "flags"].includes(name) ? Uint16Array : name === "frameX" || name === "frameY" ? Int16Array : Uint8Array;
    if (!(tiles[name] instanceof expected) || tiles[name].length !== width * height) {
      throw new RangeError(`Invalid WLD tile storage ${name}`);
    }
  }
  const world = { version, pointers, importants: format.importants, width, height, mapName: header.mapName, worldId: header.worldId };
  const saver = new BinarySaver();
  saver.saveBytes(bytes.subarray(0, pointers[1]));
  const newOffsets = [saver.getPosition()];
  for (let i = 1; i < names.length; i++) {
    const name = names[i];
    const start = pointers[i];
    const end = pointers[i + 1];
    reader.setSection(start, end);
    if (name === "worldTiles") {
      sections_default.worldTiles.saveWithSource(saver, worldTiles, world, bytes, reader);
    } else {
      const section = sections_default[name];
      const original = section.parse(reader, world);
      let current = data[name];
      if (name === "chests") {
        current = {
          ...data.chests,
          chests: data.chests.chests.map((chest) => {
            if (!chest.items) return chest;
            return { ...chest, items: Array.from(chest.items, (item) => item ?? null) };
          })
        };
      }
      if (name === "footer") {
        const before = original;
        if (!isDeepStrictEqual(data.footer, before)) {
          if (!data.footer.signoff1 || data.footer.signoff2 !== header.mapName || data.footer.signoff3 !== header.worldId) {
            throw new RangeError("WLD footer must match the world name and ID");
          }
        } else if (before.signoff2 !== header.mapName || before.signoff3 !== header.worldId) {
          reader.setSection(pointers[1], pointers[2]);
          const oldHeader = sections_default.header.parse(reader, world);
          if (oldHeader.mapName !== header.mapName || oldHeader.worldId !== header.worldId) {
            current = Object.assign(structuredClone(before), { signoff1: true, signoff2: header.mapName, signoff3: header.worldId });
          }
        }
      }
      if (isDeepStrictEqual({ ...original }, { ...current })) {
        saver.saveBytes(bytes.subarray(start, end));
      } else {
        const baseline = new BinarySaver();
        section.save(baseline, original, name === "footer" ? { ...world, mapName: original.signoff2, worldId: original.signoff3 } : world);
        const originalBytes = new Uint8Array(baseline.getBuffer(), 0, baseline.getPosition());
        if (originalBytes.length !== end - start || originalBytes.some((value, index) => value !== bytes[start + index])) {
          throw new RangeError(`Unsupported WLD encoding in edited section ${name}`);
        }
        const writtenStart = saver.getPosition();
        section.save(saver, current, world);
        const check = new BinaryReader().loadBuffer(saver.getBuffer());
        check.setSection(writtenStart, saver.getPosition());
        const roundTrip = section.parse(check, world);
        if (check.getPosition() !== saver.getPosition() || !isDeepStrictEqual({ ...roundTrip }, { ...current })) {
          throw new RangeError(`Unsupported WLD edit in section ${name}`);
        }
      }
    }
    newOffsets.push(saver.getPosition());
  }
  saver.trimBuffer();
  const output = saver.getBuffer();
  const outputView = new DataView(output);
  outputView.setUint32(12, fileFormatHeader.revision, true);
  const flags = inputView.getBigUint64(16, true);
  outputView.setBigUint64(16, flags & ~1n | BigInt(fileFormatHeader.favorite), true);
  const knownOffsets = names.length - 1;
  const changedOffsets = newOffsets.some((value, index) => value !== pointers[index + 1]);
  for (let i = 0; i < pointerCount; i++) {
    if (i < knownOffsets) {
      outputView.setInt32(26 + i * 4, newOffsets[i], true);
    } else if (changedOffsets && inputView.getInt32(26 + i * 4, true) !== 0) {
      throw new RangeError("Unsupported WLD edits with additional section pointers");
    }
  }
  return new Uint8Array(output);
}
export {
  readWld,
  writeWld
};
