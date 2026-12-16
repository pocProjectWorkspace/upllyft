import { Controller, Get, Request, UseGuards } from '@nestjs/common';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { AdminService } from './admin.service';

/**
 * PDPL data-access request, self-service: the signed-in user downloads their own data
 * (Settings → "Download my data"). Same export the admin console produces for a user,
 * audited the same way, minus clinicians' unsigned draft notes.
 *
 * Lives in AdminModule (not UsersModule) because AdminModule already imports UsersModule.
 */
@Controller('users')
@UseGuards(JwtAuthGuard)
export class SelfDataExportController {
  constructor(private readonly admin: AdminService) {}

  @Get('me/data')
  exportMyData(@Request() req: any) {
    return this.admin.exportUserData(req.user.id, req.user.id, { includeDraftNotes: false });
  }
}
