import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayMinSize,
  IsArray,
  IsInt,
  IsIn,
  IsString,
  IsUUID,
  Length,
  Matches,
  Max,
  Min,
  ValidateNested,
} from 'class-validator';
import { Optional, PaginationDto, Trim } from '../common/validation.js';

export class OrderQueryDto extends PaginationDto {
  @Optional()
  @IsIn([
    'PENDING_SHIPPING',
    'SHIPPED',
    'DELIVERED',
    'PENDING_PAYMENT',
    'ACTION_REQUIRED',
  ])
  status?: string;
}

export class CheckoutItemDto {
  @IsInt() @Min(1) productId: number;
  @IsInt() @Min(1) @Max(20) quantity: number;
}
export class QuoteDto {
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(20)
  @ValidateNested({ each: true })
  @Type(() => CheckoutItemDto)
  items: CheckoutItemDto[];
}
export class CheckoutDto {
  @IsUUID('4') idempotencyKey: string;
  @IsString() @Length(1, 30000) quoteToken: string;
  @Trim() @IsString() @Length(2, 160) customerName: string;
  @Trim() @IsString() @Matches(/^\+?[\d ()-]{7,30}$/) phoneNumber: string;
}
