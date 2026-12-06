// 开发期用：Metro dev server 上加一个 /api/metrics-proxy 中间件。
// 模型服务不返回 CORS 头，网页预览(Safari/Chrome)会被浏览器拦，故 web 下走这个代理。
// 真机（原生 fetch）不受 CORS 限制，直连 28080，不经此代理。
const { getDefaultConfig } = require('expo/metro-config');

const config = getDefaultConfig(__dirname);

config.server = {
  ...(config.server || {}),
  enhanceMiddleware: (middleware) => {
    return (req, res, next) => {
      const url = req.url || '';
      if (url.startsWith('/api/metrics-proxy')) {
        try {
          const u = new URL(url, 'http://localhost');
          const target = u.searchParams.get('url');
          if (!target || !/^https?:\/\//.test(target)) {
            res.statusCode = 400;
            res.end('bad proxy url');
            return;
          }
          const key = req.headers['x-proxy-key'] || ''; // 密钥走请求头，不进 URL
          const https = require('http');
          const httpsLib = require('https');
          const lib = target.startsWith('https') ? httpsLib : https;
          const req2 = lib.get(
            target,
            { headers: key ? { Authorization: 'Bearer ' + key, Accept: 'application/json' } : { Accept: 'application/json' }, timeout: 5000 },
            (up) => {
              res.statusCode = up.statusCode || 502;
              res.setHeader('Content-Type', 'application/json');
              res.setHeader('Access-Control-Allow-Origin', '*');
              up.pipe(res);
            }
          );
          req2.on('error', (e) => {
            res.statusCode = 502;
            res.end(JSON.stringify({ error: { message: 'proxy: ' + e.message } }));
          });
          req2.on('timeout', () => req2.destroy(new Error('timeout')));
          return;
        } catch (e) {
          res.statusCode = 500;
          res.end('proxy error');
          return;
        }
      }
      if (req.method === 'OPTIONS' && url.startsWith('/api/')) {
        res.setHeader('Access-Control-Allow-Origin', '*');
        res.setHeader('Access-Control-Allow-Headers', '*'); // 含 X-Proxy-Key
        res.statusCode = 204;
        res.end();
        return;
      }
      return middleware(req, res, next);
    };
  },
};

module.exports = config;
