/* IdeaOrigin 唯一云服务客户端：endpoint 与 publishableKey 均来自 publicConfig */
const { createMiniProgramWorkBuddyCloud } = require('@tencent-ai/workbuddy-cloud-sdk/miniprogram');
const { createDiagnosticWx } = require('./workbuddy-cloud-diagnostics');

// 由平台激活返回，前端可安全持有（publishableKey 本身不含权限）
const publicConfig = {
    endpoint: 'https://mp-api.app.workbuddy.host',
    publishableKey: 'wbpk_1IWSlsXQm8Zcsia5wE2mqg_dbpVpmPQZO4r4taorCDTOWaYySo0Snye',
};

const cloud = createMiniProgramWorkBuddyCloud({
    endpoint: publicConfig.endpoint,
    publishableKey: publicConfig.publishableKey,
    wx: createDiagnosticWx(wx),
});

module.exports = { cloud, publicConfig };
