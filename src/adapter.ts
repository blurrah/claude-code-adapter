import { existsSync } from "node:fs";
import { writeFile, unlink } from "node:fs/promises";
import { spawn } from "node:child_process";
import path from "node:path";
import type { NextAdapter } from "next";
import type { ClaudeAdapterOptions, BuildCompleteContext } from "./types.ts";
import { buildPrompt, buildRetryPrompt } from "./prompt.ts";

function resolveOutDir(projectDir: string, configuredOutDir: string): string {
  if (path.isAbsolute(configuredOutDir)) {
    return configuredOutDir;
  }
  return path.join(projectDir, configuredOutDir);
}

function summarizeOutputs(outputs: BuildCompleteContext["outputs"]): unknown {
  const summary: Record<string, unknown> = {};

  for (const [key, value] of Object.entries(outputs)) {
    if (Array.isArray(value)) {
      summary[key] = value.map((item: any) => {
        if (typeof item === "string") return item;
        if (item && typeof item === "object") {
          return {
            path: item.path ?? item.pathname ?? item.name,
            type: item.type ?? item.kind,
            ...item,
          };
        }
        return item;
      });
    } else {
      summary[key] = value;
    }
  }

  return summary;
}

async function writeBuildContext(ctx: BuildCompleteContext): Promise<string> {
  const contextPath = path.join(
    ctx.projectDir,
    `.claude-adapter-context-${Date.now()}.json`
  );

  const context = {
    buildId: ctx.buildId,
    nextVersion: ctx.nextVersion,
    projectDir: ctx.projectDir,
    distDir: ctx.distDir,
    repoRoot: ctx.repoRoot,
    config: (() => {
      try {
        return JSON.parse(JSON.stringify(ctx.config));
      } catch {
        return {};
      }
    })(),
    outputs: summarizeOutputs(ctx.outputs),
  };

  await writeFile(contextPath, JSON.stringify(context, null, 2));
  return contextPath;
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function runClaude(prompt: string, cwd: string): Promise<void> {
  return new Promise((resolve, reject) => {
    const proc = spawn("claude", ["-p", "--verbose", "--allowedTools", "Edit,Write,Bash", prompt], {
      cwd,
      stdio: "inherit",
      env: { ...process.env },
    });

    proc.on("close", (code) => {
      if (code !== 0) {
        reject(
          new Error(
            `Claude Code exited with code ${code}. The AI could not figure out how to deploy your app.`
          )
        );
      } else {
        resolve();
      }
    });

    proc.on("error", (err) => {
      reject(
        new Error(`Failed to spawn Claude Code: ${err.message}`)
      );
    });
  });
}

async function smokeTest(
  outDir: string,
  port: number
): Promise<{ ok: true } | { ok: false; error: string }> {
  const testPort = 10000 + Math.floor(Math.random() * 50000);
  const serverPath = path.join(outDir, "server.js");

  const stderrChunks: string[] = [];

  const proc = spawn("node", [serverPath], {
    env: { ...process.env, PORT: String(testPort) },
    stdio: ["ignore", "ignore", "pipe"],
  });

  proc.stderr.on("data", (chunk: Buffer) => {
    stderrChunks.push(chunk.toString());
  });

  const exited = new Promise<number | null>((resolve) => {
    proc.on("close", (code) => resolve(code));
  });

  // Wait for the server to be ready (poll for up to 15 seconds)
  const startTime = Date.now();
  const timeout = 15_000;

  while (Date.now() - startTime < timeout) {
    // Check if process already exited (crashed)
    if (proc.exitCode !== null) {
      await exited;
      return {
        ok: false,
        error: `Server crashed on startup. stderr:\n${stderrChunks.join("")}`,
      };
    }

    try {
      const res = await fetch(`http://localhost:${testPort}/`);
      const status = res.status;
      const body = await res.text().catch(() => "");

      proc.kill();
      await exited;

      if (status >= 200 && status < 400) {
        return { ok: true };
      }

      return {
        ok: false,
        error: `Server responded with status ${status}. Body: ${body.slice(0, 500)}`,
      };
    } catch {
      await sleep(500);
    }
  }

  // Timed out
  proc.kill();
  await exited;

  return {
    ok: false,
    error: `Server did not respond to GET / within ${timeout / 1000} seconds. stderr:\n${stderrChunks.join("")}`,
  };
}

export function createClaudeAdapter(
  options: ClaudeAdapterOptions = {}
): NextAdapter {
  return {
    name: "claude",

    async onBuildComplete(ctx) {
      const outDirRel = options.outDir ?? "claude-dist";
      const outDir = resolveOutDir(ctx.projectDir, outDirRel);
      const maxAttempts = options.maxAttempts ?? 3;

      // Write build context for Claude to read
      const contextPath = await writeBuildContext(ctx);
      let lastError = "";

      try {
        for (let attempt = 1; attempt <= maxAttempts; attempt++) {
          const label =
            attempt === 1
              ? "Summoning Claude Code to figure out deployment..."
              : `Attempt ${attempt}/${maxAttempts}: Asking Claude Code to fix its mistakes...`;

          console.log(`\n  \x1b[36m🤖 ${label}\x1b[0m\n`);

          // Build prompt
          const prompt =
            attempt === 1
              ? buildPrompt(ctx, contextPath, outDirRel, options)
              : buildRetryPrompt(outDirRel, lastError, attempt, maxAttempts);

          // Run Claude Code
          await runClaude(prompt, ctx.projectDir);

          // Check server.js exists
          const serverPath = path.join(outDir, "server.js");
          if (!existsSync(serverPath)) {
            lastError =
              "You didn't create a server.js file. That's literally the one thing I asked for.";
            console.log(`\n  \x1b[31m❌ ${lastError}\x1b[0m\n`);
            continue;
          }

          // Smoke test
          console.log(
            "\n  \x1b[33m🧪 Smoke testing the generated server...\x1b[0m\n"
          );
          const result = await smokeTest(outDir, options.port ?? 3000);

          if (result.ok) {
            console.log(
              `\n  \x1b[32m✅ It works! Claude figured it out on attempt ${attempt}/${maxAttempts}.\x1b[0m`
            );
            console.log(
              `  \x1b[32m   Output in ${outDirRel}/\x1b[0m`
            );
            console.log(
              `  \x1b[32m   Run with: node ${outDirRel}/server.js\x1b[0m\n`
            );
            return;
          }

          lastError = result.error;
          console.log(
            `\n  \x1b[31m❌ Attempt ${attempt} failed: ${lastError}\x1b[0m\n`
          );
        }

        throw new Error(
          `Claude Code failed after ${maxAttempts} attempts. Last error: ${lastError}`
        );
      } finally {
        // Clean up the context file
        try {
          await unlink(contextPath);
        } catch {}
      }
    },
  };
}
