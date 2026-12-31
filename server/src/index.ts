import { existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { pino } from "pino";
import { createApp } from "./app.js";

const logger = pino();
const webDir = fileURLToPath(new URL("../../web/dist", import.meta.url));

// Fail at startup so a deploy without the web build is noticed at once.
if (!existsSync(`${webDir}/index.html`)) {
  throw new Error(`Web build not found in ${webDir}. Run "npm run build" first.`);
}

const port = Number(process.env.PORT ?? 3000);
createApp({ logger, webDir }).listen(port, (error) => {
  if (error) throw error;
  logger.info({ port }, "listening");
});
