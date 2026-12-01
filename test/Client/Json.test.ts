import gybInit from '../../src/Client';
import gybsonRefresh from '../Gen';
import { buildDBSchemas, closeConnection } from '../Setup/build-test-db';
import { Connection } from '../../src/Generator/Introspection';
import { describeif } from '../Setup/helpers';
import { DB } from '../Setup/test.env';

describeif(DB() === 'mysql')('JSON columns', () => {
    const settings = { theme: 'dark', sizes: [1, 2] };
    let connection: Connection;
    beforeAll(async () => {
        connection = await buildDBSchemas();
    });
    afterEach(() => gybInit.close());
    afterAll(async () => {
        await closeConnection();
    });

    it('reads JSON as a parsed value on mysql2', async () => {
        gybInit.init(connection);
        const gybson = gybsonRefresh();
        const team_id = await gybson.Teams.insert({
            values: { name: 't', settings: JSON.stringify(settings) },
        });
        const team = await gybson.Teams.oneByTeamId({ team_id });
        expect(team?.settings).toEqual(settings);
    });
    it('reads JSON as a string with jsonStrings, as the mysql driver did', async () => {
        gybInit.init({
            ...connection,
            connection: { ...connection.connection, jsonStrings: true },
        });
        const gybson = gybsonRefresh();
        const team_id = await gybson.Teams.insert({
            values: { name: 't', settings: JSON.stringify(settings) },
        });
        const team = await gybson.Teams.oneByTeamId({ team_id });
        expect(typeof team?.settings).toBe('string');
        expect(JSON.parse(team?.settings as string)).toEqual(settings);
    });
    it('stores a plain object written to a JSON column as JSON', async () => {
        gybInit.init(connection);
        const gybson = gybsonRefresh();
        const team_id = await gybson.Teams.insert({ values: { name: 't', settings } });
        const team = await gybson.Teams.oneByTeamId({ team_id });
        // only the write is under test here; the read shape depends on the driver (see above)
        const stored = team?.settings;
        expect(typeof stored === 'string' ? JSON.parse(stored) : stored).toEqual(settings);
    });
});
