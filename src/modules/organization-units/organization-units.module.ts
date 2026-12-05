import {Module} from '@nestjs/common';
import {PrismaModule} from '../../database/prisma.module';
import {AuditModule} from '../audit/audit.module';
import {OrganizationUnitsController} from './organization-units.controller';
import {OrganizationUnitsService} from './organization-units.service';
@Module({imports:[PrismaModule,AuditModule],controllers:[OrganizationUnitsController],providers:[OrganizationUnitsService],exports:[OrganizationUnitsService]})
export class OrganizationUnitsModule{}