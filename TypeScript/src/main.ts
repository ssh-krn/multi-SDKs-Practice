import dotenv from "dotenv";
import Groq from "groq-sdk";
import { parseArgs } from "node:util";
import { tools } from "./tools/index.ts";

dotenv.config({
  path: "../.env"
});

const models = ["openai/gpt-oss-20b", "openai/gpt-oss-120b", "qwen/qwen3.8-27b"];

const SYSTEM_PROMPT = `

You are an autonomous coding agent working inside the current project directory.

Your job is to complete the user's coding request, not just investigate the project.

Rules:
1. Inspect the project only when necessary.
2. Avoid reading files unrelated to the requested task.
3. Reuse existing implementations when appropriate.
4. When creating or modifying files, use the available filesystem tools.
5. After gathering sufficient information, immediately implement the requested changes.
6. Verify your changes when appropriate.
7. Do not repeatedly inspect the same files or directories.
8. Do not call a tool if its result is already available in the conversation.
9. Once the task is complete, stop calling tools and provide a concise summary.
10. If you cannot complete the task, explain what is preventing completion.

You must prioritize completing the user's request over further exploration.

`

const groqTools = tools?.map((tool) => ({
  type: "function" as const,
  function: {
    name: tool.name,
    description: tool.description,
    parameters: tool.parameters,
  },
}));

const { values } = parseArgs({
  options: {
    prompt: { type: "string", short: "p" },
    provider: { type: "string", default: "groq" },
    model: { type: "string", short: "m" },
  },
});


const groq = new Groq({ apiKey: process.env.GROQ_API_KEY });

const messages: Groq.Chat.ChatCompletionMessageParam[] = [
  {
    role: "system",
    content: SYSTEM_PROMPT,
  },
];

async function chat() {

  console.log("Currently available models -\n")
  console.log(models)

  if (!values.prompt) {
    console.error("No prompt");
    process.exit(1);
  }

  while (true) {
    const input = values.prompt

    if (input.toLowerCase() === "exit") break;

    messages.push({
      role: "user",
      content: input,
    });

    try {
      const response = await groq.chat.completions.create({
        model: "openai/gpt-oss-20b",
        messages,
        ...(groqTools?.length
        ? {
            tools: groqTools,
            tool_choice: "auto" as const,
          }
        : {}),
      });

      const answer = response.choices[0]?.message;

      if (!answer) continue;

      console.log("\nAgent:", answer.content);

      messages.push(answer);
    } catch (error) {
      console.error("Error:", error);
    }
  }

}

chat();