/**
 * The Worker, with a side door for its own test.
 *
 * Never deployed: wrangler.toml names src/worker.js, and only
 * t-live.mjs points wrangler at this. It exists so the test can put a
 * shop back into the broken state real shops were left in - every one
 * of them numbered TNT-10001 - and watch it get out again.
 */
import worker, { Tenant, Directory, Parcels, Codes, morningRound } from '../src/worker.js';

export { Tenant, Directory, Parcels, Codes };

export default {
  async fetch(request, env, ctx) {
    const url = new URL(request.url);
    if (url.pathname !== '/__rig') return worker.fetch(request, env, ctx);
    const { object, method, args } = await request.json();
    if (object === 'morning') return Response.json({ value: await morningRound(env) });
    const stub = object === 'directory'
      ? env.DIRECTORY.get(env.DIRECTORY.idFromName('global'))
      : env.TENANT.get(env.TENANT.idFromName(object));
    return Response.json({ value: await stub[method](...(args || [])) });
  }
};
