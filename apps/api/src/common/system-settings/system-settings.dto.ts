import {
  IsArray,
  IsBoolean,
  IsIn,
  IsInt,
  IsNumber,
  IsOptional,
  IsString,
  Max,
  MaxLength,
  Min,
} from 'class-validator';

/** PATCH body for Admin → System settings. Every field is optional; sections save separately. */
export class UpdateSystemSettingsDto {
  @IsOptional() @IsString() @MaxLength(80) siteName?: string;
  @IsOptional() @IsString() @MaxLength(300) siteDescription?: string;
  @IsOptional() @IsBoolean() maintenanceMode?: boolean;
  @IsOptional() @IsBoolean() registrationEnabled?: boolean;

  @IsOptional() @IsBoolean() aiEnabled?: boolean;
  @IsOptional() @IsString() @MaxLength(40) aiProvider?: string;
  @IsOptional() @IsString() @MaxLength(80) aiModel?: string;
  @IsOptional() @IsInt() @Min(256) @Max(200_000) maxTokensPerRequest?: number;
  @IsOptional() @IsBoolean() enableAutoModeration?: boolean;
  @IsOptional() @IsNumber() @Min(0) @Max(1) moderationThreshold?: number;

  @IsOptional() @IsBoolean() requireEmailVerification?: boolean;
  @IsOptional() @IsBoolean() require2FA?: boolean;
  @IsOptional() @IsInt() @Min(1) @Max(720) sessionTimeout?: number;
  @IsOptional() @IsInt() @Min(1) @Max(50) maxLoginAttempts?: number;

  @IsOptional() @IsInt() @Min(100) @Max(100_000) maxPostLength?: number;
  @IsOptional() @IsInt() @Min(50) @Max(20_000) maxCommentLength?: number;
  @IsOptional() @IsBoolean() allowFileUploads?: boolean;
  @IsOptional() @IsInt() @Min(1) @Max(100) maxFileSize?: number;
  @IsOptional() @IsArray() @IsString({ each: true }) allowedFileTypes?: string[];

  @IsOptional() @IsBoolean() emailNotifications?: boolean;
  @IsOptional() @IsBoolean() pushNotifications?: boolean;
  @IsOptional() @IsIn(['daily', 'weekly', 'never']) digestFrequency?: string;
}
