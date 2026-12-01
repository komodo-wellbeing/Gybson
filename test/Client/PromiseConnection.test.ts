import mysql from 'mysql2/promise';
import gybInit from '../../src/Client';
import gybsonRefresh, { Gybson } from '../Gen';
import { seed, SeedIds } from '../Setup/seed';
import { buildDBSchemas, closeConnection } from '../Setup/build-test-db';
import { describeif } from '../Setup/helpers';
import { DB } from '../Setup/test.env';

// Apps pass their own mysql2/promise pool connections into Gybson, often mid-transaction
describeif(DB() === 'mysql')('Passing a mysql2/promise connection', () => {
    let ids: SeedIds;
    let gybson: Gybson;
    let pool: mysql.Pool;
    beforeAll(async () => {
        const connection = await buildDBSchemas();
        await gybInit.init(connection);
        pool = mysql.createPool(connection.connection);
    });
    afterAll(async () => {
        await pool.end();
        await closeConnection();
        await gybInit.close();
    });
    beforeEach(async () => {
        gybson = gybsonRefresh();
        ids = await seed(gybson);
    });

    it('runs queries on that connection, inside its open transaction', async () => {
        const connection = await pool.getConnection();
        await connection.beginTransaction();
        await gybson.Users.update({
            connection,
            values: { first_name: 'inside' },
            where: { user_id: ids.user1Id },
        });
        const [inside] = await gybson.Users.findMany({
            connection,
            where: { user_id: ids.user1Id },
        });
        await connection.rollback();
        connection.release();

        const [after] = await gybson.Users.findMany({ where: { user_id: ids.user1Id } });
        expect(inside.first_name).toBe('inside');
        expect(after.first_name).toBe('John');
    });
    it('can insert on that connection', async () => {
        const connection = await pool.getConnection();
        const postId = await gybson.Posts.insert({
            connection,
            values: { author: 'a', author_id: ids.user1Id, message: 'm' },
        });
        connection.release();
        expect(postId).toBeGreaterThan(0);
    });
    it('can upsert on that connection and returns the id of the existing row', async () => {
        const connection = await pool.getConnection();
        await connection.beginTransaction();
        const postId = await gybson.Posts.upsert({
            connection,
            values: {
                post_id: ids.post1Id,
                author: 'a',
                author_id: ids.user1Id,
                message: 'upserted',
            },
            updateColumns: { message: true },
        });
        const [inside] = await gybson.Posts.findMany({
            connection,
            where: { post_id: ids.post1Id },
        });
        await connection.rollback();
        connection.release();

        expect(postId).toBe(ids.post1Id);
        expect(inside.message).toBe('upserted');
    });
    it('can soft delete and delete on that connection', async () => {
        const connection = await pool.getConnection();
        await connection.beginTransaction();
        await gybson.Posts.softDelete({ connection, where: { post_id: ids.post1Id } });
        await gybson.Posts.delete({ connection, where: { post_id: ids.post2Id } });
        const inside = await gybson.Posts.findMany({
            connection,
            where: { post_id: { in: [ids.post1Id, ids.post2Id] } },
            includeDeleted: true,
        });
        await connection.rollback();
        connection.release();

        expect(inside).toEqual([expect.objectContaining({ post_id: ids.post1Id, deleted: 1 })]);
    });
});
