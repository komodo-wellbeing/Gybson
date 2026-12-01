import path from 'path';
import fs from 'fs-extra';
import { readdir } from 'fs/promises';
import ts from 'typescript';
import { generate } from '../../src/Generator';
import { buildDBSchemas, closeConnection } from '../Setup/build-test-db';

describe('generate', () => {
    let outdir: string;
    beforeAll(async () => {
        const connection = await buildDBSchemas();
        // inside the repo so the generated code resolves this repo's node_modules
        outdir = await fs.mkdtemp(path.join(__dirname, '../Gen/check-'));
        await generate(connection, outdir);
    });
    afterAll(async () => {
        await closeConnection();
        await fs.remove(outdir);
    });

    it('copies the runtime into <outdir>/runtime, marked as generated', async () => {
        const index = await fs.readFile(path.join(outdir, 'runtime/Client/index.ts'), 'utf8');
        expect(index).toContain('DO NOT MODIFY');
        expect(index).toContain('/* eslint-disable */');
        expect(await fs.pathExists(path.join(outdir, 'runtime/TypeTruth/TypeTruth.ts'))).toBe(true);
        expect(
            await fs.pathExists(path.join(outdir, 'runtime/Client/lib/knex.upsert.ts')),
        ).toBe(true);
    });
    it('points the generated files at the copied runtime', async () => {
        for (const file of ['Users.ts', 'gybson.schema.ts']) {
            const code = await fs.readFile(path.join(outdir, file), 'utf8');
            expect(code).toContain("from './runtime/Client'");
            expect(code).not.toContain("from 'gybson'");
        }
    });
    it("compiles under the apps' compiler settings", async () => {
        const files = (await readdir(outdir, { recursive: true }))
            .filter((f) => f.endsWith('.ts'))
            .map((f) => path.join(outdir, f));
        // komodo-backend tsconfig.base.json and komodo-auth tsconfig.json
        const program = ts.createProgram(files, {
            strict: true,
            noImplicitReturns: true,
            noUnusedParameters: true,
            noFallthroughCasesInSwitch: true,
            esModuleInterop: true,
            skipLibCheck: true,
            module: ts.ModuleKind.CommonJS,
            moduleResolution: ts.ModuleResolutionKind.Node10,
            target: ts.ScriptTarget.ES2022,
            noEmit: true,
        });
        const errors = ts
            .getPreEmitDiagnostics(program)
            .map((d) => ts.flattenDiagnosticMessageText(d.messageText, '\n'));
        expect(errors).toEqual([]);
    }, 60000);
    it('imports no database driver, so each app brings its own', async () => {
        for (const file of await readdir(path.join(outdir, 'runtime'), { recursive: true })) {
            if (!file.endsWith('.ts')) continue;
            const code = await fs.readFile(path.join(outdir, 'runtime', file), 'utf8');
            expect(code).not.toMatch(/from '(pg|mysql|mysql2|promise-mysql)(\/[^']*)?'/);
        }
    });
});
