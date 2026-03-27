import type { ClaudeAdapterOptions, BuildCompleteContext } from "./types.ts";

export function buildPrompt(
  ctx: BuildCompleteContext,
  contextPath: string,
  outDir: string,
  options: ClaudeAdapterOptions
): string {
  if (options.promptOverride) {
    return options.promptOverride;
  }

  const port = options.port ?? 3000;
  const hostname = options.hostname ?? "0.0.0.0";

  const defaultPrompt = `A Next.js project just finished building. Make it run.

Build context is at ${contextPath}. Project dir: ${ctx.projectDir}. Build output: ${ctx.distDir}. Build ID: ${ctx.buildId}. Next.js ${ctx.nextVersion}.

Create a deployable setup in "${outDir}/" that serves this app. It must work when run with: bun ${outDir}/server.js

The server should listen on port ${port}, hostname "${hostname}". Figure out the rest.`;

  if (options.prompt) {
    return `${defaultPrompt}\n\nADDITIONAL INSTRUCTIONS:\n${options.prompt}`;
  }

  return defaultPrompt;
}

export function buildRetryPrompt(
  outDir: string,
  error: string,
  attempt: number,
  maxAttempts: number
): string {
  return `Your previous attempt at building a deployable Next.js server in "${outDir}" didn't work.

THIS IS ATTEMPT ${attempt} OF ${maxAttempts}. ${attempt === maxAttempts ? "THIS IS YOUR LAST CHANCE." : ""}

HERE'S WHAT WENT WRONG:
${error}

Please look at the files you previously generated in "${outDir}/", figure out what went wrong, and fix it. The server must:
1. Start without crashing
2. Respond to GET / with a 2xx or 3xx status code
3. Actually serve the Next.js application

Read the error carefully. Read your generated server.js. Fix the issue.`;
}
