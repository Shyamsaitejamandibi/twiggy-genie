/**
 * Runs Genie end to end and scores it.
 *   pnpm eval                         all 40 intents plus our extra cases
 *   pnpm eval --only 1,5,hinglish     some of them (doesn't touch the README)
 *   pnpm eval --base https://...      against a deployed server (default http://localhost:3000)
 *   pnpm eval --repeat 2              every case twice, to show how much results vary
 *   pnpm eval --rpm 4                 one case at a time, for keys with a rate limit
 */
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { parseArgs } from "node:util";
import { converse } from "../evals/run";
import { EXTRAS, fromIntent, violations, type Case, type Intent, type Result } from "../evals/score";
import { throttle } from "../evals/throttle";
import { GENIE_MODEL } from "../lib/genie/agent";

const { values: options } = parseArgs({
  options: {
    base: { type: "string", default: "http://localhost:3000" },
    only: { type: "string" },
    parallel: { type: "string", default: "10" },
    repeat: { type: "string", default: "1" },
    rpm: { type: "string" },
    out: { type: "string", default: "evals/results.json" },
  },
});
// Waiting can only be subtracted from latency if nothing else runs at the same time.
const parallel = options.rpm ? 1 : Number(options.parallel);
if (options.rpm) throttle(Number(options.rpm));
const intents = (JSON.parse(readFileSync("data/intents.json", "utf8")) as Intent[]).map(fromIntent);
const only = options.only?.split(",");
const cases = [...intents, ...EXTRAS].filter((c) => !only || only.includes(c.id));

async function run(c: Case): Promise<Result> {
  try {
    const conversation = await converse(options.base, c.profile, c.next);
    return { id: c.id, text: c.text, failures: c.judge(conversation.turns), violations: violations(c.profile, conversation.turns), conversation };
  } catch (error) {
    // A crash counts as a failed task, not as a missing row.
    return { id: c.id, text: c.text, failures: [`crashed: ${error instanceof Error ? error.message : error}`], violations: [], conversation: null };
  }
}

const queue = Array.from({ length: Number(options.repeat) }, () => cases).flat();
const results: Result[] = [];
await Promise.all(
  Array.from({ length: parallel }, async () => {
    for (let c = queue.shift(); c; c = queue.shift()) {
      const result = await run(c);
      results.push(result);
      const bad = [...result.failures, ...result.violations.map((v) => `VIOLATION ${v}`)];
      console.log(`${bad.length ? "FAIL" : "ok  "} ${result.id.padEnd(21)} ${result.text.slice(0, 60)}${bad.length ? `\n       ${bad.join("; ")}` : ""}`);
      if (bad.length || only) for (const t of result.conversation?.turns ?? []) {
        console.log(`       > ${t.user}\n         [${t.tools.map((x) => x.name + (x.error ? "!" : "")).join(" ")}] ${t.reply.replaceAll("\n", " ")}`);
      }
    }
  }),
);
results.sort((a, b) => cases.findIndex((c) => c.id === a.id) - cases.findIndex((c) => c.id === b.id));

const mean = (xs: number[]) => xs.reduce((a, b) => a + b, 0) / (xs.length || 1);
const percentile = (xs: number[], p: number) => [...xs].sort((a, b) => a - b)[Math.min(xs.length - 1, Math.floor(xs.length * p))] ?? 0;

function row(label: string, group: Result[]): string {
  const done = group.flatMap((r) => (r.conversation ? [r.conversation] : []));
  const seconds = done.flatMap((c) => c.turns.map((t) => t.seconds));
  const passed = group.filter((r) => !r.failures.length && !r.violations.length).length;
  return `| ${[
    label,
    `${passed} of ${group.length} (${Math.round((100 * passed) / group.length)}%)`,
    group.reduce((n, r) => n + r.violations.length, 0),
    mean(done.map((c) => c.turns.reduce((n, t) => n + t.tools.length, 0))).toFixed(1),
    `${percentile(seconds, 0.5).toFixed(1)} s / ${percentile(seconds, 0.9).toFixed(1)} s`,
    `$${mean(done.map((c) => c.costUsd)).toFixed(4)}`,
  ].join(" | ")} |`;
}

const provided = results.filter((r) => /^\d+$/.test(r.id));
const extras = results.filter((r) => !/^\d+$/.test(r.id));
const failed = results.filter((r) => r.failures.length || r.violations.length);
const report = [
  `Model \`${GENIE_MODEL}\`, run on ${new Date().toLocaleDateString("en-CA")}. Every case ran ${options.repeat === "1" ? "once" : `${options.repeat} times`}.`,
  "",
  "| Cases | Task success | Constraint violations | Tool calls per task | Latency per turn, median / p90 | Cost per task |",
  "| --- | --- | --- | --- | --- | --- |",
  ...(provided.length ? [row("Provided intents", provided)] : []),
  ...(extras.length ? [row("Our extra cases", extras)] : []),
  "",
  failed.length
    ? `Failures: ${failed.map((r) => `\`${r.id}\` (${[...r.failures, ...r.violations].join("; ")})`).join(", ")}.`
    : "No failures in this run.",
].join("\n");
console.log(`\n${report}\n\nTotal cost: $${results.reduce((n, r) => n + (r.conversation?.costUsd ?? 0), 0).toFixed(3)}`);

if (!only) {
  writeFileSync(options.out, JSON.stringify({ model: GENIE_MODEL, at: new Date().toISOString(), results }, null, 1));
  if (existsSync("README.md")) {
    const readme = readFileSync("README.md", "utf8");
    writeFileSync("README.md", readme.replace(/(<!-- eval:start -->)[\s\S]*(<!-- eval:end -->)/, (_, a, b) => `${a}\n${report}\n${b}`));
  }
}
process.exit(results.some((r) => r.violations.length) ? 1 : 0);
