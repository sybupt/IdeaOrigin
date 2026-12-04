/* 配置：所有密钥从环境变量 / .env 读取，绝不写入代码库 */
const path=require('path');

const envPath=process.env.ENV_FILE||path.join(__dirname,'.env');
try{require('dotenv').config({path:envPath});}catch(e){}

const num=(v,d)=>{const n=Number(v);return Number.isFinite(n)?n:d;};

const config={
  port:num(process.env.PORT,3100),
  host:process.env.HOST||'127.0.0.1',
  jwtSecret:process.env.JWT_SECRET||'dev-secret-change-me',
  sessionDays:num(process.env.SESSION_DAYS,30),
  // 后台台账管理员口令：必须显式配置，未配置时后台登录始终拒绝
  adminPass:process.env.ADMIN_PASS||'',
  adminSessionDays:num(process.env.ADMIN_SESSION_DAYS,7),
  codeTTL:num(process.env.CODE_TTL_MIN,5),
  baseUrl:process.env.BASE_URL||'http://47.237.172.104/idea',
  // 只有显式关闭时才禁用开发模式；未配置发送通道时自动开启
  devMode:process.env.DEV_MODE==='true'||(!process.env.SMTP_HOST&&!process.env.ALIYUN_ACCESS_KEY_ID),
  smtp:{
    host:process.env.SMTP_HOST||'',
    port:num(process.env.SMTP_PORT,465),
    secure:String(process.env.SMTP_SECURE||'true')==='true',
    user:process.env.SMTP_USER||'',
    pass:process.env.SMTP_PASS||'',
    from:process.env.SMTP_FROM||process.env.SMTP_USER||''
  },
  sms:{
    accessKeyId:process.env.ALIYUN_ACCESS_KEY_ID||'',
    accessKeySecret:process.env.ALIYUN_ACCESS_KEY_SECRET||'',
    signName:process.env.ALIYUN_SMS_SIGN||'',
    templateCode:process.env.ALIYUN_SMS_TEMPLATE||''
  }
};

module.exports=config;
