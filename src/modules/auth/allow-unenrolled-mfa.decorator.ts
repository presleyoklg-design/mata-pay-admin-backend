import { SetMetadata } from '@nestjs/common';

export const ALLOW_UNENROLLED_MFA = 'allow_unenrolled_mfa';

/**
 * Allows only the MFA setup/confirmation/logout routes to be used by an
 * authenticated account that has not completed mandatory MFA enrollment.
 */
export const AllowUnenrolledMfa = () => SetMetadata(ALLOW_UNENROLLED_MFA, true);
