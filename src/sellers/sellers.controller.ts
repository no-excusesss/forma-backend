import {
  Body,
  Controller,
  Delete,
  Get,
  Inject,
  Param,
  ParseIntPipe,
  Patch,
  Post,
  Query,
  UploadedFile,
  UseGuards,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import {
  AdminGuard,
  CurrentUser,
  SessionAuthGuard,
} from '../auth/session-auth.guard.js';
import type { AuthenticatedUser } from '../auth/session-auth.guard.js';
import { ValidateDto } from '../common/validation.js';
import { uploadOptions } from '../uploads/upload.options.js';
import {
  CreateSellerDto,
  UpdateSellerDto,
  VerifySellerDto,
} from './dto/seller.dto.js';
import { ProductQueryDto } from '../products/dto/product.dto.js';
import { ProductsService } from '../products/products.service.js';
import { SellersService } from './sellers.service.js';

@Controller('sellers')
export class SellersController {
  constructor(
    @Inject(SellersService) private readonly sellers: SellersService,
    @Inject(ProductsService) private readonly products: ProductsService,
  ) {}

  @Post()
  @UseGuards(SessionAuthGuard)
  create(
    @CurrentUser() user: AuthenticatedUser,
    @Body(new ValidateDto(CreateSellerDto)) dto: CreateSellerDto,
  ) {
    return this.sellers.create(user.id, dto);
  }

  @Get('me')
  @UseGuards(SessionAuthGuard)
  mine(@CurrentUser() user: AuthenticatedUser) {
    return this.sellers.mine(user.id);
  }

  @Get('me/statistics')
  @UseGuards(SessionAuthGuard)
  async statistics(@CurrentUser() user: AuthenticatedUser) {
    return (await this.sellers.mine(user.id)).statistics;
  }

  @Patch('me')
  @UseGuards(SessionAuthGuard)
  update(
    @CurrentUser() user: AuthenticatedUser,
    @Body(new ValidateDto(UpdateSellerDto)) dto: UpdateSellerDto,
  ) {
    return this.sellers.update(user.id, dto);
  }

  @Post('me/logo')
  @UseGuards(SessionAuthGuard)
  @UseInterceptors(FileInterceptor('image', uploadOptions))
  logo(
    @CurrentUser() user: AuthenticatedUser,
    @UploadedFile() file?: Express.Multer.File,
  ) {
    return this.sellers.image(user.id, 'logo', file);
  }

  @Post('me/banner')
  @UseGuards(SessionAuthGuard)
  @UseInterceptors(FileInterceptor('image', uploadOptions))
  banner(
    @CurrentUser() user: AuthenticatedUser,
    @UploadedFile() file?: Express.Multer.File,
  ) {
    return this.sellers.image(user.id, 'banner', file);
  }

  @Delete('me/logo')
  @UseGuards(SessionAuthGuard)
  removeLogo(@CurrentUser() user: AuthenticatedUser) {
    return this.sellers.removeImage(user.id, 'logo');
  }

  @Delete('me/banner')
  @UseGuards(SessionAuthGuard)
  removeBanner(@CurrentUser() user: AuthenticatedUser) {
    return this.sellers.removeImage(user.id, 'banner');
  }

  @Patch(':id/verification')
  @UseGuards(SessionAuthGuard, AdminGuard)
  verify(
    @Param('id', ParseIntPipe) id: number,
    @Body(new ValidateDto(VerifySellerDto)) dto: VerifySellerDto,
  ) {
    return this.sellers.verify(id, dto.verificationStatus);
  }

  @Get(':slug/products')
  productsForSeller(
    @Param('slug') slug: string,
    @Query(new ValidateDto(ProductQueryDto)) query: ProductQueryDto,
  ) {
    return this.products.forSeller(slug, query);
  }

  @Get(':slug')
  storefront(@Param('slug') slug: string) {
    return this.sellers.storefront(slug);
  }
}
