import { readFile, mkdir } from "node:fs/promises";
import sharp from "sharp";
const source = await readFile("public/icon.svg", "utf8");
const inner = source.match(/<svg[^>]*>([\s\S]*)<\/svg>/)[1];
const maskable = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 80 80"><rect width="80" height="80" fill="#3469ef"/><g transform="translate(8 8)">${inner}</g></svg>`;
await mkdir("public/icons", { recursive: true });
for (const [name, size, svg] of [
  ["icon-192.png", 192, source],
  ["icon-512.png", 512, source],
  ["apple-touch-icon.png", 180, source],
  ["icon-maskable-512.png", 512, maskable],
]) {
  await sharp(Buffer.from(svg))
    .resize(size, size)
    .flatten({ background: "#3469ef" })
    .png()
    .toFile(`public/icons/${name}`);
  process.stdout.write(`Created ${name} (${size}x${size})\n`);
}
