import { IsIn, IsNotEmpty, IsOptional, IsString, Matches, MaxLength, ValidateIf } from 'class-validator';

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
  @IsNotEmpty()
  @Matches(/\\S/, { message: 'Le motif d’échec ne peut pas être vide ou composé uniquement d’espaces.' })
  @MaxLength(500)
  error?: string;
}
