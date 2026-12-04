/* 登录组件：微信一键登录 + 手机号验证码；微信登录需关联手机号 */
const { signInWithWechat, sendPhoneCode, verifyPhoneCode, bindPhoneToWechat,
  findAccountLink, resolveSession, signOut } = require('../../utils/store');

Component({
    data: {
        mode: 'choose',
        phone: '',
        code: '',
        wechatLoading: false,
        sending: false,
        submitting: false,
        error: '',
        boundMask: ''
    },
    lifetimes: {
        attached(){ this.alive = true; },
        detached(){ this.alive = false; }
    },
    methods: {
        fail(message){
            if(this.alive) this.setData({ error: message || '操作失败，请重试' });
        },
        onPhoneInput(e){ this.setData({ phone: e.detail.value, error: '' }); },
        onCodeInput(e){ this.setData({ code: e.detail.value, error: '' }); },
        openPhone(){
            this.setData({ mode:'phone', phone:'', code:'', error:'', boundMask:'' });
        },
        async backToChoose(){
            try { await signOut(); } catch(e){}
            this.setData({ mode:'choose', phone:'', code:'', error:'', boundMask:'' });
        },
        async onWechatLogin(){
            if(this.data.wechatLoading) return;
            this.setData({ wechatLoading:true, error:'' });
            const res = await signInWithWechat();
            if(!this.alive) return;
            this.setData({ wechatLoading:false });
            if(res.error || !res.data){ this.fail((res.error && res.error.message) || '微信登录失败'); return; }
            const session = res.data;
            const link = await findAccountLink(session.user.id);
            if(link && link.phone_uid){
                getApp().setSession(session);
                this.triggerEvent('signedin');
                return;
            }
            this.wechatUid = session.user.id;
            this.setData({ mode:'bind', phone:'', code:'', error:'', boundMask: link ? (link.phone_mask || '') : '' });
        },
        async onSendCode(){
            if(this.data.sending) return;
            const phone = String(this.data.phone || '').trim();
            this.setData({ sending:true, error:'' });
            const sent = await sendPhoneCode(phone);
            if(!this.alive) return;
            this.setData({ sending:false });
            if(sent.error){ this.fail(sent.error.message); return; }
            const d = sent.data || {};
            this.pendingOtp = {
                phone,
                verificationId: d.verificationId,
                isExistingUser: d.isExistingUser
            };
            wx.showToast({ title:'验证码已发送', icon:'none' });
        },
        async onSubmitPhone(){
            if(this.data.submitting) return;
            const pending = this.pendingOtp;
            if(!pending || !pending.verificationId){ this.fail('请先获取验证码'); return; }
            if(pending.phone !== String(this.data.phone || '').trim()){ this.fail('手机号已修改，请重新获取验证码'); return; }
            this.setData({ submitting:true, error:'' });
            const verified = await verifyPhoneCode(
                pending.phone,
                pending.verificationId,
                pending.isExistingUser,
                this.data.code
            );
            if(!this.alive) return;
            this.setData({ submitting:false });
            if(verified.error || !verified.data || !verified.data.user){
                this.fail((verified.error && verified.error.message) || '验证码不正确或已过期');
                return;
            }
            const phoneSession = verified.data;
            const wechatUid = this.data.mode === 'bind' ? this.wechatUid : '';
            const bound = await bindPhoneToWechat(pending.phone, phoneSession, wechatUid);
            if(!this.alive) return;
            if(bound.error){ this.fail(bound.error.message); return; }
            this.pendingOtp = null;
            const session = await resolveSession(phoneSession);
            getApp().setSession(session || phoneSession);
            this.triggerEvent('signedin');
        },
        openLegal(e){
            const doc = e.currentTarget.dataset.doc;
            wx.navigateTo({ url: '/pages/legal/legal?doc=' + doc });
        }
    }
});
