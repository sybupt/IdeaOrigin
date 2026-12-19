/* IdeaOrigin 小程序全局逻辑 */
App({
    globalData: {
        appName: 'IdeaOrigin',
        session: null,
        uid: '',
        userName: '',
        branchContext: null,
        visits: 0,
        visitsReady: null
    },

    // 访问量：每次冷启动上报一次（onLaunch 只执行一次，tab 切换不会重复计数）
    onLaunch(){
        const { recordVisit } = require('./utils/visits');
        this.globalData.visitsReady = Promise.resolve(recordVisit()).then(v => {
            if (v != null) this.globalData.visits = v;
            return v;
        }).catch(() => null);
    },

    // 详情页 → 秒录页 传递"基于某条灵感创建分支"的上下文（tabBar 跳转不能带 query）
    setBranchContext(ctx){ this.globalData.branchContext = ctx || null; },
    consumeBranchContext(){
        const ctx = this.globalData.branchContext;
        this.globalData.branchContext = null;
        return ctx;
    },

    // 缓存会话，供 tabBar 各页共享；恢复由页面 onShow 按需进行
    setSession(session){
        this.globalData.session = session;
        if(session && session.user){
            this.globalData.uid = session.appUid || session.user.id || '';
            this.globalData.authUid = session.user.id || '';
            this.globalData.phoneBound = !!session.phoneBound;
            this.globalData.phoneMask = session.phoneMask || '';
            this.globalData.userName = session.user.name || '探索者';
        } else {
            this.globalData.uid = '';
            this.globalData.userName = '';
        }
    },

    resetSession(){
        this.globalData.session = null;
        this.globalData.uid = '';
        this.globalData.authUid = '';
        this.globalData.phoneBound = false;
        this.globalData.phoneMask = '';
        this.globalData.userName = '';
    }
});
