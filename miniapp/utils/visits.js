/* IdeaOrigin 访问量统计
 * 使用 Abacus 免费计数服务（https://abacus.jasoncameron.dev）
 * namespace/key 两段式：ideaorigin / app-miniprogram
 * 设计原则：完全静默、失败不影响任何主流程；仅在小程序启动时上报一次（按设备缓存当天去重）。
 *
 * 发布前须知：正式版需在微信公众平台「开发管理 → 服务器域名 → request 合法域名」
 * 添加 https://abacus.jasoncameron.dev；开发/体验阶段可在开发者工具勾选
 * 「详情 → 本地设置 → 不校验合法域名」即可正常计数。
 */
const NS = 'ideaorigin';
const KEY = 'app-miniprogram';
const ENDPOINT = 'https://abacus.jasoncameron.dev/hit/' + NS + '/' + KEY;
const CACHE_KEY = 'io_visit_mark';

function today() {
  const d = new Date();
  return d.getFullYear() + '-' + (d.getMonth() + 1) + '-' + d.getDate();
}

/**
 * 上报一次小程序访问。同一设备同一天只计一次（避免反复进出刷量）。
 * 返回 Promise<number|null>：成功返回累计访问数，失败返回 null。
 */
function recordVisit() {
  return new Promise((resolve) => {
    try {
      let mark = '';
      try { mark = wx.getStorageSync(CACHE_KEY) || ''; } catch (e) { mark = ''; }
      if (mark === today()) { resolve(null); return; }

      wx.request({
        url: ENDPOINT,
        method: 'GET',
        timeout: 8000,
        success(res) {
          let value = null;
          if (res && res.statusCode === 200 && res.data) {
            const data = typeof res.data === 'string' ? (() => { try { return JSON.parse(res.data); } catch (e) { return null; } })() : res.data;
            if (data && typeof data.value === 'number') value = data.value;
          }
          if (value !== null) {
            try { wx.setStorageSync(CACHE_KEY, today()); } catch (e) {}
          }
          resolve(value);
        },
        fail() { resolve(null); }
      });
    } catch (e) {
      resolve(null);
    }
  });
}

/** 仅读取当前累计访问数（不自增）。用于页面展示。 */
function readVisit() {
  return new Promise((resolve) => {
    try {
      wx.request({
        url: 'https://abacus.jasoncameron.dev/get/' + NS + '/' + KEY,
        method: 'GET',
        timeout: 8000,
        success(res) {
          if (res && res.statusCode === 200 && res.data) {
            const data = typeof res.data === 'string' ? (() => { try { return JSON.parse(res.data); } catch (e) { return null; } })() : res.data;
            if (data && typeof data.value === 'number') { resolve(data.value); return; }
          }
          resolve(null);
        },
        fail() { resolve(null); }
      });
    } catch (e) {
      resolve(null);
    }
  });
}

module.exports = { recordVisit, readVisit };
