import { Command } from "commander";
import chalk from "chalk";
import readline from "readline";
import { readdir, unlink, mkdir } from "fs/promises";
import agentLoop from "../agentLoop";

export const tuiCommand = new Command("tui")
  .description("Starts the interactive Terminal UI (TUI)")
  .action(async () => {
    await runTUI();
  });

async function selectMenu(title: string, choices: string[], defaultIndex = 0): Promise<number> {
  let currentIndex = defaultIndex;
  
  return new Promise((resolve) => {
    const render = () => {
      console.clear();
      console.log(chalk.bold.cyan("┌" + "─".repeat(50) + "┐"));
      console.log(chalk.bold.cyan("│" + " ".repeat(15) + "OPENCODE TUI - ACTIVE" + " ".repeat(14) + "│"));
      console.log(chalk.bold.cyan("└" + "─".repeat(50) + "┘"));
      console.log(chalk.bold.yellow(`\n💬 ${title}\n`));
      
      choices.forEach((choice, index) => {
        if (index === currentIndex) {
          console.log(chalk.bgCyan.black(`  ➔  ${choice}  `));
        } else {
          console.log(`     ${choice}`);
        }
      });
      console.log(chalk.dim("\n  [↑/↓ Arrow] Navigate  |  [Enter] Select  |  [Esc/Q] Go Back"));
    };

    const handleKey = (str: string, key: any) => {
      if (!key) return;
      if (key.name === "up" || key.name === "k") {
        currentIndex = (currentIndex - 1 + choices.length) % choices.length;
        render();
      } else if (key.name === "down" || key.name === "j") {
        currentIndex = (currentIndex + 1) % choices.length;
        render();
      } else if (key.name === "return") {
        cleanup();
        resolve(currentIndex);
      } else if (key.name === "escape" || key.name === "q") {
        cleanup();
        resolve(-1);
      } else if (key.ctrl && key.name === "c") {
        cleanup();
        process.exit(0);
      }
    };

    const cleanup = () => {
      process.stdin.removeListener("keypress", handleKey);
      if (process.stdin.isTTY) {
        process.stdin.setRawMode(false);
      }
    };

    if (process.stdin.isTTY) {
      process.stdin.setRawMode(true);
    }
    process.stdin.resume();
    readline.emitKeypressEvents(process.stdin);
    process.stdin.on("keypress", handleKey);
    render();
  });
}

async function textInput(query: string, defaultValue = ""): Promise<string> {
  const rl = readline.createInterface({
    input: process.stdin,
    output: process.stdout,
  });

  return new Promise((resolve) => {
    rl.question(chalk.bold.cyan(`${query}${defaultValue ? ` [${defaultValue}]` : ""}: `), (answer) => {
      rl.close();
      resolve(answer.trim() || defaultValue);
    });
  });
}

async function waitForKeyPress(msg = "Press any key to return..."): Promise<void> {
  console.log(chalk.dim(`\n${msg}`));
  return new Promise((resolve) => {
    const handleKey = () => {
      cleanup();
      resolve();
    };
    const cleanup = () => {
      process.stdin.removeListener("keypress", handleKey);
      if (process.stdin.isTTY) {
        process.stdin.setRawMode(false);
      }
    };
    if (process.stdin.isTTY) {
      process.stdin.setRawMode(true);
    }
    process.stdin.resume();
    readline.emitKeypressEvents(process.stdin);
    process.stdin.once("keypress", handleKey);
  });
}

async function getActiveModel(): Promise<string> {
  let defaultModelFile = Bun.file("~/.local/state/opencode/defaultAgent.json");
  try {
    const model = await defaultModelFile.json();
    return model || "gemini-3.5-flash";
  } catch (e) {
    return "gemini-3.5-flash";
  }
}

async function getApiKeys(): Promise<any> {
  let apiKeysFile = Bun.file("~/.local/state/opencode/apiKeys.json");
  try {
    return await apiKeysFile.json();
  } catch (e) {
    return {};
  }
}

