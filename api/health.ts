export default {
  async fetch(_req: Request): Promise<Response> {
    return Response.json({
      status: 'ok',
      service: 'kasbonin-api',
      timestamp: new Date().toISOString(),
    });
  },
};
