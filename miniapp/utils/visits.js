/* IdeaOrigin 访问量统计（走 WorkBuddy 云服务，无需配置第三方域名）
 * 通过云数据库 RPC：bump_visit(key) 原子自增并计数；get_visit(key) 只读。
 * 无需 wx.request，不新增任何 request 合法域名（复用小程序现有云服务通道）。
 * 统计口径：每次进入首页即上报一次、累加一次；不做本地去重。
 * 设计原则：完全静默、失败不影响任何主流程。
 */
const { cloud } = require('./cloud');

const KEY = 'app-miniprogram';

/** 从 rpc 返回值里取出数字（兼容 res.data 直接是数字或数组两种形态） */
function toNumber(res) {
  if (!res || res.error || res.data == null) return null;
  const value = typeof res.data === 'number' ? res.data : res.data[0];
  return typeof value === 'number' ? value : null;
}

/**
 * 上报一次小程序访问：每次调用都累加（访问即记录）。
 * 返回 Promise<number|null>：成功返回累计访问数，失败返回 null。
 */
async function recordVisit() {
  try {
    const value = toNumber(await cloud.database.rpc('bump_visit', { p_key: KEY }));
    if (value !== null) return value;
    // 自增失败时仍尝试只读展示
    return await readVisit();
  } catch (e) {
    return null;
  }
}

/** 仅读取当前累计访问数（不自增）。用于失败降级展示。 */
async function readVisit() {
  try {
    return toNumber(await cloud.database.rpc('get_visit', { p_key: KEY }));
  } catch (e) {
    return null;
  }
}

module.exports = { recordVisit, readVisit };
