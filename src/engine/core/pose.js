/** Pure source-pose classification from measured silhouette landmarks. */
export const SOURCE_POSE_LABELS = {
  auto: 'تلقائي',
  t: 'T-Pose',
  a: 'A-Pose',
  neutral: 'ذراعان لأسفل / Neutral',
  crouched: 'Crouched',
  custom: 'Custom / غير معروف'
};

export function classifySourcePose(metrics = {}) {
  const arms = (metrics.arms || []).filter(Boolean);
  const bodyH = Math.max(1, metrics.bodyH || 1);
  const elevations = arms.map(a => (a.shoulderY - a.endY) / bodyH);
  const lateral = arms.map(a => Math.abs(a.endX - a.shoulderX) / bodyH);
  const lengths = arms.map(a => Math.hypot(a.endX - a.shoulderX, a.endY - a.shoulderY) / bodyH);
  const visible = arms.length;
  const avg = values => values.length ? values.reduce((a, b) => a + b, 0) / values.length : 0;
  const avgElevation = avg(elevations), avgLateral = avg(lateral), avgLength = avg(lengths);
  const spread = elevations.length > 1 ? Math.abs(elevations[0] - elevations[1]) : 1;
  const legBend = Math.max(0, metrics.legBend ?? Math.abs((metrics.kneeY || 0) - (metrics.hipY || 0)) / bodyH);
  const hipDrop = Math.max(0, ((metrics.hipY || 0) - (metrics.expectedHipY || metrics.hipY || 0)) / bodyH);
  let type = 'custom', confidence = .22;
  if (visible >= 2 && avgLateral > .22 && avgLength > .18 && Math.abs(avgElevation) < .055 && spread < .13) {
    type = 't';
    confidence = Math.min(.96, .56 + avgLateral * .7 + avgLength * .25 - spread * .4);
  }
  else if (visible >= 2 && avgLateral > .18 && avgLength > .16 && avgElevation < -.045 && avgElevation > -.22 && spread < .18) {
    type = 'a';
    confidence = Math.min(.94, .52 + avgLateral * .5 + Math.abs(avgElevation) * 1.1 - spread * .3);
  }
  else if (visible >= 1 && avgElevation < -.16 && avgLateral < .42) {
    type = 'neutral';
    confidence = Math.min(.9, .48 + Math.abs(avgElevation) * 1.4 + (visible === 2 ? .12 : 0));
  }
  if (legBend > .42 || hipDrop > .08) {
    const crouchConfidence = Math.min(.92, .45 + legBend * .7 + hipDrop * 1.4);
    if (crouchConfidence > confidence * .82) {
      type = 'crouched';
      confidence = crouchConfidence;
    }
  }
  return { type, confidence: Math.max(.15, Math.min(.96, confidence)), metrics: { visible, avgElevation, avgLateral, avgLength, spread, legBend, hipDrop } };
}
