import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";
import { log } from "../utils/logger.js";

let mcpClient: Client | null = null;

export async function getMcpClient(): Promise<Client> {
  if (mcpClient) {
    return mcpClient;
  }

  log.info("Initializing MCP Playwright client...");

  try {
    // Create stdio transport to spawn MCP Playwright server
    const chromiumPath = process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH || "/usr/bin/chromium";

    const transport = new StdioClientTransport({
      command: "npx",
      args: [
        "-y",
        "playwright-mcp@latest",
        "--browser",
        "chrome",
        "--executable-path",
        chromiumPath,
        "--headless",
      ],
    });

    // Create client with capabilities
    mcpClient = new Client(
      {
        name: "exodus-scraping-worker",
        version: "1.0.0",
      },
      {
        capabilities: {
          tools: {},
        },
      }
    );

    // Connect to the MCP server
    await mcpClient.connect(transport);

    log.success("MCP Playwright client connected");

    return mcpClient;
  } catch (error) {
    log.error("Failed to initialize MCP client", {
      error: (error as Error).message,
      stack: (error as Error).stack,
    });
    throw error;
  }
}

export async function listMcpTools() {
  try {
    const client = await getMcpClient();
    const response = await client.listTools();

    log.info("MCP tools listed", { count: response.tools.length });

    return response.tools.map((tool) => ({
      name: tool.name,
      description: tool.description,
      input_schema: tool.inputSchema,
    }));
  } catch (error) {
    log.error("Failed to list MCP tools", {
      error: (error as Error).message,
    });
    throw error;
  }
}

export async function callMcpTool(
  name: string,
  args: Record<string, unknown>
) {
  try {
    const client = await getMcpClient();

    log.info("Calling MCP tool", { name, args });

    const result = await client.callTool({
      name,
      arguments: args,
    });

    return result;
  } catch (error) {
    log.error("MCP tool call failed", {
      tool: name,
      error: (error as Error).message,
    });
    throw error;
  }
}
