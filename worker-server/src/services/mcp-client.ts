import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";
import { log } from "../utils/logger.js";
import { ChildProcess } from "child_process";

// NO SINGLETON! Create fresh instance for each scraping to avoid conflicts
export async function createMcpClient(): Promise<{ client: Client; transport: StdioClientTransport; process: ChildProcess }> {
  log.info("Creating new MCP Playwright client instance...");

  try {
    // Create stdio transport to spawn MCP Playwright server
    // Playwright browsers are pre-installed during Docker build
    const transport = new StdioClientTransport({
      command: "npx",
      args: [
        "-y",
        "@playwright/mcp@latest",
        "--headless",
      ],
      env: {
        ...process.env,
        // Ensure Playwright uses the pre-installed browsers
        PLAYWRIGHT_BROWSERS_PATH: process.env.PLAYWRIGHT_BROWSERS_PATH || "/ms-playwright",
      },
    });

    // Create client with capabilities
    const client = new Client(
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
    await client.connect(transport);

    // Get the child process reference for cleanup
    const childProcess = (transport as any)._process as ChildProcess;

    log.success("MCP Playwright client connected", {
      pid: childProcess?.pid,
    });

    return { client, transport, process: childProcess };
  } catch (error) {
    log.error("Failed to initialize MCP client", {
      error: (error as Error).message,
      stack: (error as Error).stack,
    });
    throw error;
  }
}

export async function closeMcpClient(
  client: Client,
  transport: StdioClientTransport,
  process: ChildProcess
): Promise<void> {
  try {
    const pid = process?.pid;

    // Close client gracefully first
    await client.close();

    // Force kill the process to ensure browser is terminated
    if (process && !process.killed) {
      log.info("Killing MCP process", { pid });
      process.kill("SIGKILL");
    }

    // Wait a bit for process to die
    await new Promise((resolve) => setTimeout(resolve, 1000));

    log.success("MCP client and browser terminated", { pid });
  } catch (error) {
    log.error("Failed to close MCP client", {
      error: (error as Error).message,
    });
  }
}

// Note: listMcpTools and callMcpTool were removed
// Use createMcpClient() directly and call client.listTools() / client.callTool()
