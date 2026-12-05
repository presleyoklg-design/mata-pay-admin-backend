import { Controller, Get, Param, ParseEnumPipe, Patch, Post, Body, Query, Req } from '@nestjs/common';
import { AdminTaskStatus } from '@prisma/client';
import { AdminAuthenticatedRequest } from '../auth/admin-authenticated-principal';
import { RequireAdminPermissions } from '../access-control/require-admin-permissions.decorator';
import { CreateAdminTaskDto } from './dto/create-admin-task.dto';
import { UpdateAdminTaskStatusDto } from './dto/update-admin-task-status.dto';
import { AdminTasksService } from './admin-tasks.service';

@Controller('admin/tasks')
export class AdminTasksController {
  constructor(private readonly tasks: AdminTasksService) {}

  @Get()
  listOwn(
    @Query('from') from: string | undefined,
    @Query('to') to: string | undefined,
    @Query('status', new ParseEnumPipe(AdminTaskStatus, { optional: true })) status: AdminTaskStatus | undefined,
    @Req() request: AdminAuthenticatedRequest,
  ) {
    return this.tasks.listOwn(request.adminPrincipal!.accountId, from, to, status);
  }

  @Get('calendar')
  calendar(@Query('month') month: string, @Req() request: AdminAuthenticatedRequest) {
    return this.tasks.calendar(request.adminPrincipal!.accountId, month);
  }

  @Get('team/summary')
  @RequireAdminPermissions('admin.tasks.read.all')
  teamSummary(@Query('from') from: string | undefined, @Query('to') to: string | undefined, @Req() request: AdminAuthenticatedRequest) {
    return this.tasks.teamSummary(request.adminPrincipal!.accountId, from, to);
  }

  @Get('team')
  @RequireAdminPermissions('admin.tasks.read.all')
  listTeam(
    @Query('from') from: string | undefined,
    @Query('to') to: string | undefined,
    @Query('status', new ParseEnumPipe(AdminTaskStatus, { optional: true })) status: AdminTaskStatus | undefined,
    @Req() request: AdminAuthenticatedRequest,
  ) {
    return this.tasks.listTeam(request.adminPrincipal!.accountId, from, to, status);
  }

  @Post()
  @RequireAdminPermissions('admin.tasks.manage')
  create(@Body() dto: CreateAdminTaskDto, @Req() request: AdminAuthenticatedRequest) {
    return this.tasks.create(dto, request.adminPrincipal!.accountId);
  }

  @Patch(':id/status')
  updateStatus(
    @Param('id') id: string,
    @Body() dto: UpdateAdminTaskStatusDto,
    @Req() request: AdminAuthenticatedRequest,
  ) {
    const principal = request.adminPrincipal!;
    return this.tasks.updateStatus(id, dto.status, dto.note, principal.accountId);
  }

  @Get(':id/history')
  history(@Param('id') id: string, @Req() request: AdminAuthenticatedRequest) {
    const principal = request.adminPrincipal!;
    return this.tasks.history(id, principal.accountId);
  }
}
