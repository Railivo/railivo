import { Controller, Get, NotFoundException, Param, Res } from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import type { Response } from 'express';
import { Public } from '../auth/decorators';
import { StorageService } from './storage.service';

/**
 * Local storage only: opens a file from a signed, short-lived token (StorageService.link). The
 * web app's /f/[token] route calls this; with R2 the browser uses presigned links instead.
 */
@Controller('public/files')
export class FilesController {
  constructor(private readonly storage: StorageService) {}

  @Get(':token')
  @Public()
  @Throttle({ default: { limit: 600, ttl: 60_000 } })
  async open(@Param('token') token: string, @Res() res: Response) {
    const file = await this.storage.readLocal(token);
    if (!file) throw new NotFoundException('This link has expired');
    res.setHeader('Content-Type', file.contentType);
    res.setHeader('Cache-Control', 'private, max-age=900');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.send(file.body);
  }
}
