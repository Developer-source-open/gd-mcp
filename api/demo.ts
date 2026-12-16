import type { IncomingMessage, ServerResponse } from "node:http";
import { handleDemoRequest } from "../src/demo.js";

export default function handler(req: IncomingMessage, res: ServerResponse): void {
  void handleDemoRequest(req, res);
}
