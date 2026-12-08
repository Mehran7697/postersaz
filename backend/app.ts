import 'reflect-metadata';
import { randomUUID, timingSafeEqual } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import {
  BadRequestException, Body, CanActivate, Controller, ExecutionContext,
  Get, Header, Inject, Injectable, NotFoundException, Param, ParseUUIDPipe, Post,
  Put, Query, UnauthorizedException, UseGuards,
} from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { NestExpressApplication } from '@nestjs/platform-express';
import { renderAdmin, renderStudio } from './local-pages';

type ClickOption = { kind: string; label: string; previousLabel?: string };

function clickOptions(snapshot: unknown): ClickOption[] {
  const campaign = snapshot as { settings?: { studentContent?: Record<string, unknown>, permissions?: { studio?: Record<string, unknown> } } } | undefined;
  const content = campaign?.settings?.studentContent ?? {};
  const studio = campaign?.settings?.permissions?.studio ?? {};
  const text = (value: unknown, fallback: string) => typeof value === 'string' && value.trim() ? value.trim() : fallback;
  const option = (kind: string, label: string, previousLabel?: string): ClickOption => ({ kind, label: label.slice(0, 140), previousLabel: previousLabel?.slice(0, 140) });
  const result = [
    option('open', 'باز کردن لینک'), option('start', 'شروع ساخت'),
    option('design', 'انتخاب طرح'), option('download', 'دانلود پوستر'),
    option('out', text(content.share, 'کپی لینک پویش')), option('out', text(content.edit, 'ویرایش')),
    option('out', text(content.close, 'بستن نتیجه و بازگشت به شروع')),
  ];
  if (content.showCards !== false) {
    const defaults = [['never', 'ادامه دادن'], ['dream', 'رؤیاهای بزرگ'], ['team', 'برای دیگران']];
    const cards = content.editorCards;
    if (Array.isArray(cards)) {
      cards.forEach((card, i) => result.push(option('card', text(card?.label, 'کارت ' + (i + 1).toLocaleString('fa-IR')))));
    } else {
      defaults.forEach(([key, label]) => result.push(option('card', text(content[key + 'Label'], label))));
    }
  }
  if (studio.allowColors !== false) {
    ['سبز نئونی','طلایی','قرمز','آبی','بنفش یاسی'].forEach((label, i) =>
      result.push(option('color', text(content['colorLabel' + i], label))));
  }
  if (studio.showText !== false && studio.guidedQuestions !== false) {
    const questions = content.editorQuestions;
    const addAnswer = (i: number, label: string, emoji: string, sub: string) => {
      const prefix = 'سؤال ' + (i + 1).toLocaleString('fa-IR') + ' · ';
      result.push(option('ans', prefix + label, prefix + (emoji + label + sub).trim().replace(/\s+/g, ' ')));
    };
    if (Array.isArray(questions) && questions.length) {
      result.push(option('questions', 'پاسخ سؤال‌ها'));
      questions.forEach((question, i) => {
        if (!Array.isArray(question?.options)) return;
        question.options.forEach((answer: Record<string, unknown>) => {
          if (typeof answer?.label !== 'string' || !answer.label.trim()) return;
          addAnswer(i, answer.label.trim(), text(answer.emoji, ''), text(answer.sub, ''));
        });
      });
    } else if (Array.isArray(content.questionOrder) && content.questionOrder.length) {
      result.push(option('questions', 'پاسخ سؤال‌ها'));
      content.questionOrder.forEach((key, i) => {
        for (let j = 0; j < 4; j++) {
          const label = text(content['q' + key + 'Label' + j], '');
          if (label) addAnswer(i, label, text(content['q' + key + 'Emoji' + j], ''), text(content['q' + key + 'Sub' + j], ''));
        }
      });
    }
  }
  return result;
}

interface Database {
  query(sql: string, values?: unknown[]): Promise<{ rows: Record<string, unknown>[] }>;
}

