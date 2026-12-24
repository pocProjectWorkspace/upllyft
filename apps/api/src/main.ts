import { NestFactory, HttpAdapterHost } from '@nestjs/core';
import { ValidationPipe, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { SwaggerModule, DocumentBuilder } from '@nestjs/swagger';
import { AppModule } from './app.module';
import { AllExceptionsFilter } from './common/filters/all-exceptions.filter';
import session from 'express-session';
import passport from 'passport';
import cookieParser from 'cookie-parser';
import compression from 'compression';
import { json, urlencoded } from 'express';
import { resolveRedisUrl } from './common/redis/redis.config';
import { RedisIoAdapter } from './common/redis/redis-io.adapter';

async function bootstrap() {
  const logger = new Logger('Bootstrap');

  const app = await NestFactory.create(AppModule, {
    logger: ['error', 'warn', 'log', 'debug'],
  });

  // Global exception filter for better logging
  const httpAdapterHost = app.get(HttpAdapterHost);
  app.useGlobalFilters(new AllExceptionsFilter(httpAdapterHost));

  const configService = app.get(ConfigService);
  const port = configService.get<number>('PORT', 3001);
  const nodeEnv = configService.get<string>('NODE_ENV', 'development');

  // Simple session secret
 // const sessionSecret = configService.get<string>('SESSION_SECRET') || 'dev-secret-change-in-production';
  const sessionSecret = configService.get<string>('SESSION_SECRET');
if (!sessionSecret && nodeEnv === 'production') {
  logger.error('❌ SESSION_SECRET is not set in production!');
  process.exit(1);
}

  // Refuse to start in production without the auth secrets set. Missing values
  // otherwise silently activate guessable/shared fallbacks in the token paths.
  if (nodeEnv === 'production') {
    const requiredSecrets = ['JWT_SECRET', 'JWT_REFRESH_SECRET'];
    const missing = requiredSecrets.filter((key) => !configService.get<string>(key));
    if (missing.length > 0) {
      logger.error(`❌ Missing required secrets in production: ${missing.join(', ')}`);
      process.exit(1);
    }
  }

  // Global prefix
  app.setGlobalPrefix('api', {
    exclude: ['health', ''],
  });

  // Socket.IO across replicas: when Redis is configured, room emits are
  // fanned out over Redis pub/sub so a notification raised on one API
  // instance reaches sockets on every instance (PERFORMANCE_AUDIT.md #30).
  const redisUrl = resolveRedisUrl(configService);
  if (redisUrl) {
    const ioAdapter = new RedisIoAdapter(app, redisUrl);
    try {
      await ioAdapter.connect();
      app.useWebSocketAdapter(ioAdapter);
    } catch (err) {
      logger.warn(`Redis unavailable (${(err as Error).message}); Socket.IO stays in-process`);
    }
  } else {
    logger.log('REDIS_URL / REDIS_HOST not set; Socket.IO and throttler stay in-process (single replica only)');
  }

  // Response compression (gzip/deflate) for JSON and text bodies over 1 KB.
  // SSE streams (text/event-stream) are excluded so tokens are not buffered.
  app.use(
    compression({
      threshold: 1024,
      filter: (req, res) => {
        const type = String(res.getHeader('Content-Type') || '');
        if (type.includes('text/event-stream')) return false;
        return compression.filter(req, res);
      },
    }),
  );

  // Cookie parser
  app.use(cookieParser(sessionSecret));

  // Session configuration. The API is JWT-authenticated; server sessions are
  // only needed by the Google OAuth handshake and the registration captcha,
  // so the session store and passport.session() are mounted on those route
  // prefixes only instead of running (and allocating) on every request.
  const sessionMiddleware = session({
    secret: sessionSecret,
    name: 'session',
    resave: false,
    saveUninitialized: false,
    cookie: {
      maxAge: 24 * 60 * 60 * 1000, // 24 hours
      httpOnly: true,
      secure: nodeEnv === 'production',
      sameSite: nodeEnv === 'production' ? 'none' : 'lax',
    },
  });
  const SESSION_PATHS = ['/api/auth', '/api/captcha'];
  for (const path of SESSION_PATHS) {
    app.use(path, sessionMiddleware);
  }
  logger.log(`✅ Session middleware configured for ${SESSION_PATHS.join(', ')}`);

  // Initialize Passport (JWT strategy needs initialize on every route; the
  // session-backed user deserialisation only on the OAuth routes).
  app.use(passport.initialize());
  for (const path of SESSION_PATHS) {
    app.use(path, passport.session());
  }
  // Body limits. Files go through multer (multipart), and the web/mobile
  // clients never send data URLs as JSON, so 1 MB covers every JSON route.
  // Admin bulk imports keep the old 10 MB ceiling; these must be mounted
  // before the global parser so they win for their prefix.
  const LARGE_BODY_PATHS = ['/api/crisis', '/api/admin'];
  for (const path of LARGE_BODY_PATHS) {
    app.use(path, json({ limit: '10mb' }));
  }
  app.use(json({ limit: '1mb' }));
  app.use(urlencoded({ extended: true, limit: '1mb' }));

  // Passport serialization (required for Google OAuth session flow)
  passport.serializeUser((user: any, done: any) => {
    done(null, user);
  });
  passport.deserializeUser((user: any, done: any) => {
    done(null, user);
  });

  // Enable trust proxy for secure cookies behind proxies (Heroku, Vercel, Nginx, etc.)
  // This is critical for 'secure: true' cookies and session handling in production
  (app.getHttpAdapter().getInstance() as any).set('trust proxy', 1);

  // CORS - Restrict to Upllyft product domains + local dev. Additional origins
  // (e.g. a specific Vercel preview URL) can be supplied via CORS_EXTRA_ORIGINS
  // as a comma-separated list, rather than allowing any *.vercel.app / *.railway.app
  // origin — which, paired with credentials:true, is a credentialed cross-origin risk.
  const extraOrigins = (configService.get<string>('CORS_EXTRA_ORIGINS') || '')
    .split(',')
    .map((origin) => origin.trim())
    .filter(Boolean);

  app.enableCors({
    origin: [
      /\.upllyft\.com$/,
      /\.safehaven-upllyft\.com$/,
      'http://localhost:3000', // web-main (the hub; all product sections live under it)
      'http://localhost:3008', // landing
      'http://localhost:3010', // web-orgs (Upllyft for Organisations)
      ...extraOrigins,
    ],
    credentials: true,
    methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
    allowedHeaders: ['Content-Type', 'Authorization', 'Cookie', 'X-Requested-With'],
    exposedHeaders: ['Set-Cookie'],
  });
  logger.log(`✅ CORS enabled for Upllyft origins (${extraOrigins.length} extra from env)`);

  // Simple validation pipe
  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true,
      transform: true,
      transformOptions: {
        enableImplicitConversion: true,
      },
    }),
  );
  logger.log('✅ Global validation pipe configured');

  // Health check
  app.getHttpAdapter().get('/health', (req, res) => {
    res.json({
      status: 'ok',
      timestamp: new Date().toISOString(),
    });
  });

  // Swagger documentation
  const config = new DocumentBuilder()
    .setTitle('Upllyft API')
    .setDescription('Upllyft Platform API')
    .setVersion('1.0')
    .addBearerAuth()
    .addTag('auth', 'Authentication endpoints')
    .addTag('users', 'User management')
    .addTag('posts', 'Posts and discussions')
    .addTag('questions', 'Q&A system')
    .addTag('answers', 'Answers to questions')
    .addTag('comments', 'Comments on posts')
    .addTag('votes', 'Voting system')
    .addTag('bookmarks', 'Bookmark management')
    .addTag('ai', 'AI-powered features')
    .build();

  const document = SwaggerModule.createDocument(app, config);
  SwaggerModule.setup('api/docs', app, document, {
    swaggerOptions: {
      persistAuthorization: true,
    },
  });

  const appUrl = nodeEnv === 'production'
  ? (configService.get<string>('BACKEND_URL') || 'https://upllyftapi-production.up.railway.app')
  : `http://localhost:${port}`;
  logger.log(`📚 Swagger documentation: ${appUrl}/api/docs`);
  logger.log(`🔍 Environment check: PORT=${port}, NODE_ENV=${nodeEnv}, SESSION_SECRET=${sessionSecret ? 'SET' : 'MISSING'}`);

  // Start server
  try {
    await app.listen(port, '0.0.0.0');
    logger.log(`🚀 Application listening on 0.0.0.0:${port}`);
  } catch (err) {
    logger.error(`❌ Failed to listen on port ${port}: ${err.message}`, err.stack);
    process.exit(1);
  }
app.enableShutdownHooks();
  // Change the final log lines to:
logger.log(`🚀 Application running on: ${appUrl}`);
logger.log(`📍 Environment: ${nodeEnv}`);
logger.log(`📚 API endpoints: ${appUrl}/api`);
logger.log(`🏥 Upllyft Backend Service Started Successfully`);
}

bootstrap().catch((error) => {
  console.error('❌ Failed to start application:', error);
  process.exit(1);
});
