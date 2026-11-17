import { Module } from '@nestjs/common';
import { ImageStorage } from './storage/storage.interface.js';
import { LocalImageStorage } from './storage/local.storage.js';
import { UploadsService } from './uploads.service.js';
import { UploadsController } from './uploads.controller.js';

@Module({
  controllers: [UploadsController],
  providers: [
    UploadsService,
    { provide: ImageStorage, useClass: LocalImageStorage },
  ],
  exports: [UploadsService],
})
export class UploadsModule {}
