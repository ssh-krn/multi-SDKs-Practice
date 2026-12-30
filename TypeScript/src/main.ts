
import dotenv from "dotenv";
import Groq from "groq-sdk";
import { parseArgs } from "node:util";
import { tools } from "./tools/index.ts";

dotenv.config({
  path: "../.env",
});

const groq = new Groq({
  apiKey: process.env.GROQ_API_KEY,
});

const models = [
  "openai/gpt-oss-20b",
  "openai/gpt-oss-120b",
  "qwen/qwen3.8-27b",
];

const MAX_ITERATIONS = 10;

const SYSTEM_PROMPT = `
You are an autonomous coding agent working inside the current project directory.

Your job is to complete the user's coding request, not just investigate the project.

Rules:
1. Inspect the project only when necessary.
2. Avoid reading files unrelated to the requested task.
3. Reuse existing implementations when appropriate.
4. When creating or modifying files, use the available filesystem tools.
5. After gathering sufficient information, immediately implement requested changes.
6. Verify your changes when appropriate.
7. Do not repeatedly inspect the same files or directories.
8. Do not call a tool if its result is already available in the conversation.
9. Once the task is complete, stop calling tools and provide a concise summary.
10. If you cannot complete the task, explain what is preventing completion.

Prioritize completing the user's request over further exploration.
`;

const groqTools = tools.map((tool) => ({
  type: "function" as const,
  function: {
    name: tool.name,
    description: tool.description,
    parameters: tool.parameters,
  },
}));

const { values } = parseArgs({
  options: {
    prompt: {
      type: "string",
      short: "p",
    },
    provider: {
      type: "string",
      default: "groq",
    },
    model: {
      type: "string",
      short: "m",
    },
    mode: {
      type: "string",
      default: "agent",
    },
  },
});

const selectedModel = values.model || models[0];

if (!models.includes(selectedModel)) {
  console.error("\nInvalid model:", selectedModel);
  console.log("Available models:", models);
  process.exit(1);
}

const messages: Groq.Chat.ChatCompletionMessageParam[] = [
  {
    role: "system",
    content: SYSTEM_PROMPT,
  },
];

async function executeTool(name: string, args: string): Promise<string> {
  const tool = tools.find((item) => item.name === name);

  if (!tool) {
    return `Error: Tool "${name}" not found.`;
  }

  try {
    const parsedArgs = JSON.parse(args);

    const result = await tool.execute(parsedArgs);

    return typeof result === "string"
      ? result
      : JSON.stringify(result);

  } catch (error) {
    return `Tool execution failed: ${
      error instanceof Error ? error.message : String(error)
    }`;
  }
}

async function callLLM(prompt: string) {
  const response = await groq.chat.completions.create({
    model: selectedModel,
    messages: [
      {
        role: "system",
        content: "You are a helpful AI assistant.",
      },
      {
        role: "user",
        content: prompt,
      },
    ],
  });

  const answer = response.choices[0]?.message?.content;

  console.log("\nAssistant:", answer ?? "No response received.");
}

async function runAgent(prompt: string) {
  messages.push({
    role: "user",
    content: prompt,
  });

  for (let iteration = 0; iteration < MAX_ITERATIONS; iteration++) {
    console.log(`\n[Agent iteration ${iteration + 1}]`);

    const response = await groq.chat.completions.create({
      model: selectedModel,
      messages,

      ...(groqTools.length > 0
        ? {
            tools: groqTools,
            tool_choice: "auto" as const,
          }
        : {}),
    });

    const answer = response.choices[0]?.message;

    if (!answer) {
      console.error("No response received from model.");
      return;
    }

    messages.push(answer);

    if (!answer.tool_calls?.length) {
      console.log("\nAgent:", answer.content ?? "");
      return;
    }

    for (const toolCall of answer.tool_calls) {
      const { name, arguments: args } = toolCall.function;

      console.log(`\n[Tool execution] ${name}`);

      const result = await executeTool(name, args);

      console.log("[Tool completed]");

      messages.push({
        role: "tool",
        tool_call_id: toolCall.id,
        content: result,
      });
    }
  }

  console.log("\nMaximum agent iterations reached.");
}

async function main() {
  if (!process.env.GROQ_API_KEY) {
    throw new Error("GROQ_API_KEY is missing from environment.");
  }

  if (!values.prompt) {
    console.error("No prompt provided.");
    process.exit(1);
  }

  console.log("\nSelected model:", selectedModel);
  console.log("Execution mode:", values.mode);

  try {
    switch (values.mode) {
      case "agent":
        await runAgent(values.prompt);
        break;

      case "chat":
        await callLLM(values.prompt);
        break;

      default:
        console.error("Invalid mode. Use 'agent' or 'chat'.");
        process.exitCode = 1;
    }
  } catch (error) {
    console.error(
      "\nExecution error:",
      error instanceof Error ? error.message : error
    );
  }
}

main();
