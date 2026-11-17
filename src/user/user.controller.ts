import { Controller, Get, Inject, Query } from '@nestjs/common';
import { UserService } from './user.service.js';

@Controller('user')
export class UserController {
  constructor(@Inject(UserService) private readonly userService: UserService) {}

  @Get()
  getUsers(@Query('name') name?: string) {
    return this.userService.getUsers(name);
  }
}