async function getModels(): Promise<any> {
  let modelsFile = Bun.file("~/.local/state/opencode/model.json");
  try {
    return await modelsFile.json();
  } catch (e) {
    return {};
  }
}

function formatDate(timestamp: number): string {
  const d = new Date(timestamp);
  return `${d.toLocaleDateString()} ${d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}`;
}

function formatMessageContent(msg: any): string {
  if (msg.parts) {
    return msg.parts.map((p: any) => p.text || (p.functionResponse ? `[Tool Response: ${p.functionResponse.name}]` : "")).join("\n");
  }
  if (typeof msg.content === "string") {
    return msg.content;
  }
  if (Array.isArray(msg.content)) {
    return msg.content.map((block: any) => {
      if (block.text) return block.text;
      if (block.type === "tool_use") return `[Tool Use: ${block.name}]`;
      if (block.type === "tool_result") return `[Tool Result]`;
      return "";
    }).join("\n");
  }
  return JSON.stringify(msg.content || "");
}

function displayChatLogs(chat: any) {
  console.clear();
  console.log(chalk.bold.cyan(`┌${"─".repeat(60)}┐`));
  console.log(chalk.bold.cyan(`│ Title: ${chat.title.padEnd(52)} │`));
  console.log(chalk.bold.cyan(`│ Model: ${chat.model.padEnd(52)} │`));
  console.log(chalk.bold.cyan(`│ Date:  ${formatDate(chat.timestamp).padEnd(52)} │`));
  console.log(chalk.bold.cyan(`└${"─".repeat(60)}┘\n`));

  const messages = chat.messages || [];
  messages.forEach((msg: any) => {
    let role = (msg.role || "unknown").toLowerCase();
    let displayRole = role.toUpperCase();
    let content = formatMessageContent(msg);

    if (role === "user") {
      console.log(chalk.bold.green(`👤 [${displayRole}]`));
      console.log(chalk.green(content));
    } else if (role === "assistant" || role === "model") {
      console.log(chalk.bold.blue(`🤖 [AGENT]`));
      console.log(chalk.blue(content));
    } else if (role === "system") {
      console.log(chalk.bold.gray(`⚙️ [${displayRole}]`));
      console.log(chalk.gray(content));
    } else {
      console.log(chalk.bold.yellow(`🔧 [${displayRole}]`));
      console.log(chalk.yellow(content));
    }
    console.log(chalk.dim("─".repeat(40)));
  });
}

export async function runTUI() {
  try {
    await mkdir("./~/.local/state/opencode/history", { recursive: true });
  } catch (e) {}

  while (true) {
    const activeModel = await getActiveModel();
    const menuTitle = `Main Menu (Active Model: ${chalk.bold.green(activeModel)})`;
    const choices = [
      "💬 Start New Conversation",
      "📜 Conversation History",
      "🤖 Select Default Model",
      "🔑 Provider Settings (Login / Logout)",
      "📋 List Supported Models",
      "❌ Exit TUI"
    ];

    const sel = await selectMenu(menuTitle, choices);
    if (sel === 0) {
      // Start New Conversation
      console.clear();
      console.log(chalk.bold.cyan("--- Start New Conversation ---"));
      console.log(chalk.dim("Type your prompt to start, or press [Enter] for interactive mode.\n"));
      const prompt = await textInput("Your prompt");
      
      const historyId = `chat_${Date.now()}`;
      const historyFile = `./~/.local/state/opencode/history/${historyId}.json`;
      
      console.log(chalk.yellow("\nStarting conversation loop (type 'exit' or 'quit' to exit)..."));
      await agentLoop(prompt, {
        historyFile,
        title: prompt ? prompt.substring(0, 50) : "New Chat",
        timestamp: Date.now()
      });
      await waitForKeyPress("Conversation finished. Press any key to return to menu...");
      
    } else if (sel === 1) {
      // Conversation History
      await handleHistoryMenu();
    } else if (sel === 2) {
      // Select Default Model
      await handleSelectModelMenu();
    } else if (sel === 3) {
      // Provider Settings
      await handleProviderSettings();
    } else if (sel === 4) {
      // List Supported Models
      await handleListModels();
    } else {
      // Exit
      console.clear();
      console.log(chalk.bold.cyan("Goodbye! Thank you for using Opencode."));
      break;
    }
  }
}

