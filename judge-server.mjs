// Test process only. No clock controls or test endpoints are installed in server.js.
import { once } from "node:events";
if (!process.send) throw Error("Launch through npm run test:judge");
process.env.NODE_ENV = "test";
process.env.DB_PATH = ":memory:";
delete process.env.GEMINI_API_KEY;
delete process.env.GNANI_API_KEY;
const { app } = await import("./server.js");
const server = app.listen(0, "127.0.0.1");
await once(server, "listening");
process.on("message", (timestamp) => {
  Date.now = () => timestamp;
  process.send("clock updated");
});
process.on("disconnect", () => {
  server.close();
  server.closeAllConnections();
});
process.send(server.address().port);
