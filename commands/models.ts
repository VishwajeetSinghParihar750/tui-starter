import { Command } from "commander";

export const modelsCommand = new Command("models")
  .description("Returns all the supported models")
  .option("-m, --model <modelName>", "name of the model", "all")
  .action(async (options) => {
    console.log("Listing models...");

    try {
      const file = Bun.file("~/.local/state/opencode/model.json");
      let content = await file.json();

      if (options.model == "all") {
        console.log(content);
      } else {
        Object.values(content).forEach((m) => {
          (m as string[]).forEach((element) => {
            if (
              (element as string).includes(
                (options.model as string).toLowerCase(),
              )
            )
              console.log(element as string);
          });
        });
      }
    } catch (error) {
      console.log(error);
    }
  });
