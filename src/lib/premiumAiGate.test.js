import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";

const read = (path) => readFileSync(path, "utf8");
const sources = (dir) =>
  readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const path = `${dir}/${entry.name}`;
    if (entry.isDirectory()) return sources(path);
    return /\.(jsx?|tsx?)$/.test(entry.name) && !entry.name.includes(".test.") ? [path] : [];
  });

test("the browser never calls the AI model directly", () => {
  assert.deepEqual(sources("src").filter((p) => read(p).includes("InvokeLLM(")), []);
});

test("every server function that uses AI checks Premium", () => {
  for (const name of readdirSync("base44/functions")) {
    const code = read(`base44/functions/${name}/entry.ts`);
    if (code.includes("InvokeLLM(")) assert.match(code, /has_premium/, name);
  }
});

test("every task the browser asks for exists on the server", () => {
  const server = read("base44/functions/premiumAi/entry.ts");
  const asked = sources("src").flatMap((p) => [...read(p).matchAll(/runPremiumAi\("(\w+)"/g)].map((m) => m[1]));
  assert.equal(asked.length, 4); // Smart Wash, the old Home tools and onboarding were retired
  for (const task of asked) assert.match(server, new RegExp(`^  ${task}: `, "m"), task);
});
