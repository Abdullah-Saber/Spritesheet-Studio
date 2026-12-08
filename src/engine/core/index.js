/** Stable, side-effect-free building blocks shared by the engine. */
export { col, hslToRgb } from './colors.js';
export { mul, rotAbout, scaleAbout, ds } from './transforms.js';
export { B } from './bones.js';
export { HistoryManager, cloneHistoryValue } from './history.js';
export { classifySourcePose, SOURCE_POSE_LABELS } from './pose.js';
export { hasOpaquePerimeter, validCardinalNeighbors } from './image-processing.js';
export {
    MAX_INFLUENCES, applyMat, triangleArea,
    normalizeWeights, packInfluences, weightedDeform,
    foldoverSeverity, stretchSeverity, mitigateFoldover,
    mitigateMeshFoldovers, computeInfluenceWeights, buildInfluenceField
} from './skinning.js';
