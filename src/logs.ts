import { existsSync, readFileSync } from "node:fs";

const file = process.argv[2] ?? "logs/latest.md";

if (!existsSync(file)) {
  console.log(`No log at ${file}. Run a task first:\n  npm start -- "your task"\n  npm run logs -- logs/<file>.md`);
  process.exitCode = 1;
} else {
  console.log(readFileSync(file, "utf8"));
}
