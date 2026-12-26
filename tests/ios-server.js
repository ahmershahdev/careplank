import { createApp } from "../src/server.js";

const app = createApp({ host: "127.0.0.1", port: 4310, demo: true, database: ":memory:" });

// Drop only the marked WebKit navigation, including automatic network retries.
app.server.prependListener("request", (req) => {
  if (req.method === "GET" && req.url === "/app/overview" &&
      req.headers["x-careplank-test"] === "disconnect") {
    req.socket.destroy();
  }
});
app.server.listen(app.port, app.host);
