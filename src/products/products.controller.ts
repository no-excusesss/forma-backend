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
  UploadedFiles,
  UseGuards,
  UseInterceptors,
} from '@nestjs/common';
import { FilesInterceptor } from '@nestjs/platform-express';
import { CurrentUser, SessionAuthGuard } from '../auth/session-auth.guard.js';
import type { AuthenticatedUser } from '../auth/session-auth.guard.js';
import { ValidateDto } from '../common/validation.js';
import {
  MAX_PRODUCT_IMAGES,
  uploadOptions,
} from '../uploads/upload.options.js';
import {
  CreateProductDto,
  OwnProductQueryDto,
  ProductQueryDto,
  UpdateProductDto,
} from './dto/product.dto.js';
import { ProductsService } from './products.service.js';

@Controller('products')
export class ProductsController {
  constructor(
    @Inject(ProductsService) private readonly products: ProductsService,
  ) {}

  @Post()
  @UseGuards(SessionAuthGuard)
  @UseInterceptors(
    FilesInterceptor('images', MAX_PRODUCT_IMAGES, uploadOptions),
  )
  create(
    @CurrentUser() user: AuthenticatedUser,
    @Body(new ValidateDto(CreateProductDto)) dto: CreateProductDto,
    @UploadedFiles() files?: Express.Multer.File[],
  ) {
    return this.products.create(user.id, dto, files);
  }

  @Get()
  list(@Query(new ValidateDto(ProductQueryDto)) query: ProductQueryDto) {
    return this.products.list(query);
  }

  @Get('discovery')
  discovery() {
    return this.products.discovery();
  }

  @Get('me/listings')
  @UseGuards(SessionAuthGuard)
  mine(
    @CurrentUser() user: AuthenticatedUser,
    @Query(new ValidateDto(OwnProductQueryDto)) query: OwnProductQueryDto,
  ) {
    return this.products.mine(user.id, query);
  }

  @Get('me/listings/:id')
  @UseGuards(SessionAuthGuard)
  getMine(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', ParseIntPipe) id: number,
  ) {
    return this.products.getMine(id, user.id);
  }

  @Get('slug/:slug')
  bySlug(@Param('slug') slug: string) {
    return this.products.detail({ slug });
  }

  @Get(':id/related')
  related(
    @Param('id', ParseIntPipe) id: number,
    @Query(new ValidateDto(ProductQueryDto)) query: ProductQueryDto,
  ) {
    return this.products.related(id, query);
  }

  @Get(':id')
  detail(@Param('id', ParseIntPipe) id: number) {
    return this.products.detail({ id });
  }

  @Patch(':id')
  @UseGuards(SessionAuthGuard)
  @UseInterceptors(
    FilesInterceptor('images', MAX_PRODUCT_IMAGES, uploadOptions),
  )
  update(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', ParseIntPipe) id: number,
    @Body(new ValidateDto(UpdateProductDto)) dto: UpdateProductDto,
    @UploadedFiles() files?: Express.Multer.File[],
  ) {
    return this.products.update(id, user.id, dto, files);
  }

  @Delete(':id')
  @UseGuards(SessionAuthGuard)
  archive(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', ParseIntPipe) id: number,
  ) {
    return this.products.archive(id, user.id);
  }

  @Post(':id/images')
  @UseGuards(SessionAuthGuard)
  @UseInterceptors(
    FilesInterceptor('images', MAX_PRODUCT_IMAGES, uploadOptions),
  )
  addImages(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', ParseIntPipe) id: number,
    @UploadedFiles() files?: Express.Multer.File[],
  ) {
    return this.products.addImages(id, user.id, files);
  }

  @Delete(':id/images/:imageId')
  @UseGuards(SessionAuthGuard)
  removeImage(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', ParseIntPipe) id: number,
    @Param('imageId', ParseIntPipe) imageId: number,
  ) {
    return this.products.removeImage(id, imageId, user.id);
  }
}
