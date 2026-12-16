import test from "node:test";
import assert from "node:assert/strict";
import { renderArtCard } from "../tools/art-card/render.mjs";
import { encodeApng, encodePng } from "../.pi/lib/art-png.ts";
test("portable review embeds native and magnified frames with editable feedback and safe captions", () => {
  const image = { width: 4, height: 4, rgba: Buffer.alloc(64, 255) };
  const png = encodePng(image);
  const animation = encodeApng(
    [
      { image, delay: [1, 5] },
      { image, delay: [1, 4] },
    ],
    true,
  );
  const html = renderArtCard("<script>", png, animation, 2);
  assert.match(html, /&lt;script&gt;/);
  assert.doesNotMatch(html, /<script|https?:/);
  assert.ok(html.includes(animation.toString("base64")));
  assert.match(html, /width="8"/);
  assert.match(html, /width="4"/);
  assert.match(html, /textarea name="feedback"/);
});
