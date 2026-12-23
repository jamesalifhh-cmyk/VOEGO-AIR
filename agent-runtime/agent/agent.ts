import { defineAgent } from "eve";
import { defineDynamic } from "eve/models";
import { anthropic } from "eve/models/anthropic";

export default defineAgent({
  model: defineDynamic(() =>
    process.env.VOEGO_AI_PROVIDER === "anthropic"
      ? anthropic()
      : "google/gemini-helium",
  ),
  reasoning: "medium",
});
