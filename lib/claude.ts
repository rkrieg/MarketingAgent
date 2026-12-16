import Anthropic from "@anthropic-ai/sdk";

export function getClaude() {
  const apiKey = process.env.ANTHROPIC_API_KEY?.trim();
  if (!apiKey) {
    throw new Error("ANTHROPIC_API_KEY is not set");
  }

  return new Anthropic({ apiKey });
}

export function claudeModel() {
  const model = process.env.ANTHROPIC_MODEL?.trim();
  if (!model) {
    throw new Error("ANTHROPIC_MODEL is not set");
  }

  return model;
}
