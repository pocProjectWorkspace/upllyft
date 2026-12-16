import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { v4 as uuid } from 'uuid';
import { StorageService } from '../common/storage/storage.service';
import { buildImagePrompt } from './constants/prompts';
import { WORKSHEET_IMAGE_BUCKET, worksheetFileRef } from './worksheet-files';

export interface GeneratedImage {
  /** A `worksheet-images/...` file reference (see worksheet-files.ts), or '' on failure. */
  imageUrl: string;
  prompt: string;
  altText: string;
}

@Injectable()
export class WorksheetImageService {
  private readonly logger = new Logger(WorksheetImageService.name);
  private readonly falApiKey: string;

  constructor(
    private readonly configService: ConfigService,
    private readonly storage: StorageService,
  ) {
    this.falApiKey = this.configService.get<string>('FAL_KEY', '');
  }

  async generateImage(params: {
    activityImagePrompt: string;
    altText: string;
    interests: string;
    setting: string;
    ageMonths: number;
    colorMode: string;
  }): Promise<GeneratedImage> {
    const prompt = buildImagePrompt({
      activityImagePrompt: params.activityImagePrompt,
      interests: params.interests,
      setting: params.setting,
      ageMonths: params.ageMonths,
      colorMode: params.colorMode,
    });

    this.logger.log(`Generating image: "${params.altText}"`);

    try {
      if (!this.falApiKey) {
        throw new Error('FAL_KEY is not configured.');
      }

      const response = await fetch('https://fal.run/fal-ai/flux/schnell', {
        method: 'POST',
        headers: {
          'Authorization': `Key ${this.falApiKey}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          prompt,
          image_size: 'square_hd',
          num_inference_steps: 4,
          num_images: 1,
          enable_safety_checker: true,
        }),
      });

      if (!response.ok) {
        const errorText = await response.text();
        throw new Error(`Fal.ai request failed: ${response.status} ${errorText}`);
      }

      const data = await response.json() as { images?: Array<{ url: string }> };
      const generatedImageUrl = data.images?.[0]?.url;

      if (!generatedImageUrl) {
        throw new Error('No image URL in Fal.ai response');
      }

      // Download the image and upload to Supabase
      const imageUrl = await this.uploadToSupabase(generatedImageUrl);

      return {
        imageUrl,
        prompt,
        altText: params.altText,
      };
    } catch (error) {
      this.logger.error(`Image generation failed: ${error.message}`);
      // Return a placeholder rather than failing the entire worksheet
      return {
        imageUrl: '',
        prompt,
        altText: params.altText,
      };
    }
  }

  async generateImagesForWorksheet(params: {
    activities: Array<{
      id: string;
      imagePrompt: string;
      name: string;
    }>;
    interests: string;
    setting: string;
    ageMonths: number;
    colorMode: string;
    maxImages?: number;
  }): Promise<Map<string, GeneratedImage>> {
    const maxImages = params.maxImages ?? 5;
    const activitiesToProcess = params.activities.slice(0, maxImages);
    const results = new Map<string, GeneratedImage>();

    // Generate images sequentially to respect rate limits
    for (const activity of activitiesToProcess) {
      const image = await this.generateImage({
        activityImagePrompt: activity.imagePrompt,
        altText: `Illustration for activity: ${activity.name}`,
        interests: params.interests,
        setting: params.setting,
        ageMonths: params.ageMonths,
        colorMode: params.colorMode,
      });
      results.set(activity.id, image);
    }

    return results;
  }

  /** Copies the generated image into the private bucket and returns its file reference. */
  private async uploadToSupabase(imageUrl: string): Promise<string> {
    // Download from Fal.ai temporary URL
    const response = await fetch(imageUrl);
    if (!response.ok) {
      throw new Error(`Failed to download image: ${response.statusText}`);
    }

    const buffer = Buffer.from(await response.arrayBuffer());
    const fileName = `${uuid()}.png`;
    const filePath = `generated/${fileName}`;

    await this.storage.uploadPrivate(WORKSHEET_IMAGE_BUCKET, filePath, buffer, 'image/png');
    return worksheetFileRef(WORKSHEET_IMAGE_BUCKET, filePath);
  }
}
