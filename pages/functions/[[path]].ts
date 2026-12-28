import { site, type Env } from '../../worker/site.ts';

export const onRequest: PagesFunction<Env> = ({ request, env }) => site.fetch(request, env);