const DB = Symbol('database');
const ADMIN_TOKEN = Symbol('admin token');

@Injectable()
class LocalAdminGuard implements CanActivate {
  constructor(@Inject(ADMIN_TOKEN) private readonly token: string) {}

  canActivate(context: ExecutionContext) {
    const actual = Buffer.from(context.switchToHttp().getRequest().headers.authorization ?? '');
    const expected = Buffer.from('Bearer ' + this.token);
    if (actual.length !== expected.length || !timingSafeEqual(actual, expected)) {
      throw new UnauthorizedException();
    }
    return true;
  }
}

function readDraft(body: unknown) {
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    throw new BadRequestException('Expected a campaign object');
  }
  const { title, template, settings } = body as Record<string, unknown>;
  if (typeof title !== 'string' || !title.trim() || title.trim().length > 180) {
    throw new BadRequestException('Title must be 1–180 characters');
  }
  if (typeof template !== 'string' || !/^[a-z0-9][a-z0-9-]{0,49}$/.test(template)) {
    throw new BadRequestException('Invalid template identifier');
  }
  if (settings === undefined) return { title: title.trim(), template };
  if (!settings || typeof settings !== 'object' || Array.isArray(settings)) {
    throw new BadRequestException('Invalid campaign settings');
  }
  return { title: title.trim(), template, settings };
}

@Injectable()
class Campaigns {
  constructor(@Inject(DB) readonly database: Database) {}

  async list() {
    const { rows } = await this.database.query(
      'SELECT c.id, c.draft, c.published IS NOT NULL AS "isPublished", c.ended, c.paused, ' +
      'count(r.result_id)::int AS posters, count(DISTINCT r.visitor_id)::int AS participants, ' +
      "(SELECT count(*)::int FROM campaign_events e WHERE e.campaign_id = c.id AND e.kind = 'download') AS downloads " +
      'FROM campaigns c LEFT JOIN poster_results r ON r.campaign_id = c.id ' +
      "GROUP BY c.id ORDER BY c.draft->>'title', c.id",
    );
    return rows;
  }

  async read(id: string) {
    const { rows } = await this.database.query(
      'SELECT published, (SELECT count(DISTINCT visitor_id)::int FROM poster_results WHERE campaign_id = $1) AS participants ' +
      'FROM campaigns WHERE id = $1 AND published IS NOT NULL AND ended = false AND paused = false', [id],
    );
    if (!rows.length) throw new NotFoundException();
    return { id, campaign: rows[0].published, participants: rows[0].participants };
  }
}

@Controller('api/admin/campaigns')
@UseGuards(LocalAdminGuard)
class AdminCampaigns {
  constructor(@Inject(Campaigns) private readonly campaigns: Campaigns) {}

  @Get()
  list() { return this.campaigns.list(); }

  @Get(':id/report')
  async report(@Param('id', ParseUUIDPipe) id: string) {
    const db = this.campaigns.database;
    const { rows } = await db.query('SELECT COALESCE(published, draft) AS snapshot FROM campaigns WHERE id = $1', [id]);
    if (!rows.length) throw new NotFoundException();
    const [summary, days, events, visitors, posters] = await Promise.all([
      db.query(
        'SELECT count(*)::int AS posters, count(DISTINCT visitor_id)::int AS participants FROM poster_results WHERE campaign_id = $1',
        [id],
      ),
      db.query(
        'SELECT d.day::date::text AS day, count(r.result_id)::int AS count FROM ' +
        "generate_series(CURRENT_DATE - 6, CURRENT_DATE, interval '1 day') AS d(day) " +
        'LEFT JOIN poster_results r ON r.campaign_id = $1 AND r.created_at >= d.day ' +
        "AND r.created_at < d.day + interval '1 day' GROUP BY d.day ORDER BY d.day",
        [id],
      ),
      db.query(
        'SELECT kind, label, count(*)::int AS count FROM campaign_events WHERE campaign_id = $1 ' +
        'GROUP BY kind, label ORDER BY count DESC, kind, label',
        [id],
      ),
      db.query(
        'SELECT count(*)::int AS count FROM poster_results WHERE campaign_id = $1 ' +
        'GROUP BY visitor_id ORDER BY count DESC, visitor_id LIMIT 100',
        [id],
      ),
      db.query(
        'SELECT result_id AS id, created_at AS "createdAt", thumbnail FROM poster_results ' +
        'WHERE campaign_id = $1 ORDER BY created_at DESC NULLS LAST, result_id LIMIT 20',
        [id],
      ),
    ]);
    return { ...summary.rows[0], days: days.rows, events: events.rows, clickOptions: clickOptions(rows[0].snapshot), visitors: visitors.rows, postersList: posters.rows };
  }

