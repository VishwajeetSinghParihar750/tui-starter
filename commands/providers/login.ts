import { Command } from "commander";

export const loginCommand = new Command("login")
  .description("Lets user login into the provider (use it as default)")
  .option(
    "-p, --provider <providerName>",
    "Name of the provider (gemini, claude etc)",
    "",
  )
  .option("-a, --api_key <apiKey>", "Your api key", "")
  .action(async (options) => {
    try {
      console.log("logging into " + options.provider);
      let file = Bun.file("~/.local/state/opencode/apiKeys.json");

      let keys = await file.json();
      keys[options.provider] = options.api_key;

      Bun.write("~/.local/state/opencode/apiKeys.json", JSON.stringify(keys));
      console.log("keys are ", keys);
    } catch (error) {
      console.log(error);
    }
    //
  });