async function handleHistoryMenu() {
  while (true) {
    let files: string[] = [];
    try {
      files = await readdir("./~/.local/state/opencode/history");
    } catch (e) {}

    const chatFiles = files.filter(f => f.startsWith("chat_") && f.endsWith(".json"));
    const chats: any[] = [];
    for (const f of chatFiles) {
      try {
        const fileContent = await Bun.file(`./~/.local/state/opencode/history/${f}`).json();
        chats.push({
          id: f.replace(".json", ""),
          file: `./~/.local/state/opencode/history/${f}`,
          ...fileContent
        });
      } catch (e) {}
    }

    // Sort by timestamp descending
    chats.sort((a, b) => (b.timestamp || 0) - (a.timestamp || 0));

    if (chats.length === 0) {
      console.clear();
      console.log(chalk.bold.cyan("--- Conversation History ---"));
      console.log(chalk.yellow("\nNo history found. Start a conversation to see history here!"));
      await waitForKeyPress();
      return;
    }

    const choices = chats.map(c => `[${formatDate(c.timestamp || 0)}] ${c.title} (${chalk.dim(c.model)})`);
    choices.push("↩️  Back to Main Menu");

    const sel = await selectMenu("Select a Conversation History", choices);
    if (sel === -1 || sel === choices.length - 1) {
      return;
    }

    const chosenChat = chats[sel];
    await handleSingleChatOptions(chosenChat);
  }
}

async function handleSingleChatOptions(chat: any) {
  while (true) {
    const choices = [
      "💬 Resume Conversation",
      "👁️  View Chat Logs",
      "🗑️  Delete Conversation",
      "↩️  Back to History List"
    ];

    const sel = await selectMenu(`Chat: "${chat.title}"`, choices);
    if (sel === -1 || sel === 3) {
      return;
    }

    if (sel === 0) {
      // Resume Conversation
      console.clear();
      console.log(chalk.bold.cyan(`--- Resuming Conversation: "${chat.title}" ---`));
      console.log(chalk.dim("Press Enter to prompt agent, or type 'exit' or 'quit' to leave.\n"));
      
      await agentLoop("", {
        historyFile: chat.file,
        initialMessages: chat.messages,
        title: chat.title,
        timestamp: chat.timestamp
      });
      await waitForKeyPress("Conversation finished. Press any key to return...");
      return; // return back to list so we can see updated timestamp
    } else if (sel === 1) {
      // View Chat Logs
      displayChatLogs(chat);
      await waitForKeyPress();
    } else if (sel === 2) {
      // Delete Conversation
      const confirmChoices = ["Yes, Delete", "No, Keep"];
      const confirmSel = await selectMenu(`Are you sure you want to delete "${chat.title}"?`, confirmChoices);
      if (confirmSel === 0) {
        try {
          await unlink(chat.file);
          console.log(chalk.green("\nDeleted successfully."));
          await waitForKeyPress();
        } catch (e) {
          console.error(chalk.red("\nFailed to delete file:", e));
          await waitForKeyPress();
        }
        return;
      }
    }
  }
}

