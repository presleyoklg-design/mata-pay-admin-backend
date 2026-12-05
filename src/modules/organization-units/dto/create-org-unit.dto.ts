import { IsOptional, IsString, IsUUID, Matches, MaxLength, MinLength } from 'class-validator';
export class CreateOrgUnitDto {
 @IsString() @Matches(/^[A-Z][A-Z0-9_-]{1,29}$/) code!: string;
 @IsString() @MinLength(2) @MaxLength(120) name!: string;
 @IsOptional() @IsString() @MaxLength(1000) description?: string;
 @IsOptional() @IsUUID() parentId?: string;
}