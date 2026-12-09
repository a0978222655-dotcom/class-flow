export function contrastText(hex: string) {
  const channels = [1, 3, 5]
    .map((i) => parseInt(hex.slice(i, i + 2), 16) / 255)
    .map((v) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
  const light =
    channels[0] * 0.2126 + channels[1] * 0.7152 + channels[2] * 0.0722;
  return light > 0.42 ? "#17263d" : "#ffffff";
}
