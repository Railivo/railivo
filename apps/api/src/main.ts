import 'dotenv/config';
import 'reflect-metadata';
import { NestFactory } from '@nestjs/core';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { AppModule } from './app.module';
import { configureApp } from './app.setup';

async function bootstrap() {
  const app = await NestFactory.create<NestExpressApplication>(AppModule);
  const env = configureApp(app);
  await app.listen(env.PORT);
  console.log(`Railivo API listening on http://localhost:${env.PORT}`);
}

void bootstrap();
