const sharp = require("sharp");

(async () => {
  const image = sharp(process.argv[2] ?? "qa-home-warm2-desktop.png");
  const { data, info } = await image.raw().toBuffer({ resolveWithObject: true });
  const channels = info.channels;

  const at = (x, y) => {
    const offset = (y * info.width + x) * channels;
    return [data[offset], data[offset + 1], data[offset + 2]];
  };

  for (const y of [300, 500, 800, 1000, 1120]) {
    const row = [];
    for (const x of [600, 660, 690, 700, 710, 720, 750, 900, 1100, 1300]) {
      row.push(`x${x}:${at(x, y).join(",")}`);
    }
    console.log(`y=${y}`, row.join("  "));
  }

  let maxJump = { x: 0, y: 0, delta: 0 };
  for (let y = 100; y < 1150; y += 10) {
    for (let x = 610; x < 760; x += 1) {
      const a = at(x, y);
      const b = at(x + 1, y);
      const delta = Math.abs(a[0] - b[0]) + Math.abs(a[1] - b[1]) + Math.abs(a[2] - b[2]);
      if (delta > maxJump.delta) maxJump = { x, y, delta };
    }
  }
  console.log("largest horizontal jump near seam:", maxJump);
})();
