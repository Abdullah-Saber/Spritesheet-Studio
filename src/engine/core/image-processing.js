/** Small boundary-safe helpers shared by image preprocessing and tests. */
export const hasOpaquePerimeter = (alpha, width, height, threshold = 10) => {
  if (!alpha || width <= 0 || height <= 0) return false;
  for (let x = 0; x < width; x++) {
    if (alpha[x] > threshold || alpha[(height - 1) * width + x] > threshold) return true;
  }
  for (let y = 1; y < height - 1; y++) {
    if (alpha[y * width] > threshold || alpha[y * width + width - 1] > threshold) return true;
  }
  return false;
};

export const validCardinalNeighbors = (index, width, height) => {
  const x = index % width, y = Math.floor(index / width), out = [];
  if (x > 0) out.push(index - 1);
  if (x < width - 1) out.push(index + 1);
  if (y > 0) out.push(index - width);
  if (y < height - 1) out.push(index + width);
  return out;
};
