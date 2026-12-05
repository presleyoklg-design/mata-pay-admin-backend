import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { CashOperationStatus, CashOperationType, LedgerEntryType, Prisma } from '@prisma/client';
import { randomUUID } from 'node:crypto';
import { PrismaService } from '../../database/prisma.service';
import { AuditService } from '../audit/audit.service';
import { OpenCashRegisterDto } from './dto/open-cash-register.dto';
import { CreateCashOperationDto } from './dto/create-cash-operation.dto';
import { CloseCashRegisterDto } from './dto/close-cash-register.dto';

const decimal = (value: number) => new Prisma.Decimal(value.toFixed(2));

@Injectable()
export class CashService {
  constructor(private readonly prisma: PrismaService, private readonly audit: AuditService) {}

  private async balanceInTransaction(tx: Prisma.TransactionClient, savingsAccountId: string) {
    const entries = await tx.ledgerEntry.findMany({
      where: { savingsAccountId },
      select: { type: true, amount: true, reversalOf: { select: { type: true } } },
    });
    return entries.reduce((total, entry) => {
      if (entry.type === LedgerEntryType.CREDIT) return total.plus(entry.amount);
      if (entry.type === LedgerEntryType.DEBIT) return total.minus(entry.amount);
      if (entry.type === LedgerEntryType.REVERSAL && entry.reversalOf?.type === LedgerEntryType.CREDIT) return total.minus(entry.amount);
      if (entry.type === LedgerEntryType.REVERSAL && entry.reversalOf?.type === LedgerEntryType.DEBIT) return total.plus(entry.amount);
      return total;
    }, new Prisma.Decimal(0));
  }

