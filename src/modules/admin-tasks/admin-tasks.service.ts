import { BadRequestException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { AdminTaskStatus, Prisma } from '@prisma/client';
import { randomUUID } from 'node:crypto';
import { PrismaService } from '../../database/prisma.service';
import { AuditService } from '../audit/audit.service';
import { CreateAdminTaskDto } from './dto/create-admin-task.dto';

const TASK_TRANSITIONS: Record<AdminTaskStatus, readonly AdminTaskStatus[]> = {
 TODO: ['IN_PROGRESS','COMPLETED','CANCELLED'],
 IN_PROGRESS: ['TODO','COMPLETED','CANCELLED'],
 COMPLETED: [], CANCELLED: [],
};

@Injectable()
export class AdminTasksService {
 constructor(private readonly prisma:PrismaService,private readonly audit:AuditService){}
 private dateRange(from?:string,to?:string){
  const start=from?new Date(from):undefined,end=to?new Date(to):undefined;
  if((start&&Number.isNaN(start.getTime()))||(end&&Number.isNaN(end.getTime()))) throw new BadRequestException('Période invalide.');
  if(start&&end&&start>end) throw new BadRequestException('La date de début doit précéder la date de fin.');
  return start||end?{dueAt:{...(start?{gte:start}:{}),...(end?{lte:end}:{})}}:{};
 }
 private async managerUnitIds(actor:string){
  const rows=await this.prisma.adminOrgMembership.findMany({
   where:{adminAccountId:actor,role:'MANAGER',endsAt:null,orgUnit:{status:'ACTIVE'}},
   select:{orgUnitId:true},
  });
  return rows.map(x=>x.orgUnitId);
 }
 private async requireManager(tx:Prisma.TransactionClient,actor:string,unitId:string){
  const membership=await tx.adminOrgMembership.findFirst({
   where:{adminAccountId:actor,orgUnitId:unitId,role:'MANAGER',endsAt:null,orgUnit:{status:'ACTIVE'}},
   select:{id:true},
  });
  if(!membership) throw new ForbiddenException('Vous devez être responsable actif de cette unité pour gérer ses tâches.');
 }
 async create(dto:CreateAdminTaskDto,actor:string){
  const assigneeId=dto.assignedToAccountId??actor;
  if(assigneeId!==actor&&!dto.orgUnitId) throw new ForbiddenException('Une affectation à un autre administrateur exige une unité organisationnelle autorisée.');
  const dueAt=dto.dueAt?new Date(dto.dueAt):null;
  if(dueAt&&Number.isNaN(dueAt.getTime())) throw new BadRequestException('Échéance invalide.');
  return this.prisma.$transaction(async tx=>{
   if(dto.orgUnitId){
    await this.requireManager(tx,actor,dto.orgUnitId);
    const unit=await tx.orgUnit.findFirst({where:{id:dto.orgUnitId,status:'ACTIVE'},select:{id:true}});
    if(!unit) throw new BadRequestException('Unité active introuvable.');
    const member=await tx.adminOrgMembership.findFirst({where:{adminAccountId:assigneeId,orgUnitId:dto.orgUnitId,endsAt:null,adminAccount:{status:'ACTIVE'}},select:{id:true}});
    if(!member) throw new BadRequestException('Le destinataire doit être membre actif de cette unité.');
   }else if(assigneeId!==actor) throw new ForbiddenException('Affectation hors périmètre interdite.');
   const task=await tx.adminTask.create({data:{
    title:dto.title.trim(),description:dto.description?.trim()||null,priority:dto.priority??'NORMAL',
    dueAt,createdByAccountId:actor,assignedToAccountId:assigneeId,orgUnitId:dto.orgUnitId??null,
   }});
   await tx.adminTaskEvent.create({data:{taskId:task.id,actorAccountId:actor,action:'CREATED',toStatus:'TODO',note:'Tâche créée et inscrite au calendrier.'}});
   await this.audit.recordWithinTransaction(tx,{actorAccountId:actor,actorType:'HUMAN',action:'ADMIN_TASK_CREATED',targetAccountId:task.id,scope:dto.orgUnitId?`ORGANIZATION_UNIT:${dto.orgUnitId}`:'ADMIN_TASKS_SELF',requestId:randomUUID(),reason:`Création d'une tâche ; priorité ${task.priority}.`,outcome:'SUCCESS'});
   return task;
  },{isolationLevel:Prisma.TransactionIsolationLevel.Serializable});
 }
 async listOwn(actor:string,from?:string,to?:string,status?:AdminTaskStatus){
  return this.prisma.adminTask.findMany({where:{assignedToAccountId:actor,...this.dateRange(from,to),...(status?{status}:{})},orderBy:[{dueAt:'asc'},{createdAt:'desc'}],include:{events:{orderBy:{createdAt:'asc'}}}});
 }
 async listTeam(actor:string,from?:string,to?:string,status?:AdminTaskStatus){
  const ids=await this.managerUnitIds(actor);
  if(!ids.length) throw new ForbiddenException('Aucune unité active ne vous est confiée comme responsable.');
  return this.prisma.adminTask.findMany({where:{orgUnitId:{in:ids},...this.dateRange(from,to),...(status?{status}:{})},orderBy:[{dueAt:'asc'},{createdAt:'desc'}],include:{assignee:{select:{id:true,professionalIdentifier:true}},orgUnit:{select:{id:true,code:true,name:true}},events:{orderBy:{createdAt:'asc'}}}});
 }
 async teamSummary(actor:string,from?:string,to?:string){
  const ids=await this.managerUnitIds(actor);
  if(!ids.length) throw new ForbiddenException('Aucune unité active ne vous est confiée comme responsable.');
  const range=this.dateRange(from,to);
  const units=await this.prisma.orgUnit.findMany({where:{id:{in:ids},status:'ACTIVE'},select:{id:true,code:true,name:true}});
  const summaries=await Promise.all(units.map(async unit=>{
   const [total,completed,groups,members]=await Promise.all([
    this.prisma.adminTask.count({where:{orgUnitId:unit.id,...range}}),
    this.prisma.adminTask.count({where:{orgUnitId:unit.id,status:'COMPLETED',...range}}),
    this.prisma.adminTask.groupBy({by:['status'],where:{orgUnitId:unit.id,...range},_count:{_all:true}}),
    this.prisma.adminOrgMembership.findMany({
     where:{orgUnitId:unit.id,endsAt:null,adminAccount:{status:'ACTIVE'}},
     select:{adminAccount:{select:{id:true,professionalIdentifier:true}}},
    }),
   ]);
   const memberIds=[...new Set(members.map(m=>m.adminAccount.id))];
   const memberGroups=memberIds.length?await this.prisma.adminTask.groupBy({
    by:['assignedToAccountId','status'],
    where:{orgUnitId:unit.id,assignedToAccountId:{in:memberIds},...range},
    _count:{_all:true},
   }):[];
   const memberStats=memberIds.map(id=>{
    const account=members.find(m=>m.adminAccount.id===id)?.adminAccount;
    const rows=memberGroups.filter(g=>g.assignedToAccountId===id);
    const byStatus=Object.fromEntries(rows.map(g=>[g.status,g._count._all]));
    return {adminAccountId:id,professionalIdentifier:account?.professionalIdentifier??null,total:rows.reduce((sum,g)=>sum+g._count._all,0),completed:byStatus.COMPLETED??0,byStatus};
   });
   return {unit,total,completed,byStatus:Object.fromEntries(groups.map(g=>[g.status,g._count._all])),members:memberStats};
  }));
  return {generatedAt:new Date().toISOString(),period:{from:from??null,to:to??null},units:summaries};
 }
 async calendar(actor:string,month:string){
  if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(month)) throw new BadRequestException('Le mois doit respecter le format YYYY-MM.');
  const start=new Date(`${month}-01T00:00:00.000Z`),end=new Date(Date.UTC(start.getUTCFullYear(),start.getUTCMonth()+1,1));
  const tasks=await this.prisma.adminTask.findMany({where:{assignedToAccountId:actor,OR:[{dueAt:{gte:start,lt:end}},{dueAt:null,createdAt:{gte:start,lt:end}}]},orderBy:[{dueAt:'asc'},{createdAt:'asc'}],include:{events:{orderBy:{createdAt:'asc'}}}});
  const grouped=new Map<string,typeof tasks>();
  for(const task of tasks){const date=(task.dueAt??task.createdAt).toISOString().slice(0,10);grouped.set(date,[...(grouped.get(date)??[]),task]);}
  return {month,timezone:'UTC',days:[...grouped.entries()].sort(([a],[b])=>a.localeCompare(b)).map(([date,items])=>({date,total:items.length,completed:items.filter(x=>x.status==='COMPLETED').length,tasks:items}))};
 }
 async updateStatus(id:string,status:AdminTaskStatus,note:string|undefined,actor:string){
  return this.prisma.$transaction(async tx=>{
   const task=await tx.adminTask.findUnique({where:{id}});
   if(!task) throw new NotFoundException('Tâche introuvable.');
   if(task.assignedToAccountId!==actor){
    if(!task.orgUnitId) throw new ForbiddenException('Vous ne pouvez modifier que vos tâches personnelles.');
    await this.requireManager(tx,actor,task.orgUnitId);
   }
   if(!TASK_TRANSITIONS[task.status].includes(status)) throw new BadRequestException('Transition de statut interdite.');
   const now=new Date();
   const updated=await tx.adminTask.update({where:{id},data:{status,completedAt:status==='COMPLETED'?now:null,completedByAccountId:status==='COMPLETED'?actor:null}});
   await tx.adminTaskEvent.create({data:{taskId:id,actorAccountId:actor,action:'STATUS_CHANGED',fromStatus:task.status,toStatus:status,note:note?.trim()||null}});
   await this.audit.recordWithinTransaction(tx,{actorAccountId:actor,actorType:'HUMAN',action:'ADMIN_TASK_STATUS_CHANGED',targetAccountId:id,scope:task.orgUnitId?`ORGANIZATION_UNIT:${task.orgUnitId}`:'ADMIN_TASKS_SELF',requestId:randomUUID(),reason:`Statut modifié de ${task.status} vers ${status}.`,outcome:'SUCCESS'});
   return updated;
  },{isolationLevel:Prisma.TransactionIsolationLevel.Serializable});
 }
 async history(id:string,actor:string){
  const task=await this.prisma.adminTask.findUnique({where:{id},select:{id:true,assignedToAccountId:true,createdByAccountId:true,orgUnitId:true}});
  if(!task) throw new NotFoundException('Tâche introuvable.');
  if(task.assignedToAccountId!==actor&&task.createdByAccountId!==actor){
   if(!task.orgUnitId) throw new ForbiddenException('Historique non autorisé.');
   await this.prisma.adminOrgMembership.findFirst({where:{adminAccountId:actor,orgUnitId:task.orgUnitId,role:'MANAGER',endsAt:null,orgUnit:{status:'ACTIVE'}},select:{id:true}}).then(m=>{if(!m) throw new ForbiddenException('Historique non autorisé.');});
  }
  return this.prisma.adminTaskEvent.findMany({where:{taskId:id},orderBy:{createdAt:'asc'}});
 }
}