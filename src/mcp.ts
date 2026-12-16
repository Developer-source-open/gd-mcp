import { createMcpHandler } from "mcp-handler";
import { SERVER_INSTRUCTIONS, SERVER_NAME, SERVER_VERSION } from "./constants.js";
import { configureServer } from "./server.js";

export const handler = createMcpHandler(
  (server) => {
    configureServer(server);
  },
  {
    serverInfo: { name: SERVER_NAME, version: SERVER_VERSION },
    instructions: SERVER_INSTRUCTIONS
  }
);
