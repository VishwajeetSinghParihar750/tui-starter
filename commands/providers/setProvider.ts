import { Command } from "commander";

export const setAgentCommand = new Command("setAgent")
  .description("Lets user set the default provider")
  .option(
    "-p, --agent <agentName>",
    "Name of the agent (exa : gemini-3.5-flash)",
    "",
  )
  .action(async (options) => {
    try {
      let agent = "";
      const file = Bun.file("~/.local/state/opencode/model.json");
      let content = await file.json();

      Object.values(content).forEach((m) => {
        (m as string[]).forEach((element) => {
          if ((element as string) == (options.agent as string).toLowerCase()) {
            agent = element;
          }
        });
      });
      if (agent.length > 0) {
        await Bun.write(
          "~/.local/state/opencode/defaultAgent.json",
          JSON.stringify(agent),
        );
      }

      console.log("default agent is :", agent);
    } catch (error) {
      console.log(error);
    }
  });
