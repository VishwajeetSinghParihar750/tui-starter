import { Command } from "commander";
import agentLoop from "../agentLoop";

export const agentCommand = new Command("agent")
  .description("Runs the agent")
  .option("-p, --prompt <prompt>", "prompt", "")
  .action(async (options) => {
    console.log("User prompt is ..." + options.prompt);
    agentLoop(options.prompt ?? "");
  });
