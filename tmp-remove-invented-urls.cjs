const fs = require("fs");

const file = "lib/data.ts";
let source = fs.readFileSync(file, "utf8");
let removed = 0;

for (let index = 4; index <= 12; index += 1) {
  const id = `o-${String(index).padStart(2, "0")}`;
  const pattern = new RegExp(
    `^    downloadUrl: "https://pz25988\\.parspack\\.net/${id}\\.zip",\\r?\\n`,
    "m",
  );

  if (!pattern.test(source)) continue;
  source = source.replace(pattern, "");
  removed += 1;
}

fs.writeFileSync(file, source, "utf8");
console.log(`Removed ${removed} unverified downloadUrl values`);
