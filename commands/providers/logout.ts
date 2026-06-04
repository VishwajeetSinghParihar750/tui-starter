import { Command } from "commander";

export const logoutCommand = new Command("logout")
  .description("Lets user logout from the provider")
  .option(
    "-p, --provider <providerName>",
    "Name of the provider (gemini, claude etc)",
    "",
  )
  .action(async (options) => {
    console.log("logging out for provider " + options.provider);
    console.log("logging into " + options.provider);
    let file = Bun.file("~/.local/state/opencode/apiKeys.json");

    let keys = await file.json();
    if (!keys) keys = {};
    delete keys[options.provider];

    Bun.write("~/.local/state/opencode/apiKeys.json", JSON.stringify(keys));
    console.log("keys are ", keys);
  });
