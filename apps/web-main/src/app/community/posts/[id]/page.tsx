import type { Metadata } from 'next';
import PostDetailClient from './post-detail-client';

// NEXT_PUBLIC_API_URL is the API *origin* (no /api) — same convention as lib/server-user.ts.
// Using it as the base sent /posts/:id to the API root, which 404s, so every shared post
// link lost its title and preview.
const API_ORIGIN = process.env.API_INTERNAL_URL || process.env.NEXT_PUBLIC_API_URL || 'http://localhost:3001';

export async function generateMetadata({
  params,
}: {
  params: Promise<{ id: string }>;
}): Promise<Metadata> {
  const { id } = await params;

  try {
    const res = await fetch(`${API_ORIGIN}/api/posts/${id}`, {
      next: { revalidate: 60 },
    });

    if (!res.ok) {
      return { title: 'Post | Upllyft Community' };
    }

    const post = await res.json();
    const description = post.content?.substring(0, 160) || '';

    return {
      title: `${post.title} | Upllyft Community`,
      description,
      openGraph: {
        title: post.title,
        description,
        url: `/community/posts/${id}`,
        siteName: 'Upllyft Community',
        type: 'article',
        ...(post.author?.name ? { authors: [post.author.name] } : {}),
      },
      twitter: {
        card: 'summary',
        title: post.title,
        description,
      },
    };
  } catch {
    return { title: 'Post | Upllyft Community' };
  }
}

export default function PostDetailPage() {
  return <PostDetailClient />;
}