  @Post()
  async create(@Body() body: unknown) {
    const draft = readDraft(body);
    const id = randomUUID();
    await this.campaigns.database.query('INSERT INTO campaigns (id, draft) VALUES ($1, $2)', [id, draft]);
    return { id, draft };
  }

  @Put(':id')
  async save(@Param('id', ParseUUIDPipe) id: string, @Body() body: unknown) {
    const draft = readDraft(body);
    const { rows } = await this.campaigns.database.query(
      'UPDATE campaigns SET draft = $2 WHERE id = $1 AND ended = false RETURNING id', [id, draft],
    );
    if (!rows.length) throw new NotFoundException();
    return { id, draft };
  }

  @Post(':id/publish')
  async publish(@Param('id', ParseUUIDPipe) id: string, @Body() body?: unknown) {
    const draft = body ? readDraft(body) : undefined;
    const { rows } = await this.campaigns.database.query(
      draft
        ? 'UPDATE campaigns SET published = $2, draft = $2 WHERE id = $1 AND ended = false RETURNING id'
        : 'UPDATE campaigns SET published = draft WHERE id = $1 AND ended = false RETURNING id',
      draft ? [id, draft] : [id],
    );
    if (!rows.length) throw new NotFoundException();
    return { url: '/api/campaigns/' + id };
  }

  @Post(':id/pause')
  pause(@Param('id', ParseUUIDPipe) id: string) { return this.setPaused(id, true); }

  @Post(':id/resume')
  resume(@Param('id', ParseUUIDPipe) id: string) { return this.setPaused(id, false); }

  private async setPaused(id: string, paused: boolean) {
    const { rows } = await this.campaigns.database.query(
      'UPDATE campaigns SET paused = $2 WHERE id = $1 AND published IS NOT NULL AND ended = false RETURNING id',
      [id, paused],
    );
    if (!rows.length) throw new NotFoundException();
    return { id, paused };
  }

  @Post(':id/end')
  async end(@Param('id', ParseUUIDPipe) id: string) {
    const { rows } = await this.campaigns.database.query(
      'UPDATE campaigns SET ended = true WHERE id = $1 AND published IS NOT NULL RETURNING id', [id],
    );
    if (!rows.length) throw new NotFoundException();
    return { id };
  }
}

@Controller('api/campaigns')
class PublicCampaigns {
  constructor(@Inject(Campaigns) private readonly campaigns: Campaigns) {}

  @Post(':id/events/:event')
  async recordEvent(
    @Param('id', ParseUUIDPipe) id: string,
    @Param('event', ParseUUIDPipe) event: string,
    @Body() data?: { kind?: unknown; label?: unknown },
  ) {
    const kind = data?.kind;
    const label = data?.label;
    if (typeof kind !== 'string' || !['open','start','questions','design','download','card','color','ans','out'].includes(kind) ||
        typeof label !== 'string' || !label.trim() || label.length > 140) {
      throw new BadRequestException('Invalid campaign event');
    }
    await this.campaigns.database.query(
      'INSERT INTO campaign_events (campaign_id, event_id, kind, label) ' +
      'SELECT id, $2, $3, $4 FROM campaigns WHERE id = $1 AND published IS NOT NULL AND ended = false AND paused = false ' +
      'FOR SHARE ON CONFLICT DO NOTHING', [id, event, kind, label],
    );
    return { recorded: true };
  }

