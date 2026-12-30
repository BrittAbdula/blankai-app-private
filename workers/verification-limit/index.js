// Private Pages service binding. Only the visitor IP is sent here.
export default {
  async fetch(request, env) {
    const ip = await request.text();
    if (!ip) return new Response(null, { status: 400 });
    const { success } = await env.VERIFICATIONS.limit({ key: "blankai:image-check:" + ip });
    return new Response(null, { status: success ? 204 : 429 });
  },
};
