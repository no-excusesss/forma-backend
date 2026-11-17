import { Body, Controller, Get, Inject, Post, UseGuards } from '@nestjs/common';
import { CurrentUser, SessionAuthGuard } from '../auth/session-auth.guard.js';
import type { AuthenticatedUser } from '../auth/session-auth.guard.js';
import { ProductsService } from './products.service.js';
import { ValidateDto } from '../common/validation.js';
import { CreateCategoryDto } from './dto/product.dto.js';

@Controller('product-categories')
export class CategoriesController {
  constructor(
    @Inject(ProductsService) private readonly products: ProductsService,
  ) {}

  @Get()
  list() {
    return this.products.categories();
  }

  @Post()
  @UseGuards(SessionAuthGuard)
  create(
    @CurrentUser() user: AuthenticatedUser,
    @Body(new ValidateDto(CreateCategoryDto)) dto: CreateCategoryDto,
  ) {
    return this.products.createCategory(user.id, dto);
  }
}
