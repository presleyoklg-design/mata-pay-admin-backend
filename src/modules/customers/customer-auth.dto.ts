import { IsEmail, IsIn, IsInt, IsNotEmpty, IsOptional, IsString, Matches, Max, Min, MinLength, MaxLength } from 'class-validator';

export class CustomerRegisterDto {
  @IsString() @Matches(/^\+[1-9]\d{7,14}$/)
  phoneNumber!: string;

  @IsEmail() @MaxLength(254)
  email!: string;

  @IsString() @MinLength(12) @MaxLength(128)
  password!: string;
}

export class CustomerVerifyDto {
  @IsString() @Matches(/^[0-9a-f-]{36}$/i)
  verificationId!: string;

  @IsString() @IsIn(['PHONE', 'EMAIL'])
  channel!: 'PHONE' | 'EMAIL';

  @IsString() @Matches(/^\d{6}$/)
  code!: string;
}

export class CustomerLoginDto {
  @IsString() @IsNotEmpty() @MaxLength(254)
  identifier!: string;

  @IsString() @MinLength(12) @MaxLength(128)
  password!: string;
}

export class CustomerDepositRequestDto {
  @IsString() @IsIn(['EPARGNE_SIMPLE', 'EPARGNE_BLOQUEE', 'MOBIKISI'])
  productCode!: string;

  @IsInt() @Min(1) @Max(100000000)
  amount!: number;

  @IsString() @IsIn(['MTN_MOMO', 'AIRTEL_MONEY', 'CASH', 'OTHER'])
  paymentChannel!: string;

  @IsOptional() @IsString() @MaxLength(100)
  paymentReference?: string;
}

export class CustomerWithdrawalRequestDto {
  @IsOptional() @IsInt() @Min(1) @Max(100000000)
  amount?: number;

  @IsOptional() @IsString() @MaxLength(500)
  note?: string;
}
