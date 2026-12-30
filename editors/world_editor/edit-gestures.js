(function (root) {
  function editLine(start, end) {
    const tiles = [];
    let { x, y } = start;
    const dx = Math.abs(end.x - x);
    const dy = -Math.abs(end.y - y);
    const stepX = Math.sign(end.x - x);
    const stepY = Math.sign(end.y - y);
    let error = dx + dy;
    while (x !== end.x || y !== end.y) {
      const doubled = 2 * error;
      if (doubled >= dy) {
        error += dy;
        x += stepX;
      }
      if (doubled <= dx) {
        error += dx;
        y += stepY;
      }
      tiles.push({ x, y });
    }
    return tiles;
  }

  function brushBounds(tile, size, world) {
    const left = tile.x - Math.floor(size / 2);
    const top = tile.y - Math.floor(size / 2);
    const x = Math.max(0, left);
    const y = Math.max(0, top);
    const width = Math.min(world.width, left + size) - x;
    const height = Math.min(world.height, top + size) - y;
    return width > 0 && height > 0 ? { x, y, width, height } : null;
  }

  function editsAllowReload(dirty, pending, strokeActive) {
    return !dirty && pending === 0 && !strokeActive;
  }

  const api = { editLine, brushBounds, editsAllowReload };
  if (typeof module === "object" && module.exports) module.exports = api;
  else root.WorldEditGestures = api;
})(globalThis);
