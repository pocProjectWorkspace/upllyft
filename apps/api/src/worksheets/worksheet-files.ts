import {
  CallHandler,
  ExecutionContext,
  Injectable,
  NestInterceptor,
} from '@nestjs/common';
import { Observable, from } from 'rxjs';
import { mergeMap } from 'rxjs/operators';
import { StorageService } from '../common/storage/storage.service';

/**
 * Worksheet files live in PRIVATE buckets. Their rows (Worksheet.pdfUrl / previewUrl,
 * WorksheetImage.imageUrl) store a reference of the form `<bucket>/<path>`, never a
 * URL: a public URL to a private bucket answers "Bucket not found". References are
 * turned into short-lived signed URLs on the way out (SignWorksheetFilesInterceptor)
 * or when a server-side consumer needs to fetch the file (Api2Pdf rendering).
 *
 * Keeping the bucket in the reference makes it self-describing, so clones and
 * versions can copy it verbatim and the interceptor needs no per-field mapping.
 */
export const WORKSHEET_PDF_BUCKET = 'worksheet-pdfs';
export const WORKSHEET_IMAGE_BUCKET = 'worksheet-images';
const WORKSHEET_BUCKETS = [WORKSHEET_PDF_BUCKET, WORKSHEET_IMAGE_BUCKET] as const;

/** Links handed to clients; TanStack's 30-minute gcTime stays well inside this. */
export const CLIENT_LINK_TTL_SECONDS = 60 * 60;

const REF_PATTERN = new RegExp(`^(${WORKSHEET_BUCKETS.join('|')})/(\\S+)$`);

export function worksheetFileRef(bucket: string, path: string): string {
  return `${bucket}/${path}`;
}

/** Splits a stored reference; null for legacy absolute URLs, empty strings and anything else. */
export function parseWorksheetFileRef(value: unknown): { bucket: string; path: string } | null {
  if (typeof value !== 'string') return null;
  const m = REF_PATTERN.exec(value);
  return m ? { bucket: m[1], path: m[2] } : null;
}

/** Only arrays and plain objects are walked; Dates, Decimals, Buffers and the like pass through. */
function isPlainObject(value: unknown): value is Record<string, unknown> {
  if (!value || typeof value !== 'object') return false;
  const proto = Object.getPrototypeOf(value);
  return proto === Object.prototype || proto === null;
}

/** Every distinct file reference anywhere inside a response body. */
export function collectWorksheetFileRefs(body: unknown, refs = new Set<string>()): Set<string> {
  if (Array.isArray(body)) {
    for (const item of body) collectWorksheetFileRefs(item, refs);
  } else if (isPlainObject(body)) {
    for (const value of Object.values(body)) collectWorksheetFileRefs(value, refs);
  } else if (parseWorksheetFileRef(body)) {
    refs.add(body as string);
  }
  return refs;
}

/**
 * Copy of `body` with each reference replaced by its signed URL. A reference that could
 * not be signed becomes null, so clients see "no file" rather than a dead link.
 */
export function replaceWorksheetFileRefs<T>(body: T, signed: Map<string, string>): T {
  if (Array.isArray(body)) return body.map((item) => replaceWorksheetFileRefs(item, signed)) as T;
  if (isPlainObject(body)) {
    const out: Record<string, unknown> = {};
    for (const [key, value] of Object.entries(body)) out[key] = replaceWorksheetFileRefs(value, signed);
    return out as T;
  }
  if (parseWorksheetFileRef(body)) return (signed.get(body as string) ?? null) as T;
  return body;
}

@Injectable()
export class WorksheetFilesService {
  constructor(private readonly storage: StorageService) {}

  /** Signed URLs for a set of references, keyed by reference. One request per bucket. */
  async sign(refs: Iterable<string>, ttlSeconds = CLIENT_LINK_TTL_SECONDS): Promise<Map<string, string>> {
    const byBucket = new Map<string, string[]>();
    for (const ref of refs) {
      const parsed = parseWorksheetFileRef(ref);
      if (!parsed) continue;
      const paths = byBucket.get(parsed.bucket) ?? [];
      paths.push(parsed.path);
      byBucket.set(parsed.bucket, paths);
    }

    const out = new Map<string, string>();
    await Promise.all(
      [...byBucket].map(async ([bucket, paths]) => {
        const urls = await this.storage.signedUrls(bucket, paths, ttlSeconds);
        for (const [path, url] of urls) out.set(worksheetFileRef(bucket, path), url);
      }),
    );
    return out;
  }

  /** A fetchable URL for one stored value: signed for a reference, unchanged otherwise. */
  async resolve(value: string | null | undefined, ttlSeconds = CLIENT_LINK_TTL_SECONDS): Promise<string | null> {
    if (!value) return null;
    if (!parseWorksheetFileRef(value)) return value;
    return (await this.sign([value], ttlSeconds)).get(value) ?? null;
  }

  async signBody<T>(body: T): Promise<T> {
    const refs = collectWorksheetFileRefs(body);
    if (!refs.size) return body;
    return replaceWorksheetFileRefs(body, await this.sign(refs));
  }
}

/** Replaces worksheet file references in a controller's JSON responses with signed URLs. */
@Injectable()
export class SignWorksheetFilesInterceptor implements NestInterceptor {
  constructor(private readonly files: WorksheetFilesService) {}

  intercept(_context: ExecutionContext, next: CallHandler): Observable<unknown> {
    return next.handle().pipe(mergeMap((body) => from(this.files.signBody(body))));
  }
}
