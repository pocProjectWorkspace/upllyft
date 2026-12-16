import { StorageService } from '../common/storage/storage.service';
import {
  collectWorksheetFileRefs,
  parseWorksheetFileRef,
  replaceWorksheetFileRefs,
  worksheetFileRef,
  WorksheetFilesService,
} from './worksheet-files';

const PDF = 'worksheet-pdfs/generated/a.pdf';
const PREVIEW = 'worksheet-images/previews/a-preview.png';
const IMAGE = 'worksheet-images/generated/b.png';

describe('parseWorksheetFileRef', () => {
  it('splits a reference into bucket and path', () => {
    expect(parseWorksheetFileRef(PDF)).toEqual({ bucket: 'worksheet-pdfs', path: 'generated/a.pdf' });
    expect(parseWorksheetFileRef(worksheetFileRef('worksheet-images', 'x/y.png'))).toEqual({
      bucket: 'worksheet-images',
      path: 'x/y.png',
    });
  });

  it('ignores legacy URLs, other buckets, empty values and prose', () => {
    expect(parseWorksheetFileRef('https://x.supabase.co/storage/v1/object/public/worksheet-pdfs/generated/a.pdf')).toBeNull();
    expect(parseWorksheetFileRef('avatars/u1.png')).toBeNull();
    expect(parseWorksheetFileRef('')).toBeNull();
    expect(parseWorksheetFileRef(null)).toBeNull();
    expect(parseWorksheetFileRef('worksheet-images/ has a space')).toBeNull();
  });
});

describe('collect / replace', () => {
  const body = {
    id: 'w1',
    pdfUrl: PDF,
    previewUrl: PREVIEW,
    createdAt: new Date('2026-12-16T00:00:00Z'),
    images: [{ imageUrl: IMAGE }, { imageUrl: '' }],
    legacy: 'https://cdn.example.com/old.png',
    worksheet: { previewUrl: PREVIEW },
  };

  it('finds every distinct reference, however deeply nested', () => {
    expect([...collectWorksheetFileRefs(body)].sort()).toEqual([IMAGE, PDF, PREVIEW].sort());
  });

  it('swaps references for signed URLs, leaves everything else, and nulls what could not be signed', () => {
    const signed = new Map([
      [PDF, 'https://signed/pdf'],
      [PREVIEW, 'https://signed/preview'],
    ]);
    const out = replaceWorksheetFileRefs(body, signed);

    expect(out.pdfUrl).toBe('https://signed/pdf');
    expect(out.worksheet.previewUrl).toBe('https://signed/preview');
    expect(out.images[0].imageUrl).toBeNull(); // missing from storage → no dead link
    expect(out.images[1].imageUrl).toBe('');
    expect(out.legacy).toBe(body.legacy);
    expect(out.createdAt).toBe(body.createdAt); // class instances pass through untouched
    expect(body.pdfUrl).toBe(PDF); // input not mutated
  });
});

describe('WorksheetFilesService', () => {
  const signedUrls = jest.fn(async (bucket: string, paths: string[]) =>
    new Map(paths.map((p) => [p, `https://signed/${bucket}/${p}`])),
  );
  const files = new WorksheetFilesService({ signedUrls } as unknown as StorageService);

  beforeEach(() => signedUrls.mockClear());

  it('signs with one storage call per bucket', async () => {
    const out = await files.sign([PDF, PREVIEW, IMAGE, PREVIEW, 'https://legacy']);

    expect(signedUrls).toHaveBeenCalledTimes(2);
    expect(signedUrls).toHaveBeenCalledWith('worksheet-pdfs', ['generated/a.pdf'], 3600);
    expect(out.get(IMAGE)).toBe('https://signed/worksheet-images/generated/b.png');
    expect(out.has('https://legacy')).toBe(false);
  });

  it('resolve() passes legacy URLs and empty values through without calling storage', async () => {
    expect(await files.resolve('https://legacy/file.pdf')).toBe('https://legacy/file.pdf');
    expect(await files.resolve('')).toBeNull();
    expect(await files.resolve(null)).toBeNull();
    expect(signedUrls).not.toHaveBeenCalled();
  });

  it('signBody() skips storage entirely when a response has no references', async () => {
    const body = { items: [{ id: 1, title: 'x' }] };
    expect(await files.signBody(body)).toBe(body);
    expect(signedUrls).not.toHaveBeenCalled();
  });
});
