import { Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../../database/prisma.service';

@Injectable()
export class AdminAccountsService {
  constructor(private readonly prisma: PrismaService) {}

  /**
   * Returns only the authenticated administrator's own profile.
   * Cross-account reads are deliberately withheld until organization scopes
   * and case-authorization records are implemented and enforced.
   */

  async listAccounts() {
    return this.prisma.adminAccount.findMany({
      orderBy: { createdAt: 'desc' },
      take: 100,
      select: {
        id: true,
        professionalIdentifier: true,
        status: true,
        createdAt: true,
        updatedAt: true,
        roles: {
          select: {
            role: {
              select: {
                code: true,
                name: true,
                privilegeLevel: true,
              },
            },
          },
        },
      },
    });
  }

  async getOwnProfile(accountId: string) {
    const account = await this.prisma.adminAccount.findUnique({
      where: { id: accountId },
      select: {
        id: true,
        professionalIdentifier: true,
        status: true,
        createdAt: true,
        updatedAt: true,
        roles: {
          select: {
            role: {
              select: {
                code: true,
                name: true,
              },
            },
          },
        },
      },
    });

    if (!account) {
      throw new NotFoundException('Compte administrateur introuvable.');
    }

    return {
      id: account.id,
      professionalIdentifier: account.professionalIdentifier,
      status: account.status,
      createdAt: account.createdAt,
      updatedAt: account.updatedAt,
      roles: account.roles.map(({ role }) => ({
        code: role.code,
        name: role.name,
      })),
    };
  }
}