  async openRegister(dto: OpenCashRegisterDto, actorId: string) {
    return this.prisma.$transaction(async tx => {
      const existing = await tx.cashRegister.findUnique({ where: { registerCode: dto.registerCode } });
      if (existing) {
        throw new ConflictException('Ce code de caisse a déjà été utilisé. Chaque ouverture doit recevoir un nouveau code de session de caisse afin de préserver l’historique.');
      }
      const register = await tx.cashRegister.create({
        data: {
          registerCode: dto.registerCode,
          branchCode: dto.branchCode,
          openingFloat: decimal(dto.openingFloat),
          openedByAccountId: actorId,
          status: 'OPEN',
        },
      });
      await this.audit.recordWithinTransaction(tx, {
        actorAccountId: actorId, actorType: 'HUMAN', action: 'CASH_REGISTER_OPENED',
        targetAccountId: register.id, scope: 'CASH_REGISTER', requestId: randomUUID(),
        reason: 'Ouverture de caisse avec fonds de départ déclarés.', outcome: 'SUCCESS',
      });
      return register;
    }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable });
  }

  async closeRegister(id: string, dto: CloseCashRegisterDto, actorId: string) {
    return this.prisma.$transaction(async tx => {
      const register = await tx.cashRegister.findUnique({ where: { id } });
      if (!register) throw new NotFoundException('Caisse introuvable.');
      if (register.openedByAccountId !== actorId) {
        throw new ForbiddenException('Seul l’agent ayant ouvert cette caisse peut la clôturer.');
      }
      if (register.status !== 'OPEN') throw new BadRequestException('Cette caisse n’est pas ouverte.');
      const pending = await tx.cashOperation.count({
        where: { cashRegisterId: id, status: CashOperationStatus.PENDING_CONFIRMATION },
      });
      if (pending > 0) throw new ConflictException('Impossible de clôturer une caisse avec des opérations en attente.');
      const closed = await tx.cashRegister.update({
        where: { id },
        data: { status: 'CLOSED', closingDeclaredAmount: decimal(dto.declaredAmount), closedByAccountId: actorId, closedAt: new Date() },
      });
      await this.audit.recordWithinTransaction(tx, {
        actorAccountId: actorId, actorType: 'HUMAN', action: 'CASH_REGISTER_CLOSED',
        targetAccountId: id, scope: 'CASH_REGISTER', requestId: randomUUID(),
        reason: 'Clôture de caisse avec montant physique déclaré.', outcome: 'SUCCESS',
      });
      return closed;
    }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable });
  }

  async listRegisters() {
    return this.prisma.cashRegister.findMany({
      orderBy: { openedAt: 'desc' }, take: 100,
      select: {
        id: true, registerCode: true, branchCode: true, status: true,
        openingFloat: true, closingDeclaredAmount: true, openedAt: true, closedAt: true,
        openedBy: { select: { professionalIdentifier: true } },
        closedBy: { select: { professionalIdentifier: true } },
      },
    });
  }

  async createOperation(dto: CreateCashOperationDto, actorId: string) {
    return this.prisma.$transaction(async tx => {
      const [account, register] = await Promise.all([
        tx.savingsAccount.findUnique({ where: { accountNumber: dto.savingsAccountNumber } }),
        tx.cashRegister.findUnique({ where: { registerCode: dto.registerCode } }),
      ]);
      if (!account || account.status !== 'ACTIVE') throw new NotFoundException('Compte d’épargne actif introuvable.');
      if (!register || register.status !== 'OPEN') throw new BadRequestException('Aucune caisse ouverte correspondante.');
      if (register.openedByAccountId !== actorId) throw new ForbiddenException('Seul l’agent responsable de cette caisse peut y enregistrer des opérations.');
      if (dto.type === CashOperationType.WITHDRAWAL) {
        const balance = await this.balanceInTransaction(tx, account.id);
        if (balance.lessThan(decimal(dto.amount))) throw new BadRequestException('Solde disponible insuffisant.');
      }
      const operation = await tx.cashOperation.create({
        data: {
          reference: `MP-${Date.now().toString(36).toUpperCase()}-${randomUUID().slice(0, 8).toUpperCase()}`,
          savingsAccountId: account.id, cashRegisterId: register.id,
          type: dto.type, amount: decimal(dto.amount), description: dto.description?.trim() || null,
          receivedByAccountId: actorId, status: CashOperationStatus.PENDING_CONFIRMATION,
        },
        select: {
          id: true, reference: true, type: true, status: true, amount: true, currency: true,
          receivedAt: true, description: true,
          savingsAccount: { select: { accountNumber: true, productType: true, customerAccount: { select: { fullName: true } } } },
          cashRegister: { select: { registerCode: true, branchCode: true } },
        },
      });
      await this.audit.recordWithinTransaction(tx, {
        actorAccountId: actorId, actorType: 'HUMAN', action: 'CASH_OPERATION_RECORDED_PENDING',
        targetAccountId: operation.id, scope: 'CASH_OPERATION', requestId: randomUUID(),
        reason: `Enregistrement d’une opération ${dto.type} en attente de confirmation physique.`,
        outcome: 'SUCCESS',
      });
      return operation;
    }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable });
  }

  async confirmOperation(id: string, actorId: string) {
    return this.prisma.$transaction(async tx => {
      const operation = await tx.cashOperation.findUnique({
        where: { id },
        include: { savingsAccount: true, cashRegister: true },
      });
      if (!operation) throw new NotFoundException('Opération introuvable.');
      if (operation.status !== CashOperationStatus.PENDING_CONFIRMATION) {
        throw new ConflictException('Cette opération a déjà été traitée.');
      }
      if (operation.receivedByAccountId !== actorId) {
        throw new ForbiddenException('Seul l’agent qui a reçu physiquement les fonds peut confirmer cette opération.');
      }
      if (operation.cashRegister.status !== 'OPEN') throw new BadRequestException('La caisse associée n’est plus ouverte.');
      if (operation.savingsAccount.status !== 'ACTIVE') throw new BadRequestException('Le compte d’épargne n’est plus actif.');
      if (operation.type === CashOperationType.WITHDRAWAL) {
        const balance = await this.balanceInTransaction(tx, operation.savingsAccountId);
        if (balance.lessThan(operation.amount)) throw new BadRequestException('Solde insuffisant au moment de la confirmation.');
      }
      const changed = await tx.cashOperation.updateMany({
        where: { id, status: CashOperationStatus.PENDING_CONFIRMATION, receivedByAccountId: actorId },
        data: { status: CashOperationStatus.CONFIRMED, confirmedByAccountId: actorId, confirmedAt: new Date() },
      });
      if (changed.count !== 1) throw new ConflictException('L’opération a été modifiée simultanément.');
      const entry = await tx.ledgerEntry.create({
        data: {
          savingsAccountId: operation.savingsAccountId,
          cashOperationId: operation.id,
          type: operation.type === CashOperationType.DEPOSIT ? LedgerEntryType.CREDIT : LedgerEntryType.DEBIT,
          amount: operation.amount,
          currency: operation.currency,
          reason: operation.type === CashOperationType.DEPOSIT ? 'Dépôt espèces confirmé par l’agent receveur.' : 'Retrait espèces confirmé par l’agent receveur.',
          recordedById: actorId,
        },
      });
      await this.audit.recordWithinTransaction(tx, {
        actorAccountId: actorId, actorType: 'HUMAN', action: 'CASH_OPERATION_CONFIRMED',
        targetAccountId: id, scope: 'CASH_OPERATION', requestId: randomUUID(),
        reason: 'Réception ou remise physique confirmée ; écriture comptable append-only créée.',
        outcome: 'SUCCESS',
      });
      const balance = await this.balanceInTransaction(tx, operation.savingsAccountId);
      return { status: CashOperationStatus.CONFIRMED, reference: operation.reference, ledgerEntryId: entry.id, balance, currency: operation.currency };
    }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable });
  }

  async rejectOperation(id: string, reason: string, actorId: string) {
    if (typeof reason !== 'string' || reason.trim().length < 5 || reason.trim().length > 500) {
      throw new BadRequestException('Un motif de refus de 5 à 500 caractères est obligatoire.');
    }
    return this.prisma.$transaction(async tx => {
      const operation = await tx.cashOperation.findUnique({ where: { id } });
      if (!operation) throw new NotFoundException('Opération introuvable.');
      if (operation.receivedByAccountId !== actorId) throw new ForbiddenException('Seul l’agent receveur peut refuser cette opération.');
      const changed = await tx.cashOperation.updateMany({
        where: { id, status: CashOperationStatus.PENDING_CONFIRMATION },
        data: { status: CashOperationStatus.REJECTED, rejectedAt: new Date(), rejectionReason: reason.trim() },
      });
      if (changed.count !== 1) throw new ConflictException('Cette opération a déjà été traitée.');
      await this.audit.recordWithinTransaction(tx, {
        actorAccountId: actorId, actorType: 'HUMAN', action: 'CASH_OPERATION_REJECTED',
        targetAccountId: id, scope: 'CASH_OPERATION', requestId: randomUUID(),
        reason: `Opération refusée : ${reason.trim()}`, outcome: 'SUCCESS',
      });
      return { id, status: CashOperationStatus.REJECTED };
    }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable });
  }

  async listOperations(actorId: string) {
    return this.prisma.cashOperation.findMany({
      where: { receivedByAccountId: actorId },
      orderBy: { createdAt: 'desc' }, take: 100,
      select: {
        id: true, reference: true, type: true, status: true, amount: true, currency: true,
        receivedAt: true, confirmedAt: true, rejectedAt: true, rejectionReason: true,
        savingsAccount: { select: { accountNumber: true, customerAccount: { select: { fullName: true } } } },
        cashRegister: { select: { registerCode: true, branchCode: true } },
        receivedBy: { select: { professionalIdentifier: true } },
        confirmedBy: { select: { professionalIdentifier: true } },
      },
    });
  }

  async reverseLedgerEntry(entryId: string, reason: string, actorId: string) {
    if (typeof reason !== 'string' || reason.trim().length < 5 || reason.trim().length > 500) {
      throw new BadRequestException('Un motif de contre-écriture de 5 à 500 caractères est obligatoire.');
    }
    return this.prisma.$transaction(async tx => {
      const original = await tx.ledgerEntry.findUnique({ where: { id: entryId } });
      if (!original) throw new NotFoundException('Écriture comptable introuvable.');
      if (original.type === LedgerEntryType.REVERSAL) {
        throw new BadRequestException('Une contre-écriture ne peut pas être annulée directement.');
      }
      const existing = await tx.ledgerEntry.findUnique({ where: { reversalOfId: entryId } });
      if (existing) throw new ConflictException('Cette écriture a déjà fait l’objet d’une contre-écriture.');
      const reversal = await tx.ledgerEntry.create({
        data: {
          savingsAccountId: original.savingsAccountId,
          type: LedgerEntryType.REVERSAL,
          amount: original.amount,
          currency: original.currency,
          reason: reason.trim(),
          recordedById: actorId,
          reversalOfId: original.id,
        },
      });
      await this.audit.recordWithinTransaction(tx, {
        actorAccountId: actorId, actorType: 'HUMAN', action: 'CASH_LEDGER_ENTRY_REVERSED',
        targetAccountId: original.id, scope: 'CASH_LEDGER', requestId: randomUUID(),
        reason: `Contre-écriture ajoutée sans modifier l’écriture initiale : ${reason.trim()}`,
        outcome: 'SUCCESS',
      });
      const balance = await this.balanceInTransaction(tx, original.savingsAccountId);
      return { originalEntryId: original.id, reversalEntryId: reversal.id, balance, currency: original.currency };
    }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable });
  }

  async getBalance(accountNumber: string) {
    const account = await this.prisma.savingsAccount.findUnique({
      where: { accountNumber }, select: { id: true, accountNumber: true, currency: true, status: true },
    });
    if (!account) throw new NotFoundException('Compte d’épargne introuvable.');
    const balance = await this.prisma.$transaction(tx => this.balanceInTransaction(tx, account.id));
    return { accountNumber: account.accountNumber, status: account.status, balance, currency: account.currency, financialMode: 'simulation-only' as const };
  }
}