  @Post(':id/results/:visitor/:result')
  async addResult(
    @Param('id', ParseUUIDPipe) id: string,
    @Param('visitor', ParseUUIDPipe) visitor: string,
    @Param('result', ParseUUIDPipe) result: string,
    @Body() data?: { thumbnail?: unknown },
  ) {
    const thumbnail = data?.thumbnail;
    if (thumbnail !== undefined && (typeof thumbnail !== 'string' || thumbnail.length > 90000 ||
        !/^data:image\/(?:webp|png);base64,[A-Za-z0-9+/=]+$/.test(thumbnail))) {
      throw new BadRequestException('Invalid poster thumbnail');
    }
    await this.campaigns.database.query(
      'INSERT INTO poster_results (campaign_id, visitor_id, result_id, thumbnail) ' +
      'SELECT id, $2, $3, $4 FROM campaigns WHERE id = $1 AND published IS NOT NULL AND ended = false AND paused = false ' +
      'FOR SHARE ON CONFLICT DO NOTHING', [id, visitor, result, thumbnail ?? null],
    );
    const campaign = await this.campaigns.read(id);
    return { participants: campaign.participants };
  }

  @Get(':id')
  read(@Param('id', ParseUUIDPipe) id: string) { return this.campaigns.read(id); }
}

@Controller()
class LocalPages {
  constructor(
    @Inject(ADMIN_TOKEN) private readonly token: string,
    @Inject(Campaigns) private readonly campaigns: Campaigns,
  ) {}

  @Get()
  @Header('Content-Type', 'text/html; charset=utf-8')
  async home(@Query('preview') preview: string) {
    if (preview === '1') return renderStudio({ mode: 'preview' });
    return this.adminPage();
  }

  @Get('admin')
  @Header('Content-Type', 'text/html; charset=utf-8')
  async adminPage() {
    return renderAdmin({ token: this.token, campaigns: await this.campaigns.list() });
  }

  @Get('c/:id')
  @Header('Content-Type', 'text/html; charset=utf-8')
  async student(@Param('id', ParseUUIDPipe) id: string) {
    try {
      return renderStudio({ mode: 'student', ...await this.campaigns.read(id) });
    } catch (error) {
      if (!(error instanceof NotFoundException)) throw error;
      const { rows } = await this.campaigns.database.query(
        'SELECT id FROM campaigns WHERE id = $1 AND paused = true AND ended = false AND published IS NOT NULL', [id],
      );
      return renderStudio({ mode: rows.length ? 'paused' : 'unavailable' });
    }
  }
}

export async function createApp(database: Database, token: string) {
  if (!token.trim()) throw new Error('POSTERSAZ_ADMIN_TOKEN is required');
  const schema = await readFile(join(__dirname, '..', 'schema.sql'), 'utf8');
  for (const statement of schema.split(';').map(sql => sql.trim()).filter(Boolean)) {
    await database.query(statement);
  }
  const app = await NestFactory.create<NestExpressApplication>({
    module: class AppModule {},
    controllers: [AdminCampaigns, PublicCampaigns, LocalPages],
    providers: [
      Campaigns, LocalAdminGuard,
      { provide: DB, useValue: database },
      { provide: ADMIN_TOKEN, useValue: token },
    ],
  }, { logger: false, abortOnError: false, bodyParser: false });
  app.use((req: { headers: { host?: string } }, res: {
    status(n: number): { end(): void };
    setHeader(name: string, value: string): void;
  }, next: () => void) => {
    if (!/^(?:127\.0\.0\.1|localhost)(?::\d+)?$/i.test(req.headers.host ?? '')) {
      res.status(403).end();
      return;
    }
    res.setHeader('Cache-Control', 'no-store');
    next();
  });
  app.useBodyParser('json', { limit: '12mb' });
  return app;
}
