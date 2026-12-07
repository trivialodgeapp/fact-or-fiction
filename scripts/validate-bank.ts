import { readFileSync } from "node:fs";
import { validateBank } from "../src/validate";

const file = new URL("../data/facts.json", import.meta.url);
const data: unknown = JSON.parse(readFileSync(file, "utf8"));
const result = validateBank(data);

if (!result.ok) {
  for (const error of result.errors) console.error(error);
  console.error(`${result.errors.length} problem(s) in data/facts.json`);
  process.exit(1);
}

console.log(`OK: ${result.rounds} rounds across ${result.topics} topics`);
