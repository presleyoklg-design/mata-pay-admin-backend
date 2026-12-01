import { IsIn, IsNotEmpty, IsOptional, IsString, MaxLength, ValidateIf } from 'class-validator';

export class RecordSlaDeliveryResultDto {
  @IsIn(['DELIVERED', 'FAILED'])
  outcome!: 'DELIVERED' | 'FAILED';

  @ValidateIf((dto: RecordSlaDeliveryResultDto) => dto.outcome === 'DELIVERED')
  @IsString()
  @IsNotEmpty()
  @MaxLength(200)
  providerMessageId?: string;

  @ValidateIf((dto: RecordSlaDeliveryResultDto) => dto.outcome === 'FAILED')
  @IsString()
  @MaxLength(500)
  error?: string;
}
