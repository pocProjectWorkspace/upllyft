import { Injectable, Logger } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';

/**
 * Platform-wide switches edited on Admin → System settings, stored as one JSON document on
 * the single `platform_settings` row. Mirrors `SystemSettings` in
 * apps/web-main/src/lib/api/admin.ts — change one, change the other.
 *
 * Enforced today: registrationEnabled (auth register), maxPostLength (posts),
 * maxCommentLength (comments). The rest are stored for the console and not yet read.
 */
export interface SystemSettings {
  siteName: string;
  siteDescription: string;
  maintenanceMode: boolean;
  registrationEnabled: boolean;
  aiEnabled: boolean;
  aiProvider: string;
  aiModel: string;
  maxTokensPerRequest: number;
  enableAutoModeration: boolean;
  moderationThreshold: number;
  requireEmailVerification: boolean;
  require2FA: boolean;
  sessionTimeout: number;
  maxLoginAttempts: number;
  maxPostLength: number;
  maxCommentLength: number;
  allowFileUploads: boolean;
  maxFileSize: number;
  allowedFileTypes: string[];
  emailNotifications: boolean;
  pushNotifications: boolean;
  digestFrequency: string;
}

export const DEFAULT_SYSTEM_SETTINGS: SystemSettings = {
  siteName: 'Upllyft',
  siteDescription: 'Empowering the neurodivergent community',
  maintenanceMode: false,
  registrationEnabled: true,
  aiEnabled: true,
  aiProvider: 'openai',
  aiModel: 'gpt-5',
  maxTokensPerRequest: 4096,
  enableAutoModeration: true,
  moderationThreshold: 0.7,
  requireEmailVerification: true,
  require2FA: false,
  sessionTimeout: 24,
  maxLoginAttempts: 5,
  maxPostLength: 10000,
  maxCommentLength: 2000,
  allowFileUploads: true,
  maxFileSize: 10,
  allowedFileTypes: ['image/png', 'image/jpeg', 'application/pdf'],
  emailNotifications: true,
  pushNotifications: true,
  digestFrequency: 'weekly',
};

/** Replicas re-read at most this often, so a change reaches every instance within it. */
const CACHE_MS = 30_000;

@Injectable()
export class SystemSettingsService {
  private readonly logger = new Logger(SystemSettingsService.name);
  private cache: { value: SystemSettings; at: number } | null = null;

  constructor(private readonly prisma: PrismaService) {}

  async get(): Promise<SystemSettings> {
    if (this.cache && Date.now() - this.cache.at < CACHE_MS) return this.cache.value;
    let stored: Partial<SystemSettings> = {};
    try {
      const row = await this.prisma.platformSettings.findFirst({ select: { systemSettings: true } });
      stored = (row?.systemSettings as Partial<SystemSettings> | null) ?? {};
    } catch (error) {
      // A settings read must never take a feature down: fall back to defaults.
      this.logger.error(`Could not read system settings: ${(error as Error).message}`);
    }
    const value = { ...DEFAULT_SYSTEM_SETTINGS, ...pick(stored) };
    this.cache = { value, at: Date.now() };
    return value;
  }

  /** Merges `patch` into the stored settings (unknown keys are dropped) and returns the result. */
  async update(patch: Partial<SystemSettings>): Promise<SystemSettings> {
    const next = { ...(await this.getUncached()), ...pick(patch) };
    const json = next as unknown as Prisma.InputJsonValue;
    const row = await this.prisma.platformSettings.findFirst({ select: { id: true } });
    if (row) {
      await this.prisma.platformSettings.update({ where: { id: row.id }, data: { systemSettings: json } });
    } else {
      await this.prisma.platformSettings.create({ data: { systemSettings: json } });
    }
    this.cache = { value: next, at: Date.now() };
    return next;
  }

  private async getUncached(): Promise<SystemSettings> {
    this.cache = null;
    return this.get();
  }
}

function pick(input: Partial<SystemSettings>): Partial<SystemSettings> {
  const out: Partial<SystemSettings> = {};
  for (const key of Object.keys(DEFAULT_SYSTEM_SETTINGS) as (keyof SystemSettings)[]) {
    if (input?.[key] !== undefined) (out as Record<string, unknown>)[key] = input[key];
  }
  return out;
}
