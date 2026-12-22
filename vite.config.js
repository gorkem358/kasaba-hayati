import { defineConfig } from 'vite';
import { attachGameServer } from './server/game-server.js';

function gameServer() {
  let instance = null;
  const attach = (server) => {
    if (!server.httpServer) return;
    instance?.close();
    instance = attachGameServer(server.httpServer);
  };
  return {
    name: 'kasaba-game-server',
    configureServer: attach,
    configurePreviewServer: attach,
  };
}

export default defineConfig({
  server: { host: true, watch: { ignored: ['**/server/data/**', '**/dist/**'], usePolling: true, interval: 300 } },
  preview: { host: true },
  plugins: [gameServer()],
});
