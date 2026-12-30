import { httpServerHandler } from 'cloudflare:node';
import { createApp } from './app';
import { runWithCfContext, CfWorkerEnv } from './config/cfContext';

const app = createApp();
const INTERNAL_PORT = 8787;

// Bridge Express app to Cloudflare Workers Fetch Handler via cloudflare:node
app.listen(INTERNAL_PORT);
const nodeHandler = httpServerHandler({ port: INTERNAL_PORT });

export default {
  async fetch(request: Request, env: CfWorkerEnv, ctx: ExecutionContext): Promise<Response> {
    const url = new URL(request.url);

    // Static Assets fallback bila non-/api/* sampai ke Worker
    if (!url.pathname.startsWith('/api') && env.ASSETS) {
      return env.ASSETS.fetch(request as never) as unknown as Promise<Response>;
    }

    return runWithCfContext(env, () => {
      return nodeHandler.fetch!(request as never, env as never, ctx) as unknown as Promise<Response>;
    });
  },
} satisfies ExportedHandler<CfWorkerEnv>;
