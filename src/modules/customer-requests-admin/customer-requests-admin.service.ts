import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../database/prisma.service';

@Injectable()
export class CustomerRequestsAdminService {
  constructor(private readonly prisma: PrismaService) {}

  list(status?: string, type?: string) {
    return this.prisma.customerRequest.findMany({
      where: {
        ...(status ? { status: status as any } : {}),
        ...(type ? { type: type as any } : {}),
      },
      orderBy: { requestedAt: 'desc' },
      include: {
        customerAccount: {
          select: { id: true, phoneNumber: true, email: true, status: true },
        },
        decidedByAdmin: {
          select: { id: true, professionalIdentifier: true },
        },
      },
    });
  }
}
