/** Pure color helpers used by influence overlays and editor rendering. */
export const col = index => `hsl(${index * 47 % 360},80%,55%)`;

export const hslToRgb = index => {
  const hue = ((index * 47) % 360) / 360;
  const saturation = 0.8;
  const lightness = 0.55;
  const amplitude = saturation * Math.min(lightness, 1 - lightness);
  const channel = offset => {
    const k = (offset + hue * 12) % 12;
    return lightness - amplitude * Math.max(-1, Math.min(k - 3, 9 - k, 1));
  };
  return [Math.round(channel(0) * 255), Math.round(channel(8) * 255), Math.round(channel(4) * 255)];
};
