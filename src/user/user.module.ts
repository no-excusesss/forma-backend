import { Module } from '@nestjs/common';
import { UserController } from './user.controller.js';
import { UserService } from './user.service.js';
import { ProfileService } from './profile.service.js';
import { ProfileController } from './profile.controller.js';
import { UploadsModule } from '../uploads/uploads.module.js';

@Module({
  imports: [UploadsModule],
  controllers: [UserController, ProfileController],
  providers: [UserService, ProfileService],
})
export class UserModule {}
