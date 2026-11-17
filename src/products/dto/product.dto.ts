import { PartialType } from '@nestjs/mapped-types';
import { Transform } from 'class-transformer';
import {
  IsBoolean,
  IsEnum,
  IsIn,
  IsInt,
  IsISO4217CurrencyCode,
  IsOptional,
  IsString,
  Length,
  Matches,
  Max,
  MaxLength,
  Min,
} from 'class-validator';
import {
  ProductCondition,
  ProductStatus,
} from '../../generated/prisma/enums.js';
import {
  Lowercase,
  Optional,
  PaginationDto,
  Trim,
  ToInteger,
} from '../../common/validation.js';

const Money = () =>
  Transform(({ value }) => (typeof value === 'number' ? String(value) : value));
const BooleanValue = () =>
  Transform(({ value }) =>
    value === 'true' ? true : value === 'false' ? false : value,
  );

export class CreateProductDto {
  @Trim() @IsString() @Length(2, 200) title: string;
  @Optional()
  @Lowercase()
  @IsString()
  @Length(3, 100)
  @Matches(/^[a-z0-9]+(?:-[a-z0-9]+)*$/)
  slug?: string;
  @Trim() @IsString() @Length(10, 10000) description: string;
  @IsOptional() @Trim() @IsString() @MaxLength(500) shortDescription?:
    string | null;
  @Money() @IsString() @Matches(/^\d{1,12}(\.\d{1,2})?$/) price: string;
  @Transform(({ value }) =>
    typeof value === 'string' ? value.toUpperCase() : value,
  )
  @IsISO4217CurrencyCode()
  currency: string;
  @IsOptional()
  @Money()
  @IsString()
  @Matches(/^\d{1,12}(\.\d{1,2})?$/)
  discountPrice?: string | null;
  @ToInteger() @IsInt() @Min(1) categoryId: number;
  @IsOptional() @Trim() @IsString() @MaxLength(100) brand?: string | null;
  @Optional() @IsEnum(ProductCondition) condition?: ProductCondition;
  @ToInteger()
  @IsInt()
  @Min(0)
  @Max(2_147_483_647)
  stockQuantity: number;
  @Optional() @BooleanValue() @IsBoolean() available?: boolean;
  @Optional() @IsEnum(ProductStatus) status?: ProductStatus;
  @Trim() @IsString() @Length(1, 80) country: string;
  @Trim() @IsString() @Length(1, 100) state: string;
  @Trim() @IsString() @Length(1, 100) city: string;
}
export class UpdateProductDto extends PartialType(CreateProductDto, {
  skipNullProperties: false,
}) {}

export class ProductQueryDto extends PaginationDto {
  @Optional() @Trim() @IsString() @Length(1, 200) search?: string;
  @Optional() @ToInteger() @IsInt() @Min(1) categoryId?: number;
  @Optional() @Lowercase() @IsString() @Length(1, 80) category?: string;
  @Optional() @ToInteger() @IsInt() @Min(1) sellerId?: number;
  @Optional()
  @Money()
  @IsString()
  @Matches(/^\d{1,12}(\.\d{1,2})?$/)
  minPrice?: string;
  @Optional()
  @Money()
  @IsString()
  @Matches(/^\d{1,12}(\.\d{1,2})?$/)
  maxPrice?: string;
  @Optional() @IsEnum(ProductCondition) condition?: ProductCondition;
  @Optional() @Trim() @IsString() @Length(1, 80) country?: string;
  @Optional() @Trim() @IsString() @Length(1, 100) state?: string;
  @Optional() @Trim() @IsString() @Length(1, 100) city?: string;
  @Optional() @IsIn(['newest', 'oldest', 'price_asc', 'price_desc']) sort?:
    'newest' | 'oldest' | 'price_asc' | 'price_desc';
}
export class OwnProductQueryDto extends ProductQueryDto {
  @Optional() @IsEnum(ProductStatus) status?: ProductStatus;
}
export class CreateCategoryDto {
  @Trim() @IsString() @Length(2, 100) name: string;
  @Lowercase()
  @IsString()
  @Length(2, 80)
  @Matches(/^[a-z0-9]+(?:-[a-z0-9]+)*$/)
  slug: string;
}
