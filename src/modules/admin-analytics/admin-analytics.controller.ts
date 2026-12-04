import { Controller, Get, Query } from '@nestjs/common';
import { RequireAdminPermissions } from '../access-control/require-admin-permissions.decorator';
import { AdminAnalyticsService } from './admin-analytics.service';

@Controller('admin/analytics')
export class AdminAnalyticsController {
  constructor(private readonly analytics: AdminAnalyticsService) {}

  @Get('dashboard')
  @RequireAdminPermissions('admin.dashboard.read', 'admin.statistics.read')
  dashboard(@Query('from') from?: string, @Query('to') to?: string) {
    return this.analytics.dashboard(from, to);
  }
}
