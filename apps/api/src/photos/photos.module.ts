import { Module } from '@nestjs/common';
import { AgentPhotosController, PhotosController } from './photos.controller';
import { PhotosService } from './photos.service';

@Module({
  controllers: [PhotosController, AgentPhotosController],
  providers: [PhotosService],
  exports: [PhotosService],
})
export class PhotosModule {}
