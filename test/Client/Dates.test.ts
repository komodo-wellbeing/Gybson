import gybInit from '../../src/Client';
import gybsonRefresh, { Gybson } from '../Gen';
import { seed, SeedIds } from '../Setup/seed';
import { buildDBSchemas, closeConnection, knex } from '../Setup/build-test-db';
import { describeif } from '../Setup/helpers';
import { DB } from '../Setup/test.env';

// The apps store UTC and run with timezone 'Z'; developers' machines are not on UTC
describeif(DB() === 'mysql')('Dates on a non-UTC host', () => {
    const originalTz = process.env.TZ;
    const created = new Date('2026-12-01T03:04:05.000Z');
    let gybson: Gybson;
    let ids: SeedIds;
    let post_id: number;
    beforeAll(async () => {
        process.env.TZ = 'Pacific/Auckland';
        const connection = await buildDBSchemas();
        gybInit.init({ ...connection, connection: { ...connection.connection, timezone: 'Z' } });
        gybson = gybsonRefresh();
        ids = await seed(gybson);
        post_id = await gybson.Posts.insert({
            values: { author: 'a', author_id: ids.user1Id, message: 'm', created },
        });
    });
    afterAll(async () => {
        if (originalTz === undefined) delete process.env.TZ;
        else process.env.TZ = originalTz;
        await gybInit.close();
        await closeConnection();
    });

    it('reads back the same instant it wrote', async () => {
        const post = await gybson.Posts.oneByPostId({ post_id });
        expect(post?.created?.toISOString()).toBe(created.toISOString());
    });
    it('stores the UTC wall-clock time, so SQL and Cube read UTC', async () => {
        const [rows] = await knex().raw(
            "select date_format(created, '%Y-%m-%d %H:%i:%s') as created from posts where post_id = ?",
            [post_id],
        );
        expect(rows[0].created).toBe('2026-12-01 03:04:05');
    });
    it('upserts a date as the same UTC wall-clock time as insert', async () => {
        const upserted = new Date('2026-12-02T03:04:05.000Z');
        await gybson.Posts.upsert({
            values: {
                post_id,
                author: 'a',
                author_id: ids.user1Id,
                message: 'm',
                created: upserted,
            },
            updateColumns: { created: true },
        });
        const [rows] = await knex().raw(
            "select date_format(created, '%Y-%m-%d %H:%i:%s') as created from posts where post_id = ?",
            [post_id],
        );
        expect(rows[0].created).toBe('2026-12-02 03:04:05');
        // put it back for the other tests
        await gybson.Posts.update({ values: { created }, where: { post_id } });
    });
    it('filters by a date with an operator', async () => {
        const gte = await gybson.Posts.findMany({ where: { post_id, created: { gte: created } } });
        const gt = await gybson.Posts.findMany({ where: { post_id, created: { gt: created } } });
        expect(gte).toHaveLength(1);
        expect(gt).toHaveLength(0);
    });
});
