import type { NestExpressApplication } from '@nestjs/platform-express';
import helmet from 'helmet';
import { ENV, Env } from './config/env';

/** Shared by main.ts and the tests, so tests run the same app setup as production. */
export function configureApp(app: NestExpressApplication): Env {
  const env = app.get<Env>(ENV);
  app.set('trust proxy', env.TRUST_PROXY);
  app.disable('x-powered-by');
  app.use(helmet());
  app.enableCors({ origin: env.CORS_ORIGINS, credentials: true });
  app.enableShutdownHooks();
  return env;
}
