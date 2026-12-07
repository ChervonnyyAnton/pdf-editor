import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { z } from 'zod';
import { editInput, inspectInput } from './contracts.mjs';
import { editPDF, inspectPDF } from './engine.mjs';
import { readConfig } from './site.mjs';

export async function serveMcp(version) {
    const server = new McpServer(
        { name: 'pdf-editor-local', version },
        { instructions: 'Edit PDFs on the local filesystem. Use absolute paths. Coordinates are fractions from the visible page’s upper-left in its current rotation. Confirm the output path and any signature removal with the user.' },
    );
    let running = Promise.resolve();
    const handler = task => (args, { signal }) => {
        const result = running.then(async () => {
            try {
                signal?.throwIfAborted();
                const value = await task(args, signal);
                return { content: [{ type: 'text', text: JSON.stringify(value) }], structuredContent: value };
            } catch (error) {
                return { isError: true, content: [{ type: 'text', text: error.message }] };
            }
        });
        running = result.then(() => undefined, () => undefined);
        return result;
    };
    server.registerTool('pdf_editor_inspect', {
        description: 'Read an existing PDF and report its page count, rotated page dimensions in points, and page rotations.',
        inputSchema: inspectInput,
        outputSchema: z.object({
            input: z.string(), pages: z.number(), pageSizes: z.array(z.object({
                page: z.number(), widthPoints: z.number(), heightPoints: z.number(), rotation: z.number(),
            })),
        }),
        annotations: { readOnlyHint: true, openWorldHint: false },
    }, handler(inspectPDF));
    server.registerTool('pdf_editor_edit', {
        description: 'Apply an ordered plan of text additions, highlights, underlines, shapes, rotations, drags, or undo to a local PDF. A drag moves an addition from a point on it, or resizes or reshapes it from a corner or end, to another point. Rectangles and ellipses accept an optional fillColor (#RRGGBB, or "same" for the outline color). Write a new PDF at output. Keep allowRemoveSignatures false unless the owner explicitly approves signature removal. testSignature adds a FAKE, invalid PDF-AS-style signature for test data only: never present it as a real signature. Its style is sample (MUSTER banner) or realistic (neutral layout, for testing document classifiers).',
        inputSchema: editInput,
        outputSchema: z.object({ output: z.string(), pages: z.number(), operations: z.number() }),
        annotations: { readOnlyHint: false, destructiveHint: false, openWorldHint: false },
    }, handler(editPDF));
    server.registerTool('pdf_editor_config', {
        description: 'Read the built-in settings or their JSON schema. The same settings apply in PDF Editor’s browser interface.',
        inputSchema: z.strictObject({ schema: z.boolean().default(false) }),
        outputSchema: z.looseObject({}),
        annotations: { readOnlyHint: true, openWorldHint: false },
    }, handler(({ schema }) => readConfig(schema)));
    await server.connect(new StdioServerTransport());
}
