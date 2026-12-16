import { McpServer } from "@modelcontextprotocol/server";
import { SERVER_INSTRUCTIONS, SERVER_NAME, SERVER_VERSION } from "./constants.js";
import { registerTools } from "./tools.js";

export function configureServer(server: McpServer): McpServer {
  registerTools(server);
  return server;
}

export function createServer(): McpServer {
  return configureServer(
    new McpServer(
      { name: SERVER_NAME, version: SERVER_VERSION },
      { instructions: SERVER_INSTRUCTIONS }
    )
  );
}
