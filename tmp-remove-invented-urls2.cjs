const fs = require("fs");

const file = "lib/data.ts";
let source = fs.readFileSync(file, "utf8");
let removed = 0;

source = source.replace(
  /^    downloadUrl: "https:\/\/pz25988\.parspack\.net\/(o-\d{2})\.zip",\r?\n/gm,
  (line, id) => {
    if (Number(id.slice(2)) < 4) return line;
    removed += 1;
    return "";
  },
);

fs.writeFileSync(file, source, "utf8");
console.log(`Removed ${removed} unverified downloadUrl values`);
