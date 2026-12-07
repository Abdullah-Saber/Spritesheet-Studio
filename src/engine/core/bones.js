/** Canonical bone factory. Runtime code owns the mutable rig instances. */
export const B = (name, parent, head, tail, role, amplitude, phase, zOrder, range) => ({
  n: name,
  p: parent,
  h: [...head],
  t: [...tail],
  r: role || 'none',
  a: amplitude ?? 1,
  ph: phase || 0,
  z: zOrder || 0,
  rw: range || 1,
  mobility: 1,
  poseMobility: 1,
  poseClass: 'unclassified',
  poseConfidence: 0,
  restAngle: Math.atan2(tail[1] - head[1], tail[0] - head[0]),
  restLength: Math.hypot(tail[0] - head[0], tail[1] - head[1]),
  contactLock: false,
  contactManual: false,
  contactPoint: [...tail]
});
