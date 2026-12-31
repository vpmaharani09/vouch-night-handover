// Developer command: sends the sample feed to the real API so the output can be reviewed.
import { readFile } from "node:fs/promises";
import { pino } from "pino";
import { prepareEntries } from "./entries.js";
import { createInterpreter, deepseekCompletion, modelFromEnv } from "./llm.js";
import { handoverRequest } from "./request.js";

const morningDate = process.argv[2];
if (!morningDate) throw new Error("Usage: npm run live -- <morningDate as YYYY-MM-DD>");

const dataDir = new URL("../../data/", import.meta.url);
const feed = JSON.parse(await readFile(new URL("events.json", dataDir), "utf8"));
const proseText = await readFile(new URL("night-logs.md", dataDir), "utf8");
const request = handoverRequest.parse({ hotel: feed.hotel, events: feed.events, proseText, morningDate });

const { entries, excludedByCutoff } = prepareEntries(request);
const model = modelFromEnv(process.env);
const complete = deepseekCompletion({ apiKey: process.env.DEEPSEEK_API_KEY, model });
const logger = pino(pino.destination(2)).child({ hotelId: request.hotel.id, morningDate });

const started = Date.now();
const { interpretation, failedChecks } = await createInterpreter({ complete, model })(
  { morningDate, entries },
  logger,
);
const seconds = ((Date.now() - started) / 1000).toFixed(1);

const texts = new Map(entries.map((entry) => [entry.id, entry.text]));
const preview = (id: string) => (texts.get(id) ?? "?").replaceAll(/\s+/g, " ").slice(0, 70);

console.log(`\n${model}, ${seconds}s, ${entries.length} entries, ${excludedByCutoff} after the cutoff`);
console.log(`\nTHREADS (${interpretation.threads.length})`);
for (const [index, thread] of interpretation.threads.entries()) {
  console.log(`\n${index + 1}. ${thread.title}  [${thread.urgencyReason}]`);
  console.log(`   ${thread.detail}`);
  for (const { id, signal, quote } of thread.entries) {
    console.log(`   - ${id} ${signal}${quote ? ` "${quote}"` : ""}`);
  }
  for (const ambiguity of thread.ambiguities) console.log(`   ? ${ambiguity}`);
}

console.log(`\nTRANSLATIONS (${interpretation.translations.length})`);
for (const { id, text } of interpretation.translations) console.log(`- ${id}: ${text}`);

console.log(`\nOMITTED (${interpretation.omitted.length})`);
for (const { id, reason } of interpretation.omitted) console.log(`- ${id} ${reason}: ${preview(id)}`);

console.log(`\nFAILED CHECKS (${failedChecks.length})`);
for (const { id, problem } of failedChecks) console.log(`- ${id}: ${problem}`);

const used = new Set([
  ...interpretation.threads.flatMap((thread) => thread.entries.map((entry) => entry.id)),
  ...interpretation.omitted.map((entry) => entry.id),
]);
const missing = entries.filter((entry) => !used.has(entry.id));
console.log(`\nIN NO THREAD AND NOT OMITTED (${missing.length})`);
for (const { id } of missing) console.log(`- ${id}: ${preview(id)}`);

console.log("\nPROSE IDS");
for (const { id, kind } of entries) if (kind === "prose") console.log(`- ${id}: ${preview(id)}`);
