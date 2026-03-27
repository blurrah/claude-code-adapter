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

  const defaultPrompt = `You are inside a Next.js project that just finished building. Your job is to create a deployable server setup.

BUILD CONTEXT:
Read the file at ${contextPath} — it contains the full build metadata: buildId, outputs, config, static assets, etc.

The project directory is: ${ctx.projectDir}
The Next.js build output (.next) is at: ${ctx.distDir}
Build ID: ${ctx.buildId}
Next.js version: ${ctx.nextVersion}

YOUR TASK:
Create a deployable Bun server setup in the directory "${outDir}" (relative to the project root) that serves this Next.js application in production mode.

REFERENCE IMPLEMENTATION:
Study the Bun adapter's server implementation. There is a reference server file you should read at:
  opensrc/repos/github.com/nextjs/adapter-bun/src/runtime/server.ts

This file shows how to create a production Next.js server using node:http with the Next.js request handler. Use it as inspiration.

YOU MUST DO ALL OF THE FOLLOWING:

1. Create "${outDir}/server.js" — A Bun-compatible HTTP server entry point that:
   - Imports next and creates a production Next.js app instance
   - Calls app.prepare() then starts an HTTP server
   - Uses app.getRequestHandler() to handle all incoming requests
   - Listens on port ${port} and hostname "${hostname}"
   - Logs the URL it's listening on when ready

2. Create "${outDir}/deployment-manifest.json" — A JSON file containing:
   - buildId, nextVersion, generatedAt timestamp
   - server port and hostname
   - adapter name "claude"
   - The list of output pathnames from the build context

3. Copy static assets:
   - Copy everything from ".next/static/" into "${outDir}/static/_next/static/"
   - If a "public/" directory exists, copy its contents into "${outDir}/static/"

4. Make sure the server.js can find the Next.js build output. The .next directory should be accessible from the project root.

IMPORTANT CONSTRAINTS:
- The server MUST work when run with: bun ${outDir}/server.js
- Use node:http (not Bun.serve) so it works the same way as the reference
- The server must handle errors gracefully and return 500 for unhandled exceptions
- Do NOT install any new packages. Use only what's already available.`;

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
