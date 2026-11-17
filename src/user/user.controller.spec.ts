import { Test, TestingModule } from '@nestjs/testing';
import { vi } from 'vitest';
import { UserController } from './user.controller.js';
import { UserService } from './user.service.js';

describe('UserController', () => {
  let controller: UserController;
  const userService = { getUsers: vi.fn() };

  beforeEach(async () => {
    userService.getUsers.mockReset();
    const module: TestingModule = await Test.createTestingModule({
      controllers: [UserController],
      providers: [{ provide: UserService, useValue: userService }],
    }).compile();

    controller = module.get<UserController>(UserController);
  });

  it('returns the users supplied by the service', async () => {
    const users = [{ id: 10, name: 'Database User' }];
    userService.getUsers.mockResolvedValue(users);

    await expect(controller.getUsers()).resolves.toEqual(users);
    expect(userService.getUsers).toHaveBeenCalledWith(undefined);
  });

  it('passes the optional name filter to the service', async () => {
    userService.getUsers.mockResolvedValue([]);

    await expect(controller.getUsers('DAMI')).resolves.toEqual([]);
    expect(userService.getUsers).toHaveBeenCalledWith('DAMI');
  });
});
