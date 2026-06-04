import { program } from "commander";
import { modelsCommand } from "./commands/models";
import { agentCommand } from "./commands/agent";
import { providerCommand } from "./commands/providers";

const start = async () => {

  await Bun.write(
    "~/.local/state/opencode/model.json",
    JSON.stringify({
      openai: ["chatgpt4.0", "chatgpt5.0"],
      gemini: ["gemini-3.5-flash"],
    }),
  );
  program
    .name("opencode")
    .description("Coding agent cli")
    .version("0.1.0")
    .addCommand(modelsCommand)
    .addCommand(agentCommand)
    .addCommand(providerCommand);

  program.parseAsync();
};

start();
