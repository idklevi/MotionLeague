// Adapted from Jake Gordon and contributors, javascript-racer/common.js Util.project
// (MIT, see licenses/jake-gordon-racer.txt). Canvas aspect and focal point are
// supplied by the arcade stage. Returns one pixel coordinate per axis.
export function projectTrack(x: number, depth: number, width: number, height: number) {
  const scale = 1 / depth;
  return {
    x: Math.round(width / 2 + scale * x * width / 2),
    y: Math.round(height * .32 + scale * height * .55),
  };
}

// Adapted from Mark Stent, runner/src/render/avatar.ts (MIT).
// MotionLeague never applies a jump transform to the physical player.
export function avatarTransform(x: number, ground: number, height: number, squash: number) {
  return {x, y: ground - height * squash, scaleY: squash};
}
