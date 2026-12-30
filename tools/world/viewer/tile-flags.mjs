// Match TileFlag in vendor/terraria-world-file/index.mjs. The file reader's
// read-only public interface does not export the constants TEdit Web imports.
export const TileFlag = {
  IS_BLOCK_ACTIVE: 1 << 0,
  WIRE_RED: 1 << 1,
  WIRE_BLUE: 1 << 2,
  WIRE_GREEN: 1 << 3,
  WIRE_YELLOW: 1 << 4,
  ACTUATOR: 1 << 5,
  ACTUATED: 1 << 6,
  SLOPE_MASK: 7 << 11,
  INVISIBLE_BLOCK: 1 << 7,
  INVISIBLE_WALL: 1 << 8,
  FULL_BRIGHT_BLOCK: 1 << 9,
  FULL_BRIGHT_WALL: 1 << 10,
};
