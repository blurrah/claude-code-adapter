import type { NextAdapter } from "next";

export type BuildCompleteContext = Parameters<
  NonNullable<NextAdapter["onBuildComplete"]>
>[0];

export interface ClaudeAdapterOptions {
  /** Output directory for the deployable build. Default: 'claude-dist' */
  outDir?: string;
  /** Port for the generated server. Default: 3000 */
  port?: number;
  /** Hostname for the generated server. Default: '0.0.0.0' */
  hostname?: string;
  /** Max attempts in the feedback loop. Default: 3 */
  maxAttempts?: number;
  /** Additional instructions appended to the default prompt. */
  prompt?: string;
  /** Completely replaces the default prompt. Use at your own risk. */
  promptOverride?: string;
}
