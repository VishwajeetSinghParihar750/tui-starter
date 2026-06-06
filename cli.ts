import { program } from "commander";
import { modelsCommand } from "./commands/models";
import { agentCommand } from "./commands/agent";
import { providerCommand } from "./commands/providers";
import { tuiCommand, runTUI } from "./TUI/tui";

const start = async () => {
  await Bun.write(
    "~/.local/state/opencode/model.json",
    JSON.stringify({
      openai: ["chatgpt4.0", "chatgpt5.0", "gpt-4o", "gpt-4o-mini", "o1-mini", "o1-preview", "o3-mini"],
      gemini: ["gemini-3.5-flash", "gemini-2.5-flash", "gemini-2.5-pro", "gemini-3-flash-preview", "gemini-3.1-pro-preview", "gemini-3.1-flash-lite"],
      claude: ["claude-sonnet-4-20250514", "claude-3-5-sonnet-latest", "claude-3-5-haiku-latest", "claude-3-opus-latest"],
      cohere: ["command-r", "command-r-plus", "command-r7b-12-2024"],
      mistral: ["mistral-large-latest", "codestral-latest", "mistral-small-latest"],
      groq: ["llama3-70b-8192", "llama3-8b-8192", "mixtral-8x7b-32768"],
      deepseek: ["deepseek-chat", "deepseek-coder"],
      openrouter: ["openrouter-model"],
      ollama: ["ollama-model"]
    }),
  );

  program
    .name("opencode")
    .description("Coding agent cli")
    .version("0.1.0")
    .addCommand(modelsCommand)
    .addCommand(agentCommand)
    .addCommand(providerCommand)
    .addCommand(tuiCommand);

  if (process.argv.length <= 2) {
    // Default to launching the interactive TUI if no subcommands are provided
    await runTUI();
  } else {
    await program.parseAsync();
  }
};

start();
