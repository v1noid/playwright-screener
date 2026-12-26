import fs from "fs";
import path from "path";

function mergeQstJsonFiles() {
  const qstDir = path.join(process.cwd(), "qst");
  const outputFile = path.join(process.cwd(), "merged.json");

  const files = fs
    .readdirSync(qstDir)
    .filter((file) => file.endsWith(".json"))
    .sort((a, b) => {
      const aNum = Number(path.parse(a).name);
      const bNum = Number(path.parse(b).name);
      return aNum - bNum;
    });

  const merged = [];
  const seen = new Set();

  for (const file of files) {
    const filePath = path.join(qstDir, file);

    try {
      const raw = fs.readFileSync(filePath, "utf-8");
      const data = JSON.parse(raw);

      if (!Array.isArray(data)) {
        console.warn(`${file} skipped: JSON is not an array`);
        continue;
      }

      for (const item of data) {
        if (!item?.qst) continue;

        const key = item.qst.trim().toLowerCase();

        if (seen.has(key)) continue;

        seen.add(key);
        merged.push(item);
      }
    } catch (err) {
      console.error(`${file} skipped:`, err.message);
    }
  }

  fs.writeFileSync(outputFile, JSON.stringify(merged, null, 2));

  console.log(`Merged ${merged.length} unique questions`);
  console.log(`Saved to ${outputFile}`);
}

mergeQstJsonFiles();
