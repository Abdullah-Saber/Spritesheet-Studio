/** Pure 2D affine transform and geometry helpers. */
export const mul = (left, right) => [
  left[0] * right[0] + left[2] * right[1],
  left[1] * right[0] + left[3] * right[1],
  left[0] * right[2] + left[2] * right[3],
  left[1] * right[2] + left[3] * right[3],
  left[0] * right[4] + left[2] * right[5] + left[4],
  left[1] * right[4] + left[3] * right[5] + left[5]
];

export const rotAbout = (angle, point) => {
  const cos = Math.cos(angle);
  const sin = Math.sin(angle);
  return [cos, sin, -sin, cos,
    point[0] - cos * point[0] + sin * point[1],
    point[1] - sin * point[0] - cos * point[1]];
};

export const scaleAbout = (scaleX, scaleY, pivotX, pivotY) => [
  scaleX, 0, 0, scaleY,
  pivotX - scaleX * pivotX,
  pivotY - scaleY * pivotY
];

export const ds = (x, y, start, end) => {
  const dx = end[0] - start[0];
  const dy = end[1] - start[1];
  const lengthSquared = dx * dx + dy * dy || 1;
  let t = ((x - start[0]) * dx + (y - start[1]) * dy) / lengthSquared;
  t = Math.max(0, Math.min(1, t));
  return Math.hypot(x - start[0] - t * dx, y - start[1] - t * dy);
};
