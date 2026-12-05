import { BadRequestException, ConflictException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { AdminOrgMembershipRole, Prisma } from '@prisma/client';
import { randomUUID } from 'node:crypto';
import { PrismaService } from '../../database/prisma.service';
import { AuditService } from '../audit/audit.service';
import { CreateOrgUnitDto } from './dto/create-org-unit.dto';

@Injectable()
export class OrganizationUnitsService {
 constructor(private readonly prisma: PrismaService, private readonly audit: AuditService) {}
 list() {
  return this.prisma.orgUnit.findMany({ orderBy: [{status:'asc'},{name:'asc'}], include: {
   parent:{select:{id:true,code:true,name:true}},
   memberships:{where:{endsAt:null},select:{id:true,role:true,startsAt:true,adminAccount:{select:{id:true,professionalIdentifier:true,status:true}}}},
   _count:{select:{children:true,memberships:true}},
  }});
 }
 async create(dto:CreateOrgUnitDto, actor:string) {
  if(dto.parentId && !(await this.prisma.orgUnit.findFirst({where:{id:dto.parentId,status:'ACTIVE'},select:{id:true}}))) throw new BadRequestException('Unité parente introuvable ou archivée.');
  if(await this.prisma.orgUnit.findUnique({where:{code:dto.code}})) throw new ConflictException('Code déjà utilisé.');
  return this.prisma.$transaction(async tx=>{
   const unit=await tx.orgUnit.create({data:{code:dto.code,name:dto.name.trim(),description:dto.description?.trim()||null,parentId:dto.parentId??null}});
   await this.audit.recordWithinTransaction(tx,{actorAccountId:actor,actorType:'HUMAN',action:'ORG_UNIT_CREATED',targetAccountId:unit.id,scope:'ORGANIZATION_UNITS',requestId:randomUUID(),reason:`Création de l’unité ${unit.code}.`,outcome:'SUCCESS'});
   return unit;
  });
 }
 async archive(id:string, actor:string) {
  return this.prisma.$transaction(async tx=>{
   const unit=await tx.orgUnit.findUnique({where:{id},include:{memberships:{where:{endsAt:null}},children:{where:{status:'ACTIVE'}}}});
   if(!unit) throw new NotFoundException('Unité introuvable.');
   if(unit.status==='ARCHIVED') return unit;
   if(unit.memberships.length||unit.children.length) throw new ConflictException('Retirez les membres actifs et archivez les unités enfants avant cet archivage.');
   const result=await tx.orgUnit.update({where:{id},data:{status:'ARCHIVED'}});
   await this.audit.recordWithinTransaction(tx,{actorAccountId:actor,actorType:'HUMAN',action:'ORG_UNIT_ARCHIVED',targetAccountId:id,scope:'ORGANIZATION_UNITS',requestId:randomUUID(),reason:`Archivage de l’unité ${unit.code}.`,outcome:'SUCCESS'});
   return result;
  });
 }
 async members(id:string) {
  if(!(await this.prisma.orgUnit.findUnique({where:{id},select:{id:true}}))) throw new NotFoundException('Unité introuvable.');
  return this.prisma.adminOrgMembership.findMany({where:{orgUnitId:id},orderBy:[{endsAt:'asc'},{startsAt:'desc'}],include:{adminAccount:{select:{id:true,professionalIdentifier:true,status:true}}}});
 }
 async assign(unitId:string, adminId:string, role:AdminOrgMembershipRole, actor:string) {
  if(role==='MANAGER'&&adminId===actor) throw new ForbiddenException('Auto-désignation interdite.');
  return this.prisma.$transaction(async tx=>{
   const unit=await tx.orgUnit.findFirst({where:{id:unitId,status:'ACTIVE'},select:{id:true,code:true}});
   if(!unit) throw new NotFoundException('Unité active introuvable.');
   const admin=await tx.adminAccount.findFirst({where:{id:adminId,status:'ACTIVE'},select:{id:true}});
   if(!admin) throw new BadRequestException('Compte administrateur introuvable ou inactif.');
   const old=await tx.adminOrgMembership.findUnique({where:{adminAccountId_orgUnitId:{adminAccountId:adminId,orgUnitId:unitId}}});
   if(old?.endsAt===null) throw new ConflictException('Administrateur déjà membre de cette unité.');
   const membership=old
    ? await tx.adminOrgMembership.update({where:{id:old.id},data:{role,startsAt:new Date(),endsAt:null}})
    : await tx.adminOrgMembership.create({data:{adminAccountId:adminId,orgUnitId:unitId,role}});
   await this.audit.recordWithinTransaction(tx,{actorAccountId:actor,actorType:'HUMAN',action:role==='MANAGER'?'ORG_UNIT_MANAGER_DESIGNATED':'ORG_UNIT_MEMBER_ASSIGNED',targetAccountId:adminId,scope:`ORGANIZATION_UNIT:${unitId}`,requestId:randomUUID(),reason:`Affectation à ${unit.code} avec le rôle ${role}.`,outcome:'SUCCESS'});
   return membership;
  },{isolationLevel:Prisma.TransactionIsolationLevel.Serializable});
 }
 async remove(unitId:string,adminId:string,actor:string) {
  return this.prisma.$transaction(async tx=>{
   const old=await tx.adminOrgMembership.findUnique({where:{adminAccountId_orgUnitId:{adminAccountId:adminId,orgUnitId:unitId}},include:{orgUnit:{select:{code:true}}}});
   if(!old||old.endsAt) throw new NotFoundException('Affectation active introuvable.');
   const result=await tx.adminOrgMembership.update({where:{id:old.id},data:{endsAt:new Date()}});
   await this.audit.recordWithinTransaction(tx,{actorAccountId:actor,actorType:'HUMAN',action:'ORG_UNIT_MEMBER_REMOVED',targetAccountId:adminId,scope:`ORGANIZATION_UNIT:${unitId}`,requestId:randomUUID(),reason:`Retrait de l’unité ${old.orgUnit.code}.`,outcome:'SUCCESS'});
   return result;
  },{isolationLevel:Prisma.TransactionIsolationLevel.Serializable});
 }
}