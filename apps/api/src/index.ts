import { createServer } from "node:http";

import { app, initScheduledTasks } from "./app.js";
import { seedIfEmpty } from "./seed.js";
import { createSocketServer } from "./socket.js";

const port = Number(process.env.PORT ?? 4000);

async function bootstrap() {
  await seedIfEmpty();
  await initScheduledTasks();

  const server = createServer(app);
  createSocketServer(server);

  server.listen(port, () => {
    console.log(`Skyreti Community API running on http://localhost:${port}`);
  });
}

void bootstrap();
