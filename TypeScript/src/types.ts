export type ToolSpec = {
  name: string;
  description: string;
  parameters: Record<string, unknown>;
};

export type Tool = ToolSpec & {
  execute(
    args: Record<string, unknown>
  ): Promise<string>;

  requiresConfirmation?: boolean;
  timeout?: number;
};