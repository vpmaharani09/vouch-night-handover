import { existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { pino } from "pino";
import { createApp } from "./app.js";
import { createInterpreter, deepseekCompletion, modelFromEnv } from "./llm.js";

const logger = pino();
const webDir = fileURLToPath(new URL("../../web/dist", import.meta.url));

const dataDir = fileURLToPath(new URL("../../data", import.meta.url));

// Fail at startup so a deploy without the web build is noticed at once.
if (!existsSync(`${webDir}/index.html`)) {
  throw new Error(`Web build not found in ${webDir}. Run "npm run build" first.`);
}

// Throws without an API key, so a misconfigured deploy fails at startup and not on the first handover.
const model = modelFromEnv(process.env);
const interpret = createInterpreter({ complete: deepseekCompletion({ apiKey: process.env.DEEPSEEK_API_KEY, model }), model });

const port = Number(process.env.PORT ?? 3000);
createApp({ logger, webDir, dataDir, interpret }).listen(port, (error) => {
  if (error) throw error;
  logger.info({ port }, "listening");
});
