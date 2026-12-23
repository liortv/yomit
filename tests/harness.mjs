/* A real Postgres with the same setup.sql that goes to the server. Used by lab.html in the browser and by run.mjs on GitHub. */
export async function harness(PGlite, sql, pgcrypto) {
  const g = globalThis;
  const db = g.db = await PGlite.create({ extensions: { pgcrypto } });
  /* What Supabase has before our file runs, including its habit of opening every new function to everyone. */
  await db.exec(`create schema extensions; create extension pgcrypto with schema extensions; create role anon nologin; create role authenticated nologin; grant usage on schema public to anon, authenticated;
    alter default privileges in schema public grant all on functions to anon, authenticated; alter default privileges in schema public grant all on tables to anon, authenticated;`);
  const out = await db.exec(sql);
  g.sql = sql; g.first = Object.values(out.at(-1).rows[0]);
  /* Someone from the internet. With a token it is as if that person could write any SQL at all, not only use the app. */
  g.asAnon = (text, params, ip = '1.1.1.1', token = '') => db.transaction(async (tx) => {
    await tx.query("select set_config('request.headers', $1, true), set_config('yomit.token', $2, true)", [JSON.stringify({ 'cf-connecting-ip': ip }), token]);
    await tx.exec('set local role anon');
    return tx.query(text, params);
  });
  g.rpc = async (fn, args, ip) => {
    const keys = Object.keys(args);
    return (await g.asAnon(`select public.yomit_${fn}(${keys.map((k, i) => `${k} => $${i + 1}`).join(', ')}) as r`, Object.values(args), ip)).rows[0].r;
  };
  return g.first;
}
