import fs from 'fs-extra';
import path from 'path';
import { readdir } from 'fs/promises';
import { Connection, introspectSchema } from './Introspection';
import { writeTypescriptFile } from './lib';
import { buildClient, TableClient } from './TableClientBuilder';

// **************************
// generate client libs
// **************************

/**
 * Build an entry point file (index.ts)
 * @param builders
 * @param outdir
 */
async function generateEntryPoint(builders: TableClient[], outdir: string) {
    let index = ``;
    let clients = ``;
    for (let { name } of builders) {
        index += `import ${name} from './${name}';`;
        clients += `${name}: new ${name}(),`;
    }
    index += `
        const Gybson = () => {
        return {${clients}};
        };
        export default Gybson;
        export type Gybson = ReturnType<typeof Gybson>;
    `;

    await writeTypescriptFile(index, outdir, 'index.ts');
}

// ****************************
// Entry point
// ****************************

/**
 * Copy the runtime source (src/Client, src/TypeTruth) into <outdir>/runtime so apps need no gybson package
 * @param outdir
 */
async function copyRuntime(outdir: string) {
    // src/Generator when run from source, build/src/Generator when run from the build
    const root = path.resolve(__dirname, '../..');
    const src = path.join(
        fs.existsSync(path.join(root, 'package.json')) ? root : path.dirname(root),
        'src',
    );
    const runtime = path.join(outdir, 'runtime');
    // only ever delete a runtime this generator wrote
    if (
        (await fs.pathExists(runtime)) &&
        !(await fs.pathExists(path.join(runtime, 'TypeTruth/TypeTruth.ts')))
    ) {
        throw new Error(
            `${runtime} exists and is not a Gybson runtime. Move it or pick another outdir.`,
        );
    }
    await fs.remove(runtime);
    for (const dir of ['Client', 'TypeTruth']) {
        for (const file of await readdir(path.join(src, dir), { recursive: true })) {
            if (!file.endsWith('.ts')) continue;
            await writeTypescriptFile(
                await fs.readFile(path.join(src, dir, file), 'utf8'),
                runtime,
                path.join(dir, file),
            );
        }
    }
}

/**
 *
 * @param conn
 * @param outdir - write files to this dir
 * @param gybsonLibPath - path to the gybson lib. Only configurable to improve testability
 */
export async function generate(
    conn: Connection,
    outdir: string,
    gybsonLibPath: string = './runtime/Client',
) {
    console.log(`Generating client for schema: ${conn.connection.database}`);

    const schema = await introspectSchema({ conn });
    const clients = await buildClient({ schema, gybsonLibPath });
    await copyRuntime(outdir);

    // write code to files
    await writeTypescriptFile(
        `
        import { DatabaseSchema } from '${gybsonLibPath}';

        export const schema: DatabaseSchema = ${JSON.stringify(schema)}`,
        outdir,
        `gybson.schema.ts`,
    );

    await Promise.all(
        clients.map((cl) => {
            return writeTypescriptFile(cl.code, outdir, `${cl.name}.ts`);
        }),
    );
    await generateEntryPoint(clients, outdir);

    console.log(`Generated for ${Object.keys(schema).length} tables in ${outdir}`);
}
