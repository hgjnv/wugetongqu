import worker from '../../../worker/src/index.mjs';

export function onRequest(context) {
  return worker.fetch(context.request, context.env, context);
}