async function handleSelectModelMenu() {
  const modelsData = await getModels();
  const providers = Object.keys(modelsData);
  if (providers.length === 0) {
    console.clear();
    console.log(chalk.bold.cyan("--- Select Default Model ---"));
    console.log(chalk.yellow("\nNo providers/models found in model.json. Please run CLI start logic."));
    await waitForKeyPress();
    return;
  }

  const providerChoices = [...providers, "↩️  Back to Main Menu"];
  const selProviderIdx = await selectMenu("Select Model Provider", providerChoices);
  if (selProviderIdx === -1 || selProviderIdx === providerChoices.length - 1) {
    return;
  }

  const chosenProvider = providers[selProviderIdx];
  const providerModels = modelsData[chosenProvider] as string[];

  const modelChoices = [...providerModels, "↩️  Back to Providers"];
  const selModelIdx = await selectMenu(`Select ${chosenProvider} Model`, modelChoices);
  if (selModelIdx === -1 || selModelIdx === modelChoices.length - 1) {
    return;
  }

  const chosenModel = providerModels[selModelIdx];
  await Bun.write("~/.local/state/opencode/defaultAgent.json", JSON.stringify(chosenModel));
  
  console.clear();
  console.log(chalk.bold.cyan("--- Default Model Updated ---"));
  console.log(chalk.green(`\nSuccessfully set ${chalk.bold(chosenModel)} as your default model!`));
  await waitForKeyPress();
}

async function handleProviderSettings() {
  while (true) {
    const apiKeys = await getApiKeys();
    const modelsData = await getModels();
    const providers = Object.keys(modelsData);

    const choices = providers.map(p => {
      const loggedIn = apiKeys[p] ? chalk.green("Logged In 🟢") : chalk.red("Logged Out 🔴");
      return `${p.padEnd(12)} - [${loggedIn}]`;
    });
    choices.push("↩️  Back to Main Menu");

    const sel = await selectMenu("Provider Settings (API Keys)", choices);
    if (sel === -1 || sel === choices.length - 1) {
      return;
    }

    const provider = providers[sel];
    await handleSingleProviderSettings(provider);
  }
}

async function handleSingleProviderSettings(provider: string) {
  while (true) {
    const apiKeys = await getApiKeys();
    const currentKey = apiKeys[provider] ? "••••••••••••" + apiKeys[provider].slice(-4) : "None";

    const choices = [
      "🔑 Set/Update API Key (Login)",
      "🗑️  Clear API Key (Logout)",
      "↩️  Back to Provider List"
    ];

    const sel = await selectMenu(`Provider: ${provider.toUpperCase()} (Current Key: ${currentKey})`, choices);
    if (sel === -1 || sel === 2) {
      return;
    }

    if (sel === 0) {
      // Set API Key
      console.clear();
      console.log(chalk.bold.cyan(`--- Set API Key for ${provider.toUpperCase()} ---`));
      const key = await textInput("Enter your API Key");
      if (key) {
        apiKeys[provider] = key;
        await Bun.write("~/.local/state/opencode/apiKeys.json", JSON.stringify(apiKeys));
        console.log(chalk.green("\nAPI key saved successfully!"));
      } else {
        console.log(chalk.yellow("\nNo key entered. Key was not updated."));
      }
      await waitForKeyPress();
    } else if (sel === 1) {
      // Clear API key
      delete apiKeys[provider];
      await Bun.write("~/.local/state/opencode/apiKeys.json", JSON.stringify(apiKeys));
      console.log(chalk.green(`\nAPI key for ${provider.toUpperCase()} cleared successfully (logged out).`));
      await waitForKeyPress();
    }
  }
}

async function handleListModels() {
  const modelsData = await getModels();
  console.clear();
  console.log(chalk.bold.cyan("┌" + "─".repeat(50) + "┐"));
  console.log(chalk.bold.cyan("│" + " ".repeat(15) + "SUPPORTED MODELS LIST" + " ".repeat(14) + "│"));
  console.log(chalk.bold.cyan("└" + "─".repeat(50) + "┘\n"));

  Object.entries(modelsData).forEach(([provider, models]) => {
    console.log(chalk.bold.yellow(`🚀 ${provider.toUpperCase()}`));
    (models as string[]).forEach(model => {
      console.log(`  • ${model}`);
    });
    console.log();
  });

  await waitForKeyPress();
}
