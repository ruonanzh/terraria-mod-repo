(() => {
  const SPAWN_SCALE = 2;
  const MAX_SCALE = 16;
  const FIT_MARGIN = 12;

  function clamp(value, min, max) {
    return Math.max(min, Math.min(value, max));
  }

  function fitScale(view) {
    return Math.min(
      MAX_SCALE,
      Math.max(1, view.screenWidth - 2 * FIT_MARGIN) / view.world.width,
      Math.max(1, view.screenHeight - 2 * FIT_MARGIN) / view.world.height,
    );
  }

  function center(view, centerX, centerY) {
    return {
      ...view,
      centerX: clamp(centerX, 0, view.world.width),
      centerY: clamp(centerY, 0, view.world.height),
    };
  }

  function openView(world, screenWidth, screenHeight) {
    return centerSpawn({ world, screenWidth, screenHeight, scale: SPAWN_SCALE });
  }

  function centerSpawn(view) {
    return centerTile(view, view.world.spawn);
  }

  function centerTile(view, { x, y }) {
    if (!Number.isInteger(x) || !Number.isInteger(y) || x < 0 || y < 0 || x >= view.world.width || y >= view.world.height) return view;
    return center({ ...view, scale: clamp(view.scale, Math.max(SPAWN_SCALE, fitScale(view)), MAX_SCALE), fitted: false }, x + 0.5, y + 0.5);
  }

  function fitWorld(view) {
    return center({ ...view, scale: fitScale(view), fitted: true }, view.world.width / 2, view.world.height / 2);
  }

  function resize(view, screenWidth, screenHeight) {
    const next = { ...view, screenWidth, screenHeight };
    if (next.fitted) return fitWorld(next);
    return { ...next, scale: Math.max(next.scale, fitScale(next)) };
  }

  function restoreView(view, previous) {
    if (previous.fitted) return fitWorld(view);
    const scale = clamp(previous.scale, fitScale(view), MAX_SCALE);
    return center({ ...view, scale, fitted: false }, previous.centerX, previous.centerY);
  }

  function pan(view, dx, dy) {
    if (!dx && !dy) return view;
    return center({ ...view, fitted: false }, view.centerX - dx / view.scale, view.centerY - dy / view.scale);
  }

  function zoomAt(view, x, y, factor) {
    const scale = clamp(view.scale * factor, fitScale(view), MAX_SCALE);
    if (scale === view.scale) return view;
    const adjustment = 1 / view.scale - 1 / scale;
    return center(
      { ...view, scale, fitted: false },
      view.centerX + (x - view.screenWidth / 2) * adjustment,
      view.centerY + (y - view.screenHeight / 2) * adjustment,
    );
  }

  function mapPoint(view, x, y) {
    return {
      x: view.screenWidth / 2 + (x - view.centerX) * view.scale,
      y: view.screenHeight / 2 + (y - view.centerY) * view.scale,
    };
  }

  function tileAt(view, x, y, { clampToWorld = false } = {}) {
    const origin = mapPoint(view, 0, 0);
    const tileX = Math.floor((x - origin.x) / view.scale);
    const tileY = Math.floor((y - origin.y) / view.scale);
    if (clampToWorld) {
      return { x: clamp(tileX, 0, view.world.width - 1), y: clamp(tileY, 0, view.world.height - 1) };
    }
    if (tileX < 0 || tileY < 0 || tileX >= view.world.width || tileY >= view.world.height) return null;
    return { x: tileX, y: tileY };
  }

  function selectionBounds(start, end) {
    return {
      x: Math.min(start.x, end.x),
      y: Math.min(start.y, end.y),
      width: Math.abs(start.x - end.x) + 1,
      height: Math.abs(start.y - end.y) + 1,
    };
  }

  function chestMarker(view, chest) {
    if (view.scale < 0.75) return null;
    return {
      ...mapPoint(view, chest.x + chest.width / 2, chest.y + chest.height / 2),
      radius: clamp(view.scale * Math.min(chest.width, chest.height) / 2, 4, 6),
    };
  }

  function chestAt(view, chests, x, y) {
    let nearest = null;
    let nearestDistance = Infinity;
    for (const chest of chests) {
      const marker = chestMarker(view, chest);
      if (!marker) continue;
      const distance = Math.hypot(x - marker.x, y - marker.y);
      if (distance <= marker.radius && distance < nearestDistance) {
        nearest = chest;
        nearestDistance = distance;
      }
    }
    return nearest;
  }

  globalThis.WorldViewport = {
    openView, centerSpawn, centerTile, fitWorld, fitScale, resize, restoreView, pan, zoomAt, mapPoint, tileAt,
    selectionBounds, chestMarker, chestAt, MAX_SCALE,
  };
})();
