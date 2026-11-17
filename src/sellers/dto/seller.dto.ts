import { PartialType } from '@nestjs/mapped-types';
import {
  IsEmail,
  IsEnum,
  IsOptional,
  IsString,
  Length,
  Matches,
  MaxLength,
  IsNotIn,
} from 'class-validator';
import { SellerVerificationStatus } from '../../generated/prisma/enums.js';
import { Lowercase, Trim } from '../../common/validation.js';

export class CreateSellerDto {
  @Trim() @IsString() @Length(2, 120) displayName: string;
  @Lowercase()
  @IsString()
  @Length(3, 80)
  @Matches(/^[a-z0-9]+(?:-[a-z0-9]+)*$/)
  @IsNotIn(['me', 'id', 'stats'])
  slug: string;
  @Trim() @IsString() @Length(10, 5000) description: string;
  @IsOptional() @Trim() @IsString() @Length(1, 160) businessName?:
    string | null;
  @IsOptional() @Lowercase() @IsEmail() @MaxLength(254) businessEmail?:
    string | null;
  @IsOptional()
  @Trim()
  @IsString()
  @Matches(/^\+?[0-9 ()-]{7,30}$/)
  businessPhone?: string | null;
  @Trim() @IsString() @Length(1, 80) country: string;
  @Trim() @IsString() @Length(1, 100) state: string;
  @Trim() @IsString() @Length(1, 100) city: string;
  @IsOptional() @Trim() @IsString() @MaxLength(500) businessAddress?:
    string | null;
}
export class UpdateSellerDto extends PartialType(CreateSellerDto, {
  skipNullProperties: false,
}) {}
export class VerifySellerDto {
  @IsEnum(SellerVerificationStatus)
  verificationStatus: SellerVerificationStatus;
}
