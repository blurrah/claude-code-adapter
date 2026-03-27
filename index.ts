import { createClaudeAdapter } from "./src/adapter.ts";

const claudeAdapter = createClaudeAdapter();

export default claudeAdapter;
export { createClaudeAdapter };
export type { ClaudeAdapterOptions } from "./src/types.ts";
