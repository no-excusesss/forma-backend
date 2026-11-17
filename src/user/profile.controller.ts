import {
  Body,
  Controller,
  Delete,
  Get,
  Inject,
  Param,
  Patch,
  Post,
  UploadedFile,
  UseGuards,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { CurrentUser, SessionAuthGuard } from '../auth/session-auth.guard.js';
import type { AuthenticatedUser } from '../auth/session-auth.guard.js';
import { ValidateDto } from '../common/validation.js';
import { uploadOptions } from '../uploads/upload.options.js';
import { CreateProfileDto, UpdateProfileDto } from './dto/profile.dto.js';
import { ProfileService } from './profile.service.js';

@Controller('users')
export class ProfileController {
  constructor(
    @Inject(ProfileService) private readonly profiles: ProfileService,
  ) {}

  @Post('profile')
  @UseGuards(SessionAuthGuard)
  create(
    @CurrentUser() user: AuthenticatedUser,
    @Body(new ValidateDto(CreateProfileDto)) dto: CreateProfileDto,
  ) {
    return this.profiles.create(user.id, dto);
  }

  @Get('me/profile')
  @UseGuards(SessionAuthGuard)
  mine(@CurrentUser() user: AuthenticatedUser) {
    return this.profiles.mine(user.id);
  }

  @Get('me/profile/completeness')
  @UseGuards(SessionAuthGuard)
  async completeness(@CurrentUser() user: AuthenticatedUser) {
    return (await this.profiles.mine(user.id)).completion;
  }

  @Patch('me/profile')
  @UseGuards(SessionAuthGuard)
  update(
    @CurrentUser() user: AuthenticatedUser,
    @Body(new ValidateDto(UpdateProfileDto)) dto: UpdateProfileDto,
  ) {
    return this.profiles.update(user.id, dto);
  }

  @Post('me/profile-picture')
  @UseGuards(SessionAuthGuard)
  @UseInterceptors(FileInterceptor('image', uploadOptions))
  picture(
    @CurrentUser() user: AuthenticatedUser,
    @UploadedFile() file?: Express.Multer.File,
  ) {
    return this.profiles.picture(user.id, file);
  }

  @Delete('me/profile-picture')
  @UseGuards(SessionAuthGuard)
  removePicture(@CurrentUser() user: AuthenticatedUser) {
    return this.profiles.removePicture(user.id);
  }

  @Get(':username/profile')
  publicProfile(@Param('username') username: string) {
    return this.profiles.publicProfile(username);
  }
}
