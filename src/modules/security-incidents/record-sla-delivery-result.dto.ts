import { IsIn, IsOptional, IsString, MaxLength, ValidateIf } from 'class-validator';

export class RecordSlaDeliveryResultDto {
  @IsIn(['DELIVERED', 'FAILED'])
  outcome!: 'DELIVERED' | 'FAILED';

  @IsOptional()
  @IsString()
  @MaxLength(200)
  providerMessageId?: string;

  @ValidateIf((dto: RecordSlaDeliveryResultDto) => dto.outcome === 'FAILED')
  @IsString()
  @MaxLength(500)
  error?: string;
}
