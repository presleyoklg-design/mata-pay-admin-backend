import { IsUUID } from 'class-validator';

export class AssignSecurityIncidentReviewDto {
  @IsUUID()
  reviewerAccountId!: string;
}
