import { Module } from '@nestjs/common';
import { OrganizationsService } from './organizations.service';
import { OrganizationsController } from './organizations.controller';
import { OrgLifecycleService } from './org-lifecycle.service';
import { EmailModule } from '../email/email.module';
import { NurseryModule } from '../nursery/nursery.module';
import { OrgRosterService } from './org-roster.service';

@Module({
    // NurseryModule for the roster query the org-wide roster reuses.
    imports: [EmailModule, NurseryModule],
    controllers: [OrganizationsController],
    // PrismaService comes from the global PrismaModule (one client, one pool).
    providers: [OrganizationsService, OrgLifecycleService, OrgRosterService],
    exports: [OrganizationsService],
})
export class OrganizationsModule { }
