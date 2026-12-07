import { z } from 'zod';

const color = z.string().regex(/^#[0-9a-f]{6}$/i);
const point = z.tuple([z.number().min(0).max(1), z.number().min(0).max(1)]);
const page = z.number().int().positive().default(1);
const mark = { page, from: point, to: point, color: color.optional() };
const closedShape = { ...mark, fillColor: z.union([color, z.literal('same')]).optional() };

export const operation = z.discriminatedUnion('type', [
    z.strictObject({ type: z.literal('text'), page, at: point, text: z.string().refine(value => value.trim().length > 0),
        font: z.enum(['helvetica', 'times', 'courier']).optional(), size: z.number().int().min(1).max(99).optional(), color: color.optional() }),
    z.strictObject({ type: z.literal('highlight'), ...mark }),
    z.strictObject({ type: z.literal('underline'), ...mark }),
    z.strictObject({ type: z.literal('rectangle'), ...closedShape }),
    z.strictObject({ type: z.literal('ellipse'), ...closedShape }),
    z.strictObject({ type: z.literal('arrow'), ...mark }),
    z.strictObject({ type: z.literal('rotate'), page, degrees: z.union([z.literal(90), z.literal(180), z.literal(270)]) }),
    // Moves an addition from a point on it, or resizes it from one of its corners or ends, with the Select tool.
    z.strictObject({ type: z.literal('drag'), page, from: point, to: point }),
    z.strictObject({ type: z.literal('undo') }),
]);

export const inspectInput = z.strictObject({ input: z.string().min(1) });
export const editInput = inspectInput.extend({
    output: z.string().min(1),
    operations: z.array(operation).default([]),
    config: z.record(z.string(), z.unknown()).optional(),
    disclaimer: z.enum(['default', 'on', 'off']).default('default'),
    allowRemoveSignatures: z.boolean().default(false),
    // A fake, invalid signature for test data only; see the README.
    testSignature: z.strictObject({
        signer: z.string().min(1).max(100),
        signedAt: z.string().regex(/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\dZ$/).optional(),
        // sample: MUSTER banner and TEST mark. realistic: the neutral layout, for testing document classifiers.
        style: z.enum(['sample', 'realistic']).default('sample'),
    }).optional(),
});
