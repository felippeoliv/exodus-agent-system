import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";
import { log } from "../utils/logger.js";
import { ChildProcess } from "child_process";

// NO SINGLETON! Create fresh instance for each scraping to avoid conflicts
export async function createMcpClient(): Promise<{ client: Client; transport: StdioClientTransport; process: ChildProcess }> {
  log.info("Creating new MCP Puppeteer client instance...");

  try {
    // Create stdio transport to spawn MCP Puppeteer server
    // Chrome browser is pre-installed in the Docker image
    const transport = new StdioClientTransport({
      command: "npx",
      args: [
        "-y",
        "@modelcontextprotocol/server-puppeteer@latest",
      ],
      env: {
        ...process.env,
        // Use the pre-installed Chrome from the Puppeteer Docker image
        // Chrome is at /home/pptruser/.cache/puppeteer
        PUPPETEER_SKIP_CHROMIUM_DOWNLOAD: "true",
        PUPPETEER_CACHE_DIR: "/home/pptruser/.cache/puppeteer",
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

    // Suppress expected "Not connected" errors from stderr during shutdown
    if (childProcess?.stderr) {
      childProcess.stderr.on("data", (data: Buffer) => {
        const errorText = data.toString();
        // Only log errors that aren't the expected shutdown race condition
        if (!errorText.includes("Not connected") && !errorText.includes("Error: Not connected")) {
          log.warn("MCP stderr", { error: errorText.substring(0, 500) });
        }
      });
    }

    log.success("MCP Puppeteer client connected", {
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

    // Step 1: Try to close browser gracefully via MCP
    // This prevents the "Not connected" race condition
    try {
      await client.callTool({
        name: "puppeteer_close",
        arguments: {},
      });
      log.info("Browser closed gracefully");

      // Give time for events to flush
      await new Promise((resolve) => setTimeout(resolve, 500));
    } catch (error) {
      // Browser might already be closed or tool might not exist
      // This is fine, we'll force kill anyway
      log.info("Browser close via MCP failed (expected if already closed)");
    }

    // Step 2: Close MCP client connection
    await client.close();
    log.info("MCP client connection closed");

    // Step 3: Force kill the process to ensure browser is terminated
    if (process && !process.killed) {
      log.info("Killing MCP process", { pid });
      process.kill("SIGKILL");
    }

    // Step 4: Wait for process to die
    await new Promise((resolve) => setTimeout(resolve, 500));

    log.success("MCP client and browser terminated", { pid });
  } catch (error) {
    // Suppress "Not connected" errors as they're expected during shutdown
    const errorMessage = (error as Error).message;
    if (!errorMessage.includes("Not connected")) {
      log.error("Failed to close MCP client", {
        error: errorMessage,
      });
    }
  }
}

// Note: listMcpTools and callMcpTool were removed
// Use createMcpClient() directly and call client.listTools() / client.callTool()
