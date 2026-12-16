import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { OrgKind } from '@prisma/client';
import { IsEmail, IsEnum, IsIn, IsNotEmpty, IsOptional, IsString, MaxLength } from 'class-validator';

export class AdminCreateOrganizationDto {
  @ApiProperty({ example: 'Sunrise Therapy Centre' })
  @IsString()
  @IsNotEmpty()
  @MaxLength(120)
  name: string;

  @ApiPropertyOptional({ example: 'Multi-disciplinary child development centre' })
  @IsOptional()
  @IsString()
  @MaxLength(2000)
  description?: string;

  @ApiPropertyOptional({ enum: OrgKind, default: OrgKind.CLINIC_GROUP })
  @IsOptional()
  @IsEnum(OrgKind)
  kind?: OrgKind;

  @ApiProperty({ example: 'director@sunrise.example', description: 'Invited as the organisation admin' })
  @IsEmail()
  adminEmail: string;

  @ApiPropertyOptional({ example: 'Priya Nair' })
  @IsOptional()
  @IsString()
  @MaxLength(120)
  adminName?: string;
}

export const ORG_REVIEW_ACTIONS = ['ACTIVATE', 'SEND_BACK', 'SUSPEND', 'REACTIVATE'] as const;
export type OrgReviewAction = (typeof ORG_REVIEW_ACTIONS)[number];

export class ReviewOrganizationDto {
  @ApiProperty({ enum: ORG_REVIEW_ACTIONS })
  @IsIn(ORG_REVIEW_ACTIONS)
  action: OrgReviewAction;

  @ApiPropertyOptional({ description: 'Required for SEND_BACK; shown to the org admin' })
  @IsOptional()
  @IsString()
  @MaxLength(2000)
  note?: string;
}

export class UpdateOrgSetupDto {
  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(2000) description?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(300) website?: string;
  @ApiPropertyOptional({ description: 'Country' }) @IsOptional() @IsString() @MaxLength(80) region?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(120) city?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(500) address?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(200) contactEmail?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(40) contactPhone?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(80) registrationNumber?: string;
}
