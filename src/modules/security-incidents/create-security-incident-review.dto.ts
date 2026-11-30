import { IsString, MaxLength, MinLength } from 'class-validator';

export class CreateSecurityIncidentReviewDto {
  @IsString()
  @MinLength(10)
  @MaxLength(4000)
  findings!: string;

  @IsString()
  @MinLength(10)
  @MaxLength(2000)
  rootCause!: string;

  @IsString()
  @MinLength(10)
  @MaxLength(3000)
  lessonsLearned!: string;
}
