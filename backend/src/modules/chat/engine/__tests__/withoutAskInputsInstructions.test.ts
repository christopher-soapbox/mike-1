import { describe, expect, it } from "vitest";
import { withoutAskInputsInstructions } from "../streaming";
import { buildSystemPrompt } from "../prompts";

// Soapbox fork: a caller that sends allow_ask_inputs: false gets no ask_inputs
// tool, so no instruction may name it, or the model calls a tool it lacks.
describe("withoutAskInputsInstructions", () => {
  it("removes every line naming ask_inputs from the real system prompt and asks in plain text instead", () => {
    const prompt = buildSystemPrompt(true);
    expect(prompt).toContain("ask_inputs");
    const out = withoutAskInputsInstructions(prompt);
    expect(out).not.toContain("ask_inputs");
    expect(out).toContain("ask for it in plain text in your reply and stop there");
    const lines = out.split("\n");
    const rule = lines.findIndex((l) => l.includes("ask for it in plain text"));
    const core = lines.indexOf("CORE RULES:");
    expect(core).toBeGreaterThanOrEqual(0);
    expect(rule).toBeGreaterThan(core);
    expect(lines.slice(core + 1, rule + 1).every((l) => l.startsWith("- "))).toBe(true);
  });

  it("leaves a prompt that never names ask_inputs unchanged", () => {
    expect(withoutAskInputsInstructions("CORE RULES:\n- Be brief.")).toBe("CORE RULES:\n- Be brief.");
  });
});
